---
name: pm-prototype-workflow
description: Generates and maintains PRD, HTML prototypes, YML annotations, and baseline docs in the 产品经理工作流 repo from 需求背景.md through 参考基线, 需求文档, and 原型示例. Use when creating PRD, product prototypes, requirement docs under prd/, reference baselines, prototype-preview, REQ numbering, kickoff prompts, product-line-driven knowledge base lookup, or when the user mentions 产品经理原型、需求文档、原型批注、参考基线、pm-prototype-workflow.
---

# 产品经理原型工作流

在 **产品经理工作流** 仓库中，从 `prd/{tenant_short_id}/{需求标题}/需求背景.md` 产出并维护：参考基线、PRD、HTML 中保真原型、YML 批注。预览入口 **`/prototype-preview.html?documentId=...`**；**禁止** `原型示例/index.html`。

**租户**：执行前须完成 workflow **阶段零 · 0.0**（MCP 调用 `resolve_tenant_context` 或解析路径得到 `{tenant_short_id}`）；禁止硬编码 `reference/1/`。

**知识库驱动（最高优先级硬约束）**：本 Skill 的所有参考资料**只能来自当前租户在阶段零 0.2 命中的知识库 `{kb_name}`**，路径锚为 `reference/{tenant_short_id}/{kb_name}/`。`{kb_name}` 不是固定值——它由 **0.1 需求声明的产品线** 在 **0.2 `list_knowledge_bases` 的 `product_line_ids` 匹配** 后得出，常态下每个租户/每条产品线对应一个 KB；可能命中 0 / 1 / ≥2 个，对应**无参考基线模式 / 正常模式 / 让用户选**三个分支（详见 workflow.md §0.2~0.3）。

**品牌白名单**：`{brand_whitelist}` 由 0.4 从命中的 `{kb_name}` 子目录扫描得到（命中 0 时降级为「仅产品线名」）。**任何产物（PRD / HTML / YML / 参考基线 / 批注）出现的品牌名 / 产品名 / 代码仓库名 / 业务后台名都必须属于 `{brand_whitelist}`**；不在白名单内的名称（尤其是 Skill 文档「附录 · 租户 1 历史示例」里出现的具体品牌/仓库名）一律视为跨租户上下文污染，违反时第 8 节自检 C 直接判失败。

**提问即停手**：抛出任何待确认问题的回合，**禁止在同一回合写文件**——详见第 4 节"提问"硬约束。

## Instructions

### 1. 加载参考文档（强制，按序）

执行任何产出前，**必须阅读**本 Skill 目录下 `references/` 中的文件（勿跳过）：

| 顺序 | 文件 | 内容 |
|------|------|------|
| 1 | [references/workflow.md](references/workflow.md) | 主流程、REQ 规则、阶段 0.0~0.4 + 1~8、自检 A/B/C、HTML/YML/基线模板 |
| 2 | [references/prd-template.md](references/prd-template.md) | PRD 9 章主结构（§2 待澄清、§5.4 时序图、§6 按页面分节 + 6.0 REQ 反向索引 + 6.1 共用规则）、删句测试/一处原则、附录 A/B、撰写指引 |
| 3 | [references/kickoff-prompts.md](references/kickoff-prompts.md) | A/B/C 档决策、启动提示词、epic 骨架 |

仓库内其他必读（路径在 0.2 命中后才确定，不要假设固定值）：

- `{global_baseline}` ＝ `reference/{tenant_short_id}/{kb_name}/参考基线.md`（0.2 命中 0 个 KB 时不存在，按 0.3 无参考基线模式处理）
- `01-设计规范和组件库/组件库设计规范.md`（设计规范工作区，跨租户共用）
- `{ref_kb_root}/` 下本租户在 `{kb_name}` 里实际登记的代码仓库（由 0.4 扫描 `ls reference/{tenant_short_id}/{kb_name}/` 得到，**不要按 Skill 附录示例假设**）

### 2. 判定档别并启动

1. 完成 **0.0 → 0.4** 全部阶段零（详见 workflow.md）；确认 `prd/{tenant_short_id}/{需求标题}/需求背景.md` 存在，顶部声明 **A / B / C 档**与**所属产品线**。
2. 按 [kickoff-prompts.md](references/kickoff-prompts.md) 第二节决策树选档。
3. 从 kickoff 复制对应启动模板（A / B / B 分轮 / C epic+story）发起任务。
4. 完成后更新仓库根目录 `log.md`。

### 3. 执行流程

复制以下清单跟踪进度；各阶段细则以 **workflow.md** 为准。

