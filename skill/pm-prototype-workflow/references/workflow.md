# 产品经理原型生成（workflow）

> 主流程参考文档。入口：[SKILL.md](../SKILL.md)。开需求抄模板：[kickoff-prompts.md](kickoff-prompts.md)。PRD 结构：[prd-template.md](prd-template.md)。

## 职责

在每次创建需求后，基于 `prd/{需求标题}/需求背景.md` 生成并维护完整的产品交付物，包括 `需求文档.md`、HTML 中保真原型、YML 批注文件，以及通过公用预览台访问原型（**禁止**在 `原型示例/` 下再生成 `index.html`）。

本技能的目标不是只画一个页面，而是让每个需求都稳定走完一遍：**需求背景 -> 需求文档 -> 页面清单 -> HTML 原型 -> 批注 -> 回填文档 -> 自检**。

## reference 目录约定（与 prd 租户隔离对齐）

磁盘结构：`reference/{tenant_short_id}/{kb_name}/`（与 `prd/{tenant_short_id}/` 同级）。

| 占位符 | 含义 |
|--------|------|
| `{tenant_short_id}` | 当前客户 short_id（**禁止硬编码 `1`**，须从租户上下文解析） |
| `{kb_name}` | 知识库名称；由本租户阶段零 0.2 按产品线匹配得出（`list_knowledge_bases × get_product_lines`），具体值由租户自定，**不存在跨租户默认值** |
| `{ref_kb_root}` | `reference/{tenant_short_id}/{kb_name}` |
| `{global_baseline}` | `{ref_kb_root}/参考基线.md` |
| `{prd_root}` | `prd/{tenant_short_id}/{需求标题}` |

说明：

- 工作台「知识库管理」中每个知识库对应 `reference/{tenant_short_id}/` 下一层**同名文件夹**。
- **使用 pm-workflow MCP 时**：启动前配置 `PM_WORKFLOW_API_KEY`（工作台 → MCP 集成），阶段零 **必须先** 调用 `resolve_tenant_context`，仅使用返回的 `shortId` 与 `knowledgeBases`。
- **禁止**读取其它租户的 `reference/{其它 short_id}/` 或 `prd/{其它 short_id}/`。
- 历史管理员数据示例：`tenant_short_id=1`；其它用户以 MCP / profile 返回为准。

## 标准目录

参考基线分两层（**全局公共库 + 需求级差异**），并按 **第 1.4 节多需求拆分粒度** 选档；每个需求目录必须保持一致结构：

**A / B 档（单需求目录，1 个 prd 子目录）**：

```text
reference/
└── {tenant_short_id}/                 # 由 0.0 解析或 MCP 返回
    └── {kb_name}/                      # 由 0.2 按产品线匹配得出（参考基线模式）；无参考基线模式下整个 {kb_name} 目录可能不存在
        ├── 参考基线.md                # 跨需求共享：A + C + B + 贡献流程（仅参考基线模式）
        ├── {repo-or-asset-A}/         # 由 0.4 扫描 ls reference/{shortId}/{kb_name}/ 得到；具体目录名由本租户实际登记决定
        ├── {repo-or-asset-B}/
        └── ...

prd/
└── {tenant_short_id}/
    └── {需求标题}/
        ├── 需求背景.md
        ├── 参考基线.md              # 只放：引用清单 + 本期差异 + D 需求映射 + E 状态全集（仅参考基线模式生成；禁止复制全局库内容）
        ├── 需求文档.md
        └── 原型示例/
            ├── __prototype_pages.json   # 由服务端扫描/刷新，供预览台列表
            ├── {页面名称}.html
            ├── {页面名称}.html.yml
            └── assets/
```

**C 档（epic + story 父子结构，1 个父 + N 个子）**：

```text
prd/
└── {tenant_short_id}/
    └── {epic 标题}/                          # 父目录 = epic 总览
        ├── epic.md                           # 业务目标 / 子需求清单（含 EPIC-{n}、各 story 优先级与依赖）/ 全局基线引用汇总 / 里程碑
        ├── 参考基线.md                       # epic 级，只汇总各 story 引用的全局锚；无 D / E（仅参考基线模式）
        ├── {epic 标题}-{story 短语 1}/       # 子目录 = 独立完整需求
        │   ├── 需求背景.md
        │   ├── 参考基线.md                   # story 级，与 A / B 档同结构
        │   ├── 需求文档.md
        │   └── 原型示例/
        ├── {epic 标题}-{story 短语 2}/
        └── {epic 标题}-{story 短语 N}/
```

> C 档下 story 内的 REQ 编号必须用 `REQ-{epic-id}.{n}`，避免不同 story 间编号冲突；详见「REQ 编号规则」。

说明：

- `reference/{tenant_short_id}/{kb_name}/参考基线.md`：**跨需求共享**的"现网快照 + Token 库"，按品牌 / 按页面分块；新需求**优先引用**，命中不到时按文末「贡献流程」补回库再被引用。详见文末「参考基线 模板 · 模板 A」。
- `需求背景.md`：由需求创建或同步流程生成，作为所有后续产物的上游输入；**顶部须声明本需求采用 A / B / C 档**（见第 1.4 节）。
- `参考基线.md`（需求级 / story 级）：**必产物**。在写 PRD 与原型之前先产出，只放需求专属内容（引用全局锚 + 本期差异 + D + E）；**禁止把全局库内容复制到本文件**。详见「阶段 1.5」与文末「参考基线 模板 · 模板 B」。
- `epic.md`（仅 C 档）：父需求总览。包含业务目标 / 子需求清单 / 全局基线引用汇总 / 里程碑；模板见 `kickoff-prompts.md` 第八节。
- `参考基线.md`（epic 级，仅 C 档）：只列引用清单汇总，不写 D / E。
- `需求文档.md`：由需求背景 + 参考基线扩展而来，**结构须完整遵循** `prd-template.md`（含用户旅程、功能需求、验收标准、附录中的页面清单与原型索引等）。
- **原型预览入口（唯一）**：`/prototype-preview.html?documentId=<文档ID>`（由 `server/server.js` 动态渲染，含列表 / PRD / 批注三 Tab）。**禁止**创建 `原型示例/index.html`（会与预览台重复，且缺少批注气泡注入）。
- `原型示例/{页面名称}.html`：可直接在浏览器打开的中保真原型。
- `原型示例/{页面名称}.html.yml`：与 HTML 同名的批注文件，使用 selector 绑定页面元素。
- `原型示例/assets/`：仅放当前需求原型所需图片、图标或静态资源。
- **启动提示词**：开新需求时直接打开 `kickoff-prompts.md`，按选定档复制对应模板（A 简版 / B 标准版 / B 档分轮 / C 档 epic + story 变体）。


## 核心原则

1. **先读后写，遵循项目现有约定**：写 PRD 前必须先了解项目上下文，确保输出与项目现有风格一致
2. **基于证据，不猜测**：所有关于项目现状、已有能力、业务流程的描述必须有文档/代码依据；找不到证据时必须使用 AskUserQuestion 确认，**禁止凭空推测**
3. **PRD 只描述 What 和 Why，不规定 How**：PRD 定义业务需求和目标，技术实现细节（如数据库选型、API 路径设计、具体算法）属于 HLD 范畴
4. **关键问题必须确认，非关键问题直接给建议**：减少不必要的交互，提高效率



## REQ 编号规则（硬约束）

REQ 编号是把 **需求背景 / 参考基线 / PRD / 原型 / 批注** 串起来的唯一线索；编号一旦错乱，整套追溯就崩了。

**编号格式**（与第 1.4 节档别对应）：

- **A / B 档**：`REQ-{n}`（`n` 从 1 起；同一需求内全局唯一）
- **C 档（epic + story）**：`REQ-{epic-id}.{n}`（`epic-id` 来自父目录 `epic.md` 的 `EPIC-x`）

**生成规则**：

- 编号即按 `prd/{需求}/需求背景.md` 的「需求概述」列表顺序自动分配，不要重排
- 编号一旦确定**不得回收**；新增诉求只追加更大编号，不复用已废弃编号
- 拆分需求时若把 1 条诉求拆为 2 条，**保留原编号给主诉求**，新诉求追加更大编号

**4 处一致（硬约束）**：

同一编号必须在以下 4 处同时出现，**任何一处缺失或不一致都会被自检拦截**：

