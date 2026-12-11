<template>
  <div class="login-root">
    <!-- Left panel -->
    <div class="login-left">
      <NuxtLink to="/" class="login-logo">
        <div class="logo-icon">
          <svg width="18" height="18" fill="none" stroke="white" stroke-width="2" viewBox="0 0 24 24"><path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0"/></svg>
        </div>
        <span class="logo-text">产品经理 AI 工作台</span>
      </NuxtLink>

      <div class="left-body">
        <h2 class="left-headline">欢迎回来<br>继续你的<br>产品需求工作</h2>
        <p class="left-sub">登录后管理需求文档、需求池，并在开通订阅后使用完整工作台能力。</p>
        <div class="left-stats">
          <div v-for="s in leftStats" :key="s.label" class="left-stat">
            <div class="left-stat-num">{{ s.value }}</div>
            <div class="left-stat-label">{{ s.label }}</div>
          </div>
        </div>
      </div>

      <p class="left-footer">© {{ new Date().getFullYear() }} 产品经理 AI 工作台 · 让需求协作更高效</p>
    </div>

    <!-- Right panel -->
    <div class="login-right">
      <div class="login-form-wrap">
        <!-- Mobile logo -->
        <NuxtLink to="/" class="mobile-logo">
          <div class="logo-icon" style="background:linear-gradient(135deg,var(--primary-600),#0ea5e9);">
            <svg width="18" height="18" fill="none" stroke="white" stroke-width="2" viewBox="0 0 24 24"><path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0"/></svg>
          </div>
          <span style="font-size:18px;font-weight:800;color:var(--gray-900);">产品经理 <span style="color:var(--primary-600);">AI 工作台</span></span>
        </NuxtLink>

        <h1 class="form-title">客户登录工作台</h1>
        <p class="form-subtitle">还没有账户？<NuxtLink to="/register" class="form-link">免费注册</NuxtLink></p>

        <!-- SSO 企业登录入口 -->
        <div class="sso-group">
          <a href="/api/sso/start" class="sso-btn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>使用 小西通行证 登录</span>
          </a>
        </div>
        <div class="form-divider">
          <span class="divider-line"></span>
          <span class="divider-text">或使用账号密码</span>
          <span class="divider-line"></span>
        </div>

        <!-- Form -->
        <form @submit.prevent="handleLogin" class="login-form">
          <!-- Error -->
          <Transition name="fade-slide">
            <div v-if="errorMsg" class="form-error">{{ errorMsg }}</div>
          </Transition>

          <div class="field">
            <label class="field-label">用户名 / 邮箱</label>
            <input v-model="form.email" type="text" placeholder="注册时填写的邮箱或用户名" class="field-input" required />
          </div>

          <div class="field">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <label class="field-label" style="margin:0;">密码</label>
              <a href="#" class="form-link" style="font-size:12px;">忘记密码？</a>
            </div>
            <div style="position:relative;">
              <input v-model="form.password" :type="showPwd ? 'text' : 'password'" placeholder="输入密码" class="field-input" required style="padding-right:48px;" />
              <button type="button" @click="showPwd = !showPwd" class="pwd-toggle">
                <svg v-if="!showPwd" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                <svg v-else width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
              </button>
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:8px;">
            <input v-model="form.remember" type="checkbox" id="remember" class="field-checkbox" />
            <label for="remember" style="font-size:14px;color:var(--gray-600);">保持登录状态</label>
          </div>

          <button type="submit" class="submit-btn" :class="{ loading: isLoading }" :disabled="isLoading">
            <span v-if="!isLoading">登录</span>
            <span v-else class="spinner"></span>
          </button>
        </form>

        <!-- Demo hint -->
        <div class="demo-hint">
          <span style="font-weight:600;">提示：</span> 注册后需管理员在管理后台人工开通订阅方可使用工作台。
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'empty' })
useHead({ title: '登录 — 产品经理 AI 工作台' })

