<template>
  <div class="sso-finish-root">
    <div class="finish-card" :class="{ 'finish-card-picker': mode === 'pick' }">
      <!-- 多账号选择 -->
      <div v-if="mode === 'pick'" class="finish-picker">
        <p class="picker-title">选择要进入的工作台</p>
        <p class="picker-sub">您的 SSO 身份关联了多个账号，请选择本次进入哪一个。</p>
        <div class="picker-list">
          <button
            v-for="acc in pickAccounts"
            :key="acc.id"
            type="button"
            class="picker-item"
            :disabled="picking"
            @click="choose(acc)"
          >
            <div class="picker-item-main">
              <span class="picker-item-name">{{ acc.name || acc.account }}</span>
              <span class="picker-item-badge" :class="acc.kind === 'owner' ? 'badge-owner' : 'badge-sub'">
                {{ acc.kind === 'owner' ? '主账号' : '子账号' }}
              </span>
            </div>
            <div class="picker-item-sub">
              <span>{{ acc.account }}</span>
              <span v-if="acc.kind === 'sub' && acc.parent_name"> · 隶属 {{ acc.parent_name }}</span>
            </div>
          </button>
        </div>
        <p v-if="errorMsg" class="picker-error">{{ errorMsg }}</p>
        <NuxtLink to="/login" class="finish-link" style="display:block; text-align:center; margin-top:18px;">取消，返回登录</NuxtLink>
      </div>

      <!-- 加载中 -->
      <div v-else-if="!errorMsg" class="finish-loading">
        <div class="spinner"></div>
        <p class="finish-text">正在完成 SSO 登录，跳转工作台…</p>
      </div>

      <!-- 错误 -->
      <div v-else class="finish-error">
        <p class="finish-error-title">登录中转失败</p>
        <p class="finish-error-msg">{{ errorMsg }}</p>
        <NuxtLink to="/login" class="finish-link">返回登录</NuxtLink>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'empty' })
useHead({
  title: 'SSO 登录中转 — 产品经理 AI 工作台',
  meta: [{ name: 'referrer', content: 'no-referrer' }],
})

interface PickAccount {
  id: string
  account: string
  name: string
  kind: 'owner' | 'sub'
  parent_name?: string
}

const route = useRoute()
const auth = usePmAuth()
const { post } = usePmApi()
const errorMsg = ref('')
const mode = ref<'loading' | 'pick' | 'error'>('loading')
const pickAccounts = ref<PickAccount[]>([])
const pickToken = ref('')
const redirect = ref('/dashboard')
const picking = ref(false)

function decodePickToken(token: string): PickAccount[] {
  try {
    const parts = token.split('.')
    if (parts.length !== 3 || !parts[1]) return []
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(padded + '='.repeat((4 - padded.length % 4) % 4))
    // atob 返回 latin1 字符串；后端用 UTF-8 编码 JSON，需要按字节流再用 UTF-8 解码，否则中文会乱码
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const json = new TextDecoder('utf-8').decode(bytes)
    const obj = JSON.parse(json)
    return Array.isArray(obj.accounts) ? obj.accounts : []
  } catch {
    return []
  }
}

function loginAndRedirect(token: string, account: string) {
  auth.setSession(token, account)
  window.location.href = auth.consoleEntryUrl(redirect.value)
}

async function choose(acc: PickAccount) {
  if (picking.value) return
  picking.value = true
  errorMsg.value = ''
  try {
    const data = await post<{ token: string, account: string }>('v1/auth/sso/pick', {
      pick_token: pickToken.value,
      account_id: acc.id,
    })
    loginAndRedirect(data.token, data.account)
  } catch (e: any) {
    errorMsg.value = e?.message || '选择失败，请重试'
  } finally {
    picking.value = false
  }
}

onMounted(() => {
  if (!import.meta.client) return
  redirect.value = String(route.query.redirect || '/dashboard').trim() || '/dashboard'
  const pick = String(route.query.pick || '').trim()
  if (pick) {
    pickToken.value = pick
    pickAccounts.value = decodePickToken(pick)
    if (!pickAccounts.value.length) {
      mode.value = 'error'
      errorMsg.value = '账号列表解析失败，请重新发起 SSO 登录'
      return
    }
    mode.value = 'pick'
    return
  }
  const token = String(route.query.token || '').trim()
  const account = String(route.query.account || '').trim()
  if (!token || !account) {
    window.location.href = '/login?sso_error=empty'
    return
  }
  loginAndRedirect(token, account)
})
</script>

<style scoped>
.sso-finish-root {
  min-height: 100vh;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(160deg, var(--primary-50) 0%, #fff 60%);
  font-family: var(--font-sans);
}
.finish-card {
  background: #fff; border-radius: 16px;
  padding: 40px 48px; min-width: 320px;
  box-shadow: 0 8px 32px rgba(0,0,0,.06);
  text-align: center;
}
.finish-card-picker {
  min-width: 420px;
  max-width: 480px;
  text-align: left;
  padding: 32px;
}
.finish-loading { display: flex; flex-direction: column; align-items: center; gap: 18px; }
.spinner {
  width: 32px; height: 32px;
  border: 3px solid var(--gray-200); border-top-color: var(--primary-600);
  border-radius: 50%; animation: spin .7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.finish-text { font-size: 15px; color: var(--gray-600); margin: 0; }
.finish-error-title { font-size: 18px; font-weight: 700; color: #dc2626; margin: 0 0 8px; }
.finish-error-msg { font-size: 14px; color: var(--gray-600); margin: 0 0 18px; }
.finish-link { color: var(--primary-600); font-weight: 600; }
.finish-link:hover { text-decoration: underline; }

.picker-title { font-size: 20px; font-weight: 800; color: var(--gray-900); margin: 0 0 6px; }
.picker-sub { font-size: 13.5px; color: var(--gray-500); margin: 0 0 18px; }
.picker-list { display: flex; flex-direction: column; gap: 10px; }
.picker-item {
  display: block; width: 100%; text-align: left;
  background: #fff; border: 1.5px solid var(--gray-200);
  border-radius: 12px; padding: 14px 16px; cursor: pointer;
  transition: all .15s;
}
.picker-item:hover:not(:disabled) {
  border-color: var(--primary-500);
  background: var(--primary-50);
  transform: translateY(-1px);
}
.picker-item:disabled { opacity: .6; cursor: not-allowed; }
.picker-item-main { display: flex; align-items: center; gap: 10px; }
.picker-item-name { font-size: 15px; font-weight: 700; color: var(--gray-900); }
.picker-item-badge {
  display: inline-flex; align-items: center;
  padding: 2px 8px; border-radius: 99px;
  font-size: 11px; font-weight: 700;
}
.badge-owner { background: #dcfce7; color: #166534; }
.badge-sub { background: #dbeafe; color: #1d4ed8; }
.picker-item-sub { font-size: 12.5px; color: var(--gray-500); margin-top: 4px; }
.picker-error {
  margin: 14px 0 0; padding: 10px 14px;
  background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px;
  font-size: 13px; color: #dc2626;
}
</style>
