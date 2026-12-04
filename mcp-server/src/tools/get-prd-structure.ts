import { getPrdStructureByType, type PrdStructure } from '../skill-engine/templates.js';

export type PrdType = 'A' | 'B' | 'C';

export interface PrdStructureResponse {
  structure: PrdStructure;
  rules: StructureRules;
}

export interface StructureRules {
  reqNumbering: string;
  directoryPattern: string;
  mandatoryChecks: string[];
}

/**
 * 返回 PRD 结构要求（不暴露 skill 原文）
 * 输出结构化的骨架信息、必填章节和验证规则摘要
 */
export function getPrdStructureInfo(type: PrdType): PrdStructureResponse {
  const structure = getPrdStructureByType(type);

  const rulesMap: Record<PrdType, StructureRules> = {
    A: {
      reqNumbering: 'REQ-{n}，n从1起，强相关≤4条',
      directoryPattern: 'prd/{UUID}/{需求标题}/',
      mandatoryChecks: [
        '需求背景.md 顶部声明 A 档',
        '参考基线.md 四节齐全（引用清单/本期差异/D表/E表）',
        '需求文档.md 12章+附录A/B',
        '每个HTML有同名.yml',
        '禁止 原型示例/index.html',
        'REQ编号4处一致（需求背景/D表/data-req/批注rules首行+PRD§5标题）',
      ],
    },
    B: {
      reqNumbering: 'REQ-{n}，分轮触发，每轮声明范围',
      directoryPattern: 'prd/{UUID}/{需求标题}/',
      mandatoryChecks: [
        '需求背景.md 顶部声明 B 档',
        '参考基线.md 四节齐全',
        '需求文档.md 12章+附录A/B',
        '本轮范围在提示词中显式声明',
        '不在本轮的页面在附录A标"待产出（第X轮）"',
        'REQ编号4处一致',
      ],
    },
    C: {
      reqNumbering: 'REQ-{epic-id}.{n}，避免story间编号冲突',
      directoryPattern: 'prd/{UUID}/{epic标题}/ 下含 epic.md + 子目录',
      mandatoryChecks: [
        '父目录含 epic.md（业务目标/子需求清单/里程碑）',
        '子目录命名: {epic标题}-{动词短语}',
        '每个story目录结构同A/B档',
        'story PRD路径回填到 epic.md 子需求清单',
        'REQ编号使用 REQ-{epic-id}.{n} 格式',
      ],
    },
  };

  return {
    structure,
    rules: rulesMap[type],
  };
}
