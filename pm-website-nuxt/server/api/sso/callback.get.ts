import { defineEventHandler, getQuery, getCookie, deleteCookie, sendRedirect } from 'h3'
import {
  verifyTokenWithSso,
  exchangeToExpress,
  bindToExpress,
  decodeSsoState,
} from '../../utils/sso'

function loginError(kind: string, msg?: string, inviteToken?: string): string {
  const params = new URLSearchParams({ sso_error: kind })
  if (msg) params.set('msg', msg)
  if (inviteToken) {
    params.set('invite', inviteToken)
    return `/register?${params.toString()}`
  }
  return `/login?${params.toString()}`
}

function bindRedirect(returnTo: string, result: 'ok' | 'err', extra?: Record<string, string>): string {
  const sep = returnTo.includes('?') ? '&' : '?'
  const params = new URLSearchParams({ sso_bind: result, ...(extra || {}) })
  return `${returnTo}${sep}${params.toString()}`
}

export default defineEventHandler(async (event) => {
  const stateCookieRaw = getCookie(event, 'pm_sso_state')
  const flow = decodeSsoState(stateCookieRaw)
  if (!flow) {
    return sendRedirect(event, loginError('state', '会话已过期，请重新发起 SSO 流程'), 302)
  }
  deleteCookie(event, 'pm_sso_state', { path: '/' })

  const query = getQuery(event)
  const ssoToken = String(query.token || '').trim()
  const inviteToken = flow.inviteToken || ''
  if (!ssoToken) {
    if (flow.mode === 'bind' && flow.returnTo) {
      return sendRedirect(event, bindRedirect(flow.returnTo, 'err', { kind: 'verify', msg: '未收到 SSO token' }), 302)
    }
    return sendRedirect(event, loginError('verify', '未收到 SSO token', inviteToken), 302)
  }

  let profile
  try {
    profile = await verifyTokenWithSso(ssoToken)
  } catch (e: any) {
    const msg = e?.message || 'SSO 校验失败'
    if (flow.mode === 'bind' && flow.returnTo) {
      return sendRedirect(event, bindRedirect(flow.returnTo, 'err', { kind: 'verify', msg }), 302)
    }
    return sendRedirect(event, loginError('verify', msg, inviteToken), 302)
  }

  // 分支：login（首次/已存在 owner/sub，或多账号选择）
  if (flow.mode === 'login') {
    let exchange
    try {
      exchange = await exchangeToExpress(profile, { inviteToken: inviteToken || undefined })
    } catch (e: any) {
      return sendRedirect(event, loginError('exchange', e?.message || 'SSO 兑换失败', inviteToken), 302)
    }
    // 多账号分支
    if (exchange.pick_token && exchange.accounts && exchange.accounts.length > 1) {
      const params = new URLSearchParams({
        pick: exchange.pick_token,
        redirect: '/dashboard',
      })
      return sendRedirect(event, `/sso-finish?${params.toString()}`, 302)
    }
    if (!exchange.token || !exchange.account) {
      return sendRedirect(event, loginError('exchange', 'SSO 兑换返回为空', inviteToken), 302)
    }
    const params = new URLSearchParams({
      token: exchange.token,
      account: exchange.account,
      redirect: '/dashboard',
    })
    return sendRedirect(event, `/sso-finish?${params.toString()}`, 302)
  }

  // 分支：bind（已登录用户绑定 SSO，不签发新 JWT，原 token 继续用）
  const returnTo = flow.returnTo || '/sso-binding'
  if (!flow.jwt) {
    return sendRedirect(event, bindRedirect(returnTo, 'err', { kind: 'token', msg: '缺少登录态' }), 302)
  }
  try {
    const result = await bindToExpress(profile, flow.jwt)
    return sendRedirect(
      event,
      bindRedirect(returnTo, 'ok', {
        already: result.alreadyBound ? '1' : '0',
        name: result.name || '',
      }),
      302,
    )
  } catch (e: any) {
    return sendRedirect(event, bindRedirect(returnTo, 'err', { kind: 'bind', msg: e?.message || 'SSO 绑定失败' }), 302)
  }
})