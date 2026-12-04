<template>
  <div class="kb-page">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">知识库管理</h1>
        <p class="page-header__desc">共 {{ knowledge.bases.length }} 个知识库，管理参考文档与上传资料</p>
      </div>
      <div class="page-header__actions">
        <el-button v-if="auth.can('knowledge.base.create')" type="primary" @click="openForm(null)">
          <el-icon><Plus /></el-icon> 新建知识库
        </el-button>
      </div>
    </div>

    <div class="kb-grid" v-loading="knowledge.loading">
      <router-link
        v-for="kb in knowledge.bases"
        :key="kb.id"
        :to="`/knowledge/${kb.id}`"
        class="kb-card"
      >
        <div class="kb-card__head">
          <div class="kb-card__icon">
            <el-icon :size="24"><Collection /></el-icon>
          </div>
          <span class="kb-card__arrow">→</span>
        </div>
        <h2 class="kb-card__title">{{ kb.name }}</h2>
        <p class="kb-card__desc">{{ kb.description || '暂无描述' }}</p>
        <div class="kb-card__tags" v-if="productLineLabels(kb).length">
          <el-tag v-for="t in productLineLabels(kb)" :key="t" size="small" type="info">{{ t }}</el-tag>
        </div>
        <div class="kb-card__foot">
          <span class="kb-card__time">更新 {{ formatDate(kb.updated_at) }}</span>
          <el-button v-if="auth.can('knowledge.base.edit')" size="small" link type="primary" @click.prevent="openForm(kb)">编辑</el-button>
          <el-button
            v-if="kb.name !== '项目参考库' && auth.can('knowledge.base.delete')"
            size="small"
            link
            type="danger"
            @click.prevent="handleDelete(kb)"
          >删除</el-button>
        </div>
      </router-link>
      <div v-if="!knowledge.loading && !knowledge.bases.length" class="kb-empty">
        暂无知识库，点击「新建知识库」开始
      </div>
    </div>

    <el-dialog v-model="formVisible" :title="editingId ? '编辑知识库' : '新建知识库'" width="520px" destroy-on-close>
      <el-form :model="formData" label-width="110px">
        <el-form-item label="知识库名称" required>
          <el-input v-model="formData.name" placeholder="例如：OkeyProxy 前端参考" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="适用产品线">
          <el-select v-model="formData.productLineIds" multiple filterable placeholder="可多选" style="width:100%">
            <el-option
              v-for="pl in workspace.productLines"
              :key="pl.id"
              :label="pl.name"
              :value="pl.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="formData.description" type="textarea" :rows="4" placeholder="用途、包含内容说明" />
        </el-form-item>
        <el-form-item v-if="!editingId" label="初始化结构">
          <el-checkbox v-model="formData.initStructure">
            自动创建 <code>code/ docs/ design/ competitor/</code> 子目录 + 参考基线.md 骨架
          </el-checkbox>
          <div class="form-tip">建议勾选；Agent 与分类卡片均基于这个目录约定工作。</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitForm">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, ref, reactive } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useKnowledgeStore } from '@/stores/knowledge'
import { useWorkspaceStore } from '@/stores/workspace'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const knowledge = useKnowledgeStore()
const workspace = useWorkspaceStore()

const formVisible = ref(false)
const editingId = ref(null)
const saving = ref(false)
const formData = reactive({
  name: '',
  description: '',
  productLineIds: [],
  initStructure: true,
})

onMounted(async () => {
  await Promise.all([workspace.load(), knowledge.loadBases()])
})

function productLineLabels(kb) {
  const ids = kb.product_line_ids || []
  return ids
    .map((id) => workspace.productLines.find((p) => p.id === id)?.name)
    .filter(Boolean)
}

function formatDate(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('zh-CN', { hour12: false })
  } catch {
    return iso
  }
}

function openForm(kb) {
  if (kb) {
    editingId.value = kb.id
    formData.name = kb.name
    formData.description = kb.description || ''
    formData.productLineIds = [...(kb.product_line_ids || [])]
  } else {
    editingId.value = null
    formData.name = ''
    formData.description = ''
    formData.productLineIds = []
    formData.initStructure = true
  }
  formVisible.value = true
}

async function submitForm() {
  const name = formData.name.trim()
  if (!name) {
    ElMessage.warning('请填写知识库名称')
    return
  }
  saving.value = true
  try {
    const payload = {
      name,
      description: formData.description,
      productLineIds: formData.productLineIds,
    }
    if (editingId.value) {
      await knowledge.updateBase(editingId.value, payload)
      ElMessage.success('已保存')
    } else {
      payload.initStructure = formData.initStructure
      await knowledge.createBase(payload)
      ElMessage.success(formData.initStructure ? '已创建并初始化目录结构' : '已创建')
    }
    formVisible.value = false
  } finally {
    saving.value = false
  }
}

async function handleDelete(kb) {
  await ElMessageBox.confirm(`确定删除知识库「${kb.name}」？将同时删除其中已上传的文件记录。`, '删除确认', {
    type: 'warning',
  })
  await knowledge.removeBase(kb.id)
  ElMessage.success('已删除')
}
</script>

<style lang="scss" scoped>
.kb-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
  min-height: 120px;
}

.kb-card {
  display: flex;
  flex-direction: column;
  padding: 18px 20px;
  background: var(--surface);
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  text-decoration: none;
  color: inherit;
  transition: border-color var(--t-fast), box-shadow var(--t-fast);

  &:hover {
    border-color: var(--border-strong);
    box-shadow: var(--shadow-sm);
  }

  &__head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 14px;
  }
  &__icon {
    width: 36px;
    height: 36px;
    border-radius: var(--radius-md);
    background: var(--success-soft);
    color: var(--success);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  &__arrow {
    color: var(--text-disabled);
    font-size: 16px;
  }
  &__title {
    font-size: 15px;
    font-weight: 600;
    margin: 0 0 6px;
    color: var(--text);
    letter-spacing: -0.1px;
  }
  &__desc {
    font-size: 13px;
    color: var(--text-tertiary);
    line-height: 1.55;
    margin: 0 0 12px;
    flex: 1;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 12px;
  }
  &__foot {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--text-tertiary);
  }
  &__time { flex: 1; }
}

.form-tip {
  font-size: 12px;
  color: var(--text-tertiary);
  margin-top: 4px;
  line-height: 1.5;
}

.kb-empty {
  grid-column: 1 / -1;
  text-align: center;
  padding: 48px;
  color: var(--text-tertiary);
  background: var(--surface);
  border-radius: var(--radius-lg);
  border: 1px dashed var(--border);
}
</style>
