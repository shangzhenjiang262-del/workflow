# YML 批注细则

> 本文件是 `pm-html-prototype` skill 的 YML 批注正文（原属 `pm-prototype-workflow` workflow.md 第 5 步 + YML 批注模板，已整段迁移至此）。入口：[../SKILL.md](../SKILL.md)。配套 HTML 细则见 [html-spec.md](html-spec.md)。
>
> 批注是唯一批注源，HTML 不内置渲染；字段须与 `server.js` 的 `parseAnnotations` 一致，否则预览台解析为空。

### 5. 生成 YML 批注

每个 HTML 必须有同名 `.html.yml`：

```text
会员列表.html
会员列表.html.yml
```

**批注范围：仅本期需求相关（硬约束）**

批注用于说明「本期要改什么」，不是复述现网长什么样。以下原则同时约束 HTML 的 `data-anno` 与 YML 的 `annotations` 列表：

| 要做 | 不要做 |
|------|--------|
| 一条批注 ↔ D 表一条 `REQ-x.y` ↔ HTML 一处 `data-change="new\|modified"` 改造点 | 客户头部、Tab、筛选、分页、顶栏导航等 **kept** 沿用区块 |
| `rules` 首行写 `[REQ-x · new\|modified]`，与 HTML `data-req` / `data-change` 一致 | `[基线 · kept]`、`[REQ-x · kept]` 等「沿用现网说明型」批注 |
| 同一 REQ 的多个状态/边界可拆多条（如空态、无候选、提交成功） | 变更记录弹窗**外壳**、现网空态「暂无数据」等无 REQ 差异的 UI |
| YML 条数 ≈ 本期涉及 REQ 的改造点数（通常远少于页面 DOM 数） | 为「帮助评审理解页面」给每个区块都写批注 |
| 视觉走 CSS + 全局 C 节对照 | **「视觉 Token 对齐」**、`selector: body` 全页角标、`[REQ-x · kept]` 说明型条目 |

**可批注的内容类型**（须落在上述改造点上）：关键按钮逻辑、权限判断、本期新增/改造的弹窗与反馈、表单校验、空态/异常态、边界条件。

**现网基线怎么表达**：写在 `参考基线.md` 的 B 节与 HTML 的 `data-change="kept"` 即可，**不进入 YML**。

**YML 结构（预览台气泡硬约束）**：

每条批注**必须以 `- id:` 开头**，并包含以下字段（与 `server.js` 的 `parseAnnotations` 一致，否则预览台解析为空、iframe 内不会出现数字气泡）：

| 字段 | 必填 | 说明 |
|------|------|------|
| `id` | 是 | 与 HTML `data-anno` 值一致（如 `buy.sl-block`），或 `#元素id` 去掉 `#` |
| `selector` | 是 | CSS 选择器，须能 `querySelector` 命中（推荐 `[data-anno="xxx"]` 或 `#id`） |
| `label` | 是 | 批注标题（侧栏卡片标题 + 气泡弹层标题） |
| `type` | 是 | `logic` / `note` / `edge_case` |
| `entry` | 是 | 入口路径（无则写「无」或页面路径） |
| `precondition` | 是 | 前置条件（无则写「无」） |
| `rules` | 是 | 业务规则正文（可多行 `|` 块） |

**禁止**仅写 `title` + `content` 的简版字段（旧稿格式，预览台无法解析）。

**rules 正文强制结构（元素级增量，禁止照搬 PRD）**：

批注的价值是**站在这个元素前的评审/研发还缺什么信息**；整条需求的口径已经在 PRD §6，照搬过来就是零增量。每条批注的 `rules` 按以下结构写：

```yaml
rules: |
  [REQ-x · new|modified]
  现网：{该元素现网行为/形态，一句} → 本期：{目标态，一句}    # new 时写「现网：无」
  - {仅本元素的精确增量：取值枚举 / 默认值 / 校验规则 / 联动关系 / 异常文案，逐条}
  - 完整背景见 PRD §6.{n}
```

- 首行 `[REQ-x · new|modified]`：`req` / `change` 不单独作 YAML 顶层字段（解析器不读取），须写在首行，与 HTML 的 `data-req` / `data-change` 一致。
- 第二行**强制一行 delta**：`现网：… → 本期：…`，让评审在气泡里直接看到这处改了什么。
- 其后只写**本元素本身**的精确规则；该元素没有超出 PRD 改动清单行的信息时，宁可只留 delta 行 + 指针，也不要把 PRD 段落搬过来凑字数。
- 全局背景、跨页面口径、业务动机一律 `完整背景见 PRD §6.{n}` 指针带过。
- **禁止出现与 PRD §6 相同的整句**——任何一句能在 PRD 里逐字（或近乎逐字）搜到，就是照搬，自检判违规。
- **批注正文同样遵循 PRD 行文规范**：≥2 条并列增量分行列出（禁分号长句）；只写正向口径（禁冗余否定）；禁止「v0.x 拟新增/已撤销」等版本注记——口径变迁写 PRD §1.2 修订记录，批注只留当前口径。

**字段强约束（与 HTML 锚点呼应）**：

- **每条批注必须可追溯**：`rules` 首行格式 `[REQ-x · new|modified]`（或 C 档 `REQ-{epic}.{n}`），编号与基线 D 表（参考基线模式）/需求背景一致；**禁止** `kept`、禁止无 REQ 的说明型条目。
- 绑定到 `data-change` 的批注，`rules` 首行中的 `new|modified` 须与 HTML 一致。
- **禁止**为 `data-change="kept"` 的元素写 YML 或打 `data-anno`；现网说明见参考基线 B 节，不占用批注 Tab。

**产出后快速自检**：

1. `grep data-anno`：每个 `data-anno` 旁应有 `data-change="new|modified"` 与 `data-req`
2. `annotations` 条数与 D 表本期 REQ 改造点数量同量级，而非整页区块数
3. 全文搜索 YML：**不得出现** `基线`、`kept`、「沿用现网」类批注标题
4. 每条 `rules` 第二行有 `现网：… → 本期：…`；抽 ≥ 3 条批注，其正文句子在 PRD §6 中**搜不到相同整句**


## YML 批注模板

创建 `prd/{需求标题}/原型示例/{页面名称}.html.yml` 时使用：

```yaml
page:
  file: {页面名称}.html
  title: {页面标题}
  description: {页面功能描述}

annotations:
  - id: ANNO-001
    selector: "#{关键元素id}"
    label: {批注标题}
    type: logic
    entry: |
      {入口路径，如：OPS > 模块 > 页面}
    precondition: |
      {前置条件；无则写「无」}
    rules: |
      {业务规则与交互说明，可分条列举}
```

批注 type 说明：

| type | 用途 |
|------|------|
| `logic` | 业务逻辑说明，例如按钮点击后的处理流程、弹窗内容、接口联动 |
| `note` | 补充说明，例如数据刷新频率、统计口径、默认值 |
| `edge_case` | 边界或异常情况，例如空状态、权限不足、特殊样式、接口失败 |

