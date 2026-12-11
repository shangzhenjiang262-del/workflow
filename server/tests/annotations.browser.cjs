"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(process.env.PM_PLAYWRIGHT_PATH || "/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright"); }
const root = path.resolve(__dirname, "../.."), serverPath = path.join(root, "server/server.js");
const sandbox = { require: createRequire(serverPath), __dirname: path.dirname(serverPath), process, console, Buffer, URL, URLSearchParams,
  setTimeout, clearTimeout, setInterval: () => ({ unref() {} }), clearInterval };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(serverPath, "utf8").split("(async function main() {")[0], sandbox);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pm-annotations-"));
const output = path.join(root, "tmp/html-element-annotations-20261106");
fs.mkdirSync(output, { recursive: true });
const fixtureHtml = '<!doctype html><html><head><meta charset="utf-8"><style>body{padding:40px;font:18px sans-serif;background:#f1f5f9}article{padding:30px;margin:20px;background:white}button,a{display:inline-block;margin:10px;padding:12px}img{width:80px;height:60px}</style></head><body><h1 id="title">作者信息</h1><article class="author"><h2>第一位作者</h2><button onclick="window.activated=true">关注作者</button></article><article class="author"><h2>第二位作者</h2><button onclick="window.activated=true">关注作者</button></article><a id="作者:简介" href="https://example.test/leave">作者: 简介 #1</a><img alt="头像" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\'/%3E"></body></html>';
fs.writeFileSync(path.join(folder, "作者.html"), fixtureHtml);
const htmlHash = () => require("node:crypto").createHash("sha256").update(fs.readFileSync(path.join(folder, "作者.html"))).digest("hex");
const beforeHash = htmlHash(), saves = [], errors = [], checks = [];
let failSave = false, readStatus = 0, options = {}, gateSave = false, releaseSave, realPreview = false;
const realFolder = path.join(root, "prd/1/D22/原型示例");
sandbox.getDocumentPrototypePaths = async () => ({ prototypeFolder: folder });
sandbox.enqueueDocNotification = async () => {};
const ymlPath = path.join(folder, "作者.html.yml");
async function run() {
  const browser = await playwright.chromium.launch({ executablePath: process.env.PM_CHROME_PATH || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(4000);
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), name = decodeURIComponent(url.pathname);
    if (url.hostname !== "pm.test") return route.abort();
    const respond = (body, contentType = "application/json", status = 200) => route.fulfill({ status, contentType, body: contentType === "application/json" ? JSON.stringify(body) : body });
    if (name === "/prototype-preview.html") return respond(sandbox.renderPrototypeIndex({ id: "anno-test", title: "作者信息批注" }, {}, {}, realPreview ? realFolder : folder,
      { prototypeBaseHref: "/prd/demo/原型示例/", viewerPlanTier: "pro", ...options }), "text/html");
    if (realPreview && name.endsWith(".html") && name.startsWith("/prd/demo/原型示例/")) return respond(fs.readFileSync(path.join(realFolder, path.basename(name)), "utf8"), "text/html");
    if (name.endsWith("作者.html")) return respond(fixtureHtml, "text/html");
    if (name === "/api/prd/prototype-annotation-yaml") {
      if (realPreview) return respond({}, "application/json", 404);
      if (readStatus) return respond({ error: "读取失败" }, "application/json", readStatus);
      return fs.existsSync(ymlPath) ? respond(fs.readFileSync(ymlPath, "utf8"), "text/plain") : respond({ error: "批注文件不存在" }, "application/json", 404);
    }
    if (name === "/api/prd/prototype-annotation" && request.method() === "PUT") {
      if (failSave) return respond({ error: "保存失败，请重试" }, "application/json", 503);
      const body = request.postDataJSON();
      if (gateSave) { gateSave = false; await new Promise(resolve => { releaseSave = resolve; }); }
      const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; } };
      await sandbox.handlePrototypeAnnotationSave({ body, headers: {}, query: {}, customerId: "test" }, res);
      saves.push(body);
      return respond(res.body, "application/json", res.statusCode);
    }
    if (name.endsWith("__prototype_pages.json") || ["/api/prd/doc-subscribers", "/api/prd/attachments", "/api/prd/prototype-comments"].includes(name)) return respond([]);
    if (name.startsWith("/js/")) {
      const file = path.join(root, "web", name);
      if (fs.existsSync(file)) return respond(fs.readFileSync(file, "utf8"), name.endsWith(".css") ? "text/css" : "application/javascript");
    }
    return respond({});
  });
  const open = async () => {
    await page.goto("http://pm.test/prototype-preview.html?documentId=anno-test");
    await page.locator('[data-tab="anno"]').click();
    await page.frameLocator("#prototype-frame").locator("h1").waitFor();
  };
  const card = () => page.locator("[data-anno-edit-idx]").last();
  const select = async locator => { await page.locator("#anno-add").click(); await locator.click(); };
  try {
    await open();
    await page.locator("#anno-add").waitFor(); // RED: current preview has no creation entry.
    assert.doesNotMatch(await page.locator("#annotation-preview").innerText(), /无法加载/);
    const frame = page.frameLocator("#prototype-frame");
    await page.locator("#anno-add").click();
    await frame.locator(".author").nth(1).hover({ position: { x: 5, y: 5 } });
    await page.screenshot({ path: path.join(output, "01-pick-element.png") });
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("[data-anno-edit-idx]").count(), 0);
    await select(frame.getByRole("button", { name: "关注作者" }).nth(1));
    assert.equal(await page.locator("[data-anno-edit-idx]").count(), 1);
    assert.equal(await frame.locator("body").evaluate(() => window.activated), undefined);
    let selector = await card().locator('[data-field="selector"]').inputValue();
    assert.equal(await frame.locator(selector).count(), 1);
    assert.equal(await frame.locator(selector).evaluate(el => el.parentElement.querySelector("h2").textContent), "第二位作者");
    await card().locator('[data-field="label"]').fill("作者关注规则");
    await card().locator('[data-field="rules"]').fill("点击关注后更新关注状态。\n未登录时先登录。");
    await page.locator("#anno-save").click();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent === "已保存");
    assert.equal(saves[0].filename, "作者.html.yml");
    assert.match(fs.readFileSync(ymlPath, "utf8"), /点击关注后更新关注状态/);
    await page.reload();
    await page.locator('[data-tab="anno"]').click();
    await page.locator(".anno-card--click").filter({ hasText: "作者关注规则" }).click();
    assert.equal(await frame.locator("[data-pm-anno-highlight]").count(), 1);
    await frame.locator(".pm-anno-popover").waitFor();
    checks.push("无 YAML 时首次创建，点击不触发原型操作，重复元素唯一定位，实际保存接口写文件，刷新恢复");

    await page.locator('[data-anno-mode="edit"]').click();
    await card().locator('[data-field="rules"]').fill("保留正在编辑的原批注");
    await select(frame.locator('[id="作者:简介"]'));
    assert.equal(await page.locator("[data-anno-edit-idx]").count(), 2);
    assert.equal(await page.locator('[data-anno-edit-idx="0"] [data-field="rules"]').inputValue(), "保留正在编辑的原批注");
    selector = await card().locator('[data-field="selector"]').inputValue();
    assert.equal(await frame.locator(selector).count(), 1);
    await card().locator('[data-field="rules"]').fill("特殊 ID 的链接批注");
    failSave = true;
    await page.locator("#anno-save").click();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent.includes("保存失败"));
    assert.equal(await card().locator('[data-field="rules"]').inputValue(), "特殊 ID 的链接批注");
    failSave = false;
    await page.locator("#anno-save").click();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent === "已保存");
    await page.screenshot({ path: path.join(output, "02-edit-annotation.png") });
    await page.reload(); await page.locator('[data-tab="anno"]').click();
    await page.locator(".anno-card--click").last().click();
    assert.equal(await frame.locator('[id="作者:简介"][data-pm-anno-highlight]').count(), 1);
    checks.push("保留已有编辑，特殊字符选择器保存后还原，链接不跳转，保存失败可重试");

    await page.locator("#anno-add").click();
    await page.locator('[data-tab="list"]').click();
    await frame.getByRole("button", { name: "关注作者" }).first().click();
    assert.equal(await frame.locator("body").evaluate(() => window.activated), true);
    checks.push("Esc 和切换页签清理选取，退出后原型可正常操作");

    options = { viewerGranted: ["prd.prototype.annotation.view", "prd.prototype.annotation.edit"] };
    await open(); assert.equal(await page.locator("#anno-add").isVisible(), false);
    options = { shareMode: true };
    await open(); assert.equal(await page.locator("#anno-add").isVisible(), false);
    options = {}; readStatus = 500;
    await open();
    await page.waitForFunction(() => document.getElementById("annotation-preview").textContent.includes("无法加载"));
    await page.locator("#anno-add").click();
    assert.equal(await page.locator("[data-anno-edit-idx]").count(), 0);
    checks.push("无创建权限和只读分享隐藏入口，读取失败时禁止新增");
    options = {}; readStatus = 0;
    const legacyYaml = 'page:\n  file: 作者.html\n  description: |\n    保留页面说明\n\nannotations:\n  - id: legacy\n    selector: h1\n    label: 原有标题批注\n    type: logic\n    req: REQ-101\n    change: 保留追踪\n    owner: 产品经理\n    entry: |\n      原有入口\n    precondition: |\n      无\n    rules: |\n      原有规则\n';
    fs.writeFileSync(ymlPath, legacyYaml);
    await open();
    await select(frame.locator(".author").first());
    await card().locator('[data-field="rules"]').fill("新卡片规则");
    await page.locator("#anno-save").click();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent === "已保存");
    const savedLegacy = fs.readFileSync(ymlPath, "utf8");
    assert.ok(savedLegacy.startsWith(legacyYaml), "adding an annotation must preserve the existing YAML, including metadata and unknown fields");
    checks.push("新增保留既有 YAML 字段、追踪信息和页面说明");
    await card().locator('[data-field="rules"]').fill("本次提交的规则");
    gateSave = true;
    await page.locator("#anno-save").click();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent === "保存中…");
    await select(frame.getByRole("button", { name: "关注作者" }).first());
    await card().locator('[data-field="rules"]').fill("保存请求期间新增的规则");
    assert.equal(typeof releaseSave, "function"); releaseSave();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent !== "保存中…");
    assert.equal(await card().locator('[data-field="rules"]').inputValue(), "保存请求期间新增的规则");
    assert.match(await page.locator("#anno-msg").innerText(), /未保存/);
    await page.locator("#anno-save").click();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent === "已保存");
    assert.match(fs.readFileSync(ymlPath, "utf8"), /保存请求期间新增的规则/);
    checks.push("保存请求期间连续新增和继续输入保留，提示仍有未保存修改，重试保存完整写入");
    fs.unlinkSync(ymlPath);
    await open();
    await page.evaluate(() => { currentPage.title = "Author: Profile"; });
    await select(frame.locator("h1"));
    await card().locator('[data-field="rules"]').fill("标题 ID 规则");
    await page.locator("#anno-save").click();
    await page.waitForFunction(() => document.getElementById("anno-msg").textContent === "已保存");
    const parsedYaml = JSON.parse(require("node:child_process").execFileSync("python3", ["-c", "import sys,json,yaml; print(json.dumps(yaml.safe_load(sys.stdin.read())))"], { input: fs.readFileSync(ymlPath, "utf8"), encoding: "utf8" }));
    assert.equal(parsedYaml.page.title, "Author: Profile");
    assert.equal(parsedYaml.annotations[0].selector, "#title");
    checks.push("用标准 YAML 解析器验证普通 ID 选择器和含冒号的页面标题");
    await page.locator("#anno-add").click();
    await page.locator("#pm-inspector-btn").click();
    assert.equal(await page.locator("#anno-add").getAttribute("aria-pressed"), "false");
    await frame.locator("h1").click();
    assert.equal(await page.locator("[data-anno-edit-idx]").count(), 1);
    checks.push("批注选取和现有抓取元素工具互斥");
    if (fs.existsSync(path.join(realFolder, "作者信息-文章模块.html"))) {
    realPreview = true;
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("http://pm.test/prototype-preview.html?documentId=anno-test");
    await page.locator(".page-item--main").filter({ hasText: "作者信息-文章模块" }).click();
    await page.locator('[data-tab="anno"]').click();
    const byline = frame.locator(".author-byline");
    await byline.waitFor();
    await page.locator("#anno-add").click();
    await byline.hover({ position: { x: 3, y: 3 } });
    await page.screenshot({ path: path.join(output, "03-author-byline-pick.png") });
    await byline.click({ position: { x: 3, y: 3 } });
    await card().locator('[data-field="label"]').fill("作者签名条");
    await card().locator('[data-field="rules"]').fill("填写作者头像、姓名、发布时间及更新日期的展示规则。");
    await page.screenshot({ path: path.join(output, "04-author-byline-edit.png") });
    await page.setViewportSize({ width: 1000, height: 800 });
    const addBox = await page.locator("#anno-add").boundingBox();
    assert.ok(addBox.x >= 0 && addBox.x + addBox.width <= 1000);
    await page.screenshot({ path: path.join(output, "05-author-byline-1000.png") });
    checks.push("截图对应的作者签名条可点选，1920 和 1000 宽度下编辑入口可见，未保存业务示例");
    }
    assert.equal(htmlHash(), beforeHash, "must not modify prototype HTML");
    assert.deepEqual(errors, []);
    const result = { passed: true, checks, savedRequests: saves.length, errors, prototypeUnchanged: true };
    fs.writeFileSync(path.join(output, "result.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally { await browser.close(); fs.rmSync(folder, { recursive: true, force: true }); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
