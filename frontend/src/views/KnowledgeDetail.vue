<template>
  <div class="kb-detail" v-loading="pageLoading">
    <div class="page-header">
      <div class="page-header__left">
        <el-button link type="primary" @click="$router.push('/knowledge')">← 返回列表</el-button>
        <h1 class="page-header__title">{{ kb?.name || '知识库' }}</h1>
        <p class="page-header__desc">{{ kb?.description || '—' }}</p>
        <div class="kb-tags" v-if="productLineLabels.length">
          <el-tag v-for="t in productLineLabels" :key="t" size="small">{{ t }}</el-tag>
        </div>
      </div>
      <div v-if="auth.can('knowledge.file.create')" class="page-header__actions">
        <el-dropdown trigger="click" @command="onUploadCommand">
          <el-button type="primary" :loading="uploading">
            <el-icon><Upload /></el-icon> 上传文件 <el-icon style="margin-left:4px"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="cat in uploadTargets"
                :key="cat.key"
                :command="cat.key"
              >
                <span style="margin-right:6px">{{ cat.emoji }}</span>
                上传到「{{ cat.label }}」
                <span style="color:#9ca3af;font-size:11px;margin-left:6px">{{ cat.subdirHint }}</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-dropdown trigger="click" @command="onUploadFolderCommand">
          <el-button :loading="uploading">
            <el-icon><FolderOpened /></el-icon> 上传文件夹 <el-icon style="margin-left:4px"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="cat in uploadTargets"
                :key="cat.key"
                :command="cat.key"
              >
                <span style="margin-right:6px">{{ cat.emoji }}</span>
                上传到「{{ cat.label }}」
                <span style="color:#9ca3af;font-size:11px;margin-left:6px">保留目录结构</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <input ref="hiddenFileInput" type="file" multiple style="display:none" @change="onHiddenInputChange" />
        <input ref="hiddenDirInput" type="file" webkitdirectory directory multiple style="display:none" @change="onDirInputChange" />
      </div>
    </div>

    <div class="upload-hint">
      支持 PDF / Word / Excel / PPT / HTML / Markdown / 纯文本 / CSV / 源代码及 zip 包，单文件最大 50MB；文件夹会保留目录结构，大批量建议打包成 zip 上传
    </div>

    <div v-if="uploadProgress.total > 0" class="upload-progress">
      <el-progress
        :percentage="Math.round((uploadProgress.done / uploadProgress.total) * 100)"
        :stroke-width="14"
        striped
        striped-flow
      />
      <span class="upload-progress__text">
        正在上传 {{ uploadProgress.done }} / {{ uploadProgress.total }}
        <template v-if="uploadProgress.current"> · {{ uploadProgress.current }}</template>
      </span>
    </div>

    <!-- 孤儿文件 / 基线覆盖率 banner -->
    <div v-if="coverage && coverage.counted" class="coverage-banner" :class="coverageBannerClass">
      <div class="coverage-banner__main">
        <strong>基线覆盖率 {{ coveragePercent }}%</strong>
        <span class="coverage-banner__sub">
          {{ coverage.registered }} / {{ coverage.counted }} 个文件已被 <code>{{ coverage.baseline || '参考基线.md' }}</code> 引用
          <template v-if="coverage.orphan > 0"> · <strong style="color:#dc2626">{{ coverage.orphan }} 个孤儿</strong>（未登记）</template>
          <template v-if="!coverage.baseline">（未检测到基线文件）</template>
        </span>
        <span class="coverage-banner__time">
          · 最近计算 {{ formatTime(coverage.computed_at) }}
          <template v-if="coverage.inflight"> · <em>正在重新计算...</em></template>
        </span>
      </div>
      <div class="coverage-banner__actions">
        <el-button v-if="coverage.orphan > 0" size="small" :type="showOrphanOnly ? 'primary' : 'default'" @click="toggleOrphanOnly">
          {{ showOrphanOnly ? '✓ 仅看孤儿' : '查看孤儿文件' }}
        </el-button>
        <el-button size="small" :loading="coverageRefreshing" @click="refreshCoverage">重新计算</el-button>
      </div>
    </div>

    <!-- 参考基线 全局索引 独立入口 -->
    <div v-if="baselineFile" class="baseline-entry">
      <div class="baseline-entry__icon">
        <el-icon :size="20"><Document /></el-icon>
      </div>
      <div class="baseline-entry__main">
        <div class="baseline-entry__title">{{ baselineFile.original_name }}</div>
        <div class="baseline-entry__desc">该知识库的全局索引（A 端品牌映射 / B 页面快照 / C Token 库）</div>
      </div>
      <div class="baseline-entry__actions">
        <el-button v-if="canPreview(baselineFile)" size="small" link @click="handlePreview(baselineFile)">预览</el-button>
        <el-button size="small" link type="primary" @click="handleDownload(baselineFile)">下载</el-button>
      </div>
    </div>

    <el-dialog v-model="addCategoryVisible" title="新建分类" width="420px" destroy-on-close>
      <el-form @submit.prevent>
        <el-form-item label="分类名">
          <el-input
            v-model="newCategoryName"
            placeholder="例：meetings、prd-archive、benchmark"
            maxlength="64"
            show-word-limit
            @keyup.enter="submitAddCategory"
          />
        </el-form-item>
        <div class="form-tip">
          只允许字母数字下划线连字符或中文，1~64 字。会在该知识库下建立同名子目录，Agent 即可识别。
        </div>
      </el-form>
      <template #footer>
        <el-button @click="addCategoryVisible = false">取消</el-button>
        <el-button type="primary" :loading="addingCategory" @click="submitAddCategory">创建</el-button>
      </template>
    </el-dialog>

    <!-- 面包屑 -->
    <div v-if="currentPath" class="kb-crumbs">
      <template v-for="(c, idx) in breadcrumbs" :key="c.path || '__root__'">
        <button
          type="button"
          class="kb-crumb"
          :class="{ 'is-current': idx === breadcrumbs.length - 1 }"
          @click="navigateTo(c.path)"
        >{{ c.label }}</button>
        <span v-if="idx < breadcrumbs.length - 1" class="kb-crumbs__sep">/</span>
      </template>
    </div>

    <!-- 根层级：分类卡片 -->
    <div v-if="!currentPath" class="category-grid" v-loading="knowledge.filesLoading">
      <div
        v-for="cat in rootCategories"
        :key="cat.key"
        class="category-card"
        @click="navigateTo(cat.prefix.replace(/\/$/, ''))"
      >
        <div class="category-card__head">
          <div class="category-card__icon" :style="{ background: cat.bg, color: cat.color }">
            <span class="category-card__emoji">{{ cat.emoji }}</span>
          </div>
          <span v-if="cat.warning" class="category-card__warn" :title="cat.warningTip">
            ⚠ {{ cat.warning }}
          </span>
        </div>
        <div class="category-card__title">{{ cat.label }}</div>
        <div class="category-card__meta">
          <span class="category-card__count">{{ cat.count }} 个文件</span>
          <span v-if="cat.lastUpdate" class="category-card__time">{{ formatTime(cat.lastUpdate) }}</span>
        </div>
      </div>
      <div
        v-if="auth.can('knowledge.file.create')"
        class="category-card category-card--add"
        @click="openAddCategory"
      >
        <div class="category-card__add-icon">+</div>
        <div class="category-card__add-text">自定义分类</div>
      </div>
    </div>

    <!-- 深层级：文件夹 + 文件 卡片 -->
    <div v-else class="browse-area" v-loading="knowledge.filesLoading">
      <div v-if="!browseItems.folders.length && !browseItems.files.length" class="browse-empty">
        当前目录为空
      </div>
      <div v-else class="category-grid">
        <div
          v-for="folder in browseItems.folders"
          :key="folder.fullPath"
          class="category-card category-card--folder"
          @click="navigateTo(folder.fullPath)"
        >
          <div class="category-card__head">
            <div class="category-card__icon" :style="{ background: '#fef3c7', color: '#d97706' }">
              <el-icon :size="18"><Folder /></el-icon>
            </div>
          </div>
          <div class="category-card__title" :title="folder.name">{{ folder.name }}</div>
          <div class="category-card__meta">
            <span class="category-card__count">{{ folder.count }} 个文件</span>
            <span v-if="folder.lastUpdate" class="category-card__time">{{ formatTime(folder.lastUpdate) }}</span>
          </div>
        </div>
        <div
          v-for="file in browseItems.files"
          :key="file.id"
          class="category-card category-card--file"
          @click="canPreview(file) ? handlePreview(file) : handleDownload(file)"
        >
          <div class="category-card__head">
            <div class="category-card__icon" :style="{ background: '#eff6ff', color: '#3b82f6' }">
              <el-icon :size="18"><Document /></el-icon>
            </div>
            <span class="category-card__ext">{{ extOf(file.original_name).toUpperCase() || 'FILE' }}</span>
          </div>
          <div class="category-card__title" :title="file.original_name">{{ file.original_name }}</div>
          <div class="category-card__meta">
            <span class="category-card__count">{{ formatSize(file.size_bytes) }}</span>
            <span class="category-card__file-actions" @click.stop>
              <el-button size="small" link type="primary" @click="handleDownload(file)">下载</el-button>
              <el-button
                v-if="auth.can('knowledge.file.delete') && file.storage_kind !== 'reference'"
                size="small"
                link
                type="danger"
                @click="handleDeleteFile(file)"
              >删除</el-button>
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useKnowledgeStore } from '@/stores/knowledge'
import { useWorkspaceStore } from '@/stores/workspace'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
import { downloadKnowledgeFile, listKnowledgeCategories, createKnowledgeCategory, getBaselineCoverage, refreshBaselineCoverage } from '@/api/knowledge'

