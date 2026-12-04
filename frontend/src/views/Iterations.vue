<template>
  <div class="iterations">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">迭代管理</h1>
      </div>
      <div class="page-header__actions">
        <el-button
          v-if="auth.canAny('docs.iteration.view', 'docs.iteration.edit', 'docs.iteration.create', 'docs.iteration.delete')"
          type="primary"
          @click="openManager"
        >管理</el-button>
      </div>
    </div>

    <div class="page-card iter-wrap">
      <p class="kanban-desc">横向看板：每列为一个迭代；拖卡片可变更所属迭代。</p>
      <div class="kanban" v-loading="workspace.loading">
        <div
          v-for="it in workspace.sortedIterations"
          :key="it.id"
          class="kanban__col"
          :class="[`kanban__col--status-${iterStatusKey(it.status)}`, { 'is-drop-target': dropTarget === it.id }]"
          @dragover.prevent="onDragOver(it.id)"
          @dragleave="onDragLeave"
          @drop="onDropToIter($event, it.id)"
        >
          <div class="kanban__col-head">
            <span class="kanban__col-title">{{ it.name }}</span>
            <el-select
              v-if="auth.can('docs.iteration.edit') && it.status !== '已上线'"
              :model-value="it.status || '规划中'"
              size="small"
              class="kanban__col-status-select"
              :class="`kanban__col-status-select--${iterStatusKey(it.status)}`"
              @change="(val) => handleIterStatusChange(it, val)"
              @click.stop
            >
              <el-option v-for="s in ITER_STATUS_OPTIONS" :key="s" :label="s" :value="s" />
            </el-select>
            <el-tag v-else size="small" :type="iterStatusType(it.status)" effect="light">
              {{ it.status || '规划中' }}
            </el-tag>
          </div>
          <div class="kanban__col-body">
            <div
              v-for="doc in getIterDocs(it.id)"
              :key="doc.id"
              class="kanban__card"
              :class="{ 'is-dragging': draggingId === doc.id, 'is-clickable': canEdit }"
              draggable="true"
              @dragstart="onDragStart($event, doc)"
              @dragend="onDragEnd"
              @click="goEdit(doc)"
            >
              <div class="kanban__card-top">
                <div class="kanban__card-title">{{ doc.title }}</div>
                <div class="kanban__card-status-wrap">
                  <span class="kanban__card-label">状态</span>
                  <el-tag size="small" :type="statusType(doc.status)">{{ doc.status || '草稿' }}</el-tag>
                </div>
              </div>
              <div class="kanban__card-mid">
                <div class="kanban__card-field">
                  <span class="kanban__card-label">所属产品线</span>
                  <span class="kanban__card-value">{{ getLineNames(doc) }}</span>
                </div>
                <div class="kanban__card-field">
                  <span class="kanban__card-label">更新时间</span>
                  <span class="kanban__card-value">{{ formatTime(doc.updated_at) }}</span>
                </div>
              </div>
              <div class="kanban__card-bottom" @click.stop>
                <el-button size="small" type="primary" @click="openPreview(doc)">进入预览台</el-button>
                <el-button v-if="auth.can('docs.document.delete')" size="small" type="danger" plain @click="handleDelete(doc)">删除</el-button>
              </div>
            </div>
            <div v-if="getIterDocCount(it.id) === 0" class="kanban__empty">暂无文档</div>
          </div>
        </div>
        <div v-if="!workspace.sortedIterations.length && !workspace.loading" class="empty-hint">
          暂无迭代。点击右上角「管理」新增。
        </div>
      </div>
    </div>

    <!-- 管理弹窗 -->
    <el-dialog v-model="managerVisible" title="迭代管理" width="680px">
      <el-table :data="localIters" border size="small">
        <el-table-column label="名称" min-width="160">
          <template #default="{ row }">
            <el-input v-model="row.name" size="small" />
          </template>
        </el-table-column>
        <el-table-column label="备注" min-width="180">
          <template #default="{ row }">
            <el-input v-model="row.note" size="small" type="textarea" :rows="1" autosize />
          </template>
        </el-table-column>
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <el-select v-model="row.status" size="small" style="width:100px">
              <el-option
                v-for="s in ITER_STATUS_OPTIONS"
                :key="s"
                :label="s"
                :value="s"
              />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="排序值" width="110">
          <template #default="{ row }">
            <el-input-number v-model="row.sort_value" size="small" :controls="false" style="width:80px" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button v-if="auth.can('docs.iteration.edit')" type="primary" size="small" link @click="handleIterSave(row)">保存</el-button>
            <el-button v-if="auth.can('docs.iteration.delete')" type="danger" size="small" link @click="handleIterDelete(row)" :disabled="!canDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-divider />
      <div class="add-row">
        <el-input v-model="newName" placeholder="新迭代名称" size="small" style="width:180px" />
        <el-input v-model="newNote" placeholder="备注" size="small" style="width:160px" />
        <el-select v-model="newStatus" size="small" style="width:100px">
          <el-option v-for="s in ITER_STATUS_OPTIONS" :key="s" :label="s" :value="s" />
        </el-select>
        <el-input-number v-model="newSortValue" placeholder="排序" size="small" :controls="false" style="width:80px" />
        <el-button v-if="auth.can('docs.iteration.create')" type="primary" size="small" @click="handleIterAdd" :disabled="!newName.trim()">新增</el-button>
      </div>
    </el-dialog>

    <!-- 迭代上线批量确认 -->
    <el-dialog v-model="launchDialogVisible" title="迭代上线确认" width="640px" :close-on-click-modal="false">
      <div v-if="launchIter" class="launch-confirm">
        <p class="launch-confirm__intro">
          将迭代 <b>「{{ launchIter.name }}」</b> 切换到 <el-tag type="success" size="small">已上线</el-tag>。
          选中的文档会自动改为「已上线」，关联需求若全部文档都已上线也会同步联动。
        </p>

        <h4>本迭代下「已完成」文档（默认全选）</h4>
        <div v-if="launchPreview.completedDocs && launchPreview.completedDocs.length" class="launch-confirm__list">
          <el-checkbox-group v-model="launchSelected">
            <div v-for="d in launchPreview.completedDocs" :key="d.id" class="launch-confirm__row">
              <el-checkbox :value="d.id">{{ d.title }}</el-checkbox>
            </div>
          </el-checkbox-group>
        </div>
        <div v-else class="launch-confirm__empty">没有可上线的已完成文档</div>

        <h4 v-if="launchPreview.willReqLaunch && launchPreview.willReqLaunch.length">
          以下 {{ launchPreview.willReqLaunch.length }} 个需求会随之进入「已上线」
        </h4>
        <div v-if="launchPreview.willReqLaunch && launchPreview.willReqLaunch.length" class="launch-confirm__list">
          <div v-for="r in launchPreview.willReqLaunch" :key="r.id" class="launch-confirm__row">
            <span>「{{ r.summary || r.id }}」</span>
            <span class="launch-confirm__arrow">{{ r.from }} → {{ r.to }}</span>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="cancelLaunch">取消</el-button>
        <el-button
          type="primary"
          :loading="launching"
          @click="confirmLaunch"
          :disabled="(launchPreview.completedDocs && launchPreview.completedDocs.length > 0) && launchSelected.length === 0"
        >
          确认上线
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '@/stores/workspace'
import { useAuthStore } from '@/stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@/api/request'

