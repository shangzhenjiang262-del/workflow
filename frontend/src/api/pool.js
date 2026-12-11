import request from './request'

export function getPool() {
  return request.get('/api/pool')
}

export function updatePool(data) {
  return request.put('/api/pool', data)
}