const route = useRoute()
const router = useRouter()
const knowledge = useKnowledgeStore()
const workspace = useWorkspaceStore()

const kbId = computed(() => String(route.params.id || ''))
const kb = computed(() => knowledge.bases.find((b) => b.id === kbId.value))
const pageLoading = ref(true)
const uploading = ref(false)

// 当前浏览路径，例如 '' / 'code' / 'code/ipglobal-admin-web/src'
const currentPath = computed(() => String(route.query.path || '').replace(/^\/+|\/+$/g, ''))

const DEFAULT_CATEGORY_DEFS = [
  { key: 'all', label: '全部', emoji: '📚', bg: '#eef2ff', color: '#6366f1', prefix: null, isDefault: true },
  { key: 'code', label: '代码', emoji: '</>', bg: '#ecfdf5', color: '#10b981', prefix: 'code/', isDefault: true },
  { key: 'docs', label: '文档', emoji: '📄', bg: '#eff6ff', color: '#3b82f6', prefix: 'docs/', isDefault: true },
  { key: 'design', label: '设计稿', emoji: '🎨', bg: '#fdf4ff', color: '#a855f7', prefix: 'design/', isDefault: true },
  { key: 'competitor', label: '竞品', emoji: '🔍', bg: '#fef3c7', color: '#d97706', prefix: 'competitor/', isDefault: true },
]
const OTHER_CATEGORY_DEF = { key: 'other', label: '其他', emoji: '📦', bg: '#f3f4f6', color: '#6b7280', prefix: '__other__', isDefault: true }
const CUSTOM_PALETTE = [
  { bg: '#fef2f2', color: '#dc2626' },
  { bg: '#f0fdfa', color: '#0d9488' },
  { bg: '#fff7ed', color: '#ea580c' },
  { bg: '#faf5ff', color: '#9333ea' },
  { bg: '#f0f9ff', color: '#0284c7' },
]