const auth = useAuthStore()
const router = useRouter()
const workspace = useWorkspaceStore()

const canEdit = computed(() => auth.can('docs.document.edit'))

// ----- 看板：拖拽 -----
const draggingId = ref('')
const dropTarget = ref('')

function onDragStart(e, doc) {
  draggingId.value = doc.id
  e.dataTransfer.effectAllowed = 'move'
}
function onDragEnd() {
  draggingId.value = ''
  dropTarget.value = ''
}
function onDragOver(targetId) { dropTarget.value = targetId }
function onDragLeave() { dropTarget.value = '' }

async function onDropToIter(e, itId) {
  dropTarget.value = ''
  if (!draggingId.value) return
  await workspace.updateDocument(draggingId.value, { iteration_id: itId })
  ElMessage.success(`已移至「${getIterName(itId)}」`)
  draggingId.value = ''
}

// ----- 数据 + 格式 -----
function getIterDocs(itId) {
  return workspace.documents.filter((d) => d.iteration_id === itId)
}
function getIterDocCount(itId) { return getIterDocs(itId).length }

function getLineName(id) {
  const pl = workspace.productLines.find((p) => p.id === id)
  return pl ? pl.name : '—'
}
// 文档可关联多个产品线：用数组 product_line_ids，回退到单数 product_line_id
function getLineNames(doc) {
  const ids = Array.isArray(doc.product_line_ids) && doc.product_line_ids.length
    ? doc.product_line_ids
    : (doc.product_line_id ? [doc.product_line_id] : [])
  const names = ids
    .map((id) => workspace.productLines.find((p) => p.id === id)?.name)
    .filter(Boolean)
  return names.length ? names.join('、') : '—'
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

const ITER_STATUS_OPTIONS = ['规划中', '设计中', '排期中', '开发中', '测试中', '已上线']

function iterStatusType(status) {
  if (status === '已上线') return 'success'
  if (status === '测试中') return 'warning'
  if (status === '开发中') return 'warning'
  if (status === '排期中') return 'primary'
  if (status === '设计中') return 'primary'
  return 'info'
}

function iterStatusKey(status) {
  if (status === '已上线') return 'launched'
  if (status === '测试中') return 'testing'
  if (status === '开发中') return 'developing'
  if (status === '排期中') return 'scheduling'
  if (status === '设计中') return 'designing'
  return 'planning'
}

async function handleIterStatusChange(it, status) {
  if (status === it.status) return

  // 分支：开发中 → /enter-dev（关联需求 → 进入开发）
  if (status === '开发中') {
    try {
      const preview = await request.post(`/api/iterations/${it.id}/enter-dev`, {})
      if (preview?.willCascade?.length) {
        const list = preview.willCascade.map((x) => `「${x.summary || x.id}」${x.from} → ${x.to}`).join('<br/>')
        await ElMessageBox.confirm(
          `迭代「${it.name}」切换到「开发中」，以下 ${preview.willCascade.length} 个关联需求状态将联动：<br/><br/>${list}`,
          '需求联动确认',
          { type: 'warning', dangerouslyUseHTMLString: true, confirmButtonText: '确认并切换', cancelButtonText: '取消' }
        )
      } else {
        await ElMessageBox.confirm(`迭代「${it.name}」切换到「开发中」？无关联需求需联动。`, '状态变更', { type: 'info' })
      }
      await request.post(`/api/iterations/${it.id}/enter-dev?confirm=1`, {})
      ElMessage.success(`「${it.name}」已切换至「开发中」`)
      await workspace.load()
    } catch (e) {
      if (e === 'cancel' || e?.action === 'cancel') {
        await workspace.load()
        return
      }
      ElMessage.error(e?.response?.data?.error || e.message || '切换状态失败')
      await workspace.load()
    }
    return
  }

  // 分支：已上线 → /launch（文档批量上线 + 需求聚合上线）
  if (status === '已上线') {
    try {
      const preview = await request.post(`/api/iterations/${it.id}/launch`, {})
      launchPreview.value = preview
      launchIter.value = it
      launchSelected.value = (preview.completedDocs || []).map((d) => d.id)
      launchDialogVisible.value = true
    } catch (e) {
      ElMessage.error(e?.response?.data?.error || e.message || '获取上线预览失败')
      await workspace.load()
    }
    return
  }

  // 其余状态（规划中/设计中）→ 走普通更新
  try {
    await workspace.updateIteration(it.id, {
      name: it.name,
      note: it.note,
      sort_value: it.sort_value,
      status,
    })
    ElMessage.success(`「${it.name}」状态已更新为「${status}」`)
  } catch (e) {
    ElMessage.error(e.message || '更新状态失败')
  }
}

// ----- 迭代上线批量确认弹窗 -----
const launchDialogVisible = ref(false)
const launchPreview = ref({ completedDocs: [], willReqLaunch: [] })
const launchIter = ref(null)
const launchSelected = ref([])
const launching = ref(false)

async function confirmLaunch() {
  if (!launchIter.value) return
  launching.value = true
  try {
    await request.post(`/api/iterations/${launchIter.value.id}/launch?confirm=1`, {
      documentIds: launchSelected.value,
    })
    ElMessage.success(`「${launchIter.value.name}」已上线（文档 ${launchSelected.value.length} 个）`)
    launchDialogVisible.value = false
    await workspace.load()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || e.message || '上线失败')
  } finally {
    launching.value = false
  }
}

