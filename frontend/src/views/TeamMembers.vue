<template>
  <div class="team-page">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">团队账号</h1>
        <p class="page-header__desc">
          专业版可创建最多 {{ limit }} 个子账号，成员共享同一套需求文档与原型数据。创建时可配置细粒度权限。
        </p>
      </div>
      <div class="page-header__actions">
        <el-button type="primary" :disabled="members.length >= limit" @click="openCreate">
          <el-icon><Plus /></el-icon> 添加子账号
        </el-button>
      </div>
    </div>

    <el-card shadow="never">
      <el-table :data="members" v-loading="loading" stripe border>
        <el-table-column prop="account" label="登录账号" min-width="160" />
        <el-table-column prop="name" label="姓名" width="120" />
        <el-table-column label="权限" min-width="120">
          <template #default="{ row }">
            <el-tag size="small" type="info">{{ permSummary(row) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'">
              {{ row.status === 'active' ? '正常' : '禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="创建时间" width="170">
          <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" link @click="openEdit(row)">编辑</el-button>
            <el-button
              size="small"
              :type="row.status === 'active' ? 'warning' : 'success'"
              link
              @click="toggleStatus(row)"
            >
              {{ row.status === 'active' ? '禁用' : '启用' }}
            </el-button>
            <el-popconfirm title="确定删除该子账号？" @confirm="handleDelete(row)">
              <template #reference>
                <el-button size="small" type="danger" link>删除</el-button>
              </template>
            </el-popconfirm>
          </template>
        </el-table-column>
      </el-table>
      <p v-if="!loading && !members.length" class="empty-tip">暂无子账号，点击右上角添加。</p>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="640px"
      destroy-on-close
      top="5vh"
    >
      <el-form
        v-if="editingId"
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="88px"
      >
        <el-form-item label="账号" prop="account">
          <el-input v-model="form.account" disabled placeholder="登录邮箱或用户名" />
        </el-form-item>
        <el-form-item label="姓名" prop="name">
          <el-input v-model="form.name" placeholder="显示名称" />
        </el-form-item>
        <el-form-item label="新密码" prop="password">
          <el-input v-model="form.password" type="password" show-password placeholder="留空不修改" />
        </el-form-item>
        <el-form-item label="权限">
          <PermissionTreePicker v-model="form.permissions" />
        </el-form-item>
      </el-form>

      <template v-else-if="!invite.url">
        <el-alert
          :closable="false"
          type="info"
          show-icon
          title="生成链接后，将其发送给被邀请者。对方可用自己的邮箱与密码完成注册，自动成为本租户的子账号，并获得下方配置的权限。链接 24h 内有效，可按设置的次数复用。"
          style="margin-bottom: 16px"
        />
        <el-form label-width="88px">
          <el-form-item label="使用次数">
            <el-input-number
              v-model="form.maxUses"
              :min="1"
              :max="50"
              :step="1"
              controls-position="right"
              style="width: 140px;"
            />
            <span style="margin-left: 12px; color: var(--el-text-color-secondary); font-size: 12px;">
              同一链接最多可被使用的次数（1–50）。每次注册成功消耗一次。
            </span>
          </el-form-item>
          <el-form-item label="权限">
            <PermissionTreePicker v-model="form.permissions" />
          </el-form-item>
        </el-form>
      </template>

      <el-result v-else icon="success" title="邀请链接已生成">
        <template #sub-title>
          <p style="margin: 0 0 8px;">将以下链接发送给被邀请者，对方完成注册后即成为子账号。</p>
          <p style="margin: 0; color: #f56c6c;">
            链接 24h 内有效，可使用 <strong>{{ invite.maxUses }}</strong> 次。
          </p>
        </template>
        <template #extra>
          <div class="invite-url-box">
            <el-input :model-value="invite.url" readonly />
            <el-button type="primary" @click="copyInviteUrl">复制链接</el-button>
          </div>
          <p class="invite-expires">失效时间：{{ formatTime(invite.expiresAt) }}</p>
        </template>
      </el-result>

      <template #footer>
        <template v-if="editingId">
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="submitting" @click="handleSubmit">确定</el-button>
        </template>
        <template v-else-if="!invite.url">
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="submitting" @click="handleGenerateInvite">
            生成邀请链接
          </el-button>
        </template>
        <template v-else>
          <el-button @click="dialogVisible = false">关闭</el-button>
          <el-button type="primary" plain @click="resetInviteForm">再生成一个</el-button>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { teamApi } from '@/api/team'
import { devWebsiteUrl } from '@/utils/devOrigin'
import PermissionTreePicker from '@/components/PermissionTreePicker.vue'

const members = ref([])
const limit = ref(10)
const loading = ref(false)
const dialogVisible = ref(false)
const editingId = ref('')
const submitting = ref(false)
const formRef = ref()

const form = reactive({
  account: '',
  name: '',
  password: '',
  permissions: { version: 1, granted: [] },
  maxUses: 1,
})

const invite = reactive({
  url: '',
  expiresAt: '',
  maxUses: 1,
})

const dialogTitle = computed(() => {
  if (editingId.value) return '编辑子账号'
  return invite.url ? '邀请链接已生成' : '生成邀请链接'
})

const rules = {
  password: [
    {
      validator: (_rule, value, callback) => {
        if (value && value.length < 6) callback(new Error('密码至少 6 位'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
}

function formatTime(iso) {
  if (!iso) return '—'
  return iso.replace('T', ' ').replace(/\.\d+Z$/, '')
}

function permSummary(row) {
  const g = row.permissions?.granted || []
  if (!g.length) return '未配置'
  return `${g.length} 项`
}

async function loadMembers() {
  loading.value = true
  try {
    const data = await teamApi.listMembers()
    members.value = data.members || []
    limit.value = data.limit ?? 10
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '加载失败')
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editingId.value = ''
  resetInviteForm()
  dialogVisible.value = true
}

function resetInviteForm() {
  Object.assign(form, {
    account: '',
    name: '',
    password: '',
    permissions: { version: 1, granted: [] },
    maxUses: 1,
  })
  invite.url = ''
  invite.expiresAt = ''
  invite.maxUses = 1
}

async function handleGenerateInvite() {
  if (!form.permissions?.granted?.length) {
    ElMessage.warning('请至少选择一项权限')
    return
  }
  submitting.value = true
  try {
    const data = await teamApi.createInvitation(form.permissions, form.maxUses)
    const token = data.token || ''
    if (!token) {
      ElMessage.warning('生成失败：未拿到 token')
      return
    }
    invite.url = `${devWebsiteUrl()}/register?invite=${encodeURIComponent(token)}`
    invite.expiresAt = data.expires_at || ''
    invite.maxUses = data.max_uses || form.maxUses || 1
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '生成失败')
  } finally {
    submitting.value = false
  }
}

async function copyInviteUrl() {
  if (!invite.url) return
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(invite.url)
      ElMessage.success('已复制到剪贴板')
      return
    } catch (e) {}
  }
  const ta = document.createElement('textarea')
  ta.value = invite.url
  ta.style.position = 'fixed'
  ta.style.top = '-9999px'
  ta.style.left = '0'
  ta.setAttribute('readonly', '')
  document.body.appendChild(ta)
  ta.select()
  ta.setSelectionRange(0, ta.value.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch (e) {}
  document.body.removeChild(ta)
  if (ok) ElMessage.success('已复制到剪贴板')
  else ElMessage.warning('复制失败，请手动选择链接复制')
}

function openEdit(row) {
  editingId.value = row.id
  Object.assign(form, {
    account: row.account,
    name: row.name,
    password: '',
    permissions: {
      version: row.permissions?.version || 1,
      granted: [...(row.permissions?.granted || [])],
    },
  })
  dialogVisible.value = true
}

async function handleSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  if (!form.permissions?.granted?.length) {
    ElMessage.warning('请至少选择一项权限')
    return
  }
  submitting.value = true
  try {
    const body = { name: form.name, permissions: form.permissions }
    if (form.password) body.password = form.password
    await teamApi.updateMember(editingId.value, body)
    ElMessage.success('已更新')
    dialogVisible.value = false
    loadMembers()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '操作失败')
  } finally {
    submitting.value = false
  }
}

async function toggleStatus(row) {
  const status = row.status === 'active' ? 'disabled' : 'active'
  try {
    await teamApi.updateMember(row.id, { status })
    ElMessage.success(status === 'active' ? '已启用' : '已禁用')
    loadMembers()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '操作失败')
  }
}

async function handleDelete(row) {
  try {
    await teamApi.deleteMember(row.id)
    ElMessage.success('已删除')
    loadMembers()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '删除失败')
  }
}

onMounted(loadMembers)
</script>

<style lang="scss" scoped>
.team-page {
  display: flex;
  flex-direction: column;
}

.empty-tip {
  text-align: center;
  color: var(--text-tertiary);
  font-size: 13.5px;
  padding: 24px 0 8px;
  margin: 0;
}

.invite-url-box {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
}

.invite-expires {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--text-tertiary);
}
</style>
