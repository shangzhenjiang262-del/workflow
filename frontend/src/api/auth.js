import request from './request'

export const authApi = {
  getProfile() {
    return request.get('/api/auth/profile')
  },

  validateToken() {
    return request.post('/api/auth/validate')
  },
}
