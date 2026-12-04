<template>
  <div class="wc-page">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">企微通知设置</h1>
        <p class="page-header__desc">
          主账号配置一次，团队成员共用，无需重复填写。需求文档保存时，按本租户的配置推送给订阅人或推送到群；评论和回复中选择 @ 成员后，通过个人消息通道提醒被提及的人。个人消息优先走「企业小西通行证 SSO 通道」（无需 AgentId），未配置时回退「自建应用」。
          <template v-if="auth.accountKind === 'sub'">子账号需主账号在权限管理里授予 <code>settings.wechat.edit</code> 才能修改。</template>
        </p>
      </div>
    </div>

    <el-alert
      v-if="!canEdit"
      type="info"
      :closable="false"
      show-icon
      class="wc-alert"
      title="当前账号仅可查看配置，无修改权限。"
    />

    <el-skeleton v-if="loading" :rows="6" animated />

    <template v-else>
      <el-card class="wc-card" shadow="never">
        <template #header>
          <span>SSO 通道推送（企业小西通行证）</span>
          <el-tag size="small" type="success" style="margin-left: 8px;">无需 AgentId · 优先使用</el-tag>
        </template>

        <el-form label-position="top" :model="form" :disabled="!canEdit">
          <el-form-item label="项目 ID（project）">
            <el-input v-model="form.ssoPushProject" placeholder="企业小西 SSO 项目 ID" clearable />
          </el-form-item>
          <el-form-item label="签名秘钥（apiSecret，32 位 hex）">
            <el-input
              v-model="form.ssoPushSecret"
              type="password"
              show-password
              :placeholder="ssoSecretSet ? `已配置（${ssoSecretMasked}），留空表示不修改` : '项目 → 认证配置 → 签名秘钥 处生成'"
            />
            <div class="wc-hint">
              {{ ssoSecretSet ? '已配置，留空表示不修改' : '尚未配置' }}。配置后个人消息走 SSO openapi（/openapi/msg/send）推送，无需自建应用 AgentId；未配置时回退到下方自建应用。
            </div>
          </el-form-item>
        </el-form>
      </el-card>

      <el-card class="wc-card" shadow="never">
        <template #header>
          <span>自建应用推送</span>
          <el-tag size="small" type="info" style="margin-left: 8px;">SSO 未配置时兜底</el-tag>
        </template>

        <el-form label-position="top" :model="form" :disabled="!canEdit">
          <el-form-item label="Corp ID（企业 ID）">
            <el-input v-model="form.corpId" placeholder="企微管理后台 → 我的企业 → 企业信息" clearable />
          </el-form-item>
          <el-form-item label="Agent ID（应用 ID）">
            <el-input v-model="form.agentId" placeholder="企微管理后台 → 应用管理 → 自建应用" clearable />
          </el-form-item>
          <el-form-item label="Secret（应用密钥）">
            <el-input
              v-model="form.secret"
              type="password"
              show-password
              :placeholder="secretSet ? `已配置（${secretMasked}），留空表示不修改` : '尚未配置'"
            />
            <div class="wc-hint">{{ secretSet ? '已配置，留空表示不修改' : '尚未配置' }}</div>
          </el-form-item>
        </el-form>
      </el-card>

      <el-card class="wc-card" shadow="never">
        <template #header>
          <span>群机器人 Webhook（可选）</span>
          <el-tag size="small" type="info" style="margin-left: 8px;">推送到企微群</el-tag>
        </template>

        <el-form label-position="top" :model="form" :disabled="!canEdit">
          <el-form-item label="Webhook URL">
            <el-input
              v-model="form.webhookUrl"
              placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
              clearable
            />
            <div class="wc-hint">填写后，更新时会同时往群里发送 Markdown 消息。与应用推送互不影响。</div>
          </el-form-item>
        </el-form>
      </el-card>

      <div class="wc-actions">
        <el-button v-if="canEdit" type="primary" :loading="saving" @click="handleSave">保存配置</el-button>
        <el-button v-if="canEdit" :loading="testing" @click="openTestDialog">测试发送</el-button>
      </div>

      <el-dialog v-model="testDialogVisible" title="测试发送" width="420px">
        <p class="wc-hint" style="margin-top:0;">向指定的企微 userId 发送一条 textcard 测试消息。</p>
        <el-form label-position="top">
          <el-form-item label="企微 userId">
            <el-input v-model="testUserId" placeholder="例如 jiangshangzhen1124" clearable />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="testDialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="testing" :disabled="!testUserId.trim()" @click="handleTest">发送</el-button>
        </template>
      </el-dialog>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { wechatSettingsApi } from '@/api/wechatSettings'

