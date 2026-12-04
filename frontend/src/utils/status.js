// 三类对象状态白名单与样式映射（与 server.js 顶部常量同步）

export const REQ_STATUS = [
  '已接受',
  '规划中',
  '已纳入需求版本规划',
  '需求设计中',
  '进入开发',
  '已上线',
  '暂时挂起',
  '其他方式已解决',
  '已拒绝',
]
export const REQ_TERMINAL = new Set(['已上线', '其他方式已解决', '已拒绝'])
export const REQ_PAUSED = new Set(['暂时挂起'])
export const REQ_DEFAULT = '已接受'

export const DOC_STATUS = ['草稿', '已完成', '已上线']
export const DOC_TERMINAL = new Set(['已上线'])
export const DOC_DEFAULT = '草稿'

export const ITER_STATUS = ['规划中', '设计中', '排期中', '开发中', '测试中', '已上线']
export const ITER_DEFAULT = '规划中'

// 迭代各状态的统一配色（工作台与迭代管理看板共用，保证颜色一致）
export const ITER_STATUS_COLORS = {
  规划中: '#6366f1', // 靛蓝
  设计中: '#8b5cf6', // 紫
  排期中: '#0ea5e9', // 天蓝
  开发中: '#f59e0b', // 橙
  测试中: '#14b8a6', // 青
  已上线: '#10b981', // 绿
}
export function iterStatusColor(s) {
  return ITER_STATUS_COLORS[s] || ITER_STATUS_COLORS[ITER_DEFAULT]
}

export function isReqTerminal(s) { return REQ_TERMINAL.has(s) }
export function isReqPaused(s) { return REQ_PAUSED.has(s) }
export function isReqLocked(s) { return REQ_TERMINAL.has(s) || REQ_PAUSED.has(s) }
export function isDocTerminal(s) { return DOC_TERMINAL.has(s) }

export function reqStatusType(s) {
  if (s === '已上线') return 'success'
  if (s === '进入开发') return 'warning'
  if (s === '需求设计中') return 'primary'
  if (s === '已纳入需求版本规划') return 'primary'
  if (s === '规划中') return 'info'
  if (s === '已接受') return 'info'
  if (s === '暂时挂起') return 'warning'
  if (s === '已拒绝') return 'danger'
  if (s === '其他方式已解决') return 'info'
  return 'info'
}

export function docStatusType(s) {
  if (s === '已上线') return 'success'
  if (s === '已完成') return 'primary'
  return 'info'
}

export function iterStatusType(s) {
  if (s === '已上线') return 'success'
  if (s === '测试中') return 'warning'
  if (s === '开发中') return 'warning'
  if (s === '排期中') return 'primary'
  if (s === '设计中') return 'primary'
  return 'info'
}
