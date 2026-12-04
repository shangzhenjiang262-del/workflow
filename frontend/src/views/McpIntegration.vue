<template>
  <div class="mcp-page">
    <div class="page-header">
      <div class="page-header__left">
        <h1 class="page-header__title">MCP 集成</h1>
        <p class="page-header__desc">
          配置 <code>pm-workflow</code> MCP 供 Cursor、Workflow Agent 等使用。须使用租户专属 API Key，仅可访问
          <code>prd/{short_id}/</code> 与 <code>reference/{short_id}/</code>。
          <template v-if="auth.accountKind === 'sub'">子账号请使用主账号生成的 Key。</template>
        </p>
      </div>
    </div>
    <el-alert
      v-if="auth.accountKind === 'sub'"
      type="info"
      :closable="false"
      show-icon
      class="mcp-alert"
      title="当前为子账号登录，生成/吊销 Key 请由主账号在 MCP 集成页操作。"
    />

    <el-card class="mcp-card" shadow="never">
      <template #header>
        <span>API Key 状态</span>
      </template>
      <el-descriptions :column="1" border>
        <el-descriptions-item label="租户 short_id">
          {{ auth.user?.short_id ?? '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="Key 状态">
          <el-tag :type="meta.configured ? 'success' : 'info'">
            {{ meta.configured ? '已配置' : '未配置' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item v-if="meta.configured" label="Key 前缀">
          {{ meta.prefix }}
        </el-descriptions-item>
        <el-descriptions-item v-if="meta.configured" label="创建时间">
          {{ meta.createdAt || '—' }}
        </el-descriptions-item>
      </el-descriptions>

      <div v-if="auth.accountKind !== 'sub'" class="mcp-card__actions">
        <el-button type="primary" :loading="creating" @click="handleCreate">
          {{ meta.configured ? '重新生成 Key' : '生成 Key' }}
        </el-button>
        <el-button v-if="meta.configured" type="danger" plain :loading="revoking" @click="handleRevoke">
          吊销 Key
        </el-button>
      </div>
    </el-card>

    <el-alert
      v-if="newKey"
      type="warning"
      :closable="false"
      show-icon
      class="mcp-alert"
      title="请立即复制并保存以下 Key（关闭后将无法再次查看完整内容）"
    >
      <div class="mcp-key-row">
        <code class="mcp-key">{{ newKey }}</code>
        <el-button type="primary" link @click="copyKey">复制</el-button>
      </div>
    </el-alert>

    <el-card class="mcp-card" shadow="never">
      <template #header>
        <span>Cursor 配置示例</span>
      </template>
      <p class="mcp-hint">请先在本机启动工作台服务（<code>cd server && npm start</code>），再配置 Cursor：</p>
      <el-alert
        v-if="setupHints.lan?.length"
        type="info"
        :closable="false"
        show-icon
        class="mcp-alert"
        title="PM_API_BASE 建议使用局域网地址（同网段其它设备可访问）"
      >
        <p class="mcp-hint mcp-hint--tight">
          推荐：<code>{{ setupHints.suggestedApiBase }}</code>
          <span v-if="setupHints.lan.length > 1">（本机另有：{{ setupHints.lan.slice(1).join('、') }}）</span>
        </p>
        <p class="mcp-hint mcp-hint--tight">仅本机 Cursor 使用时也可填：<code>{{ setupHints.localhost }}</code></p>
      </el-alert>
      <pre class="mcp-config">{{ configExample }}</pre>
      <el-button type="primary" link @click="copyConfig">复制配置 JSON</el-button>
    </el-card>

    <el-card class="mcp-card" shadow="never">
      <template #header>
        <span>Workflow Agent 配置示例</span>
      </template>
      <p class="mcp-hint">
        适用于 Workflow Agent 等支持 HTTP (Streamable) 的客户端。先在本机执行
        <code>cd server && npm start</code>，再执行
        <code>cd mcp-server && npm run build && npm run start:http</code>（或运行
        <code>launch-http.cmd</code>），然后刷新本页获取 MCP 地址。
      </p>
      <el-table :data="workflowFormRows" border size="small" class="mcp-table">
        <el-table-column prop="field" label="表单项" width="140" />
        <el-table-column prop="value" label="填写内容" />
      </el-table>
      <p class="mcp-hint">
        保存后重启 Agent 客户端。MCP HTTP 进程的环境变量 <code>PM_API_BASE</code> 须指向工作台 API（推荐
        <code>{{ setupHints.suggestedApiBase }}</code>）。
      </p>
    </el-card>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { mcpApi } from '@/api/mcp'
import { authApi } from '@/api/auth'

const auth = useAuthStore()
const meta = reactive({
  configured: false,
  prefix: '',
  createdAt: '',
})
const newKey = ref('')
const creating = ref(false)
const revoking = ref(false)
const setupHints = reactive({
  localhost: 'http://127.0.0.1:3765',
  lan: [],
  suggestedApiBase: 'http://127.0.0.1:3765',
  mcpLaunchCmd: '',
  mcpLaunchHttpCmd: '',
  mcpIndexJs: '',
  mcpHttpUrl: '',
  nodeExe: 'C:\\Program Files\\nodejs\\node.exe',
})

const configExample = computed(() => {
  const keyPlaceholder = newKey.value || 'pm_在此粘贴您的Key'
  const apiBase = setupHints.suggestedApiBase || setupHints.localhost
  const launch = setupHints.mcpLaunchCmd || '.\\\\mcp-server\\\\launch.cmd'
  return `{
  "mcpServers": {
    "pm-workflow": {
      "command": "${launch.replace(/\\/g, '\\\\')}",
      "args": [],
      "env": {
        "PM_WORKFLOW_API_KEY": "${keyPlaceholder}",
        "PM_API_BASE": "${apiBase}"
      }
    }
  }
}`
})

const workflowFormRows = computed(() => {
  const keyPlaceholder = newKey.value || 'pm_（工作台生成的完整 Key）'
  const mcpUrl = setupHints.mcpHttpUrl || '（请先启动 MCP HTTP 服务并刷新本页）'
  return [
    { field: '服务名称', value: 'pm-workflow' },
    { field: '传输类型', value: 'HTTP (Streamable)' },
    { field: 'URL', value: mcpUrl },
    { field: '描述', value: 'AI产品工作台' },
    { field: '请求头 Key', value: 'X-PM-Api-Key' },
    { field: '请求头 Value', value: keyPlaceholder },
    { field: 'AI 概要', value: 'AI产品团队需求规划与迭代协作工作台' },
    {
      field: '标签',
      value: '产品经理, product manager, pm, 产品工作台, workbench, ai产品, ai product, 人工智能产品, 工作流',
    },
  ]
})

async function loadSetupHints() {
  try {
    const data = await mcpApi.getSetupHints()
    setupHints.localhost = data.localhost || setupHints.localhost
    setupHints.lan = Array.isArray(data.lan) ? data.lan : []
    setupHints.suggestedApiBase = data.suggestedApiBase || setupHints.localhost
    setupHints.mcpLaunchCmd = data.mcpLaunchCmd || ''
    setupHints.mcpLaunchHttpCmd = data.mcpLaunchHttpCmd || ''
    setupHints.mcpIndexJs = data.mcpIndexJs || ''
    setupHints.mcpHttpUrl = data.mcpHttpUrl || ''
    setupHints.nodeExe = data.nodeExe || setupHints.nodeExe
  } catch {
    /* 服务未启动时保留默认 localhost */
  }
}

async function loadMeta() {
  try {
    const data = await mcpApi.getApiKeyMeta()
    meta.configured = !!data.configured
    meta.prefix = data.prefix || ''
    meta.createdAt = data.createdAt || ''
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || e.message || '加载失败')
  }
}

async function refreshProfile() {
  try {
    const profile = await authApi.getProfile()
    auth.setUser(profile)
  } catch {
    /* ignore */
  }
}

async function handleCreate() {
  if (meta.configured) {
    try {
      await ElMessageBox.confirm(
        '重新生成将使旧 Key 立即失效，Cursor 中需同步更新配置。是否继续？',
        '确认',
        { type: 'warning' }
      )
    } catch {
      return
    }
  }
  creating.value = true
  newKey.value = ''
  try {
    const data = await mcpApi.createApiKey()
    newKey.value = data.key || ''
    meta.configured = true
    meta.prefix = data.prefix || ''
    meta.createdAt = data.createdAt || ''
    ElMessage.success(data.message || '已生成')
    await refreshProfile()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || e.message || '生成失败')
  } finally {
    creating.value = false
  }
}

async function handleRevoke() {
  try {
    await ElMessageBox.confirm('吊销后 Cursor MCP 将无法访问您的数据，是否继续？', '确认', {
      type: 'warning',
    })
  } catch {
    return
  }
  revoking.value = true
  try {
    await mcpApi.revokeApiKey()
    meta.configured = false
    meta.prefix = ''
    meta.createdAt = ''
    newKey.value = ''
    ElMessage.success('已吊销')
    await refreshProfile()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || e.message || '吊销失败')
  } finally {
    revoking.value = false
  }
}

async function copyKey() {
  if (!newKey.value) return
  try {
    await navigator.clipboard.writeText(newKey.value)
    ElMessage.success('已复制 Key')
  } catch {
    ElMessage.warning('复制失败，请手动选择复制')
  }
}

async function copyConfig() {
  try {
    await navigator.clipboard.writeText(configExample.value)
    ElMessage.success('已复制配置')
  } catch {
    ElMessage.warning('复制失败')
  }
}

onMounted(async () => {
  await refreshProfile()
  await loadMeta()
  await loadSetupHints()
})
</script>

<style lang="scss" scoped>
.mcp-page {
  max-width: 880px;
}

.page-header__desc code {
  background: var(--surface-hover);
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  font-size: 12.5px;
  font-family: var(--font-mono);
  color: var(--text);
}

.mcp-card {
  margin-bottom: 16px;
  border-radius: var(--radius-lg) !important;
}

.mcp-card__actions {
  margin-top: 16px;
  display: flex;
  gap: 10px;
}

.mcp-alert {
  margin-bottom: 16px;
  border-radius: var(--radius-md);
}

.mcp-key-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.mcp-key {
  word-break: break-all;
  font-size: 12.5px;
  font-family: var(--font-mono);
  background: var(--warning-soft);
  color: var(--warning);
  padding: 8px 12px;
  border-radius: var(--radius-sm);
}

.mcp-hint {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0 0 12px;
  line-height: 1.55;

  &--tight { margin: 4px 0 0; }

  code {
    background: var(--surface-hover);
    padding: 2px 6px;
    border-radius: var(--radius-xs);
    font-size: 12px;
    font-family: var(--font-mono);
    color: var(--text);
  }
}

.mcp-table { margin-bottom: 12px; }
.mcp-desc { margin-bottom: 12px; }

.mcp-config {
  background: #0a0a0a;
  color: #e5e5e5;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  font-size: 12px;
  font-family: var(--font-mono);
  overflow-x: auto;
  margin: 0 0 12px;
  line-height: 1.6;
}
</style>
