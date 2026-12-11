<template>
  <div class="sso-page">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">企业 SSO 绑定</h1>
        <p class="page-header__desc">
          绑定企业「小西通行证」后，可使用企业账号直接登录工作台，无需邮箱密码。
          <template v-if="auth.accountKind === 'sub'">
            子账号绑定后仅影响本租户内的登录身份，不会影响其他租户。
          </template>
        </p>
      </div>
    </div>

    <el-card class="sso-card" shadow="never">
      <template #header>
        <span>绑定状态</span>
      </template>
      <el-descriptions :column="1" border>
        <el-descriptions-item label="当前账号">
          {{ auth.user?.account || '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="账号类型">
          <el-tag size="small" :type="auth.accountKind === 'owner' ? 'success' : 'info'">
            {{ auth.accountKind === 'owner' ? '主账号' : '子账号' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="SSO 绑定">
          <el-tag :type="auth.ssoBound ? 'success' : 'info'">
            {{ auth.ssoBound ? '已绑定' : '未绑定' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item v-if="auth.ssoBound" label="企业 wxUid">
          <code class="sso-mono">{{ auth.ssoWxUid }}</code>
        </el-descriptions-item>
        <el-descriptions-item v-if="auth.ssoBound && auth.ssoProfile.jobNum" label="工号">
          {{ auth.ssoProfile.jobNum }}
        </el-descriptions-item>
        <el-descriptions-item v-if="auth.ssoBound && auth.ssoProfile.position" label="岗位">
          {{ auth.ssoProfile.position }}
        </el-descriptions-item>
      </el-descriptions>

      <div class="sso-card__actions">
        <el-button
          v-if="!auth.ssoBound"
          type="primary"
          :loading="redirecting"
          @click="handleBind"
        >
          绑定企业 SSO
        </el-button>
        <el-text v-else type="info" size="small">
          一个账号只能绑定一次，目前不支持解绑。如需调整请联系管理员。
        </el-text>
      </div>
    </el-card>

    <el-alert
      v-if="hint"
      :type="hint.type"
      :title="hint.title"
      :description="hint.description"
      :closable="true"
      show-icon
      class="sso-alert"
      @close="hint = null"
    />
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { devWebsiteUrl } from '@/utils/devOrigin'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const redirecting = ref(false)
const hint = ref(null)

const BIND_ERROR_MESSAGES = {
  token: '登录态校验失败，请重新登录工作台再试',
  config: 'SSO 未配置完成，请联系管理员',
  verify: 'SSO 身份校验失败',
  bind: '绑定失败',
}

function handleBind() {
  if (!auth.token) {
    ElMessage.error('请先登录')
    return
  }
  redirecting.value = true
  const returnTo = `${window.location.origin}/sso-binding`
  const url = `${devWebsiteUrl()}/api/sso/bind-start?token=${encodeURIComponent(auth.token)}&returnTo=${encodeURIComponent(returnTo)}`
  window.location.href = url
}

function clearSsoQuery() {
  const q = { ...route.query }
  delete q.sso_bind
  delete q.kind
  delete q.msg
  delete q.already
  delete q.name
  router.replace({ path: route.path, query: q })
}

async function handleBindResult() {
  const result = String(route.query.sso_bind || '').trim()
  if (!result) return

  if (result === 'ok') {
    const already = route.query.already === '1'
    const name = String(route.query.name || '').trim()
    hint.value = {
      type: 'success',
      title: already ? '已绑定，无需重复操作' : '绑定成功',
      description: name ? `当前显示名称已更新为「${name}」` : '',
    }
    // 重新拉一次 profile，更新 sso_bound、name、avatar 等
    await auth.validateAndLoad()
  }
  else if (result === 'err') {
    const kind = String(route.query.kind || '').trim()
    const msg = String(route.query.msg || '').trim()
    const base = BIND_ERROR_MESSAGES[kind] || '绑定失败'
    hint.value = {
      type: 'error',
      title: base,
      description: msg,
    }
  }
  clearSsoQuery()
}

onMounted(handleBindResult)
</script>

<style lang="scss" scoped>
.sso-page {
  max-width: 880px;
}

.sso-card {
  margin-bottom: 16px;
  border-radius: var(--radius-lg) !important;
}
.sso-card__actions {
  margin-top: 18px;
  display: flex;
  align-items: center;
  gap: 14px;
}
.sso-mono {
  font-family: var(--font-mono);
  background: var(--surface-hover);
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  font-size: 12.5px;
  color: var(--text);
}
.sso-alert {
  margin-top: 12px;
  border-radius: var(--radius-md);
}
</style>