```
Task Progress:
- [ ] 阶段零：0.0 租户上下文（resolve_tenant_context）；0.1 产品线声明；0.2 知识库匹配（list_knowledge_bases × get_product_lines）；0.3 路径或退化分支；0.4 品牌白名单
- [ ] 1.4：A/B/C 档与 REQ 编号（A/B: REQ-{n}；C: REQ-{epic-id}.{n}）
- [ ] 1.5：全局基线补全 → prd/{需求}/参考基线.md（**仅参考基线模式**；无参考基线模式跳过此步）
- [ ] 2：按 prd-template 写/补 需求文档.md（§6 按页面分节：6.0 REQ 反向索引 + 6.1 共用规则 + 页面节四子节；含附录 A/B、§2 待澄清、§5.4 时序图按需；全文过删句测试）
- [ ] 3：拆页面清单（多品牌 → 每品牌单 HTML + 多屏）
- [ ] 4：原型 HTML（data-change / data-req / E 四态；**参考基线模式**才需 C 节 Token 对齐）
- [ ] 5：同名 .html.yml（仅 new|modified；元素级增量：rules 首行 REQ 行 + 第二行「现网 → 本期」，禁照搬 PRD）
- [ ] 6：确认 原型示例/ 无 index.html
- [ ] 7：回填 PRD 原型索引
- [ ] 8：workflow.md 第 8 节自检 A/B/C 全部通过（无参考基线模式跳过 B 中带 "(仅参考基线模式)" 标注的条目）
- [ ] log.md
```

### 4. 硬约束（违反则视为未完成）

