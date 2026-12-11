import path from 'node:path';
import { getPrdPath } from '../utils/paths.js';
import { listDirectories, listFiles, fileExists } from '../utils/fs.js';
import { assertWorkspaceId } from '../utils/tenant.js';

export interface RequirementInfo {
  name: string;
  files: string[];
  hasBackground: boolean;
  hasBaseline: boolean;
  hasPrd: boolean;
  hasPrototype: boolean;
  prototypeCount: number;
}

/**
 * 列出某工作区下的所有需求及其文件完整度
 */
export async function listRequirements(workspaceId: string): Promise<RequirementInfo[]> {
  assertWorkspaceId(workspaceId);
  const wsDir = getPrdPath(workspaceId);
  const reqDirs = await listDirectories(wsDir);

  const results: RequirementInfo[] = [];
  for (const reqName of reqDirs) {
    const reqDir = getPrdPath(workspaceId, reqName);
    const files = await listFiles(reqDir);

    const protoDir = path.join(reqDir, '原型示例');
    const protoFiles = await listFiles(protoDir);
    const htmlCount = protoFiles.filter(f => f.endsWith('.html') && f !== 'index.html').length;

    results.push({
      name: reqName,
      files,
      hasBackground: files.includes('需求背景.md'),
      hasBaseline: files.includes('参考基线.md'),
      hasPrd: files.includes('需求文档.md'),
      hasPrototype: htmlCount > 0,
      prototypeCount: htmlCount,
    });
  }

  return results;
}
