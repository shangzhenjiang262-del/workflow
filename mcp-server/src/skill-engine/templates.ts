import { getSkillData } from './loader.js';

export interface PrdStructure {
  type: 'A' | 'B' | 'C';
  description: string;
  requiredFiles: string[];
  chapters: ChapterInfo[];
  appendices: string[];
}

export interface ChapterInfo {
  number: number;
  title: string;
  required: boolean;
  keyFields: string[];
}

/**
 * 返回 PRD 结构信息（不暴露 skill 原文）
 */
export function getPrdStructureByType(type: 'A' | 'B' | 'C'): PrdStructure {
  const baseChapters: ChapterInfo[] = [
    { number: 1, title: '文档信息', required: true, keyFields: ['基本信息', '修订记录', '术语表'] },
    { number: 2, title: '背景与目标', required: true, keyFields: ['业务背景', '产品目标', '成功指标', '当前业务状态', '相关能力识别'] },
    { number: 3, title: '范围', required: true, keyFields: ['范围内(REQ列表)', '范围外', '待确认事项'] },
    { number: 4, title: '用户旅程', required: true, keyFields: ['目标用户', '前置条件', '主流程(Mermaid)', '异常流程'] },
    { number: 5, title: '功能需求', required: true, keyFields: ['各REQ模块(界面布局/交互说明/状态说明/数据展示)'] },
    { number: 6, title: '数据概念', required: true, keyFields: ['业务实体定义'] },
    { number: 7, title: '非功能需求', required: true, keyFields: ['性能', '兼容性', '向后兼容', '无障碍'] },
    { number: 8, title: '依赖与约束', required: true, keyFields: ['外部依赖', '技术约束'] },
    { number: 9, title: '项目计划', required: true, keyFields: ['里程碑', '资源需求'] },
    { number: 10, title: '风险', required: true, keyFields: ['风险项', '缓解措施'] },
    { number: 11, title: '验收标准', required: true, keyFields: ['AC-xxx(功能验收)', 'UX-xxx(体验验收)'] },
    { number: 12, title: '待澄清问题', required: true, keyFields: ['待确认问题列表'] },
  ];

  const appendices = ['附录 A. 页面清单(含改造类型/基线来源/覆盖需求)', '附录 B. 原型与批注索引'];

  switch (type) {
    case 'A':
      return {
        type: 'A',
        description: '单需求多REQ - 强相关≤4条小需求，一次性整包',
        requiredFiles: ['需求背景.md', '参考基线.md', '需求文档.md', '原型示例/__prototype_pages.json'],
        chapters: baseChapters,
        appendices,
      };
    case 'B':
      return {
        type: 'B',
        description: '单需求目录分轮触发 - 跨端/跨页面但同主题，5~10条',
        requiredFiles: ['需求背景.md', '参考基线.md', '需求文档.md', '原型示例/__prototype_pages.json'],
        chapters: baseChapters,
        appendices,
      };
    case 'C':
      return {
        type: 'C',
        description: 'epic+story父子结构 - ≥10条或多模块独立可评审',
        requiredFiles: ['epic.md', '参考基线.md'],
        chapters: baseChapters,
        appendices: [...appendices, 'epic.md(业务目标/子需求清单/全局基线引用汇总/里程碑)'],
      };
  }
}

/**
 * 生成 PRD 文件骨架内容
 */
