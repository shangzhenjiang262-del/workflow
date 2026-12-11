import request from './request'

export const upgradeApi = {
  getActive() {
    return request.get('/api/customer/upgrade-request/active')
  },
  submit(toTier, note) {
    return request.post('/api/customer/upgrade-request', { to_tier: toTier, note: note || '' })
  },
}