const DEFAULT_KEYS = new Set(['all', 'code', 'docs', 'design', 'competitor', 'other'])
const customCategories = ref([])

const CATEGORY_DEFS = computed(() => {
  var customs = customCategories.value.map((c, idx) => ({
    key: c.name,
    label: c.name,
    emoji: '📁',
    bg: CUSTOM_PALETTE[idx % CUSTOM_PALETTE.length].bg,
    color: CUSTOM_PALETTE[idx % CUSTOM_PALETTE.length].color,
    prefix: c.name + '/',
    isDefault: false,
  }))
  return [...DEFAULT_CATEGORY_DEFS, ...customs, OTHER_CATEGORY_DEF]
})

const BASELINE_NAMES = new Set(['参考基线.md', 'baseline.md'])
const NEED_COMPANION_EXT = new Set(['pdf', 'doc', 'docx', 'ppt', 'pptx', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'figma'])

const productLineLabels = computed(() => {
  const ids = kb.value?.product_line_ids || []
  return ids.map((id) => workspace.productLines.find((p) => p.id === id)?.name).filter(Boolean)
})

function relPath(file) {
  const raw = String(file?.storage_path || file?.original_name || '')
  const top = kb.value?.name || ''
  if (!top) return raw
  const idx = raw.indexOf(top + '/')
  return idx >= 0 ? raw.slice(idx + top.length + 1) : raw
}

