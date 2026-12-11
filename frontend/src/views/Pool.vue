<template>
  <div class="pool-page">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">需求池管理</h1>
        <p class="page-header__desc">共 {{ pool.items.length }} 条，当前显示 {{ filteredItems.length }} 条</p>
      </div>
      <div class="page-header__actions">
        <el-button v-if="auth.can('pool.item.create')" type="primary" @click="openForm(null)">
          <el-icon><Plus /></el-icon> 新增需求
        </el-button>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="filter-bar">
      <el-input v-model="filters.keyword" placeholder="关键词搜索" clearable style="width:200px" />
      <el-select v-model="filters.status" placeholder="状态" clearable style="width:130px">
        <el-option v-for="s in statusOptions" :key="s" :label="s" :value="s" />
      </el-select>
      <el-select v-model="filters.business" placeholder="所属业务" clearable style="width:150px">
        <el-option v-for="b in businessOptions" :key="b" :label="b" :value="b" />
      </el-select>
      <el-select v-model="filters.priority" placeholder="优先级" clearable style="width:110px">
        <el-option v-for="p in priorityOptions" :key="p" :label="p" :value="p" />
      </el-select>
      <el-select v-model="filters.iterationVersion" placeholder="迭代版本" clearable style="width:150px">
        <el-option v-for="v in iterVersionOptions" :key="v" :label="v" :value="v" />
      </el-select>
      <el-button @click="resetFilters">重置</el-button>
    </div>

    <!-- 表格 -->
    <div class="page-card pool-table-wrap">
      <el-table :data="filteredItems" v-loading="pool.loading" stripe border size="small" max-height="calc(100vh - 280px)">
        <el-table-column prop="summary" label="需求名称" min-width="180" fixed />
        <el-table-column prop="status" label="状态" width="160">
          <template #default="{ row }">
            <el-select
              v-if="canEditStatus && !isReqTerminal(row.status)"
              :model-value="row.status"
              size="small"
              style="width:140px"
              @change="(val) => handleInlineStatusChange(row, val)"
            >
              <el-option
                v-for="opt in inlineStatusOptions(row)"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
                :disabled="opt.disabled"
              />
            </el-select>
            <el-tag v-else :type="poolStatusType(row.status)" size="small">{{ row.status || '—' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="priority" label="优先级" width="80">
          <template #default="{ row }">
            <el-tag :type="priorityType(row.priority)" size="small">{{ row.priority || '—' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="business" label="所属业务" width="120" />
        <el-table-column prop="type" label="类型" width="80" />
        <el-table-column prop="requester" label="提出人" width="90" />
        <el-table-column prop="product_owner" label="对接产品" width="90" />
        <el-table-column prop="iteration_version" label="迭代版本" width="110" />
        <el-table-column prop="submitted_at" label="提出时间" width="110" />
        <el-table-column prop="expected_launch_at" label="期望上线" width="110" />
        <el-table-column prop="launched_at" label="上线时间" width="110" />
        <el-table-column prop="updated_at" label="更新时间" width="150" />
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button v-if="auth.can('pool.item.edit')" size="small" link type="primary" @click="openForm(row)">编辑</el-button>
            <el-button v-if="auth.can('pool.item.delete')" size="small" link type="danger" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 编辑/新增弹窗 -->
    <el-dialog v-model="formVisible" :title="editingId ? '编辑需求' : '新增需求'" width="720px" top="4vh" destroy-on-close>
      <el-form :model="formData" label-width="100px" size="default">
        <!-- 核心信息 -->
        <el-divider content-position="left">核心信息</el-divider>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="需求名称"><el-input v-model="formData.summary" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="需求状态">
              <el-select v-model="formData.status" style="width:100%" :disabled="formStatusLocked">
                <el-option
                  v-for="opt in formStatusOptions"
                  :key="opt.value"
                  :label="opt.label"
                  :value="opt.value"
                  :disabled="opt.disabled"
                />
              </el-select>
              <div v-if="formStatusLocked" class="status-lock-hint">终态需求不可再变更状态</div>
              <div v-else-if="!editingId" class="status-lock-hint status-lock-hint--info">主流程状态由关联/迭代联动写入，新建仅可选择「已接受」</div>
              <div v-else class="status-lock-hint status-lock-hint--info">主流程状态由关联/迭代联动写入，此处仅可手切到旁路状态</div>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="优先级">
              <el-select v-model="formData.priority" style="width:100%">
                <el-option v-for="p in priorityOptions" :key="p" :label="p" :value="p" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="所属业务">
              <el-select v-model="formData.business" filterable allow-create style="width:100%">
                <el-option v-for="b in businessOptions" :key="b" :label="b" :value="b" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="需求类型">
              <el-select v-model="formData.type" style="width:100%">
                <el-option v-for="t in typeOptions" :key="t" :label="t" :value="t" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="提出人"><el-input v-model="formData.requester" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="对接产品"><el-input v-model="formData.product_owner" /></el-form-item>
          </el-col>
        </el-row>

        <!-- 需求内容 -->
        <el-divider content-position="left">需求内容</el-divider>
        <el-form-item label="需求详述">
          <el-input v-model="formData.detail" type="textarea" :rows="4" />
        </el-form-item>
        <el-form-item label="价值说明">
          <el-input v-model="formData.value_note" type="textarea" :rows="3" />
        </el-form-item>

        <!-- 排期与评估 -->
        <el-divider content-position="left">排期与评估</el-divider>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="提出时间"><el-date-picker v-model="formData.submitted_at" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="期望上线"><el-date-picker v-model="formData.expected_launch_at" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="迭代版本">
              <el-select v-model="formData.iteration_version" filterable allow-create style="width:100%">
                <el-option v-for="v in iterVersionOptions" :key="v" :label="v" :value="v" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="是否定制">
              <el-select v-model="formData.customized" style="width:100%">
                <el-option label="是" value="是" />
                <el-option label="否" value="否" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="是否内审"><el-input v-model="formData.internal_review" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="是否涉及UI"><el-input v-model="formData.ui_involved" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="MRD"><el-input v-model="formData.mrd" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="成本预估"><el-input v-model="formData.cost_estimate" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="ROI"><el-input v-model="formData.roi" /></el-form-item>
          </el-col>
        </el-row>

        <!-- 交付跟踪 -->
        <el-divider content-position="left">交付跟踪</el-divider>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="PRD完成"><el-date-picker v-model="formData.prd_done_at" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="上线时间"><el-date-picker v-model="formData.launched_at" type="date" style="width:100%" value-format="YYYY-MM-DD" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="PRD地址"><el-input v-model="formData.prd_url" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="TAPD地址"><el-input v-model="formData.tapd_url" /></el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="备注"><el-input v-model="formData.extra_remark" type="textarea" :rows="2" /></el-form-item>
          </el-col>
        </el-row>
      </el-form>

      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">{{ editingId ? '保存' : '创建' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { usePoolStore, POOL_STATUS_OPTIONS, POOL_STATUS_DEFAULT, POOL_PRIORITY_OPTIONS, POOL_TYPE_OPTIONS, POOL_FIELDS } from '@/stores/pool'
import { useWorkspaceStore } from '@/stores/workspace'
import { useAuthStore } from '@/stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'
import { reqStatusType, isReqTerminal, REQ_DEFAULT } from '@/utils/status'

const REQ_BYPASS_OPTIONS = ['暂时挂起', '其他方式已解决', '已拒绝']

const auth = useAuthStore()

const pool = usePoolStore()
const workspace = useWorkspaceStore()

const statusOptions = POOL_STATUS_OPTIONS
const priorityOptions = POOL_PRIORITY_OPTIONS
const typeOptions = POOL_TYPE_OPTIONS

const businessOptions = computed(() => {
  const plNames = workspace.productLines.map((p) => p.name)
  const poolBiz = pool.uniqueValues('business')
  const set = new Set([...plNames, ...poolBiz])
  return [...set].sort()
})

const iterVersionOptions = computed(() => {
  const iterNames = workspace.iterations.map((i) => i.name)
  const poolIter = pool.uniqueValues('iteration_version')
  const set = new Set([...iterNames, ...poolIter])
  return [...set].sort()
})

const filters = reactive({ keyword: '', status: '', business: '', priority: '', iterationVersion: '' })

const filteredItems = computed(() => {
  return pool.items.filter((item) => {
    if (filters.keyword) {
      const kw = filters.keyword.toLowerCase()
      const text = `${item.summary} ${item.detail} ${item.requester} ${item.extra_remark}`.toLowerCase()
      if (!text.includes(kw)) return false
    }
    if (filters.status && item.status !== filters.status) return false
    if (filters.business && item.business !== filters.business) return false
    if (filters.priority && item.priority !== filters.priority) return false
    if (filters.iterationVersion && item.iteration_version !== filters.iterationVersion) return false
    return true
  })
})

function resetFilters() {
  Object.assign(filters, { keyword: '', status: '', business: '', priority: '', iterationVersion: '' })
}

const poolStatusType = reqStatusType

function priorityType(p) {
  if (p === 'P0') return 'danger'
  if (p === 'P1') return 'warning'
  if (p === 'P2') return ''
  return 'info'
}

const formVisible = ref(false)
const editingId = ref('')
const submitting = ref(false)
const formData = reactive({})

function emptyForm() {
  const obj = {}
  POOL_FIELDS.forEach((f) => { obj[f.key] = '' })
  return obj
}

function openForm(row) {
  if (row) {
    editingId.value = row.id
    Object.assign(formData, { ...row })
  } else {
    editingId.value = ''
    const empty = emptyForm()
    empty.status = POOL_STATUS_DEFAULT
    Object.assign(formData, empty)
  }
  formVisible.value = true
}

const canEditStatus = computed(() => auth.can('pool.item.edit'))

function inlineStatusOptions(row) {
  const opts = []
  if (row.status && !REQ_BYPASS_OPTIONS.includes(row.status)) {
    opts.push({ label: `${row.status}（主流程态）`, value: row.status, disabled: true })
  }
  REQ_BYPASS_OPTIONS.forEach((s) => {
    opts.push({ label: s, value: s, disabled: s === row.status })
  })
  return opts
}

async function handleInlineStatusChange(row, val) {
  if (val === row.status) return
  if (!REQ_BYPASS_OPTIONS.includes(val)) return
  try {
    await ElMessageBox.confirm(
      `确定将需求「${row.summary || row.id}」状态改为「${val}」？`,
      '状态变更',
      { type: 'warning', confirmButtonText: '确认', cancelButtonText: '取消' }
    )
    await pool.updateItem(row.id, { status: val })
    ElMessage.success(`已切换至「${val}」`)
  } catch (e) {
    if (e === 'cancel' || e?.action === 'cancel') {
      await pool.load()
      return
    }
    ElMessage.error(e?.response?.data?.error || e.message || '切换失败')
    await pool.load()
  }
}

const formStatusLocked = computed(() => !!editingId.value && isReqTerminal(formData.status))

const formStatusOptions = computed(() => {
  // 新建：默认只能「已接受」
  if (!editingId.value) {
    return [{ label: REQ_DEFAULT, value: REQ_DEFAULT, disabled: false }]
  }
  // 编辑终态：仅显示当前值
  if (isReqTerminal(formData.status)) {
    return [{ label: formData.status, value: formData.status, disabled: true }]
  }
  // 主流程非终态：当前值（禁用）+ 旁路 3 态可切换
  const opts = []
  if (formData.status && !REQ_BYPASS_OPTIONS.includes(formData.status)) {
    opts.push({ label: `${formData.status}（主流程态，不可手切）`, value: formData.status, disabled: true })
  }
  REQ_BYPASS_OPTIONS.forEach((s) => {
    opts.push({ label: s, value: s, disabled: s === formData.status })
  })
  return opts
})

async function handleSubmit() {
  if (!formData.summary || !formData.summary.trim()) {
    ElMessage.warning('请输入需求名称')
    return
  }
  submitting.value = true
  try {
    if (editingId.value) {
      await pool.updateItem(editingId.value, { ...formData })
      ElMessage.success('已保存')
    } else {
      await pool.createItem({ ...formData })
      ElMessage.success('已创建')
    }
    formVisible.value = false
  } catch (e) {
    ElMessage.error(e.message || '操作失败')
  } finally {
    submitting.value = false
  }
}

async function handleDelete(row) {
  try {
    await ElMessageBox.confirm(`确定删除「${row.summary}」？此操作不可恢复。`, '删除确认', { type: 'warning' })
    await pool.deleteItem(row.id)
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message || '删除失败')
  }
}

onMounted(() => {
  pool.load()
  workspace.load()
})
</script>

<style lang="scss" scoped>
.pool-page { display: flex; flex-direction: column; }

.pool-table-wrap { padding: 8px; }

.status-lock-hint {
  font-size: 12px;
  color: var(--warning);
  margin-top: 4px;
  line-height: 1.4;
}
.status-lock-hint--info {
  color: var(--text-tertiary);
}
</style>
