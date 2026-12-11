"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");

const serverPath = path.resolve(__dirname, "../server.js");
const server = {
  require: createRequire(serverPath), __dirname: path.dirname(serverPath),
  process, console, Buffer, URL, URLSearchParams, setTimeout, clearTimeout,
  setInterval: () => ({ unref() {} }), clearInterval,
};
vm.createContext(server);
vm.runInContext(fs.readFileSync(serverPath, "utf8").split("(async function main() {")[0], server);
const html = server.renderPrototypeIndex({ id: "reader-test" }, {}, {}, __dirname);
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(code => code.includes("function markdownToHtml("));
const client = { prdAssetsUrlBase: "/prd/test/assets/" };
vm.createContext(client);
for (const name of ["esc", "stripTraceabilityMetadataForPreview", "resolvePrdAssetSrc", "inlineMdText", "buildNestedUl", "markdownToHtml", "prdRegexEscape", "applyPrdImageWidth"]) {
  const start = script.indexOf("    function " + name + "(");
  assert.notEqual(start, -1, name);
  const end = script.indexOf("\n    function ", start + 1);
  vm.runInContext(script.slice(start, end === -1 ? undefined : end), client);
}

test("reading renders star and plus bullets as lists, including nested mixed markers", () => {
  assert.equal(client.markdownToHtml("* 套餐名称\n  + 套餐描述\n    - 描述详情\n* 购买按钮"),
    "<ul><li>套餐名称<ul><li>套餐描述<ul><li>描述详情</li></ul></li></ul></li><li>购买按钮</li></ul>");
});

test("existing dash lists and literal asterisks keep their meaning", () => {
  assert.equal(client.markdownToHtml("- **套餐名称**\n- 套餐描述\n\n价格 * 数量\n*不是列表"),
    "<ul><li><strong>套餐名称</strong></li><li>套餐描述</li></ul><p>价格 * 数量</p><p>*不是列表</p>");
  assert.equal(client.markdownToHtml("```text\n* 保留代码内的星号\n```"),
    '<pre class="prd-code-block"><code>* 保留代码内的星号</code></pre>');
});

test("reading renders Markdown images in table headers and cells instead of text links", () => {
  const markdown = [
    "| 说明 | ![表头](assets/header.png) |",
    "| ---- | ---- |",
    "| **示意图** [详情](#details) | ![image](assets/image.png) ![](../assets/second.png) |",
  ].join("\n");
  assert.equal(client.markdownToHtml(markdown),
    '<table><thead><tr><th>说明</th><th><img src="/prd/test/assets/header.png" alt="表头"></th></tr></thead><tbody><tr><td><strong>示意图</strong> <a href="#details">详情</a></td><td><img src="/prd/test/assets/image.png" alt="image"> <img src="/prd/test/assets/second.png" alt=""></td></tr></tbody></table>');
});

test("inline images resolve document assets and retain surrounding text in paragraphs, lists and quotes", () => {
  assert.equal(client.markdownToHtml("示例：![截图](assets/image.png) 完成"),
    '<p>示例：<img src="/prd/test/assets/image.png" alt="截图"> 完成</p>');
  assert.equal(client.markdownToHtml("- 图片 ![示例](../assets/image.png)\n\n> 参考 ![远程](https://example.test/image.png)"),
    '<ul><li>图片 <img src="/prd/test/assets/image.png" alt="示例"></li></ul><blockquote><p>参考 <img src="https://example.test/image.png" alt="远程"></p></blockquote>');
});

test("reading resolves prototype screenshots from the document directory rather than the preview base", () => {
  const source = "原型示例/assets/GloryCloud-官网IP列表-default.png";
  const image = '<img src="/prd/test/原型示例/assets/GloryCloud-官网IP列表-default.png" alt="官网IP列表">';
  assert.equal(client.markdownToHtml('![官网IP列表](' + source + ')'),
    '<p class="prd-md-img">' + image + '</p>');
  assert.equal(client.markdownToHtml('截图：![官网IP列表](' + source + ')'),
    '<p>截图：' + image + '</p>');
  assert.equal(client.markdownToHtml('| 说明 | 截图 |\n| ---- | ---- |\n| 官网 | <img src="' + source + '" alt="官网IP列表"> |'),
    '<table><thead><tr><th>说明</th><th>截图</th></tr></thead><tbody><tr><td>官网</td><td>' + image + '</td></tr></tbody></table>');
});