| 主题 | 规则 |
|------|------|
| 提问 | **本回合一旦抛出待确认问题（AskUserQuestion 或正文里向用户求确认），该回合禁止再调用 Write/Edit/NotebookEdit 写任何产物**。禁止"先按默认推进，回头你再改"；必须停下等用户回答，下一回合再动手。仅当用户明确说"你看着办 / 默认就行 / 直接做"时可越过此规则 |
| 证据 | 现网/参考描述须有知识库条目锚（代码:行号 / 文档:页码 / 设计稿:节点 / 截图:区域 等）或基线 B 来源；无证据用 AskQuestion，禁止臆造；**无参考基线模式下**改为引用需求背景 + 设计规范 + 共用 Token，仍要锚到具体文件/章节 |
| 租户 | 仅读写本用户 `prd/{tenant_short_id}/` 与命中的 `reference/{tenant_short_id}/{kb_name}/` |
| 品牌白名单 | 产物中出现的所有品牌名 / 产品名 / 代码仓库名 / 业务后台名必须在阶段零 0.4 扫描得到的本租户 `{brand_whitelist}` 内；Skill 文档「附录 · 租户 1 历史示例」里的品牌/仓库名**仅作为格式范本**，**禁止**作为其他租户的默认值；出现跨租户品牌名 → 自检 C 失败 |
| PRD | 只写 What/Why 与前台展示字段/功能；禁止库表 DDL、字段类型、ER 图、后端接口契约；结构严格遵循 prd-template——**§6 按页面分节**（6.0 REQ 反向索引 + 6.1 共用规则只写一次 + 每页面一节：改动点只留「现网 / 本期」差量，交互、状态、数据展示各写一次）；**行文规范**：并列规则分点写（禁分号长句）、直接写目标行为，按 [否定句判定与改写](references/prd-template.md#否定句判定与改写) 删除无实现影响的排除式复述，保留有效权限/状态/资金/数据约束、历史只进 §1.2 修订记录（正文/AC/批注无 v0.x 版本注记）；全文过**删句测试**；按模板「字段与流程完整性」逐项核对字段默认/校验/联动及异常，未定参数集中待确认；同一句细则不在改动点和后三节重复；PRD 里的「见 §」写成 `[§6.2.4](#prd-sec-6-2-4)` 跳转 |
| 基线 | **参考基线模式**：需求级 `参考基线.md` 禁止粘贴全局 A/B/C；Token 以全局 C 节为准。**无参考基线模式**：不生成 `参考基线.md`，直接以需求背景 + 设计规范为信息源 |
| REQ | 4 处一致：需求背景 / D 表 / `data-req` / 批注 rules 首行 + PRD §6 标题（无参考基线模式下 D 表缺位，则 3 处一致：需求背景 / data-req / 批注 rules 首行 + PRD §6 标题） |
| HTML | **参考基线模式**：基于 B 节源页改造；`data-anno` 仅 new/modified。**无参考基线模式**：基于需求背景 + 设计规范创建，`data-change` 全部填 `new`。**两种模式都要求**：原型文字只能是终端用户真实可见的产品文案，给评审的解释/设计意图/兜底说明一律走 YML 批注。**HTML 不内置批注渲染**——不写 `anno-dot` 数字点 / `annotations` 批注侧栏 / `anno-toggle` 开关，批注气泡由预览台从 `.html.yml` 注入，HTML 只留 `data-anno`/`data-change`/`data-req` 锚点（自带一套 + YML 一套会重影） |
| YML | 批注唯一源；**只写元素级增量**——rules 首行 `[REQ-x · new\|modified]`、第二行 `现网：… → 本期：…`，正文仅本元素的枚举/默认值/校验/联动/异常文案，全局背景用 `完整背景见 PRD §6.{n}` 指针；**禁止照搬 PRD 原句**；禁止 kept/基线说明型批注 |
| 预览 | 仅公用预览台 URL + `__prototype_pages.json` |

### 5. 标准产物目录

**A / B 档（参考基线模式）**：

```text
prd/{tenant_short_id}/{需求标题}/
├── 需求背景.md
├── 参考基线.md         ← 仅参考基线模式生成
├── 需求文档.md
└── 原型示例/
    ├── __prototype_pages.json
    ├── {页面}.html
    ├── {页面}.html.yml
    └── assets/
```

**A / B 档（无参考基线模式）**：与上同，**唯一差异是不生成 `参考基线.md`**。`需求文档.md` §1.2 修订记录加一行 `[no-baseline-mode] 本需求暂无对应产品线知识库`。

**C 档**：`prd/{tenant_short_id}/{epic}/epic.md` + 子目录 `{epic}-{story}/`（REQ 用 `REQ-{epic-id}.{n}`）。

### 6. 参考仓库（阶段零 · 0.4 扫描得到）

**正确做法**：阶段零 0.2 命中 KB 后，`ls reference/{tenant_short_id}/{kb_name}/` 拿到子目录列表（仓库目录、设计稿目录、文档目录等），形成本租户 `{brand_whitelist}` 与品牌-仓库对照。**没有任何品牌/仓库是默认的**——Skill 不假设你的项目里一定有某个品牌或某个仓库。

**0.2 命中 0 个 KB 时**：跳过本节扫描，`{brand_whitelist}` 仅含 0.1 声明的产品线名；多品牌通用规则（**每品牌一个 HTML**、`section.proto-screen` 多屏切换）在产品线 ≥ 2 时仍适用。

> ### 附录 · 租户 1 历史示例（其他租户作废，仅用于理解格式）
>
> **以下表格不是默认值、不是模板缺省、不是 fallback**——它只是租户 1 历史上确实长这样的快照，给开发者直观感受"品牌-仓库对照表填出来大概什么样"。**TK / 任何其他租户不要照抄这两行**。
>
> | 场景（仅租户 1 适用） | `reference/1/{kb_name}/` 下目录 |
> |------|-------------------------------|
> | OkeyProxy 用户侧 | `ipglobal-front-web` |
> | OkeyProxy 管理后台 | `ipglobal-admin-web` |
> | GloryCloud 用户侧 | `overseas-glorycloud-nuxt-web` |
> | GloryCloud 管理后台 | `goproxy-admin-web` |

### 7. 生成指令模板

用户要求「生成原型 / 全套产物」时：

```text
请基于 prd/{tenant_short_id}/{需求标题}/需求背景.md，按 pm-prototype-workflow Skill 的 references/workflow.md 完整流程产出：
阶段零 0.0~0.4 → （若命中 KB）参考基线 / （未命中）无参考基线模式 → 需求文档（references/prd-template.md）→ 原型 HTML + YML → 回填 PRD → 第 8 节自检 → log.md
禁止 原型示例/index.html
禁止 任何不在 {brand_whitelist} 内的品牌名 / 仓库名出现在产物里
```

## Additional resources

| 资源 | 路径 |
|------|------|
| 主流程全文 | [references/workflow.md](references/workflow.md) |
| PRD 模板 | [references/prd-template.md](references/prd-template.md) |
| 启动提示词 | [references/kickoff-prompts.md](references/kickoff-prompts.md) |
| 成品示例（仅租户 1，新版 §6 结构样板） | `prd/1/D3/` |
| 工作台 | [README.md](../../README.md) |
| 旧路径说明 | [skill/README.md](../README.md) |

维护说明：工作流正文仅维护于 `references/`；`skill/` 保留跳转说明，勿在 `skill/` 下再写正文副本。
