<template>
  <div class="home">
    <header class="home-head">
      <h1 class="app-page-title">产品经理工作台</h1>
      <p class="app-page-subtitle">需求、迭代与文档一站式协作</p>
    </header>

    <div class="stats-row" v-if="!loading && showStats">
      <div v-if="canPool" class="stat-card stat-card--cyan">
        <div class="stat-card__label">需求池总数</div>
        <div class="stat-card__num">{{ poolTotal }}</div>
      </div>
      <div v-if="canPool" class="stat-card stat-card--indigo">
        <div class="stat-card__label">进行中需求数</div>
        <div class="stat-card__num">{{ inProgressReqsCount }}</div>
      </div>
      <div v-if="canPool" class="stat-card stat-card--green">
        <div class="stat-card__label">已上线需求数</div>
        <div class="stat-card__num">{{ launchedReqsCount }}</div>
      </div>
      <div v-if="canDocs" class="stat-card stat-card--amber">
        <div class="stat-card__label">需求文档草稿数</div>
        <div class="stat-card__num">{{ draftDocsCount }}</div>
      </div>
    </div>

    <div class="entry-row">
      <router-link v-if="canDocs" to="/docs" class="entry-card entry-card--purple">
        <div class="entry-card__icon">
          <el-icon :size="24"><Document /></el-icon>
        </div>
        <div class="entry-card__body">
          <h2 class="entry-card__title">需求文档管理</h2>
          <p class="entry-card__text">看板视图管理 PRD，按产品线/迭代分组、拖拽调整。</p>
        </div>
        <span class="entry-card__arrow">→</span>
      </router-link>

      <router-link v-if="canPool" to="/pool" class="entry-card entry-card--cyan">
        <div class="entry-card__icon">
          <el-icon :size="24"><List /></el-icon>
        </div>
        <div class="entry-card__body">
          <h2 class="entry-card__title">需求管理</h2>
          <p class="entry-card__text">维护需求池条目、状态与优先级，多维度筛选。</p>
        </div>
        <span class="entry-card__arrow">→</span>
      </router-link>

      <router-link v-if="canKnowledge" to="/knowledge" class="entry-card entry-card--green">
        <div class="entry-card__icon">
          <el-icon :size="24"><Collection /></el-icon>
        </div>
        <div class="entry-card__body">
          <h2 class="entry-card__title">知识库管理</h2>
          <p class="entry-card__text">按产品线管理参考文档与资料，支持多格式上传。</p>
        </div>
        <span class="entry-card__arrow">→</span>
      </router-link>
    </div>

    <div class="iter-panel" v-if="canDocs">
      <div class="iter-panel__head">
        <span class="iter-panel__title">进行中的迭代</span>
        <span class="iter-panel__hint">「设计中」「排期中」「开发中」「测试中」</span>
      </div>

      <div v-if="inProgressIterations.length" class="iter-kanban">
        <div
          v-for="it in inProgressIterations"
          :key="it.id"
          class="iter-col"
          :style="{ '--iter-accent': iterStatusColor(it.status) }"
        >
          <div class="iter-col__head">
            <span class="iter-col__name">{{ it.name }}</span>
            <el-tag size="small" effect="light" :style="iterTagStyle(it.status)">{{ it.status }}</el-tag>
          </div>
          <div class="iter-col__body">
            <div
              v-for="d in docsByIter(it.id)"
              :key="d.id"
              class="iter-card"
              @click="openPreview(d)"
            >
              <div class="iter-card__top">
                <span class="iter-card__title">{{ d.title || '未命名文档' }}</span>
                <el-tag size="small" :type="docStatusType(d.status)">{{ d.status || '草稿' }}</el-tag>
              </div>
              <div class="iter-card__meta">
                <span>{{ getLineNames(d) || '—' }}</span>
                <span class="iter-card__time">{{ formatTime(d.updated_at) }}</span>
              </div>
            </div>
            <div v-if="docsByIter(it.id).length === 0" class="iter-col__empty">暂无文档</div>
          </div>
        </div>
      </div>

      <div v-else class="iter-panel__empty iter-panel__empty--big">
        暂无「设计中」「排期中」「开发中」「测试中」状态的迭代
      </div>
    </div>

    <div v-if="!loading && !hasAnyEntry" class="home-empty">
      当前账号暂无可用功能模块，请联系主账号调整权限。
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '@/stores/workspace'
import { usePoolStore } from '@/stores/pool'
import { useKnowledgeStore } from '@/stores/knowledge'
import { useAuthStore } from '@/stores/auth'
import { docStatusType, iterStatusColor } from '@/utils/status'
import { Document, List, Collection } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'

