<template>
  <div class="doc-edit" v-loading="loading">
    <div class="page-header">
      <div class="page-header__left">
        <el-button @click="$router.push('/docs')" link>
          <el-icon><ArrowLeft /></el-icon> 返回列表
        </el-button>
        <h1 class="page-header__title">{{ isNew ? '新建需求文档' : '编辑需求文档' }}</h1>
      </div>
      <div class="page-header__actions">
        <el-button v-if="!isNew && doc.prototype_index_url" @click="openPreview" type="success">
          <el-icon><View /></el-icon> 进入预览台
        </el-button>
        <el-button v-if="auth.can(isNew ? 'docs.document.create' : 'docs.document.edit')" type="primary" @click="handleSave" :loading="saving">
          <el-icon><Check /></el-icon> 保存
        </el-button>
      </div>
    </div>

    <el-form :model="form" label-width="100px" class="edit-form">
      <!-- 关联需求池 -->
      <el-form-item label="关联需求池">
        <div class="pool-tags">
          <el-tooltip
            v-for="item in poolItems"
            :key="item.id"
            :content="reqAttachBlockReason(item)"
            :disabled="!isReqLocked(item.status) || form.poolItemIds.includes(item.id)"
            placement="top"
          >
            <el-check-tag
              :checked="form.poolItemIds.includes(item.id)"
              :disabled="isReqLocked(item.status) && !form.poolItemIds.includes(item.id)"
              @change="togglePoolItem(item)"
              class="pool-tag"
              :class="{ 'is-locked': isReqLocked(item.status) }"
            >
              <span class="pool-tag__summary">{{ item.summary || '未命名' }}</span>
              <span class="pool-tag__status">[{{ item.status || '已接受' }}]</span>
              <span v-if="poolUsage[item.id]" class="pool-tag__conflict">(已关联: {{ poolUsage[item.id] }})</span>
            </el-check-tag>
          </el-tooltip>
          <span v-if="poolItems.length === 0" class="pool-tags__empty">需求池暂无条目</span>
        </div>
      </el-form-item>

      <!-- 文档标题 -->
      <el-form-item label="文档标题">
        <el-input v-model="form.title" placeholder="请输入文档标题" clearable />
      </el-form-item>

      <!-- 产品线多选 -->
      <el-form-item label="产品线">
        <el-checkbox-group v-model="form.productLineIds">
          <el-checkbox-button
            v-for="pl in workspace.sortedProductLines"
            :key="pl.id"
            :value="pl.id"
          >{{ pl.name }}</el-checkbox-button>
        </el-checkbox-group>
      </el-form-item>

      <!-- 迭代选择 -->
      <el-form-item label="所属迭代">
        <el-select v-model="form.iterationId" placeholder="选择迭代">
          <el-option
            v-for="it in workspace.sortedIterations"
            :key="it.id"
            :label="it.name"
            :value="it.id"
          />
        </el-select>
      </el-form-item>

      <!-- 状态（新建时不显示，默认草稿） -->
      <el-form-item v-if="!isNew" label="状态">
        <template v-if="form.status === '已上线'">
          <el-tag type="success" size="default">已上线</el-tag>
          <span class="status-hint">已上线为终态，由迭代级联触发</span>
        </template>
        <template v-else>
          <el-select v-model="form.status" :disabled="form.status === '已完成'" style="width:180px">
            <el-option label="草稿" value="草稿" />
            <el-option label="已完成" value="已完成" />
          </el-select>
          <span v-if="form.status === '已完成'" class="status-hint">已完成不可改回草稿；上线由迭代级联</span>
          <span v-else-if="form.status === '草稿' && originalStatus === '草稿'" class="status-hint">切到「已完成」保存时会弹确认</span>
        </template>
      </el-form-item>

      <!-- Markdown 需求背景 -->
      <el-form-item label="需求背景">
        <el-input
          v-model="form.backgroundMd"
          type="textarea"
          :rows="18"
          placeholder="使用 Markdown 编写需求背景（保存后会同步到 需求背景.md）。完整 PRD 内容由预览台维护，不在此编辑。"
          class="body-textarea"
        />
      </el-form-item>
    </el-form>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWorkspaceStore } from '@/stores/workspace'
import { usePoolStore } from '@/stores/pool'
import { useAuthStore } from '@/stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@/api/request'
import { isReqLocked, isReqTerminal, isReqPaused } from '@/utils/status'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const workspace = useWorkspaceStore()
const pool = usePoolStore()

const isNew = computed(() => route.params.id === 'new')
const loading = ref(true)
const saving = ref(false)

const form = reactive({
  title: '',
  iterationId: '',
  productLineIds: [],
  poolItemIds: [],
  bodyMd: '',
  backgroundMd: '',
  status: '草稿',
})

const doc = ref({})
const poolItems = computed(() => pool.items)
const poolUsage = computed(() => workspace.getPoolItemUsage(isNew.value ? '' : route.params.id))
const originalStatus = ref('草稿')
const originalPoolIds = ref([])