| # | 位置 | 字段 / 形式 |
|---|------|--------------|
| 1 | `prd/{需求}/需求背景.md` | 「需求概述」列表的编号 |
| 2 | `prd/{需求}/参考基线.md` | 「D. 需求 ↔ 现网映射」表「需求编号」列 |
| 3 | `prd/{需求}/原型示例/*.html` | 元素的 `data-req="REQ-x.y"` 属性 |
| 4 | `prd/{需求}/原型示例/*.html.yml` + `需求文档.md` 第 6 章页面节标题 | 批注 `rules` 首行 `[REQ-x · new|modified]`；PRD 页面节标题形如 `### 6.2 {端} · {页面名} [REQ-1, REQ-2]` |

**校验方式**（第 8 节自检 B 组会自动执行）：

- 对每条 `REQ-x.y`，确认 4 处都能 `grep` 到
- 对每个 `data-req` 锚，确认对应编号在需求背景与 D 表中存在



## 上游输入

开始生成前必须阅读：

- 当前需求：`prd/{tenant_short_id}/{需求标题}/需求背景.md`
- **全局参考基线**：`reference/{tenant_short_id}/{kb_name}/参考基线.md`（**必读**；含 A 端品牌映射 + C 风格 Token 库 + B 现网页面快照库）
- UI 规范：`01-设计规范和组件库/组件库设计规范.md`
- 如已存在：`prd/{tenant_short_id}/{需求标题}/参考基线.md`（**必读**；只含本需求专属的引用清单 + 差异 + D + E）
- 如已存在：`prd/{tenant_short_id}/{需求标题}/需求文档.md`
- 如已存在：`prd/{tenant_short_id}/{需求标题}/原型示例/*.html` 与 `*.html.yml`
- 线上前端参考（若本地已拉取）：`reference/{tenant_short_id}/{kb_name}/` 下各仓库/资源目录，对照关系按阶段零 0.4 扫描得出的 `{brand_whitelist}` 决定；拉取方式见 `reference/README.md`

设计 Tokens 取值**强制优先级**（高 → 低）：

1. **全局参考基线 C 节**（仅参考基线模式）：`reference/{tenant_short_id}/{kb_name}/参考基线.md` 中按品牌切分的 `#C-{品牌}` / `#C-{端}-{品牌}` 章节——具体章节命名由本租户实际品牌决定（命名格式见 0.5 附录·租户 1 历史示例），跨需求共享
2. **需求级本期差异**（仅参考基线模式）：`prd/{tenant_short_id}/{需求标题}/参考基线.md` 的「1. 本期差异」中若临时声明了未回填全局的 Token，本需求生效；落地后须按贡献流程合并回全局
3. UI 规范：`01-设计规范和组件库/组件库设计规范.md`（跨租户共用）
4. 下表通用兜底（**仅在前三者都缺失时使用**；**无参考基线模式下**前两项不存在，本表与设计规范合并作为唯一 Token 来源；禁止与设计规范冲突）

| Token | 兜底值 | 用途 |
|-------|--------|------|
| `primary` | `#2563eb` | 主色、按钮、链接、选中态 |
| `accent` | `#10b981` | 成功、完成、正向状态 |
| `warning` | `#f59e0b` | 预警、注意提示、批注点 |
| `danger` | `#ef4444` | 错误、删除、失败 |
| `bg` | `#f8fafc` | 页面背景 |
| `border` | `#e2e8f0` | 边框 |
| `body` | `Inter` | 正文字体 |
| `code` | `JetBrains Mono` | 代码字体 |

间距通用兜底为 4px 网格：`xs(4)`、`sm(8)`、`md(12)`、`lg(16)`、`xl(24)`、`2xl(32)`、`3xl(48)`、`4xl(64)`；**若全局 C 节给出现网间距值，按全局 C 节为准**。

> **强约束**：一旦 `reference/{tenant_short_id}/{kb_name}/参考基线.md` 中对应品牌的 C 节存在，原型 CSS 中出现的颜色 / 字号 / 圆角 / 字体 / 间距 **必须逐条与全局 C 节一致**，禁止再使用上方兜底值。自检阶段会抽样核对。
> **禁止复制**：需求级 `参考基线.md` 不允许把全局 C / B 节内容粘贴一份；只允许"引用锚 + 本期差异"。

## 支持的 PRD 类型

1. **新功能（有 UI）** - 涉及用户界面的新功能
2. **新功能（无 UI / 后端）** - 后端服务、API、后台任务
3. **第三方集成** - 接入外部服务
4. **功能重构** - 不改变外部功能的内部重构
5. **性能/安全优化** - 非功能性改进



## 标准流程

### 阶段零：上下文收集（强制 · 0.0 ~ 0.5）

在开始任何 PRD 写作之前，**必须**先了解项目上下文。**禁止跳过此阶段，禁止在未读取相关文档的情况下猜测项目现状。**

整体流程：

```
0.0 租户上下文 ──► 0.1 产品线声明 ──► 0.2 知识库匹配 ──► 0.3 分支
                                                          ├─ 命中 1 个 KB → 参考基线模式
                                                          ├─ 命中 ≥ 2 个 → AskUserQuestion
                                                          └─ 0 个 KB → 无参考基线模式
                                       ──► 0.4 品牌白名单 ──► 0.5 知识库参考条目（多形态来源）
```

#### 0.0 租户上下文（强制，最先执行）

1. **已配置 pm-workflow MCP**：调用 `resolve_tenant_context`，记录 `shortId`、`prdRoot`、`referenceRoot`、`knowledgeBases`；后续路径一律用返回值，**workspaceId = shortId**。
   - 注意 `defaultKnowledgeBase`、`globalBaselinePath`、`brandRepoRoots` 这些字段**仅用于租户 1 历史兼容**；新流程下不应作为任何路径的默认值——`{kb_name}` 由 0.2 匹配得出，路径限定到 `reference/{shortId}/{kb_name}/`。
2. **未配置 MCP**：从当前任务路径解析 `prd/(\d+)/` 或 `reference/(\d+)/`；解析失败则 **AskQuestion** 询问 short_id，**禁止默认 1**。
3. 本步骤完成后**只确定租户**，不假设任何品牌/产品线/知识库。

#### 0.1 产品线声明

1. 读 `prd/{tenant_short_id}/{需求标题}/需求背景.md` 顶部「所属产品线」或「所属业务」字段。
2. 字段值是**自由文本**，由租户自定（TK / 光年 / 任意名词），**禁止把它与 OkeyProxy / GloryCloud 等任何外部品牌做关联**——它的含义对每个租户独立。
3. **未声明**：AskUserQuestion 询问产品线名，禁止默认。
4. **多产品线**：需求背景可声明多条；每条单独进入 0.2 匹配。

#### 0.2 知识库匹配（纯运行时，禁止硬编码）

1. 调用 `list_knowledge_bases` 获取完整 `knowledgeBases[{id, name, path, description, product_line_ids[]}]`。
2. 调用 `get_product_lines` 获取本租户 `[{id, name, code}]`（若 MCP 暂无此 tool，退化为：尝试在 KB 的 `description` 字段做产品线名子串匹配；仍无法定位则进入 0.3 无参考基线模式）。
3. 将 0.1 声明的产品线名在 `product_lines` 列表中按 `name`/`code` 精确匹配 → 得到 `productLineId`。
4. 在 `knowledgeBases` 中筛选 `product_line_ids.includes(productLineId)` 的项：
   - **命中 1 个** → `{kb_name}` = 该 KB 的 `name`，`{kb_path}` = `reference/{shortId}/{kb_name}`；走 **0.3.A 参考基线模式**。
   - **命中 ≥ 2 个** → **AskUserQuestion** 让用户选定，禁止默认；选定后转 0.3.A。
   - **命中 0 个**（KB 列表为空 / KB 都不适配本产品线） → 走 **0.3.B 无参考基线模式**。
5. **禁止**的兜底做法（这些都是历史 bug 源头，对新租户全错）：
   - 把"项目参考库 / OkeyProxy 参考库 / GloryCloud 参考库"等任何具体 KB 名当默认值。
   - 把 `resolve_tenant_context.defaultKnowledgeBase` 当万能 fallback（它对租户 1 之外的租户没有任何业务含义）。
   - 把 0.1 的产品线名硬塞进无关 KB 的 `product_line_ids`。

#### 0.3 分支：参考基线模式 vs 无参考基线模式

##### 0.3.A 参考基线模式（0.2 命中 1 个 KB）

- `{global_baseline}` = `reference/{shortId}/{kb_name}/参考基线.md`；按 §1.5 流程展开后续工作。
- 该 KB 的 `参考基线.md` 不存在 → AskUserQuestion 与用户确认是新建还是改走无参考基线模式。
- `参考基线.md` 缺章节（如 C 节为占位） → 按贡献流程补全后再继续，不允许带空章生成 PRD。

##### 0.3.B 无参考基线模式（0.2 命中 0 个 KB，**允许且常态**）

