import request from './request'

export const wechatSettingsApi = {
  get() {
    return request.get('/api/settings/wechat', { skipErrorToast: true })
  },
  save(payload) {
    return request.put('/api/settings/wechat', payload)
  },
  test(userId) {
    return request.post('/api/settings/wechat-test', { userId }, { skipErrorToast: true })
  },
}
