import axios from 'axios'
import { ElMessage } from 'element-plus'
import { devWebsiteUrl } from '@/utils/devOrigin'

const request = axios.create({
  baseURL: '',
  timeout: 15000,
})

request.interceptors.request.use((config) => {
  const token = localStorage.getItem('pm_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

request.interceptors.response.use(
  (response) => {
    return response.data
  },
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('pm_token')
      localStorage.removeItem('pm_user')
      window.location.href = `${devWebsiteUrl()}/login?logout=1`
      return Promise.reject(error)
    }

    if (!error.config?.skipErrorToast) {
      const msg =
        error.response?.data?.error ||
        error.message ||
        '请求失败'
      ElMessage.error(msg)
    }
    return Promise.reject(error)
  }
)

export default request
