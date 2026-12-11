"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(process.env.PM_PLAYWRIGHT_PATH || "/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright"); }
const root = path.resolve(__dirname, "../.."), serverPath = path.join(root, "server/server.js");
const context = { require: createRequire(serverPath), __dirname: path.dirname(serverPath), process, console, Buffer, URL, URLSearchParams,
  setTimeout, clearTimeout, setInterval: () => ({ unref() {} }), clearInterval };
vm.createContext(context);
vm.runInContext(fs.readFileSync(serverPath, "utf8").split("(async function main() {")[0], context);
const markdown = [
  "# 图片预览测试", "", "阅读位置保持不变。", "",
  "| 说明 | 截图 |", "| ---- | ---- |", "| 相对地址的表格截图 | ![表格截图](assets/wide.svg) |", "",
  '<img src="assets/wide.svg" width="180" alt="指定宽度图片">', "",
  "![原型截图](原型示例/assets/示例 截图.svg)", "",
  "| 说明 | 原型截图 |", "| ---- | ---- |", '| 原型 | <img src="./原型示例/assets/示例%20截图.svg" width="180" alt="原型表格截图"> |', "",
  "[![链接内图片](assets/wide.svg)](#details)", "", "## details", "", "文档正文。",
].join("\n");
const html = context.renderPrototypeIndex({ id: "image-test", title: "PRD 图片预览", status: "草稿" }, {}, {}, __dirname,
  { prototypeBaseHref: "/prd/test/原型示例/", prdAssetsUrlBase: "/prd/test/assets/", viewerPlanTier: "pro" });
const output = path.join(root, "tmp/prd-image-zoom-20261029");
fs.mkdirSync(output, { recursive: true });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><rect width="1600" height="900" fill="#f8fafc"/><rect x="20" y="20" width="1560" height="100" rx="12" fill="#dbeafe"/><text x="60" y="85" font-family="sans-serif" font-size="40" fill="#1e3a8a">PRD screenshot - 1600 x 900</text><rect x="20" y="145" width="300" height="720" rx="12" fill="#e2e8f0"/><rect x="350" y="145" width="1230" height="720" rx="12" fill="#fff" stroke="#cbd5e1"/><text x="400" y="230" font-family="sans-serif" font-size="36" fill="#334155">Image detail preview</text></svg>';

