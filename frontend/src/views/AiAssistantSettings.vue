<template>
  <div class="ai-set-page">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">AI API 设置</h1>
        <p class="page-header__desc">
          配置预览台「API 助手」引擎使用的个人 Token、Base URL 与默认模型。Token 仅保存在服务端（加密），不会出现在浏览器本地存储。
          Claude Code 引擎不依赖此项。
        </p>
      </div>
    </div>

    <el-alert
      v-if="!auth.canUseAiAssistant"
      type="warning"
      :closable="false"
      show-icon
      class="ai-set-alert"
      title="当前套餐不含预览台 AI 助手。请申请升级版后再配置。"
    />

    <el-card class="ai-set-card" shadow="never">
      <template #header>
        <span>LiteLLM / OpenAI 兼容接口</span>
      </template>

      <el-form label-position="top" @submit.prevent>
        <el-form-item label="Token（Bearer）">
          <el-input
            v-model="form.apiKey"
            type="password"
            show-password
            placeholder="sk-…（已配置时可留空不修改）"
            autocomplete="off"
          />
          <p class="ai-set-hint">
            状态：
            <el-tag size="small" :type="meta.configured ? 'success' : 'info'">
              {{ meta.configured ? `已配置 ${meta.prefix || 'Token'}` : '未配置' }}
            </el-tag>
            <span v-if="meta.updatedAt" class="ai-set-muted"> · 更新于 {{ meta.updatedAt }}</span>
          </p>
        </el-form-item>

        <el-form-item label="Base URL">
          <el-input v-model="form.baseUrl" placeholder="https://njlitellm.xiaoxitech.com" />
          <p class="ai-set-hint">将请求 <code>{Base URL}/v1/chat/completions</code></p>
        </el-form-item>

        <el-form-item label="默认模型">
          <div class="ai-set-model-row">
            <el-select
              v-model="form.model"
              filterable
              allow-create
              default-first-option
              placeholder="选择或输入模型名"
              style="flex: 1"
            >
              <el-option
                v-for="m in modelOptions"
                :key="m"
                :label="m"
                :value="m"
              />
            </el-select>
            <el-button :loading="loadingModels" @click="refreshModels">拉取模型列表</el-button>
          </div>
          <p class="ai-set-hint">
            预览台切到 API 助手后也可临时切换模型；此处为默认值。
            发送截图时：服务端会先用视觉模型短上下文识图，再交给此处选定的对话模型处理（无需手动切到视觉模型）。
          </p>
        </el-form-item>

        <div class="ai-set-actions">
          <el-button type="primary" :loading="saving" :disabled="!auth.canUseAiAssistant" @click="handleSave">
            保存
          </el-button>
          <el-button
            type="danger"
            plain
            :loading="clearing"
            :disabled="!meta.configured || !auth.canUseAiAssistant"
            @click="handleClear"
          >
            清除 Token
          </el-button>
        </div>
      </el-form>
    </el-card>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { aiLlmApi } from '@/api/aiLlm'

const auth = useAuthStore()
const saving = ref(false)
const clearing = ref(false)
const loadingModels = ref(false)
const SUGGESTED_MODELS = [
  'deepseek-v3.2',
  'deepseek/deepseek-v4-pro',
  'xiaoxi/GLM-5.2',
  'xiaoxi/Kimi-K2.6',
  'xiaoxi/PaddleOCR-VL',
  'xiaoxi/Qwen3.6-35B-A3B',
  'xiaoxi/glm-4.6v-flash',
  'xiaoxi/gpt-oss-120b',
  'xiaoxi/qwen3-14b',
]
const modelOptions = ref([...SUGGESTED_MODELS])
const meta = reactive({
  configured: false,
  prefix: '',
  updatedAt: '',
})
const form = reactive({
  apiKey: '',
  baseUrl: 'https://njlitellm.xiaoxitech.com',
  model: 'xiaoxi/GLM-5.2',
})

function mergeModelOptions(list, current) {
  const set = new Set(SUGGESTED_MODELS)
  ;(list || []).forEach((m) => {
    const s = String(m || '').trim()
    if (s) set.add(s)
  })
  if (current) set.add(String(current).trim())
  // 预置模型保持靠前
  const rest = Array.from(set).filter((m) => !SUGGESTED_MODELS.includes(m))
  modelOptions.value = [...SUGGESTED_MODELS, ...rest]
}

async function loadSettings() {
  try {
    const data = await aiLlmApi.getSettings()
    meta.configured = !!data.configured
    meta.prefix = data.prefix || ''
    meta.updatedAt = data.updatedAt || ''
    form.baseUrl = data.baseUrl || data.defaults?.baseUrl || form.baseUrl
    form.model = data.model || data.defaults?.model || form.model
    mergeModelOptions([...(data.suggestedModels || []), form.model], form.model)
  } catch (e) {
    ElMessage.error(e?.message || '加载设置失败')
  }
}

async function refreshModels() {
  loadingModels.value = true
  try {
    const data = await aiLlmApi.listModels()
    const ids = (data.models || []).map((m) => m.id || m).filter(Boolean)
    mergeModelOptions(ids, form.model)
    if (!ids.length) {
      ElMessage.info(data.message || '上游未返回模型列表，可手动输入模型名')
    }
  } catch (e) {
    ElMessage.warning(e?.message || '拉取模型列表失败，可手动输入')
  } finally {
    loadingModels.value = false
  }
}

async function handleSave() {
  saving.value = true
  try {
    const payload = {
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
    }
    if (form.apiKey.trim()) payload.apiKey = form.apiKey.trim()
    const data = await aiLlmApi.saveSettings(payload)
    meta.configured = !!data.configured
    meta.prefix = data.prefix || ''
    meta.updatedAt = data.updatedAt || ''
    form.apiKey = ''
    form.baseUrl = data.baseUrl || form.baseUrl
    form.model = data.model || form.model
    mergeModelOptions([form.model], form.model)
    ElMessage.success('已保存')
  } catch (e) {
    ElMessage.error(e?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function handleClear() {
  try {
    await ElMessageBox.confirm('确认清除已保存的 API Token？', '清除 Token', { type: 'warning' })
  } catch {
    return
  }
  clearing.value = true
  try {
    await aiLlmApi.clearToken()
    meta.configured = false
    meta.prefix = ''
    meta.updatedAt = ''
    form.apiKey = ''
    ElMessage.success('Token 已清除')
  } catch (e) {
    ElMessage.error(e?.message || '清除失败')
  } finally {
    clearing.value = false
  }
}

onMounted(async () => {
  await loadSettings()
  if (meta.configured) refreshModels()
})
</script>

<style scoped>
.ai-set-page {
  max-width: 720px;
}
.page-header {
  margin-bottom: 18px;
}
.page-header__title {
  margin: 0 0 8px;
  font-size: 22px;
}
.page-header__desc {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.ai-set-alert,
.ai-set-card {
  margin-bottom: 16px;
}
.ai-set-hint {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}
.ai-set-muted {
  color: var(--el-text-color-placeholder);
}
.ai-set-model-row {
  display: flex;
  gap: 8px;
  width: 100%;
  align-items: center;
}
.ai-set-actions {
  display: flex;
  gap: 10px;
  margin-top: 8px;
}
</style>