const router = useRouter()
const auth = useAuthStore()
const workspace = useWorkspaceStore()
const poolStore = usePoolStore()
const knowledgeStore = useKnowledgeStore()
const loading = ref(true)

const canDocs = computed(() =>
  auth.canAny('docs.document.view', 'docs.product_line.view', 'docs.iteration.view')
)
const canPool = computed(() => auth.can('pool.item.view'))
const canKnowledge = computed(() => auth.can('knowledge.base.view'))
const showStats = computed(() => canDocs.value || canPool.value)
const hasAnyEntry = computed(() => canDocs.value || canPool.value || canKnowledge.value)

const poolTotal = computed(() => poolStore.items.length)
const IN_PROGRESS_REQ_STATUSES = new Set(['需求设计中', '进入开发'])
const inProgressReqsCount = computed(
  () => poolStore.items.filter((i) => IN_PROGRESS_REQ_STATUSES.has(i.status)).length
)
const launchedReqsCount = computed(
  () => poolStore.items.filter((i) => i.status === '已上线').length
)
const draftDocsCount = computed(
  () => workspace.documents.filter((d) => (d.status || '草稿') === '草稿').length
)

const IN_PROGRESS_ITER_STATUSES = new Set(['设计中', '排期中', '开发中', '测试中'])
const inProgressIterations = computed(() =>
  workspace.sortedIterations.filter((it) => IN_PROGRESS_ITER_STATUSES.has(it.status))
)

// 迭代状态标签配色：与「迭代管理」看板使用同一套 hex（淡色标签）
function iterTagStyle(status) {
  const c = iterStatusColor(status)
  return {
    '--el-tag-text-color': c,
    '--el-tag-border-color': c + '66',
    '--el-tag-bg-color': c + '1a',
  }
}

function docsByIter(iterId) {
  return workspace.documents.filter((d) => d.iteration_id === iterId)
}

function getLineName(id) {
  const pl = workspace.productLines.find((p) => p.id === id)
  return pl ? pl.name : '—'
}
// 文档可关联多个产品线：用数组 product_line_ids，回退到单数 product_line_id
function getLineNames(doc) {
  const ids = Array.isArray(doc.product_line_ids) && doc.product_line_ids.length
    ? doc.product_line_ids
    : (doc.product_line_id ? [doc.product_line_id] : [])
  return ids
    .map((id) => workspace.productLines.find((p) => p.id === id)?.name)
    .filter(Boolean)
    .join('、')
}

function formatTime(t) {
  if (!t) return ''
  return t.replace('T', ' ').replace(/\.\d+Z$/, '').slice(5, 16)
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

onMounted(async () => {
  const tasks = []
  if (canDocs.value) tasks.push(workspace.load())
  if (canPool.value) tasks.push(poolStore.load())
  if (canKnowledge.value) tasks.push(knowledgeStore.loadBases())
  await Promise.all(tasks)
  loading.value = false
})
</script>

<style lang="scss" scoped>
$tones: (
  0: #4f46e5,
  1: #8b5cf6,
  2: #06b6d4,
  3: #10b981,
  4: #f59e0b,
  5: #ef4444,
);

.home {
  width: 100%;
}

.home-head {
  margin-bottom: 28px;
}

/* ---------- Stats ---------- */
.stats-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 24px;
}

.stat-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px 18px;
  transition: border-color var(--t-fast);

  &:hover { border-color: var(--border-strong); }

  &__label {
    font-size: 12px;
    color: var(--text-tertiary);
    font-weight: 500;
    letter-spacing: 0.2px;
  }
  &__num {
    font-size: 28px;
    font-weight: 600;
    line-height: 1.15;
    margin-top: 8px;
    color: var(--text);
    letter-spacing: -0.5px;
    font-variant-numeric: tabular-nums;
  }

  /* Subtle colored dot in top-right corner */
  position: relative;
  &::after {
    content: '';
    position: absolute;
    top: 14px;
    right: 16px;
    width: 6px; height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  &--indigo { color: var(--brand); }
  &--cyan   { color: #0891b2; }
  &--amber  { color: var(--warning); }
  &--green  { color: var(--success); }
}

/* ---------- Entry shortcuts ---------- */
.entry-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 28px;
}

