import request from './request'

export const permissionsApi = {
  getCatalog() {
    return request.get('/api/permissions/catalog')
  },
}
