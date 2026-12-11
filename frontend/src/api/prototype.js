import request from './request'

export function uploadPrototypeHtml(data) {
  return request.post('/api/prd/prototype-html', data)
}

export function addPrototypeExternal(data) {
  return request.post('/api/prd/prototype-external', data)
}

export function removePrototype(data) {
  return request.post('/api/prd/prototype-remove', data)
}

export function getPrototypePages(params) {
  return request.get('/api/prd/prototype-pages', { params })
}

export function saveAnnotation(data) {
  return request.put('/api/prd/prototype-annotation', data)
}

export function getAnnotationYaml(params) {
  return request.get('/api/prd/prototype-annotation-yaml', { params })
}

export function getComments(params) {
  return request.get('/api/prd/prototype-comments', { params })
}

export function addComment(data) {
  return request.post('/api/prd/prototype-comments', data)
}

export function deleteComment(id) {
  return request.delete(`/api/prd/prototype-comments/${id}`)
}

export function saveRequirementDoc(data) {
  return request.put('/api/prd/requirement-doc', data)
}

export function uploadRequirementImage(data) {
  return request.post('/api/prd/requirement-doc-image', data)
}