async function run() {
  const browser = await playwright.chromium.launch({ executablePath: process.env.PM_CHROME_PATH || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(5000);
  const errors = [], writes = [], checks = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), pathname = decodeURIComponent(url.pathname);
    if (url.hostname !== "pm.test") return route.abort();
    const respond = (data, type = "application/json") => route.fulfill({ status: 200, contentType: type, body: type === "application/json" ? JSON.stringify(data) : data });
    if (["POST", "PUT", "DELETE"].includes(request.method())) writes.push(request.url());
    if (pathname === "/prototype-preview.html") return respond(html, "text/html");
    if (pathname.endsWith("需求文档.md")) return respond(markdown, "text/plain");
    if (pathname === "/prd/test/assets/wide.svg") return respond(svg, "image/svg+xml");
    if (pathname === "/prd/test/原型示例/assets/示例 截图.svg") return respond(svg, "image/svg+xml");
    if (pathname.endsWith("__prototype_pages.json") || ["/api/prd/doc-subscribers", "/api/prd/attachments", "/api/prd/prototype-comments"].includes(pathname)) return respond([]);
    if (pathname.includes("prototype-annotation")) return respond({ yaml: "" });
    return respond({});
  });
  try {
    await page.goto("http://pm.test/prototype-preview.html?documentId=image-test");
    await page.locator('[data-tab="prd"]').click();
    const preview = page.locator("#prd-preview-wrap");
    await preview.locator("table img").first().waitFor();
    await preview.locator("img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
    const prototypeImage = preview.locator('img[alt="原型截图"]');
    assert.equal(await prototypeImage.evaluate(image => decodeURIComponent(new URL(image.src).pathname)), "/prd/test/原型示例/assets/示例 截图.svg");
    const thumb = preview.locator("table img").first();
    await thumb.scrollIntoViewIfNeeded();
    const before = await thumb.boundingBox(), position = await preview.evaluate(element => element.scrollTop);
    await thumb.click();
    const dialog = page.getByRole("dialog", { name: "图片预览", exact: true });
    await dialog.waitFor();
    await dialog.locator("img").evaluate(image => image.decode());
    const enlarged = await dialog.locator("img").boundingBox();
    assert.ok(enlarged.width > before.width + 100, "table screenshot must enlarge beyond its thumbnail width");
    assert.ok(enlarged.width <= 1440 && enlarged.height <= 1000);
    assert.equal(await dialog.locator("img").getAttribute("src"), "/prd/test/assets/wide.svg");
    await page.screenshot({ path: path.join(output, "zoom-fit-1440.png") });
    await dialog.getByRole("button", { name: "原始尺寸", exact: true }).click();
    const natural = await dialog.locator("img").boundingBox();
    assert.equal(Math.round(natural.width), 1600);
    assert.ok(await dialog.locator(".prd-image-viewer__stage").evaluate(element => element.scrollWidth > element.clientWidth));
    await dialog.getByRole("button", { name: "适应窗口", exact: true }).click();
    assert.ok((await dialog.locator("img").boundingBox()).width < natural.width);
    await dialog.getByRole("button", { name: "关闭图片预览" }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await preview.evaluate(element => element.scrollTop), position);
    assert.equal(await thumb.evaluate(element => document.activeElement === element), true);
    checks.push("表格图片放大、适应窗口、原始尺寸、关闭后保留位置与焦点");
    await thumb.press("Enter"); await dialog.waitFor(); await page.keyboard.press("Escape"); await dialog.waitFor({ state: "hidden" });
    await thumb.press("Space"); await dialog.waitFor();
    await dialog.locator(".prd-image-viewer__stage").click({ position: { x: 3, y: 3 } });
    await dialog.waitFor({ state: "hidden" });
    checks.push("Enter和空格打开，Esc和遮罩关闭");
    const originalUrl = page.url();
    await prototypeImage.click(); await dialog.waitFor();
    await dialog.locator("img").evaluate(image => image.decode());
    assert.equal(await dialog.locator("img").evaluate(image => decodeURIComponent(new URL(image.src).pathname)), "/prd/test/原型示例/assets/示例 截图.svg");
    await page.keyboard.press("Escape");
    checks.push("原型示例目录中的中文及空格图片正确加载并放大");
    await preview.locator("a img").click(); await dialog.waitFor();
    assert.equal(page.url(), originalUrl, "linked images must preview without following their link");
    await page.keyboard.press("Escape");
    const sized = preview.locator('img[width="180"]').first();
    await sized.click(); await dialog.waitFor();
    assert.ok((await dialog.locator("img").boundingBox()).width > 500, "preview must ignore thumbnail dimensions");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 760, height: 900 });
    await thumb.click(); await dialog.waitFor();
    const small = await dialog.locator("img").boundingBox();
    assert.ok(small.x >= 0 && small.x + small.width <= 760 && small.y >= 0 && small.y + small.height <= 900);
    await page.screenshot({ path: path.join(output, "zoom-fit-760.png") });
    await page.keyboard.press("Escape");
    await page.locator('[data-prd-mode="source"]').click();
    assert.equal(await page.locator("#prd-editor").inputValue(), markdown);
    await page.locator('[data-prd-mode="read"]').click();
    await preview.locator("table img").first().click(); await dialog.waitFor();
    assert.equal(await page.locator("dialog.prd-image-viewer").count(), 1);
    await page.keyboard.press("Escape");
    assert.deepEqual(writes, [], "previewing and changing view modes must not write the document");
    assert.deepEqual(errors, []);
    checks.push("链接内图片、指定尺寸图片、小窗口、模式切换后均可预览，正文未修改");
    const result = { passed: true, checks, thumbnailWidth: before.width, previewWidth: enlarged.width, naturalWidth: natural.width, errors, writes };
    fs.writeFileSync(path.join(output, "result.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
