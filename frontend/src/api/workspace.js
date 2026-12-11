import request from './request'

export function getWorkspace() {
  return request.get('/api/workspace')
}

export function updateWorkspace(data) {
  return request.put('/api/workspace', data)
}
