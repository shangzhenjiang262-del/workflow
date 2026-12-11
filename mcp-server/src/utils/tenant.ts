import path from 'node:path';
import { PROJECT_ROOT, getReferenceKbDir } from './paths.js';
import { getApiKeyFromRequestContext } from './request-context.js';

export interface KnowledgeBaseInfo {
  id: string;
  name: string;
  path: string;
}

export interface TenantContext {
  customerId: string;
  shortId: string;
  prdRoot: string;
  referenceRoot: string;
  defaultKnowledgeBase: string;
  globalBaselinePath: string;
  knowledgeBases: KnowledgeBaseInfo[];
}

let cachedTenant: TenantContext | null = null;
let tenantInitPromise: Promise<TenantContext> | null = null;

function getApiBase(): string {
  return (process.env.PM_API_BASE || 'http://127.0.0.1:3765').replace(/\/$/, '');
}

function isPlaceholderApiKey(apiKey: string): boolean {
  return (
    apiKey.includes('在此粘贴') ||
    apiKey.includes('勿提交') ||
    apiKey === 'pm_在此粘贴您的Key'
  );
}

/** 首次调用租户相关工具时拉取上下文（避免启动失败导致 Cursor 显示 0 个工具） */
export function resetTenantCache(): void {
  cachedTenant = null;
  tenantInitPromise = null;
}

function resolveApiKey(): string {
  const fromCtx = getApiKeyFromRequestContext();
  if (fromCtx) return fromCtx;
  return String(process.env.PM_WORKFLOW_API_KEY || '').trim();
}

export async function ensureTenant(): Promise<TenantContext> {
  if (cachedTenant) return cachedTenant;
  if (!tenantInitPromise) {
    tenantInitPromise = initTenantFromApiKey().catch((err) => {
      tenantInitPromise = null;
      throw err;
    });
  }
  return tenantInitPromise;
}

export async function initTenantFromApiKey(): Promise<TenantContext> {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    throw new Error(
      '未配置 PM_WORKFLOW_API_KEY。请在工作台「MCP 集成」生成 Key，并写入 MCP 配置的环境变量。'
    );
  }
  if (isPlaceholderApiKey(apiKey)) {
    throw new Error(
      'PM_WORKFLOW_API_KEY 仍为占位说明文字。请登录工作台 → MCP 集成 → 生成 Key，将 pm_ 开头的完整 Key 粘贴到配置中。'
    );
  }

  const res = await fetch(`${getApiBase()}/api/mcp/context`, {
    headers: { 'X-PM-Api-Key': apiKey },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(
      `无法获取租户上下文 (${res.status}): ${body || res.statusText}。请确认 server 已启动且 Key 有效。`
    );
  }

  const data = (await res.json()) as TenantContext;
  cachedTenant = data;
  return data;
}

export function getTenant(): TenantContext {
  if (!cachedTenant) {
    throw new Error('租户上下文未初始化，请先调用 initTenantFromApiKey()');
  }
  return cachedTenant;
}

export interface ProductLineInfo {
  id: string;
  name: string;
  code: string;
}

export interface ProductLineListResponse {
  shortId: string;
  productLines: ProductLineInfo[];
}

/**
 * 拉取当前租户登记的产品线列表（用于阶段零 0.2 知识库匹配：将需求声明的产品线名映射到 product_line_id）。
 * 与 ensureTenant 共用同一个 X-PM-Api-Key 身份。
 */
export async function fetchProductLines(): Promise<ProductLineListResponse> {
  const apiKey = resolveApiKey();
  if (!apiKey || isPlaceholderApiKey(apiKey)) {
    throw new Error(
      '未配置 PM_WORKFLOW_API_KEY 或仍为占位文字，无法拉取产品线列表。请在工作台「MCP 集成」生成 Key。'
    );
  }
  const res = await fetch(`${getApiBase()}/api/mcp/product-lines`, {
    headers: { 'X-PM-Api-Key': apiKey },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(
      `无法获取产品线列表 (${res.status}): ${body || res.statusText}。请确认 server 已启动且 Key 有效。`
    );
  }
  return (await res.json()) as ProductLineListResponse;
}

export function assertWorkspaceId(workspaceId: string): string {
  const tenant = getTenant();
  const sid = String(workspaceId || '').trim();
  if (sid !== tenant.shortId) {
    throw new Error(
      `workspaceId 必须为当前租户 short_id「${tenant.shortId}」，收到「${sid}」`
    );
  }
  return sid;
}

export function resolvePrdAbsPath(...segments: string[]): string {
  const tenant = getTenant();
  const abs = path.resolve(PROJECT_ROOT, tenant.prdRoot, ...segments);
  if (!assertPathUnderTenantAbs(abs, tenant.shortId)) {
    throw new Error(`路径越权: ${path.relative(PROJECT_ROOT, abs)}`);
  }
  return abs;
}

export function resolveReferenceAbsPath(
  knowledgeBaseName: string,
  relativePath: string
): string {
  const tenant = getTenant();
  const kbName = knowledgeBaseName || tenant.defaultKnowledgeBase;
  const abs = path.resolve(getReferenceKbDir(tenant.shortId, kbName), relativePath);
  if (!assertPathUnderTenantAbs(abs, tenant.shortId)) {
    throw new Error(`路径越权: ${path.relative(PROJECT_ROOT, abs)}`);
  }
  return abs;
}

export function assertPathUnderTenantAbs(absPath: string, shortId: string): boolean {
  const sid = String(shortId || '');
  if (!sid) return false;
  const resolved = path.resolve(absPath);
  const prdRoot = path.resolve(PROJECT_ROOT, 'prd', sid);
  const refRoot = path.resolve(PROJECT_ROOT, 'reference', sid);
  return (
    resolved === prdRoot ||
    resolved.startsWith(prdRoot + path.sep) ||
    resolved === refRoot ||
    resolved.startsWith(refRoot + path.sep)
  );
}

export function getTenantContextForTool(): Record<string, unknown> {
  const t = getTenant();
  // 不再返回任何品牌-仓库默认映射（历史 `brandRepoRoots` 字段已删除）。
  // 模型需通过 list_knowledge_bases + 阶段零 0.4 扫描本租户实际目录得到品牌白名单。
  // defaultKnowledgeBase / globalBaselinePath 仅为租户 1 历史兼容字段，对其他租户无业务含义。
  return {
    customerId: t.customerId,
    shortId: t.shortId,
    prdRoot: t.prdRoot,
    referenceRoot: t.referenceRoot,
    defaultKnowledgeBase: t.defaultKnowledgeBase,
    globalBaselinePath: t.globalBaselinePath,
    knowledgeBases: t.knowledgeBases,
  };
}