const form = reactive({ email: '', password: '', remember: false })
const showPwd = ref(false)
const isLoading = ref(false)
const errorMsg = ref('')

const route = useRoute()
const { post } = usePmApi()
const auth = usePmAuth()

const leftStats = [
  { value: 'PRD', label: '需求文档' },
  { value: 'Pool', label: '需求池' },
  { value: 'AI', label: '协作增强' },
]

const SSO_ERROR_MESSAGES: Record<string, string> = {
  state: 'SSO 会话已过期，请重新点击「使用 小西通行证 登录」',
  verify: 'SSO 身份校验失败',
  exchange: '兑换工作台登录态失败',
  config: 'SSO 尚未配置完成，请联系管理员',
  empty: '未收到 SSO 登录凭证',
}

function readSsoError() {
  const kind = String(route.query.sso_error || '').trim()
  if (!kind || !import.meta.client) return
  const base = SSO_ERROR_MESSAGES[kind] || 'SSO 登录失败'
  const detail = String(route.query.msg || '').trim()
  errorMsg.value = detail ? `${base}：${detail}` : base
  const url = new URL(window.location.href)
  url.searchParams.delete('sso_error')
  url.searchParams.delete('msg')
  window.history.replaceState({}, '', url.pathname + url.search)
}

// 仅允许工作台域内的相对路径作为回跳目标，避免开放重定向
function safeRedirectFromQuery(): string {
  const raw = String(route.query.redirect || '').trim()
  if (!raw) return '/dashboard'
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/dashboard'
  return raw
}

onMounted(async () => {
  const isLogout = route.query.logout === '1' || route.query.logout === 'true'
  if (isLogout && import.meta.client) {
    auth.clearSession()
    const url = new URL(window.location.href)
    url.searchParams.delete('logout')
    window.history.replaceState({}, '', url.pathname + url.search)
    return
  }
  readSsoError()
  if (!auth.ready.value) await auth.validateAndLoad()
  if (auth.isLoggedIn.value && import.meta.client) {
    window.location.href = auth.consoleEntryUrl(safeRedirectFromQuery())
  }
})

async function handleLogin() {
  errorMsg.value = ''
  isLoading.value = true
  try {
    const data = await post<{ account: string, token: string }>('v1/auth/customer/login', {
      account: form.email,
      password: form.password,
    })
    if (import.meta.client) {
      auth.setSession(data.token, data.account)
      window.location.href = auth.consoleEntryUrl(safeRedirectFromQuery())
    }
  }
  catch (e: any) {
    errorMsg.value = e?.message || '登录失败，请检查账号密码'
  }
  finally {
    isLoading.value = false
  }
}
</script>

<style scoped>
.login-root {
  display: flex; min-height: 100vh;
  font-family: var(--font-sans);
}

/* Left */
.login-left {
  display: none;
  flex-direction: column; justify-content: space-between;
  width: 50%; padding: 40px 48px;
  background: linear-gradient(160deg, var(--primary-900) 0%, var(--primary-700) 60%, #0ea5e9 100%);
  color: #fff; position: relative; overflow: hidden;
}
.login-left::before {
  content: ''; position: absolute; inset: 0;
  background-image: radial-gradient(circle, rgba(255,255,255,.06) 1px, transparent 1px);
  background-size: 40px 40px;
}
@media (min-width: 1024px) { .login-left { display: flex; } }

.login-logo { display: flex; align-items: center; gap: 10px; position: relative; z-index: 2; }
.logo-icon { width: 36px; height: 36px; border-radius: 10px; background: rgba(255,255,255,.2); display: flex; align-items: center; justify-content: center; }
.logo-text { font-size: 20px; font-weight: 800; }

.left-body { position: relative; z-index: 2; }
.left-headline { font-size: clamp(28px, 3.5vw, 40px); font-weight: 900; line-height: 1.2; margin-bottom: 16px; }
.left-sub { font-size: 16px; color: rgba(255,255,255,.7); line-height: 1.65; margin-bottom: 40px; }
.left-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.left-stat { background: rgba(255,255,255,.1); backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,.2); border-radius: 14px; padding: 16px; }
.left-stat-num { font-size: 24px; font-weight: 800; line-height: 1; margin-bottom: 6px; }
.left-stat-label { font-size: 12px; color: rgba(255,255,255,.6); }

