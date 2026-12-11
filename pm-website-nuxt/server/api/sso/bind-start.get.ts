import { defineEventHandler, getQuery, sendRedirect, setCookie, getRequestURL } from 'h3'
import { randomBytes } from 'node:crypto'
import { useRuntimeConfig } from '#imports'
import { encodeSsoState, validatePmToken, safeReturnTo } from '../../utils/sso'

const DEFAULT_RETURN_TO = '/sso-binding'

function bindError(kind: string, msg?: string, returnTo?: string): string {
  const target = returnTo || DEFAULT_RETURN_TO
  const sep = target.includes('?') ? '&' : '?'
  const parts = new URLSearchParams({ sso_bind: 'err', kind })
  if (msg) parts.set('msg', msg)
  return `${target}${sep}${parts.toString()}`
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const projectId = config.public.ssoProjectId
  const baseUrl = config.public.ssoBaseUrl
  const siteOrigin = config.public.siteOrigin || `${getRequestURL(event).origin}`
  const consoleUrl = String(config.public.consoleUrl || '').replace(/\/+$/, '')

  const query = getQuery(event)
  const jwt = String(query.token || '').trim()
  const returnToRaw = String(query.returnTo || '').trim()
  // 默认绑定后回到工作台的 SSO 绑定页（由 consoleUrl 推出）；安全限制只允许同源或白名单 origin
  const fallback = consoleUrl ? `${consoleUrl}${DEFAULT_RETURN_TO}` : DEFAULT_RETURN_TO
  const returnTo = safeReturnTo(returnToRaw, fallback)

  if (!jwt) {
    return sendRedirect(event, bindError('token', '缺少登录态', returnTo), 302)
  }

  if (!projectId && !config.ssoMock) {
    return sendRedirect(event, bindError('config', 'SSO 未配置 projectId', returnTo), 302)
  }

  const valid = await validatePmToken(jwt)
  if (!valid) {
    return sendRedirect(event, bindError('token', '登录态已过期，请重新登录工作台', returnTo), 302)
  }

  const state = randomBytes(16).toString('hex')
  setCookie(
    event,
    'pm_sso_state',
    encodeSsoState({ state, mode: 'bind', jwt, returnTo }),
    {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 600,
      path: '/',
    },
  )

  if (config.ssoMock) {
    return sendRedirect(event, '/api/sso/callback?token=mock-token', 302)
  }

  const cb = `${siteOrigin}/api/sso/callback`
  const target = `${baseUrl}/login?project=${encodeURIComponent(projectId)}&cb=${encodeURIComponent(cb)}`
  return sendRedirect(event, target, 302)
})