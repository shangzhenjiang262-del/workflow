import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi } from '@/api/auth'
import { devWebsiteUrl } from '@/utils/devOrigin'

const TOKEN_KEY = 'pm_token'
const USER_KEY = 'pm_user'

export const useAuthStore = defineStore('auth', () => {
  const token = ref(localStorage.getItem(TOKEN_KEY) || '')
  const user = ref(JSON.parse(localStorage.getItem(USER_KEY) || 'null'))
  const loading = ref(false)

  const isLoggedIn = computed(() => !!token.value)
  const displayName = computed(() => user.value?.name || user.value?.account || '')
  const planTier = computed(() => user.value?.plan_tier || 'free')
  const accountKind = computed(() => user.value?.account_kind || 'owner')
  const isOwner = computed(() => user.value?.is_owner !== false && accountKind.value === 'owner')
  const isPlus = computed(() => planTier.value === 'plus')
  const isPro = computed(() => planTier.value === 'pro')
  const canManageTeam = computed(() => isPro.value && isOwner.value)
  const canUseAiAssistant = computed(() => isPlus.value || isPro.value)
  const planLabel = computed(() => {
    if (planTier.value === 'pro') return '专业版'
    if (planTier.value === 'plus') return '升级版'
    return '免费版'
  })
  const roleHint = computed(() => {
    if (accountKind.value === 'sub') {
      const owner = user.value?.owner_account || user.value?.owner_name || '主账号'
      return `子账号 · ${owner}`
    }
    return ''
  })

  const ssoBound = computed(() => !!user.value?.sso_bound)
  const ssoWxUid = computed(() => user.value?.sso_wx_uid || '')
  const ssoProfile = computed(() => ({
    avatar: user.value?.avatar || '',
    jobNum: user.value?.job_num || '',
    deps: user.value?.deps || [],
    position: user.value?.position || '',
  }))

  const grantedSet = computed(() => {
    if (isOwner.value) return null
    const list = user.value?.permissions?.granted || []
    const set = {}
    list.forEach((id) => {
      set[String(id)] = true
    })
    return set
  })

  function can(permId) {
    if (isOwner.value) return true
    if (!permId) return false
    return !!(grantedSet.value && grantedSet.value[String(permId)])
  }

  function canAny(...permIds) {
    if (isOwner.value) return true
    return permIds.some((id) => can(id))
  }

  function setToken(t) {
    token.value = t
    localStorage.setItem(TOKEN_KEY, t)
  }

  function setUser(u) {
    user.value = u
    localStorage.setItem(USER_KEY, JSON.stringify(u))
  }

  async function validateAndLoad() {
    if (!token.value) return false
    loading.value = true
    try {
      const data = await authApi.getProfile()
      setUser(data)
      return true
    } catch {
      clear()
      return false
    } finally {
      loading.value = false
    }
  }

  function loginFromCallback(t, account) {
    setToken(t)
    setUser({ account })
  }

  function clear() {
    token.value = ''
    user.value = null
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  }

  function logout() {
    clear()
    // 官网与工作台分属不同 origin，须通知官网清除 pm_token，避免 /login 自动跳回工作台
    window.location.href = `${devWebsiteUrl()}/login?logout=1`
  }

  return {
    token,
    user,
    loading,
    isLoggedIn,
    displayName,
    planTier,
    accountKind,
    isOwner,
    isPlus,
    isPro,
    canManageTeam,
    canUseAiAssistant,
    planLabel,
    roleHint,
    ssoBound,
    ssoWxUid,
    ssoProfile,
    grantedSet,
    can,
    canAny,
    setToken,
    setUser,
    validateAndLoad,
    loginFromCallback,
    logout,
  }
})