function categoryOf(file) {
  const p = relPath(file)
  for (const def of CATEGORY_DEFS.value) {
    if (def.key === 'all' || def.key === 'other') continue
    if (p.startsWith(def.prefix)) return def.key
  }
  return 'other'
}

const baselineFile = computed(() =>
  knowledge.files.find((f) => {
    const p = relPath(f)
    const name = String(f.original_name || '')
    return !p.includes('/') && BASELINE_NAMES.has(name)
  })
)

const categorizedFiles = computed(() => {
  const map = {}
  CATEGORY_DEFS.value.forEach((d) => (map[d.key] = []))
  knowledge.files.forEach((f) => {
    if (baselineFile.value && f.id === baselineFile.value.id) return
    const key = categoryOf(f)
    map[key].push(f)
    map.all.push(f)
  })
  return map
})

function extOf(name) {
  const n = String(name || '').toLowerCase()
  const i = n.lastIndexOf('.')
  return i >= 0 ? n.slice(i + 1) : ''
}

function missingCompanion(files) {
  // 同目录下 PDF/Word/PPT/PNG/JPG/Figma 应有同名 .md 配套
  const byPath = new Map()
  files.forEach((f) => byPath.set(relPath(f).toLowerCase(), f))
  const missing = []
  files.forEach((f) => {
    const ext = extOf(f.original_name)
    if (!NEED_COMPANION_EXT.has(ext)) return
    const rel = relPath(f)
    const stem = rel.replace(/\.[^./]+$/, '')
    const mdPath = (stem + '.md').toLowerCase()
    if (!byPath.has(mdPath)) missing.push(f.original_name)
  })
  return missing
}

const categories = computed(() =>
  CATEGORY_DEFS.value.map((def) => {
    const files = categorizedFiles.value[def.key] || []
    const missing = def.key === 'docs' || def.key === 'design' ? missingCompanion(files) : []
    const lastUpdate = files
      .map((f) => f.updated_at || f.created_at)
      .filter(Boolean)
      .sort()
      .pop()
    return {
      ...def,
      count: files.length,
      lastUpdate,
      warning: missing.length ? `${missing.length} 个未配套 MD` : '',
      warningTip: missing.length ? '建议为以下文件配同名 .md 转写/说明：\n' + missing.join('\n') : '',
    }
  })
)

// 根层级展示的分类卡片（跳过 'all' 与 'other'，且 prefix 必须存在）
const rootCategories = computed(() =>
  categories.value.filter((d) => d.key !== 'all' && d.key !== 'other' && d.prefix)
)

const coverage = ref(null)
const showOrphanOnly = ref(false)
const coverageRefreshing = ref(false)

const orphanIdSet = computed(() => {
  const s = new Set()
  ;(coverage.value?.orphanFiles || []).forEach((o) => s.add(o.id))
  return s
})

function applyOrphanFilter(files) {
  if (!showOrphanOnly.value) return files
  const ids = orphanIdSet.value
  return files.filter((f) => ids.has(f.id))
}

const PREVIEW_EXT = new Set(['md', 'markdown', 'txt', 'csv', 'html', 'htm'])