> **本模式不是降级，不是错误**。新租户、新产品线、刚接入 skill 的项目常态都是无 KB。Skill 必须能无 KB 跑完整个流程，不能报错卡住。

进入本模式后：

1. **不要**报错或自检失败；**不要**回填租户 1 示例兜底；**不要**生成 `参考基线.md`。
2. 在 log 写一条：`[no-baseline-mode] tenant={short_id} product_line={产品线名} kb_match=0`。
3. PRD §1.2 修订记录加一行 `[no-baseline-mode] 本需求暂无对应产品线知识库`，自检不计为违规（附录 A 为服务端维护的固定 5 列，不承载基线来源信息）。
4. 原型 HTML 不再要求"基于参考基线 B 节改造"；改为**基于需求背景 + 设计规范（`01-设计规范和组件库/组件库设计规范.md`）+ 共用 Token** 创建。`data-change` 全部填 `new`，不留 `modified`/`kept`。
5. 自检 B 中所有带 `(仅参考基线模式)` 标注的条目自动跳过（包括 D 表 100% 覆盖率、kept 区块来源、C 节 Token 对照等）。**仍保留**：REQ 编号一致性（无参考基线模式下退化为「需求背景 / data-req / 批注 rules 首行 + PRD §6 页面节标题」3 处一致）、§5.4 时序图按需必填、§6 按页面分节 + §6.0 REQ 反向索引、改动点「现网/本期」两行非空且不重复后三节、PRD「见 §」为锚链接、HTML 中无评审说明文案、PRD 无灰度章节。

#### 0.4 品牌白名单（从命中的 KB 实际目录扫描得到）

`{brand_whitelist}` 的构造规则按 0.3 分支不同：

- **参考基线模式**：`{brand_whitelist}` = `ls reference/{tenant_short_id}/{kb_name}/` 得到的所有子目录名（代码仓库目录、设计稿目录、文档目录、截图目录等）∪ 0.1 声明的产品线名。
- **无参考基线模式**：`{brand_whitelist}` = {0.1 声明的产品线名}（仅一项）。
- 子目录扫描可通过 MCP `read_reference_file`（读 KB 目录索引）或文件系统 `fs.readdirSync(kbPath)` 实现。

强制要求：

1. **本回合后续任何产物（PRD、HTML、YML、参考基线、批注、附录、术语表、上下游系统、影响范围、修订记录、术语缩写、对照表 等）中只允许出现 `{brand_whitelist}` 内的品牌名 / 仓库名**。
2. 若需求背景里出现了不在白名单的品牌（例如租户 34 的需求里写到了"OkeyProxy"），**AskQuestion 与用户澄清**——可能是产品线声明错了，也可能是用户笔误，不要默认归类或臆造对应关系。
3. 白名单为空（`{kb_name}` 命中且子目录也空 / 0.3.B 模式且产品线名也未提供） → AskUserQuestion。
4. 把白名单**写进本回合工作记录开头**：例如 `[brand_whitelist] tenant=34 mode=no-baseline → {TK 用户端}`。
5. **历史泄露名单**（Skill 文档「附录 · 租户 1 历史示例」里出现过的具体品牌/仓库）：`OkeyProxy / GloryCloud / IPIPGO / 光络云 / ipglobal-front-web / ipglobal-admin-web / overseas-glorycloud-nuxt-web / goproxy-admin-web` —— 这些**不在任何非租户 1 的白名单内**，自检 C 会单独 grep 这一名单，命中即失败。

#### 0.5 知识库参考条目（多形态来源）

> 仅在 **参考基线模式** 下需要本节；无参考基线模式跳到 §1 即可。

`reference/{tenant_short_id}/{kb_name}/` 是**多形态知识库**，常见条目类型如下，任意一种都可作为基线「来源」依据：

| 类型 | 典型形态 | 来源锚写法示例 |
|------|----------|----------------|
| 前端代码仓库 | Vue / React / Nuxt 工程源码 | `reference/{shortId}/{kb_name}/{repo}/pages/dashboard/buyProxy/index.vue:42-78` |
| 产品/需求文档 | PDF、Word、Markdown | `reference/{shortId}/{kb_name}/{文档名}.pdf#p.12` 或 `... .md#章节锚` |
| 设计稿 / 视觉资产 | Figma 链接、设计稿截图、PNG | `reference/{shortId}/{kb_name}/{品牌}-{页面}.png#区域` 或 Figma URL + 节点名 |
| 会议纪要 / 内部笔记 | Markdown / 飞书导出 / 邮件 | `reference/{shortId}/{kb_name}/{纪要名}.md#决议-YYYY-MM-DD` |
| 竞品 / 行业资料 | 截图、文章、白皮书 | `reference/{shortId}/{kb_name}/{竞品名}-pricing.png#套餐区` |

生成原型、拆页面、写交互与文案前，**必须先用 0.4 的白名单确认本期需求影响哪一端、哪一品牌**，再到 `reference/{tenant_short_id}/{kb_name}/{品牌/仓库}/` 下找对应条目阅读；**禁止**在未读知识库的情况下臆造菜单结构、购买流程或后台表单布局。

**证据要求**：PRD 或原型说明中涉及「与线上一致」「按设计稿」「按需求会议结论」时，必须在基线 B 节及 PRD §6 各节「一句话改动」/规则条目中注明**具体知识库条目锚**（代码路径+行号、文档+页码/章节、Figma+节点、截图文件名+区域 等），不得只写"参考线上"。找不到对应来源时使用 AskUserQuestion 确认，**禁止臆造路径或截图**。

**条目缺失处理**：若 `reference/{tenant_short_id}/{kb_name}/` 下相关条目不存在或无法访问，须在全局基线对应章节顶部明确写「未获取参考资料」并向用户确认数据源后再继续；仍须依据 `需求背景.md` 与 UI 规范完成原型。

> ### 附录 · 租户 1 历史示例（其他租户作废，仅用于理解格式）
>
> 租户 1 历史上的品牌-端-仓库对照（**仅租户 1 适用**，其他租户禁止照抄）：
>
> | 本地目录 | 品牌 | 端 |
> |----------|------|-----|
> | `ipglobal-admin-web` | **OkeyProxy** | 管理后台 |
> | `ipglobal-front-web` | **OkeyProxy** | 官网 |
> | `overseas-glorycloud-nuxt-web` | **GloryCloud（goproxy）** | 官网 |
> | `goproxy-admin-web` | **GloryCloud（goproxy）** | 管理后台 |
>
> 用法范式（**仅租户 1**）：用户侧购买流程 → 看对应品牌的 `*-front-web` / `*-nuxt-web`；运营/管理后台 → 看 `*-admin-web`；全新业务无线上代码 → 以 PDF / Figma / 截图 / 纪要为来源，按相同「来源锚」规则登记。其他租户按 0.4 实际白名单重构自己的对照规则。

### 1. 识别需求目录

从用户指定或当前上下文中确认 `{需求标题}`。如果当前打开的是 `prd/{tenant_short_id}/{需求标题}/需求背景.md`，则直接使用该目录。

输出前先确认以下信息：

- 需求标题
- 所属业务
- 需求详述
- 价值说明
- 影响用户或角色
- 关键限制、权限、异常场景

### 1.4 多小需求拆分粒度（必判断，先于参考基线）

一个大需求里常常包含多个原子诉求。**启动前先按下方决策树选档**，选错档会让 PRD 臃肿或评审节奏崩盘。

```mermaid
flowchart TD
  start[一个大需求里有多个小需求] --> q1{小需求总数}
  q1 -->|"≤ 4 条且强相关"| A["A 档: 单需求多 REQ\n一次性整包"]
  q1 -->|"5 ~ 10 条或跨端"| q2{各小需求是否独立可评审}
  q1 -->|"≥ 10 条或多模块"| C["C 档: epic + story 父子结构"]
  q2 -->|是| C
  q2 -->|否| B["B 档: 单需求目录\n分轮触发"]
```

| 档 | 适用 | prd 目录数 | 启动次数 | REQ 编号 |
|----|------|------------|----------|----------|
| **A** | 强相关 ≤ 4 条小需求 | 1 个 | 1 次 | `REQ-{n}` |
| **B** | 跨端 / 跨页面但同主题，5 ~ 10 条 | 1 个 | 多次（按页面分轮） | `REQ-{n}` |
| **C** | epic 级 ≥ 10 条 或多模块独立可评审 | 1 个父 + N 个子 | 1 次 epic + N 次 story | `REQ-{epic-id}.{n}` |

**强约束**：

