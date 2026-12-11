import request from './request'

export const aiLlmApi = {
  getSettings() {
    return request.get('/api/ai/llm-settings')
  },

  saveSettings(payload) {
    return request.put('/api/ai/llm-settings', payload)
  },

  clearToken() {
    return request.delete('/api/ai/llm-settings')
  },

  listModels() {
    return request.get('/api/ai/llm-models', { skipErrorToast: true })
  },
}