// 浏览视图：基于 currentPath 计算当前层级展示的「子文件夹」和「文件」
const browseItems = computed(() => {
  const prefix = currentPath.value ? currentPath.value + '/' : ''
  const baselineId = baselineFile.value?.id
  const folderMap = new Map() // name -> { name, fullPath, count, lastUpdate }
  const files = []
  let appliedFiles = applyOrphanFilter(knowledge.files)

  for (const f of appliedFiles) {
    if (baselineId && f.id === baselineId) continue
    const rel = relPath(f)
    if (!rel) continue
    // 必须在当前路径下
    if (prefix && !rel.startsWith(prefix)) continue
    const rest = prefix ? rel.slice(prefix.length) : rel
    if (!rest) continue
    const slashIdx = rest.indexOf('/')
    if (slashIdx === -1) {
      // 当前层级的直接文件
      files.push(f)
    } else {
      // 子文件夹
      const folderName = rest.slice(0, slashIdx)
      const fullPath = (prefix + folderName).replace(/\/$/, '')
      let entry = folderMap.get(folderName)
      if (!entry) {
        entry = { name: folderName, fullPath, count: 0, lastUpdate: null }
        folderMap.set(folderName, entry)
      }
      entry.count++
      const t = f.updated_at || f.created_at
      if (t && (!entry.lastUpdate || t > entry.lastUpdate)) entry.lastUpdate = t
    }
  }
  return {
    folders: Array.from(folderMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    files: files.sort((a, b) => String(a.original_name).localeCompare(String(b.original_name))),
  }
})

const breadcrumbs = computed(() => {
  const crumbs = [{ label: kb.value?.name || '全部', path: '' }]
  if (!currentPath.value) return crumbs
  const segs = currentPath.value.split('/').filter(Boolean)
  let acc = ''
  for (const s of segs) {
    acc = acc ? acc + '/' + s : s
    // 顶层用 category label 美化
    if (acc === s) {
      const def = CATEGORY_DEFS.value.find((d) => d.prefix === s + '/')
      crumbs.push({ label: def?.label || s, path: acc })
    } else {
      crumbs.push({ label: s, path: acc })
    }
  }
  return crumbs
})

function navigateTo(path) {
  router.replace({ query: { ...route.query, path: path || undefined } })
}

function goUp() {
  const segs = currentPath.value.split('/').filter(Boolean)
  segs.pop()
  navigateTo(segs.join('/'))
}

onMounted(async () => {
  try {
    await Promise.all([
      workspace.load(),
      knowledge.loadBases(),
      knowledge.loadFiles(kbId.value),
      loadCategories(),
      loadCoverage(),
    ])
  } finally {
    pageLoading.value = false
  }
})

function canPreview(row) {
  return PREVIEW_EXT.has(extOf(row?.original_name))
}

function formatDate(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return `${mm}/${dd} 更新`
  } catch {
    return ''
  }
}

function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / (1024 * 1024)).toFixed(1) + ' MB'
}

const hiddenFileInput = ref(null)
const hiddenDirInput = ref(null)
const pendingUploadCategory = ref('')
const uploadProgress = ref({ done: 0, total: 0, current: '' })

const uploadTargets = computed(() =>
  CATEGORY_DEFS.value
    .filter((d) => d.key !== 'all' && d.key !== 'other')
    .map((d) => ({ ...d, subdirHint: '→ ' + d.prefix.replace(/\/$/, '/') }))
    .concat([{ key: '__root__', emoji: '📁', label: '根目录（不分类）', subdirHint: '→ /' }])
)

const addCategoryVisible = ref(false)
const newCategoryName = ref('')
const addingCategory = ref(false)

const coveragePercent = computed(() => {
  if (!coverage.value || !coverage.value.counted) return 0
  return Math.round((coverage.value.registered / coverage.value.counted) * 100)
})

const coverageBannerClass = computed(() => {
  if (!coverage.value || !coverage.value.counted) return 'coverage-banner--info'
  const pct = coveragePercent.value
  if (pct >= 90) return 'coverage-banner--good'
  if (pct >= 60) return 'coverage-banner--warn'
  return 'coverage-banner--danger'
})

async function loadCoverage() {
  try {
    coverage.value = await getBaselineCoverage(kbId.value)
  } catch {
    coverage.value = null
  }
}

function toggleOrphanOnly() {
  showOrphanOnly.value = !showOrphanOnly.value
  if (showOrphanOnly.value) navigateTo('')
}

function formatTime(iso) {
  if (!iso) return '—'
  try {
    const d = new Date(iso.replace(' ', 'T') + 'Z')
    if (isNaN(d.getTime())) return iso
    const diff = (Date.now() - d.getTime()) / 1000
    if (diff < 60) return '刚刚'
    if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前'
    if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前'
    return Math.floor(diff / 86400) + ' 天前'
  } catch {
    return iso
  }
}