async function cancelLaunch() {
  launchDialogVisible.value = false
  // 回滚看板 select：触发响应式重读
  await workspace.load()
}

function goEdit(doc) {
  if (!canEdit.value) return
  router.push(`/docs/${doc.id}/edit`)
}

async function handleDelete(doc) {
  try {
    await ElMessageBox.confirm(`确定删除「${doc.title}」？此操作不可恢复。`, '删除确认', { type: 'warning' })
    await workspace.deleteDocument(doc.id)
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message || '删除失败')
  }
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
const localIters = ref([])
const newName = ref('')
const newNote = ref('')
const newSortValue = ref(0)
const newStatus = ref('规划中')

function syncLocalIters() {
  localIters.value = workspace.iterations.map((i) => ({
    ...i,
    status: i.status || '规划中',
  }))
}

function openManager() {
  syncLocalIters()
  managerVisible.value = true
}

function canDelete(row) {
  if (workspace.iterations.length <= 1) return false
  return !workspace.documents.some((d) => d.iteration_id === row.id)
}

async function handleIterSave(row) {
  try {
    await workspace.updateIteration(row.id, {
      name: row.name,
      note: row.note,
      sort_value: row.sort_value,
      status: row.status || '规划中',
    })
    ElMessage.success('已保存')
  } catch (e) {
    ElMessage.error(e.message || '保存失败')
  }
}

