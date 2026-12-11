"use strict";

function problem(message, status = 400) {
  const error = new Error(message); error.status = status; throw error;
}
function parseJson(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}
function shape(row, memberId) {
  const { anchor_json, mentions_json, notification_json, images_json, customer_id, ...comment } = row;
  return { ...comment, anchor: parseJson(anchor_json, null), mentions: parseJson(mentions_json, []),
    images: parseJson(images_json, []),
    notification: parseJson(notification_json, { status: 'none', unbound: [] }),
    is_own: !!memberId && row.creator_member_id === memberId };
}
function normalizeImages(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) problem('评论图片格式无效');
  if (value.length > 4) problem('每条评论最多 4 张图片');
  return value.map(image => {
    const match = image && typeof image.dataUrl === 'string' && image.dataUrl.match(/^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) problem('仅支持 PNG、JPEG、GIF、WebP 图片');
    if (match[2].length > Math.ceil(2 * 1024 * 1024 / 3) * 4) problem('单张图片不能超过 2MB');
    const data = Buffer.from(match[2], 'base64');
    if (!data.length || data.toString('base64') !== match[2]) problem('图片数据无效');
    if (data.length > 2 * 1024 * 1024) problem('单张图片不能超过 2MB');
    const type = match[1];
    const valid = type === 'png' ? data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : type === 'jpeg' ? data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
      : type === 'gif' ? /^GIF8[79]a$/.test(data.subarray(0,6).toString('ascii'))
      : data.subarray(0,4).toString('ascii') === 'RIFF' && data.subarray(8,12).toString('ascii') === 'WEBP';
    if (!valid) problem('图片数据与文件类型不匹配');
    return { name: String(image.name || '图片').slice(0,100), dataUrl: image.dataUrl };
  });
}
function normalizeAnchor(value) {
  if (value == null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) problem('评论定位格式无效');
  if (value.type === 'prd') {
    const exact = String(value.exact || '');
    if (!exact.trim() || exact.length > 2000) problem('PRD 定位需选择 1–2000 字正文');
    return { type: 'prd', exact, prefix: String(value.prefix || '').slice(-80), suffix: String(value.suffix || '').slice(0, 80),
      start: Number.isInteger(value.start) && value.start >= 0 ? value.start : 0,
      occurrences: Number.isInteger(value.occurrences) && value.occurrences > 0 ? Math.min(value.occurrences, 100000) : 1,
      heading: String(value.heading || '').slice(0, 200) };
  }
  if (value.type === 'prototype') {
    const file = String(value.pageFile || '').trim();
    if (!file || /[\\/]/.test(file) || !/\.html?$/i.test(file) || file.length > 255) problem('原型定位页面无效');
    const rect = ['x','y','width','height'].map(key => value[key]);
    if (rect.some(n => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1) || !rect[2] || !rect[3] || rect[0] + rect[2] > 1.001 || rect[1] + rect[3] > 1.001) problem('原型定位区域无效');
    const element = value.mode === 'element';
    if (element && (typeof value.selector !== 'string' || !value.selector.trim() || value.selector.length > 1000)) problem('元素定位选择器无效');
    return { type: 'prototype', ...(element ? { mode: 'element' } : {}), pageFile: file, x: rect[0], y: rect[1], width: rect[2], height: rect[3],
      selector: String(value.selector || '').slice(0, 1000), text: String(value.text || '').slice(0, 300), label: String(value.label || file).slice(0, 200) };
  }
  problem('不支持的评论定位类型');
}
async function migrateCommentColumns(db) {
  for (const column of ['anchor_json', 'mentions_json', 'notification_json', 'images_json']) {
    try { await db.execute(`ALTER TABLE prototype_comments ADD COLUMN ${column} ${column === 'images_json' ? 'MEDIUMTEXT' : 'TEXT'} NULL`); }
    catch (error) { if (error.code !== 'ER_DUP_FIELDNAME') throw error; }
  }
}
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
}
function commentMarkdown(author, content, title, location, url) {
  const plain = text => String(text).replace(/[\\\x60*_\[\]()#]/g, '\\$&')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const quote = text => String(text).split(/\r\n|\r|\n/).map(line => '> ' + plain(line)).join('\n');
  const link = '[查看评论](' + url.replace(/\(/g, '%28').replace(/\)/g, '%29') + ')';
  let body = '## 有人在评论中 @ 了你\n' + [author + '：' + (content || '[图片]'), title, location].map(quote).join('\n');
  const budget = 2048 - Buffer.byteLength('\n' + link, 'utf8');
  if (budget < Buffer.byteLength('## 有人在评论中 @ 了你\n', 'utf8')) throw new Error('评论链接过长');
  if (Buffer.byteLength(body, 'utf8') > budget) {
    let clipped = '', size = 0;
    for (const char of body) {
      const next = Buffer.byteLength(char, 'utf8');
      if (size + next > budget - 3) break;
      clipped += char; size += next;
    }
    body = clipped.replace(/\\+$/, '') + '…';
  }
  return body + '\n' + link;
}
function commentPreviewOrigin(fallback, browserOrigin, explicitlyConfigured) {
  if (explicitlyConfigured) return fallback;
  try {
    const expected = new URL(fallback), browser = new URL(browserOrigin);
    // Vite changes Host to the API port. Preserve the browser port only on the same trusted host/scheme.
    if (/^https?:$/.test(browser.protocol) && browser.hostname === expected.hostname && browser.protocol === expected.protocol) return browser.origin;
  } catch {}
  return fallback;
}
function createCommentService({ db, send, uuid, now }) {
  async function document(documentId, tenantId) {
    const [rows] = await db.execute('SELECT id, title FROM documents WHERE id = ? AND customer_id = ?', [documentId, tenantId]);
    if (!rows.length) problem('文档不存在或无权访问', 404);
    return rows[0];
  }
  async function members(documentId, tenantId) {
    await document(documentId, tenantId);
    const [team] = await db.execute("SELECT id, name, account, sso_wx_uid FROM customers WHERE (id = ? OR parent_customer_id = ?) AND status = 'active'", [tenantId, tenantId]);
    const result = team.map(row => ({ id: row.id, name: row.name || row.account, account: row.account, userId: row.sso_wx_uid || '', source: 'team' }));
    const known = new Set(result.map(r => r.userId).filter(Boolean));
    const [subscribers] = await db.execute('SELECT id, nickname, user_id FROM doc_subscribers WHERE document_id = ? AND customer_id = ?', [documentId, tenantId]);
    subscribers.forEach(row => {
      if (row.user_id && !known.has(row.user_id)) {
        result.push({ id: 'subscriber:' + row.id, name: row.nickname || row.user_id, account: row.user_id, userId: row.user_id, source: 'subscriber' });
        known.add(row.user_id);
      }
    });
    // A malformed stored user ID must never expand touser into @all or extra recipients.
    return result.map(r => ({ ...r, userId: /^[A-Za-z0-9_.@-]{1,100}$/.test(r.userId) && r.userId !== '@all' ? r.userId : '', bound: !!r.userId && /^[A-Za-z0-9_.@-]{1,100}$/.test(r.userId) && r.userId !== '@all' }));
  }
  async function list(documentId, tenantId, memberId) {
    await document(documentId, tenantId);
    const [rows] = await db.execute('SELECT * FROM prototype_comments WHERE document_id = ? AND customer_id = ? ORDER BY created_at ASC', [documentId, tenantId]);
    return rows.map(row => shape(row, memberId));
  }
  async function create(input) {
    const { documentId, tenantId, memberId } = input;
    if (!documentId) problem('缺少 documentId');
    const doc = await document(documentId, tenantId);
    const content = String(input.content || '').trim();
    const images = normalizeImages(input.images);
    if (!content && !images.length) problem('评论内容不能为空');
    if (content.length > 2000) problem('评论内容不能超过 2000 字');
    let parentId = String(input.parentId || '').trim();
    let anchor = normalizeAnchor(input.anchor);
    let pageFile = String(input.pageFile || '').slice(0,255);
    if (parentId) {
      const [parents] = await db.execute('SELECT * FROM prototype_comments WHERE id = ? AND document_id = ? AND customer_id = ?', [parentId, documentId, tenantId]);
      if (!parents.length) problem('回复的评论不存在', 404);
      if (parents[0].parent_id) problem('请回复主评论');
      anchor = parseJson(parents[0].anchor_json, null);
      pageFile = parents[0].page_file;
    } else if (anchor) pageFile = anchor.type === 'prototype' ? anchor.pageFile : '';
    if (input.mentions != null && !Array.isArray(input.mentions)) problem('@ 成员格式无效');
    const ids = [...new Set(input.mentions || [])];
    if (ids.length > 20) problem('每条评论最多 @ 20 位成员');
    const available = ids.length ? await members(documentId, tenantId) : [];
    const mentions = ids.map(id => {
      const member = available.find(m => m.id === id);
      if (!member) problem('@ 成员不存在、已停用或不属于当前租户');
      return member;
    });
    const unbound = mentions.filter(m => !m.bound).map(m => m.name);
    const users = [...new Set(mentions.filter(m => m.bound).map(m => m.userId))];
    const notification = { status: users.length ? 'pending' : mentions.length ? 'unbound' : 'none', unbound };
    const row = { id: uuid(), document_id: documentId, customer_id: tenantId, page_file: pageFile, parent_id: parentId,
      author: String(input.author || '匿名').trim().slice(0, 100), content, creator_member_id: memberId || '', created_at: now(), updated_at: now(),
      anchor_json: anchor ? JSON.stringify(anchor) : null, mentions_json: JSON.stringify(mentions), notification_json: JSON.stringify(notification),
      images_json: images.length ? JSON.stringify(images) : null };
    const columns = Object.keys(row);
    await db.execute(`INSERT INTO prototype_comments (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`, columns.map(key => row[key]));
    if (users.length) {
      try {
        const url = new URL(input.previewUrl);
        url.searchParams.set('tab', 'comment'); url.searchParams.set('commentId', row.id);
        const location = anchor ? (anchor.type === 'prd' ? 'PRD · ' + (anchor.heading || anchor.exact.slice(0,40)) : '原型 · ' + anchor.label) : '文档讨论';
        const result = await send(tenantId, users, { title: '有人在评论中 @ 了你',
          description: escapeHtml(row.author) + '：' + escapeHtml(content.slice(0,300) || '[图片]') + '<br>' + escapeHtml(doc.title) + '<br>' + escapeHtml(location),
          markdown: commentMarkdown(row.author, content.slice(0,300), doc.title, location, url.href),
          url: url.href, btntxt: '查看评论' });
        notification.status = result && result.sent ? 'sent' : 'failed';
        if (!result || !result.sent) notification.reason = '企微通知通道尚未配置';
      } catch { notification.status = 'failed'; notification.reason = '企微通知发送失败，请检查通知配置'; }
      row.notification_json = JSON.stringify(notification);
      // The comment is already committed. A status-write failure must not invite a duplicate post.
      try { await db.execute('UPDATE prototype_comments SET notification_json = ? WHERE id = ? AND customer_id = ?', [row.notification_json, row.id, tenantId]); }
      catch (error) { console.error('[comments] notification status persistence failed:', error.code || 'database-error'); }
    }
    return shape(row, memberId);
  }
  return { list, create, members };
}
module.exports = { createCommentService, migrateCommentColumns, normalizeAnchor, commentPreviewOrigin };
