import path from 'node:path';
import { getPrdPath, getPrototypePath } from '../utils/paths.js';
import { writeFileSafe, fileExists } from '../utils/fs.js';
import { generatePrdSkeleton, generateBaselineSkeleton } from '../skill-engine/templates.js';
import { assertWorkspaceId, getTenant } from '../utils/tenant.js';
import {
  findDocumentIdByRequirementTitle,
  putRequirementDocViaServer,
} from '../utils/pm-workspace-api.js';

export interface WriteResult {
  success: boolean;
  filePath: string;
  action: 'created' | 'updated';
  warnings: string[];
}

const WRITABLE_FILES = ['需求背景.md', '参考基线.md', '需求文档.md', 'epic.md'];

/**
 * 写入/更新需求目录下的文件（带结构校验）
 */
export async function writeRequirementFile(
  workspaceId: string,
  requirement: string,
  filename: string,
  content: string
): Promise<WriteResult> {
  assertWorkspaceId(workspaceId);
  const warnings: string[] = [];

  if (!WRITABLE_FILES.includes(filename) && !filename.endsWith('.html') && !filename.endsWith('.html.yml') && !filename.endsWith('.json')) {
    return {
      success: false,
      filePath: '',
      action: 'created',
      warnings: [`不允许写入的文件: ${filename}。允许: ${WRITABLE_FILES.join(', ')} 及 .html/.html.yml/.json`],
    };
  }

  let filePath: string;
  if (filename.endsWith('.html') || filename.endsWith('.html.yml') || filename === '__prototype_pages.json') {
    filePath = getPrototypePath(workspaceId, requirement, filename);
  } else {
    filePath = getPrdPath(workspaceId, requirement, filename);
  }

  // 结构校验
  if (filename === '需求文档.md') {
    if (!content.includes('## 5.') && !content.includes('功能需求')) {
      warnings.push('需求文档缺少第5章(功能需求)');
    }
    if (!content.includes('附录') && !content.includes('页面清单')) {
      warnings.push('需求文档缺少附录A(页面清单)');
    }
  }

  if (filename === '参考基线.md') {
    if (!content.includes('## D.') && !content.includes('需求 ↔ 现网映射')) {
      warnings.push('参考基线缺少D表(需求映射)');
    }
    if (!content.includes('## E.') && !content.includes('状态全集')) {
      warnings.push('参考基线缺少E表(状态全集)');
    }
  }

  const existed = await fileExists(filePath);

  if (filename === '需求文档.md') {
    const docId = await findDocumentIdByRequirementTitle(requirement);
    if (docId) {
      try {
        const apiOut = await putRequirementDocViaServer(docId, content);
        return {
          success: true,
          filePath: apiOut.path || filePath,
          action: existed ? 'updated' : 'created',
          warnings,
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        warnings.push('工作台 API 保存失败，已回退为本地写入（不会触发企微章节通知）: ' + msg);
      }
    } else {
      warnings.push('未在工作台找到同名需求文档，已仅写入本地（不会触发企微章节通知）');
    }
  }

  await writeFileSafe(filePath, content);

  return {
    success: true,
    filePath,
    action: existed ? 'updated' : 'created',
    warnings,
  };
}

/**
 * 创建新需求目录并生成骨架文件
 */
export async function createRequirementWithSkeleton(
  workspaceId: string,
  requirementTitle: string,
  type: 'A' | 'B' | 'C',
  backgroundContent: string
): Promise<WriteResult[]> {
  assertWorkspaceId(workspaceId);
  const tenant = getTenant();
  const results: WriteResult[] = [];

  // 写入需求背景
  const bgPath = getPrdPath(workspaceId, requirementTitle, '需求背景.md');
  const bgContent = `<!-- ${type} 档 -->\n\n${backgroundContent}`;
  await writeFileSafe(bgPath, bgContent);
  results.push({ success: true, filePath: bgPath, action: 'created', warnings: [] });

  // 写入参考基线骨架（仅在本租户有可用 defaultKnowledgeBase 时；否则进入无参考基线模式，跳过）
  const kbName = tenant.defaultKnowledgeBase;
  if (kbName && kbName.trim()) {
    const blPath = getPrdPath(workspaceId, requirementTitle, '参考基线.md');
    await writeFileSafe(
      blPath,
      generateBaselineSkeleton(requirementTitle, tenant.shortId, kbName)
    );
    results.push({ success: true, filePath: blPath, action: 'created', warnings: [] });
  } else {
    results.push({
      success: true,
      filePath: '(skipped: no-baseline-mode)',
      action: 'created',
      warnings: [
        '[no-baseline-mode] 本租户无 defaultKnowledgeBase，跳过创建 参考基线.md；' +
        '请按 skill workflow.md §0.3.B 无参考基线模式以需求背景 + 设计规范为信息源继续。',
      ],
    });
  }

  // 写入需求文档骨架
  const prdPath = getPrdPath(workspaceId, requirementTitle, '需求文档.md');
  await writeFileSafe(prdPath, generatePrdSkeleton(requirementTitle, type));
  results.push({ success: true, filePath: prdPath, action: 'created', warnings: [] });

  // 创建原型示例目录和 __prototype_pages.json
  const pagesJsonPath = getPrototypePath(workspaceId, requirementTitle, '__prototype_pages.json');
  await writeFileSafe(pagesJsonPath, '[]');
  results.push({ success: true, filePath: pagesJsonPath, action: 'created', warnings: [] });

  return results;
}