async function refreshCoverage() {
  coverageRefreshing.value = true
  try {
    await refreshBaselineCoverage(kbId.value)
    // 轮询缓存直到 dirty=false 或最多 5 次
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 800))
      await loadCoverage()
      if (coverage.value && !coverage.value.inflight && !coverage.value.dirty) break
    }
    ElMessage.success('已刷新')
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '刷新失败')
  } finally {
    coverageRefreshing.value = false
  }
}

function openAddCategory() {
  newCategoryName.value = ''
  addCategoryVisible.value = true
}

async function loadCategories() {
  try {
    const res = await listKnowledgeCategories(kbId.value)
    // 过滤掉默认分类 (它们已在 DEFAULT_CATEGORY_DEFS 中)
    customCategories.value = (res?.items || []).filter((c) => !['code', 'docs', 'design', 'competitor'].includes(c.name))
  } catch {
    customCategories.value = []
  }
}

async function submitAddCategory() {
  const name = newCategoryName.value.trim()
  if (!name) {
    ElMessage.warning('请填写分类名')
    return
  }
  addingCategory.value = true
  try {
    await createKnowledgeCategory(kbId.value, name)
    await loadCategories()
    addCategoryVisible.value = false
    navigateTo(name)
    ElMessage.success(`分类「${name}」已创建`)
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || e?.message || '创建失败')
  } finally {
    addingCategory.value = false
  }
}

function categoryFromKey(key) {
  return key === '__root__' ? '' : (CATEGORY_DEFS.value.find((d) => d.key === key)?.prefix || '').replace(/\/$/, '')
}

const IGNORED_PATH_SEG = new Set(['node_modules', '.git', '__MACOSX', '.DS_Store', '.idea'])

function isIgnoredPath(relPath) {
  return String(relPath || '').split('/').some((s) => IGNORED_PATH_SEG.has(s))
}

function onUploadCommand(key) {
  pendingUploadCategory.value = categoryFromKey(key)
  hiddenFileInput.value?.click()
}

function onUploadFolderCommand(key) {
  pendingUploadCategory.value = categoryFromKey(key)
  hiddenDirInput.value?.click()
}

// 单文件入口：支持多选；遇到 zip 询问是否解压导入
async function onHiddenInputChange(e) {
  const list = Array.from(e.target.files || [])
  e.target.value = ''
  if (!list.length) return

  const category = pendingUploadCategory.value
  if (list.length === 1 && /\.zip$/i.test(list[0].name)) {
    let extract = true
    try {
      await ElMessageBox.confirm(
        `检测到压缩包「${list[0].name}」，是否解压后按目录结构导入？`,
        '上传 zip',
        { confirmButtonText: '解压导入', cancelButtonText: '原样存为 zip', type: 'info', distinguishCancelAndClose: true }
      )
    } catch (action) {
      if (action === 'cancel') extract = false
      else return // 关闭弹窗 = 取消整个操作
    }
    if (extract) {
      await importZipFile(list[0], category)
      return
    }
  }

  await uploadFilesWithProgress(
    list.map((f) => ({ file: f, subdir: '' })),
    category
  )
}

// 文件夹入口：保留 webkitRelativePath 的目录层级
async function onDirInputChange(e) {
  const list = Array.from(e.target.files || [])
  e.target.value = ''
  if (!list.length) return

  const tasks = []
  let ignored = 0
  for (const f of list) {
    const rel = (f.webkitRelativePath || f.name).replace(/\\/g, '/')
    if (isIgnoredPath(rel)) { ignored++; continue }
    const parts = rel.split('/').filter(Boolean)
    const subdir = parts.slice(0, -1).join('/') // 去掉文件名，保留目录
    tasks.push({ file: f, subdir })
  }
  if (!tasks.length) {
    ElMessage.warning(ignored ? '所选文件夹内文件均被忽略（node_modules/.git 等）' : '文件夹为空')
    return
  }
  await uploadFilesWithProgress(tasks, pendingUploadCategory.value, ignored)
}