.entry-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  text-decoration: none;
  color: inherit;
  cursor: pointer;
  transition: border-color var(--t-fast), background-color var(--t-fast);

  &:hover {
    border-color: var(--border-strong);
    background: var(--surface);
  }

  &__icon {
    width: 36px;
    height: 36px;
    border-radius: var(--radius-md);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: var(--surface-hover);
    color: var(--text-secondary);
  }
  &--purple &__icon { background: #f3f0ff; color: #6d28d9; }
  &--cyan &__icon   { background: #ecfeff; color: #0e7490; }
  &--green &__icon  { background: #ecfdf5; color: #15803d; }

  &__body { flex: 1; min-width: 0; }
  &__title {
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
    margin: 0 0 2px;
    letter-spacing: -0.1px;
  }
  &__text {
    font-size: 12.5px;
    color: var(--text-tertiary);
    line-height: 1.5;
    margin: 0;
  }
  &__arrow {
    font-size: 16px;
    color: var(--text-disabled);
    transition: transform var(--t-fast), color var(--t-fast);
  }
  &:hover &__arrow { color: var(--text-secondary); transform: translateX(2px); }
}

/* ---------- Iteration kanban ---------- */
.iter-panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 18px 20px;
  min-height: 220px;
  display: flex;
  flex-direction: column;

  &__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
  }
  &__title {
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
    letter-spacing: -0.1px;
  }
  &__hint {
    font-size: 12px;
    color: var(--text-tertiary);
  }
  &__empty {
    font-size: 13px;
    color: var(--text-tertiary);
    text-align: center;
    padding: 10px 0;
  }
  &__empty--big {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-tertiary);
    font-size: 13.5px;
  }
}

.iter-kanban {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(260px, 1fr);
  gap: 12px;
  overflow-x: auto;
  padding-bottom: 6px;
  scroll-snap-type: x proximity;
}

.iter-col {
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
  overflow: hidden;
  scroll-snap-align: start;
  display: flex;
  flex-direction: column;
  min-height: 240px;
  max-height: 560px;
  position: relative;

  &::before {
    content: '';
    position: absolute;
    top: 0; left: 0;
    width: 3px; height: 100%;
    // 色条按迭代状态上色，与「迭代管理」看板保持一致
    background: var(--iter-accent, var(--brand));
  }

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 14px;
    font-weight: 600;
    border-bottom: 1px solid var(--border-subtle);
    background: var(--surface);
    flex-shrink: 0;
  }
  &__name {
    font-size: 13.5px;
    color: var(--text);
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  &__body {
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
    overflow-y: auto;
  }
  &__empty {
    text-align: center;
    padding: 18px 0;
    color: var(--text-disabled);
    font-size: 12px;
  }
}

.iter-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  cursor: pointer;
  transition: border-color var(--t-fast), background-color var(--t-fast);

  &:hover {
    border-color: var(--border-strong);
    background: var(--surface-muted);
  }

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
  }
  &__title {
    font-size: 13px;
    font-weight: 500;
    color: var(--text);
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  &__meta {
    display: flex;
    justify-content: space-between;
    font-size: 11.5px;
    color: var(--text-tertiary);
  }
  &__time { color: var(--text-disabled); }
}

.home-empty {
  margin-top: 24px;
  padding: 32px;
  text-align: center;
  color: var(--text-secondary);
  font-size: 13.5px;
  background: var(--surface);
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
}

@media (prefers-reduced-motion: reduce) {
  .stat-card,
  .entry-card,
  .entry-card__arrow,
  .iter-card { transition: none; }
}

@media (max-width: 1100px) {
  .stats-row { grid-template-columns: repeat(2, 1fr); }
  .entry-row { grid-template-columns: 1fr; }
}

@media (max-width: 720px) {
  .stats-row { grid-template-columns: 1fr; }
  .iter-kanban { grid-auto-columns: 85vw; }
}
</style>
