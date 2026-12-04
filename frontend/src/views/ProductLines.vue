<template>
  <div class="product-lines">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">产品线</h1>
      </div>
      <div class="page-header__actions">
        <el-button
          v-if="auth.canAny('docs.product_line.view', 'docs.product_line.edit', 'docs.product_line.create', 'docs.product_line.delete')"
          type="primary"
          @click="openManager"
        >管理</el-button>
      </div>
    </div>

    <div class="page-card">
      <el-tabs
        v-if="workspace.sortedProductLines.length"
        v-model="activeLineId"
        class="line-tabs"
      >
        <el-tab-pane
          v-for="pl in workspace.sortedProductLines"
          :key="pl.id"
          :name="pl.id"
          :label="pl.name"
        >
          <el-table
            :data="getLineDocs(pl.id)"
            v-loading="workspace.loading"
            stripe
            border
            class="line-doc-table"
            empty-text="该产品线下暂无需求文档"
          >
            <el-table-column prop="title" label="文档标题" min-width="220">
              <template #default="{ row }">
                <span class="doc-title">{{ row.title }}</span>
              </template>
            </el-table-column>
            <el-table-column label="迭代" width="140">
              <template #default="{ row }">{{ getIterName(row.iteration_id) }}</template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="100">
              <template #default="{ row }">
                <el-tag :type="statusType(row.status)" size="small">{{ row.status || '草稿' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="updated_at" label="更新时间" width="180">
              <template #default="{ row }">{{ formatTime(row.updated_at) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button size="small" type="primary" @click="openPreview(row)">预览台</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
      <div v-else class="empty-hint" v-loading="workspace.loading">
        暂无产品线。点击右上角「管理」新增。
      </div>
    </div>

    <!-- 管理弹窗 -->
    <el-dialog v-model="managerVisible" title="产品线管理" width="680px">
      <el-table :data="localLines" border size="small">
        <el-table-column label="名称" min-width="180">
          <template #default="{ row }">
            <el-input v-model="row.name" size="small" />
          </template>
        </el-table-column>
        <el-table-column label="标识" width="160">
          <template #default="{ row }">
            <el-input v-model="row.code" size="small" />
          </template>
        </el-table-column>
        <el-table-column label="排序值" width="110">
          <template #default="{ row }">
            <el-input-number v-model="row.sort_value" size="small" :controls="false" style="width:80px" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button v-if="auth.can('docs.product_line.edit')" type="primary" size="small" link @click="handleLineSave(row)">保存</el-button>
            <el-button v-if="auth.can('docs.product_line.delete')" type="danger" size="small" link @click="handleLineDelete(row)" :disabled="!canDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-divider />
      <div class="add-row">
        <el-input v-model="newName" placeholder="新产品线名称" size="small" style="width:200px" />
        <el-input v-model="newCode" placeholder="标识" size="small" style="width:120px" />
        <el-input-number v-model="newSortValue" placeholder="排序" size="small" :controls="false" style="width:90px" />
        <el-button v-if="auth.can('docs.product_line.create')" type="primary" size="small" @click="handleLineAdd" :disabled="!newName.trim()">新增</el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import { useWorkspaceStore } from '@/stores/workspace'
import { useAuthStore } from '@/stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'

const auth = useAuthStore()
const workspace = useWorkspaceStore()

const activeLineId = ref('')

// ----- 工具函数 -----
function getLineDocs(plId) {
  return workspace.documents.filter((d) => {
    const ids = Array.isArray(d.product_line_ids)
      ? d.product_line_ids
      : (d.product_line_ids || d.product_line_id || '').split(',')
    return ids.includes(plId)
  })
}

function getIterName(id) {
  const it = workspace.iterations.find((i) => i.id === id)
  return it ? it.name : '—'
}

function formatTime(t) {
  if (!t) return '—'
  return t.replace('T', ' ').replace(/\.\d+Z$/, '').slice(0, 16)
}

function statusType(status) {
  if (status === '已完成') return 'success'
  if (status === '进行中') return 'warning'
  if (status === '待评审') return ''
  return 'info'
}

async function openPreview(doc) {
  const token = localStorage.getItem('pm_token') || ''
  if (!token) {
    ElMessage.error('登录已失效，请重新登录后再打开预览台')
    return
  }
  const tab = window.open('about:blank', '_blank')
  try {
    const r = await fetch('/api/preview-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ documentId: doc.id }),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j?.data?.ticket) throw new Error(j?.error || '获取预览票失败')
    const url = `/prototype-preview.html?documentId=${encodeURIComponent(doc.id)}&ticket=${encodeURIComponent(j.data.ticket)}`
    if (tab) tab.location.href = url
    else window.open(url, '_blank')
  } catch (e) {
    if (tab) tab.close()
    ElMessage.error(e.message || '打开预览台失败')
  }
}

// ----- 管理弹窗 -----
const managerVisible = ref(false)
const localLines = ref([])
const newName = ref('')
const newCode = ref('')
const newSortValue = ref(0)

function syncLocalLines() {
  localLines.value = workspace.productLines.map((p) => ({ ...p }))
}

function openManager() {
  syncLocalLines()
  managerVisible.value = true
}

function canDelete(row) {
  if (workspace.productLines.length <= 1) return false
  return !workspace.documents.some(
    (d) =>
      d.product_line_id === row.id ||
      (Array.isArray(d.product_line_ids) ? d.product_line_ids : (d.product_line_ids || '')).includes(row.id)
  )
}

async function handleLineSave(row) {
  try {
    await workspace.updateProductLine(row.id, { name: row.name, code: row.code, sort_value: row.sort_value })
    ElMessage.success('已保存')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

async function handleLineDelete(row) {
  try {
    await ElMessageBox.confirm(`确定删除产品线「${row.name}」？此操作不可恢复。`, '删除确认', { type: 'warning' })
    await workspace.deleteProductLine(row.id)
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message || '删除失败')
  }
}

async function handleLineAdd() {
  try {
    await workspace.addProductLine(newName.value.trim(), newCode.value.trim(), newSortValue.value || 0)
    newName.value = ''
    newCode.value = ''
    newSortValue.value = 0
    ElMessage.success('已新增')
  } catch (e) {
    ElMessage.error(e.message || '新增失败')
  }
}

// ----- 初始化 + 活跃 Tab 保持有效 -----
watch(
  () => workspace.sortedProductLines,
  (lines) => {
    syncLocalLines()
    if (!lines.length) {
      activeLineId.value = ''
      return
    }
    if (!lines.some((p) => p.id === activeLineId.value)) {
      activeLineId.value = lines[0].id
    }
  },
  { deep: true, immediate: false }
)

onMounted(async () => {
  await workspace.load()
  syncLocalLines()
  if (!activeLineId.value && workspace.sortedProductLines.length) {
    activeLineId.value = workspace.sortedProductLines[0].id
  }
})
</script>

<style lang="scss" scoped>
.empty-hint {
  padding: 60px 0;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 13.5px;
}

.line-doc-table { margin-top: 8px; }

.doc-title {
  color: var(--text);
  font-weight: 500;
}

.add-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
}

:deep(.line-tabs .el-tabs__nav-wrap::after) {
  background: var(--border);
  height: 1px;
}
:deep(.line-tabs .el-tabs__item) {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-secondary);
}
:deep(.line-tabs .el-tabs__item.is-active) { color: var(--brand); }
:deep(.line-tabs .el-tabs__active-bar) {
  height: 2px;
  background: var(--brand);
}
</style>
