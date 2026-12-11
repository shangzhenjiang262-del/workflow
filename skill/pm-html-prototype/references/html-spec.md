# HTML 原型细则

> 本文件是 `pm-html-prototype` skill 的 HTML 生成正文（原属 `pm-prototype-workflow` workflow.md 第 4 步 + HTML 原型模板 + 导航规范，已整段迁移至此）。入口：[../SKILL.md](../SKILL.md)。配套批注细则见 [yml-spec.md](yml-spec.md)。
>
> **模式参数**：参考基线模式 / 无参考基线模式的判定见 SKILL.md「精简阶段零」；本文各处「（仅参考基线模式）」标注沿用原义。

### 4. 生成 HTML 原型

在 `prd/{需求标题}/原型示例/` 下生成 HTML。

**前置硬约束**（仅参考基线模式）：进入本步骤前，`prd/{需求标题}/参考基线.md` 必须已存在且五节齐全，否则**立即停止**并先回到「阶段 1.5」。**无参考基线模式下**本前置约束不适用——直接基于需求背景 + 设计规范进入本步。

要求：

- 使用纯 HTML、CSS、少量原生 JS，可直接浏览器预览。
- 页面为中保真原型，不是线框图。
- **基于现网原页面或现有资料改造，不准凭空新建**（仅参考基线模式）：每个 HTML 必须以基线 B 节中对应**知识库条目**（代码源文件 / 设计稿 / 已有文档）描述的页面结构为骨架，命名、栏目顺序、关键区块向来源靠拢；改造点以 diff 形态叠加，禁止把已有信息删光后另起炉灶。若来源是设计稿/截图/文档而非代码，须在批注或 PRD 附录 A 中标明来源类型。**无参考基线模式下**改为基于需求背景 + 设计规范（`01-设计规范和组件库/`）创建，所有区块默认 `data-change="new"`。
- **风格强一致**：原型 CSS 中出现的颜色 / 字号 / 圆角 / 字体 / 间距：**参考基线模式**逐条与基线 C 节一致；**无参考基线模式**逐条与「设计规范 + 上文 Token 兜底表」一致；两种模式都禁止使用与上述来源冲突的兜底色（如 `#2563eb`）。
- **改造区块锚点**：每个区块必须打 `data-change="new|modified|kept"`，便于评审一眼识别"哪部分是新增、哪部分是改造、哪部分沿用现网"。无参考基线模式下全部填 `new`。
- **需求追溯锚点**：每个改造或新增区块必须打 `data-req="REQ-x.y"`，编号与需求背景/D 表一致；**参考基线模式**额外要求"D 表中每条 `REQ-x.y` 都至少在某个 HTML 中能搜到"（覆盖率 100%）。
- **状态全集分屏**：参考基线模式呈现基线 E 节列出的状态；无参考基线模式按需求背景中列出的状态。两种模式都用 `section.proto-screen` 多屏 + 底部流程条切换；不允许只画一个默认态就结束。
- 表单、按钮、表格、列表、弹窗必须使用真实示例数据。
- 关键交互元素必须有唯一 `id`，供 YML 批注 selector 引用。
- **仅本期改造点打 `data-anno`**：与 D 表 REQ 对应的 `data-change="new|modified"` 区块才加 `data-anno`；现网沿用（`kept`）区块只保留布局与 `data-change="kept"`（可选），**禁止** `data-anno`。
- **禁止把「给评审看的说明文案」当成 UI 渲染进原型**：原型里出现的文字必须是产品真实要交付给终端用户的文案（按钮名、字段名、状态标签、空态提示、错误提示等）。一切"为什么这个按钮灰了""这套餐只能自动续费、不能手动续费""仅流量套餐可用"之类**面向评审的解释 / 兜底说明 / 设计意图备注**，一律写进同名 `.html.yml` 的 `rules` 字段；预览台会按这些 YML 据 `data-anno` 锚点注入数字气泡，**不准**作为可见 `<span>` / 灰色辅助文本塞到按钮旁、卡片角落或表格列里。判断口径：这段文字如果在真实产品里也会展示给客户看，就留在 HTML；只是为了让评审/开发理解逻辑，就放批注。
- **批注只有一份，且只在 YML**：原型 HTML 不内置任何批注渲染——不写数字气泡（`.anno-dot` `<span>`）、不放批注侧栏（`.annotations` / `批注` 标题列）、不加批注开关按钮（`anno-toggle` / `toggleAnno()` / `body.anno-on`）。批注的可视化（数字气泡 + 弹层 + 侧栏卡片）一律由预览台从同名 `.html.yml` 注入。HTML 里同一改造点既不要自带气泡又让 YML 再来一份，否则预览台会叠成重影。
- 不引入复杂构建工具，不依赖项目编译。
- **每页截 default 屏 PNG**：原型生成后用无头浏览器截取 default 屏存入 `原型示例/assets/{页面名}-default.png`，供 PRD 各页面节标题下引用。命令模板（**一页一条、用绝对路径、不要用 cd/for 包裹**——项目 `.claude/settings.json` 已放行该命令前缀，包裹后命不中白名单仍会要求审批）：
  ```bash
  google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars --window-size=1600,1000 --screenshot="{仓库绝对路径}/prd/{shortId}/{需求文件夹}/原型示例/assets/{页面名}-default.png" "file://{仓库绝对路径}/prd/{shortId}/{需求文件夹}/原型示例/{页面名}.html"
  ```