// 限并发逐个上传，带进度与结果汇总
async function uploadFilesWithProgress(tasks, category, ignoredCount = 0) {
  uploading.value = true
  uploadProgress.value = { done: 0, total: tasks.length, current: '' }
  let ok = 0
  const failed = []
  const CONCURRENCY = 4
  let cursor = 0

  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor++
      const t = tasks[idx]
      uploadProgress.value.current = t.subdir ? `${t.subdir}/${t.file.name}` : t.file.name
      try {
        await knowledge.uploadFile(kbId.value, t.file, { category, subdir: t.subdir })
        ok++
      } catch (err) {
        failed.push({ name: t.file.name, msg: err?.response?.data?.error || err?.message || '失败' })
      } finally {
        uploadProgress.value.done++
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, worker))
    const extra = [
      ignoredCount ? `忽略 ${ignoredCount}` : '',
      failed.length ? `失败 ${failed.length}` : '',
    ].filter(Boolean).join('，')
    if (failed.length) {
      ElMessage.warning(`已上传 ${ok}/${tasks.length}${extra ? '（' + extra + '）' : ''}`)
    } else {
      ElMessage.success(`已上传 ${ok} 个文件${extra ? '（' + extra + '）' : ''}`)
    }
  } finally {
    uploading.value = false
    uploadProgress.value = { done: 0, total: 0, current: '' }
  }
}

async function importZipFile(file, category) {
  uploading.value = true
  uploadProgress.value = { done: 0, total: 1, current: `解压 ${file.name}…` }
  try {
    const res = await knowledge.importZip(kbId.value, file, { category })
    const sk = res?.skipped || {}
    const skips = [
      sk.type ? `类型不支持 ${sk.type}` : '',
      sk.junk ? `忽略 ${sk.junk}` : '',
      sk.size ? `超限 ${sk.size}` : '',
      sk.duplicate ? `已存在 ${sk.duplicate}` : '',
    ].filter(Boolean).join('，')
    ElMessage.success(`已导入 ${res?.imported || 0} 个文件${skips ? '（' + skips + '）' : ''}`)
  } catch (err) {
    ElMessage.error(err?.response?.data?.error || err?.message || '解压导入失败')
  } finally {
    uploading.value = false
    uploadProgress.value = { done: 0, total: 0, current: '' }
  }
}

async function handleDownload(row) {
  try {
    await downloadKnowledgeFile(kbId.value, row.id, { filename: row.original_name })
  } catch {
    ElMessage.error('下载失败')
  }
}

async function handlePreview(row) {
  try {
    await downloadKnowledgeFile(kbId.value, row.id, { inline: true, filename: row.original_name })
  } catch {
    ElMessage.error('预览失败')
  }
}

async function handleDeleteFile(row) {
  await ElMessageBox.confirm(`确定删除文件「${row.original_name}」？`, '删除确认', { type: 'warning' })
  await knowledge.removeFile(kbId.value, row.id)
  ElMessage.success('已删除')
}
</script>

<style lang="scss" scoped>
/* Page header overrides: tighter, multi-line block */
.page-header {
  margin-bottom: 14px;
  align-items: flex-start;
}
.page-header__left {
  display: flex;
  flex-direction: column;
  align-items: flex-start;   /* 关键:防止 link button 被拉成全宽 */
  gap: 4px;
}
.page-header__left .el-button.is-link {
  margin-left: -8px;          /* 抵消 chip padding,让箭头对齐标题 */
  margin-bottom: 4px;
}
.page-header__title { margin: 4px 0 0; }
.page-header__desc { margin: 0; }

.kb-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.upload-hint {
  font-size: 12px;
  color: var(--text-tertiary);
  margin-bottom: 12px;
}

.upload-progress {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}
.upload-progress__text {
  font-size: 12px;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.coverage-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  margin-bottom: 12px;
  border-radius: var(--radius-md);
  font-size: 13px;
  border: 1px solid;

  &--good {
    background: var(--success-soft);
    border-color: rgba(22, 163, 74, 0.22);
    color: #166534;
  }
  &--warn {
    background: var(--warning-soft);
    border-color: rgba(217, 119, 6, 0.22);
    color: #92400e;
  }
  &--danger {
    background: var(--danger-soft);
    border-color: rgba(220, 38, 38, 0.22);
    color: #991b1b;
  }
  &--info {
    background: var(--info-soft);
    border-color: rgba(2, 132, 199, 0.22);
    color: #1e40af;
  }

  &__main {
    flex: 1;
    min-width: 0;
  }
  &__sub {
    font-size: 12px;
    color: inherit;
    opacity: 0.85;
    margin-left: 8px;
  }
  &__time {
    font-size: 11px;
    color: inherit;
    opacity: 0.65;
    margin-left: 8px;
    em { font-style: italic; }
  }
  &__actions {
    flex-shrink: 0;
    display: flex;
    gap: 6px;
  }
  code {
    background: rgba(0, 0, 0, 0.06);
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    font-size: 11px;
    font-family: var(--font-mono);
  }
}