async function handleIterDelete(row) {
  try {
    await ElMessageBox.confirm(`确定删除迭代「${row.name}」？此操作不可恢复。`, '删除确认', { type: 'warning' })
    await workspace.deleteIteration(row.id)
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message || '删除失败')
  }
}

async function handleIterAdd() {
  try {
    await workspace.addIteration(
      newName.value.trim(),
      newNote.value.trim(),
      newSortValue.value || 0,
      newStatus.value || '规划中'
    )
    newName.value = ''
    newNote.value = ''
    newSortValue.value = 0
    newStatus.value = '规划中'
    syncLocalIters()
    ElMessage.success('已新增')
  } catch (e) {
    ElMessage.error(e.message || '新增失败')
  }
}

onMounted(async () => {
  await workspace.load()
  syncLocalIters()
})
</script>

<style lang="scss" scoped>
// 迭代生命周期：规划中 → 设计中 → 排期中 → 开发中 → 测试中 → 已上线
$iter-statuses: (
  planning:   #6366f1, // 规划中：靛蓝
  designing:  #8b5cf6, // 设计中：紫
  scheduling: #0ea5e9, // 排期中：天蓝
  developing: #f59e0b, // 开发中：橙
  testing:    #14b8a6, // 测试中：青
  launched:   #10b981, // 已上线：绿
);