const auth = useAuthStore()

const loading = ref(true)
const saving = ref(false)
const testing = ref(false)
const testDialogVisible = ref(false)
const testUserId = ref('')

const form = reactive({
  ssoPushProject: '',
  ssoPushSecret: '',
  corpId: '',
  agentId: '',
  secret: '',
  webhookUrl: '',
})

const secretSet = ref(false)
const secretMasked = ref('')
const ssoSecretSet = ref(false)
const ssoSecretMasked = ref('')

const canEdit = computed(() => auth.can('settings.wechat.edit'))

async function load() {
  loading.value = true
  try {
    const data = await wechatSettingsApi.get()
    form.ssoPushProject = data.ssoPushProject || ''
    form.ssoPushSecret = ''
    form.corpId = data.corpId || ''
    form.agentId = data.agentId || ''
    form.secret = ''
    form.webhookUrl = data.webhookUrl || ''
    secretSet.value = !!data.secretSet
    secretMasked.value = data.secret || ''
    ssoSecretSet.value = !!data.ssoPushSecretSet
    ssoSecretMasked.value = data.ssoPushSecret || ''
  }
  catch (e) {
    const status = e?.response?.status
    if (status === 403) {
      ElMessage.warning(e?.response?.data?.error || '无权限查看企微配置')
    }
    else if (status !== 401) {
      ElMessage.error(e?.response?.data?.error || e?.message || '加载失败')
    }
  }
  finally {
    loading.value = false
  }
}

async function handleSave() {
  saving.value = true
  try {
    await wechatSettingsApi.save({
      ssoPushProject: form.ssoPushProject.trim(),
      ssoPushSecret: form.ssoPushSecret.trim(),
      corpId: form.corpId.trim(),
      agentId: form.agentId.trim(),
      secret: form.secret.trim(),
      webhookUrl: form.webhookUrl.trim(),
    })
    ElMessage.success('已保存')
    form.secret = ''
    form.ssoPushSecret = ''
    await load()
  }
  catch {
    // request.js 已经在非 skipErrorToast 时弹出过 error
  }
  finally {
    saving.value = false
  }
}

function openTestDialog() {
  testUserId.value = auth.user?.sso_wx_uid || ''
  testDialogVisible.value = true
}

async function handleTest() {
  const uid = testUserId.value.trim()
  if (!uid) return
  testing.value = true
  try {
    const r = await wechatSettingsApi.test(uid)
    if (r?.ok) {
      ElMessage.success(r.message || '测试消息已发送')
      testDialogVisible.value = false
    }
    else {
      ElMessage.error('发送失败：' + (r?.error || ''))
    }
  }
  catch (e) {
    ElMessage.error(e?.response?.data?.error || e?.message || '发送失败')
  }
  finally {
    testing.value = false
  }
}

onMounted(load)
</script>

<style lang="scss" scoped>
.wc-page {
  max-width: 760px;
}

.page-header__desc code {
  background: var(--surface-hover);
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  font-size: 12.5px;
  font-family: var(--font-mono);
  color: var(--text);
}

.wc-alert {
  margin-bottom: 16px;
  border-radius: var(--radius-md);
}

.wc-card {
  margin-bottom: 16px;
  border-radius: var(--radius-lg) !important;
}

.wc-card :deep(.el-card__header) {
  font-weight: 600;
  color: var(--text);
}

.wc-hint {
  font-size: 12px;
  color: var(--text-tertiary);
  margin-top: 4px;
  line-height: 1.5;
}

.wc-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  margin-top: 4px;
}
</style>
