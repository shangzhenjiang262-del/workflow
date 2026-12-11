import path from 'node:path';
import { PRD_DIR } from '../utils/paths.js';
import { listDirectories } from '../utils/fs.js';
import { getTenant } from '../utils/tenant.js';

export interface WorkspaceInfo {
  id: string;
  requirements: string[];
}

/**
 * 列出当前租户 prd/{short_id}/ 下的需求目录
 */
export async function listWorkspaces(): Promise<WorkspaceInfo[]> {
  const tenant = getTenant();
  const tenantPrdDir = path.join(PRD_DIR, tenant.shortId);
  const requirements = await listDirectories(tenantPrdDir);
  return [{ id: tenant.shortId, requirements }];
}
