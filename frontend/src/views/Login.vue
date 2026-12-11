<template>
  <div class="login-callback">
    <div class="login-callback__card" v-if="!error">
      <div class="spinner"></div>
      <p>正在验证登录信息…</p>
    </div>
    <div class="login-callback__card login-callback__card--error" v-else>
      <el-icon :size="40"><CircleCloseFilled /></el-icon>
      <h3>登录验证失败</h3>
      <p>{{ error }}</p>
      <el-button type="primary" @click="goToWebsite">返回登录</el-button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { devWebsiteUrl } from '@/utils/devOrigin'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const error = ref('')

// redirect 是 Vue 应用内路由（如 /docs）就走 router.replace；
// 否则（如 /prototype-preview.html 这种由服务端直接托管的页面）走整页跳转
function isInAppRoute(p) {
  if (!p || typeof p !== 'string') return true
  const path = p.split('?')[0].split('#')[0]
  if (path.endsWith('.html')) return false
  // 简单白名单：以已注册前缀开头视为应用内
  const APP_PREFIXES = ['/dashboard', '/docs', '/product-lines', '/pool', '/knowledge', '/mcp', '/sso-binding', '/team', '/upgrade', '/login', '/subscription-required']
  return APP_PREFIXES.some((pre) => path === pre || path.startsWith(pre + '/'))
}

function navigateTo(target) {
  // 仅允许同站相对路径，避免 open redirect
  if (!target || typeof target !== 'string' || !target.startsWith('/') || target.startsWith('//')) {
    router.replace('/dashboard')
    return
  }
  if (isInAppRoute(target)) {
    router.replace(target)
  } else {
    window.location.replace(target)
  }
}

onMounted(async () => {
  const { token, account, redirect } = route.query

  if (!token) {
    error.value = '缺少登录凭证，请从官网重新登录'
    return
  }

  auth.loginFromCallback(token, account || '')

  const valid = await auth.validateAndLoad()
  if (valid) {
    navigateTo(redirect || '/dashboard')
  } else {
    navigateTo(redirect || '/')
  }
})

function goToWebsite() {
  window.location.href = `${devWebsiteUrl()}/login`
}
</script>

<style lang="scss" scoped>
.login-callback {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--app-bg);
  padding: 24px;
}

.login-callback__card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  padding: 40px 36px;
  text-align: center;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  max-width: 380px;

  p {
    color: var(--text-secondary);
    font-size: 13.5px;
    margin: 0;
    line-height: 1.55;
  }
  h3 {
    font-size: 17px;
    font-weight: 600;
    color: var(--text);
    margin: 0;
    letter-spacing: -0.2px;
  }

  &--error {
    .el-icon { color: var(--danger); }
  }
}

.spinner {
  width: 32px;
  height: 32px;
  border: 2.5px solid var(--border);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }
</style>
