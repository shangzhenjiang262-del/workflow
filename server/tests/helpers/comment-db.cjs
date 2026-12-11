"use strict";
const initSqlJs = require("sql.js");
let sqlPromise;
async function fixture(send = async () => ({ sent: true, channel: "sso" })) {
  const SQL = await (sqlPromise || (sqlPromise = initSqlJs()));
  const raw = new SQL.Database();
  raw.run(`CREATE TABLE documents (id TEXT, customer_id TEXT, title TEXT);
    INSERT INTO documents VALUES ('d1','t1','首页优化'),('d2','t2','其他租户');
    CREATE TABLE customers (id TEXT, parent_customer_id TEXT, name TEXT, account TEXT, sso_wx_uid TEXT, status TEXT);
    INSERT INTO customers VALUES ('t1','','主账号','owner','wx-owner','active'),
      ('m1','t1','小李','li','wx-li','active'),('m2','t1','小王','wang','','active'),
      ('off','t1','停用','off','wx-off','disabled'),('other','t2','外部','other','wx-other','active');
    CREATE TABLE doc_subscribers (id TEXT, document_id TEXT, customer_id TEXT, nickname TEXT, user_id TEXT);
    INSERT INTO doc_subscribers VALUES ('s1','d1','t1','小李','wx-li'),('s2','d1','t1','订阅人','wx-sub');
    CREATE TABLE prototype_comments (id TEXT PRIMARY KEY, document_id TEXT, customer_id TEXT,
      page_file TEXT, parent_id TEXT, author TEXT, content TEXT, creator_member_id TEXT,
      created_at TEXT, updated_at TEXT, anchor_json TEXT, mentions_json TEXT, notification_json TEXT, images_json MEDIUMTEXT);`);
  const db = { async execute(sql, args = []) {
    const stmt = raw.prepare(sql); stmt.bind(args);
    const rows = []; while (stmt.step()) rows.push(stmt.getAsObject()); stmt.free();
    return [rows];
  } };
  const { createCommentService } = require("../../comments");
  let seq = 0;
  const service = createCommentService({ db, send, uuid: () => `c${++seq}`, now: () => '2026-10-16T08:00:00.000Z' });
  const input = { documentId: 'd1', tenantId: 't1', memberId: 't1', author: '主账号', content: '请检查', previewUrl: 'http://example.test/prototype-preview.html?documentId=d1' };
  return { service, db, input };
}

module.exports = { fixture };