- 选定的档必须写在 `prd/{需求}/需求背景.md` 顶部，作为后续所有产物的依据
- C 档下，子需求目录命名格式为 `{epic 标题}-{动词短语}`，命名一旦确定不得改
- A → B → C 升级（已经做了 A 档发现做不下）允许；B → A 降级（已经分目录了又合并）禁止
- 不同档对应的启动提示词模板见 [kickoff-prompts.md](kickoff-prompts.md)（**开新需求时直接打开抄**）

**目录结构与提示词模板**：见 `kickoff-prompts.md`（独立文件，免干扰）

### 1.5 参考基线对照（必产物，禁止跳过）

在动手写任何 PRD 或原型之前，**必须先打通两层基线**：

- **全局**：`reference/{tenant_short_id}/{kb_name}/参考基线.md`（跨需求共享，按品牌 + 按页面分块）
- **需求级**：`prd/{需求标题}/参考基线.md`（只放本需求专属：引用清单 + 本期差异 + D + E）

**强约束**：

- **仅参考基线模式**：没有需求级 `参考基线.md` 就**不得进入第 4 步生成 HTML 原型**；自检阶段会校验"引用清单 + D + E 齐全"且"所有引用锚都能在全局基线中解析到"。
- **无参考基线模式**：本节整体跳过——不生成 `参考基线.md`，直接进入第 2/3/4 步，原型基于需求背景 + 设计规范创建（详见 §0.3.B）。
- **禁止复制**：不允许把全局库的 A / B / C 内容粘贴到需求级；需求级只允许出现引用锚（占位格式 `参考基线.md#B-{端}-{页面}`、`参考基线.md#C-{品牌}`，具体值按本租户实际命名填）。
- **每条数据必须有来源**：全局基线 B / C 节须给出**知识库条目锚**——可以是 `reference/{shortId}/{kb_name}/{repo}/xxx.vue:行号`、`reference/{shortId}/{kb_name}/{文档}.pdf#p.X`、`reference/{shortId}/{kb_name}/{设计稿}.png#区域`、Figma 节点 URL、会议纪要章节锚 等任意一种（见 0.5 节表格）；找不到对应来源时必须使用 AskUserQuestion 确认，**禁止臆造**。

**操作步骤**：

1. **先读全局基线** `reference/{tenant_short_id}/{kb_name}/参考基线.md`，按本技能 **阶段零 0.2** 的"对照规则"确认需求影响哪一端 / 品牌 / 页面；列出可引用的 A / C / B 锚。
2. **缺什么补什么**：如果全局库的 C 节某品牌为"占位待补"，或 B 节缺少本期涉及的页面：
   - 在 `reference/{tenant_short_id}/{kb_name}/` 定位源文件，按全局基线末尾「贡献流程」**先把全局库补完整**（含来源行号）
   - 不要绕过全局库直接把 Token / 快照写在需求级
3. **写需求级 `参考基线.md`**（结构见文末「模板 B」）：
   - **0. 引用清单**：把上一步确认的 A / C / B 锚全部列出
   - **1. 本期差异**：列出"全局库尚未覆盖、本期临时新增"的差异点（如本期全新区块），并写明是否会回填全局
   - **D 表**：把 `需求背景.md` 每条原子诉求编号（`REQ-1`、`REQ-2`...），与全局 B 锚对齐，标出 `新增 / 修改 / 沿用 / 删除`
   - **E 表**：对每个改造页面列出 默认 / 异常 / 空 / 权限不足 四态
4. **回填闭环**：原型落地后，本期新增的区块 / 组件须按贡献流程**合并回全局** B 节对应页面的「当前能力」，并把差异表对应行的状态置为「已回填」。
5. 若 `reference/{tenant_short_id}/{kb_name}/` 缺失或无法访问，必须在全局基线对应章节顶部明确写「未获取线上参考」，并向用户确认数据源后再继续，**不得伪造源文件路径或行号**。

**模板**：见本文件末尾「参考基线 模板」（模板 A = 全局基线骨架；模板 B = 需求级基线骨架）。

---

### 2. 完善需求文档

**必须先完整阅读** `prd-template.md`（英文对照见 `prd-template.md`），再生成或更新 `prd/{需求标题}/需求文档.md`。若文件已存在，只补齐缺失章节，不删除用户已有有效信息。

要求：