.baseline-entry {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  position: relative;
  overflow: hidden;

  &::before {
    content: '';
    position: absolute;
    top: 0; left: 0;
    width: 3px; height: 100%;
    background: var(--brand);
  }

  &__icon {
    width: 32px;
    height: 32px;
    border-radius: var(--radius-md);
    background: var(--brand-soft);
    color: var(--brand);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  &__main {
    flex: 1;
    min-width: 0;
  }
  &__title {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--text);
    letter-spacing: -0.1px;
  }
  &__desc {
    font-size: 12px;
    color: var(--text-tertiary);
    margin-top: 2px;
  }
  &__actions {
    flex-shrink: 0;
    display: flex;
    gap: 4px;
  }
}

.form-tip {
  font-size: 12px;
  color: var(--text-tertiary);
  margin-top: -8px;
  margin-bottom: 4px;
  line-height: 1.5;
  padding-left: 4px;
}

/* 面包屑 */
.kb-crumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  margin-bottom: 14px;
  font-size: 13px;
}
.kb-crumb {
  background: transparent;
  border: 0;
  color: var(--text-secondary);
  font-size: 13px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  transition: background-color var(--t-fast), color var(--t-fast);
  &:hover {
    background: var(--surface-hover);
    color: var(--text);
  }
  &.is-current {
    color: var(--text);
    font-weight: 600;
    cursor: default;
  }
  &.is-current:hover { background: transparent; }
}
.kb-crumbs__sep {
  color: var(--text-disabled);
  font-size: 11px;
}

/* 卡片网格 */
.category-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
  min-height: 120px;
}

.category-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 14px 16px;
  cursor: pointer;
  transition: border-color var(--t-fast), box-shadow var(--t-fast);
  display: flex;
  flex-direction: column;
  min-height: 96px;

  &:hover {
    border-color: var(--border-strong);
    box-shadow: var(--shadow-xs);
  }

  &__head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 10px;
    min-height: 28px;
  }

  &__icon {
    width: 30px;
    height: 30px;
    border-radius: var(--radius-sm);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
  }

  &__emoji {
    font-size: 15px;
    line-height: 1;
  }

  &__warn {
    font-size: 11px;
    color: var(--warning);
    background: var(--warning-soft);
    padding: 2px 8px;
    border-radius: 999px;
    font-weight: 500;
  }

  &__ext {
    font-size: 10px;
    font-weight: 600;
    color: var(--text-secondary);
    background: var(--surface-hover);
    padding: 2px 6px;
    border-radius: var(--radius-xs);
    letter-spacing: 0.05em;
    font-family: var(--font-mono);
  }

  &__title {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--text);
    margin-bottom: 4px;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    word-break: break-all;
    letter-spacing: -0.1px;
  }

  &__meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    color: var(--text-tertiary);
  }

  &__file-actions {
    display: flex;
    gap: 2px;
  }

  &--add {
    border-style: dashed;
    color: var(--text-tertiary);
    align-items: center;
    justify-content: center;
    text-align: center;
    background: transparent;

    &:hover {
      border-color: var(--brand);
      color: var(--brand);
      background: var(--brand-soft);
    }
  }

  &__add-icon {
    font-size: 24px;
    font-weight: 300;
    line-height: 1;
    margin-bottom: 6px;
  }
  &__add-text {
    font-size: 13px;
    font-weight: 500;
  }
}

.browse-area { min-height: 200px; }

.browse-empty {
  text-align: center;
  padding: 64px 16px;
  color: var(--text-tertiary);
  background: var(--surface);
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
  font-size: 13.5px;
}
</style>
