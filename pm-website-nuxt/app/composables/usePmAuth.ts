export interface PmUser {
  id?: number
  account: string
  name?: string
  role?: string
  status?: string
  avatar?: string
  job_num?: string
  position?: string
  deps?: Array<number | string>
  sso_bound?: boolean
  sso_wx_uid?: string
}

const TOKEN_KEY = 'pm_token'
const USER_KEY = 'pm_user'

export function usePmAuth() {
  const token = useState<string>('pm-auth-token', () => '')
  const user = useState<PmUser | null>('pm-auth-user', () => null)
  const ready = useState('pm-auth-ready', () => false)

  const isLoggedIn = computed(() => !!token.value)

  function readStorage() {
    if (!import.meta.client) return
    token.value = localStorage.getItem(TOKEN_KEY) || ''
    try {
      const raw = localStorage.getItem(USER_KEY)
      user.value = raw ? JSON.parse(raw) as PmUser : null
    }
    catch {
      user.value = null
    }
  }

  function setSession(t: string, account: string) {
    if (!import.meta.client) return
    token.value = t
    localStorage.setItem(TOKEN_KEY, t)
    const u: PmUser = { account }
    user.value = u
    localStorage.setItem(USER_KEY, JSON.stringify(u))
  }

  function clearSession() {
    token.value = ''
    user.value = null
    if (import.meta.client) {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
    }
  }

  async function validateAndLoad(): Promise<boolean> {
    readStorage()
    if (!token.value) {
      ready.value = true
      return false
    }
    try {
      const { apiBase } = usePmDevOrigin()
      const profile = await $fetch<PmUser>(`${apiBase()}auth/profile`, {
        headers: { Authorization: `Bearer ${token.value}` },
      })
      user.value = profile
      if (import.meta.client) {
        localStorage.setItem(USER_KEY, JSON.stringify(profile))
      }
      return true
    }
    catch {
      clearSession()
      return false
    }
    finally {
      ready.value = true
    }
  }

  function consoleEntryUrl(path = '/dashboard'): string {
    const { consoleUrl } = usePmDevOrigin()
    const base = consoleUrl()
    if (!token.value) return `${base}${path}`
    const account = encodeURIComponent(user.value?.account || '')
    const redirect = encodeURIComponent(path)
    return `${base}/login?token=${encodeURIComponent(token.value)}&account=${account}&redirect=${redirect}`
  }

  /** 清除官网会话并跳转登录页（工作台退出时通过 ?logout=1 触发） */
  function logoutToLogin() {
    clearSession()
    if (import.meta.client) {
      window.location.href = '/login?logout=1'
    }
  }

  return {
    token,
    user,
    ready,
    isLoggedIn,
    setSession,
    clearSession,
    validateAndLoad,
    consoleEntryUrl,
    logoutToLogin,
  }
}