.iter-wrap { padding: 18px 20px; }

.kanban-desc {
  font-size: 13px;
  color: var(--text-tertiary);
  margin: 0 0 14px;
  line-height: 1.55;
}

.empty-hint {
  flex: 1;
  text-align: center;
  padding: 40px 0;
  color: var(--text-tertiary);
  font-size: 13.5px;
}

.kanban {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  padding-bottom: 8px;
  min-height: 320px;

  &__col {
    flex: 0 0 280px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border);
    background: var(--surface-muted);
    display: flex;
    flex-direction: column;
    transition: border-color var(--t-fast), background-color var(--t-fast);
    position: relative;
    overflow: hidden;

    &::before {
      content: '';
      position: absolute;
      top: 0; left: 0;
      width: 3px; height: 100%;
      background: var(--brand);
    }

    @each $key, $color in $iter-statuses {
      &--status-#{$key}::before { background: $color; }
    }

    &.is-drop-target {
      border-color: var(--brand);
      background: var(--brand-soft);
    }
  }

  &__col-head {
    padding: 12px 14px;
    font-weight: 600;
    font-size: 13.5px;
    color: var(--text);
    border-bottom: 1px solid var(--border-subtle);
    background: var(--surface);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__col-status-select {
    width: 88px;
    flex-shrink: 0;

    :deep(.el-select__wrapper) {
      min-height: 22px;
      padding: 0 8px;
      border-radius: 999px;
      box-shadow: none !important;
      font-size: 11.5px;
      font-weight: 500;
      background: var(--surface-hover);
    }

    @each $key, $color in $iter-statuses {
      &--#{$key} :deep(.el-select__wrapper) {
        background: rgba($color, 0.12);
        color: $color;
      }
    }

    :deep(.el-select__placeholder),
    :deep(.el-select__selected-item) {
      color: inherit;
    }
  }

  &__col-title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__col-body {
    flex: 1;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 12px 14px;
    cursor: grab;
    transition: border-color var(--t-fast), box-shadow var(--t-fast);

    &.is-clickable { cursor: pointer; }
    &:active { cursor: grabbing; }

    &:hover {
      border-color: var(--border-strong);
      box-shadow: var(--shadow-xs);
    }

    &.is-dragging { opacity: 0.4; }
  }

  &__card-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 10px;
  }

  &__card-title {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--text);
    flex: 1;
    margin-right: 8px;
    letter-spacing: -0.1px;
  }

  &__card-status-wrap {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  &__card-mid {
    display: flex;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  &__card-field {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__card-label {
    font-size: 10.5px;
    color: var(--text-tertiary);
    font-weight: 500;
    letter-spacing: 0.2px;
  }

  &__card-value {
    font-size: 12px;
    color: var(--text-secondary);
    font-weight: 500;
  }

  &__card-bottom {
    display: flex;
    justify-content: flex-start;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--border-subtle);
  }

  &__empty {
    text-align: center;
    padding: 32px 16px;
    color: var(--text-disabled);
    font-size: 12.5px;
  }
}

.add-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
}

.launch-confirm {
  &__intro {
    font-size: 13px;
    color: var(--text-secondary);
    line-height: 1.55;
    margin: 0 0 12px;
  }
  h4 {
    margin: 16px 0 8px;
    font-size: 13px;
    color: var(--text);
    font-weight: 600;
  }
  &__list {
    background: var(--surface-muted);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    padding: 10px 12px;
    max-height: 160px;
    overflow-y: auto;
  }
  &__row {
    padding: 4px 0;
    font-size: 13px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  &__arrow {
    font-size: 12px;
    color: var(--text-tertiary);
    margin-left: 8px;
  }
  &__empty {
    background: var(--surface-muted);
    color: var(--text-tertiary);
    border-radius: var(--radius-sm);
    padding: 16px;
    text-align: center;
    font-size: 13px;
  }
}
</style>
