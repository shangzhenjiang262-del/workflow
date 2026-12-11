import request from './request'

export const teamApi = {
  listMembers() {
    return request.get('/api/team/members')
  },
  createMember(data) {
    return request.post('/api/team/members', data)
  },
  updateMember(id, data) {
    return request.put(`/api/team/members/${id}`, data)
  },
  deleteMember(id) {
    return request.delete(`/api/team/members/${id}`)
  },
  createInvitation(permissions, maxUses) {
    return request.post('/api/team/invitations', { permissions, max_uses: maxUses })
  },
}