function reqAttachBlockReason(item) {
  if (isReqTerminal(item.status)) return `需求处于终态「${item.status}」，不可关联`
  if (isReqPaused(item.status)) return '需求处于「暂时挂起」，请先恢复'
  return ''
}

onMounted(async () => {
  await Promise.all([workspace.load(), pool.load()])
  if (!isNew.value) {
    const found = workspace.documents.find((d) => d.id === route.params.id)
    if (found) {
      doc.value = found
      form.title = found.title || ''
      form.iterationId = found.iteration_id || ''
      form.productLineIds = Array.isArray(found.product_line_ids)
        ? [...found.product_line_ids]
        : (found.product_line_ids || found.product_line_id || '').split(',').filter(Boolean)
      form.poolItemIds = Array.isArray(found.pool_item_ids)
        ? [...found.pool_item_ids]
        : (found.pool_item_ids || found.pool_item_id || '').split(',').filter(Boolean)
      form.bodyMd = found.body_md || ''
      form.backgroundMd = found.background_md || ''
      form.status = found.status || '草稿'
      originalStatus.value = form.status
      originalPoolIds.value = [...form.poolItemIds]
    }
  } else {
    form.iterationId = workspace.currentIterationId || (workspace.iterations[0] && workspace.iterations[0].id) || ''
    form.productLineIds = workspace.productLines.length ? [workspace.productLines[0].id] : []
    originalStatus.value = '草稿'
    originalPoolIds.value = []
  }
  loading.value = false
})

function togglePoolItem(item) {
  const idx = form.poolItemIds.indexOf(item.id)
  if (idx >= 0) {
    form.poolItemIds.splice(idx, 1)
  } else {
    form.poolItemIds.push(item.id)
  }
  autoFillFromPool()
}

function autoFillFromPool() {
  if (form.poolItemIds.length === 0) return
  const selected = form.poolItemIds.map((id) => pool.getItem(id)).filter(Boolean)
  if (selected.length === 0) return

  if (selected.length === 1) {
    const item = selected[0]
    form.title = item.summary || form.title
    let body = ''
    if (item.detail) body += `### 需求详述\n\n${item.detail}\n\n`
    if (item.value_note) body += `### 价值说明\n\n${item.value_note}\n`
    form.backgroundMd = body || form.backgroundMd
  } else {
    form.title = selected.map((i) => i.summary || '').filter(Boolean).join('；')
    const sections = selected.map((item) => {
      let s = `## ${item.summary || '未命名'}\n\n`
      if (item.detail) s += `### 需求详述\n\n${item.detail}\n\n`
      if (item.value_note) s += `### 价值说明\n\n${item.value_note}\n`
      return s
    })
    form.backgroundMd = sections.join('\n---\n\n')
  }

  autoMatchProductLine(selected)
  autoMatchIteration(selected)
}

function autoMatchProductLine(selected) {
  selected.forEach((item) => {
    if (item.business) {
      const match = workspace.productLines.find(
        (pl) => pl.name === item.business || pl.code === item.business
      )
      if (match && !form.productLineIds.includes(match.id)) {
        form.productLineIds.push(match.id)
      }
    }
  })
}

function autoMatchIteration(selected) {
  const first = selected[0]
  if (first && first.iteration_version) {
    const match = workspace.iterations.find((i) => i.name === first.iteration_version)
    if (match) form.iterationId = match.id
  }
}

function poolIdsDiffer(a, b) {
  if (a.length !== b.length) return true
  const sa = new Set(a)
  for (const x of b) if (!sa.has(x)) return true
  return false
}

async function confirmAttachPoolPreview(docId, nextPoolIds) {
  // 预览 + 确认（仅在新增关联且会触发级联时弹窗）
  const preview = await request.post(`/api/documents/${docId}/attach-pool`, { poolItemIds: nextPoolIds })
  if (preview && preview.willCascade && preview.willCascade.length) {
    const list = preview.willCascade.map((x) => `「${x.summary || x.id}」${x.from} → ${x.to}`).join('<br/>')
    try {
      await ElMessageBox.confirm(
        `关联保存后，以下 ${preview.willCascade.length} 个需求状态将联动：<br/><br/>${list}`,
        '需求联动确认',
        { type: 'warning', dangerouslyUseHTMLString: true, confirmButtonText: '确认并保存', cancelButtonText: '取消' }
      )
    } catch {
      return false
    }
  }
  await request.post(`/api/documents/${docId}/attach-pool?confirm=1`, { poolItemIds: nextPoolIds })
  return true
}