1. **结构**：严格按 `prd-template.md` 中「文档结构」章节的 9 章主结构撰写（章节顺序：1 文档信息 / 2 待澄清问题 / 3 背景与目标 / 4 范围 / 5 用户旅程（5.1 用户与前置条件 / 5.2 主流程 / 5.3 异常流程 / **5.4 时序图（按需必填，否则写不适用）**）/ 6 功能需求 / 7 非功能需求 / 8 风险与缓解 / 9 验收标准 + 附录 A/B），不得省略 **第 2 章待澄清问题**、**第 6 章功能需求**、**第 9 章验收标准**。
2. **总纲与行文规范（五条，违反视为未完成）**：①删句测试——删掉后研发/测试行为不变的句子必须删，空章节按 `prd-template.md`「空章节的写法」收敛为一行，禁止「需新增埋点」「页面加载 ≤ Xs」式套话填表；②一处原则——同一信息只写一处，PRD 正文引用写成 `[§6.2.4](#prd-sec-6-2-4)` 跳转，禁止裸写「见 §6.2.4」；③并列规则分点写——「本期：」「规则：」「推送内容：」等引导语后 ≥2 条并列内容必须换行子弹逐条列出，禁止分号串成长句（仅同一动作的连带结果可同行）；④直接写目标行为——按 [否定句判定与改写](prd-template.md#否定句判定与改写) 删除无实现影响的排除式复述，废弃方案留修订记录，权限/状态/资金/数据等有效限制完整保留；⑤历史只进修订记录——正文/验收标准/批注不得出现「v0.x 拟新增/已撤销/已取消」等版本注记，口径变迁只写 §1.2，正文只留当前口径。
3. **§6 按页面分节（核心）**：第 6 章顶部固定 `### 6.0 REQ 反向索引`（三列：REQ 编号 / 需求点概述（取自需求背景，宁短勿长）/ 涉及小节（`[6.X](#prd-sec-6-X)` 锚链接），与各小节标题 `[REQ-…]` 标记双向一致；B 档分轮未产出页面仍建节并在标题后括注「待产出·第 X 轮」）；跨页面共用口径只写进 `### 6.1 共用规则`（按 REQ 分块，页面节以 `见 §6.1` 引用，禁止复制展开）；其后**每个原型页面一节** `### 6.{n} {端} · {页面名} [REQ-x, REQ-y]`——标题下先放一张该页 default 屏原型截图（存 `原型示例/assets/{页面名}-default.png`，用 `/prd/{shortId}/{需求文件夹}/原型示例/assets/...` 绝对路径引用，相对 `assets/` 会被预览台解析到别处），节内四个子节——**改动点**（只留 `现网：` / `本期：` 各一行，加跳转 `[§6.{n}.2](#prd-sec-6-{n}-2)` 等；点击结果、状态表现、可见内容不在改动点复述；装不进后三节的布局与控件规格才留在改动点小表）、**交互说明**（本页动作的唯一出处：元素×交互×结果×变更，同一元素多条结果各占一行）、**状态说明**（本页状态的唯一出处，对应原型屏 ID）、**数据展示**（本页可见内容与格式的唯一出处；同一对象多条条件各占一行并重复对象列）。跨节「见 §」一律写成锚链接，§6.2.4 → `[§6.2.4](#prd-sec-6-2-4)`。**规则分层写法**：§6.1 每一行只讲一件事，条件规则写 `当 {条件}：{结果}` 子层缩进，禁止用分号把多条规则串进一行。PRD 中不登记原型截图/蓝湖链接，布局以原型页面为准。
4. **附录（工作流必填）**：`## 附录` 下须包含 **附录 A. 页面清单**（固定 5 列：页面 / 文件 / 页面目标 / 关键交互 / 批注文件，与服务端自动刷新格式一致，**不要增列**）与 **附录 B. 原型与批注索引**。
5. **前后端边界**：PRD 只写**前台展示字段与功能**——禁止库表 DDL、字段类型、外键、ER 图、后端服务/接口契约；用户可见字段与展示格式写进该页「数据展示」，改动点只留差量和跳转。
6. **证据锚**：涉及现网菜单、流程、文案的「现网」描述，须在 §6「一句话改动」或规则条目中附知识库条目锚（代码:行号 / 文档:页码 / 设计稿:节点 / 截图:区域 等），并与参考基线 D 表对齐（参考基线模式），禁止只写"参考线上"。
7. **验收按 REQ 组织**：每条 REQ 至少一个 `AC-{n}（REQ-{id}）`，写端到端场景 + 状态覆盖（Given-When-Then 或 checkbox），不复述 §6 规则明细。
8. **禁止灰度**：本项目无灰度环境，发布即全量。PRD 任何位置（第 7 章非功能、第 8 章风险、附录、里程碑等）都不准出现「灰度发布 / 灰度策略 / 灰度名单 / X% 灰度 / 按用户灰度」等字样；需要分阶段验证就写「内部测试 → 正式发布」两态。
9. **禁止 ASCII 框图**：布局以原型 + §6.0 登记的截图/蓝湖为准；PRD 搜不到 `┌─┐│└─┘` 之类框线字符，也不用散文描述布局。
10. **§5.4 时序图按需必填**：满足"涉及 ≥ 2 端 / 含异步流程（结算/扣款/回调/重试）/ 主链路 REQ ≥ 3 / 有系统主动触发"任一条件时，§5.4 必须给出 Mermaid `sequenceDiagram`（参与者按真实端命名、关键规则用 `Note over` 括注 REQ、分支用 `alt/else`、重试用 `loop`）；不满足触发条件时写明"不适用：本需求仅涉及单端、无异步流程"，**禁止留空或省略小节**。时序图不得替代 §5.2 主流程——5.2 用户视角、5.4 系统视角，两者并存。

### 3. 拆分页面清单

根据需求文档拆出页面清单。每个页面要说明：

- 页面名称
- 页面目标
- 入口来源
- 主要操作
- 核心状态
- 异常状态
- 是否需要批注

页面命名优先 **按品牌 + 需求** 单文件承载完整用户链路；仅在弹窗/独立评审页等场景再拆第二文件。若一个需求下是多个彼此独立的后台能力（如日志、权限、策略、资源配置），必须按能力域拆成多个 HTML，禁止把所有能力硬塞进单页。示例：

```text
{品牌A}-{需求简称}.html         # 含购买、支付、结果、使用、升级弹窗 overlay
{品牌B}-{需求简称}.html         # 多品牌时每个品牌单独一份
{能力页}.html                   # 单页能力、无多步流程时仍可用单页命名
```

> {品牌A/B} 取自 0.4 建立的 `{brand_whitelist}`；单产品线 / 无参考基线模式下只有一个品牌时省略前缀也可。

### 4. 生成 HTML 原型（细则见 pm-html-prototype）

在 `prd/{需求标题}/原型示例/` 下生成 HTML。**本步细则已拆分到 `pm-html-prototype` skill**：完整规则（双模式、`data-change`/`data-req`/`data-anno` 锚点、多屏、风格 Token 对齐、default 屏截图命令）见 [../../pm-html-prototype/references/html-spec.md](../../pm-html-prototype/references/html-spec.md) 与 HTML 原型模板 / 导航规范同文件。

**前置硬约束（仅参考基线模式）**：进入本步前，`prd/{需求标题}/参考基线.md` 必须已存在且五节齐全，否则**立即停止**并先回「阶段 1.5」。无参考基线模式不适用此前置，直接基于需求背景 + 设计规范进入。

**模式参数**：参考基线模式 → 基于 B 节源页改造、CSS 逐条对齐 C 节 Token、状态按 E 节；无参考基线模式 → 基于需求背景 + 设计规范创建、`data-change` 全填 `new`。

### 5. 生成 YML 批注（细则见 pm-html-prototype）

每个 HTML 必须有同名 `.html.yml`。**本步细则已拆分到 `pm-html-prototype` skill**：批注范围（仅本期需求相关）、`rules` 强制结构（首行 `[REQ-x · new|modified]`、第二行 `现网：… → 本期：…`）、字段约束（与 `server.js` 的 `parseAnnotations` 一致）、产出后快速自检，见 [../../pm-html-prototype/references/yml-spec.md](../../pm-html-prototype/references/yml-spec.md) 与 YML 批注模板同文件。

**唯一批注源**：批注只写在 YML；HTML 不内置数字气泡 / 侧栏 / 开关，气泡由预览台注入。

### 6. 原型预览入口（公用预览台，勿生成本地 index）

**不要**在 `prd/{需求标题}/原型示例/` 下创建 `index.html`。预览台由服务端统一提供：

| 项 | 说明 |
|----|------|
| 入口 URL | `/prototype-preview.html?documentId=<文档ID>`（工作台保存文档后 `prototype_index_url` 已带此链接） |
| 侧车索引 | `原型示例/__prototype_pages.json`（保存文档 / 上传 HTML 时由 `refreshPrototypeIndexAndSidecar` 自动写入） |
| 页面清单 | PRD 附录 A / B 列出各 `{页面}.html` 与 `.yml`；附录 B 原型入口只写公用 URL |

若用户误打开旧链接 `/prd/{需求}/原型示例/index.html`，服务端会 **302 重定向** 到上述公用预览台（需 `npm start` 且文档在库中存在）。

Agent 产出自检：确认 `原型示例/` 目录内**不存在** `index.html`。

### 7. 回填需求文档

生成原型和批注后，回填 `需求文档.md`：

- 页面清单补充原型路径
- UI/交互说明关联对应页面
- 原型与批注索引列出 HTML 和 YML
- 验收标准与页面状态保持一致

**与工作台联动（自动）**：保存需求文档时，服务端会扫描 `原型示例/` 并自动刷新 PRD 中的 **附录 A. 页面清单**、**附录 B. 原型与批注索引**（亦兼容旧标题 `## 5. 页面清单`、`## 8/9. 原型与批注索引`）。已填写的「页面目标」「关键交互」会尽量保留；新增 HTML 对应行默认为「待补充」。其余章节不自动覆盖。

### 8. 自检

完成后按检查清单逐项确认。**模式标注**：带 `(仅参考基线模式)` 的条目在 §0.3.B 无参考基线模式下整组跳过；其余条目两种模式都必须通过。

**A. 参考基线（仅参考基线模式 · 硬约束，全部勾选才能进入下一组；无参考基线模式整组跳过）**

- [ ] (仅参考基线模式) `reference/{tenant_short_id}/{kb_name}/参考基线.md` 已存在，含本期涉及品牌的 C 节 + 本期涉及页面的 B 节（占位章节不算覆盖；要么补完整，要么明确标"未获取线上参考 + 用户确认依据"）
- [ ] (仅参考基线模式) `prd/{tenant_short_id}/{需求标题}/参考基线.md` 已存在，**0 引用清单 + 1 本期差异 + D + E 四节齐全**
- [ ] (仅参考基线模式) **不存在复制**：需求级 `参考基线.md` 没有把全局库的 A / B / C 内容粘贴一份；只使用引用锚
- [ ] (仅参考基线模式) **引用可解析**：需求级「0. 引用清单」列出的每个锚都能在全局基线中找到对应章节（grep `# A` / `### C-...` / `### B-...`）
- [ ] (仅参考基线模式) **来源完整**：全局基线被本期引用的 B / C 章节，每条均注明知识库条目锚（代码:行号 / 文档:页码 / 设计稿:节点 / 截图:区域 等），不得只写"参考线上"
- [ ] (仅参考基线模式) **Token 抽样核对**：原型 CSS 中颜色 / 字号 / 圆角 / 字体 / 间距 **抽样 ≥ 3 项** 与全局 C 节对应品牌章节逐条一致
- [ ] (仅参考基线模式) D 表每条 `REQ-x.y` 与 `需求背景.md` 的原子诉求 **一一对应**，无遗漏；D 表的「引用 B 锚」列指向全局基线
- [ ] (仅参考基线模式) E 节列出的每种状态在原型中都能切换演示
- [ ] (仅参考基线模式) **回填闭环已记录**：本期产生的全新区块在需求级「1. 本期差异」中标注「进行中 / 已回填」状态，避免落地后忘记合并回全局

**B. 需求覆盖（硬约束）**

- [ ] **档别合法**：`prd/{tenant_short_id}/{需求}/需求背景.md` 顶部声明的档别（A / B / C）与本需求实际结构匹配（A 档 ≤ 4 条；C 档存在父 epic.md）
- [ ] (仅参考基线模式) D 表中每条 `REQ-x.y` 在某个 HTML 中 **能搜到对应 `data-req`** 锚（覆盖率 100%）
- [ ] (仅参考基线模式) 每个改造/新增区块都有 `data-change="new|modified"` 锚，与 D 表标注一致；沿用现网的区块用 `data-change="kept"` 显式标注。**无参考基线模式**：每个区块都打 `data-change="new"`，不出现 `modified`/`kept`
- [ ] YML 批注中绑定 `data-change` / `data-req` 的条目都补齐了对应的 `change` / `req` 字段（写在 `rules` 首行）
- [ ] **批注仅需求相关**：YML 无 `[基线 · kept]` / `kept` 类条目；HTML 中 `data-anno` 仅出现在 `new|modified` 改造点；kept 区块无 `data-anno`
- [ ] **原型无评审说明文案**：HTML 中没有"仅 XX 可用 / 该按钮因 XX 不可用 / 此处展示 XX"等面向评审/开发的解释性文本；这类内容只在 `.html.yml` 的 `rules` 中出现
- [ ] **HTML 不内置批注渲染（防重影硬约束）**：原型 HTML 内 `grep` 不到 `anno-dot`、`anno-toggle`、`toggleAnno`、`anno-on`、`class="annotations"`、`annotation-card`；批注气泡/侧栏/开关一律由预览台从 `.html.yml` 注入。HTML 只保留 `data-anno` / `data-change` / `data-req` 锚点属性
- [ ] **REQ 编号一致性**：
  - **参考基线模式**：每条 `REQ-x.y` 在「需求背景列表 / 参考基线 D 表 / HTML data-req 锚 / 批注 rules 首行 + PRD 第 6 章小节标题」**4 处** 完全一致
  - **无参考基线模式**：每条 `REQ-x.y` 在「需求背景列表 / HTML data-req 锚 / 批注 rules 首行 + PRD 第 6 章小节标题」**3 处** 完全一致（D 表缺位）
  - A / B 档用 `REQ-{n}`、C 档用 `REQ-{epic-id}.{n}`
- [ ] **§6 按页面分节**：`原型示例/` 每个页面恰有一个 `### 6.{n} {端} · {页面名} [REQ-…]` 小节；每条 `REQ-x.y` 至少出现在一个页面节标题的 `[REQ-…]` 标记中；每个页面节标题下有 default 屏原型截图（`![...](/prd/.../原型示例/assets/{页面名}-default.png)`，文件真实存在）；四个子节（改动点 / 交互说明 / 状态说明 / 数据展示）齐全，交互表含「变更」列
- [ ] **§6.0 REQ 反向索引双向一致**：§6 顶部存在 `### 6.0 REQ 反向索引`，表格三列（REQ 编号 / 需求点概述 / 涉及小节）齐全；每条 REQ 都有非占位的短句概述（取自需求背景，不允许 PRD 式长形容句）；「涉及小节」列锚链接格式 `[6.X](#prd-sec-6-X)` 且对应小节存在；与各小节标题 `[REQ-…]` 标记**双向一致**——缺一处即违规
- [ ] **改动点只留差量 + 引用可跳转**：每个改动点块有「现网」「本期」两行（全新处「现网」写「无」，现网行带证据锚，本期只写一句结论）；改动点不复述同一页「交互说明 / 状态说明 / 数据展示」里已有的条件与结果；出现在 ≥ 2 个页面的口径只写在 §6.1。PRD 正文里的「见 §」都是 `[§6.2.4](#prd-sec-6-2-4)` 锚链接（数字间的 `.` 换成 `-`），禁止裸写「见 §6.2.4」
- [ ] **规则分层（一行一义）**：§6.1、各改动点「本期：」「规则：」及「推送内容：」类引导语后，不存在用分号串联 ≥2 条并列规则/字段的长行（同一动作的连带结果除外）；含条件的规则以 `当 {条件}：{结果}` 子层缩进表达（抽查 ≥ 3 组）
- [ ] **字段与流程完整性**：按模板逐页核对本期字段、按钮与弹窗，来源/默认/可编辑/必填/格式/校验/联动/空值/异常齐全，交互顺序清楚；待定参数集中列出，验收覆盖边界
- [ ] **目标行为与有效约束**：按 [否定句判定与改写](prd-template.md#否定句判定与改写) 检查 PRD 与 YML；废弃方案和无实现影响的排除式复述已清理，权限、状态、资金、隐私及数据一致性约束保持完整
- [ ] **无版本注记**：PRD 正文 / §9 验收标准 / YML 批注中 grep 不到「拟新增」「已撤销」「已取消」及「v0.x」类版本注记（§1.2 修订记录除外）；口径变迁只体现在修订记录，正文只留当前口径
- [ ] **废话抽查（删句测试）**：PRD 全文搜不到「需新增埋点」「本模块目标」；§3.3/§7/§8 若为表格则须是真实指标/真实特殊要求/真实风险，否则应已收敛为一行说明（见 prd-template「空章节的写法」）
- [ ] **PRD 全文搜不到"灰度"**：项目无灰度环境，发布即全量；任何位置出现「灰度发布 / 灰度策略 / X% 灰度 / 按用户灰度」等字样均视为违规
- [ ] **无 ASCII 框图**：PRD 搜不到 `┌─┐` `│ │` `└─┘` 之类的 ASCII 框线字符
- [ ] **批注增量抽查**：抽 ≥ 3 条 YML 批注——每条 `rules` 第二行有 `现网：… → 本期：…`；正文句子在 PRD §6 中搜不到相同整句（照搬即违规）；全局背景以 `完整背景见 PRD §6.{n}` 指针带过
- [ ] **§5.4 时序图按需补充**：若需求涉及 ≥ 2 端 / 异步流程 / 主链路 REQ ≥ 3 / 系统主动触发任一条件，§5.4 给出 Mermaid `sequenceDiagram`；不满足触发条件则明确写「不适用：本需求仅涉及单端、无异步流程」；不存在 §5.4 留空或被整节删除的情况
- [ ] **B 档分轮启动**：本轮范围已在提示词的「范围裁剪」中显式声明；不在本轮范围内的页面在 PRD 附录 A 标"待产出（第 X 轮）"
- [ ] **C 档 story**：本 story 的 PRD 路径已回填到父 `epic.md` 的子需求清单表（状态从「待产出」改为实际路径）

**C. 文档与工程一致性**

- [ ] `需求背景.md` 已读取并吸收关键信息，**顶部已声明所属产品线**（自由文本，对应阶段零 0.1）
- [ ] **阶段零 0.2 已完成知识库匹配**：log 中已记录命中分支——`mode=baseline kb_name=...` 或 `mode=no-baseline kb_match=0`
- [ ] **阶段零 0.4 品牌白名单已建立**：log 中记录 `[brand_whitelist] tenant={shortId} mode={...} → {…}`，后续产物以此为依据
- [ ] `需求文档.md` 已存在且符合 `prd-template.md` 结构（含附录 A/B；附录 A 为固定 5 列：页面 / 文件 / 页面目标 / 关键交互 / 批注文件，与服务端自动刷新格式一致；**无参考基线模式下** §1.2 修订记录含 `[no-baseline-mode]` 行）
- [ ] `原型示例/` 下**不存在** `index.html`（入口仅用 `/prototype-preview.html?documentId=...`）
- [ ] `原型示例/__prototype_pages.json` 存在或与目录内 HTML 一致（保存文档后由服务端刷新亦可）
- [ ] 每个页面 HTML 可直接打开
- [ ] 每个 HTML 都有同名 `.html.yml`
- [ ] 所有批注 selector 都能在 HTML 中找到对应 `id`
- [ ] 所有导航链接都指向实际存在的 HTML
- [ ] 所有页面的菜单或导航结构一致
- [ ] 当前页有明确选中态
- [ ] 需求文档已回填原型路径和批注路径
- [ ] 若改动了 `server/server.js` 的 `renderPrototypeIndex` 模板，已本地验证 `/prototype-preview.html?documentId=...` 列表/批注/气泡正常（可选：`node server/_regen_index.js` 仅刷新 `__prototype_pages.json`）
- [ ] **品牌白名单一致性**（最高优先级）：grep `prd/{tenant_short_id}/{需求标题}/` 下所有产物（`需求文档.md` / `参考基线.md` / `原型示例/*.html` / `原型示例/*.html.yml`），其中出现的所有品牌名 / 产品名 / 代码仓库名 / 业务后台名都在 0.4 建立的 `{brand_whitelist}` 内；任何超出的名词都视为污染
- [ ] **历史泄露名单 grep**（最高优先级，`shortId ≠ 1` 时强制；`shortId = 1` 时**仅当**对应词不在白名单内才报错）：执行
  ```bash
  grep -rE 'OkeyProxy|GloryCloud|IPIPGO|光络云|ipglobal-|overseas-glorycloud|goproxy-admin' prd/{tenant_short_id}/{需求标题}/
  ```
  非租户 1 时**必须 0 命中**（这些是 skill 文档「附录·租户 1 历史示例」的专有词，绝不属于其他租户白名单）；命中则**立即回退修复**并复跑自检，不准带病提交。

## 需求文档模板

**唯一标准**：`prd-template.md`（含文档结构骨架、撰写指引、附录 A/B 格式）。

- 生成 `prd/{需求标题}/需求文档.md` 时，**逐章复制并填充**该文件「文档结构」代码块中的 Markdown 骨架，不要自造简版章节。
- 成品示例：`prd/动态不限量优化/需求文档.md`（`prd-template` 完整结构）。
- Agent 执行本技能第 2 步时，须将 `prd-template.md` 作为 **Skill 必读** 打开阅读后再写 PRD。

## 原型预览台说明（实现位于 server，勿复制为本地 index.html）

公用预览台由 `GET /prototype-preview.html?documentId=...` 返回（`server/server.js` → `renderPrototypeIndex`）。结构约定：

- 左侧固定宽度导航区，顶部展示需求标题、所属业务、所属迭代、状态。
- 左侧包含三个 Tab：`列表`、`PRD`、`批注`。
- `列表` Tab：展示 `原型示例/` 下各页面 HTML（不含 `index.html`）；点击后右侧 `iframe` 展示该页，并注入批注数字气泡。
- `PRD` Tab：读取 `../需求文档.md`；右侧三种模式：**阅读**（只读预览，隐藏 `TRACEABILITY-METADATA`、渲染 Mermaid）、**编辑**（Vditor「即时渲染」IR，在排版预览态直接修改，保存仍写回 `.md`；编辑时剥离/保存时拼回追溯元数据块；`ResizeObserver` 动态拉高编辑区）、**Markdown**（全宽源码）。保存时调用 **`PUT /api/prd/requirement-doc`**（需 `documentId`）。
- `批注` Tab：读取当前选中页面的同名 `{页面名称}.html.yml`；左侧 **预览** 与 **修改** 均使用**卡片式 UI**（标题 + **入口** / **前置条件** / **规则** 三区，区内滚动避免溢出）；**修改** 为表单编辑，保存时序列化为 YAML 并调用 **`PUT /api/prd/prototype-annotation`**；可选展开 **YAML 源码** 整篇粘贴。右侧 iframe 展示 HTML，数字标记点击后弹出与侧栏风格一致的批注层。
- 右侧顶部保留当前视图标题和“新窗口打开”链接，便于评审时单独打开 HTML 或 PRD。

精简结构示例：

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{需求标题} - 原型预览台</title>
  <style>
    :root { --primary:#2563eb; --bg:#f8fafc; --border:#e2e8f0; --text:#0f172a; --muted:#64748b; --card:#fff; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Inter, "Microsoft YaHei", Arial, sans-serif; color: var(--text); background: var(--bg); }
    .review-shell { height: 100vh; display: grid; grid-template-columns: 300px minmax(0, 1fr); overflow: hidden; }
    .side { display: flex; flex-direction: column; border-right: 1px solid var(--border); background: var(--card); }
    .brand { padding: 18px; border-bottom: 1px solid var(--border); }
    .tabs { display: grid; grid-template-columns: repeat(3, 1fr); border-bottom: 1px solid var(--border); }
    .tab { height: 44px; border: 0; background: #fff; color: var(--muted); font-weight: 700; cursor: pointer; }
    .tab.is-active { color: var(--primary); box-shadow: inset 0 -3px 0 var(--primary); }
    .panel { display: none; overflow: auto; padding: 14px; }
    .panel.is-active { display: block; }
    .page-item { display: block; width: 100%; margin-bottom: 8px; padding: 11px 12px; border: 1px solid var(--border); border-radius: 10px; background: #fff; text-align: left; cursor: pointer; }
    .main { min-width: 0; display: flex; flex-direction: column; background: #eef2ff; }
    .toolbar { display: flex; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--border); background: rgba(255,255,255,.9); }
    .viewport { flex: 1; min-height: 0; padding: 14px; overflow: hidden; }
    iframe, .doc-view, .anno-view { width: 100%; height: 100%; border: 1px solid var(--border); border-radius: 14px; background: #fff; }
    .doc-view, .anno-view { overflow: auto; padding: 24px; }
  </style>
</head>
<body>
  <div class="review-shell">
    <aside class="side">
      <header class="brand">
        <h1>{需求标题} - 原型预览台</h1>
        <p>所属业务：{所属业务} · 所属迭代：{所属迭代} · 状态：{状态}</p>
      </header>
      <nav class="tabs">
        <button class="tab is-active" type="button" data-tab="list">列表</button>
        <button class="tab" type="button" data-tab="prd">PRD</button>
        <button class="tab" type="button" data-tab="anno">批注</button>
      </nav>
      <section class="panel is-active" data-panel="list">
        <p>选择原型页面 HTML，右侧展示该页面。</p>
        <div id="page-list"></div>
      </section>
      <section class="panel" data-panel="prd">
        <button class="page-item" type="button" id="open-prd">查看需求文档</button>
      </section>
      <section class="panel" data-panel="anno">
        <p>这里展示当前页面的批注列表，点击批注后右侧定位到对应 HTML 页面。</p>
        <div id="annotation-list"></div>
      </section>
    </aside>
    <main class="main">
      <div class="toolbar">
        <strong id="view-title">请选择原型页面</strong>
        <a id="open-new" href="#" target="_blank" rel="noopener">新窗口打开</a>
      </div>
      <div class="viewport" id="viewport"></div>
    </main>
  </div>
  <script>
    // 生成时注入：[{ title: "页面名称", file: "页面名称.html", annotation: "页面名称.html.yml" }]
    var prototypePages = [];
    // 实现要求：
    // 1. 列表：点击页面后 iframe.src = file。
    // 2. PRD：fetch("../需求文档.md")；右侧工具栏「预览 / 编辑 / 保存」；保存 PUT /api/prd/requirement-doc。
    // 3. 批注：fetch(currentPage.annotation) 后在左侧展示批注列表。
    // 4. 点击批注：右侧 iframe 展示 currentPage.file，并高亮 selector 对应元素。
  </script>
</body>
</html>
```

## HTML 原型模板

> 已迁移到 `pm-html-prototype` skill：见 [../../pm-html-prototype/references/html-spec.md](../../pm-html-prototype/references/html-spec.md)（含 `<!doctype html>` 骨架、`.prototype-shell` 布局、`data-anno` 锚点约定、唯一批注源说明）。

## YML 批注模板

> 已迁移到 `pm-html-prototype` skill：见 [../../pm-html-prototype/references/yml-spec.md](../../pm-html-prototype/references/yml-spec.md)（含 `page` / `annotations` 字段骨架与 type 说明）。

## 导航规范

> 已迁移到 `pm-html-prototype` skill：见 [../../pm-html-prototype/references/html-spec.md](../../pm-html-prototype/references/html-spec.md) 文末「导航规范」（导航跳转有效、菜单全局一致、高亮当前页、新增页面同步 PRD 附录 A/B）。

## 生成指令模板

当用户说“为这个需求生成原型”或类似表达时，按以下指令执行：

```text
请基于 prd/{需求标题}/需求背景.md，按照 workflow.md 的标准流程生成：

1. （必要时）补完 reference/{tenant_short_id}/{kb_name}/参考基线.md：本期涉及但全局库未覆盖的品牌 C 节、页面 B 节，先按贡献流程补全
2. prd/{需求标题}/参考基线.md（必产物；只放 0 引用清单 + 1 本期差异 + D + E，禁止复制全局库内容）
3. prd/{需求标题}/需求文档.md（结构遵循 prd-template.md：§6 按页面分节 + §6.0 REQ 反向索引 + §6.1 共用规则；附录 A 固定 5 列）
4. prd/{需求标题}/原型示例/{页面名称}.html（禁止生成 原型示例/index.html）
5. prd/{需求标题}/原型示例/{页面名称}.html.yml

要求：
- 先读取需求背景、`reference/{tenant_short_id}/{kb_name}/参考基线.md`、`prd-template.md`、UI 设计规范，必要时再读 `reference/{tenant_short_id}/{kb_name}/` 下对应仓库源文件。
- **先打通全局基线**：本期涉及的 C 节（按品牌）和 B 节（按页面）必须在全局库中已存在且填写完整；缺失时优先按贡献流程补全全局库，不要把数据写在需求级。
- **再写需求级参考基线**：0 引用清单（指向全局锚）、1 本期差异（仅写全局库尚未覆盖的部分，并标回填状态）、D 需求映射（每条 REQ-x.y 与全局 B 锚对齐）、E 状态全集。
- 按 prd-template 模板补齐需求文档：§6 按页面分节（6.0 REQ 反向索引；6.1 共用规则只写一次；改动点只留现网/本期差量并用 `[§6.2.4](#prd-sec-6-2-4)` 跳到交互/状态/数据展示，同一句细则只出现一次）；全文过删句测试（无套话章节、无跨节复制、无裸写「见 §」）。
- 批注 YML 只写元素级增量：rules 首行 `[REQ-x · new|modified]`、第二行 `现网：… → 本期：…`、正文仅本元素的枚举/默认值/校验/联动/异常文案，全局背景用 `完整背景见 PRD §6.{n}` 指针，禁止照搬 PRD 原句。
- 页面清单写入附录 A（固定 5 列，与服务端刷新格式一致）。
- HTML 原型基于全局 B 节源文件改造，使用中保真设计，必须可浏览器直接打开。
- 颜色 / 字号 / 圆角 / 字体 / 间距 严格按全局 C 节对应品牌章节，禁止与全局 C 节冲突。
- 每个关键元素必须有 id；改造区块标 data-change，需求覆盖区块标 data-req。
- 每个状态（默认 / 异常 / 空 / 权限不足）按 E 节呈现，可切换演示。
- 每个批注 selector 必须能匹配到 HTML 元素；批注里 change / req 字段与 HTML 锚点一致。
- 生成后回填需求文档中的页面清单、原型路径和批注路径。
- 原型落地后，把本期新增的区块按贡献流程合并回全局 B 节对应页面的「当前能力」并更新「被引用历史」。
- 完成后按第 8 节自检清单 A/B/C 三组逐项校验，再更新 log.md。
```

## 参考基线 模板

参考基线分两层：**模板 A** 是跨需求共享的全局库（`reference/{tenant_short_id}/{kb_name}/参考基线.md`，全项目只一份）；**模板 B** 是每个需求的差异级（`prd/{需求标题}/参考基线.md`）。新需求只需要按模板 B 创建/更新；全局库只在缺页面 / 缺 Token 时按贡献流程增量补全。

### 模板 A：全局参考基线（reference/{tenant_short_id}/{kb_name}/参考基线.md）

> 文件已存在时只增量维护，**不要重写整份**；只在新页面 / 新 Token 时按贡献流程追加章节。

```markdown
# 参考基线 - 全局公共库

> 跨需求复用的"现网快照 + 风格 Token"沉淀；与本租户 `reference/{tenant_short_id}/{kb_name}/` 下源码/资料目录同级维护。
> 新增需求时优先引用本库；命中不到时先按文末「贡献流程」补回库，再被需求引用。
> 禁止把本库内容复制到各需求级 参考基线.md。

## A. 影响端 × 品牌 × 参考仓库映射
| 影响端 | 品牌 | 参考仓库（`reference/{tenant_short_id}/{kb_name}/` 下） | 主要路由 / 入口 | 备注 |
| {端A} | {品牌A} | {repo-A} | ... | ... |
| {端A} | {品牌B} | {repo-B} | ... | ... |
| {端B} | {品牌A} | {admin-repo-A} | ... | ... |
| ...（行数 / 品牌数由本租户实际情况决定；端、品牌、仓库目录名都从 0.4 扫描得到，**禁止照搬历史示例**）

## C. 风格 Token 库（按品牌分章节）
### C-{品牌A}
| Token | 现网值 | 来源（知识库条目锚） |
| 主品牌色 | {hex} | reference/{shortId}/{kb_name}/{repo}/common.scss:行号 |
| 主品牌色 | {hex} | reference/{shortId}/{kb_name}/{品牌A}-brand.pdf#p.X |
| 主品牌色 | {hex} | reference/{shortId}/{kb_name}/figma-{品牌A}-tokens.png#color-primary |
| ...各 Token 一行，「来源」必填知识库条目锚（代码:行号 / 文档:页码 / 设计稿:节点）... |

### C-{品牌B}
### C-{端}-{品牌A}    # 例如「管理后台-{品牌A}」
### C-{端}-{品牌B}
> 占位章节按本租户品牌保留；首个引用该品牌的需求按贡献流程补全。**章节命名格式见 0.5 附录·租户 1 历史示例**。

## B. 现网/参考页面快照库（按页面 ID 收录）
### B-{端或品牌}-{页面名}
- 锚: `B-{端或品牌}-{页面名}`
- 来源类型: 代码 / 设计稿 / PDF文档 / 截图 / 会议纪要 / 竞品 之一或多种
- 来源条目: 代码源文件:行号 或 文档:页码/章节 或 Figma 节点 URL 或 截图:区域
- 当前业务能力 / 已知限制（**禁止 ASCII 框图，与 PRD 同口径**）
- 被引用历史: [需求标题](../{需求标题}/参考基线.md) - REQ-x.y

### ... 后续按需追加，命名规则不可变

## 贡献流程（新页面 / 新 Token 进库）
1. 在 `reference/{tenant_short_id}/{kb_name}/` 下定位相应知识库条目（代码 / PDF / Figma / 截图 / 纪要 任一形态）
2. 按 ID 规则 B-{端或品牌}-{页面名} 或 C-{品牌} 新增章节
3. 「来源」列必填知识库条目锚（代码:行号 / 文档:页码 / 设计稿:节点 / 截图:区域 等）；缺失时 AskUserQuestion 确认，禁止臆造
4. 在新增 B 节的「被引用历史」追加 [需求标题](../{需求标题}/参考基线.md) - REQ-x.y
5. 回到需求级 参考基线.md 的「0. 引用清单」同步登记
6. 若仅是"小幅扩展"已有快照，差异写在需求级「1. 本期差异」；同一扩展被第二个需求复用时再回填全局
```

### 模板 B：需求级参考基线（prd/{需求标题}/参考基线.md）

> 每个需求**完整复制**以下骨架并逐节填充。**禁止**把全局库的 A / B / C 内容粘贴到本文件，只允许引用锚。

```markdown
# 参考基线 - {需求标题}

> 本文件只放需求专属内容（D 需求映射 + E 状态全集 + 本期差异）；通用部分见 [../../../reference/{tenant_short_id}/{kb_name}/参考基线.md](../../../reference/{tenant_short_id}/{kb_name}/参考基线.md)。
> 禁止把全局库内容复制到本文件；只允许"引用 + 本期差异"。

## 0. 引用清单（必填）

- A 节：`参考基线.md#A`（本期涉及：...列出端/品牌...，按 0.4 白名单填）
- C 节 风格 Token：
  - `参考基线.md#C-{品牌A}`
  - `参考基线.md#C-{端}-{品牌B}`
  - ...（按需添加；占位章节也要列出并在「本期差异」标注是否触发补全）
- B 节 页面快照：
  - `参考基线.md#B-{品牌或端}-{页面1}`
  - `参考基线.md#B-{品牌或端}-{页面2}`
  - `参考基线.md#B-{端}-{页面3}`

## 1. 本期差异

> 全局库已经覆盖的内容**不要复述**；本节只列「全局库尚未覆盖、本期临时新增」的差异点，并按贡献流程同步回填全局。

| # | 差异点 | 处置 | 状态 |
|---|--------|------|------|
| 1 | {一句话描述：本期新增/扩展的区块或页面} | 落地后合并入 `#B-{端或品牌}-{页面}`「当前能力」 | 进行中 |
| 2 | {某品牌 C 节仍为占位} | 首个该品牌主导需求按贡献流程补齐 | 待补 |

> 状态字段：`待补` / `进行中` / `已回填`。

## D. 需求 ↔ 现网映射

| 需求编号 | 原文（节选） | 现网现状（引用全局 B 锚） | 改造类型 | 落地页面 + 区块 |
|----------|---------------|-----------------------------|----------|-----------------|
| REQ-1 | {原文} | `#B-{端或品牌}-{页面1}` 当前能力描述 | 新增/修改/沿用 | {页面} + 「{区块名}」 |
| REQ-2 | {原文} | `#B-{端或品牌}-{页面2}` 当前能力描述 | 新增/修改/沿用 | {页面} + 「{区块名}」 |

> 编号 `REQ-x.y` 必须与原型 `data-req` / 批注 `req` 字段保持一致；每条 REQ 至少落到一个区块。
> 行数由本期 REQ 数决定，按需扩展。

## E. 状态全集

| 页面 | 默认态 | 异常态 | 空态 | 权限不足态 |
|------|--------|--------|------|------------|
| {品牌或端}-{页面1} | {默认态描述} | {异常态描述} | {空态描述} | {权限不足态描述} |
| {品牌或端}-{页面2} | ... | ... | ... | ... |

> 状态列没有适用项时写「—」；不允许整行删除。
> 页面命名取自 0.4 白名单内的品牌/端 + 本需求实际页面。
```

---

## 参考

- 用户故事模板：本技能附带的 [用户故事模板.md](用户故事模板.md)
- Design Tokens：`01-设计规范和组件库/组件库设计规范.md`
- 全局参考基线：`reference/{tenant_short_id}/{kb_name}/参考基线.md`
- 需求级参考基线范本：`prd/动态不限量优化/参考基线.md`
