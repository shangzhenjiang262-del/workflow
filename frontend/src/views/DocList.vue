<template>
  <div class="doc-list">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">需求文档管理</h1>
      </div>
      <div class="page-header__actions">
        <el-button v-if="auth.can('docs.document.create')" type="primary" @click="$router.push('/docs/new/edit')">新建需求文档</el-button>
      </div>
    </div>

    <div class="filter-bar">
      <el-input v-model="filters.keyword" placeholder="标题关键词" clearable style="width:220px" />
      <el-select v-model="filters.status" placeholder="状态" clearable style="width:130px">
        <el-option v-for="s in DOC_STATUS" :key="s" :label="s" :value="s" />
      </el-select>
      <el-select v-model="filters.iterationId" placeholder="迭代" clearable style="width:160px">
        <el-option v-for="it in workspace.sortedIterations" :key="it.id" :label="it.name" :value="it.id" />
      </el-select>
      <el-button @click="resetFilters">重置</el-button>
    </div>

    <div class="page-card doc-table-card">
      <el-table :data="filteredDocs" v-loading="workspace.loading" stripe border>
        <el-table-column label="ID" width="90" align="center">
          <template #default="{ row }">
            <span class="doc-short-id">{{ row.short_id ? 'D' + row.short_id : '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="title" label="文档标题" min-width="200">
          <template #default="{ row }">
            <router-link :to="`/docs/${row.id}/edit`" class="row-link">{{ row.title }}</router-link>
          </template>
        </el-table-column>
        <el-table-column label="产品线" width="180">
          <template #default="{ row }">
            <template v-if="getLineNames(row).length">
              <el-tag
                v-for="name in getLineNames(row)"
                :key="name"
                size="small"
                class="line-tag"
              >{{ name }}</el-tag>
            </template>
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column label="迭代" width="120">
          <template #default="{ row }">{{ getIterName(row.iteration_id) }}</template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="130">
          <template #default="{ row }">
            <el-select
              v-if="canEditStatus && row.status === '草稿'"
              :model-value="row.status"
              size="small"
              style="width:100px"
              @change="(val) => handleStatusChange(row, val)"
            >
              <el-option label="草稿" value="草稿" />
              <el-option label="已完成" value="已完成" />
            </el-select>
            <el-tag v-else :type="statusType(row.status)" size="small">{{ row.status || '草稿' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="updated_at" label="更新时间" width="180">
          <template #default="{ row }">{{ formatTime(row.updated_at) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" @click="openPreview(row)">预览台</el-button>
            <el-button v-if="auth.can('docs.document.edit')" size="small" link @click="$router.push(`/docs/${row.id}/edit`)">编辑</el-button>
            <el-button v-if="auth.can('docs.document.delete')" size="small" link type="danger" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, computed } from 'vue'
import { useWorkspaceStore } from '@/stores/workspace'
import { useAuthStore } from '@/stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'
import { DOC_STATUS, docStatusType } from '@/utils/status'
import request from '@/api/request'

const auth = useAuthStore()
const workspace = useWorkspaceStore()
const canEditStatus = computed(() => auth.can('docs.document.edit'))

async function handleStatusChange(row, val) {
  if (val === row.status) return
  if (val !== '已完成') return
  try {
    const preview = await request.post(`/api/documents/${row.id}/complete`, {})
    if (preview?.willCascade?.length) {
      const list = preview.willCascade.map((x) => `「${x.summary || x.id}」${x.from} → ${x.to}`).join('<br/>')
      await ElMessageBox.confirm(
        `文档「${row.title}」将切换至「已完成」，以下 ${preview.willCascade.length} 个需求状态联动：<br/><br/>${list}`,
        '完成确认',
        { type: 'warning', dangerouslyUseHTMLString: true, confirmButtonText: '确认完成', cancelButtonText: '取消' }
      )
    } else {
      await ElMessageBox.confirm(`文档「${row.title}」将切换至「已完成」，且不可改回草稿，确认继续？`, '完成确认', { type: 'warning' })
    }
    await request.post(`/api/documents/${row.id}/complete?confirm=1`, {})
    ElMessage.success('已切换至已完成')
    await workspace.load()
  } catch (e) {
    if (e === 'cancel' || e?.action === 'cancel') {
      await workspace.load()
      return
    }
    ElMessage.error(e?.response?.data?.error || e.message || '切换状态失败')
    await workspace.load()
  }
}

onMounted(() => { workspace.load() })

const filters = reactive({ keyword: '', status: '', iterationId: '' })
function resetFilters() { filters.keyword = ''; filters.status = ''; filters.iterationId = '' }

const filteredDocs = computed(() => {
  return workspace.documents.filter((d) => {
    if (filters.keyword && !(d.title || '').toLowerCase().includes(filters.keyword.toLowerCase())) return false
    if (filters.status && d.status !== filters.status) return false
    if (filters.iterationId && d.iteration_id !== filters.iterationId) return false
    return true
  })
})

function getLineName(id) {
  const pl = workspace.productLines.find((p) => p.id === id)
  return pl ? pl.name : '—'
}
// 文档可关联多个产品线：优先用数组 product_line_ids，回退到单数 product_line_id
function getLineNames(row) {
  const ids = Array.isArray(row.product_line_ids) && row.product_line_ids.length
    ? row.product_line_ids
    : (row.product_line_id ? [row.product_line_id] : [])
  return ids
    .map((id) => workspace.productLines.find((p) => p.id === id)?.name)
    .filter(Boolean)
}
function getIterName(id) {
  const it = workspace.iterations.find((i) => i.id === id)
  return it ? it.name : '—'
}

function formatTime(t) {
  if (!t) return '—'
  return t.replace('T', ' ').replace(/\.\d+Z$/, '').slice(0, 16)
}

const statusType = docStatusType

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
  // 先打开占位标签页，避免在 await 之后被浏览器拦截弹窗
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
</script>

<style lang="scss" scoped>
.doc-table-card { padding: 0; overflow: hidden; }
.line-tag { margin: 2px 4px 2px 0; }
.doc-short-id { font-family: JetBrains Mono, Consolas, monospace; color: #475569; font-weight: 600; }
</style>
