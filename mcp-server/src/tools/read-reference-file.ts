import path from 'node:path';
import { readFileIfExists } from '../utils/fs.js';
import { getTenant, resolveReferenceAbsPath } from '../utils/tenant.js';

export interface ReadReferenceResult {
  success: boolean;
  filePath: string;
  content?: string;
  error?: string;
}

const ALLOWED_EXTENSIONS = ['.md', '.html', '.yml', '.json', '.vue', '.tsx', '.ts', '.js', '.scss', '.css'];

/**
 * 读取当前租户知识库下的参考文件
 */
export async function readReferenceFile(
  knowledgeBaseName: string | undefined,
  relativePath: string
): Promise<ReadReferenceResult> {
  const tenant = getTenant();
  const kbName = (knowledgeBaseName || tenant.defaultKnowledgeBase).trim();
  const rel = String(relativePath || '').replace(/^[/\\]+/, '');
  if (!rel) {
    return { success: false, filePath: '', error: 'relativePath 不能为空' };
  }

  const allowed = kbName === tenant.defaultKnowledgeBase ||
    tenant.knowledgeBases.some((kb) => kb.name === kbName);
  if (!allowed) {
    return {
      success: false,
      filePath: '',
      error: `知识库「${kbName}」不属于当前租户，可选: ${tenant.knowledgeBases.map((k) => k.name).join(', ')}`,
    };
  }

  const ext = path.extname(rel).toLowerCase();
  if (ext && !ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      success: false,
      filePath: '',
      error: `不支持的文件类型: ${ext}`,
    };
  }

  let filePath: string;
  try {
    filePath = resolveReferenceAbsPath(kbName, rel);
  } catch (e) {
    return {
      success: false,
      filePath: '',
      error: e instanceof Error ? e.message : String(e),
    };
  }

  const content = await readFileIfExists(filePath);
  if (content === null) {
    return { success: false, filePath, error: '文件不存在' };
  }
  return { success: true, filePath, content };
}
