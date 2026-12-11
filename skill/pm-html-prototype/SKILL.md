---
name: pm-html-prototype
description: Generates and modifies a single/multi-screen HTML prototype plus its paired same-name .html.yml annotation file inside prd/{tenant_short_id}/{需求标题}/原型示例/. Use when the user wants to 改原型 / 新画一页原型 / 补批注 / 改批注 / 加多屏, or mentions data-anno、data-change、data-req、html.yml、原型多屏、原型批注气泡. This is the HTML+YML generation layer split out of pm-prototype-workflow; the full 需求背景→基线→PRD→回填→自检 flow still lives in pm-prototype-workflow.
---

# 产品经理 HTML 原型 + YML 批注生成

在 `prd/{tenant_short_id}/{需求标题}/原型示例/` 下生成或修改**成对**的中保真原型：`{页面}.html` + 同名 `{页面}.html.yml`。预览走公用预览台 `/prototype-preview.html?documentId=...`；**禁止** `原型示例/index.html`。

**与 pm-prototype-workflow 的分工**：全流程（需求背景 → 参考基线 → PRD → 原型 → 回填 → §8 自检）仍归 `pm-prototype-workflow`；本 skill 只负责其中第 4/5 步——HTML 原型与 YML 批注的生成与增量修改。被主流程调用时上下文已备，直接执行细则；独立调用时先跑下面「精简阶段零」。

## 精简阶段零（仅独立调用时执行）

被 `pm-prototype-workflow` 主流程调用时，租户 / 模式 / 品牌白名单已在上游阶段零备好，**跳过本节**。用户直接说「改这个原型 / 新画一页」时，按序补齐：

1. **租户**：从目标路径 `prd/{shortId}/{需求标题}/...` 解析 `tenant_short_id`；解析不出就**问用户**，禁止猜测或默认 `1`。仅读写本租户 `prd/{shortId}/` 与命中的 `reference/{shortId}/{kb_name}/`。
2. **模式判定**：
   - 需求目录已有 `参考基线.md` → **参考基线模式**（HTML 基于 B 节源页改造，CSS 逐条对齐 C 节 Token，状态按 E 节）。
   - 无 `参考基线.md` 且 `需求文档.md` §1.2 修订记录含 `[no-baseline-mode]` 行 → **无参考基线模式**（基于需求背景 + 设计规范创建，`data-change` 全填 `new`）。
   - 两者皆无 → **回 `pm-prototype-workflow` 补跑阶段零 0.2~0.3** 定模式，本 skill 不自行臆断。
3. **品牌白名单**：优先复用 `log.md` 中已记录的 `[brand_whitelist] tenant={shortId} ...` 行；没有才补跑 0.4——`ls reference/{shortId}/{kb_name}/` 扫子目录建白名单（命中 0 时降级为「仅产品线名」）。产物中任何品牌 / 产品 / 仓库 / 后台名必须在白名单内。
4. **改已有原型**：直接读现有 `{页面}.html` / `{页面}.html.yml` 与 PRD §6 对应页面节作为基线，只做增量改造，不重跑生成前序步骤。

## Instructions

执行任何产出前，**必须阅读**本 skill 的两份 references（勿跳过）：

| 顺序 | 文件 | 内容 |
|------|------|------|
| 1 | [references/html-spec.md](references/html-spec.md) | HTML 原型细则（双模式、data-change/data-req/data-anno 锚点、多屏、截图命令）+ HTML 原型模板 + 导航规范 |
| 2 | [references/yml-spec.md](references/yml-spec.md) | YML 批注细则（元素级增量、rules 强制结构、字段约束、产出后快速自检）+ YML 批注模板 |

产出后，若属于主流程的一环，回到 `pm-prototype-workflow` 走 §7 回填 PRD 与 §8 自检；独立调用时至少跑 yml-spec.md 末尾「产出后快速自检」4 条。

## 硬约束（违反视为未完成）

| 主题 | 规则 |
|------|------|
| 提问即停手 | 本回合一旦抛出待确认问题，**禁止**再写任何产物；停下等用户答复，下一回合再动手。仅当用户明确「你看着办 / 默认就行」时越过 |
| 品牌白名单 | 产物中所有品牌 / 产品 / 仓库 / 后台名必须在精简阶段零 3 建立的白名单内；跨租户品牌名（如租户 1 的 OkeyProxy / GloryCloud，非本租户时）一律视为污染 |
| HTML 文案 | 原型里的文字只能是终端用户真实可见的产品文案；给评审的解释 / 设计意图 / 兜底说明一律走 YML 批注 |
| 批注唯一源 | HTML **不内置**批注渲染——不写 `anno-dot` 数字点 / `annotations` 侧栏 / `anno-toggle` 开关；批注气泡由预览台从 `.html.yml` 注入，HTML 只留 `data-anno`/`data-change`/`data-req` 锚点（自带一套 + YML 一套会重影） |
| YML 增量 | 只写元素级增量——rules 首行 `[REQ-x · new\|modified]`、第二行 `现网：… → 本期：…`，正文仅本元素的枚举/默认值/校验/联动/异常文案，全局背景用 `完整背景见 PRD §6.{n}` 指针；**禁止照搬 PRD 原句**；禁止 kept/基线说明型批注 |
| REQ 一致 | 每条 `REQ-x.y` 在「需求背景 / (参考基线模式)D 表 / HTML data-req / 批注 rules 首行 + PRD §6 标题」多处一致 |
| 预览 | 仅公用预览台 URL + `__prototype_pages.json`；**禁止** `原型示例/index.html` |

## 生成指令模板

用户说「改这个原型 / 新画一页 / 补批注」时：

```text
请基于 prd/{shortId}/{需求标题}/ 现有产物，按 pm-html-prototype 的 references/html-spec.md + yml-spec.md：
（独立调用先跑精简阶段零 1~4）→ 生成/修改 {页面}.html（data-change/data-req/data-anno 锚点，多屏，E 态齐全）
→ 生成/修改同名 {页面}.html.yml（元素级增量，rules 首行 REQ 行 + 第二行「现网 → 本期」）
→ 每页截 default 屏 PNG → 跑 yml-spec.md 末尾快速自检
禁止 原型示例/index.html；禁止白名单外的品牌/仓库名
```
