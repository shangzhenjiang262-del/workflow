import { useRuntimeConfig } from '#imports'
import { ProxyAgent, fetch as undiciFetch } from 'undici'

export interface SsoProfile {
  wxUid: string
  name?: string
  email?: string
  jobNum?: string | number
  gender?: number | string
  deps?: number[] | string[]
  position?: string
  region?: string
  avatar?: string
  leader?: string[]
  joinDate?: string
}

export interface SsoPickAccount {
  id: string
  account: string
  name: string
  kind: 'owner' | 'sub'
  parent_name?: string
}

export interface ExchangeResult {
  token?: string
  account?: string
  name?: string
  isNew?: boolean
  accounts?: SsoPickAccount[]
  pick_token?: string
}

export interface BindResult {
  alreadyBound: boolean
  name?: string
  account?: string
}

export type SsoFlowMode = 'login' | 'bind'

export interface SsoState {
  state: string
  mode: SsoFlowMode
  jwt?: string
  returnTo?: string
  inviteToken?: string
}

interface SsoVerifyResponse {
  P?: SsoProfile
  E?: string
}

interface ExpressResponse<T> {
  code: number
  message?: string
  data?: T | null
}

/** 把 SsoState 编码为可放进 cookie 的字符串（base64url(JSON)） */
export function encodeSsoState(s: SsoState): string {
  return Buffer.from(JSON.stringify(s), 'utf8').toString('base64url')
}

/** 解码 cookie 字符串为 SsoState；失败返回 null。 */
export function decodeSsoState(raw: string | undefined): SsoState | null {
  if (!raw) return null
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8')
    const obj = JSON.parse(json)
    if (!obj || typeof obj.state !== 'string') return null
    const mode: SsoFlowMode = obj.mode === 'bind' ? 'bind' : 'login'
    return {
      state: obj.state,
      mode,
      jwt: typeof obj.jwt === 'string' ? obj.jwt : undefined,
      returnTo: typeof obj.returnTo === 'string' ? obj.returnTo : undefined,
      inviteToken: typeof obj.inviteToken === 'string' ? obj.inviteToken : undefined,
    }
  }
  catch {
    return null
  }
}

/**
 * 防 open-redirect：returnTo 必须满足以下之一才被采纳，否则回退到 fallback
 *  - 相对路径（以 `/` 开头，但不是 `//`）
 *  - 绝对 URL 且 origin 在白名单内（官网 siteOrigin / 工作台 consoleUrl）
 */
export function safeReturnTo(returnTo: string | undefined, fallback: string): string {
  const raw = String(returnTo || '').trim()
  if (!raw) return fallback
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw
  try {
    const u = new URL(raw)
    const config = useRuntimeConfig()
    const allowed = [
      config.public.siteOrigin,
      config.public.consoleUrl,
    ]
      .map((s) => String(s || '').replace(/\/+$/, ''))
      .filter(Boolean)
    const candidate = `${u.protocol}//${u.host}`
    if (allowed.includes(candidate)) return raw
  }
  catch {
    // fallthrough
  }
  return fallback
}

const MOCK_PROFILE: SsoProfile = {
  wxUid: 'mock-001',
  name: '测试员工',
  email: 'test@xiaoxitech.com',
  jobNum: 'X001',
  gender: 1,
  deps: [1],
  position: '产品经理',
  region: '南京',
  avatar: '',
  leader: [],
  joinDate: '2021-01-01',
}

export async function verifyTokenWithSso(ssoToken: string): Promise<SsoProfile> {
  const config = useRuntimeConfig()
  if (config.ssoMock) {
    return { ...MOCK_PROFILE }
  }
  const projectId = config.public.ssoProjectId
  const baseUrl = config.public.ssoBaseUrl
  if (!projectId) {
    throw new Error('SSO 未配置 projectId')
  }
  const url = `${baseUrl}/api/sso/verifyToken?project=${encodeURIComponent(projectId)}&token=${encodeURIComponent(ssoToken)}`
  const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || ''
  const dispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : undefined
  const startedAt = Date.now()
  let resp: SsoVerifyResponse | undefined
  try {
    const r = await undiciFetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'pm-website-nuxt/sso' },
      dispatcher,
      signal: AbortSignal.timeout(20000),
    })
    if (!r.ok) {
      throw new Error(`HTTP ${r.status}`)
    }
    resp = (await r.json()) as SsoVerifyResponse
  } catch (e: any) {
    const elapsed = Date.now() - startedAt
    const detail = e?.message || String(e)
    const causeMsg = e?.cause?.message ? ` (cause: ${e.cause.message})` : ''
    console.error(`[sso.verifyToken] failed in ${elapsed}ms via ${proxyUrl ? 'proxy' : 'direct'}:`, detail, causeMsg)
    throw new Error(`SSO 校验失败（耗时 ${elapsed}ms）：${detail}${causeMsg}`)
  }
  if (resp?.E) {
    throw new Error(resp.E || 'SSO 校验失败')
  }
  if (!resp?.P || !resp.P.wxUid) {
    throw new Error('SSO 返回数据无效')
  }
  return resp.P
}

export async function exchangeToExpress(profile: SsoProfile, opts?: { inviteToken?: string }): Promise<ExchangeResult> {
  const config = useRuntimeConfig()
  const origin = config.pmServerInternalOrigin
  const secret = config.ssoExchangeSecret
  if (!secret) {
    throw new Error('SSO 未配置 SSO_EXCHANGE_SECRET')
  }
  const body: SsoProfile & { inviteToken?: string } = { ...profile }
  if (opts?.inviteToken) body.inviteToken = opts.inviteToken
  const resp = await $fetch<ExpressResponse<ExchangeResult>>(`${origin}/api/v1/auth/sso/exchange`, {
    method: 'POST',
    timeout: 5000,
    headers: {
      'Content-Type': 'application/json',
      'X-PM-SSO-Secret': secret,
    },
    body,
  })
  if (!resp || resp.code !== 0 || !resp.data) {
    throw new Error(resp?.message || 'SSO 兑换失败')
  }
  return resp.data
}

/** 校验工作台 JWT 是否仍然有效（Express /api/auth/validate）。 */
export async function validatePmToken(jwt: string): Promise<boolean> {
  const config = useRuntimeConfig()
  const origin = config.pmServerInternalOrigin
  try {
    await $fetch(`${origin}/api/auth/validate`, {
      method: 'POST',
      timeout: 5000,
      headers: { Authorization: `Bearer ${jwt}` },
    })
    return true
  }
  catch {
    return false
  }
}

/** 调用 Express bind 接口，把 SSO 资料绑定到当前用户。 */
export async function bindToExpress(profile: SsoProfile, jwt: string): Promise<BindResult> {
  const config = useRuntimeConfig()
  const origin = config.pmServerInternalOrigin
  const secret = config.ssoExchangeSecret
  if (!secret) {
    throw new Error('SSO 未配置 SSO_EXCHANGE_SECRET')
  }
  const resp = await $fetch<ExpressResponse<BindResult>>(`${origin}/api/v1/auth/sso/bind`, {
    method: 'POST',
    timeout: 5000,
    headers: {
      'Content-Type': 'application/json',
      'X-PM-SSO-Secret': secret,
      Authorization: `Bearer ${jwt}`,
    },
    body: profile,
  })
  if (!resp || resp.code !== 0 || !resp.data) {
    throw new Error(resp?.message || 'SSO 绑定失败')
  }
  return resp.data
}