test("document-relative images stay within the active document URL base, including shared previews", () => {
  const original = client.prdAssetsUrlBase;
  try {
    client.prdAssetsUrlBase = "/prd/2/D12/assets/";
    for (const [source, expected] of [
      ["./原型示例/assets/中文%20截图.png", "/prd/2/D12/./原型示例/assets/中文%20截图.png"],
      ["screenshots/screen.png?size=2#detail", "/prd/2/D12/screenshots/screen.png?size=2#detail"],
      ["assets/upload.png", "/prd/2/D12/assets/upload.png"],
      ["../assets/upload.png", "/prd/2/D12/assets/upload.png"],
      ["https://cdn.example.test/image.png", "https://cdn.example.test/image.png"],
      ["//cdn.example.test/image.png", "//cdn.example.test/image.png"],
      ["/prd/1/D20/assets/image.png", "/prd/1/D20/assets/image.png"],
      ["data:image/png;base64,abc", "data:image/png;base64,abc"],
      ["blob:https://example.test/image", "blob:https://example.test/image"],
    ]) assert.equal(client.resolvePrdAssetSrc(source), expected, source);
    client.prdAssetsUrlBase = "";
    assert.equal(client.resolvePrdAssetSrc("原型示例/assets/screen.png"), "原型示例/assets/screen.png");
  } finally {
    client.prdAssetsUrlBase = original;
  }
});

test("inline image attributes are escaped and existing image formats and fenced code remain intact", () => {
  assert.equal(client.markdownToHtml('示例 !["<截图>](assets/image.png?x=1&y="2")'),
    '<p>示例 <img src="/prd/test/assets/image.png?x=1&amp;y=&quot;2&quot;" alt="&quot;&lt;截图&gt;"></p>');
  assert.equal(client.markdownToHtml('![image](assets/image.png)\n\n<img src="assets/sized.png" width="320" alt="尺寸">'),
    '<p class="prd-md-img"><img src="/prd/test/assets/image.png" alt="image"></p><p><img src="/prd/test/assets/sized.png" width="320" alt="尺寸"></p>');
  assert.equal(client.markdownToHtml("```markdown\n![image](assets/image.png)\n```"),
    '<pre class="prd-code-block"><code>![image](assets/image.png)</code></pre>');
});

test("reading renders br variants as line breaks in table cells alongside images and links", () => {
  const markdown = [
    "| 文案<br/>修改 | 截图 |",
    "| ---- | ---- |",
    "| Generate Quality 改为：Session Quantity<br />Choose how many sessions to generate, up to 1,000.<br>补充说明<BR />[详情](#details) | 上方说明<br />![image](assets/image.png)<br/>下方说明 |",
  ].join("\n");
  assert.equal(client.markdownToHtml(markdown),
    '<table><thead><tr><th>文案<br>修改</th><th>截图</th></tr></thead><tbody><tr><td>Generate Quality 改为：Session Quantity<br>Choose how many sessions to generate, up to 1,000.<br>补充说明<br><a href="#details">详情</a></td><td>上方说明<br><img src="/prd/test/assets/image.png" alt="image"><br>下方说明</td></tr></tbody></table>');
});

test("line-break support keeps other HTML escaped and fenced examples literal", () => {
  assert.equal(client.markdownToHtml('首行<br />次行<br onclick="alert(1)">末行<script>alert(1)</script>'),
    '<p>首行<br>次行&lt;br onclick=&quot;alert(1)&quot;&gt;末行&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  assert.equal(client.markdownToHtml("```html\n<br />\n```"),
    '<pre class="prd-code-block"><code>&lt;br /&gt;</code></pre>');
});

test("inline code shows image and line-break syntax literally", () => {
  assert.equal(client.markdownToHtml('示例 `<br />` 和 `![](assets/image.png)`，实际换行<br/>结束'),
    '<p>示例 <code>&lt;br /&gt;</code> 和 <code>![](assets/image.png)</code>，实际换行<br>结束</p>');
});

test("nested inline markup restores line breaks and linked images without leaking placeholders", () => {
  assert.equal(client.markdownToHtml('[首行<br />次行](#details) <span style="color:red">首行<br/>次行</span> [![截图](assets/image.png)](#details)'),
    '<p><a href="#details">首行<br>次行</a> <span style="color:red">首行<br>次行</span> <a href="#details"><img src="/prd/test/assets/image.png" alt="截图"></a></p>');
});

test("nested markup in image attributes remains escaped text", () => {
  assert.equal(client.markdownToHtml('图 ![<img src="bad onerror=alert(1) x=">](missing.png)'),
    '<p>图 <img src="/prd/test/missing.png" alt="&lt;img src=&quot;bad onerror=alert(1) x=&quot;&gt;"></p>');
});

test("nested code in a color value cannot escape the style attribute", () => {
  assert.equal(client.markdownToHtml('<span style="color:rgb(`" onmouseover=alert&#40;1&#41; x="`)">文案</span>'),
    '<p><span style="color:rgb(`&quot; onmouseover=alert&amp;#40;1&amp;#41; x=&quot;`)">文案</span></p>');
});

test("image resizing matches resolved editor URLs to the original document asset path", () => {
  for (const src of ["assets/image.png", "../assets/image.png", "/prd/test/assets/image.png"]) {
    let markdown = '![截图](' + src + ')';
    client.vditorInst = { getValue: () => markdown, setValue: value => { markdown = value; } };
    assert.equal(client.applyPrdImageWidth("/prd/test/assets/image.png", "截图", "320"), true);
    assert.equal(markdown, '<img src="' + src + '" width="320" alt="截图">');
  }
});
