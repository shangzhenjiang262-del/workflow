import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import request from '@/api/request'

const TOKEN_KEY = 'admin_token'
const USER_KEY = 'admin_user'

export const useAuthStore = defineStore('auth', () => {
  const token = ref(localStorage.getItem(TOKEN_KEY) || '')
  const user = ref(JSON.parse(localStorage.getItem(USER_KEY) || 'null'))

  const isLoggedIn = computed(() => !!token.value)
  const displayName = computed(() => user.value?.name || user.value?.username || '')

  function setAuth(t, u) {
    token.value = t
    user.value = u
    localStorage.setItem(TOKEN_KEY, t)
    localStorage.setItem(USER_KEY, JSON.stringify(u))
  }

  async function login(username, password) {
    const res = await request.post('/api/admin/login', { username, password })
    if (res.code !== 0) throw new Error(res.message)
    setAuth(res.data.token, { username: res.data.username, name: res.data.name })
    return res.data
  }

  function logout() {
    token.value = ''
    user.value = null
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  }

  return { token, user, isLoggedIn, displayName, login, logout }
})
