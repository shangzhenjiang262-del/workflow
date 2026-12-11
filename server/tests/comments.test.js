"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("./helpers/comment-db.cjs");
const png = { name: '截图.png', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=' };

test('element anchors retain their mode through normalization and require a usable selector', () => {
  const { normalizeAnchor } = require('../comments');
  const region = { type: 'prototype', pageFile: '首页.html', x: 0.1, y: 0.2, width: 0.3, height: 0.1, selector: '#hero' };
  assert.equal(normalizeAnchor({ ...region, mode: 'element' }).mode, 'element');
  assert.equal(normalizeAnchor(region).mode, undefined, 'legacy regions keep their original geometry');
  for (const selector of ['', ' ', 'a'.repeat(1001)]) {
    assert.throws(() => normalizeAnchor({ ...region, mode: 'element', selector }), /元素定位/);
  }
});

test('image-only comments and replies persist images while old comments default to none', async () => {
  const { service, input, db } = await fixture();
  const created = await service.create({ ...input, content: '', images: [png] });
  assert.equal(created.content, '');
  assert.deepEqual(created.images, [png]);
  const reply = await service.create({ ...input, parentId: created.id, content: '看这张截图', images: [png] });
  assert.deepEqual(reply.images, [png]);
  await db.execute("INSERT INTO prototype_comments (id,document_id,customer_id,content,created_at) VALUES ('old','d1','t1','旧评论','2020')");
  const rows = await service.list('d1', 't1', 't1');
  assert.deepEqual(rows.find(row => row.id === created.id).images, [png]);
  assert.deepEqual(rows.find(row => row.id === 'old').images, []);
});

test('invalid images, excess image count and oversized images are rejected before saving', async () => {
  const { service, input } = await fixture();
  const invalid = [
    'bad', [null], [{ name: 'bad', dataUrl: 'https://example.test/image.png' }],
    [{ dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+' }],
    [{ dataUrl: 'data:image/png;base64,aGVsbG8=' }],
    [{ dataUrl: 'data:image/jpeg;base64,' + png.dataUrl.split(',')[1] }],
    [{ dataUrl: png.dataUrl + 'garbage' }],
    Array(5).fill(png),
    [{ dataUrl: 'data:image/png;base64,' + Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(2 * 1024 * 1024)]).toString('base64') }]
  ];
  for (const images of invalid) await assert.rejects(service.create({ ...input, images }), /图片/);
  await assert.rejects(service.create({ ...input, content: ' ', images: [] }), /评论内容/);
  assert.equal((await service.list('d1', 't1', 't1')).length, 0);
});

test('image column migration preserves existing comments and can run again on restart', async () => {
  const { service, input, db } = await fixture();
  await service.create(input);
  await db.execute('ALTER TABLE prototype_comments DROP COLUMN images_json');
  // SQLite is used for the fixture; MySQL reports duplicate columns with this code.
  const mysqlCompatibleDb = { async execute(...args) {
    try { return await db.execute(...args); }
    catch (error) { if (/duplicate column name/.test(error.message)) error.code = 'ER_DUP_FIELDNAME'; throw error; }
  } };
  const { migrateCommentColumns } = require('../comments');
  await migrateCommentColumns(mysqlCompatibleDb);
  await migrateCommentColumns(mysqlCompatibleDb);
  const old = (await service.list('d1', 't1', 't1'))[0];
  assert.equal(old.content, '请检查');assert.deepEqual(old.images, []);
  const created = await service.create({ ...input, images: [png] });
  assert.deepEqual(created.images, [png]);
});

test('prototype anchor persists and survives reading; old comments have no anchor', async () => {
  const { service, input, db } = await fixture();
  const anchor = { type: 'prototype', pageFile: '首页.html', x: 0.1, y: 0.2, width: 0.3, height: 0.1, label: '首页', selector: '#hero', text: '欢迎' };
  await service.create({ ...input, pageFile: '首页.html', anchor });
  await db.execute("INSERT INTO prototype_comments (id,document_id,customer_id,content,created_at) VALUES ('old','d1','t1','旧评论','2020')");
  const rows = await service.list('d1', 't1', 't1');
  assert.equal(rows.find(c => c.id === 'c1').anchor.x, 0.1);
  assert.equal(rows.find(c => c.id === 'c1').anchor.pageFile, '首页.html');
  assert.equal(rows.find(c => c.id === 'old').anchor, null);
  assert.equal(rows.find(c => c.id === 'c1').is_own, true);
});
test('mentions resolve only approved recipients, deduplicate user IDs and send a comment deep link', async () => {
  let delivered;
  const { service, input } = await fixture(async (tenant, users, card) => { delivered = { tenant, users, card }; return { sent: true, channel: 'sso' }; });
  const result = await service.create({ ...input, content: '@小李 @订阅人 请检查', mentions: ['m1','m1','subscriber:s2'] });
  assert.deepEqual(delivered.users, ['wx-li','wx-sub']);
  assert.equal(delivered.tenant, 't1');
  assert.equal(delivered.card.url, 'http://example.test/prototype-preview.html?documentId=d1&tab=comment&commentId=c1');
  assert.equal(result.notification.status, 'sent');
  assert.equal(result.mentions.length, 2);
  assert.ok(delivered.card.description.includes('请检查'));
});
test('notify failure and unbound members never lose an already saved comment', async () => {
  const { service, input } = await fixture(async () => { throw new Error('通道不可用'); });
  const result = await service.create({ ...input, content: '@小李 @小王 请检查', mentions: ['m1','m2'] });
  assert.equal(result.notification.status, 'failed');
  assert.deepEqual(result.notification.unbound, ['小王']);
  const saved = (await service.list('d1','t1','t1'))[0];
  assert.equal(saved.content, '@小李 @小王 请检查');
  assert.equal(saved.notification.status, 'failed');
});
test('unknown, disabled and other tenant recipients are rejected before saving or sending', async () => {
  const { service, input } = await fixture(() => { assert.fail('must not send'); });
  for (const id of ['other','off','invented','wx-other|@all']) {
    await assert.rejects(service.create({ ...input, mentions: [id] }), /成员/);
  }
  assert.equal((await service.list('d1','t1','t1')).length, 0);
});
test('documents and reply parents are checked within the same tenant and document', async () => {
  const { service, input } = await fixture();
  await assert.rejects(service.list('d2','t1','t1'), /文档/);
  await assert.rejects(service.create({ ...input, documentId: 'd2' }), /文档/);
  await assert.rejects(service.create({ ...input, parentId: 'missing' }), /评论/);
  await service.create({ ...input, anchor: { type: 'prd', exact: '需求正文', prefix: '前文', suffix: '后文', start: 5, heading: '背景' } });
  const reply = await service.create({ ...input, parentId: 'c1', content: '收到' });
  assert.equal(reply.anchor.exact, '需求正文');
  assert.equal(reply.parent_id, 'c1');
});
test('malformed anchors and oversized content are rejected', async () => {
  const { service, input } = await fixture();
  for (const anchor of [ { type: 'prototype', pageFile:'../secret', x:0, y:0, width:1, height:1 }, { type:'prototype', pageFile:'a.html', x:-1, y:0, width:1, height:1 }, {type:'prd', exact:''}, {type:'other'} ]) {
    await assert.rejects(service.create({ ...input, anchor }), /定位/);
  }
  await assert.rejects(service.create({ ...input, content: '字'.repeat(2001) }), /2000/);
});
test('an unconfigured personal channel reports failure without losing the comment', async () => {
  const { service, input } = await fixture(async () => ({sent:false,reason:'no-channel'}));
  const result=await service.create({...input,mentions:['m1']});
  assert.equal(result.notification.status,'failed');
  assert.equal((await service.list('d1','t1','t1')).length,1);
});
test('unbound-only mentions never call the personal message channel', async () => {
  const { service, input } = await fixture(async () => {assert.fail('unbound member must not be sent');});
  const result=await service.create({...input,mentions:['m2']});
  assert.equal(result.notification.status,'unbound');assert.deepEqual(result.notification.unbound,['小王']);
});
test('comment text is escaped in the outgoing enterprise message', async () => {
  let card;
  const { service, input } = await fixture(async (_,__,value) => {card=value;return {sent:true};});
  await service.create({...input,author:'<b>作者</b>',content:'<a href="bad">正文</a>',mentions:['m1']});
  assert.ok(card.description.includes('&lt;b&gt;作者&lt;/b&gt;'));
  assert.ok(!card.description.includes('<a href'));
});
test('message origins preserve explicit settings and reject other hosts or HTTPS downgrade', () => {
  const { commentPreviewOrigin }=require('../comments');
  assert.equal(commentPreviewOrigin('http://pm.test:3765','http://pm.test:5173',false),'http://pm.test:5173');
  assert.equal(commentPreviewOrigin('http://pm.test:3765','http://pm.test:5173',true),'http://pm.test:3765');
  assert.equal(commentPreviewOrigin('https://pm.test','https://other.test',false),'https://pm.test');
  assert.equal(commentPreviewOrigin('https://pm.test','http://pm.test',false),'https://pm.test');
});