async function confirmCompletePreview(docId) {
  const preview = await request.post(`/api/documents/${docId}/complete`, {})
  if (preview && preview.willCascade && preview.willCascade.length) {
    const list = preview.willCascade.map((x) => `「${x.summary || x.id}」${x.from} → ${x.to}`).join('<br/>')
    try {
      await ElMessageBox.confirm(
        `文档将切换至「已完成」，以下 ${preview.willCascade.length} 个需求状态联动：<br/><br/>${list}`,
        '完成确认',
        { type: 'warning', dangerouslyUseHTMLString: true, confirmButtonText: '确认完成', cancelButtonText: '取消' }
      )
    } catch {
      return false
    }
  } else {
    try {
      await ElMessageBox.confirm('文档将切换至「已完成」，且不可改回草稿，确认继续？', '完成确认', { type: 'warning' })
    } catch {
      return false
    }
  }
  await request.post(`/api/documents/${docId}/complete?confirm=1`, {})
  return true
}

async function handleSave() {
  if (!form.title.trim()) {
    ElMessage.warning('请输入文档标题')
    return
  }
  saving.value = true
  try {
    if (isNew.value) {
      // 新建：先创建空 pool 关联的文档，再走 attach-pool 触发级联
      const newDoc = await workspace.createDocument({
        title: form.title.trim(),
        iterationId: form.iterationId,
        productLineIds: form.productLineIds,
        poolItemIds: [],
        bodyMd: form.bodyMd,
        backgroundMd: form.backgroundMd,
        status: '草稿',
      })
      if (form.poolItemIds.length) {
        const ok = await confirmAttachPoolPreview(newDoc.id, form.poolItemIds)
        if (!ok) {
          ElMessage.info('已创建文档但未关联需求')
        }
      }
      ElMessage.success('文档已创建')
      router.replace(`/docs/${newDoc.id}/edit`)
      return
    }

    const docId = route.params.id

    // 1) 关联需求变化 → /attach-pool (级联改需求状态)
    if (poolIdsDiffer(originalPoolIds.value, form.poolItemIds)) {
      const ok = await confirmAttachPoolPreview(docId, form.poolItemIds)
      if (!ok) {
        ElMessage.info('已取消')
        return
      }
      originalPoolIds.value = [...form.poolItemIds]
    }

    // 2) 状态 草稿 → 已完成 → /complete
    if (originalStatus.value === '草稿' && form.status === '已完成') {
      const ok = await confirmCompletePreview(docId)
      if (!ok) {
        // 回退表单状态
        form.status = '草稿'
        ElMessage.info('已取消完成操作')
        return
      }
      originalStatus.value = '已完成'
      // 同步 store：避免随后的 PUT /api/workspace 把这条 status 又写回草稿
      const idx = workspace.documents.findIndex((d) => d.id === docId)
      if (idx !== -1) workspace.documents[idx].status = '已完成'
    }

    // 3) 其余字段（标题/迭代/产品线/正文/背景）走普通 updateDocument
    // 显式带上当前 status 以匹配后端快照
    await workspace.updateDocument(docId, {
      title: form.title.trim(),
      iteration_id: form.iterationId,
      product_line_ids: form.productLineIds,
      body_md: form.bodyMd,
      background_md: form.backgroundMd,
      status: originalStatus.value,
    })
    ElMessage.success('已保存')
    await Promise.all([workspace.load(), pool.load()])
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || e.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function openPreview() {
  const token = localStorage.getItem('pm_token') || ''
  if (!token) {
    ElMessage.error('登录已失效，请重新登录后再打开预览台')
    return
  }
  const docId = route.params.id
  const tab = window.open('about:blank', '_blank')
  try {
    const r = await fetch('/api/preview-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ documentId: docId }),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j?.data?.ticket) throw new Error(j?.error || '获取预览票失败')
    const url = `/prototype-preview.html?documentId=${encodeURIComponent(docId)}&ticket=${encodeURIComponent(j.data.ticket)}`
    if (tab) tab.location.href = url
    else window.open(url, '_blank')
  } catch (e) {
    if (tab) tab.close()
    ElMessage.error(e.message || '打开预览台失败')
  }
}
</script>

<style lang="scss" scoped>
.doc-edit { max-width: 960px; margin: 0 auto; }

/* Compact override for this page: title sits inline with back button */
.page-header__left {
  display: flex;
  align-items: center;
  gap: 12px;
}
.page-header__left .page-header__title {
  margin: 0;
}

.edit-form {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 24px 28px;
}

.pool-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 200px;
  overflow-y: auto;
  padding: 4px 0;

  &__empty {
    color: var(--text-tertiary);
    font-size: 13px;
  }
}

.pool-tag {
  cursor: pointer;
  &__summary { font-size: 12.5px; }
  &__status {
    font-size: 11px;
    color: var(--text-tertiary);
    margin-left: 4px;
  }
  &__conflict {
    font-size: 11px;
    color: var(--warning);
    margin-left: 4px;
  }
  &.is-locked {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.status-hint {
  font-size: 12px;
  color: var(--text-tertiary);
  margin-left: 12px;
}

.body-textarea {
  :deep(textarea) {
    font-family: var(--font-mono);
    line-height: 1.7;
    font-size: 13px;
  }
}
</style>
