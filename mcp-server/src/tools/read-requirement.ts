import path from 'node:path';
import { getPrdPath, getPrototypePath } from '../utils/paths.js';
import { readFileIfExists, listFiles } from '../utils/fs.js';
import { assertWorkspaceId } from '../utils/tenant.js';

export interface ReadResult {
  success: boolean;
  filePath: string;
  content?: string;
  error?: string;
}

const ALLOWED_EXTENSIONS = ['.md', '.html', '.yml', '.json'];

/**
 * 读取需求目录下的指定文件
 * 支持：需求背景.md、参考基线.md、需求文档.md、原型示例/下的html和yml
 */
export async function readRequirementFile(
  workspaceId: string,
  requirement: string,
  filename: string
): Promise<ReadResult> {
  assertWorkspaceId(workspaceId);
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      success: false,
      filePath: '',
      error: `不支持的文件类型: ${ext}。支持: ${ALLOWED_EXTENSIONS.join(', ')}`,
    };
  }

  // 确定文件路径：如果 filename 包含 原型示例/ 前缀或者是 html/yml 文件
  let filePath: string;
  if (filename.startsWith('原型示例/') || filename.startsWith('原型示例\\')) {
    const actualName = filename.replace(/^原型示例[/\\]/, '');
    filePath = getPrototypePath(workspaceId, requirement, actualName);
  } else if (filename.endsWith('.html') || filename.endsWith('.html.yml')) {
    filePath = getPrototypePath(workspaceId, requirement, filename);
  } else {
    filePath = getPrdPath(workspaceId, requirement, filename);
  }

  const content = await readFileIfExists(filePath);
  if (content === null) {
    return {
      success: false,
      filePath,
      error: '文件不存在',
    };
  }

  return {
    success: true,
    filePath,
    content,
  };
}

/**
 * 列出需求下原型示例目录的所有文件
 */
export async function listPrototypeFiles(workspaceId: string, requirement: string): Promise<string[]> {
  assertWorkspaceId(workspaceId);
  const protoDir = getPrototypePath(workspaceId, requirement);
  return listFiles(protoDir);
}
