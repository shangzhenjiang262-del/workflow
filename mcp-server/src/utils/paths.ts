import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** 项目根目录（产品经理工作流/） */
export const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

/** prd 目录 */
export const PRD_DIR = path.join(PROJECT_ROOT, 'prd');

/** skill 目录 */
export const SKILL_DIR = path.join(PROJECT_ROOT, 'skill');

/** skill/pm-prototype-workflow/references/ */
export const SKILL_REFERENCES_DIR = path.join(SKILL_DIR, 'pm-prototype-workflow', 'references');

/**
 * reference 租户根目录 reference/{short_id}/
 */
export function getReferenceDir(customerShortId: string): string {
  const sid = String(customerShortId || '').trim();
  if (!sid) {
    throw new Error('getReferenceDir 需要 tenant short_id');
  }
  return path.join(PROJECT_ROOT, 'reference', sid);
}

/** 知识库目录 reference/{short_id}/{知识库名}/ */
export function getReferenceKbDir(customerShortId: string, kbName: string): string {
  return path.join(getReferenceDir(customerShortId), kbName);
}

export function getPrdPath(workspaceId: string, requirement?: string, filename?: string): string {
  const parts = [PRD_DIR, workspaceId];
  if (requirement) parts.push(requirement);
  if (filename) parts.push(filename);
  return path.join(...parts);
}

export function getPrototypePath(workspaceId: string, requirement: string, filename?: string): string {
  const parts = [PRD_DIR, workspaceId, requirement, '原型示例'];
  if (filename) parts.push(filename);
  return path.join(...parts);
}
