import { defineEventHandler, sendRedirect, setCookie, getRequestURL, getQuery } from 'h3'
import { randomBytes } from 'node:crypto'
import { useRuntimeConfig } from '#imports'
import { encodeSsoState } from '../../utils/sso'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const projectId = config.public.ssoProjectId
  const baseUrl = config.public.ssoBaseUrl
  const siteOrigin = config.public.siteOrigin || `${getRequestURL(event).origin}`

  if (!projectId && !config.ssoMock) {
    return sendRedirect(event, '/login?sso_error=config&msg=' + encodeURIComponent('SSO 未配置 projectId'), 302)
  }

  const query = getQuery(event)
  const inviteToken = String(query.invite || '').trim()

  const state = randomBytes(16).toString('hex')
  setCookie(event, 'pm_sso_state', encodeSsoState({ state, mode: 'login', inviteToken: inviteToken || undefined }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 600,
    path: '/',
  })

  if (config.ssoMock) {
    return sendRedirect(event, '/api/sso/callback?token=mock-token', 302)
  }

  const cb = `${siteOrigin}/api/sso/callback`
  const target = `${baseUrl}/login?project=${encodeURIComponent(projectId)}&cb=${encodeURIComponent(cb)}`
  return sendRedirect(event, target, 302)
})
