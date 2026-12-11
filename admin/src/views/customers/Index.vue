<template>
  <div class="customers-page">
    <div class="page-header">
      <h2>客户管理</h2>
      <el-button type="primary" @click="openCreate">
        <el-icon><Plus /></el-icon> 新增客户
      </el-button>
    </div>

    <el-card shadow="never">
      <div class="filter-bar">
        <el-input v-model="keyword" placeholder="搜索账号/姓名" clearable style="width:240px" @clear="loadList" @keyup.enter="loadList">
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <el-select v-model="filterStatus" placeholder="状态筛选" clearable style="width:120px" @change="loadList">
          <el-option label="正常" value="active" />
          <el-option label="禁用" value="disabled" />
        </el-select>
        <el-select v-model="filterPlan" placeholder="套餐" clearable style="width:120px">
          <el-option label="免费版" value="free" />
          <el-option label="升级版" value="plus" />
          <el-option label="专业版" value="pro" />
        </el-select>
      </div>

      <el-table :data="filteredList" v-loading="loading" stripe border size="default" style="width:100%">
        <el-table-column label="ID" width="70" align="center">
          <template #default="{ row }">{{ formatShortId(row.short_id) }}</template>
        </el-table-column>
        <el-table-column prop="account" label="账号" min-width="160" />
        <el-table-column prop="name" label="姓名" width="120" />
        <el-table-column prop="plan_tier" label="套餐" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="planTagType(row.plan_tier)">{{ planLabel(row.plan_tier) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="子账号" width="150" align="center">
          <template #default="{ row }">
            <template v-if="row.plan_tier === 'pro'">
              <span>{{ row.sub_account_count || 0 }} / {{ subLimit(row) }}</span>
              <el-button size="small" type="primary" link @click="openQuota(row)">升级</el-button>
            </template>
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ row.status === 'active' ? '正常' : '禁用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="注册时间" width="170">
          <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="280" fixed="right">
          <template #default="{ row }">
            <div class="op-actions">
              <el-button size="small" type="primary" link @click="openEdit(row)">编辑</el-button>
              <el-button
                v-if="row.plan_tier === 'pro'"
                size="small"
                type="primary"
                link
                @click="openMembers(row)"
              >
                子账号
              </el-button>
              <span v-else class="op-placeholder" aria-hidden="true"></span>
              <el-dropdown trigger="click" @command="(v) => changePlan(row, v)">
                <el-button size="small" type="primary" link>
                  调整套餐<el-icon class="el-icon--right"><ArrowDown /></el-icon>
                </el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="free" :disabled="row.plan_tier === 'free'">免费版</el-dropdown-item>
                    <el-dropdown-item command="plus" :disabled="row.plan_tier === 'plus'">升级版</el-dropdown-item>
                    <el-dropdown-item command="pro" :disabled="row.plan_tier === 'pro'">专业版</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <el-button size="small" :type="row.status === 'active' ? 'warning' : 'success'" link @click="toggleStatus(row)">
                {{ row.status === 'active' ? '禁用' : '启用' }}
              </el-button>
              <el-popconfirm title="确定要删除该客户吗？将同时删除其子账号。" @confirm="handleDelete(row)">
                <template #reference>
                  <el-button size="small" type="danger" link>删除</el-button>
                </template>
              </el-popconfirm>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog v-model="dialogVisible" :title="editingId ? '编辑客户' : '新增客户'" width="500px" destroy-on-close>
      <el-form ref="formRef" :model="formData" :rules="formRules" label-width="80px">
        <el-form-item label="账号" prop="account">
          <el-input v-model="formData.account" :disabled="!!editingId" placeholder="客户账号（邮箱/用户名）" />
        </el-form-item>
        <el-form-item label="姓名" prop="name">
          <el-input v-model="formData.name" placeholder="客户名称" />
        </el-form-item>
        <el-form-item v-if="!editingId" label="套餐" prop="plan_tier">
          <el-select v-model="formData.plan_tier" style="width:100%">
            <el-option label="免费版（1 账号）" value="free" />
            <el-option label="升级版（1 账号 + AI 助手）" value="plus" />
            <el-option label="专业版（1 主 + 默认 10 子，可升级额度）" value="pro" />
          </el-select>
        </el-form-item>
        <el-form-item :label="editingId ? '新密码' : '密码'" prop="password">
          <el-input v-model="formData.password" type="password" show-password :placeholder="editingId ? '留空不修改' : '设置密码（至少6位）'" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">确定</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="membersDrawer" :title="`子账号 · ${membersOwner?.account || ''}`" size="520px" destroy-on-close>
      <div class="members-toolbar">
        <el-button type="primary" size="small" :disabled="members.length >= memberLimit" @click="openMemberCreate">添加子账号</el-button>
        <span class="members-count">{{ members.length }} / {{ memberLimit }}</span>
        <el-button size="small" type="primary" link @click="openQuota(membersOwner)">升级额度</el-button>
      </div>
      <el-table :data="members" v-loading="membersLoading" size="small" stripe border>
        <el-table-column prop="account" label="账号" min-width="140" />
        <el-table-column prop="name" label="姓名" width="100" />
        <el-table-column prop="status" label="状态" width="80" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'active' ? 'success' : 'info'">
              {{ row.status === 'active' ? '正常' : '禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <el-popconfirm title="确定删除？" @confirm="deleteMember(row)">
              <template #reference>
                <el-button size="small" type="danger" link>删除</el-button>
              </template>
            </el-popconfirm>
          </template>
        </el-table-column>
      </el-table>

      <el-dialog v-model="memberDialogVisible" title="添加子账号" width="620px" append-to-body destroy-on-close top="5vh">
        <el-form ref="memberFormRef" :model="memberForm" :rules="memberRules" label-width="72px">
          <el-form-item label="账号" prop="account">
            <el-input v-model="memberForm.account" placeholder="登录账号" />
          </el-form-item>
          <el-form-item label="姓名" prop="name">
            <el-input v-model="memberForm.name" placeholder="显示名称" />
          </el-form-item>
          <el-form-item label="密码" prop="password">
            <el-input v-model="memberForm.password" type="password" show-password placeholder="至少 6 位" />
          </el-form-item>
          <el-form-item label="权限">
            <PermissionTreePicker v-model="memberForm.permissions" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="memberDialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="memberSubmitting" @click="submitMember">确定</el-button>
        </template>
      </el-dialog>
    </el-drawer>

    <el-dialog v-model="quotaVisible" title="升级子账号额度" width="420px" destroy-on-close>
      <div class="quota-body">
        <p>
          客户：<b>{{ quotaRow?.account }}</b><br />
          当前：{{ quotaRow?.sub_account_count || 0 }} / {{ subLimit(quotaRow) }}
        </p>
        <el-form label-width="72px">
          <el-form-item label="新上限">
            <el-input-number v-model="quotaValue" :min="quotaMin" :max="200" :step="1" :precision="0" />
          </el-form-item>
        </el-form>
        <p class="quota-hint">专业版默认 10。上限不能低于已有子账号数，最高 200。保存后，工作台创建和邀请都会按新额度生效。</p>
      </div>
      <template #footer>
        <el-button @click="quotaVisible = false">取消</el-button>
        <el-button type="primary" :loading="quotaSubmitting" @click="submitQuota">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import request from '@/api/request'
import { ElMessage, ElMessageBox } from 'element-plus'
import PermissionTreePicker from '@/components/PermissionTreePicker.vue'

const list = ref([])
const loading = ref(false)
const dialogVisible = ref(false)
const editingId = ref('')
const submitting = ref(false)
const formRef = ref()
const keyword = ref('')
const filterStatus = ref('')
const filterPlan = ref('')

const formData = reactive({ account: '', name: '', password: '', plan_tier: 'free' })

const membersDrawer = ref(false)
const membersOwner = ref(null)
const members = ref([])
const membersLoading = ref(false)
const memberDialogVisible = ref(false)
const memberSubmitting = ref(false)
const memberFormRef = ref()
const memberForm = reactive({ account: '', name: '', password: '', permissions: { version: 1, granted: [] } })

const quotaVisible = ref(false)
const quotaSubmitting = ref(false)
const quotaRow = ref(null)
const quotaValue = ref(10)

const memberLimit = computed(() => subLimit(membersOwner.value))
const quotaMin = computed(() => Math.max(1, Number(quotaRow.value?.sub_account_count) || 0))

function subLimit(row) {
  const n = Number(row?.sub_account_limit)
  if (!Number.isFinite(n) || n < 1) return 10
  return Math.floor(n)
}

const formRules = {
  account: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [
    {
      validator: (rule, value, callback) => {
        if (!editingId.value && !value) callback(new Error('请输入密码'))
        else if (value && value.length < 6) callback(new Error('密码至少6位'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
}

const memberRules = {
  account: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '至少 6 位', trigger: 'blur' },
  ],
}

const filteredList = computed(() => {
  let result = list.value
  if (filterStatus.value) {
    result = result.filter((r) => r.status === filterStatus.value)
  }
  if (filterPlan.value) {
    result = result.filter((r) => r.plan_tier === filterPlan.value)
  }
  if (keyword.value) {
    const kw = keyword.value.toLowerCase()
    result = result.filter(
      (r) => (r.account || '').toLowerCase().includes(kw) || (r.name || '').toLowerCase().includes(kw)
    )
  }
  return result
})

function formatTime(iso) {
  if (!iso) return '—'
  return iso.replace('T', ' ').replace(/\.\d+Z$/, '')
}

function formatShortId(v) {
  if (v == null || v === '' || Number(v) <= 0) return '—'
  return String(v)
}

async function loadList() {
  loading.value = true
  try {
    list.value = await request.get('/api/admin/customers')
  } catch {
    ElMessage.error('加载客户列表失败')
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editingId.value = ''
  Object.assign(formData, { account: '', name: '', password: '', plan_tier: 'free' })
  dialogVisible.value = true
}

function openEdit(row) {
  editingId.value = row.id
  Object.assign(formData, { account: row.account, name: row.name, password: '', plan_tier: row.plan_tier || 'free' })
  dialogVisible.value = true
}

async function handleSubmit() {
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    if (editingId.value) {
      const body = { name: formData.name }
      if (formData.password) body.password = formData.password
      await request.put(`/api/admin/customers/${editingId.value}`, body)
      ElMessage.success('更新成功')
    } else {
      await request.post('/api/admin/customers', {
        account: formData.account,
        name: formData.name,
        password: formData.password,
        role: 'user',
        plan_tier: formData.plan_tier,
      })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    loadList()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '操作失败')
  } finally {
    submitting.value = false
  }
}

function planLabel(t) {
  if (t === 'pro') return '专业版'
  if (t === 'plus') return '升级版'
  return '免费版'
}

function planTagType(t) {
  if (t === 'pro') return 'warning'
  if (t === 'plus') return 'success'
  return 'info'
}

async function changePlan(row, next) {
  if (!next || row.plan_tier === next) return
  try {
    await ElMessageBox.confirm(`确定将该客户套餐调整为「${planLabel(next)}」？`, '套餐变更', { type: 'warning' })
    await request.put(`/api/admin/customers/${row.id}`, { plan_tier: next })
    ElMessage.success('套餐已更新')
    loadList()
  } catch (e) {
    if (e !== 'cancel') { /* 错误已由 request 拦截器提示 */ }
  }
}

async function toggleStatus(row) {
  const newStatus = row.status === 'active' ? 'disabled' : 'active'
  try {
    await request.put(`/api/admin/customers/${row.id}`, { status: newStatus })
    ElMessage.success(newStatus === 'active' ? '已启用' : '已禁用')
    loadList()
  } catch {
    ElMessage.error('操作失败')
  }
}

async function handleDelete(row) {
  try {
    await request.delete(`/api/admin/customers/${row.id}`)
    ElMessage.success('已删除')
    loadList()
  } catch {
    ElMessage.error('删除失败')
  }
}

function openQuota(row) {
  if (!row || row.plan_tier !== 'pro') return
  quotaRow.value = row
  quotaValue.value = Math.max(subLimit(row), Number(row.sub_account_count) || 0)
  quotaVisible.value = true
}

async function submitQuota() {
  if (!quotaRow.value) return
  const next = Number(quotaValue.value)
  if (!Number.isInteger(next) || next < quotaMin.value || next > 200) {
    ElMessage.warning(`上限须为 ${quotaMin.value}～200 的整数`)
    return
  }
  quotaSubmitting.value = true
  try {
    await request.put(`/api/admin/customers/${quotaRow.value.id}`, { sub_account_limit: next })
    ElMessage.success('子账号额度已更新')
    quotaVisible.value = false
    if (membersOwner.value && membersOwner.value.id === quotaRow.value.id) {
      membersOwner.value = { ...membersOwner.value, sub_account_limit: next }
    }
    await loadList()
  } catch {
    /* 错误已由 request 拦截器提示 */
  } finally {
    quotaSubmitting.value = false
  }
}

async function openMembers(row) {
  membersOwner.value = row
  membersDrawer.value = true
  membersLoading.value = true
  try {
    members.value = await request.get(`/api/admin/customers/${row.id}/members`)
  } catch {
    ElMessage.error('加载子账号失败')
    members.value = []
  } finally {
    membersLoading.value = false
  }
}

function openMemberCreate() {
  Object.assign(memberForm, { account: '', name: '', password: '', permissions: { version: 1, granted: [] } })
  memberDialogVisible.value = true
}

async function submitMember() {
  const valid = await memberFormRef.value?.validate().catch(() => false)
  if (!valid || !membersOwner.value) return
  if (!memberForm.permissions?.granted?.length) {
    ElMessage.warning('请至少选择一项权限')
    return
  }
  memberSubmitting.value = true
  try {
    await request.post(`/api/admin/customers/${membersOwner.value.id}/members`, {
      account: memberForm.account,
      name: memberForm.name,
      password: memberForm.password,
      permissions: memberForm.permissions,
    })
    ElMessage.success('子账号已创建')
    memberDialogVisible.value = false
    members.value = await request.get(`/api/admin/customers/${membersOwner.value.id}/members`)
    loadList()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '创建失败')
  } finally {
    memberSubmitting.value = false
  }
}

async function deleteMember(row) {
  try {
    await request.delete(`/api/admin/customers/${membersOwner.value.id}/members/${row.id}`)
    ElMessage.success('已删除')
    members.value = await request.get(`/api/admin/customers/${membersOwner.value.id}/members`)
    loadList()
  } catch {
    ElMessage.error('删除失败（请在工作台团队接口可用时重试）')
  }
}

onMounted(loadList)
</script>

<style lang="scss" scoped>
.customers-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;

  h2 {
    font-size: 20px;
    font-weight: 700;
    color: #303133;
    margin: 0;
  }
}

.filter-bar {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.members-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.quota-body p {
  margin: 0 0 12px;
  line-height: 1.7;
}

.quota-hint {
  font-size: 12px;
  color: #909399;
}

.members-count {
  font-size: 13px;
  color: #909399;
}

.op-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: nowrap;
  white-space: nowrap;

  :deep(.el-button) {
    margin: 0;
  }

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  :deep(.el-dropdown) {
    display: inline-flex;
    align-items: center;
    line-height: 1;
  }
}

.op-placeholder {
  display: inline-block;
  width: 44px;
}
</style>