.left-footer { font-size: 12.5px; color: rgba(255,255,255,.35); position: relative; z-index: 2; }

/* Right */
.login-right {
  width: 100%; background: #fff;
  display: flex; align-items: center; justify-content: center;
  padding: 40px 24px; overflow-y: auto;
}
@media (min-width: 1024px) { .login-right { width: 50%; } }

.login-form-wrap { width: 100%; max-width: 420px; }

.mobile-logo { display: flex; align-items: center; gap: 10px; margin-bottom: 40px; }
@media (min-width: 1024px) { .mobile-logo { display: none; } }

.form-title { font-size: 28px; font-weight: 900; color: var(--gray-900); margin-bottom: 6px; letter-spacing: -.02em; }
.form-subtitle { font-size: 14.5px; color: var(--gray-500); margin-bottom: 28px; }
.form-link { color: var(--primary-600); font-weight: 600; }
.form-link:hover { text-decoration: underline; }

.sso-group { display: flex; flex-direction: column; gap: 10px; margin-bottom: 20px; }
.sso-btn {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  padding: 12px 20px; border: 1.5px solid var(--gray-200); border-radius: 12px;
  font-size: 14px; font-weight: 500; color: var(--gray-700);
  background: #fff; cursor: pointer; transition: all .18s;
}
.sso-btn:hover { background: var(--gray-50); border-color: var(--gray-300); }

.form-divider { display: flex; align-items: center; gap: 12px; margin-bottom: 24px; }
.divider-line { flex: 1; height: 1px; background: var(--gray-200); }
.divider-text { font-size: 12.5px; color: var(--gray-400); white-space: nowrap; }

.login-form { display: flex; flex-direction: column; gap: 18px; }
.form-error { background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 12px 16px; font-size: 14px; color: #dc2626; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field-label { font-size: 14px; font-weight: 600; color: var(--gray-700); }
.field-input {
  width: 100%; padding: 12px 16px; font-size: 14.5px;
  border: 1.5px solid var(--gray-200); border-radius: 12px;
  background: #fff; color: var(--gray-800);
  transition: border-color .2s, box-shadow .2s; outline: none;
}
.field-input:hover { border-color: var(--gray-300); }
.field-input:focus { border-color: var(--primary-500); box-shadow: 0 0 0 3px rgba(37,99,235,.12); }
.field-checkbox { width: 16px; height: 16px; border-radius: 4px; accent-color: var(--primary-600); cursor: pointer; }
.pwd-toggle { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: var(--gray-400); padding: 4px; }
.pwd-toggle:hover { color: var(--gray-600); }

.submit-btn {
  width: 100%; padding: 14px; font-size: 15px; font-weight: 700;
  background: var(--primary-600); color: #fff;
  border: none; border-radius: 12px; cursor: pointer;
  box-shadow: var(--shadow-blue); transition: all .18s;
  display: flex; align-items: center; justify-content: center;
  margin-top: 4px;
}
.submit-btn:hover:not(:disabled) { background: var(--primary-700); transform: translateY(-1px); }
.submit-btn:disabled { opacity: .7; cursor: not-allowed; }
.spinner { width: 18px; height: 18px; border: 2.5px solid rgba(255,255,255,.3); border-top-color: #fff; border-radius: 50%; animation: spin .7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.demo-hint { margin-top: 20px; background: var(--primary-50); border-radius: 12px; padding: 14px 16px; font-size: 13px; color: var(--primary-700); }

.fade-slide-enter-active, .fade-slide-leave-active { transition: all .25s ease; }
.fade-slide-enter-from, .fade-slide-leave-to { opacity: 0; transform: translateY(-6px); }
</style>
