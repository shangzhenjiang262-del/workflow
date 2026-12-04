import request from './request'

export const mcpApi = {
  getApiKeyMeta() {
    return request.get('/api/mcp/api-key')
  },

  createApiKey() {
    return request.post('/api/mcp/api-key')
  },

  revokeApiKey() {
    return request.delete('/api/mcp/api-key')
  },

  getSetupHints() {
    return request.get('/api/mcp/setup-hints', { skipErrorToast: true })
  },
}