export function generatePrdSkeleton(requirementTitle: string, type: 'A' | 'B' | 'C'): string {
  const structure = getPrdStructureByType(type);

  return `# ${requirementTitle} - 需求文档

## 1. 文档信息

### 1.1 基本信息
| 项目 | 内容 |
|------|------|
| 需求标题 | ${requirementTitle} |
| 文档版本 | v1.0 |
| 档别 | ${type} 档 |
| 创建日期 | ${new Date().toISOString().split('T')[0]} |

### 1.2 修订记录
| 版本 | 日期 | 修订内容 | 作者 |
|------|------|----------|------|
| v1.0 | ${new Date().toISOString().split('T')[0]} | 初始版本 | |

### 1.3 术语表
| 术语 | 定义 |
|------|------|
| | |

## 2. 背景与目标

### 2.1 业务背景
<!-- 描述业务痛点和现状 -->

### 2.2 产品目标
<!-- 本次需求要达成的目标 -->

### 2.3 成功指标
<!-- 可量化的成功标准 -->

### 2.4 当前业务状态
<!-- 现有系统能力描述 -->

### 2.5 相关能力识别
| # | 能力 | 来源 | 状态 |
|---|------|------|------|
| | | | |

## 3. 范围

### 3.1 范围内
<!-- REQ-1 ~ REQ-N 列表 -->

### 3.2 范围外
<!-- 明确不在本次范围的内容 -->

### 3.3 待确认事项
<!-- 需要进一步确认的问题 -->

## 4. 用户旅程

### 4.1 目标用户
<!-- 用户角色和特征 -->

### 4.2 前置条件
<!-- 用户进入流程前需满足的条件 -->

### 4.3 主流程
\`\`\`mermaid
flowchart TD
  A[开始] --> B[步骤1]
  B --> C[步骤2]
  C --> D[结束]
\`\`\`

### 4.4 异常流程
<!-- 异常场景处理 -->

## 5. 功能需求

### 5.1 [REQ-1] 功能模块名称
#### 功能说明
#### 界面布局
#### 交互说明
#### 状态说明
#### 数据展示

## 6. 数据概念
| 实体 | 说明 | 关键字段 |
|------|------|----------|
| | | |

## 7. 非功能需求
| 类型 | 要求 |
|------|------|
| 性能 | |
| 兼容性 | |
| 向后兼容 | |
| 无障碍 | |

## 8. 依赖与约束
<!-- 外部依赖和技术约束 -->

## 9. 项目计划
### 里程碑
| 阶段 | 时间 | 产出 |
|------|------|------|
| | | |

## 10. 风险
| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|----------|
| | | | |

## 11. 验收标准
| ID | 类型 | 验收条件 |
|----|------|----------|
| AC-001 | 功能 | |
| UX-001 | 体验 | |

## 12. 待澄清问题
| # | 问题 | 状态 |
|---|------|------|
| | | |

## 附录

### 附录 A. 页面清单
| # | 页面名称 | 改造类型 | 基线来源 | 覆盖需求 | 状态 |
|---|----------|----------|----------|----------|------|
| | | | | | |

### 附录 B. 原型与批注索引
| # | 页面 | HTML路径 | YML路径 | 原型入口 |
|---|------|----------|---------|----------|
| | | | | |
`;
}

/**
 * 生成参考基线骨架（相对 prd/{shortId}/{需求}/参考基线.md）
 *
 * 仅在「参考基线模式」下调用——即本租户该产品线已命中具体的 kbName 时。
 * 无参考基线模式下不应调用本函数，调用方需自行判断 kbName 是否为空。
 *
 * 骨架内所有品牌/页面 ID 都是 `{占位符}` 形式，由产品/agent 按本租户实际白名单填入。
 */
export function generateBaselineSkeleton(
  requirementTitle: string,
  shortId: string,
  kbName: string
): string {
  if (!kbName || !kbName.trim()) {
    throw new Error(
      '[generateBaselineSkeleton] kbName is required (no default). ' +
      '若本租户尚无该产品线的知识库，应进入无参考基线模式，不要调用本函数。'
    );
  }
  const globalRel = `../../../reference/${shortId}/${kbName}/参考基线-全局.md`;
  return `# 参考基线 - ${requirementTitle}

> 本文件只放需求专属内容（D 需求映射 + E 状态全集 + 本期差异）；通用部分见 [${globalRel}](${globalRel})。
> 禁止把全局库内容复制到本文件；只允许"引用 + 本期差异"。

## 0. 引用清单（必填）

- A 节：\`参考基线-全局.md#A\`（本期涉及：）
- C 节 风格 Token：
  - \`参考基线-全局.md#C-{品牌}\`
- B 节 页面快照：
  - \`参考基线-全局.md#B-{端或品牌}-{页面}\`

> 占位符 \`{品牌}\` / \`{端}\` / \`{页面}\` 由产品按本租户 0.4 白名单实际命名替换；不要照抄其他租户示例。

## 1. 本期差异

| # | 差异点 | 处置 | 状态 |
|---|--------|------|------|
| 1 | | | 待补 |

## D. 需求 ↔ 现网映射

| 需求编号 | 原文（节选） | 现网现状（引用全局 B 锚） | 改造类型 | 落地页面 + 区块 |
|----------|--------------|---------------------------|----------|-----------------|
| REQ-1 | | | | |

## E. 状态全集

| 页面 | 默认态 | 异常态 | 空态 | 权限不足态 |
|------|--------|--------|------|------------|
| | | | | |
`;
}
