import request from './request'
import axios from 'axios'

export function getKnowledgeBases() {
  return request.get('/api/knowledge-bases')
}

export function createKnowledgeBase(data) {
  return request.post('/api/knowledge-bases', data)
}

export function updateKnowledgeBase(id, data) {
  return request.put(`/api/knowledge-bases/${id}`, data)
}

export function deleteKnowledgeBase(id) {
  return request.delete(`/api/knowledge-bases/${id}`)
}

export function getKnowledgeFiles(kbId) {
  return request.get(`/api/knowledge-bases/${kbId}/files`)
}

export function listKnowledgeCategories(kbId) {
  return request.get(`/api/knowledge-bases/${kbId}/categories`)
}

export function createKnowledgeCategory(kbId, name) {
  return request.post(`/api/knowledge-bases/${kbId}/categories`, { name })
}

export function getBaselineCoverage(kbId) {
  return request.get(`/api/knowledge-bases/${kbId}/baseline-coverage`)
}

export function refreshBaselineCoverage(kbId) {
  return request.post(`/api/knowledge-bases/${kbId}/baseline-coverage/refresh`)
}

export function deleteKnowledgeFile(kbId, fileId) {
  return request.delete(`/api/knowledge-bases/${kbId}/files/${fileId}`)
}

export function uploadKnowledgeFile(kbId, file, opts = {}) {
  const { category = '', subdir = '', onProgress } = typeof opts === 'function' ? { onProgress: opts } : opts
  const form = new FormData()
  form.append('file', file)
  const token = localStorage.getItem('pm_token')
  const params = {}
  if (category) params.category = category
  if (subdir) params.subdir = subdir
  return axios.post(`/api/knowledge-bases/${kbId}/files`, form, {
    headers: {
      Authorization: token ? `Bearer ${token}` : '',
    },
    params,
    timeout: 120000,
    onUploadProgress: onProgress,
  }).then((res) => res.data)
}

// 上传 zip 由服务端解压、按目录结构落盘
export function extractKnowledgeZip(kbId, file, opts = {}) {
  const { category = '', onProgress } = typeof opts === 'function' ? { onProgress: opts } : opts
  const form = new FormData()
  form.append('file', file)
  const token = localStorage.getItem('pm_token')
  const params = category ? { category } : {}
  return axios.post(`/api/knowledge-bases/${kbId}/files/extract-zip`, form, {
    headers: {
      Authorization: token ? `Bearer ${token}` : '',
    },
    params,
    timeout: 600000,
    onUploadProgress: onProgress,
  }).then((res) => res.data)
}

export async function downloadKnowledgeFile(kbId, fileId, { inline = false, filename = 'file' } = {}) {
  const token = localStorage.getItem('pm_token')
  const res = await axios.get(`/api/knowledge-bases/${kbId}/files/${fileId}/download`, {
    params: inline ? { inline: 1 } : {},
    headers: {
      Authorization: token ? `Bearer ${token}` : '',
    },
    responseType: 'blob',
    timeout: 120000,
  })
  const blob = res.data
  const url = URL.createObjectURL(blob)
  if (inline) {
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    return
  }
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
