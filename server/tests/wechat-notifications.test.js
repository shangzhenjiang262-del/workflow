"use strict";
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { fixture } = require('./helpers/comment-db.cjs');
const serverPath = path.resolve(__dirname, '../server.js');
async function setup() {
  const ctx = { require: createRequire(serverPath), __dirname: path.dirname(serverPath), process, console, Buffer, URL, URLSearchParams,
    setTimeout, clearTimeout, setInterval: () => ({ unref() {} }), clearInterval };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(serverPath, 'utf8').split('(async function main() {')[0], ctx);
  const f = await fixture((tenant, users, card) => ctx.sendPersonalWechatMessage(tenant, users, card));
  ctx.pool = f.db;
  await f.db.execute('CREATE TABLE app_settings(k TEXT,v TEXT,customer_id TEXT,PRIMARY KEY(k,customer_id))');
  await f.db.execute("INSERT INTO app_settings VALUES ('sso_push_project','comment-project','t1'),('sso_push_secret','test-signing-secret','t1')");
  const requests = [];
  ctx.httpsRequest = async (url, options, body) => { requests.push({ url, options, body: JSON.parse(body) }); return { statusCode: 200, body: JSON.stringify({ code: 1, errcode: 0 }) }; };
  ctx.getWechatAccessToken = async () => { assert.fail('SSO comments must not require independent WeCom credentials'); };
  return { ...f, ctx, requests };
}

test('comment mentions use the working project Markdown wire format through the existing signed SSO channel', async () => {
  const { service, input, requests } = await setup();
  const created = await service.create({ ...input, mentions: ['m1'], content: '@小李 请检查' });
  assert.equal(created.notification.status, 'sent'); assert.equal(requests.length, 1);
  const req = requests[0];
  assert.equal(req.body.project, 'comment-project');
  assert.equal(req.body.payload.touser, 'wx-li');
  assert.equal(req.body.payload.msgtype, 'markdown');
  assert.equal(req.body.payload.markdown.content, '## 有人在评论中 @ 了你\n> 主账号：@小李 请检查\n> 首页优化\n> 文档讨论\n[查看评论](http://example.test/prototype-preview.html?documentId=d1&tab=comment&commentId=c1)');
  assert.equal(req.body.payload.textcard, undefined); assert.equal(req.body.payload.agentid, undefined);
  assert.equal(new URL(req.url).pathname, '/openapi/msg/send');
  const canonical = ('POST\n/openapi/msg/send\ncomment-project\n' + req.options.headers['X-Timestamp']).toLowerCase();
  assert.equal(req.options.headers['X-Signature'], crypto.createHmac('sha256', 'test-signing-secret').update(canonical).digest('hex'));
});

test('reply and image-only mentions keep the direct comment link and escape user Markdown', async () => {
  const { service, input, requests } = await setup();
  const root = await service.create(input);
  const images = [{ name: '截图.png', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=' }];
  await service.create({ ...input, content: '', images, parentId: root.id, mentions: ['m1'] });
  assert.match(requests[0].body.payload.markdown.content, /\\\[图片\\\]/);
  assert.ok(requests[0].body.payload.markdown.content.endsWith('commentId=c2)'));
  await service.create({ ...input, mentions: ['m1'], content: '[伪链接](https://evil.test)\n# 伪标题\n<a href="bad">正文</a>' });
  const body = requests[1].body.payload.markdown.content;
  assert.ok(body.includes('\\[伪链接\\]\\(https://evil.test\\)'));
  assert.ok(body.includes('\n> \\# 伪标题'));
  assert.ok(!body.includes('<a href='));
});

test('long comment summaries fit the enterprise Markdown byte limit without truncating the deep link', async () => {
  const { service, input, db, requests } = await setup();
  await db.execute('UPDATE documents SET title=? WHERE id=?', ['长文档'.repeat(90), 'd1']);
  await service.create({ ...input, author: '作者'.repeat(50), content: '😀&中'.repeat(300), mentions: ['m1'], anchor: { type: 'prd', exact: '正文', heading: '验收章节'.repeat(50) } });
  const body = requests[0].body.payload.markdown.content;
  assert.ok(Buffer.byteLength(body, 'utf8') <= 2048);
  assert.ok(body.endsWith('[查看评论](http://example.test/prototype-preview.html?documentId=d1&tab=comment&commentId=c1)'));
});

test('other personal notifications retain their existing textcard payload', async () => {
  const { ctx, requests } = await setup();
  await ctx.sendPersonalWechatMessage('t1', ['wx-li'], { title: '文档更新', description: '正文', url: 'http://pm.test', btntxt: '查看预览台' });
  assert.equal(requests[0].body.payload.msgtype, 'textcard');
  assert.equal(requests[0].body.payload.textcard.url, 'http://pm.test');
  assert.equal(requests[0].body.payload.markdown, undefined);
});

test('direct application fallback also supports comment Markdown without changing recipient scope', async () => {
  const { ctx, db, service, input, requests } = await setup();
  await db.execute("DELETE FROM app_settings WHERE k LIKE 'sso_push_%'");
  await db.execute("INSERT INTO app_settings VALUES('wechat_agent_id','123','t1')");
  ctx.getWechatAccessToken = async tenant => { assert.equal(tenant, 't1'); return 'test-access'; };
  await service.create({ ...input, mentions: ['m1'] });
  assert.equal(requests[0].body.msgtype, 'markdown'); assert.equal(requests[0].body.agentid, 123);
  assert.equal(requests[0].body.touser, 'wx-li'); assert.equal(requests[0].body.textcard, undefined);
});

test('desktop WeCom comment links follow the original preview login flow without a browser-signature requirement', async () => {
  const { ctx } = await setup();
  const handler = ctx.app._router.stack.find(l => l.route && l.route.path === '/prototype-preview.html' && l.route.methods.get).route.stack.at(-1).handle;
  const res = { statusCode: 200, headers: {}, status(c) { this.statusCode = c; return this; }, setHeader(k, v) { this.headers[k] = v; }, type() { return this; }, send(value) { this.body = value; return this; } };
  await handler({ query: { documentId: 'd1', tab: 'comment', commentId: 'c1' }, headers: { host: 'pm.test', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) wxwork/4.1.0' } }, res);
  assert.equal(res.statusCode, 401);
  assert.ok(res.body.includes('localStorage'));
});