- **多品牌 / 多端**：若 0.4 的 `{brand_whitelist}` 中产品线/品牌 ≥ 2，须按阶段零 0.5 分别对照 `reference/{tenant_short_id}/{kb_name}/` 中对应仓库（或无参考基线模式下的需求背景描述）；**每个品牌一个 HTML 文件**（命名 `{品牌}-{需求简称}.html`），内含购买→支付→结果→使用等 **多屏**（`section.proto-screen` + 底部流程条），弹窗类用 overlay 而非单独 HTML。
- **单文件多屏约定**：底部固定流程切换条；屏间跳转用 `protoGo(screenId)`；`sessionStorage` 传递购买地区等；合并后对应 **一个** `.html.yml` 汇总全部 `data-anno` 批注。


## HTML 原型模板

创建 `prd/{需求标题}/原型示例/{页面名称}.html` 时使用：

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{页面标题}</title>
  <style>
    :root {
      --primary: #2563eb;
      --accent: #10b981;
      --warning: #f59e0b;
      --danger: #ef4444;
      --bg: #f8fafc;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --surface: #ffffff;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      font-family: Inter, "Microsoft YaHei", Arial, sans-serif;
      color: var(--text);
      background: var(--bg);
    }
    .prototype-shell {
      min-height: 100vh;
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr);
    }
    .side {
      background: var(--surface);
      border-right: 1px solid var(--border);
      padding: 24px;
    }
    .main {
      padding: 32px;
    }
    .nav-link {
      display: block;
      padding: 10px 12px;
      border-radius: 8px;
      color: var(--muted);
      text-decoration: none;
      margin-bottom: 8px;
    }
    .nav-link.is-active {
      color: var(--primary);
      background: #eff6ff;
      font-weight: 700;
    }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 16px 40px rgba(15, 23, 42, 0.08);
    }
    /* data-anno 仅作锚点：批注数字气泡由预览台从同名 .html.yml 注入，
       原型自身不渲染气泡 / 数字点 / 批注侧栏，避免与预览台重复。 */
    [data-anno] {
      position: relative;
    }
  </style>
</head>
<body>
  <div class="prototype-shell">
    <aside class="side">
      <h2>{需求标题}</h2>
      <a class="nav-link" href="/prototype-preview.html?documentId=<文档ID>">原型预览台</a>
      <a class="nav-link is-active" href="{页面名称}.html">{页面名称}</a>
    </aside>

    <main class="main">
      <section class="panel">
        <p>所属业务：{所属业务}</p>
        <h1>{页面标题}</h1>
        <p>{页面说明}</p>

        <!-- data-anno 只是锚点：批注内容写在同名 .html.yml，预览台据此注入数字气泡。
             原型本身不写 <span class="anno-dot"> 数字点，也不放批注侧栏。 -->
        <button id="{关键元素id}" data-anno="ANNO-001" data-change="new" data-req="REQ-1">
          {按钮或操作文案}
        </button>
      </section>
    </main>
  </div>
</body>
</html>
```

> **唯一批注源**：原型 HTML 不内置批注（无数字气泡 `.anno-dot`、无批注侧栏 `.annotations`、无 `批注` 开关 `toggleAnno()` / `body.anno-on`）。批注全部写进同名 `.html.yml`，由预览台 `/prototype-preview.html?documentId=...` 自动注入到 iframe（`server.js` 的 `injectAnnoMarkersIntoFrame` 按 `selector` / `[data-anno=...]` 定位）。HTML 里只保留 `data-anno` / `data-change` / `data-req` 三个锚点属性。若原型自带一套气泡 + YML 又一套，预览台会叠加成重影。


## 导航规范

原型页面中涉及主要菜单和导航时，必须遵循以下规则：

1. 导航跳转必须有效：所有菜单项和导航链接的 `href` 必须指向实际存在的原型 HTML 文件。
2. 菜单结构全局一致：同一需求目录下所有原型页面共享同一套菜单。
3. 高亮当前页：当前页面对应菜单项必须有 `is-active` 或同等选中样式。
4. 新增页面时，同步更新 PRD 附录 A/B；保存文档后由服务端刷新 `__prototype_pages.json`（勿创建 `原型示例/index.html`）。

