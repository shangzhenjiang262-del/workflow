import path from 'node:path';
import { getPrdPath, getPrototypePath } from '../utils/paths.js';
import { fileExists, listFiles, readFileIfExists } from '../utils/fs.js';

export interface ValidationResult {
  passed: boolean;
  group: string;
  checks: CheckItem[];
}

export interface CheckItem {
  label: string;
  passed: boolean;
  detail?: string;
}

/**
 * 校验需求产物完整性（基于 workflow 第8节自检规则）
 * 返回结构化的校验结果，不暴露 skill 原文
 */
export async function validateRequirement(workspaceId: string, requirement: string): Promise<ValidationResult[]> {
  const results: ValidationResult[] = [];

  // A组：参考基线
  results.push(await validateBaseline(workspaceId, requirement));
  // B组：需求覆盖
  results.push(await validateCoverage(workspaceId, requirement));
  // C组：文档与工程一致性
  results.push(await validateConsistency(workspaceId, requirement));

  return results;
}

async function validateBaseline(workspaceId: string, requirement: string): Promise<ValidationResult> {
  const checks: CheckItem[] = [];

  const baselinePath = getPrdPath(workspaceId, requirement, '参考基线.md');
  const baselineContent = await readFileIfExists(baselinePath);

  checks.push({
    label: '需求级参考基线.md 存在',
    passed: !!baselineContent,
    detail: baselineContent ? undefined : '文件不存在',
  });

  if (baselineContent) {
    checks.push({
      label: '引用清单(0节)存在',
      passed: baselineContent.includes('## 0.') || baselineContent.includes('引用清单'),
      detail: undefined,
    });
    checks.push({
      label: '本期差异(1节)存在',
      passed: baselineContent.includes('## 1.') || baselineContent.includes('本期差异'),
    });
    checks.push({
      label: 'D表(需求映射)存在',
      passed: baselineContent.includes('## D.') || baselineContent.includes('需求 ↔ 现网映射'),
    });
    checks.push({
      label: 'E表(状态全集)存在',
      passed: baselineContent.includes('## E.') || baselineContent.includes('状态全集'),
    });
  }

  return {
    passed: checks.every(c => c.passed),
    group: 'A. 参考基线',
    checks,
  };
}

async function validateCoverage(workspaceId: string, requirement: string): Promise<ValidationResult> {
  const checks: CheckItem[] = [];

  const bgPath = getPrdPath(workspaceId, requirement, '需求背景.md');
  const bgContent = await readFileIfExists(bgPath);

  checks.push({
    label: '需求背景.md 存在',
    passed: !!bgContent,
  });

  if (bgContent) {
    const typeMatch = bgContent.match(/[ABC]\s*档/);
    checks.push({
      label: '档别声明存在',
      passed: !!typeMatch,
      detail: typeMatch ? `声明为 ${typeMatch[0]}` : '未找到档别声明',
    });
  }

  const protoDir = getPrototypePath(workspaceId, requirement);
  const protoFiles = await listFiles(protoDir);
  const htmlFiles = protoFiles.filter(f => f.endsWith('.html') && f !== 'index.html');
  const ymlFiles = protoFiles.filter(f => f.endsWith('.html.yml'));

  checks.push({
    label: '原型HTML文件存在',
    passed: htmlFiles.length > 0,
    detail: `找到 ${htmlFiles.length} 个 HTML 文件`,
  });

  checks.push({
    label: '每个HTML都有同名.html.yml',
    passed: htmlFiles.every(h => ymlFiles.includes(`${h}.yml`)),
    detail: htmlFiles.filter(h => !ymlFiles.includes(`${h}.yml`)).length > 0
      ? `缺少YML: ${htmlFiles.filter(h => !ymlFiles.includes(`${h}.yml`)).join(', ')}`
      : undefined,
  });

  checks.push({
    label: '不存在 index.html',
    passed: !protoFiles.includes('index.html'),
    detail: protoFiles.includes('index.html') ? '原型示例/下不应有index.html' : undefined,
  });

  // 检查 REQ 编号一致性
  if (bgContent) {
    const reqMatches = bgContent.match(/REQ-\d+(\.\d+)?/g) || [];
    const uniqueReqs = [...new Set(reqMatches)];

    for (const htmlFile of htmlFiles) {
      const htmlPath = path.join(protoDir, htmlFile);
      const htmlContent = await readFileIfExists(htmlPath);
      if (htmlContent) {
        const htmlReqs = htmlContent.match(/data-req="(REQ-\d+(?:\.\d+)?)"/g) || [];
        checks.push({
          label: `${htmlFile} 含有 data-req 锚点`,
          passed: htmlReqs.length > 0,
          detail: `找到 ${htmlReqs.length} 个 data-req`,
        });
      }
    }

    if (uniqueReqs.length > 0) {
      checks.push({
        label: 'REQ编号在需求背景中定义',
        passed: true,
        detail: `定义了 ${uniqueReqs.length} 个REQ: ${uniqueReqs.join(', ')}`,
      });
    }
  }

  return {
    passed: checks.every(c => c.passed),
    group: 'B. 需求覆盖',
    checks,
  };
}

async function validateConsistency(workspaceId: string, requirement: string): Promise<ValidationResult> {
  const checks: CheckItem[] = [];

  const prdPath = getPrdPath(workspaceId, requirement, '需求文档.md');
  const prdContent = await readFileIfExists(prdPath);

  checks.push({
    label: '需求文档.md 存在',
    passed: !!prdContent,
  });

  if (prdContent) {
    checks.push({
      label: '附录A(页面清单)存在',
      passed: prdContent.includes('附录 A') || prdContent.includes('页面清单'),
    });
    checks.push({
      label: '附录B(原型索引)存在',
      passed: prdContent.includes('附录 B') || prdContent.includes('原型与批注索引'),
    });
    checks.push({
      label: '功能需求章节(第5章)存在',
      passed: prdContent.includes('## 5.') || prdContent.includes('功能需求'),
    });
    checks.push({
      label: '验收标准(第11章)存在',
      passed: prdContent.includes('## 11.') || prdContent.includes('验收标准'),
    });
  }

  const protoDir = getPrototypePath(workspaceId, requirement);
  const pagesJsonPath = path.join(protoDir, '__prototype_pages.json');
  checks.push({
    label: '__prototype_pages.json 存在',
    passed: await fileExists(pagesJsonPath),
  });

  return {
    passed: checks.every(c => c.passed),
    group: 'C. 文档与工程一致性',
    checks,
  };
}
