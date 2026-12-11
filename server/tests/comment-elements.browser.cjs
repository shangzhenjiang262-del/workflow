"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { fixture } = require('./helpers/comment-db.cjs');
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(process.env.PM_PLAYWRIGHT_PATH || '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright'); }
const root = path.resolve(__dirname, '../..'), serverPath = path.join(root, 'server/server.js');
const sandbox = { require: createRequire(serverPath), __dirname: path.dirname(serverPath), process, console, Buffer, URL, URLSearchParams,
  setTimeout, clearTimeout, setInterval: () => ({ unref() {} }), clearInterval };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(serverPath, 'utf8').split('(async function main() {')[0], sandbox);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-comment-elements-'));
const output = path.join(root, 'tmp/comment-elements-20261112');
const realFolder = path.join(root, 'prd/1/D12/原型示例');
const realFile = 'GloryCloud-官网IP列表.html';
fs.mkdirSync(output, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:24px;position:relative;font:18px sans-serif;background:#f1f5f9}h1{margin:0 0 24px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:24px}.tile{padding:30px;background:white}
button,a{display:inline-block;padding:14px;border:1px solid #2563eb;background:white;color:#2563eb}
#scroller{height:180px;overflow:auto;margin-top:30px;background:#dbeafe}#spacer{height:260px}
#fixed{position:fixed;right:20px;bottom:20px}#footer{margin-top:1200px;padding:20px}
@media(max-width:800px){.tiles{grid-template-columns:1fr}.tile{padding:48px 20px}}
</style></head><body><h1>评论元素选取</h1><div class="tiles">
<article class="tile"><h2>第一组</h2><button onclick="window.activated=true">续费</button></article>
<article class="tile"><h2>第二组</h2><button onclick="window.activated=true">续费</button></article></div>
<div id="scroller"><div id="spacer"></div><a id="入口:详情" href="https://example.test/leave">详情入口</a><div style="height:240px"></div></div>
<button id="fixed" onclick="window.activated=true">固定操作</button><div id="footer">页尾</div></body></html>`;
fs.writeFileSync(path.join(folder, '首页.html'), html);
fs.writeFileSync(path.join(folder, '详情.html'), html);
const errors = [], checks = [];
let options = {}, selectedId, realPreview = false;
async function run() {
  const { service, input } = await fixture();
  sandbox.commentService = () => service;
  sandbox.resolvePreviewOrigin = async () => 'http://pm.test';
  sandbox.getAppSettingValue = async () => '';
  sandbox.getDocumentPrototypePaths = async () => ({ prototypeFolder: realPreview ? realFolder : folder });
  const postRoute = sandbox.app._router.stack.find(layer => layer.route && layer.route.path === '/api/prd/prototype-comments' && layer.route.methods.post).route.stack.at(-1).handle;
  const browser = await playwright.chromium.launch({ executablePath: process.env.PM_CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(4000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), name = decodeURIComponent(url.pathname);
    if (url.hostname !== 'pm.test') return route.abort();
    const respond = (body, type = 'application/json', status = 200) => route.fulfill({ status, contentType: type, body: type === 'application/json' ? JSON.stringify(body) : body });
    if (name === '/prototype-preview.html') return respond(sandbox.renderPrototypeIndex({ id: 'd1', title: '原型评论定位' }, {}, {}, realPreview ? realFolder : folder,
      { prototypeBaseHref: '/prd/demo/原型示例/', viewerName: '测试用户', viewerPlanTier: 'pro', ...options }), 'text/html');
    if (realPreview && name.endsWith(realFile)) return respond(fs.readFileSync(path.join(realFolder, realFile), 'utf8'), 'text/html');
    if (name.endsWith('首页.html') || name.endsWith('详情.html')) return respond(html, 'text/html');
    if (name === '/api/prd/prototype-comments') {
      if (request.method() === 'GET') return respond(await service.list('d1', 't1', 't1'));
      const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; } };
      await postRoute({ body: request.postDataJSON(), headers: {}, customerId: 't1', memberId: 't1', accountKind: 'owner' }, res);
      return respond(res.body, 'application/json', res.statusCode);
    }
    if (name.endsWith('__prototype_pages.json')) return respond(realPreview ? [{ kind: 'html', file: realFile, title: 'GloryCloud 官网 IP 列表' }] : [{ kind: 'html', file: '首页.html', title: '首页' }, { kind: 'html', file: '详情.html', title: '详情' }]);
    if (name === '/api/prd/prototype-annotation-yaml') return respond({}, 'application/json', 404);
    if (['/api/prd/doc-subscribers', '/api/prd/attachments', '/api/prd/comment-members'].includes(name)) return respond([]);
    return respond({});
  });
  const frame = page.frameLocator('#prototype-frame');
  const target = () => frame.locator('.tile button').nth(1);
  const pin = () => frame.locator('.pm-comment-pin[data-comment-id="' + selectedId + '"]');
  async function aligned(locator = target()) {
    await page.waitForFunction(({ id, selector }) => {
      const doc = document.getElementById('prototype-frame').contentDocument;
      const a = doc.querySelector('[data-comment-id="' + id + '"]').getBoundingClientRect();
      const b = doc.querySelector(selector).getBoundingClientRect();
      return ['left', 'top', 'width', 'height'].every(key => Math.abs(a[key] - b[key]) < 2);
    }, { id: selectedId, selector: await locator.evaluate(el => el.id ? '#' + CSS.escape(el.id) : 'article:nth-of-type(2) > button') });
  }
  try {
    await page.goto('http://pm.test/prototype-preview.html?documentId=d1');
    await page.locator('[data-tab="comment"]').click();
    await page.locator('#comment-pick').click();
    const initialTarget = await target().boundingBox();
    await page.mouse.click(initialTarget.x + initialTarget.width / 2, initialTarget.y + initialTarget.height / 2);
    await page.locator('#comment-draft').waitFor({ state: 'visible' });
    assert.equal(await frame.locator('body').evaluate(() => window.activated), undefined, 'selecting must suppress prototype actions');
    await page.locator('#comment-content').fill('第二组续费规则');
    await page.locator('#comment-submit').click();
    await page.locator('.comment-card').waitFor();
    let rows = await service.list('d1', 't1', 't1');
    const element = rows[0]; selectedId = element.id;
    assert.equal(element.anchor.mode, 'element', 'the actual route must persist element anchoring');
    assert.equal(await frame.locator(element.anchor.selector).count(), 1);
    assert.equal(await frame.locator(element.anchor.selector).evaluate(el => el.parentElement.querySelector('h2').textContent), '第二组');
    await aligned();
    checks.push('鼠标点选重复按钮、拦截原型操作、真实路由及数据库保存元素锚点');
    for (const width of [1000, 1920, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await aligned();
    }
    await page.locator('[data-tab="list"]').click();
    const otherFile = element.anchor.pageFile === '首页.html' ? '详情.html' : '首页.html';
    await page.locator('.page-item--main').filter({ hasText: otherFile }).click();
    await target().waitFor();
    await page.locator('[data-tab="comment"]').click();
    await page.locator('[data-locate="' + selectedId + '"]').click();
    await aligned();
    await page.goto('http://pm.test/prototype-preview.html?documentId=d1&tab=comment&commentId=' + selectedId);
    await pin().waitFor(); await aligned();
    checks.push('1440、1000、1920、768 宽度重排后框仍贴合目标，跨页跳转和刷新深链恢复');
    await page.locator('#comment-pick').click(); await target().hover();
    await frame.locator('#pm-comment-picker-highlight').waitFor({ state: 'visible' });
    await page.screenshot({ path: path.join(output, '01-element-hover.png') });
    await page.keyboard.press('Escape');
    assert.equal(await frame.locator('#pm-comment-picker-highlight').count(), 0);
    await page.locator('#comment-pick').click(); await page.locator('#comment-pick').click();
    assert.equal(await frame.locator('#pm-comment-picker-highlight').count(), 0);
    await page.locator('#comment-pick').click(); await page.locator('[data-tab="list"]').click();
    await target().click();
    assert.equal(await frame.locator('body').evaluate(() => window.activated), true);
    await page.locator('[data-tab="comment"]').click();
    await page.locator('#comment-pick').click(); await page.locator('#pm-inspector-btn').click();
    assert.equal(await frame.locator('#pm-comment-picker-highlight').count(), 0);
    await page.locator('#pm-inspector-btn').click();
    checks.push('悬停高亮、Esc、再次点击、切换页签和抓取工具均取消选取');
    const scroller = frame.locator('#scroller');
    await scroller.evaluate(el => { el.scrollTop = 220; });
    const link = frame.locator('[id="入口:详情"]');
    await page.locator('#comment-pick').click(); await link.click();
    await page.locator('#comment-content').fill('内部滚动详情入口'); await page.locator('#comment-submit').click();
    await page.waitForFunction(() => document.querySelectorAll('.comment-card').length === 2);
    rows = await service.list('d1', 't1', 't1'); selectedId = rows.find(row => row.content === '内部滚动详情入口').id;
    await aligned(link);
    await scroller.evaluate(el => { el.scrollTop -= 40; }); await aligned(link);
    assert.equal(new URL(page.url()).hostname, 'pm.test');
    checks.push('特殊字符选择器、内部滚动同步框位置、链接点选不跳转');
    const fixed = frame.locator('#fixed');
    await page.locator('#comment-pick').click(); await fixed.click();
    await page.locator('#comment-content').fill('固定按钮'); await page.locator('#comment-submit').click();
    await page.waitForFunction(() => document.querySelectorAll('.comment-card').length === 3);
    rows = await service.list('d1', 't1', 't1'); selectedId = rows.find(row => row.content === '固定按钮').id;
    await frame.locator('body').evaluate(() => window.scrollTo(0, 400)); await aligned(fixed);
    await frame.locator('body').evaluate(() => window.scrollTo(0, 0)); await aligned(fixed);
    await fixed.evaluate(el => el.remove());
    await page.locator('[data-locate="' + selectedId + '"]').click();
    assert.match(await page.locator('#comment-msg').innerText(), /变更|删除/);
    checks.push('页面滚动后固定按钮保持对齐，目标删除保留评论并提示');
    await page.setViewportSize({ width: 1000, height: 850 });
    await page.screenshot({ path: path.join(output, '02-comments-narrow.png') });
    const legacy = await service.create({ ...input, content: '历史框选', anchor: { type: 'prototype', pageFile: element.anchor.pageFile,
      label: '历史区域', selector: '.tile button', x: 0.1, y: 0.2, width: 0.3, height: 0.1 } });
    await page.goto('http://pm.test/prototype-preview.html?documentId=d1&tab=comment&commentId=' + legacy.id);
    await frame.locator('[data-comment-id="' + legacy.id + '"]').waitFor();
    assert.equal(await frame.locator('[data-comment-id="' + legacy.id + '"]').evaluate(el => {
      const doc = el.ownerDocument, size = Math.max(doc.documentElement.clientWidth, doc.documentElement.scrollWidth, doc.body.scrollWidth);
      return Math.abs(parseFloat(el.style.left) / size - 0.1) < 0.001 && Math.abs(parseFloat(el.style.width) / size - 0.3) < 0.001;
    }), true, 'historical regions must not jump to their incidental center element');
    checks.push('历史框选保留原区域，不自动改为中心元素');
    options = { viewerGranted: ['prd.prototype.comment.view', 'prd.prototype.comment.reply', 'prd.prototype.page.view'] };
    await page.goto('http://pm.test/prototype-preview.html?documentId=d1&tab=comment');
    assert.equal(await page.locator('#comment-pick').count(), 0);
    options = { shareMode: true };
    await page.goto('http://pm.test/prototype-preview.html?documentId=d1');
    assert.equal(await page.locator('#comment-pick').count(), 0);
    checks.push('仅回复权限与只读分享无元素选取入口');
    if (fs.existsSync(path.join(realFolder, realFile))) {
      realPreview = true; options = {};
      const before = fs.readFileSync(path.join(realFolder, realFile));
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto('http://pm.test/prototype-preview.html?documentId=d1');
      await page.locator('.page-item--main').filter({ hasText: realFile }).click();
      await page.locator('[data-tab="comment"]').click();
      const renewal = frame.locator('[data-anno="ANNO-L008"]');
      await page.locator('#comment-pick').click(); await renewal.hover();
      await frame.locator('#pm-comment-picker-highlight').waitFor({ state: 'visible' });
      await page.screenshot({ path: path.join(output, '03-glorycloud-hover.png') });
      await renewal.click();
      assert.match(await page.locator('#comment-draft').innerText(), /Batch Renewal/);
      for (const width of [1000, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForFunction(() => {
          const doc = document.getElementById('prototype-frame').contentDocument;
          const a = doc.querySelector('.pm-comment-pin[data-comment-id=""]').getBoundingClientRect();
          const b = doc.querySelector('[data-anno="ANNO-L008"]').getBoundingClientRect();
          return ['left', 'top', 'width', 'height'].every(key => Math.abs(a[key] - b[key]) < 2);
        });
      }
      await page.screenshot({ path: path.join(output, '04-glorycloud-selected.png') });
      assert.ok(fs.readFileSync(path.join(realFolder, realFile)).equals(before));
      checks.push('截图对应的 GloryCloud IP 列表可悬停和点选 Batch Renewal，1000/1920 宽度草稿框对齐，业务 HTML 未修改');
    }
    assert.deepEqual(errors, []);
    const result = { passed: true, checks, errors };
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally { await browser.close(); fs.rmSync(folder, { recursive: true, force: true }); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
