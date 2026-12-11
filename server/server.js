"use strict";

require("dotenv").config();

var path = require("path");
var fs = require("fs");
var os = require("os");
var crypto = require("crypto");
var express = require("express");
var multer = require("multer");
var AdmZip = require("adm-zip");
var mysql = require("mysql2/promise");
var permCatalog = require("./permissions/catalog");
var commentsModule = require("./comments");
var aiLlmCrypto = require("./aiLlmCrypto");
var aiLlmTools = require("./aiLlmTools");
var aiLlmAgent = require("./aiLlmAgent");

var https = require("https");
var http = require("http");
var child_process = require("child_process");

var PROJECT_ROOT = path.join(__dirname, "..");
var WEB_ROOT = path.join(PROJECT_ROOT, "web");
var FRONTEND_DIST = path.join(PROJECT_ROOT, "frontend", "dist");
var PRD_ROOT = path.join(PROJECT_ROOT, "prd");
var KB_ROOT = path.join(PROJECT_ROOT, "knowledge");
var REFERENCE_ROOT = path.join(PROJECT_ROOT, "reference");
var PORT = Number(process.env.PORT) || 3765;
var HOST = String(process.env.HOST || "0.0.0.0").trim() || "0.0.0.0";

var DB_HOST = String(process.env.DB_HOST || "127.0.0.1").trim();
var DB_PORT = Number(process.env.DB_PORT) || 3306;
var DB_USER = String(process.env.DB_USER || "root").trim();
var DB_PASS = String(process.env.DB_PASS || "").trim();
var DB_NAME = String(process.env.DB_NAME || "pm_workspace").trim();

/* ========== 三类对象状态白名单 + 状态机 ========== */
var REQ_STATUS_VALUES = ["已接受", "规划中", "已纳入需求版本规划", "需求设计中", "进入开发", "已上线", "暂时挂起", "其他方式已解决", "已拒绝"];
var REQ_TERMINAL = { "已上线": true, "其他方式已解决": true, "已拒绝": true };
var REQ_PAUSED = { "暂时挂起": true };
var REQ_DEFAULT = "已接受";

var DOC_STATUS_VALUES = ["草稿", "已完成", "已上线"];
var DOC_TERMINAL = { "已上线": true };
var DOC_DEFAULT = "草稿";

var ITER_STATUS_VALUES = ["规划中", "设计中", "排期中", "开发中", "测试中", "已上线"];
var ITER_DEFAULT = "规划中";

function normalizeReqStatus(s) {
  var v = (s == null ? "" : String(s)).trim();
  return REQ_STATUS_VALUES.indexOf(v) === -1 ? REQ_DEFAULT : v;
}
function normalizeDocStatus(s) {
  var v = (s == null ? "" : String(s)).trim();
  return DOC_STATUS_VALUES.indexOf(v) === -1 ? DOC_DEFAULT : v;
}
function normalizeIterStatus(s) {
  var v = (s == null ? "" : String(s)).trim();
  return ITER_STATUS_VALUES.indexOf(v) === -1 ? ITER_DEFAULT : v;
}

/** 文档转移合法性。opts.fromCascade=true 时允许写入"已上线"（迭代级联通道）。返回 null 合法，否则返回错误信息。 */
function checkDocStatusTransition(prev, next, opts) {
  var p = normalizeDocStatus(prev);
  var n = normalizeDocStatus(next);
  if (p === n) return null;
  if (DOC_TERMINAL[p]) return "文档「已上线」为终态，禁止再变更状态";
  if (n === "已上线" && !(opts && opts.fromCascade)) return "文档「已上线」仅由迭代级联触发，禁止手工设置";
  if (p === "已完成" && n === "草稿") return "文档已完成后不可回到草稿";
  if (p === "草稿" && n === "已上线" && !(opts && opts.fromCascade)) return "文档需先「已完成」再由迭代联动「已上线」";
  return null;
}

/** 需求转移合法性。opts.fromCascade=true 时允许写入"已上线"。 */
function checkReqStatusTransition(prev, next, opts) {
  var p = normalizeReqStatus(prev);
  var n = normalizeReqStatus(next);
  if (p === n) return null;
  if (REQ_TERMINAL[p]) return "需求「" + p + "」为终态，禁止再变更状态";
  if (n === "已上线" && !(opts && opts.fromCascade)) return "需求「已上线」仅由文档/迭代级联触发，禁止手工设置";
  return null;
}

/** 校验"加入文档"的需求是否处于可关联状态。 */
function checkReqAttachable(status) {
  var s = normalizeReqStatus(status);
  if (REQ_TERMINAL[s]) return "需求处于终态「" + s + "」，不可关联到文档";
  if (REQ_PAUSED[s]) return "需求处于「暂时挂起」，请先恢复后再关联";
  return null;
}

function getLanIPv4Addresses() {
  var nets = os.networkInterfaces();
  var addrs = [];
  var seen = {};
  Object.keys(nets).forEach(function (name) {
    (nets[name] || []).forEach(function (ni) {
      if (!ni) return;
      var fam = ni.family;
      if (fam !== "IPv4" && fam !== 4) return;
      if (ni.internal) return;
      var ip = String(ni.address || "").trim();
      if (!ip || ip === "127.0.0.1" || seen[ip]) return;
      seen[ip] = true;
      addrs.push(ip);
    });
  });
  return addrs;
}

/** 从 HTTP 请求推断对外访问根地址（含端口） */
function getRequestServerOrigin(req) {
  if (!req) return "";
  var proto = String(req.headers["x-forwarded-proto"] || (req.socket && req.socket.encrypted ? "https" : "http") || "http")
    .split(",")[0]
    .trim();
  var host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (!host) return "";
  return (proto + "://" + host).replace(/\/$/, "");
}

/**
 * 通知/外链用的工作台根地址（非 127.0.0.1，便于局域网与企微打开预览台）
 * 优先级：请求 Host > PM_PUBLIC_ORIGIN 环境变量 > app_settings.public_server_origin > 本机局域网 IP > 127.0.0.1
 */
async function resolvePublicServerOrigin(req) {
  var fromReq = getRequestServerOrigin(req);
  if (fromReq && !/^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(fromReq) && !/^https?:\/\/localhost(:\d+)?$/i.test(fromReq)) {
    return fromReq;
  }
  var fromEnv = String(process.env.PM_PUBLIC_ORIGIN || process.env.PM_PREVIEW_BASE_URL || "")
    .trim()
    .replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  try {
    var fromDb = await getAppSettingValue("public_server_origin");
    if (fromDb) return String(fromDb).trim().replace(/\/$/, "");
  } catch (e) {}
  var lan = getLanIPv4Addresses();
  if (lan.length) return "http://" + lan[0] + ":" + PORT;
  return "http://127.0.0.1:" + PORT;
}

function buildPrototypePreviewAbsoluteUrl(documentId, origin) {
  var base = String(origin || "").replace(/\/$/, "") || "http://127.0.0.1:" + PORT;
  return base + "/prototype-preview.html?documentId=" + encodeURIComponent(String(documentId || "").trim());
}

// 预览台对外访问源：用于推送卡片「查看预览台」等给用户点击的链接。
// 优先 PM_PREVIEW_ORIGIN 环境变量 / preview_origin 全局配置（指向新前端，如 Vite 的 :5173），
// 未配置时回退到 resolvePublicServerOrigin（服务自身源）。与 public_server_origin 解耦，互不影响。
async function resolvePreviewOrigin(req, customerId) {
  var fromEnv = String(process.env.PM_PREVIEW_ORIGIN || "").trim().replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  try {
    // 先按租户读（启动迁移会把全局配置归并到主账号，故 preview_origin 实际是 per-tenant），再回退全局
    var v = await getAppSettingValue("preview_origin", customerId);
    if (!v) v = await getAppSettingValue("preview_origin", "");
    if (v) return String(v).trim().replace(/\/$/, "");
  } catch (e) {}
  return await resolvePublicServerOrigin(req);
}

var app = express();
app.set("etag", false);
app.use(function (req, res, next) {
  res.header("Access-Control-Allow-Origin", req.headers.origin || "*");
  res.header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type,Authorization");
  res.header("Access-Control-Allow-Credentials", "true");
  if (req.method === "OPTIONS") { res.sendStatus(204); return; }
  next();
});
app.use("/api", function (req, res, next) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});
app.use(express.json({ limit: "12mb" }));

var pool = null;

function isReadonlyFlagValue(value) {
  var s = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  return s === "1" || s === "true" || s === "yes" || s === "on";
}

function requestInReadonlyMode(req) {
  var q = (req && req.query) || {};
  var b = (req && req.body) || {};
  var h = (req && req.headers) || {};
  return (
    isReadonlyFlagValue(q.readonly) ||
    isReadonlyFlagValue(b.readonly) ||
    isReadonlyFlagValue(h["x-pm-readonly"]) ||
    isReadonlyFlagValue(h["x-readonly-mode"])
  );
}

function rejectReadonlyWrite(req, res) {
  if (!requestInReadonlyMode(req)) return false;
  res.status(403).json({ error: "只读分享模式下禁止写入操作" });
  return true;
}

function getMemberGrantedList(req) {
  if (req.accountKind !== ACCOUNT_KIND_SUB) return null;
  var p = req.memberPermissions;
  if (p && Array.isArray(p.granted)) return p.granted;
  return permCatalog.parsePermissionsPayload(p).granted;
}

function hasMemberPermission(req, permId) {
  if (req.accountKind !== ACCOUNT_KIND_SUB) return true;
  return permCatalog.hasGranted(getMemberGrantedList(req), permId);
}

function enforceMemberPermission(req, res, next) {
  if (req.accountKind !== ACCOUNT_KIND_SUB) {
    next();
    return;
  }
  var granted = getMemberGrantedList(req);
  var pathOnly = String(req.path || req.url || "").split("?")[0];
  var check = permCatalog.checkRoutePermission(granted, req.method, pathOnly);
  if (!check.allowed) {
    res.status(403).json({ error: check.message || "无权限访问此功能" });
    return;
  }
  next();
}

function assertWritableMember(req, res) {
  return false;
}

function rejectReadonlyOrMemberWrite(req, res) {
  if (rejectReadonlyWrite(req, res)) return true;
  if (assertWritableMember(req, res)) return true;
  return false;
}

function isoNow() {
  return new Date().toISOString();
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (ch) {
    var r = (Math.random() * 16) | 0;
    var v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function saveDb() {
}

var __wechatTokenCache = new Map();

async function getAppSettingValue(key, customerId) {
  if (!pool) return "";
  try {
    var cid = customerId !== undefined ? String(customerId || "") : "";
    var [rows] = await pool.execute("SELECT v FROM app_settings WHERE k = ? AND customer_id = ?", [key, cid]);
    if (rows.length) return String(rows[0].v || "");
  } catch (e) {}
  return "";
}

async function setAppSettingValue(key, value, customerId) {
  if (!pool) return;
  var cid = String(customerId || "");
  await pool.execute("REPLACE INTO app_settings (k, v, customer_id) VALUES (?, ?, ?)", [key, String(value == null ? "" : value), cid]);
}

async function getDocumentCustomerId(documentId) {
  if (!pool || !documentId) return "";
  try {
    var [rows] = await pool.execute("SELECT customer_id FROM documents WHERE id = ?", [documentId]);
    if (rows.length) return String(rows[0].customer_id || "");
  } catch (e) {}
  return "";
}

// 系统 CA 库（含企业代理的 MITM 根证书）；仅在走代理时附加，用于信任代理重签的证书。
var __SYSTEM_CA = (function () {
  var candidates = ["/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt"];
  for (var i = 0; i < candidates.length; i++) {
    try { if (fs.existsSync(candidates[i])) return fs.readFileSync(candidates[i]); } catch (e) {}
  }
  return undefined;
})();

// 判断某主机的出站是否需要走 HTTP 代理：读 https_proxy/HTTPS_PROXY/all_proxy，回环与内网直连。
function __getOutboundProxy(hostname) {
  var proxy = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.all_proxy || process.env.ALL_PROXY || "";
  if (!proxy) return "";
  var host = String(hostname || "").toLowerCase();
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1") return "";
  // 内网 IP 直连（与典型 no_proxy 内网段一致）
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host)) return "";
  var noProxy = String(process.env.no_proxy || process.env.NO_PROXY || "");
  var items = noProxy.split(",").map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (it === "*") return "";
    if (it.indexOf("/") !== -1) continue; // CIDR 段已在上面按内网前缀处理
    var bare = it.replace(/^\./, "");
    if (host === bare || host === it || ("." + host).endsWith("." + bare)) return "";
  }
  return proxy;
}

// 经 HTTP 代理的 CONNECT 隧道建立到目标的 socket。
function __connectViaProxy(proxyUrl, targetHost, targetPort) {
  return new Promise(function (resolve, reject) {
    var p;
    try { p = new URL(proxyUrl); } catch (e) { return reject(e); }
    var headers = {};
    if (p.username) {
      headers["Proxy-Authorization"] = "Basic " + Buffer.from(decodeURIComponent(p.username) + ":" + decodeURIComponent(p.password)).toString("base64");
    }
    var creq = http.request({
      host: p.hostname,
      port: Number(p.port) || 80,
      method: "CONNECT",
      path: targetHost + ":" + targetPort,
      headers: headers,
      timeout: 15000,
    });
    creq.on("connect", function (res, socket) {
      if (res.statusCode !== 200) { socket.destroy(); return reject(new Error("代理 CONNECT 失败: " + res.statusCode)); }
      resolve(socket);
    });
    creq.on("error", reject);
    creq.on("timeout", function () { creq.destroy(new Error("代理 CONNECT 超时")); });
    creq.end();
  });
}

// 发起 HTTPS 请求。本机出网若配置了 HTTP 代理（且目标非回环/内网），自动经代理 CONNECT 隧道 +
// 信任系统 CA（应对代理 TLS 拦截）；否则直连。兼容需要代理的开发机与可直连的生产环境。
function httpsRequest(url, options, postData) {
  return new Promise(function (resolve, reject) {
    var u;
    try { u = new URL(url); } catch (e) { return reject(e); }
    var proxy = (u.protocol === "https:") ? __getOutboundProxy(u.hostname) : "";
    var opts = Object.assign({}, options);
    if (proxy && __SYSTEM_CA && !opts.ca) opts.ca = __SYSTEM_CA;

    function fire(socket) {
      if (socket) { opts.socket = socket; opts.agent = false; }
      var req = https.request(url, opts, function (res) {
        var chunks = [];
        res.on("data", function (c) { chunks.push(c); });
        res.on("end", function () {
          try {
            var body = Buffer.concat(chunks).toString("utf8");
            resolve({ statusCode: res.statusCode, body: body });
          } catch (e) { reject(e); }
        });
      });
      req.on("error", reject);
      req.setTimeout(15000, function () { req.destroy(new Error("请求超时")); });
      if (postData) req.write(postData);
      req.end();
    }

    if (proxy) {
      __connectViaProxy(proxy, u.hostname, Number(u.port) || 443).then(fire).catch(reject);
    } else {
      fire(null);
    }
  });
}

async function getWechatAccessToken(customerId) {
  var cid = String(customerId || "");
  var now = Date.now();
  var cached = __wechatTokenCache.get(cid);
  if (cached && cached.token && cached.expiresAt > now) {
    return cached.token;
  }
  var corpId = await getAppSettingValue("wechat_corp_id", cid);
  var secret = await getAppSettingValue("wechat_secret", cid);
  if (!corpId || !secret) throw new Error("企微 corpId 或 secret 未配置");
  var url = "https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=" + encodeURIComponent(corpId) + "&corpsecret=" + encodeURIComponent(secret);
  var resp = await httpsRequest(url, { method: "GET" });
  var j = JSON.parse(resp.body);
  if (j.errcode && j.errcode !== 0) throw new Error("企微 token 获取失败: " + (j.errmsg || j.errcode));
  __wechatTokenCache.set(cid, { token: j.access_token, expiresAt: now + (j.expires_in - 300) * 1000 });
  return j.access_token;
}

// 企业小西 SSO openapi 推送基址（域名，不含 /openapi 前缀）。S2S 调用强制 HMAC 签名。
var SSO_OPENAPI_ORIGIN = String(process.env.SSO_OPENAPI_ORIGIN || "https://sso.xiaoxitech.com").replace(/\/+$/, "");

// 通过企业小西 SSO openapi 推送企微消息（/openapi/msg/send 封装，payload 无需 agentid）。
// 签名：canonical = lower(method "\n" path "\n" project "\n" timestamp)；X-Signature = lower_hex(HMAC-SHA256(apiSecret, canonical))。
async function ssoOpenapiMsgSend(project, apiSecret, wechatPayload) {
  var method = "POST";
  var fullPath = "/openapi/msg/send"; // 参与签名的完整路径（含 /openapi 前缀、不带域名和 query）
  var ts = String(Math.floor(Date.now() / 1000));
  var canonical = (method + "\n" + fullPath + "\n" + String(project) + "\n" + ts).toLowerCase();
  var signature = crypto.createHmac("sha256", String(apiSecret)).update(canonical, "utf8").digest("hex").toLowerCase();
  var url = SSO_OPENAPI_ORIGIN + fullPath;
  var body = JSON.stringify({ project: String(project), payload: wechatPayload });
  var resp = await httpsRequest(url, {
    method: method,
    headers: { "Content-Type": "application/json", "X-Timestamp": ts, "X-Signature": signature },
  }, body);
  var j = {};
  try { j = JSON.parse(resp.body); } catch (e) {}
  // HTTP 状态恒 200，成功/失败看返回体 code：1 成功 / 0 失败。
  if (j.code !== 1) {
    throw new Error("SSO openapi 推送失败: " + (j.message || j.msg || resp.body || ("HTTP " + resp.statusCode)));
  }
  return j;
}

// 个人应用消息推送：SSO openapi 优先（无需 agentid），未配置则回退租户自建应用 agentid 直连。
// card: { title, description, url, btntxt, markdown? }；评论使用与需求空间一致的 Markdown 正文链接。
async function sendPersonalWechatMessage(customerId, userIds, card) {
  var cid = String(customerId || "");
  var users = (userIds || []).filter(Boolean);
  if (!users.length) return { sent: false, reason: "no-users" };
  var touser = users.join("|");
  var textcard = {
    title: card.title,
    description: card.description,
    url: card.url,
    btntxt: card.btntxt || "查看详情",
  };
  var payload = typeof card.markdown === "string" && card.markdown.trim()
    ? { touser: touser, msgtype: "markdown", markdown: { content: card.markdown } }
    : { touser: touser, msgtype: "textcard", textcard: textcard };

  // 通道一：企业小西 SSO openapi（优先，无需 agentid）
  var ssoProject = (await getAppSettingValue("sso_push_project", cid) || "").trim();
  var ssoSecret = (await getAppSettingValue("sso_push_secret", cid) || "").trim();
  if (ssoProject && ssoSecret) {
    await ssoOpenapiMsgSend(ssoProject, ssoSecret, payload);
    return { sent: true, channel: "sso" };
  }

  // 通道二：租户自建应用 agentid 直连（兜底）
  var agentId = (await getAppSettingValue("wechat_agent_id", cid) || "").trim();
  if (!agentId) return { sent: false, reason: "no-channel" };
  var token = await getWechatAccessToken(cid);
  var sendUrl = "https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=" + encodeURIComponent(token);
  var body = JSON.stringify(Object.assign({ agentid: Number(agentId) }, payload));
  var resp = await httpsRequest(sendUrl, { method: "POST", headers: { "Content-Type": "application/json" } }, body);
  var j = {};
  try { j = JSON.parse(resp.body); } catch (e) {}
  if (j.errcode && j.errcode !== 0) throw new Error(j.errmsg || String(j.errcode));
  return { sent: true, channel: "agentid" };
}

async function getDocTitleById(docId) {
  if (!pool || !docId) return "未知需求";
  try {
    var [rows] = await pool.execute("SELECT title FROM documents WHERE id = ?", [docId]);
    if (rows.length) return String(rows[0].title || "未知需求");
  } catch (e) {}
  return "未知需求";
}

// 取该文档订阅人中“关心 typeKeys 里任一类型”的企微 userId。
// typeKeys 为空/未传时不过滤（收全部类型，兼容旧行为）。
async function collectNotifyUserIds(documentId, typeKeys) {
  var map = {};
  var wanted = Array.isArray(typeKeys) ? typeKeys.filter(Boolean) : [];
  if (documentId && pool) {
    try {
      var [rows] = await pool.execute("SELECT user_id, notify_types FROM doc_subscribers WHERE document_id = ?", [documentId]);
      rows.forEach(function (r) {
        if (!r.user_id) return;
        if (wanted.length) {
          var subTypes = String(r.notify_types || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
          // 旧数据 notify_types 可能为空 → 视为订全部
          var subAll = !subTypes.length;
          var hit = subAll || wanted.some(function (t) { return subTypes.indexOf(t) !== -1; });
          if (!hit) return;
        }
        map[String(r.user_id)] = true;
      });
    } catch (e) {}
  }
  return Object.keys(map);
}

// 取文档级群机器人 webhook（不回退租户全局）
async function getDocWebhookUrl(documentId) {
  if (!documentId || !pool) return "";
  try {
    var [rows] = await pool.execute("SELECT webhook_url FROM doc_webhooks WHERE document_id = ?", [documentId]);
    if (rows.length) return String(rows[0].webhook_url || "").trim();
  } catch (e) {}
  return "";
}

var PRD_CHANGE_LIST_MAX = 6;

function truncateUtf8ByBytes(str, maxBytes) {
  var s = String(str || "");
  if (Buffer.byteLength(s, "utf8") <= maxBytes) return s;
  var ell = "\u2026";
  var ellBytes = Buffer.byteLength(ell, "utf8");
  var limit = Math.max(1, maxBytes - ellBytes);
  var seen = 0;
  var end = 0;
  for (var i = 0; i < s.length; i++) {
    var b = Buffer.byteLength(s.charAt(i), "utf8");
    if (seen + b > limit) break;
    seen += b;
    end = i + 1;
  }
  return s.slice(0, end) + ell;
}

function normalizeSectionBody(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function splitPrdMarkdownSections(md) {
  var sections = { __meta__: "" };
  var currentKey = "__meta__";
  var lines = String(md || "").split(/\r?\n/);
  var buf = [];
  var headingRe = /^#{2,4}\s+/;

  function flush() {
    var body = buf.join("\n");
    if (body || sections[currentKey] === "") {
      sections[currentKey] = (sections[currentKey] || "") + ((sections[currentKey] && body) ? "\n" : "") + body;
    }
    buf = [];
  }

  for (var i = 0; i < lines.length; i++) {
    if (headingRe.test(lines[i])) {
      flush();
      currentKey = lines[i].trim();
      if (sections[currentKey] === undefined) sections[currentKey] = "";
    } else {
      buf.push(lines[i]);
    }
  }
  flush();
  return sections;
}

function summarizePrdChapterChanges(oldMd, newMd) {
  var oldMap = splitPrdMarkdownSections(oldMd);
  var newMap = splitPrdMarkdownSections(newMd);
  var allKeys = {};
  Object.keys(oldMap).forEach(function (k) {
    if (k !== "__meta__") allKeys[k] = true;
  });
  Object.keys(newMap).forEach(function (k) {
    if (k !== "__meta__") allKeys[k] = true;
  });
  var added = [];
  var removed = [];
  var modified = [];
  Object.keys(allKeys).forEach(function (k) {
    var hasOld = Object.prototype.hasOwnProperty.call(oldMap, k);
    var hasNew = Object.prototype.hasOwnProperty.call(newMap, k);
    if (!hasOld && hasNew) added.push(k);
    else if (hasOld && !hasNew) removed.push(k);
    else if (hasOld && hasNew && normalizeSectionBody(oldMap[k]) !== normalizeSectionBody(newMap[k])) modified.push(k);
  });
  var metaChanged = normalizeSectionBody(oldMap.__meta__) !== normalizeSectionBody(newMap.__meta__);
  return {
    added: added,
    removed: removed,
    modified: modified,
    metaChanged: metaChanged,
    oldEmpty: !String(oldMd || "").trim(),
    newMap: newMap,
  };
}

function formatPrdSectionLabel(headingKey) {
  return String(headingKey).replace(/^#{2,4}\s+/, "\u00a7");
}

function formatPrdChangeList(labels, max) {
  if (!labels.length) return "";
  if (labels.length <= max) {
    return labels.map(formatPrdSectionLabel).join("\u3001");
  }
  return labels
    .slice(0, max)
    .map(formatPrdSectionLabel)
    .join("\u3001") + "\u7b49 " + labels.length + " \u9879";
}

function formatPrdChangeDetail(summary) {
  if (summary.oldEmpty) {
    var keys = Object.keys(summary.newMap || {}).filter(function (k) {
      return k !== "__meta__";
    });
    var n = keys.length;
    if (!n) return "\u521d\u7a3f\u53d1\u5e03";
    var sample = formatPrdChangeList(keys, 5);
    return "\u521d\u7a3f\u53d1\u5e03\uff08\u5171 " + n + " \u4e2a\u7ae0\u8282\uff09\uff1a" + sample;
  }
  var parts = [];
  if (summary.modified.length) {
    parts.push("\u53d8\u66f4\uff1a" + formatPrdChangeList(summary.modified, PRD_CHANGE_LIST_MAX));
  }
  if (summary.added.length) {
    parts.push("\u65b0\u589e\uff1a" + formatPrdChangeList(summary.added, PRD_CHANGE_LIST_MAX));
  }
  if (summary.removed.length) {
    parts.push("\u5220\u9664\uff1a" + formatPrdChangeList(summary.removed, PRD_CHANGE_LIST_MAX));
  }
  if (!parts.length) {
    if (summary.metaChanged) return "\u6587\u6863\u5934/\u5143\u6570\u636e\u6709\u8c03\u6574";
    return "\u65e0\u7ae0\u8282\u5185\u5bb9\u53d8\u66f4";
  }
  return parts.join("\uff1b");
}

function sendWechatWebhook(webhookUrl, title, desc, previewUrl) {
  if (!webhookUrl) return;
  var payload = JSON.stringify({
    msgtype: "markdown",
    markdown: {
      content: "### " + title + "\n" + desc.replace(/\n/g, "\n") + "\n[查看预览台](" + previewUrl + ")",
    },
  });
  httpsRequest(webhookUrl, { method: "POST", headers: { "Content-Type": "application/json" } }, payload)
    .then(function (resp) {
      try {
        var j = JSON.parse(resp.body);
        if (j.errcode && j.errcode !== 0) console.error("[Webhook] 发送失败:", j.errmsg || j.errcode);
      } catch (e) {}
    })
    .catch(function (e) {
      console.error("[Webhook] 错误:", e && e.message ? e.message : e);
    });
}

// ===== 文档更新通知子系统（时间窗合并）=====
// 订阅类型元数据：label 文案、落地预览台 tab、priority（多类型合并时选信息量最高的决定跳转）
var DOC_NOTIFY_TYPES = {
  prd: { label: "PRD 文档更新", tab: "prd", priority: 3 },
  annotation: { label: "原型批注更新", tab: "anno", priority: 2 },
  prototype: { label: "原型变动", tab: "list", priority: 1 },
};

// 合并队列：documentId -> { customerId, types:Map<typeKey,{label,items:Set,count}>, timer }
// 注意：队列在内存，进程重启会丢失未 flush 的待发通知 —— 通知场景可接受。
var __notifyQueue = new Map();

function notifyTimeStr() {
  var now = new Date();
  var pad = function (n) { return n < 10 ? "0" + n : String(n); };
  return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) + " " + pad(now.getHours()) + ":" + pad(now.getMinutes());
}

// 入队一条文档更新。同一文档在合并窗口内的多次更新会汇总成一条推送。
// typeKey: prd | prototype | annotation；updateTypeLabel: 卡片里展示的类型文案；detail: 本次变更详情。
async function enqueueDocNotification(documentId, typeKey, updateTypeLabel, detail) {
  try {
    if (!documentId) return;
    var docId = String(documentId);
    var tk = String(typeKey || "").trim();
    var meta = DOC_NOTIFY_TYPES[tk];
    if (!meta) { tk = "prd"; meta = DOC_NOTIFY_TYPES.prd; }
    var entry = __notifyQueue.get(docId);
    if (!entry) {
      var docCid = await getDocumentCustomerId(docId);
      var winMin = parseInt(await getAppSettingValue("notify_merge_window_min", docCid), 10);
      if (!(winMin > 0)) winMin = 10;
      entry = { customerId: docCid, types: new Map(), timer: null };
      __notifyQueue.set(docId, entry);
      // 首次事件后定时一次，窗口内后续事件只合并不重置定时器 → 保证 ≤window 内必发
      entry.timer = setTimeout(function () { flushDocNotification(docId); }, winMin * 60 * 1000);
      if (entry.timer && entry.timer.unref) entry.timer.unref();
    }
    var t = entry.types.get(tk);
    if (!t) { t = { label: updateTypeLabel || meta.label, items: new Set(), count: 0 }; entry.types.set(tk, t); }
    t.count++;
    var d = String(detail || "").trim();
    if (d) t.items.add(d);
  } catch (e) {
    console.error("[企微通知] 入队异常:", e && e.message ? e.message : e);
  }
}

// 合并窗口到期：组装合并后的卡片并发送（群机器人 webhook + 个人应用消息两通道）。
async function flushDocNotification(documentId) {
  var docId = String(documentId || "");
  var entry = __notifyQueue.get(docId);
  if (!entry) return;
  __notifyQueue.delete(docId);
  if (entry.timer) { try { clearTimeout(entry.timer); } catch (e) {} }
  try {
    var docCid = entry.customerId || await getDocumentCustomerId(docId);
    var title = await getDocTitleById(docId);
    var origin = await resolvePreviewOrigin(null, docCid);
    var typeKeys = Array.from(entry.types.keys());

    // 选 priority 最高的类型决定落地 tab，深链 ?tab= 直达变更处
    var jumpTab = "list";
    var bestPri = -1;
    typeKeys.forEach(function (tk) {
      var m = DOC_NOTIFY_TYPES[tk];
      if (m && m.priority > bestPri) { bestPri = m.priority; jumpTab = m.tab; }
    });
    var baseUrl = buildPrototypePreviewAbsoluteUrl(docId, origin);
    var previewUrl = baseUrl + (baseUrl.indexOf("?") !== -1 ? "&" : "?") + "tab=" + encodeURIComponent(jumpTab);

    // 组装合并详情：每类型一行，汇总本窗口内累计的变更条目
    var lines = [];
    typeKeys.forEach(function (tk) {
      var t = entry.types.get(tk);
      var label = (DOC_NOTIFY_TYPES[tk] && DOC_NOTIFY_TYPES[tk].label) || t.label || tk;
      var items = Array.from(t.items);
      var body = items.length ? items.join("；") : (t.count + " 次更新");
      lines.push(label + "：" + body);
    });
    var detailSafe = truncateUtf8ByBytes(lines.join("\n") || "-", 350);
    var desc = "更新详情：\n" + detailSafe + "\n更新时间：" + notifyTimeStr();
    desc = truncateUtf8ByBytes(desc, 512);
    var msgTitle = "需求「" + title + "」有更新";

    // 群消息：仅文档级 webhook，不回退租户全局
    var webhookUrl = await getDocWebhookUrl(docId);
    if (webhookUrl) {
      try { sendWechatWebhook(webhookUrl, msgTitle, desc, previewUrl); } catch (we) {}
    }

    // 个人应用消息：按本次涉及的类型过滤订阅人。SSO openapi 优先，agentid 兜底。
    var userIds = await collectNotifyUserIds(docId, typeKeys);
    if (userIds.length) {
      sendPersonalWechatMessage(docCid, userIds, {
        title: msgTitle,
        description: desc,
        url: previewUrl,
        btntxt: "查看预览台",
      })
        .then(function (r) {
          if (r && r.sent) console.log("[企微通知] 个人消息已发送，通道：" + r.channel + "，接收人数：" + userIds.length);
        })
        .catch(function (e) {
          console.error("[企微通知] 个人消息发送失败:", e && e.message ? e.message : e);
        });
    }
  } catch (e) {
    console.error("[企微通知] flush 异常:", e && e.message ? e.message : e);
  }
}

function safePrdName(name) {
  var s = String(name || "未命名需求文档")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) s = "未命名需求文档";
  s = s.replace(/[. ]+$/g, "");
  if (!s) s = "未命名需求文档";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s)) s += "_";
  return s.slice(0, 120);
}

/** 文档 UUID 取前 8 位 (去 -),用于兼容老格式 */
function prdDocShortId(documentId) {
  return String(documentId || "").replace(/-/g, "").slice(0, 8);
}

/** 新版文件夹名 = "D" + 稳定整数 short_id (不可改)。比如 D1 / D2 / D10。 */
function prdDocFolderName(shortId) {
  var n = Number(shortId);
  if (!n || isNaN(n) || n <= 0) return "";
  return "D" + String(n);
}

/** 旧版混合 slug (title + id8),仅在 short_id 还没就绪时兜底 / 反查时兼容 */
function prdFolderSlug(title, documentId) {
  var base = safePrdName(title);
  var id8 = prdDocShortId(documentId);
  if (!id8) return base;
  if (base.endsWith("-" + id8)) return base;
  return base + "-" + id8;
}

function metaLineValue(value, fallback) {
  var s = String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim();
  return s || fallback;
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function markdownTableValue(value) {
  return metaLineValue(value, "—").replace(/\|/g, "\\|");
}

function encodeUrlSegment(value) {
  return encodeURIComponent(String(value || "")).replace(/%2F/gi, "%252F");
}

function productLineNameMap(productLines) {
  var map = {};
  (productLines || []).forEach(function (pl) {
    map[String(pl.id)] = metaLineValue(pl.name, "未命名产品线");
  });
  return map;
}

function normalizeProductLineIds(value, fallback) {
  var raw = Array.isArray(value)
    ? value
    : String(value == null ? "" : value)
        .split(",")
        .map(function (x) {
          return x.trim();
        });
  var out = [];
  raw.forEach(function (id) {
    id = String(id || "").trim();
    if (id && out.indexOf(id) === -1) out.push(id);
  });
  if (!out.length && fallback) out.push(String(fallback));
  return out;
}

function docProductLineIds(doc) {
  return normalizeProductLineIds(doc && doc.product_line_ids, doc && doc.product_line_id);
}

function normalizePoolItemIds(value, fallback) {
  var raw = Array.isArray(value)
    ? value
    : String(value == null ? "" : value)
        .split(",")
        .map(function (x) {
          return x.trim();
        });
  var out = [];
  raw.forEach(function (id) {
    id = String(id || "").trim();
    if (id && out.indexOf(id) === -1) out.push(id);
  });
  if (!out.length && fallback) {
    var fb = String(fallback || "").trim();
    if (fb) out.push(fb);
  }
  return out;
}

function docPoolItemIds(doc) {
  return normalizePoolItemIds(doc && doc.pool_item_ids, doc && doc.pool_item_id);
}

function validateDocumentsPoolLinks(documents) {
  var seen = {};
  (documents || []).forEach(function (d) {
    var title = String(d.title || "").trim() || "未命名需求文档";
    docPoolItemIds(d).forEach(function (pid) {
      if (seen[pid]) {
        throw new Error(
          "需求池条目已被文档「" + seen[pid] + "」关联，无法再由「" + title + "」重复关联"
        );
      }
      seen[pid] = title;
    });
  });
}

function docProductLineNames(doc, lineNames) {
  var names = docProductLineIds(doc)
    .map(function (id) {
      return lineNames[String(id)];
    })
    .filter(Boolean);
  return names.length ? names.join("、") : "未匹配产品线";
}

function iterationNameMap(iterations) {
  var map = {};
  (iterations || []).forEach(function (it) {
    map[String(it.id)] = metaLineValue(it.name, "未命名迭代");
  });
  return map;
}

async function findDocumentIdByPrdFolder(folderSeg, customerId) {
  var decoded = "";
  try {
    decoded = decodeURIComponent(String(folderSeg || ""));
  } catch (e0) {
    decoded = String(folderSeg || "");
  }
  var cid = String(customerId || "");
  var sql = cid
    ? "SELECT id, short_id, title FROM documents WHERE customer_id = ?"
    : "SELECT id, short_id, title FROM documents";
  var params = cid ? [cid] : [];
  var docs = await allRows(sql, params);
  // 优先按 D{n} 反查
  var dMatch = decoded.match(/^D(\d+)$/);
  if (dMatch) {
    var wantSid = Number(dMatch[1]);
    for (var i0 = 0; i0 < docs.length; i0++) {
      if (Number(docs[i0].short_id) === wantSid) return String(docs[i0].id);
    }
  }
  // 次选: 老格式 "{title}-{id8}"
  for (var i = 0; i < docs.length; i++) {
    var d = docs[i];
    if (prdFolderSlug(d.title, d.id) === decoded) return String(d.id);
  }
  // 兜底: 更老格式 纯 safePrdName(title) / 原 title
  for (var j = 0; j < docs.length; j++) {
    var d2 = docs[j];
    if (safePrdName(d2.title) === decoded || String(d2.title) === decoded) return String(d2.id);
  }
  return "";
}

function artifactUrlsForTitle(docShortId, customerShortId, documentUuid) {
  // 新版: 文件夹用 D{short_id} 不依赖 title; UUID 仍用作预览台 query
  var sid = String(customerShortId || "");
  var docUuid = String(documentUuid || "").trim();
  var folderName = prdDocFolderName(docShortId) || "";
  var folder = encodeUrlSegment(folderName);
  var sharedProtoPath = "/prototype-preview.html";
  var protoUrl = docUuid ? sharedProtoPath + "?documentId=" + encodeURIComponent(docUuid) : sharedProtoPath;
  var prdPrefix = sid ? "/prd/" + encodeUrlSegment(sid) + "/" + folder : "/prd/" + folder;
  return {
    prd_folder_url: prdPrefix + "/",
    requirement_doc_url: prdPrefix + "/" + encodeUrlSegment("需求文档.md"),
    prototype_index_url: protoUrl,
  };
}

function renderRequirementBackground(doc, lineNames) {
  var business = docProductLineNames(doc, lineNames);
  // 用户在编辑框输入的需求背景；不再使用 body_md（已废弃为完整 PRD 内容）
  var body = String((doc && doc.background_md) || "").replace(/^\uFEFF/, "");
  return "所属业务：" + metaLineValue(business, "未匹配产品线") + (body ? "\n\n" + body : "\n");
}

function renderRequirementDoc(doc, lineNames, iterNames) {
  var title = metaLineValue(doc && doc.title, "未命名需求文档");
  var business = docProductLineNames(doc, lineNames);
  var iteration = iterNames[String((doc && doc.iteration_id) || "")] || "未匹配迭代";
  var status = metaLineValue(doc && doc.status, "草稿");
  // 模板里的"背景与目标"章节用 background_md；首次生成需求文档.md 时填入用户输入的背景
  var body = String((doc && doc.background_md) || "").trim() || "（暂无）";
  var docId = String((doc && doc.id) || "").trim();
  var previewEntry = "/prototype-preview.html" + (docId ? "?documentId=" + encodeURIComponent(docId) : "?documentId=<文档ID>");
  return (
    "# " +
    title +
    "\n\n## 1. 基本信息\n\n| 字段 | 内容 |\n|------|------|\n| 所属业务 | " +
    markdownTableValue(business) +
    " |\n| 所属迭代 | " +
    markdownTableValue(iteration) +
    " |\n| 状态 | " +
    markdownTableValue(status) +
    " |\n| 原型入口 | `" +
    previewEntry +
    "` |\n\n## 2. 背景与目标\n\n" +
    body +
    "\n\n## 3. 用户故事\n\n### US-000001 " +
    title +
    "\n\n**作为** 目标用户，**我希望** 完成与本需求相关的核心操作，**以便** 获得明确的业务价值。\n\n#### 验收标准\n\n**场景 1：正常使用**\n\n- Given 用户满足使用前置条件\n- When 用户进入相关页面并执行核心操作\n- Then 系统按需求规则展示结果并给出清晰反馈\n\n**场景 2：权限不足**\n\n- Given 用户不满足权限或套餐条件\n- When 用户尝试使用受限能力\n- Then 系统阻止操作并提示升级、开通或联系管理员\n\n**场景 3：异常或边界情况**\n\n- Given 系统数据缺失或接口异常\n- When 用户查看或操作相关功能\n- Then 页面展示可理解的空状态或错误提示\n\n## 4. 功能规格\n\n| 编号 | 功能点 | 描述 | 优先级 |\n|------|--------|------|--------|\n| F-001 | 核心能力 | 根据需求背景补充具体功能规则 | P0 |\n\n## 5. 页面清单\n\n| 页面 | 文件 | 页面目标 | 批注文件 |\n|------|------|----------|----------|\n| 原型入口 | `" +
    previewEntry +
    "` | 公用预览台入口（按 documentId 载入当前需求） | — |\n\n## 6. 数据字典\n\n| 字段 | 类型 | 是否必填 | 示例 | 说明 |\n|------|------|----------|------|------|\n| 待补充 | string | 否 | — | 后续根据原型和接口继续补充 |\n\n## 7. 非功能需求\n\n- 性能：页面操作反馈应保持流畅。\n- 兼容性：原型需能在现代浏览器中直接打开。\n- 安全性：权限限制必须以后端校验为准，前端提示仅作为交互反馈。\n\n## 8. 原型与批注索引\n\n- 原型入口：`" +
    previewEntry +
    "`\n- 需求背景：`需求背景.md`\n"
  );
}

function listPrototypePages(prototypeFolder) {
  if (!fs.existsSync(prototypeFolder)) return [];
  return fs
    .readdirSync(prototypeFolder, { withFileTypes: true })
    .filter(function (entry) {
      return entry.isFile() && /\.html$/i.test(entry.name) && entry.name.toLowerCase() !== "index.html";
    })
    .map(function (entry) {
      return {
        title: entry.name.replace(/\.html$/i, ""),
        file: entry.name,
        annotation: entry.name + ".yml",
      };
    })
    .sort(function (a, b) {
      return a.title.localeCompare(b.title, "zh");
    });
}

function isAllowedExternalPrototypeUrl(u) {
  var s = String(u || "").trim();
  if (!/^https?:\/\//i.test(s)) return false;
  try {
    var parsed = new URL(s);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && !!parsed.hostname;
  } catch (e) {
    return false;
  }
}

var PRD_IMAGE_MIME_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
};

function safePrdAssetFilename(name, mime) {
  var base = path.basename(String(name || "image.png").trim());
  base = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(base)) {
    var ext = PRD_IMAGE_MIME_EXT[String(mime || "").toLowerCase()] || ".png";
    base = (base.replace(/\.+$/, "") || "image") + ext;
  }
  return base.slice(0, 100);
}

function uniquePrdAssetFilename(assetsDir, filename) {
  var target = path.join(assetsDir, filename);
  if (!fs.existsSync(target)) return filename;
  var ext = path.extname(filename);
  var stem = path.basename(filename, ext) || "image";
  return stem + "-" + Date.now() + ext;
}

function prdAssetPublicUrl(folderName, filename, customerShortId) {
  // 由调用方传入已经拼好的 folderName (含 -id8 后缀),避免再重算撞名
  var sid = String(customerShortId || "");
  var folderSeg = encodeUrlSegment(String(folderName || ""));
  var fileSeg = encodeUrlSegment(filename);
  var prefix = sid ? "/prd/" + encodeUrlSegment(sid) + "/" + folderSeg : "/prd/" + folderSeg;
  return prefix + "/assets/" + fileSeg;
}

function safePrototypeHtmlFilename(name) {
  var base = path.basename(String(name || "page.html").trim());
  base = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  if (!/\.html$/i.test(base)) {
    base = (base.replace(/\.+$/, "") || "page") + ".html";
  }
  if (base.toLowerCase() === "index.html") {
    base = "upload-" + Date.now() + ".html";
  }
  return base.slice(0, 120);
}

function safePrototypeAnnotationFilename(name, htmlFile) {
  var raw = String(name || htmlFile || "").trim();
  if (!raw) return "";
  var base = path.basename(raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_"));
  if (/\.html$/i.test(base)) base = base + ".yml";
  if (!/\.yml$/i.test(base)) return "";
  if (base.toLowerCase() === "index.html.yml") return "";
  return base.slice(0, 140);
}

function readPrototypeExtras(prototypeFolder) {
  var fp = path.join(prototypeFolder, "__prototype_extras.json");
  if (!fs.existsSync(fp)) return [];
  try {
    var data = JSON.parse(fs.readFileSync(fp, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function writePrototypeExtras(prototypeFolder, items) {
  fs.writeFileSync(path.join(prototypeFolder, "__prototype_extras.json"), JSON.stringify(items, null, 2), "utf8");
}

function assertResolvedPathInPrototypeDir(absPath, prototypeDir) {
  var dir = path.resolve(prototypeDir);
  var abs = path.resolve(absPath);
  var rel = path.relative(dir, abs);
  if (!rel || rel.indexOf("..") === 0 || path.isAbsolute(rel)) {
    throw new Error("非法文件路径");
  }
}

function listMergedPrototypePages(prototypeFolder) {
  var html = listPrototypePages(prototypeFolder).map(function (x) {
    return {
      kind: "html",
      id: "html:" + x.file,
      title: x.title,
      file: x.file,
      annotation: x.annotation,
      url: "",
    };
  });
  var extras = readPrototypeExtras(prototypeFolder)
    .map(function (x) {
      return {
        kind: "axure",
        id: String(x.id || "").trim() || "axure:" + String(x.url || "").slice(0, 48),
        title: metaLineValue(x.title, "Axure 云端"),
        file: "",
        annotation: "",
        url: String(x.url || "").trim(),
      };
    })
    .filter(function (x) {
      return x.url && isAllowedExternalPrototypeUrl(x.url);
    });
  return html.concat(extras).sort(function (a, b) {
    return String(a.title).localeCompare(String(b.title), "zh");
  });
}

function findMarkdownSectionRange(lines, headingPrefix) {
  var start = -1;
  for (var i = 0; i < lines.length; i++) {
    if (lines[i].indexOf(headingPrefix) === 0) {
      start = i;
      break;
    }
  }
  if (start === -1) return null;
  var levelMatch = headingPrefix.match(/^(#+)/);
  var level = levelMatch ? levelMatch[1].length : 2;
  var end = lines.length;
  for (var j = start + 1; j < lines.length; j++) {
    var hm = lines[j].match(/^(#{1,6})\s/);
    if (!hm) continue;
    if (hm[1].length <= level) {
      end = j;
      break;
    }
  }
  return { start: start, end: end };
}

function findH2SectionRange(lines, headingPrefix) {
  return findMarkdownSectionRange(lines, headingPrefix);
}

function parseExistingPageListHints(lines, range5) {
  var map = {};
  if (!range5) return map;
  for (var i = range5.start; i < range5.end; i++) {
    var line = lines[i];
    if (!/^\|/.test(line) || /^\|\s*[-:]/.test(line)) continue;
    var raw = line.split("|");
    if (raw.length < 6) continue;
    var fileCell = raw[2] == null ? "" : String(raw[2]).replace(/`/g, "").trim();
    if (!fileCell) continue;
    var goal = raw[3] == null ? "" : String(raw[3]).trim();
    var inter = raw[4] == null ? "" : String(raw[4]).trim();
    if (fileCell.indexOf("原型示例/") !== -1) {
      map[fileCell] = { goal: goal, inter: inter };
      continue;
    }
    if (/（云端）\s*$/.test(fileCell)) {
      var u = fileCell.replace(/（云端）\s*$/, "").trim();
      if (u.indexOf("http") === 0) {
        map["__ext__:" + u] = { goal: goal, inter: inter };
      }
    }
  }
  return map;
}

function buildSyncedPageListSectionLines(pages, hintMap, headingLine) {
  hintMap = hintMap || {};
  var out = [
    headingLine || "## 5. 页面清单",
    "",
    "| 页面 | 文件 | 页面目标 | 关键交互 | 批注文件 |",
    "|------|------|----------|----------|----------|",
  ];
  if (!pages.length) {
    out.push("| （暂无除 index 外的页面 HTML） | — | — | — | — |");
  } else {
    pages.forEach(function (p) {
      var h = {};
      var goal = "待补充";
      var inter = "待补充";
      if (p.kind === "axure") {
        h = hintMap["__ext__:" + p.url] || {};
        goal = h.goal && h.goal !== "—" ? h.goal : "待补充";
        inter = h.inter && h.inter !== "—" ? h.inter : "待补充";
        out.push(
          "| " +
            markdownTableValue(p.title) +
            " | " +
            markdownTableValue(p.url + "（云端）") +
            " | " +
            markdownTableValue(goal) +
            " | " +
            markdownTableValue(inter) +
            " | — |"
        );
      } else {
        var ref = "原型示例/" + p.file;
        h = hintMap[ref] || {};
        goal = h.goal && h.goal !== "—" ? h.goal : "待补充";
        inter = h.inter && h.inter !== "—" ? h.inter : "待补充";
        out.push(
          "| " +
            markdownTableValue(p.title) +
            " | `原型示例/" +
            markdownTableValue(p.file) +
            "` | " +
            markdownTableValue(goal) +
            " | " +
            markdownTableValue(inter) +
            " | `原型示例/" +
            markdownTableValue(p.annotation) +
            "` |"
        );
      }
    });
  }
  return out;
}

function buildSyncedPrototypeIndexSectionLines(pages, headingLine) {
  var h = headingLine || "## 8. 原型与批注索引";
  var lines = [h, "", "- 原型入口：`/prototype-preview.html?documentId=<文档ID>`", "- 需求背景：`需求背景.md`"];
  if (pages.length) {
    pages.forEach(function (p) {
      if (p.kind === "axure") {
        lines.push("- **" + markdownTableValue(p.title) + "** — 云端原型：" + markdownTableValue(p.url));
      } else {
        lines.push(
          "- **" +
            markdownTableValue(p.title) +
            "** — 原型：`原型示例/" +
            markdownTableValue(p.file) +
            "`，批注：`原型示例/" +
            markdownTableValue(p.annotation) +
            "`"
        );
      }
    });
  } else {
    lines.push("- （当前未发现除 index 外的页面原型；新增 HTML 后请再次保存需求以刷新本节）");
  }
  return lines;
}

function findFirstSectionRange(lines, headings) {
  for (var i = 0; i < headings.length; i++) {
    var r = findMarkdownSectionRange(lines, headings[i]);
    if (r) return { range: r, heading: headings[i] };
  }
  return null;
}

function patchRequirementDocWithScannedPrototypes(requirementFilePath, pages) {
  if (!fs.existsSync(requirementFilePath)) return false;
  var lines = fs.readFileSync(requirementFilePath, "utf8").split(/\r?\n/);
  var pageListHeadings = [
    "### 附录 A. 页面清单",
    "## 附录 A. 页面清单",
    "## 5. 页面清单",
  ];
  var pl = findFirstSectionRange(lines, pageListHeadings);
  var range5 = pl ? pl.range : null;
  var pageListHeading = pl ? pl.heading : "### 附录 A. 页面清单";
  var hintMap = parseExistingPageListHints(lines, range5);
  var indexHeadings = [
    "### 附录 B. 原型与批注索引",
    "## 附录 B. 原型与批注索引",
    "### 附录 A. 原型与批注索引",
    "## 附录 A. 原型与批注索引",
    "## 9. 原型与批注索引",
    "## 8. 原型与批注索引",
  ];
  var ix = findFirstSectionRange(lines, indexHeadings);
  var idxHeading = ix ? ix.heading : null;
  var rangeIdx = ix ? ix.range : null;
  if (!range5 && !rangeIdx) return false;
  var ops = [];
  if (range5) ops.push({ start: range5.start, end: range5.end, block: buildSyncedPageListSectionLines(pages, hintMap, pageListHeading) });
  if (rangeIdx) ops.push({ start: rangeIdx.start, end: rangeIdx.end, block: buildSyncedPrototypeIndexSectionLines(pages, idxHeading) });
  ops.sort(function (a, b) {
    return b.start - a.start;
  });
  var newLines = lines.slice();
  ops.forEach(function (op) {
    newLines = newLines.slice(0, op.start).concat(op.block, newLines.slice(op.end));
  });
  fs.writeFileSync(requirementFilePath, newLines.join("\n"), "utf8");
  return true;
}

function renderPrototypeIndex(doc, lineNames, iterNames, prototypeFolder, options) {
  var opts = options || {};
  var prototypeBaseHref = String(opts.prototypeBaseHref || "").trim();
  var pmApiOrigin = String(opts.pmApiOrigin || "").trim() || "http://127.0.0.1:" + String(PORT);
  var viewerAccountKind = String(opts.viewerAccountKind || "").trim();
  var viewerGranted = Array.isArray(opts.viewerGranted) ? opts.viewerGranted : null;
  // 预览台改用 HttpOnly Cookie 鉴权（pm_preview_token），不再向页面注入主 JWT
  var viewerPlanTier = String(opts.viewerPlanTier || PLAN_TIER_FREE).trim();
  var viewerSsoWxUid = String(opts.viewerSsoWxUid || "").trim();
  var viewerName = String(opts.viewerName || "").trim();
  var shareMode = !!opts.shareMode;
  var title = metaLineValue(doc && doc.title, "未命名需求文档");
  var business = docProductLineNames(doc, lineNames);
  var iteration = iterNames[String((doc && doc.iteration_id) || "")] || "未匹配迭代";
  var status = metaLineValue(doc && doc.status, "草稿");
  var pages = listMergedPrototypePages(prototypeFolder);
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="pm-api-origin" content="${escapeHtml(pmApiOrigin)}" />
  ${prototypeBaseHref ? '<base href="' + escapeHtml(prototypeBaseHref) + '" />' : ""}
  <title>${escapeHtml(title)} - 原型预览台${shareMode ? "（只读分享）" : ""}</title>
  <style>
    :root{--primary:#2563eb;--accent:#10b981;--warning:#f59e0b;--bg:#f8fafc;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--card:#fff;--anno-cream:#fffbf0;--anno-gold:#b45309;--anno-gold-soft:#d97706;--anno-line:#fcd34d;--anno-field-bg:#fff;}
    *{box-sizing:border-box;}
    body{margin:0;font-family:"Segoe UI","Microsoft YaHei UI","Microsoft YaHei",PingFang SC,Hiragino Sans GB,sans-serif;color:var(--text);background:var(--bg);-webkit-font-smoothing:antialiased;}
    .review-shell{position:relative;height:100vh;display:grid;grid-template-columns:minmax(300px,380px) minmax(0,1fr) 0;overflow:hidden;transition:grid-template-columns .25s ease;}
    .review-shell.is-ai-open{grid-template-columns:minmax(300px,380px) minmax(0,1fr) minmax(340px,400px);}
    .review-shell.is-side-collapsed{grid-template-columns:0 minmax(0,1fr) 0;}
    .review-shell.is-side-collapsed.is-ai-open{grid-template-columns:0 minmax(0,1fr) minmax(340px,400px);}
    .review-shell.is-side-collapsed .side{border-right:0;}
    /* 关闭时第三列宽为 0：禁止 AI 面板溢出盖住中间区抢点击 */
    .review-shell:not(.is-ai-open) .ai-panel{visibility:hidden;pointer-events:none;max-width:0;overflow:hidden;border:0;}
    .side-collapse-toggle{position:absolute;left:0;bottom:0;z-index:60;width:28px;height:28px;display:flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--border);border-left:0;border-bottom:0;border-top-right-radius:10px;background:#fff;color:var(--muted);cursor:pointer;box-shadow:2px -2px 8px rgba(15,23,42,.08);transition:color .15s ease,background .15s ease;}
    .side-collapse-toggle:hover{color:var(--primary);background:#f1f5f9;}
    .side-collapse-toggle svg{width:16px;height:16px;transition:transform .25s ease;}
    .review-shell.is-side-collapsed .side-collapse-toggle svg{transform:rotate(180deg);}
    .ai-panel{display:flex;flex-direction:column;min-width:0;min-height:0;border-left:1px solid var(--border);background:#fafbfc;overflow:hidden;}
    .ai-panel[hidden]{display:none !important;}
    .ai-panel__head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--border);background:#fff;flex-wrap:wrap;}
    .ai-panel__head h2{margin:0;flex:0 0 auto;font-size:15px;font-weight:700;}
    .ai-panel__status{flex:1;font-size:12px;color:var(--muted);min-width:48px;}
    .ai-panel__close{border:0;background:transparent;font-size:22px;line-height:1;cursor:pointer;color:var(--muted);padding:2px 8px;border-radius:8px;}
    .ai-panel__close:hover{background:#f1f5f9;color:var(--text);}
    .ai-panel__ctx{display:flex;flex-wrap:wrap;gap:10px;padding:8px 14px;border-bottom:1px solid var(--border);background:#fff;font-size:12px;color:var(--muted);}
    .ai-panel__ctx label{display:inline-flex;align-items:center;gap:4px;cursor:pointer;}
    .ai-panel__ctx input{margin:0;}
    .ai-controls{display:inline-flex;align-items:center;gap:8px;flex:0 1 auto;min-width:0;flex-wrap:wrap;}
    .ai-drawer-select{appearance:none;-webkit-appearance:none;height:32px;border:1px solid #e5e7eb;border-radius:10px;padding:0 28px 0 12px;font-size:12px;font-weight:600;color:#111827;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E") no-repeat right 10px center;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.04);max-width:200px;}
    .ai-drawer-select:hover{border-color:#cbd5e1;}
    .ai-drawer-select:focus{outline:none;border-color:var(--primary);box-shadow:0 0 0 2px rgba(37,99,235,.12);}
    .ai-drawer-select--engine{min-width:120px;color:var(--primary);}
    .ai-drawer-select--model{min-width:132px;font-weight:500;max-width:220px;}
    .ai-drawer-select[hidden]{display:none;}
    .ai-token-hint{font-size:11px;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:6px 10px;line-height:1.4;}
    .ai-token-hint[hidden]{display:none;}
    .ai-token-hint a{color:#1d4ed8;font-weight:600;}
    .ai-panel__messages{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:12px;}
    .ai-msg{max-width:100%;font-size:13px;line-height:1.6;}
    .ai-msg__role{font-size:11px;font-weight:700;color:var(--muted);margin-bottom:4px;text-transform:uppercase;letter-spacing:.03em;}
    .ai-msg__body{padding:10px 12px;border-radius:10px;background:#fff;border:1px solid var(--border);white-space:pre-wrap;word-break:break-word;}
    .ai-msg--user .ai-msg__body{background:#eff6ff;border-color:#bfdbfe;color:#1e3a8a;}
    .ai-msg--assistant .ai-msg__body{background:#fff;}
    .ai-msg--tool .ai-msg__body{background:#fef3c7;border-color:#fde68a;color:#78350f;font-family:ui-monospace,Consolas,monospace;font-size:12px;}
    .ai-msg--error .ai-msg__body{background:#fee2e2;border-color:#fecaca;color:#991b1b;}
    .ai-msg__body.is-md{white-space:normal;}
    .ai-msg__body.is-md > *:first-child{margin-top:0;}
    .ai-msg__body.is-md > *:last-child{margin-bottom:0;}
    .ai-msg__body.is-md h1,.ai-msg__body.is-md h2,.ai-msg__body.is-md h3,.ai-msg__body.is-md h4{margin:14px 0 6px;font-weight:700;line-height:1.3;}
    .ai-msg__body.is-md h1{font-size:16px;}
    .ai-msg__body.is-md h2{font-size:15px;}
    .ai-msg__body.is-md h3{font-size:14px;}
    .ai-msg__body.is-md h4{font-size:13px;}
    .ai-msg__body.is-md p{margin:6px 0;}
    .ai-msg__body.is-md ul,.ai-msg__body.is-md ol{margin:6px 0;padding-left:22px;}
    .ai-msg__body.is-md li{margin:2px 0;}
    .ai-msg__body.is-md li > p{margin:2px 0;}
    .ai-msg__body.is-md code{background:#f1f5f9;border-radius:4px;padding:1px 5px;font-family:ui-monospace,Consolas,monospace;font-size:12px;color:#0f172a;}
    .ai-msg__body.is-md pre{background:#0f172a;color:#e2e8f0;border-radius:8px;padding:10px 12px;overflow:auto;margin:8px 0;}
    .ai-msg__body.is-md pre code{background:transparent;color:inherit;padding:0;font-size:12px;}
    .ai-msg__body.is-md blockquote{margin:6px 0;padding:4px 12px;border-left:3px solid #cbd5e1;color:#475569;background:#f8fafc;border-radius:4px;}
    .ai-msg__body.is-md table{border-collapse:collapse;margin:8px 0;font-size:12px;max-width:100%;display:block;overflow-x:auto;}
    .ai-msg__body.is-md th,.ai-msg__body.is-md td{border:1px solid var(--border);padding:5px 8px;text-align:left;vertical-align:top;}
    .ai-msg__body.is-md th{background:#f1f5f9;font-weight:700;}
    .ai-msg__body.is-md a{color:var(--primary);text-decoration:underline;}
    .ai-msg__body.is-md hr{border:0;border-top:1px solid var(--border);margin:10px 0;}
    .ai-msg__body.is-md strong{font-weight:700;}
    .ai-panel__form{flex-shrink:0;display:flex;flex-direction:column;gap:8px;padding:10px 14px 14px;border-top:1px solid var(--border);background:#fff;}
    .ai-panel__form textarea{width:100%;min-height:64px;max-height:160px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:13px;font-family:inherit;resize:vertical;outline:none;box-sizing:border-box;}
    .ai-panel__form textarea:focus{border-color:var(--primary);box-shadow:0 0 0 2px rgba(37,99,235,.12);}
    .ai-panel__btns{display:flex;gap:8px;justify-content:flex-start;align-items:center;flex-wrap:wrap;}
    .ai-panel__btns .ai-controls{margin-right:auto;}
    .ai-panel__btns > .ai-attach-btn,
    .ai-panel__btns > button[type="submit"]{padding:7px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid var(--border);background:#fff;color:var(--muted);height:32px;line-height:1;}
    .ai-panel__btns > button[type="submit"]{background:var(--primary);color:#fff;border-color:var(--primary);}
    .ai-panel__btns > button[type="submit"]:disabled{opacity:.55;cursor:not-allowed;}
    .ai-panel__btns > .ai-attach-btn:hover{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .ai-inline-status{display:none !important;}
    .ai-msg--thinking .ai-msg__body{display:inline-flex;align-items:center;gap:8px;color:var(--primary);font-weight:600;background:#eff6ff;border-color:#bfdbfe;}
    .ai-inline-spinner{width:14px;height:14px;border:2px solid rgba(37,99,235,.25);border-top-color:var(--primary);border-radius:50%;animation:ai-spin 0.8s linear infinite;flex:0 0 auto;}
    @keyframes ai-spin{to{transform:rotate(360deg);}}
    .ai-toggle{margin-left:8px;padding:6px 12px;border-radius:8px;border:1px solid var(--border);background:#fff;color:var(--muted);font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}
    .ai-toggle:hover{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .ai-toggle.is-on{border-color:var(--primary);color:#fff;background:var(--primary);}
    /* 分享按钮（仅主账号在非分享页可见） */
    .share-toggle{margin-left:8px;padding:6px 12px;border-radius:8px;border:1px solid var(--border);background:#fff;color:var(--muted);font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}
    .share-toggle:hover{border-color:var(--accent);color:var(--accent);background:#ecfdf5;}
    .share-pop{position:fixed;top:54px;right:18px;z-index:9999;width:380px;background:#fff;border:1px solid var(--border);border-radius:12px;box-shadow:0 12px 36px rgba(15,23,42,.18);padding:16px;font-size:13px;}
    .share-pop[hidden]{display:none;}
    .share-pop h3{margin:0 0 6px;font-size:14px;}
    .share-pop p.share-desc{margin:0 0 12px;color:var(--muted);font-size:12px;line-height:1.6;}
    .share-pop__row{display:flex;gap:6px;margin-bottom:10px;}
    .share-pop__row input{flex:1;min-width:0;padding:7px 9px;border:1px solid var(--border);border-radius:8px;font-size:12px;font-family:ui-monospace,Consolas,Menlo,monospace;color:var(--text);background:#f8fafc;}
    .share-pop__btns{display:flex;gap:8px;flex-wrap:wrap;}
    .share-pop__btns button{padding:7px 12px;border-radius:8px;border:1px solid var(--border);background:#fff;font-size:12px;font-weight:700;cursor:pointer;color:var(--text);}
    .share-pop__btns button[data-act="copy"]{background:var(--accent);color:#fff;border-color:var(--accent);}
    .share-pop__btns button[data-act="revoke"]{color:#b91c1c;border-color:#fecaca;background:#fef2f2;}
    .share-pop__btns button[data-act="enable"]{background:var(--primary);color:#fff;border-color:var(--primary);}
    .share-pop__msg{margin-top:10px;font-size:12px;color:var(--muted);min-height:16px;}
    .share-badge{margin-left:8px;padding:4px 10px;border-radius:8px;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;font-size:12px;font-weight:700;}
    /* 只读分享模式：隐藏一切写入 / 互动入口 */
    body.pm-share #ai-toggle,
    body.pm-share #ai-panel,
    body.pm-share #pm-inspector-btn,
    body.pm-share #pm-inspector-panel,
    body.pm-share #share-toggle,
    body.pm-share .list-panel-footer,
    body.pm-share #readonly-list-tip,
    body.pm-share .prd-toolbar [data-prd-mode="rich"],
    body.pm-share .prd-toolbar [data-prd-mode="source"],
    body.pm-share .prd-toolbar #prd-save,
    body.pm-share .prd-toolbar #prd-download,
    body.pm-share .anno-toolbar [data-anno-mode="edit"],
    body.pm-share .anno-toolbar #anno-add,
    body.pm-share .anno-toolbar #anno-save,
    body.pm-share #anno-advanced{display:none !important;}
    .ai-thumbs{display:none;flex-wrap:wrap;gap:6px;padding:6px 0 0;}
    .ai-thumbs.is-on{display:flex;}
    .ai-thumb{position:relative;width:56px;height:56px;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:#f8fafc;}
    .ai-thumb img{width:100%;height:100%;object-fit:cover;display:block;}
    .ai-thumb__del{position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;border:1px solid var(--border);background:#fff;color:#b91c1c;font-size:12px;line-height:1;cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center;}
    .ai-thumb__del:hover{background:#fee2e2;}
    .ai-attach-chip{position:relative;display:inline-flex;align-items:center;gap:6px;padding:6px 10px 6px 8px;background:#f1f5f9;border:1px solid var(--border);border-radius:8px;font-size:12px;color:var(--text);max-width:220px;}
    .ai-attach-chip__icon{flex:0 0 auto;font-size:14px;}
    .ai-attach-chip__name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .ai-attach-chip__size{flex:0 0 auto;color:var(--muted);font-size:11px;}
    .ai-attach-chip.is-uploading{opacity:.6;}
    .ai-msg__files{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;}
    .ai-msg__imgs{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;}
    .ai-msg__imgs img{max-width:140px;max-height:140px;border:1px solid var(--border);border-radius:6px;cursor:zoom-in;}
    .ai-panel__hist{border:0;background:transparent;font-size:12px;color:var(--muted);cursor:pointer;padding:4px 8px;border-radius:6px;font-weight:600;}
    .ai-panel__hist:hover{background:#f1f5f9;color:var(--text);}
    .ai-panel__hist.is-on{background:#eff6ff;color:var(--primary);}
    .ai-panel__hist-pop{position:fixed;width:300px;max-height:380px;overflow-y:auto;background:#fff;border:1px solid var(--border);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);z-index:80;padding:6px;}
    .ai-panel__hist-pop[hidden]{display:none;}
    .ai-panel__hist-item{display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border-radius:8px;cursor:pointer;}
    .ai-panel__hist-item:hover{background:#f8fafc;}
    .ai-panel__hist-item.is-active{background:#eff6ff;}
    .ai-panel__hist-item__main{flex:1;min-width:0;}
    .ai-panel__hist-item__title{font-size:12px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    .ai-panel__hist-item__time{font-size:11px;color:var(--muted);margin-top:2px;}
    .ai-panel__hist-item__del{border:0;background:transparent;color:var(--muted);font-size:14px;cursor:pointer;padding:2px 6px;border-radius:6px;line-height:1;flex:0 0 auto;}
    .ai-panel__hist-item__del:hover{background:#fee2e2;color:#991b1b;}
    .ai-panel__hist-empty{padding:14px;text-align:center;color:var(--muted);font-size:12px;}
    .ai-textarea-wrap{position:relative;}
    .ai-textarea-wrap.is-dragover{outline:2px dashed var(--primary);outline-offset:2px;border-radius:8px;}
    .ai-attach-btn{padding:7px 10px;border-radius:8px;font-size:12px;cursor:pointer;border:1px solid var(--border);background:#fff;color:var(--muted);}
    .ai-attach-btn:hover{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .side{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;border-right:1px solid var(--border);background:var(--card);}
    .brand{padding:18px 18px 12px;border-bottom:1px solid var(--border);}
    .brand h1{margin:0 0 8px;font-size:18px;line-height:1.35;}
    .meta{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none;color:var(--muted);font-size:12px;}
    .meta li{padding:4px 8px;border:1px solid var(--border);border-radius:999px;background:#fff;}
    .tabs{display:flex;gap:0;border-bottom:1px solid var(--border);}
    .tab{flex:1 1 0;min-width:0;height:44px;border:0;border-right:1px solid var(--border);background:#fff;color:var(--muted);font-weight:700;cursor:pointer;font-size:13px;padding:0 4px;white-space:nowrap;}
    .tab[hidden]{display:none;}
    .tab:last-child{border-right:0;}
    .tab.is-active{color:var(--primary);box-shadow:inset 0 -3px 0 var(--primary);}
    .panel{display:none;min-height:0;overflow:auto;padding:14px;}
    .panel.is-active{display:block;}
    .side > .panel.is-active{flex:1;min-height:0;display:flex;flex-direction:column;}
    .panel[data-panel="list"].is-active{padding:0;overflow:hidden;}
    .list-panel-body{flex:1;min-height:0;overflow:auto;padding:14px;}
    .list-panel-footer{flex-shrink:0;padding:10px 14px;border-top:1px solid var(--border);background:#f8fafc;}
    .proto-add-footer-btn{width:100%;padding:12px 14px;border:0;border-radius:10px;background:var(--primary);color:#fff;font-weight:700;font-size:14px;cursor:pointer;}
    .proto-add-footer-btn:hover{filter:brightness(1.06);}
    .hint{margin:0 0 12px;color:var(--muted);font-size:13px;line-height:1.65;}
    .page-item{display:block;width:100%;margin:0 0 8px;padding:11px 12px;border:1px solid var(--border);border-radius:10px;background:#fff;text-align:left;color:var(--text);font-weight:700;cursor:pointer;}
    .page-item.is-active{border-color:#93c5fd;background:#eff6ff;color:#1d4ed8;}
    .page-row{display:flex;gap:8px;align-items:stretch;margin:0 0 8px;}
    .page-row .page-item--main{flex:1;margin:0;}
    .proto-btn-del{flex-shrink:0;padding:8px 10px;border:1px solid #fecaca;border-radius:10px;background:#fff1f2;color:#b91c1c;font-weight:700;cursor:pointer;font-size:12px;align-self:stretch;}
    .proto-btn-del:hover{background:#fecaca;}
    .empty{padding:18px;border:1px dashed var(--border);border-radius:12px;color:var(--muted);font-size:13px;line-height:1.7;background:#fff;}
    .main{position:relative;min-width:0;min-height:0;height:100%;max-height:100%;overflow:hidden;display:flex;flex-direction:column;background:#eef2ff;}
    .toolbar{display:flex;flex-shrink:0;align-items:center;justify-content:space-between;gap:16px;padding:12px 16px;border-bottom:1px solid var(--border);background:rgba(255,255,255,.9);}
    .toolbar strong{font-size:14px;}
    .toolbar a{color:var(--primary);font-size:13px;font-weight:700;text-decoration:none;}
    .viewport{flex:1;min-height:0;display:flex;flex-direction:column;padding:14px;overflow:hidden;}
    iframe{flex:1;min-height:0;width:100%;height:100%;border:1px solid var(--border);border-radius:14px;background:#fff;box-shadow:0 18px 45px rgba(15,23,42,.1);}
    .doc-view,.anno-view{height:100%;overflow:auto;border:1px solid var(--border);border-radius:14px;background:#fff;padding:24px;box-shadow:0 18px 45px rgba(15,23,42,.1);}
    .doc-view{line-height:1.75;}
    .doc-view h1,.doc-view h2,.doc-view h3{line-height:1.35;}
    .doc-view table{width:100%;border-collapse:collapse;margin:14px 0;}
    .doc-view th,.doc-view td{border:1px solid var(--border);padding:8px 10px;text-align:left;}
    .doc-view th{background:#f8fafc;color:var(--muted);}
    .doc-view code{padding:2px 5px;border-radius:6px;background:#f1f5f9;}
    .anno-card{margin:0 0 12px;padding:14px;border:1px solid #fde68a;border-left:4px solid var(--warning);border-radius:12px;background:#fffbeb;}
    .anno-card h3{margin:0 0 8px;font-size:15px;}
    .anno-card pre{white-space:pre-wrap;margin:0;color:#475569;font-family:inherit;line-height:1.65;}
    .anno-list-card{display:block;width:100%;margin:0 0 10px;padding:12px;border:1px solid #fde68a;border-left:4px solid var(--warning);border-radius:12px;background:#fffbeb;text-align:left;cursor:pointer;}
    .anno-list-card:hover{border-color:#fbbf24;background:#fff7ed;}
    .anno-list-card strong{display:block;margin-bottom:5px;font-size:14px;color:#92400e;}
    .anno-list-card small{display:block;margin-bottom:7px;color:#a16207;}
    .anno-list-card span{display:block;color:#475569;font-size:12px;line-height:1.55;}
    .panel[data-panel="anno"].is-active{padding:0;overflow:hidden;}
    .anno-panel-shell{flex:1;min-height:0;display:flex;flex-direction:column;background:linear-gradient(180deg,#fffdfb 0%,#fff8ed 100%);}
    .anno-panel-top{flex-shrink:0;padding:12px 14px 0;}
    .anno-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 10px;}
    .anno-toolbar button{padding:8px 14px;border-radius:10px;border:1px solid #fde68a;background:#fff;font-weight:600;cursor:pointer;font-size:13px;color:#78350f;}
    .anno-toolbar button.is-active{border-color:var(--warning);color:#fff;background:linear-gradient(180deg,#fbbf24,#f59e0b);box-shadow:0 2px 8px rgba(245,158,11,.35);}
    .anno-toolbar .anno-save{border-color:#c4b5fd;background:#ede9fe;color:#5b21b6;}
    .anno-toolbar .anno-save:hover{filter:brightness(1.03);}
    .anno-msg{font-size:12px;color:var(--muted);flex:1;text-align:right;min-width:48px;}
    .anno-panel-body{flex:1;min-height:0;overflow:hidden;padding:0 12px 12px;display:flex;flex-direction:column;}
    .anno-cards-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:2px 2px 8px;-webkit-overflow-scrolling:touch;}
    .anno-card{width:100%;margin:0 0 12px;padding:0;border:1px solid var(--anno-line);border-radius:14px;background:var(--anno-cream);box-shadow:0 4px 14px rgba(180,83,9,.08);text-align:left;overflow:hidden;}
    .anno-card--click{cursor:pointer;transition:border-color .15s,box-shadow .15s;}
    .anno-card--click:hover{border-color:#fbbf24;box-shadow:0 6px 20px rgba(245,158,11,.15);}
    .anno-card.is-active{border-color:#f59e0b;box-shadow:0 0 0 2px rgba(245,158,11,.25),0 8px 24px rgba(245,158,11,.12);}
    .anno-card__head{display:flex;align-items:flex-start;gap:10px;padding:12px 14px 10px;border-bottom:2px solid #fdba74;}
    .anno-card__num{flex-shrink:0;width:26px;height:26px;border-radius:50%;background:linear-gradient(145deg,#fbbf24,#ea580c);color:#fff;font-size:13px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(234,88,12,.35);}
    .anno-card__title{margin:0;flex:1;font-size:14px;font-weight:700;color:#1c1917;line-height:1.45;word-break:break-word;}
    .anno-card__body{padding:10px 14px 14px;}
    .anno-card__field{margin:0 0 10px;}
    .anno-card__field:last-child{margin-bottom:0;}
    .anno-card__label{display:block;font-size:12px;font-weight:700;color:var(--anno-gold);letter-spacing:.02em;margin:0 0 6px;}
    .anno-card__box{border:1px solid #fde68a;border-radius:10px;background:var(--anno-field-bg);padding:8px 10px;max-height:120px;overflow:auto;font-size:13px;line-height:1.6;color:#334155;white-space:pre-wrap;word-break:break-word;}
    .anno-card__meta{display:grid;grid-template-columns:1fr;gap:8px;margin-bottom:10px;}
    @media (min-width:360px){.anno-card__meta{grid-template-columns:1fr 1fr;}}
    .anno-card__input,.anno-card__textarea{width:100%;border:1px solid #fde68a;border-radius:10px;background:var(--anno-field-bg);font-size:13px;line-height:1.5;color:#1c1917;padding:8px 10px;font-family:inherit;outline:none;transition:border-color .15s,box-shadow .15s;}
    .anno-card__input:focus,.anno-card__textarea:focus{border-color:#f59e0b;box-shadow:0 0 0 3px rgba(245,158,11,.15);}
    .anno-card__textarea{resize:vertical;min-height:72px;max-height:160px;overflow:auto;display:block;}
    .anno-card__textarea--tall{min-height:96px;max-height:200px;}
    .anno-advanced{margin-top:8px;padding:10px 12px;border:1px dashed #fcd34d;border-radius:10px;background:#fffbeb;font-size:12px;color:#92400e;}
    .anno-advanced summary{cursor:pointer;font-weight:600;}
    .anno-editor{width:100%;min-height:200px;margin-top:8px;padding:10px;border:1px solid var(--border);border-radius:8px;font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.5;resize:vertical;box-sizing:border-box;}
    .viewport-frame-wrap{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;}
    .raw{white-space:pre-wrap;margin:0;font-family:"JetBrains Mono",Consolas,monospace;font-size:13px;line-height:1.65;color:#334155;}
    .prd-shell{display:flex;flex-direction:column;flex:1;min-height:0;gap:0;border-radius:14px;overflow:hidden;background:#fff;border:1px solid var(--border);box-shadow:0 18px 45px rgba(15,23,42,.1);}
    /* === PRD body: flex row holding content + TOC === */
    .prd-body{flex:1;min-height:0;display:flex;flex-direction:row;}
    .prd-body > .prd-preview-wrap,
    .prd-body > .prd-vditor-wrap,
    .prd-body > .prd-editor-wrap{flex:1;min-width:0;}
    /* === PRD TOC (right side, collapsible) === */
    .prd-toc{flex:0 0 248px;display:none;flex-direction:column;background:#fafbfc;border-left:1px solid var(--border);overflow:hidden;transition:flex-basis .18s ease;}
    .prd-toc.is-on{display:flex;}
    .prd-toc.is-collapsed{flex:0 0 32px;}
    .prd-toc__head{display:flex;align-items:center;justify-content:space-between;padding:10px 8px 10px 14px;border-bottom:1px solid var(--border);flex-shrink:0;background:#fff;}
    .prd-toc__title{font-size:11px;font-weight:700;color:var(--muted);letter-spacing:.5px;text-transform:uppercase;margin:0;overflow:hidden;white-space:nowrap;}
    .prd-toc__toggle{background:transparent;border:0;cursor:pointer;color:var(--muted);width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;font-size:13px;line-height:1;flex-shrink:0;padding:0;}
    .prd-toc__toggle:hover{background:#eef2ff;color:var(--primary);}
    .prd-toc__list{flex:1;min-height:0;overflow-y:auto;padding:8px 4px 14px 6px;margin:0;list-style:none;}
    .prd-toc__list li{margin:0;padding:0;}
    .prd-toc__item{display:block;padding:5px 10px;border-radius:6px;color:var(--text);text-decoration:none;cursor:pointer;border-left:2px solid transparent;margin-bottom:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:1.5;}
    .prd-toc__item:hover{background:#eef2ff;color:var(--primary);}
    .prd-toc__item.is-active{background:#eef2ff;color:var(--primary);border-left-color:var(--primary);font-weight:600;}
    .prd-toc__item--h1{padding-left:10px;font-weight:600;}
    .prd-toc__item--h2{padding-left:24px;font-size:12.5px;color:#475569;}
    .prd-toc__item--h3{padding-left:38px;font-size:12px;color:var(--muted);}
    /* 折叠态:列表/标题隐藏,只留一个可点击的展开手柄 */
    .prd-toc.is-collapsed .prd-toc__list,
    .prd-toc.is-collapsed .prd-toc__title{display:none;}
    .prd-toc.is-collapsed .prd-toc__head{padding:10px 0;justify-content:center;border-bottom:0;background:transparent;}
    @media (max-width:900px){.prd-toc{flex:0 0 200px;}}
    .prd-toolbar{display:flex;flex-shrink:0;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--border);background:#f8fafc;}
    .prd-toolbar button{padding:8px 14px;border-radius:8px;border:1px solid var(--border);background:#fff;font-weight:700;cursor:pointer;font-size:13px;}
    .prd-toolbar button.is-active{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .prd-toolbar .prd-save{border-color:#818cf8;background:#eef2ff;color:#312e81;}
    .prd-toolbar .prd-download{border-color:#10b981;background:#ecfdf5;color:#065f46;}
    .prd-toolbar .prd-revisions{border-color:#f59e0b;background:#fffbeb;color:#92400e;}
    .prd-msg{margin-left:auto;font-size:12px;color:var(--muted);max-width:46%;text-align:right;}
    .prd-editor{flex:1;width:100%;min-height:0;padding:16px;border:0;font-family:"JetBrains Mono",Consolas,monospace;font-size:13px;line-height:1.6;resize:none;outline:none;}
    .prd-preview-wrap{flex:1;min-height:0;overflow:auto;padding:36px clamp(20px,3vw,48px) 80px;background:#fff;}
    .prd-preview-content{width:100%;max-width:900px;margin:0 auto;font-size:16px;line-height:1.75;color:#24292f;overflow-wrap:anywhere;}
    .prd-preview-content > :first-child{margin-top:0;}
    .prd-preview-content > :last-child{margin-bottom:0;}
    .prd-preview-wrap h1,.prd-preview-wrap h2,.prd-preview-wrap h3,.prd-preview-wrap h4,.prd-preview-wrap h5,.prd-preview-wrap h6{font-weight:600;line-height:1.4;}
    .prd-preview-wrap h1{font-size:30px;margin:0 0 24px;padding-bottom:16px;border-bottom:1px solid #eaecef;}
    .prd-preview-wrap h2{font-size:24px;margin:32px 0 16px;padding-bottom:10px;border-bottom:1px solid #eaecef;}
    .prd-preview-wrap h3{font-size:20px;margin:28px 0 12px;}
    .prd-preview-wrap h4{font-size:17px;margin:24px 0 10px;}
    .prd-preview-wrap h5{font-size:14px;margin:14px 0 8px;}
    .prd-preview-wrap h6{font-size:13px;margin:12px 0 6px;color:var(--muted);}
    .prd-preview-wrap p{margin:12px 0;}
    .prd-preview-wrap table{width:100%;border-collapse:collapse;margin:14px 0;}
    .prd-preview-wrap th,.prd-preview-wrap td{border:1px solid var(--border);padding:8px 10px;text-align:left;vertical-align:top;}
    .prd-preview-wrap th{background:#f8fafc;color:var(--muted);}
    .prd-preview-wrap code{padding:2px 5px;border-radius:6px;background:#f1f5f9;}
    .prd-preview-wrap blockquote{margin:12px 0;padding:12px 16px;border-left:4px solid var(--primary);background:#f8fafc;color:var(--muted);font-size:14px;}
    .prd-preview-wrap blockquote p{margin:4px 0;}
    .prd-preview-wrap hr{border:0;border-top:1px solid var(--border);margin:20px 0;}
    .prd-preview-wrap img{max-width:100%;height:auto;border-radius:8px;border:1px solid var(--border);margin:8px 0;cursor:zoom-in;}
    .prd-preview-wrap img:focus-visible{outline:2px solid var(--primary);outline-offset:3px;}
    .prd-image-viewer{width:calc(100vw - 32px);height:calc(100vh - 32px);max-width:none;max-height:none;padding:0;border:0;background:transparent;color:#fff;overflow:hidden;}
    .prd-image-viewer[open]{display:flex;flex-direction:column;}
    .prd-image-viewer::backdrop{background:rgba(15,23,42,.88);}
    .prd-image-viewer__toolbar{display:flex;align-items:center;gap:10px;flex-shrink:0;padding:0 0 12px;}
    .prd-image-viewer__title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;}
    .prd-image-viewer__toolbar button{flex-shrink:0;padding:8px 14px;border:1px solid rgba(255,255,255,.35);border-radius:8px;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;font-size:13px;}
    .prd-image-viewer__toolbar button:hover{background:rgba(255,255,255,.24);}
    .prd-image-viewer__stage{flex:1;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center;padding:12px;}
    .prd-image-viewer__stage img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:4px;background:#fff;}
    .prd-image-viewer.is-original .prd-image-viewer__stage{display:block;}
    .prd-image-viewer.is-original .prd-image-viewer__stage img{max-width:none;max-height:none;margin:0 auto;}
    .prd-preview-wrap ul,.prd-preview-wrap ol{margin:12px 0;padding-left:26px;}
    .prd-preview-wrap ul{list-style:disc;}
    .prd-preview-wrap ul ul{margin:4px 0;list-style:circle;}
    .prd-preview-wrap ul ul ul{list-style:square;}
    .prd-preview-wrap li{margin:2px 0;}
    .prd-preview-wrap li > p{margin:6px 0;}
    .prd-mermaid-wrap{margin:16px 0;padding:12px;border:1px solid var(--border);border-radius:12px;background:#fff;overflow:auto;}
    .prd-mermaid-wrap .mermaid{margin:0;min-height:80px;}
    .prd-code-block{margin:12px 0;padding:12px;border-radius:10px;background:#f8fafc;border:1px solid var(--border);overflow:auto;font-size:12px;line-height:1.5;}
    .prd-code-block code{padding:0;background:transparent;border-radius:0;}
    .prd-editor-wrap,.prd-vditor-wrap{flex:1;min-height:0;display:none;overflow:hidden;}
    .prd-editor-wrap.is-on{display:flex;flex-direction:column;}
    .prd-vditor-wrap.is-on{display:flex;flex-direction:column;}
    .prd-vditor-wrap #vditor-root{flex:1;min-height:0;width:100%;}
    .prd-vditor-wrap #vditor-root.vditor{border:0;border-radius:0;}
    .prd-vditor-wrap iframe{flex:0 0 auto !important;width:1px !important;height:1px !important;min-height:0 !important;border:0 !important;background:transparent !important;box-shadow:none !important;border-radius:0 !important;position:absolute !important;left:-10000px !important;top:0 !important;pointer-events:none !important;}
    .proto-upload{margin:0 0 14px;padding:12px;border:1px solid var(--border);border-radius:10px;background:#f8fafc;}
    .proto-upload--external{margin-bottom:16px;}
    .proto-upload__label{display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;}
    .proto-upload input[type="file"],.proto-upload input[type="text"],.proto-upload input[type="url"]{width:100%;margin-bottom:8px;padding:8px;border:1px solid var(--border);border-radius:8px;font-size:13px;box-sizing:border-box;}
    .proto-upload__btn{display:block;width:100%;padding:10px;border-radius:8px;border:1px solid var(--border);background:#fff;font-weight:700;cursor:pointer;font-size:13px;}
    .proto-upload__btn:hover{border-color:#93c5fd;}
    .proto-upload__msg{min-height:18px;font-size:12px;color:var(--muted);margin-top:6px;}
    .proto-modal{position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;padding:16px;}
    .proto-modal.is-open{display:flex;}
    .proto-modal__backdrop{position:absolute;inset:0;background:rgba(15,23,42,.5);}
    .proto-modal__dialog{position:relative;width:100%;max-width:440px;max-height:min(92vh,720px);overflow:auto;background:var(--card);border-radius:14px;box-shadow:0 25px 70px rgba(15,23,42,.28);border:1px solid var(--border);}
    .proto-modal__head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-bottom:1px solid var(--border);}
    .proto-modal__head h2{margin:0;font-size:16px;font-weight:700;}
    .proto-modal__close{border:0;background:transparent;font-size:22px;line-height:1;cursor:pointer;color:var(--muted);padding:2px 8px;border-radius:8px;}
    .proto-modal__close:hover{background:#f1f5f9;color:var(--text);}
    .proto-modal__body{padding:16px;}
    .proto-upload--inmodal{margin-bottom:14px;}
    .proto-upload--inmodal:last-child{margin-bottom:0;}
    .attach-type-tabs{display:flex;gap:8px;margin-bottom:14px;}
    .attach-type-tab{flex:1;padding:8px;border:1px solid var(--border);border-radius:8px;background:#fff;font-size:13px;font-weight:700;color:var(--muted);cursor:pointer;}
    .attach-type-tab.is-active{border-color:var(--primary);background:#eff6ff;color:var(--primary);}
    .attach-block{margin-top:16px;border-top:1px solid var(--border);padding-top:12px;}
    .attach-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;}
    .attach-title{font-size:13px;font-weight:700;color:var(--text);}
    .attach-add-btn{padding:4px 10px;border:1px solid var(--border);border-radius:8px;background:#fff;font-size:12px;font-weight:700;color:var(--primary);cursor:pointer;}
    .attach-add-btn:hover{border-color:#93c5fd;background:#eff6ff;}
    .attach-list{display:flex;flex-direction:column;gap:6px;}
    .attach-empty{font-size:12px;color:var(--muted);padding:6px 0;}
    .attach-item{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:#fff;}
    .attach-item__icon{flex-shrink:0;width:24px;height:24px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;font-size:13px;background:#f1f5f9;}
    .attach-item__main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}
    .attach-item__name{font-size:13px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .attach-item__meta{font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .attach-item__acts{flex-shrink:0;display:flex;gap:4px;}
    .attach-item__acts a,.attach-item__acts button{border:1px solid var(--border);background:#fff;border-radius:6px;padding:3px 8px;font-size:11.5px;font-weight:600;color:var(--muted);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;}
    .attach-item__acts a:hover,.attach-item__acts button:hover{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .attach-item__acts button.is-danger:hover{border-color:#ef4444;color:#ef4444;background:#fef2f2;}
    .attach-msg{min-height:16px;font-size:12px;color:var(--muted);margin-top:6px;}
    body.pm-share .attach-add-btn,body.pm-share .attach-item__acts button{display:none;}
    .comment-panel-shell{flex:1;min-height:0;display:flex;flex-direction:column;}
    .comment-panel-top{flex-shrink:0;padding:12px 14px 0;}
    .comment-panel-body{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:0 14px 14px;-webkit-overflow-scrolling:touch;}
    .comment-card{margin:0 0 12px;padding:0;border:1px solid var(--border);border-radius:12px;background:#fff;overflow:hidden;}
    .comment-card__head{display:flex;align-items:center;gap:8px;padding:10px 14px 8px;}
    .comment-card__avatar{flex-shrink:0;width:28px;height:28px;border-radius:50%;background:linear-gradient(145deg,var(--primary),#6366f1);color:#fff;font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;}
    .comment-card__info{flex:1;min-width:0;}
    .comment-card__author{font-size:13px;font-weight:700;color:var(--text);}
    .comment-card__time{font-size:11px;color:var(--muted);margin-left:8px;}
    .comment-card__del{border:0;background:transparent;color:var(--muted);cursor:pointer;font-size:12px;padding:2px 6px;border-radius:6px;}
    .comment-card__del:hover{background:#fee2e2;color:#b91c1c;}
    .comment-card__body{padding:0 14px 10px;font-size:13px;line-height:1.65;color:#334155;white-space:pre-wrap;word-break:break-word;}
    .comment-card__actions{padding:0 14px 10px;display:flex;gap:12px;}
    .comment-card__reply-btn{border:0;background:transparent;color:var(--primary);cursor:pointer;font-size:12px;font-weight:600;padding:0;}
    .comment-card__reply-btn:hover{text-decoration:underline;}
    .comment-replies{margin:0 0 0 20px;padding:0 0 0 12px;border-left:2px solid #e2e8f0;}
    .comment-reply-card{margin:0 0 10px;padding:8px 12px;border:1px solid #f1f5f9;border-radius:10px;background:#f8fafc;}
    .comment-reply-card .comment-card__head{padding:0 0 4px;}
    .comment-reply-card .comment-card__body{padding:0;font-size:12px;}
    .comment-reply-card .comment-card__actions{padding:4px 0 0;gap:8px;}
    .comment-form{padding:14px;border-top:1px solid var(--border);background:#f8fafc;flex-shrink:0;}
    .comment-form__row{display:flex;gap:8px;margin:0 0 8px;}
    .comment-form__author{flex:0 0 100px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:13px;outline:none;}
    .comment-form__author:focus{border-color:var(--primary);box-shadow:0 0 0 2px rgba(37,99,235,.12);}
    .comment-form__input{flex:1;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:13px;font-family:inherit;resize:vertical;min-height:60px;max-height:120px;outline:none;}
    .comment-form__input:focus{border-color:var(--primary);box-shadow:0 0 0 2px rgba(37,99,235,.12);}
    .comment-form__submit{width:100%;padding:10px;border:0;border-radius:8px;background:var(--primary);color:#fff;font-weight:700;font-size:13px;cursor:pointer;}
    .comment-form__submit:hover{filter:brightness(1.06);}
    .comment-form__submit:disabled{opacity:.5;cursor:not-allowed;}
    .comment-form__msg{font-size:12px;color:var(--muted);margin-top:6px;min-height:16px;}
    .comment-empty{padding:18px;border:1px dashed var(--border);border-radius:12px;color:var(--muted);font-size:13px;line-height:1.7;background:#fff;text-align:center;}
    .comment-inline-form{margin:8px 0 0;padding:8px;border:1px solid var(--border);border-radius:8px;background:#fff;}
    .comment-inline-form textarea{width:100%;padding:6px 8px;border:1px solid var(--border);border-radius:6px;font-size:12px;font-family:inherit;resize:vertical;min-height:40px;max-height:80px;outline:none;margin:0 0 6px;box-sizing:border-box;}
    .comment-inline-form textarea:focus{border-color:var(--primary);}
    .comment-inline-form__btns{display:flex;gap:6px;justify-content:flex-end;}
    .comment-inline-form__btns button{padding:5px 12px;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;}
    .comment-inline-form__cancel{border:1px solid var(--border);background:#fff;color:var(--muted);}
    .comment-inline-form__send{border:0;background:var(--primary);color:#fff;}
    .panel[data-panel="comment"].is-active{padding:0;overflow:hidden;}
    /* ===== 画板 panel ===== */
    .panel[data-panel="board"].is-active{padding:0;overflow:hidden;}
    .board-panel-shell{flex:1;min-height:0;display:flex;flex-direction:column;}
    .board-panel-top{padding:12px 16px;border-bottom:1px solid var(--border);background:#fff;}
    .board-panel-top .hint{margin:0 0 8px;}
    .board-new-btn{width:100%;padding:8px;border:1px dashed var(--primary);border-radius:8px;background:#eff6ff;color:var(--primary);font-weight:700;font-size:13px;cursor:pointer;}
    .board-new-btn:hover{background:var(--primary);color:#fff;border-style:solid;}
    .board-panel-body{flex:1;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:8px;}
    .board-empty{padding:18px;border:1px dashed var(--border);border-radius:10px;color:var(--muted);font-size:13px;text-align:center;background:#fff;}
    .board-item{display:flex;gap:10px;padding:8px;border:1px solid var(--border);border-radius:10px;background:#fff;cursor:pointer;align-items:center;transition:border-color .15s,box-shadow .15s;}
    .board-item:hover{border-color:var(--primary);}
    .board-item.is-active{border-color:var(--primary);background:#eff6ff;box-shadow:0 0 0 2px rgba(37,99,235,.12);}
    .board-item__thumb{flex:0 0 64px;height:48px;border-radius:6px;background:#f1f5f9 center/contain no-repeat;border:1px solid var(--border);}
    .board-item__main{flex:1;min-width:0;}
    .board-item__name{font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    .board-item__name input{width:100%;font-size:13px;font-weight:600;border:1px solid var(--primary);border-radius:4px;padding:1px 4px;outline:none;font-family:inherit;}
    .board-item__time{font-size:11px;color:var(--muted);margin-top:2px;}
    .board-item__actions{display:flex;gap:4px;}
    .board-item__btn{border:0;background:transparent;font-size:14px;cursor:pointer;color:var(--muted);padding:4px;border-radius:6px;line-height:1;}
    .board-item__btn:hover{background:#f1f5f9;color:var(--text);}
    .board-item__btn.is-danger:hover{background:#fee2e2;color:#b91c1c;}
    /* ===== 画板 viewport ===== */
    .board-canvas-shell{display:flex;flex-direction:column;height:100%;min-height:0;background:#f8fafc;}
    .board-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 12px;background:#fff;border-bottom:1px solid var(--border);}
    .board-toolbar__group{display:flex;align-items:center;gap:2px;padding:0 6px;border-right:1px solid var(--border);}
    .board-toolbar__group:last-child{border-right:0;}
    .board-tool-btn{padding:6px 10px;border:1px solid transparent;border-radius:6px;background:transparent;cursor:pointer;font-size:13px;color:var(--text);display:inline-flex;align-items:center;gap:4px;font-weight:600;}
    .board-tool-btn:hover{background:#f1f5f9;}
    .board-tool-btn.is-active{background:var(--primary);color:#fff;}
    .board-tool-btn.is-danger:hover{background:#fee2e2;color:#b91c1c;}
    .board-color-swatch{width:22px;height:22px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px var(--border);cursor:pointer;padding:0;}
    .board-color-swatch.is-active{box-shadow:0 0 0 2px var(--primary);}
    .board-stroke-btn{padding:6px 10px;border:1px solid var(--border);background:#fff;border-radius:6px;cursor:pointer;font-size:11px;color:var(--muted);font-weight:600;}
    .board-stroke-btn.is-active{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .board-canvas-wrap{flex:1;min-height:0;overflow:auto;display:flex;justify-content:center;align-items:flex-start;padding:16px;background:#e2e8f0;}
    .board-canvas-host{background:#fff;box-shadow:0 4px 12px rgba(15,23,42,.08);border-radius:4px;}
    .board-status{margin-left:auto;font-size:12px;color:var(--muted);font-weight:600;}
    .board-empty-state{flex:1;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:14px;text-align:center;padding:40px;}
    .brand__row{display:flex;align-items:flex-start;gap:10px;}
    .brand__row h1{flex:1;min-width:0;}
    .sub-btn{flex-shrink:0;margin-top:2px;padding:6px 12px;border:1px solid var(--border);border-radius:8px;background:#fff;color:var(--muted);font-size:12px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:4px;transition:border-color .15s,color .15s,background .15s;}
    .sub-btn:hover{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .sub-btn.is-subscribed{border-color:var(--accent);color:var(--accent);background:#dcfce7;}
    .sub-popover{display:none;position:absolute;top:100%;right:0;z-index:120;width:320px;max-height:80vh;background:var(--card);border:1px solid var(--border);border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.15);overflow:hidden;}
    .sub-popover.is-open{display:flex;flex-direction:column;}
    .sub-popover__head{padding:10px 14px;border-bottom:1px solid var(--border);font-size:13px;font-weight:700;display:flex;justify-content:space-between;align-items:center;}
    .sub-popover__close{border:0;background:transparent;font-size:18px;cursor:pointer;color:var(--muted);padding:0 4px;}
    .sub-popover__body{flex:1;min-height:60px;max-height:160px;overflow-y:auto;padding:10px 14px;}
    .sub-popover__empty{color:var(--muted);font-size:12px;text-align:center;padding:12px 0;}
    .sub-item{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #f1f5f9;}
    .sub-item:last-child{border-bottom:0;}
    .sub-item__info{flex:1;font-size:12px;color:var(--text);}
    .sub-item__id{color:var(--muted);font-size:11px;}
    .sub-item__del{border:0;background:transparent;color:var(--muted);font-size:11px;cursor:pointer;padding:2px 4px;}
    .sub-item__del:hover{color:#b91c1c;}
    .sub-popover__form{flex-shrink:0;overflow-y:auto;padding:10px 14px;border-top:1px solid var(--border);background:#f8fafc;}
    .sub-popover__form-row{display:flex;gap:6px;margin:0 0 6px;}
    .sub-popover__form-row input{flex:1;padding:6px 8px;border:1px solid var(--border);border-radius:6px;font-size:12px;outline:none;}
    .sub-popover__form-row input:focus{border-color:var(--primary);}
    .sub-popover__form button{width:100%;padding:7px;border:0;border-radius:6px;background:var(--primary);color:#fff;font-size:12px;font-weight:600;cursor:pointer;}
    .sub-popover__form button:hover{filter:brightness(1.06);}
    .sub-popover__types{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 4px;font-size:12px;}
    .sub-popover__types label{display:flex;align-items:center;gap:4px;cursor:pointer;color:#334155;}
    .sub-item__types{display:flex;gap:4px;flex-wrap:wrap;margin-top:3px;}
    .sub-item__type{font-size:10px;padding:1px 6px;border-radius:8px;background:#e0f2fe;color:#0369a1;}
    .sub-popover__msg{font-size:11px;color:var(--muted);margin-top:4px;min-height:14px;}
    .brand{position:relative;}
    /* === PM Element Inspector === */
    .toolbar #view-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .pm-inspector-btn{padding:6px 12px;border-radius:8px;border:1px solid var(--border);background:#fff;color:var(--muted);font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;flex-shrink:0;}
    .pm-inspector-btn:hover{border-color:var(--primary);color:var(--primary);background:#eff6ff;}
    .pm-inspector-btn.is-on{border-color:var(--primary);color:#fff;background:var(--primary);}
    .pm-inspector-btn svg{width:13px;height:13px;}
    .pm-inspector-panel{position:fixed;top:64px;right:24px;z-index:9999;width:440px;max-height:72vh;background:#fff;border:1px solid var(--border);border-radius:12px;box-shadow:0 12px 36px rgba(15,23,42,.18);display:flex;flex-direction:column;overflow:hidden;font-size:13px;}
    .pm-inspector-panel[hidden]{display:none;}
    .pm-inspector-panel__head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--border);background:#f8fafc;}
    .pm-inspector-panel__head strong{font-size:13px;color:var(--text);}
    .pm-inspector-panel__close{background:transparent;border:0;font-size:20px;line-height:1;cursor:pointer;color:var(--muted);padding:0 6px;border-radius:4px;}
    .pm-inspector-panel__close:hover{background:#e2e8f0;color:var(--text);}
    .pm-inspector-panel__body{flex:1;overflow-y:auto;padding:12px 14px;}
    .pm-inspector-row{display:grid;grid-template-columns:64px 1fr;gap:8px;align-items:start;margin-bottom:10px;}
    .pm-inspector-row label{font-size:10.5px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.4px;padding-top:3px;}
    .pm-inspector-row code{font-family:ui-monospace,Consolas,Menlo,monospace;font-size:12px;background:#f1f5f9;padding:2px 6px;border-radius:4px;color:var(--text);word-break:break-all;}
    .pm-inspector-row code.is-block{display:block;line-height:1.55;}
    .pm-inspector-row pre{margin:0;background:#0f172a;color:#e2e8f0;padding:8px 10px;border-radius:6px;font-family:ui-monospace,Consolas,Menlo,monospace;font-size:11.5px;line-height:1.5;white-space:pre-wrap;word-break:break-all;max-height:120px;overflow-y:auto;}
    .pm-inspector-styles{display:flex;flex-direction:column;gap:3px;max-height:160px;overflow-y:auto;background:#f8fafc;padding:6px 8px;border-radius:6px;}
    .pm-inspector-style-row{font-size:11.5px;line-height:1.5;font-family:ui-monospace,Consolas,Menlo,monospace;}
    .pm-inspector-style-row b{color:#4f46e5;font-weight:600;}
    .pm-inspector-style-row span{color:var(--text);}
    .pm-inspector-panel__foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid var(--border);background:#f8fafc;}
    .pm-inspector-panel__foot button{flex:1;padding:7px 12px;border-radius:6px;border:1px solid var(--border);background:#fff;font-size:12.5px;font-weight:600;cursor:pointer;color:var(--text);}
    .pm-inspector-panel__foot button[data-action="copy"]{background:var(--primary);color:#fff;border-color:var(--primary);}
    .pm-inspector-panel__foot button[data-action="copy"]:hover{filter:brightness(1.06);}
    .pm-inspector-panel__foot button[data-action="continue"]:hover{background:#eef2ff;border-color:#c7d2fe;color:#4f46e5;}
    .pm-inspector-toast{position:fixed;top:64px;left:50%;transform:translateX(-50%) translateY(-8px);background:#0f172a;color:#fff;padding:10px 18px;border-radius:8px;font-size:13px;font-weight:600;z-index:10000;opacity:0;transition:opacity .2s,transform .2s;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,.2);}
    .pm-inspector-toast.is-show{opacity:1;transform:translateX(-50%) translateY(0);}
  </style>
  <style>${fs.readFileSync(path.join(WEB_ROOT, "js", "prototype-comments.css"), "utf8")}</style>
  <script>${fs.readFileSync(path.join(WEB_ROOT, "js", "prototype-comments.js"), "utf8")}</script>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/vditor@3.10.4/dist/index.css" />
  <script src="https://cdn.jsdelivr.net/npm/vditor@3.10.4/dist/index.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/mermaid@10.9.3/dist/mermaid.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/fabric@5.3.0/dist/fabric.min.js"></script>
</head>
<body class="${shareMode ? "pm-share" : ""}">
  <div class="review-shell">
    <aside class="side">
      <header class="brand">
        <div class="brand__row">
          <h1>${escapeHtml(title)} - 原型预览台</h1>
          <button class="sub-btn" id="sub-toggle" type="button" title="订阅更新通知">&#128276; 订阅</button>
        </div>
        <ul class="meta">
          <li>所属业务：${escapeHtml(business)}</li>
          <li>所属迭代：${escapeHtml(iteration)}</li>
          <li>状态：${escapeHtml(status)}</li>
        </ul>
        <div class="sub-popover" id="sub-popover">
          <div class="sub-popover__head">
            <span>订阅通知 — 更新时企微提醒</span>
            <button class="sub-popover__close" id="sub-popover-close" type="button">&times;</button>
          </div>
          <div class="sub-popover__body" id="sub-list"></div>
          <div class="sub-popover__form">
            <div style="font-size:11px;font-weight:700;color:var(--muted);margin:0 0 6px;">订阅类型</div>
            <div class="sub-popover__types" id="sub-types">
              <label><input type="checkbox" class="sub-type" value="prd" checked /> PRD更新</label>
              <label><input type="checkbox" class="sub-type" value="prototype" checked /> 原型变动</label>
              <label><input type="checkbox" class="sub-type" value="annotation" checked /> 批注更新</label>
            </div>
            <div style="font-size:11px;font-weight:700;color:var(--muted);margin:8px 0 6px;">个人订阅 — 默认你自己，可改 userId 订阅他人</div>
            <div class="sub-popover__form-row">
              <input type="text" id="sub-userid" placeholder="企微 userId" maxlength="64" />
              <input type="text" id="sub-nickname" placeholder="昵称" maxlength="20" />
            </div>
            <button type="button" id="sub-add">订阅此需求</button>
            <div class="sub-popover__msg" id="sub-msg"></div>
            <div class="sub-popover__hook" id="sub-hook-block" style="display:none;margin-top:10px;padding-top:10px;border-top:1px dashed var(--border);">
              <div style="font-size:11px;font-weight:700;color:var(--muted);margin:0 0 6px;">本需求群机器人 Webhook</div>
              <input type="text" id="sub-hook-url" placeholder="留空=本需求不发群消息" style="width:100%;padding:6px 8px;border:1px solid var(--border);border-radius:6px;font-size:12px;outline:none;box-sizing:border-box;" />
              <button type="button" id="sub-hook-save" style="margin-top:6px;">保存群机器人</button>
              <div class="sub-popover__msg" id="sub-hook-msg"></div>
            </div>
          </div>
        </div>
      </header>
      <nav class="tabs" aria-label="原型预览导航">
        <button class="tab is-active" type="button" data-tab="list">列表</button>
        <button class="tab" type="button" data-tab="prd">PRD</button>
        <button class="tab" type="button" data-tab="anno">批注</button>
        <button class="tab" type="button" data-tab="comment">评论</button>
        <button class="tab" type="button" data-tab="board">画板</button>
      </nav>
      <section class="panel is-active" data-panel="list">
        <div class="list-panel-body">
        <p class="hint">选择列表项在右侧预览。<span id="readonly-list-tip">点击下方「添加原型」可上传本地 HTML 至 <code>原型示例/</code>，或添加 Axure 等云端链接（须以 <code>http://</code> 或 <code>https://</code> 开头）。</span></p>
        <div id="page-list"></div>
        <div id="proto-list-msg" class="proto-upload__msg" style="margin-top:4px"></div>
        </div>
        <div class="list-panel-footer">
          <button type="button" class="proto-add-footer-btn" id="proto-add-open">添加原型</button>
        </div>
      </section>
      <section class="panel" data-panel="prd">
        <p class="hint">点击 PRD 后，右侧加载 \`需求文档.md\`；可切换「阅读 / 编辑 / Markdown」，保存后写入同目录下的 Markdown 文件；支持下载当前 PRD 为 .md 文件。</p>
        <button class="page-item" type="button" id="open-prd">查看需求文档</button>
        <div class="attach-block">
          <div class="attach-head">
            <span class="attach-title">附件</span>
            <button type="button" class="attach-add-btn" id="attach-add-open">+ 添加附件</button>
          </div>
          <div id="attach-list" class="attach-list"></div>
          <div id="attach-msg" class="attach-msg"></div>
        </div>
      </section>
      <section class="panel" data-panel="anno">
        <div class="anno-panel-shell">
          <div class="anno-panel-top">
            <p class="hint">点击「选取元素添加批注」，再点选右侧页面中的标题、按钮或卡片，即可填写批注。保存后写入当前页 <code>.html.yml</code>；首次保存会创建文件。按 Esc 可取消选取。</p>
            <div class="anno-toolbar">
              <button type="button" data-anno-mode="preview" class="is-active">预览</button>
              <button type="button" data-anno-mode="edit">修改</button>
              <button type="button" id="anno-add" aria-pressed="false">选取元素添加批注</button>
              <button type="button" class="anno-save" id="anno-save">保存</button>
              <span class="anno-msg" id="anno-msg"></span>
            </div>
          </div>
          <div class="anno-panel-body">
            <div id="annotation-preview" class="anno-cards-scroll"></div>
            <details id="anno-advanced" class="anno-advanced" style="display:none">
              <summary>YAML 源码（高级）</summary>
              <textarea id="anno-editor" class="anno-editor" spellcheck="false"></textarea>
            </details>
          </div>
        </div>
      </section>
      <section class="panel" data-panel="comment">
        <div class="comment-panel-shell">
          <div class="comment-panel-top">
            <p class="hint">对原型或需求的评论与讨论，支持回复。评论在只读分享模式下也可使用。</p>
          </div>
          <div class="comment-panel-body" id="comment-list">
            <div class="comment-empty">暂无评论</div>
          </div>
          <div class="comment-form" id="comment-form">
            <div class="comment-form__row">
              <input type="text" class="comment-form__author" id="comment-author" placeholder="昵称" maxlength="20" />
              <textarea class="comment-form__input" id="comment-content" placeholder="写下你的评论…" maxlength="2000"></textarea>
            </div>
            <button type="button" class="comment-form__submit" id="comment-submit">发表评论</button>
            <div class="comment-form__msg" id="comment-msg"></div>
          </div>
        </div>
      </section>
      <section class="panel" data-panel="board">
        <div class="board-panel-shell">
          <div class="board-panel-top">
            <p class="hint">快速勾勒草稿截图，给 UI / 研发对齐思路。每个文档单独保留历史画板，本地浏览器保存。</p>
            <button type="button" class="board-new-btn" id="board-new">＋ 新建画板</button>
          </div>
          <div class="board-panel-body" id="board-list">
            <div class="board-empty">暂无画板，点击上方「新建画板」开始</div>
          </div>
        </div>
      </section>
    </aside>
    <main class="main">
      <button class="side-collapse-toggle" id="side-collapse" type="button" title="折叠工作台" aria-label="折叠/展开工作台" aria-expanded="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
      </button>
      <div class="toolbar">
        <strong id="view-title">请选择原型页面</strong>
        <a id="open-new" href="#" target="_blank" rel="noopener" style="display:none">新窗口打开</a>
        ${shareMode ? '<span class="share-badge" title="这是一个只读分享链接">🔗 只读分享</span>' : '<button id="share-toggle" class="share-toggle" type="button" title="生成只读分享链接" style="display:none">🔗 分享</button>'}
        <button id="ai-toggle" class="ai-toggle" type="button" title="打开 AI 助手">💬 AI 助手</button>
      </div>
      <div class="viewport" id="viewport"></div>
    </main>
    <aside class="ai-panel" id="ai-panel" hidden>
      <header class="ai-panel__head">
        <h2>AI 助手</h2>
        <span class="ai-panel__status" id="ai-status">就绪</span>
        <button class="ai-panel__hist" id="ai-new" type="button" title="开始新会话">+ 新会话</button>
        <button class="ai-panel__hist" id="ai-hist-btn" type="button" title="历史会话">历史 ▾</button>
        <button class="ai-panel__close" id="ai-close" type="button" aria-label="关闭">×</button>
      </header>
      <div class="ai-panel__hist-pop" id="ai-hist-pop" hidden>
        <div id="ai-hist-list"></div>
        <div class="ai-panel__hist-empty" id="ai-hist-empty" hidden>暂无历史会话</div>
      </div>
      <div class="ai-panel__ctx">
        <label><input type="checkbox" id="ai-ctx-prd" checked> 带 PRD</label>
        <label><input type="checkbox" id="ai-ctx-page" checked> 带当前页 HTML</label>
      </div>
      <div class="ai-panel__messages" id="ai-messages"></div>
      <form class="ai-panel__form" id="ai-form">
        <span class="ai-inline-status" id="ai-inline-status"><span class="ai-inline-spinner"></span><span id="ai-inline-status-text">处理中…</span></span>
        <div class="ai-textarea-wrap" id="ai-ta-wrap">
          <textarea id="ai-input" placeholder="问点什么，或让 AI 改原型/PRD/批注…（Ctrl+Enter 发送，可粘贴/拖拽截图）"></textarea>
        </div>
        <div class="ai-thumbs" id="ai-thumbs"></div>
        <div class="ai-token-hint" id="ai-token-hint" hidden>
          API 助手需先配置 Token：请到工作台右上角 → <a id="ai-settings-link" href="/ai-settings" target="_blank" rel="noopener">AI API 设置</a>
        </div>
        <input type="file" id="ai-file" multiple hidden />
        <div class="ai-panel__btns">
          <div class="ai-controls">
            <select class="ai-drawer-select ai-drawer-select--engine" id="ai-engine" title="选择引擎" aria-label="选择引擎">
              <option value="claude_cli">Claude Code</option>
              <option value="llm_api">API 助手</option>
            </select>
            <select class="ai-drawer-select ai-drawer-select--model" id="ai-model-select" title="选择模型" hidden aria-label="选择模型"></select>
          </div>
          <button type="button" class="ai-attach-btn" id="ai-attach" title="添加图片或文件（也可粘贴/拖拽）">📎 文件</button>
          <button type="submit" id="ai-send">发送</button>
        </div>
      </form>
    </aside>
  </div>
  <div id="proto-add-modal" class="proto-modal" aria-hidden="true">
    <div class="proto-modal__backdrop" id="proto-add-backdrop"></div>
    <div class="proto-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="proto-add-dialog-title">
      <div class="proto-modal__head">
        <h2 id="proto-add-dialog-title">添加原型</h2>
        <button type="button" class="proto-modal__close" id="proto-add-close" aria-label="关闭">×</button>
      </div>
      <div class="proto-modal__body">
        <div class="proto-upload proto-upload--inmodal">
          <span class="proto-upload__label">本地 HTML</span>
          <input type="file" id="proto-html-file" accept=".html,text/html" />
          <button class="proto-upload__btn" type="button" id="proto-html-upload">上传到原型示例</button>
          <div class="proto-upload__msg" id="proto-html-msg"></div>
        </div>
        <div class="proto-upload proto-upload--external proto-upload--inmodal">
          <span class="proto-upload__label">云端原型（Axure 等）</span>
          <input type="text" id="proto-ext-title" placeholder="列表显示名称" />
          <input type="url" id="proto-ext-url" placeholder="http(s)://… 分享链接" />
          <button class="proto-upload__btn" type="button" id="proto-ext-add">添加云端地址</button>
          <div class="proto-upload__msg" id="proto-ext-msg"></div>
        </div>
      </div>
    </div>
  </div>
  <div id="attach-modal" class="proto-modal" aria-hidden="true">
    <div class="proto-modal__backdrop" id="attach-backdrop"></div>
    <div class="proto-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="attach-modal-title">
      <div class="proto-modal__head">
        <h2 id="attach-modal-title">添加附件</h2>
        <button type="button" class="proto-modal__close" id="attach-close" aria-label="关闭">×</button>
      </div>
      <div class="proto-modal__body">
        <div class="attach-type-tabs" id="attach-type-tabs">
          <button type="button" class="attach-type-tab is-active" data-atype="file">文件</button>
          <button type="button" class="attach-type-tab" data-atype="url">URL 链接</button>
        </div>
        <div class="proto-upload proto-upload--inmodal">
          <span class="proto-upload__label">展示名称（备注）</span>
          <input type="text" id="attach-name" placeholder="例如：竞品调研报告" maxlength="200" />
          <div id="attach-file-row">
            <span class="proto-upload__label">选择文件（最大 50MB）</span>
            <input type="file" id="attach-file" />
          </div>
          <div id="attach-url-row" style="display:none">
            <span class="proto-upload__label">链接地址</span>
            <input type="url" id="attach-url" placeholder="http(s)://… 链接地址" />
          </div>
          <button class="proto-upload__btn" type="button" id="attach-submit">保存附件</button>
          <div class="proto-upload__msg" id="attach-modal-msg"></div>
        </div>
      </div>
    </div>
  </div>
  <script>
    var prototypePages = ${JSON.stringify(pages)};
    var currentPage = prototypePages[0] || null;
    var viewport = document.getElementById("viewport");
    var viewTitle = document.getElementById("view-title");
    var openNew = document.getElementById("open-new");
    var currentAnnotations = [];
    var annoRawText = "";
    var annoMode = "preview";
    var activeAnnoIdx = -1;
    var annoPickCleanup = null;
    var annoLoadRequest = 0;
    var annoSaveInFlight = false;
    var prdDocumentId = ${JSON.stringify(String(doc && doc.id ? doc.id : ""))};
    var prdDocTitle = ${JSON.stringify(title)};
    try {
      var __sp = new URLSearchParams(location.search);
      var __qd = (__sp.get("documentId") || "").trim();
      if (__qd) prdDocumentId = __qd;
    } catch (e0) {}
    var prdRawText = "";
    var prdSavedText = null;
    var prdSaveInFlight = null;
    var prdNavigationInFlight = null;
    var prdNextNavigation = null;
    var prdRichBaseline = "";
    var prdRichBaselineText = "";
    var prdMode = "read";
    var prdTraceabilityBlock = "";
    var prdAssetsUrlBase = ${JSON.stringify(String(opts.prdAssetsUrlBase || ""))};
    var vditorInst = null;
    var vditorReady = false;
    var prdResizeObs = null;
    var __PM_SERVER_PORT = ${JSON.stringify(String(PORT))};
    var __PM_VIEWER_ACCOUNT_KIND = ${JSON.stringify(viewerAccountKind)};
    var __PM_VIEWER_GRANTED = ${JSON.stringify(viewerGranted)};
    var __PM_VIEWER_PLAN_TIER = ${JSON.stringify(viewerPlanTier)};
    var __PM_VIEWER_SSO_WX_UID = ${JSON.stringify(viewerSsoWxUid)};
    var __PM_VIEWER_NAME = ${JSON.stringify(viewerName)};
    var __PM_SHARE_MODE = ${JSON.stringify(shareMode)};
    function pmViewerPlanAllowsAi() {
      return __PM_VIEWER_PLAN_TIER === "plus" || __PM_VIEWER_PLAN_TIER === "pro";
    }
    function pmViewerHasPerm(permId) {
      if (__PM_VIEWER_GRANTED === null) return true;
      if (!Array.isArray(__PM_VIEWER_GRANTED)) return true;
      for (var i = 0; i < __PM_VIEWER_GRANTED.length; i++) {
        if (__PM_VIEWER_GRANTED[i] === permId) return true;
      }
      return false;
    }
    function pmFetch(path, opts) {
      var o = Object.assign({}, opts || {});
      var h = Object.assign({}, (opts && opts.headers) || {});
      o.headers = h;
      // 鉴权由 HttpOnly Cookie 承担；跨源也带上 cookie
      if (!o.credentials) o.credentials = "include";
      return fetch(pmApiUrl(path), o);
    }
    function pmMetaApiOrigin() {
      try {
        var m = document.querySelector('meta[name="pm-api-origin"]');
        if (!m) return "";
        var c = (m.getAttribute("content") || "").trim();
        while (c.length && c.charAt(c.length - 1) === "/") c = c.slice(0, -1);
        return c;
      } catch (em) {
        return "";
      }
    }
    function pmFallbackApiBase(loc) {
      var host = loc && loc.hostname ? loc.hostname : "127.0.0.1";
      if (!host) host = "127.0.0.1";
      var proto = loc && loc.protocol === "https:" ? "https:" : "http:";
      return proto + "//" + host + ":" + __PM_SERVER_PORT;
    }
    function pmApiUrl(p) {
      var path = p && p.charAt(0) === "/" ? p : "/" + String(p || "");
      var base = "";
      try {
        if (typeof window.PM_API_BASE !== "undefined" && window.PM_API_BASE != null) {
          var s = String(window.PM_API_BASE).trim();
          while (s.length && s.charAt(s.length - 1) === "/") s = s.slice(0, -1);
          if (s) base = s;
        }
      } catch (eB) {}
      var loc = window.location;
      if (!base) base = pmMetaApiOrigin();
      if (loc && (loc.protocol === "http:" || loc.protocol === "https:") && loc.origin) {
        base = loc.origin;
      }
      var full = "";
      if (base) {
        full = base + path;
      } else if (!loc || loc.protocol === "file:") {
        full = "http://127.0.0.1:" + __PM_SERVER_PORT + path;
      } else {
        full = pmFallbackApiBase(loc) + path;
      }
      return full;
    }
    function readJsonFromApiResponse(r) {
      return r.text().then(function (text) {
        var trimmed = (text || "").replace(/^\\s+/, "");
        var j;
        try {
          j = trimmed ? JSON.parse(trimmed) : {};
        } catch (eJ) {
          if (trimmed && trimmed.charAt(0) === "<") {
            throw new Error(
              "接口返回了网页而不是 JSON（实际请求：" +
                (r.url || "") +
                "）。请从「npm start」打开的工作台再进入预览台；若本页在 Live Server 等其它端口，请设置 window.PM_API_BASE，或修改本页 head 中的 pm-api-origin（meta）为带端口的 API 根地址，例如 http://127.0.0.1:" +
                __PM_SERVER_PORT +
                "。"
            );
          }
          throw new Error(trimmed ? trimmed.slice(0, 160) : String(eJ && eJ.message ? eJ.message : eJ));
        }
        if (!r.ok) throw new Error((j && j.error) || "HTTP " + r.status);
        return j;
      });
    }

    function esc(s){return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
    function prototypeFrameSrc(file){
      var base = String(file || "").split("#")[0];
      return base ? base + "#buy" : "";
    }
    var __pmAnnoWire = { frameReady: false, dataReady: false, token: 0 };
    function resetAnnoWireState(){
      stopAnnoElementPick();
      annoLoadRequest++;
      __pmAnnoWire.frameReady = false;
      __pmAnnoWire.dataReady = false;
      __pmAnnoWire.token = (__pmAnnoWire.token || 0) + 1;
    }
    function annotationFetchUrl(filename){
      var f = String(filename || "").trim();
      if (!f) return "";
      if (prdDocumentId) {
        return pmApiUrl(
          "/api/prd/prototype-annotation-yaml?documentId=" +
            encodeURIComponent(prdDocumentId) +
            "&filename=" +
            encodeURIComponent(f)
        );
      }
      try {
        var baseEl = document.querySelector("base[href]");
        if (baseEl && baseEl.href) return new URL(f, baseEl.href).href;
      } catch (eU) {}
      return f;
    }
    function closeProtoAddModal(){
      var m = document.getElementById("proto-add-modal");
      if (!m) return;
      m.classList.remove("is-open");
      m.setAttribute("aria-hidden", "true");
    }
    function openProtoAddModal(){
      var m = document.getElementById("proto-add-modal");
      if (!m) return;
      m.classList.add("is-open");
      m.setAttribute("aria-hidden", "false");
    }
    function wireProtoAddModal(){
      var m = document.getElementById("proto-add-modal");
      var ob = document.getElementById("proto-add-open");
      var bd = document.getElementById("proto-add-backdrop");
      var cl = document.getElementById("proto-add-close");
      if (!pmViewerHasPerm("prd.prototype.page.create")) {
        if (ob) ob.style.display = "none";
        if (m) m.remove();
        return;
      }
      if (ob) {
        ob.onclick = function(){ openProtoAddModal(); };
      }
      function off(){ closeProtoAddModal(); }
      if (bd) bd.onclick = off;
      if (cl) cl.onclick = off;
      document.addEventListener("keydown", function(ev){
        if (!m || !m.classList.contains("is-open")) return;
        if (ev.key === "Escape") off();
      });
    }
    // ===== PRD 文档附件管理 =====
    var attachItems = [];
    var attachType = "file";   // 弹窗当前类型：file | url
    var attachEditing = null;  // 编辑中的附件对象；null 表示新增
    function setAttachMsg(t){ var el = document.getElementById("attach-msg"); if (el) el.textContent = t || ""; }
    function setAttachModalMsg(t){ var el = document.getElementById("attach-modal-msg"); if (el) el.textContent = t || ""; }
    function attachHumanSize(n){
      n = Number(n || 0);
      if (n <= 0) return "";
      if (n < 1024) return n + " B";
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
      return (n / 1024 / 1024).toFixed(1) + " MB";
    }
    function renderAttachments(){
      var root = document.getElementById("attach-list");
      if (!root) return;
      if (!attachItems.length){
        root.innerHTML = '<div class="attach-empty">暂无附件。可添加文件（支持下载）或 URL 链接（可点击）。</div>';
        return;
      }
      var canEdit = !__PM_SHARE_MODE && pmViewerHasPerm("prd.prototype.attachment.edit");
      var canDel = !__PM_SHARE_MODE && pmViewerHasPerm("prd.prototype.attachment.delete");
      root.innerHTML = attachItems.map(function(a){
        var isFile = a.kind === "file";
        var icon = isFile ? "📄" : "🔗";
        var meta = isFile
          ? esc((a.originalName || "") + (a.sizeBytes ? " · " + attachHumanSize(a.sizeBytes) : ""))
          : esc(a.url || "");
        var open = isFile
          ? '<a href="' + esc(pmApiUrl("/api/prd/attachment-download?documentId=" + encodeURIComponent(prdDocumentId) + "&id=" + encodeURIComponent(a.id))) + '" title="下载">下载</a>'
          : '<a href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer" title="打开链接">打开</a>';
        var acts = open;
        if (canEdit) acts += '<button type="button" data-aact="edit" title="编辑名称">编辑</button>';
        if (canDel) acts += '<button type="button" data-aact="del" class="is-danger" title="删除">删除</button>';
        return '<div class="attach-item" data-aid="' + esc(a.id) + '">' +
          '<span class="attach-item__icon">' + icon + '</span>' +
          '<div class="attach-item__main"><span class="attach-item__name" title="' + esc(a.name) + '">' + esc(a.name) + '</span>' +
          '<span class="attach-item__meta" title="' + meta + '">' + meta + '</span></div>' +
          '<div class="attach-item__acts">' + acts +
          '</div></div>';
      }).join("");
      Array.prototype.forEach.call(root.querySelectorAll(".attach-item"), function(el){
        var aid = el.getAttribute("data-aid");
        var item = attachItems.filter(function(x){ return x.id === aid; })[0];
        var eb = el.querySelector('[data-aact="edit"]');
        var db = el.querySelector('[data-aact="del"]');
        if (eb) eb.onclick = function(){ openAttachModal(item); };
        if (db) db.onclick = function(){ deleteAttachment(item); };
      });
    }
    function loadAttachments(){
      if (!prdDocumentId) return;
      pmFetch("/api/prd/attachments?documentId=" + encodeURIComponent(prdDocumentId))
        .then(readJsonFromApiResponse)
        .then(function(j){ attachItems = (j && j.items) || []; renderAttachments(); })
        .catch(function(e){ setAttachMsg(String(e.message || e)); });
    }
    function setAttachType(t){
      attachType = t === "url" ? "url" : "file";
      Array.prototype.forEach.call(document.querySelectorAll(".attach-type-tab"), function(b){
        b.classList.toggle("is-active", b.getAttribute("data-atype") === attachType);
      });
      var fr = document.getElementById("attach-file-row");
      var ur = document.getElementById("attach-url-row");
      if (fr) fr.style.display = attachType === "file" ? "" : "none";
      if (ur) ur.style.display = attachType === "url" ? "" : "none";
    }
    function openAttachModal(editItem){
      var m = document.getElementById("attach-modal");
      if (!m) return;
      attachEditing = editItem || null;
      setAttachModalMsg("");
      var titleEl = document.getElementById("attach-modal-title");
      var tabs = document.getElementById("attach-type-tabs");
      var nameEl = document.getElementById("attach-name");
      var fileEl = document.getElementById("attach-file");
      var urlEl = document.getElementById("attach-url");
      var fr = document.getElementById("attach-file-row");
      if (attachEditing){
        if (titleEl) titleEl.textContent = "编辑附件";
        if (tabs) tabs.style.display = "none";
        setAttachType(attachEditing.kind);
        if (nameEl) nameEl.value = attachEditing.name || "";
        if (urlEl) urlEl.value = attachEditing.kind === "url" ? (attachEditing.url || "") : "";
        if (fr) fr.style.display = "none"; // 编辑不支持替换文件内容
      } else {
        if (titleEl) titleEl.textContent = "添加附件";
        if (tabs) tabs.style.display = "";
        setAttachType("file");
        if (nameEl) nameEl.value = "";
        if (fileEl) fileEl.value = "";
        if (urlEl) urlEl.value = "";
      }
      m.classList.add("is-open");
      m.setAttribute("aria-hidden", "false");
    }
    function closeAttachModal(){
      var m = document.getElementById("attach-modal");
      if (!m) return;
      m.classList.remove("is-open");
      m.setAttribute("aria-hidden", "true");
    }
    function submitAttachment(){
      if (!prdDocumentId){ setAttachModalMsg("缺少文档 ID。"); return; }
      var name = (document.getElementById("attach-name") || {}).value || "";
      name = String(name).trim();
      // 编辑：调用 update
      if (attachEditing){
        var payload = { documentId: prdDocumentId, id: attachEditing.id, name: name };
        if (attachEditing.kind === "url"){
          payload.url = String((document.getElementById("attach-url") || {}).value || "").trim();
        }
        setAttachModalMsg("保存中…");
        pmFetch("/api/prd/attachment-update", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload),
        }).then(readJsonFromApiResponse).then(function(){
          setAttachModalMsg(""); closeAttachModal(); loadAttachments();
        }).catch(function(e){ setAttachModalMsg(String(e.message || e)); });
        return;
      }
      // 新增 URL
      if (attachType === "url"){
        var url = String((document.getElementById("attach-url") || {}).value || "").trim();
        if (!url){ setAttachModalMsg("请填写链接地址"); return; }
        setAttachModalMsg("保存中…");
        pmFetch("/api/prd/attachment-url", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ documentId: prdDocumentId, name: name, url: url }),
        }).then(readJsonFromApiResponse).then(function(){
          setAttachModalMsg(""); closeAttachModal(); loadAttachments();
        }).catch(function(e){ setAttachModalMsg(String(e.message || e)); });
        return;
      }
      // 新增 文件
      var fileEl = document.getElementById("attach-file");
      var f = fileEl && fileEl.files && fileEl.files[0];
      if (!f){ setAttachModalMsg("请先选择文件"); return; }
      var fd = new FormData();
      fd.append("name", name);
      fd.append("file", f);
      setAttachModalMsg("上传中…");
      pmFetch("/api/prd/attachment-file?documentId=" + encodeURIComponent(prdDocumentId), {
        method: "POST",
        body: fd,
      }).then(readJsonFromApiResponse).then(function(){
        setAttachModalMsg(""); closeAttachModal(); loadAttachments();
      }).catch(function(e){ setAttachModalMsg(String(e.message || e)); });
    }
    function deleteAttachment(item){
      if (!item || !prdDocumentId) return;
      if (!window.confirm("确定删除附件「" + (item.name || "") + "」？")) return;
      pmFetch("/api/prd/attachment-remove", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ documentId: prdDocumentId, id: item.id }),
      }).then(readJsonFromApiResponse).then(function(){
        loadAttachments();
      }).catch(function(e){ setAttachMsg(String(e.message || e)); });
    }
    function wireAttachments(){
      // 无「查看」权限：隐藏整个附件区块
      if (!pmViewerHasPerm("prd.prototype.attachment.view")) {
        var blk = document.querySelector(".attach-block");
        if (blk) blk.style.display = "none";
        return;
      }
      var ob = document.getElementById("attach-add-open");
      var canCreate = !__PM_SHARE_MODE && pmViewerHasPerm("prd.prototype.attachment.create");
      if (ob && !canCreate) ob.style.display = "none";
      if (ob) ob.onclick = function(){ openAttachModal(null); };
      var bd = document.getElementById("attach-backdrop");
      var cl = document.getElementById("attach-close");
      if (bd) bd.onclick = closeAttachModal;
      if (cl) cl.onclick = closeAttachModal;
      Array.prototype.forEach.call(document.querySelectorAll(".attach-type-tab"), function(b){
        b.onclick = function(){ setAttachType(b.getAttribute("data-atype")); };
      });
      var sb = document.getElementById("attach-submit");
      if (sb) sb.onclick = submitAttachment;
      document.addEventListener("keydown", function(ev){
        var m = document.getElementById("attach-modal");
        if (m && m.classList.contains("is-open") && ev.key === "Escape") closeAttachModal();
      });
      loadAttachments();
    }
    function setListMsg(t){
      var el = document.getElementById("proto-list-msg");
      if (el) el.textContent = t || "";
    }
    function setNewWindow(url){if(url){openNew.href=url;openNew.style.display="inline";}else{openNew.style.display="none";}}
    function isPageActive(p){
      if(!currentPage || !p) return false;
      if(p.kind === "axure" || currentPage.kind === "axure"){
        return currentPage.kind === "axure" && p.kind === "axure" && currentPage.id === p.id;
      }
      return currentPage.file === p.file;
    }
    function wirePrototypeUploadTools(){
      var hf = document.getElementById("proto-html-file");
      var hb = document.getElementById("proto-html-upload");
      var hm = document.getElementById("proto-html-msg");
      var et = document.getElementById("proto-ext-title");
      var eu = document.getElementById("proto-ext-url");
      var eb = document.getElementById("proto-ext-add");
      var em = document.getElementById("proto-ext-msg");
      function setM(el, t){ if (el) el.textContent = t || ""; }
      if (hb && hf) {
        hb.onclick = function(){
          setM(hm, "");
          if (!prdDocumentId) {
            setM(hm, "缺少文档 ID：请从工作台进入预览台，或在 URL 增加 ?documentId=…");
            return;
          }
          var f = hf.files && hf.files[0];
          if (!f) {
            setM(hm, "请先选择 .html 文件");
            return;
          }
          var reader = new FileReader();
          reader.onload = function(){
            pmFetch("/api/prd/prototype-html", {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({ documentId: prdDocumentId, filename: f.name, html: reader.result }),
            })
              .then(readJsonFromApiResponse)
              .then(function(j){
                if (j.pages) prototypePages = j.pages;
                if (j.file) {
                  currentPage = prototypePages.find(function(p){ return p.file === j.file; }) || prototypePages[0];
                }
                renderPageList();
                showPrototype();
                setM(hm, "已上传：" + (j.file || ""));
                closeProtoAddModal();
              })
              .catch(function(e){
                setM(hm, String(e.message || e));
              });
          };
          reader.onerror = function(){
            setM(hm, "读取文件失败");
          };
          reader.readAsText(f, "UTF-8");
        };
      }
      if (eb) {
        eb.onclick = function(){
          setM(em, "");
          if (!prdDocumentId) {
            setM(em, "缺少文档 ID。");
            return;
          }
          var url = eu && eu.value ? String(eu.value).trim() : "";
          var title = et && et.value ? String(et.value).trim() : "";
          pmFetch("/api/prd/prototype-external", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ documentId: prdDocumentId, title: title, url: url }),
          })
            .then(readJsonFromApiResponse)
            .then(function(j){
              if (j.pages) prototypePages = j.pages;
              currentPage = prototypePages.find(function(p){ return p.kind === "axure" && p.url === url; }) || prototypePages[prototypePages.length - 1] || null;
              renderPageList();
              showPrototype();
              setM(em, "已添加云端地址");
              if (eu) eu.value = "";
              if (et) et.value = "";
              closeProtoAddModal();
            })
            .catch(function(e){
              setM(em, String(e.message || e));
            });
        };
      }
    }
    function activateTab(name){
      stopAnnoElementPick();
      if (commentUI) commentUI.cancelPick();
      document.querySelectorAll(".tab").forEach(function(x){x.classList.toggle("is-active", x.getAttribute("data-tab") === name);});
      document.querySelectorAll(".panel").forEach(function(x){x.classList.toggle("is-active", x.getAttribute("data-panel") === name);});
    }
    function renderPageList(){
      var root = document.getElementById("page-list");
      if(!prototypePages.length){
        root.innerHTML = '<div class="empty">暂无原型页面。可将页面 HTML 放入本目录后保存需求以刷新，或点击底部「添加原型」。</div>';
        return;
      }
      var canDelPage = pmViewerHasPerm("prd.prototype.page.delete");
      root.innerHTML = prototypePages.map(function(p){
        var isAx = p.kind === "axure";
        var subLine = isAx ? "" : '<br><small style="font-weight:600">' + esc(p.file || "") + "</small>";
        return (
          '<div class="page-row">' +
          '<button class="page-item page-item--main' +
          (isPageActive(p) ? " is-active" : "") +
          '" type="button" data-kind="' +
          esc(isAx ? "axure" : "html") +
          '" data-file="' +
          esc(p.file || "") +
          '" data-url="' +
          esc(p.url || "") +
          '" data-id="' +
          esc(p.id || "") +
          '">' +
          esc(p.title) +
          subLine +
          "</button>" +
          (canDelPage
            ? '<button class="proto-btn-del" type="button" title="删除此项" aria-label="删除" data-del-kind="' +
              esc(isAx ? "axure" : "html") +
              '" data-del-file="' +
              esc(p.file || "") +
              '" data-del-id="' +
              esc(p.id || "") +
              '">删除</button>'
            : "") +
          "</div>"
        );
      }).join("");
      root.querySelectorAll(".page-item--main").forEach(function(btn){
        btn.onclick = function(){
          var kind = btn.getAttribute("data-kind");
          if (kind === "axure") {
            var bid = btn.getAttribute("data-id");
            currentPage = prototypePages.find(function(p){ return p.kind === "axure" && p.id === bid; }) || null;
          } else {
            var bf = btn.getAttribute("data-file");
            currentPage = prototypePages.find(function(p){ return p.file === bf; }) || null;
          }
          renderPageList();
          showPrototype();
        };
      });
      root.querySelectorAll(".proto-btn-del").forEach(function(dbtn){
        dbtn.onclick = function(ev){
          if (ev && ev.stopPropagation) ev.stopPropagation();
          var dk = dbtn.getAttribute("data-del-kind");
          var dfile = dbtn.getAttribute("data-del-file") || "";
          var did = dbtn.getAttribute("data-del-id") || "";
          var label = dk === "axure" ? "该云端地址" : "该本地 HTML 文件";
          if (!window.confirm("确定删除 " + label + "？此操作不可恢复。")) return;
          if (!prdDocumentId) {
            setListMsg("缺少文档 ID：请从工作台进入预览台，或在 URL 增加 ?documentId=…");
            return;
          }
          var body =
            dk === "axure"
              ? { documentId: prdDocumentId, removeKind: "axure", externalId: did }
              : { documentId: prdDocumentId, removeKind: "html", file: dfile };
          pmFetch("/api/prd/prototype-remove", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify(body),
          })
            .then(readJsonFromApiResponse)
            .then(function(j){
              if (j.pages) prototypePages = j.pages;
              var still = false;
              if (currentPage) {
                if (currentPage.kind === "axure") {
                  still = prototypePages.some(function(p){ return p.kind === "axure" && p.id === currentPage.id; });
                } else {
                  still = prototypePages.some(function(p){ return p.file === currentPage.file; });
                }
              }
              if (!still) currentPage = prototypePages[0] || null;
              renderPageList();
              showPrototype();
              setListMsg("已删除");
              window.setTimeout(function(){ setListMsg(""); }, 2400);
            })
            .catch(function(e){
              setListMsg(String(e.message || e));
            });
        };
      });
    }
    function showPrototype(){
      if (prdNeedsSaveBeforeNavigation()) return savePrdBeforeNavigation(showPrototype);
      activateTab("list");
      renderPageList();
      if(!currentPage){
        viewTitle.textContent = "暂无原型页面";
        setNewWindow("");
        viewport.innerHTML = '<div class="doc-view"><p>请上传本地 HTML、添加云端地址，或在 <code>原型示例/</code> 下放置页面 HTML。</p></div>';
        return;
      }
      if (currentPage.kind === "axure") {
        viewTitle.textContent = "云端：" + currentPage.title;
        setNewWindow(currentPage.url);
        viewport.innerHTML =
          '<iframe title="' + esc(currentPage.title) + '" src="' + esc(currentPage.url) + '" referrerpolicy="no-referrer-when-downgrade"></iframe>';
        return;
      }
      viewTitle.textContent = "原型页面：" + currentPage.title;
      setNewWindow(currentPage.file);
      resetAnnoWireState();
      viewport.innerHTML = '<div class="viewport-frame-wrap"><iframe id="prototype-frame" title="' + esc(currentPage.title) + '" src="' + esc(prototypeFrameSrc(currentPage.file)) + '"></iframe></div>';
      loadAnnotationsForCurrentPage(false).then(wirePrototypeFrameAnnotations);
    }
    function showPrototypeFrameOnly(){
      if (prdNeedsSaveBeforeNavigation()) return savePrdBeforeNavigation(showPrototypeFrameOnly);
      if(!currentPage){
        viewTitle.textContent = "暂无原型页面";
        setNewWindow("");
        viewport.innerHTML = '<div class="doc-view"><p>请先在列表中选择页面。</p></div>';
        return;
      }
      if (currentPage.kind === "axure") {
        viewTitle.textContent = "云端：" + currentPage.title;
        setNewWindow(currentPage.url);
        viewport.innerHTML =
          '<iframe id="prototype-frame" title="' + esc(currentPage.title) + '" src="' + esc(currentPage.url) + '" referrerpolicy="no-referrer-when-downgrade"></iframe>';
        return;
      }
      viewTitle.textContent = "原型页面：" + currentPage.title;
      setNewWindow(currentPage.file);
      resetAnnoWireState();
      viewport.innerHTML = '<div class="viewport-frame-wrap"><iframe id="prototype-frame" title="' + esc(currentPage.title) + '" src="' + esc(prototypeFrameSrc(currentPage.file)) + '"></iframe></div>';
      loadAnnotationsForCurrentPage(false).then(wirePrototypeFrameAnnotations);
    }
    function resolvePrdAssetSrc(url){
      var u = String(url || "").trim();
      if (!u) return u;
      if (/^https?:\\/\\//i.test(u) || /^data:/i.test(u) || u.charAt(0) === "/") return u;
      if (u.indexOf("assets/") === 0 && prdAssetsUrlBase) return prdAssetsUrlBase + u.slice(7);
      if (u.indexOf("../assets/") === 0 && prdAssetsUrlBase) return prdAssetsUrlBase + u.slice(10);
      // PRD 图片相对于文档目录，不能沿用原型预览台的 <base>（原型示例/）。
      if (prdAssetsUrlBase && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(u)) {
        return prdAssetsUrlBase.replace(/assets\\/$/, "") + u;
      }
      return u;
    }
    function uploadPrdImages(files){
      if (!prdDocumentId) {
        setPrdMsg("缺少文档 ID，请从工作台进入预览台后再上传图片");
        return;
      }
      var arr = files instanceof FileList ? Array.prototype.slice.call(files) : Array.isArray(files) ? files : files ? [files] : [];
      if (!arr.length) {
        setPrdMsg("未选择图片文件");
        return;
      }
      arr.forEach(function(file){
        if (!file || !String(file.type || "").match(/^image\\//i)) {
          setPrdMsg("仅支持图片格式（png / jpg / gif / webp / svg）");
          return;
        }
        var reader = new FileReader();
        reader.onload = function(){
          var dataUrl = String(reader.result || "");
          var comma = dataUrl.indexOf(",");
          var b64 = comma >= 0 ? dataUrl.slice(comma + 1) : "";
          setPrdMsg("图片上传中…");
          pmFetch("/api/prd/requirement-doc-image", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              documentId: prdDocumentId,
              filename: file.name || "image.png",
              mime: file.type || "image/png",
              dataBase64: b64,
            }),
          })
            .then(readJsonFromApiResponse)
            .then(function(j){
              var mdPath = j.markdownPath || ("assets/" + (j.file || "image.png"));
              var alt = String(file.name || "image").replace(/\\.[^.]+$/, "");
              if (vditorInst) vditorInst.insertValue("![" + alt + "](" + mdPath + ")");
              setPrdMsg("图片已上传");
              setTimeout(function(){ setPrdMsg(""); }, 2200);
            })
            .catch(function(e){ setPrdMsg(String(e.message || e)); });
        };
        reader.onerror = function(){ setPrdMsg("读取图片失败"); };
        reader.readAsDataURL(file);
      });
    }
    function stripTraceabilityMetadataForPreview(md){
      return String(md || "").replace(
        /<!--\\s*TRACEABILITY-METADATA:BEGIN\\s*-->[\\s\\S]*?<!--\\s*TRACEABILITY-METADATA:END\\s*-->/gi,
        ""
      ).replace(/\\n{3,}/g, "\\n\\n");
    }
    function preparePrdForVditor(md){
      var re = /<!--\\s*TRACEABILITY-METADATA:BEGIN\\s*-->[\\s\\S]*?<!--\\s*TRACEABILITY-METADATA:END\\s*-->/i;
      var m = String(md || "").match(re);
      prdTraceabilityBlock = m ? m[0] : "";
      return stripTraceabilityMetadataForPreview(md);
    }
    function finalizePrdFromVditor(md){
      var body = String(md || "").replace(/\\r\\n/g, "\\n").replace(/\\r/g, "\\n").trim();
      if (!prdTraceabilityBlock || body.indexOf("TRACEABILITY-METADATA:BEGIN") !== -1) return body;
      var hr = body.indexOf("\\n---\\n");
      if (hr !== -1) return body.slice(0, hr) + "\\n\\n" + prdTraceabilityBlock + body.slice(hr);
      return body + "\\n\\n" + prdTraceabilityBlock;
    }
    function destroyVditor(){
      unbindPrdResize();
      if (vditorInst) {
        try { vditorInst.destroy(); } catch (e0) {}
        vditorInst = null;
        vditorReady = false;
      }
    }
    function getPrdEditorHeight(){
      var wrap = document.getElementById("prd-vditor-wrap");
      if (wrap && wrap.classList.contains("is-on") && wrap.clientHeight > 80) {
        return wrap.clientHeight;
      }
      var shell = document.querySelector(".prd-shell");
      var toolbar = document.querySelector(".prd-toolbar");
      var base = shell ? shell.clientHeight : 0;
      if (base <= 0) base = window.innerHeight - 160;
      var tb = toolbar ? toolbar.offsetHeight : 48;
      var h = base - tb - 4;
      return h > 80 ? h : Math.max(400, h);
    }
    function resizePrdVditor(){
      if (!vditorInst || !vditorReady) return;
      var h = getPrdEditorHeight();
      if (h <= 0) return;
      try {
        if (typeof vditorInst.resize === "function") {
          vditorInst.resize(h);
          return;
        }
      } catch (e) {}
      var host = document.getElementById("vditor-root");
      var el = host ? host.querySelector(".vditor") : null;
      if (el) el.style.height = h + "px";
    }
    function bindPrdResize(){
      if (!prdResizeObs) {
        var wrap = document.getElementById("prd-vditor-wrap");
        if (wrap && typeof ResizeObserver !== "undefined") {
          prdResizeObs = new ResizeObserver(function(){ resizePrdVditor(); });
          prdResizeObs.observe(wrap);
        }
      }
      if (!window.__prdWinResizeBound) {
        window.addEventListener("resize", resizePrdVditor);
        window.__prdWinResizeBound = true;
      }
    }
    function unbindPrdResize(){
      if (prdResizeObs) {
        prdResizeObs.disconnect();
        prdResizeObs = null;
      }
    }
    // === PRD 颜色 / 图片尺寸自定义工具 ===
    var PRD_COLOR_PRESETS = ["#111827", "#6b7280", "#e83e3e", "#f59e0b", "#facc15", "#16a34a", "#0ea5e9", "#2563eb", "#7c3aed"];
    var __prdColorPop = null;
    function ensurePrdColorPop(){
      if (__prdColorPop) return __prdColorPop;
      var pop = document.createElement("div");
      pop.className = "prd-color-pop";
      pop.hidden = true;
      pop.style.cssText = "position:fixed;z-index:9999;background:#fff;border:1px solid #e5e7eb;border-radius:10px;box-shadow:0 8px 24px rgba(15,23,42,.12);padding:10px;display:none;flex-direction:column;gap:8px;min-width:220px;";
      var grid = document.createElement("div");
      grid.style.cssText = "display:grid;grid-template-columns:repeat(9,20px);gap:6px;";
      for (var i = 0; i < PRD_COLOR_PRESETS.length; i++) {
        (function(c){
          var sw = document.createElement("button");
          sw.type = "button";
          sw.title = c;
          sw.style.cssText = "width:20px;height:20px;border-radius:50%;border:1px solid rgba(15,23,42,.15);cursor:pointer;background:" + c + ";padding:0;";
          sw.onclick = function(){ pop.__apply && pop.__apply(c); };
          grid.appendChild(sw);
        })(PRD_COLOR_PRESETS[i]);
      }
      var row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;gap:8px;font-size:12px;";
      var labelEl = document.createElement("label");
      labelEl.textContent = "自定义";
      labelEl.style.cssText = "color:#6b7280;";
      var picker = document.createElement("input");
      picker.type = "color";
      picker.value = "#e83e3e";
      picker.style.cssText = "width:32px;height:24px;border:1px solid #e5e7eb;border-radius:4px;background:#fff;cursor:pointer;padding:0;";
      picker.oninput = function(){ pop.__apply && pop.__apply(picker.value); };
      var clear = document.createElement("button");
      clear.type = "button";
      clear.textContent = "清除颜色";
      clear.style.cssText = "margin-left:auto;padding:4px 10px;border:1px solid #e5e7eb;border-radius:6px;background:#fff;color:#6b7280;cursor:pointer;font-size:12px;";
      clear.onclick = function(){ pop.__apply && pop.__apply(""); };
      row.appendChild(labelEl);
      row.appendChild(picker);
      row.appendChild(clear);
      pop.appendChild(grid);
      pop.appendChild(row);
      document.body.appendChild(pop);
      document.addEventListener("mousedown", function(ev){
        if (pop.hidden) return;
        if (pop.contains(ev.target)) return;
        pop.style.display = "none";
        pop.hidden = true;
      });
      __prdColorPop = pop;
      return pop;
    }
    // 提前从 editor 抢救出当时的 selection range,避免点工具栏后焦点漂走
    var __prdSavedRange = null;
    var __prdSavedText = "";
    function prdEditorRoot(){
      var mode = vditorInst && vditorInst.getCurrentMode ? vditorInst.getCurrentMode() : "";
      return (mode && document.querySelector("#vditor-root .vditor-" + mode)) ||
             document.querySelector("#vditor-root .vditor-ir") ||
             document.querySelector("#vditor-root .vditor-wysiwyg") ||
             document.querySelector("#vditor-root .vditor-sv");
    }
    function savePrdEditorSelection(){
      try {
        var s = window.getSelection();
        if (!s || !s.rangeCount) return;
        var r = s.getRangeAt(0);
        var ed = prdEditorRoot();
        if (!ed || !ed.contains(r.startContainer)) return;
        __prdSavedRange = r.cloneRange();
        __prdSavedText = String(r.toString() || "");
      } catch(e){}
    }
    function attachPrdToolbarRangeSavers(){
      var sel = '#vditor-root .vditor-toolbar > [data-type="color"], '
              + '#vditor-root .vditor-toolbar > [data-type="imgsize"], '
              + '#vditor-root .vditor-toolbar > [data-type="revisions"]';
      var tries = 0;
      function bind(){
        var btns = document.querySelectorAll(sel);
        if (!btns.length && tries < 20) { tries++; setTimeout(bind, 80); return; }
        btns.forEach(function(b){
          if (b.__prdRangeBound) return;
          b.__prdRangeBound = true;
          // capture 阶段,先于 Vditor 自身的 mousedown 失焦处理
          b.addEventListener("mousedown", savePrdEditorSelection, true);
        });
      }
      bind();
    }
    function escHtml(s){
      return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    }
    function applyPrdColorViaDom(text, color){
      var range = __prdSavedRange;
      if (!range || range.collapsed) return false;
      var ed = prdEditorRoot();
      if (!ed) return false;
      try {
        ed.focus();
        var s = window.getSelection();
        s.removeAllRanges();
        s.addRange(range);
      } catch(e){ return false; }
      var html;
      if (!color) {
        html = escHtml(text || range.toString() || "");
      } else {
        html = '<span style="color:' + color + '">' + escHtml(text || range.toString() || "") + '</span>';
      }
      var ok = false;
      try { ok = document.execCommand("insertHTML", false, html); } catch(eE){ ok = false; }
      if (!ok) return false;
      // 触发 input 让 Vditor 同步内部 markdown
      try { ed.dispatchEvent(new Event("input", { bubbles: true })); } catch(e2){}
      // 用完即弃
      __prdSavedRange = null;
      __prdSavedText = "";
      return true;
    }
    function applyPrdColorToMd(text, color){
      if (!vditorInst || !text) return false;
      var md = String(vditorInst.getValue() || "");
      var spanRe = new RegExp('<span\\\\s+style\\\\s*=\\\\s*"color\\\\s*:[^"]*"\\\\s*>' + prdRegexEscape(text) + '<\\\\/span>');
      var newMd = md;
      if (spanRe.test(md)) {
        newMd = md.replace(spanRe, function(){
          return color ? ('<span style="color:' + color + '">' + text + '</span>') : text;
        });
      } else {
        var idx = md.indexOf(text);
        if (idx < 0) return false;
        var replacement = color ? ('<span style="color:' + color + '">' + text + '</span>') : text;
        newMd = md.slice(0, idx) + replacement + md.slice(idx + text.length);
      }
      if (newMd === md) return false;
      try { vditorInst.setValue(newMd); } catch(e){ return false; }
      return true;
    }
    function applyPrdColor(text, color){
      // 1) DOM 路径 (最准,处理任何 Chinese/标点/包含格式的选区)
      if (applyPrdColorViaDom(text, color)) return true;
      // 2) markdown 兜底
      if (applyPrdColorToMd(text, color)) return true;
      alert("没改成颜色：可能选区跨格式或文字含换行。可尝试只选中一行内的连续纯文字。");
      return false;
    }
    function openPrdColorPicker(){
      if (!vditorInst || !vditorReady) return;
      // 首选用 mousedown 抢救到的 range/text；兼容那种用键盘选了又按 A 的场景
      var sel = __prdSavedText || "";
      if (!sel) {
        try { sel = vditorInst.getSelection ? vditorInst.getSelection() : ""; } catch(e){}
      }
      if (!sel && (!__prdSavedRange || __prdSavedRange.collapsed)) {
        alert("请先用鼠标选中要上色的文字，再点这个按钮");
        return;
      }
      var pop = ensurePrdColorPop();
      pop.__apply = function(color){
        pop.style.display = "none";
        pop.hidden = true;
        applyPrdColor(sel, color);
      };
      // 定位到 color 按钮下方
      var btn = document.querySelector('#vditor-root .vditor-toolbar [data-type="color"]');
      if (btn) {
        var r = btn.getBoundingClientRect();
        pop.style.top = (r.bottom + 6) + "px";
        pop.style.left = Math.max(8, r.left) + "px";
      } else {
        pop.style.top = "120px";
        pop.style.left = "120px";
      }
      pop.hidden = false;
      pop.style.display = "flex";
    }
    function pickImageFromSelectionOrDom(){
      var sel = window.getSelection && window.getSelection();
      if (sel && sel.rangeCount) {
        try {
          var frag = sel.getRangeAt(0).cloneContents();
          var img = frag.querySelector && frag.querySelector("img");
          if (img && img.getAttribute("src")) {
            return { src: img.getAttribute("src"), alt: img.getAttribute("alt") || "", width: img.getAttribute("width") || "" };
          }
        } catch(eC){}
        var n = sel.focusNode || sel.anchorNode;
        var el = n && (n.nodeType === 1 ? n : n.parentElement);
        var hops = 0;
        while (el && hops < 10) {
          if (el.tagName === "IMG") {
            return { src: el.getAttribute("src"), alt: el.getAttribute("alt") || "", width: el.getAttribute("width") || "" };
          }
          var matches = el.matches && (
            el.matches('[data-type="img"]') ||
            el.matches('span.vditor-ir__node') ||
            el.matches('.vditor-wysiwyg__block')
          );
          if (matches) {
            var inner = el.querySelector && el.querySelector("img");
            if (inner) return { src: inner.getAttribute("src"), alt: inner.getAttribute("alt") || "", width: inner.getAttribute("width") || "" };
          }
          el = el.parentElement;
          hops++;
        }
      }
      return null;
    }
    function prdRegexEscape(s){
      // 避免在外层模板字面量中写出 \${ 等敏感字符，逐字符转义
      var special = ".*+?^()|[]" + String.fromCharCode(92) + String.fromCharCode(36) + String.fromCharCode(123, 125);
      var out = "";
      s = String(s == null ? "" : s);
      for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        if (special.indexOf(ch) >= 0) out += String.fromCharCode(92);
        out += ch;
      }
      return out;
    }
    function applyPrdImageWidth(src, alt, width){
      if (!vditorInst) return false;
      var md = String(vditorInst.getValue() || "");
      var candidates = [src];
      if (prdAssetsUrlBase && src.indexOf(prdAssetsUrlBase) === 0) {
        var filename = src.slice(prdAssetsUrlBase.length);
        candidates.push("assets/" + filename, "../assets/" + filename);
      }
      // 注意：外层模板字面量会把 \\" 解释成 "，所以这两条字符串必须用单引号，避免误转义
      var htmlRe, mdRe;
      for (var i = 0; i < candidates.length; i++) {
        src = candidates[i];
        var srcEsc = prdRegexEscape(src);
        htmlRe = new RegExp('<img\\\\s+[^>]*\\\\bsrc\\\\s*=\\\\s*"' + srcEsc + '"[^>]*>', "i");
        mdRe = new RegExp('!\\\\[([^\\\\]]*)\\\\]\\\\(\\\\s*' + srcEsc + '\\\\s*(?:\\\\s+"[^"]*")?\\\\)');
        if (htmlRe.test(md) || mdRe.test(md)) break;
      }
      var newMd = md;
      if (htmlRe.test(md)) {
        newMd = md.replace(htmlRe, function(tag){
          if (!width) return tag.replace(/\\s*\\bwidth\\s*=\\s*"?[^"\\s>]+"?/i, "");
          if (/\\bwidth\\s*=/i.test(tag)) return tag.replace(/\\bwidth\\s*=\\s*"?[^"\\s>]+"?/i, 'width="' + width + '"');
          return tag.replace(/<img\\s+/i, '<img width="' + width + '" ');
        });
      } else if (mdRe.test(md)) {
        newMd = md.replace(mdRe, function(_, mdAlt){
          var aa = mdAlt || alt || "";
          return '<img src="' + src + '"' + (width ? ' width="' + width + '"' : '') + (aa ? ' alt="' + aa.replace(/"/g, "&quot;") + '"' : '') + '>';
        });
      } else {
        return false;
      }
      if (newMd === md) return false;
      try { vditorInst.setValue(newMd); } catch(eS){ return false; }
      return true;
    }
    function openPrdImageWidth(){
      if (!vditorInst || !vditorReady) return;
      var picked = pickImageFromSelectionOrDom();
      if (!picked || !picked.src) {
        alert("请先点击或选中要调尺寸的那张图片，再点这个按钮");
        return;
      }
      var defaultW = picked.width || "320";
      var w = prompt("图片宽度 (例如 320、320px、50%；留空 = 移除宽度)：", defaultW);
      if (w == null) return;
      w = String(w).trim();
      if (w && !/^[\\d.]+(px|%|em|rem)?$/.test(w)) { alert("宽度格式不对，示例：320、320px、50%"); return; }
      var ok = applyPrdImageWidth(picked.src, picked.alt, w);
      if (!ok) alert("没找到这张图在 Markdown 里的源，可能 src 含特殊字符。可手动改成 <img src=\\"…\\" width=\\"" + (w || "320") + "\\">");
    }

    // === PRD 变更记录面板 ===
    var __prdRevPanel = null;
    var __prdRevState = { revisions: [], selectedId: "", baseId: "", currentBody: "" };
    function prdRevFmtTime(s) {
      if (!s) return "";
      var d = new Date(s);
      if (isNaN(d.getTime())) return s;
      var pad = function(n){ return n < 10 ? "0" + n : String(n); };
      return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }
    function prdRevFmtBytes(n) {
      if (n == null) return "";
      if (n < 1024) return n + " B";
      if (n < 1024 * 1024) return Math.round(n / 1024) + " KB";
      return (n / 1024 / 1024).toFixed(1) + " MB";
    }
    // 行级 LCS diff: 返回 [{op:'eq'|'add'|'del', text:string}]
    function prdRevDiffLines(a, b) {
      var A = String(a == null ? "" : a).split("\\n");
      var B = String(b == null ? "" : b).split("\\n");
      var m = A.length, n = B.length;
      var maxCells = 4000000; // 防止超长 PRD 卡死
      if (m * n > maxCells) {
        return [
          { op: "del", text: "[内容过大，仅显示替换为整体]" },
          { op: "del", text: A.join("\\n") },
          { op: "add", text: B.join("\\n") },
        ];
      }
      // dp[i][j]: LCS 长度
      var dp = [];
      for (var i = 0; i <= m; i++) dp.push(new Int32Array(n + 1));
      for (var i2 = m - 1; i2 >= 0; i2--) {
        for (var j2 = n - 1; j2 >= 0; j2--) {
          if (A[i2] === B[j2]) dp[i2][j2] = dp[i2 + 1][j2 + 1] + 1;
          else dp[i2][j2] = Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
        }
      }
      var out = [];
      var i3 = 0, j3 = 0;
      while (i3 < m && j3 < n) {
        if (A[i3] === B[j3]) { out.push({ op: "eq", text: A[i3] }); i3++; j3++; }
        else if (dp[i3 + 1][j3] >= dp[i3][j3 + 1]) { out.push({ op: "del", text: A[i3] }); i3++; }
        else { out.push({ op: "add", text: B[j3] }); j3++; }
      }
      while (i3 < m) { out.push({ op: "del", text: A[i3] }); i3++; }
      while (j3 < n) { out.push({ op: "add", text: B[j3] }); j3++; }
      return out;
    }
    function ensurePrdRevPanel(){
      if (__prdRevPanel) return __prdRevPanel;
      var canRestore = pmViewerHasPerm("prd.requirement_doc.revisions.restore");
      var canMilestone = pmViewerHasPerm("prd.requirement_doc.revisions.milestone");
      var p = document.createElement("div");
      p.className = "prd-rev-panel";
      p.hidden = true;
      p.style.cssText = "position:fixed;inset:auto 0 0 0;height:70vh;background:#fff;border-top:1px solid #e5e7eb;box-shadow:0 -8px 24px rgba(15,23,42,.12);z-index:9998;display:none;flex-direction:column;";
      p.innerHTML =
        '<div class="prd-rev-head" style="display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid #e5e7eb;flex-shrink:0;">' +
          '<strong style="font-size:14px;">PRD 变更记录</strong>' +
          (canMilestone
            ? '<input type="text" class="prd-rev-note-input" placeholder="本次快照说明 (5 字以上)" maxlength="120" style="flex:1;max-width:420px;padding:5px 10px;border:1px solid #e5e7eb;border-radius:6px;font-size:12px;outline:none;" />' +
              '<button type="button" class="prd-rev-btn-milestone" style="padding:5px 12px;border:1px solid #2563eb;border-radius:6px;background:#2563eb;color:#fff;font-size:12px;cursor:pointer;">📌 创建快照</button>'
            : '<span style="flex:1;color:#94a3b8;font-size:12px;">点选左侧版本查看与上一版的差异</span>') +
          '<button type="button" class="prd-rev-btn-refresh" style="padding:5px 10px;border:1px solid #e5e7eb;border-radius:6px;background:#fff;color:#475569;font-size:12px;cursor:pointer;">刷新</button>' +
          '<button type="button" class="prd-rev-btn-close" style="margin-left:auto;padding:5px 12px;border:1px solid #e5e7eb;border-radius:6px;background:#fff;color:#475569;font-size:12px;cursor:pointer;">关闭</button>' +
        '</div>' +
        '<div class="prd-rev-body" style="flex:1;display:flex;min-height:0;">' +
          '<div class="prd-rev-list" style="width:280px;border-right:1px solid #e5e7eb;overflow:auto;flex-shrink:0;font-size:12px;"></div>' +
          '<div class="prd-rev-diff-wrap" style="flex:1;display:flex;flex-direction:column;min-width:0;">' +
            '<div class="prd-rev-diff-head" style="display:flex;align-items:center;gap:12px;padding:8px 16px;border-bottom:1px solid #f1f5f9;background:#f8fafc;font-size:12px;color:#475569;flex-shrink:0;">' +
              '<span class="prd-rev-diff-title">选择左侧版本查看差异（可在右上方切换对比基准）</span>' +
              '<span class="prd-rev-base-wrap" style="display:none;align-items:center;gap:6px;">' +
                '<span style="color:#64748b;flex-shrink:0;">对比基准:</span>' +
                '<select class="prd-rev-base-select" style="max-width:260px;padding:3px 6px;border:1px solid #e5e7eb;border-radius:5px;background:#fff;color:#0f172a;font-size:12px;outline:none;cursor:pointer;"></select>' +
              '</span>' +
              (canRestore ? '<button type="button" class="prd-rev-btn-restore" style="margin-left:auto;display:none;padding:5px 12px;border:1px solid #d97706;border-radius:6px;background:#fff;color:#d97706;font-size:12px;cursor:pointer;">↩ 恢复到此版本</button>' : "") +
            '</div>' +
            '<div class="prd-rev-diff" style="flex:1;margin:0;overflow:auto;font-family:Microsoft YaHei,PingFang SC,sans-serif;font-size:13px;line-height:1.65;background:#fff;color:#0f172a;"></div>' +
          '</div>' +
        '</div>';
      document.body.appendChild(p);
      var listEl = p.querySelector(".prd-rev-list");
      var diffEl = p.querySelector(".prd-rev-diff");
      var diffTitleEl = p.querySelector(".prd-rev-diff-title");
      var baseWrap = p.querySelector(".prd-rev-base-wrap");
      var baseSelect = p.querySelector(".prd-rev-base-select");
      var restoreBtn = p.querySelector(".prd-rev-btn-restore");
      if (baseSelect) {
        baseSelect.onchange = function(){
          __prdRevState.baseId = baseSelect.value || "";
          renderPrdRevisionList();
          loadPrdRevisionDiff();
        };
      }
      var noteInput = p.querySelector(".prd-rev-note-input");
      var milestoneBtn = p.querySelector(".prd-rev-btn-milestone");
      p.querySelector(".prd-rev-btn-close").onclick = function(){ p.hidden = true; p.style.display = "none"; };
      p.querySelector(".prd-rev-btn-refresh").onclick = function(){ refreshPrdRevisions(); };
      if (milestoneBtn) {
        milestoneBtn.onclick = function(){
          var note = (noteInput && noteInput.value || "").trim();
          if (note.length < 5) { alert("请填写至少 5 个字的版本说明"); return; }
          if (!prdDocumentId) return;
          pmFetch("/api/prd/revisions/milestone", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ documentId: prdDocumentId, note: note }),
          }).then(function(r){ return r.json().then(function(j){ return { ok: r.ok, j: j }; }); })
            .then(function(res){
              if (!res.ok) { alert((res.j && res.j.error) || "创建快照失败"); return; }
              if (noteInput) noteInput.value = "";
              refreshPrdRevisions();
            })
            .catch(function(e){ alert("创建快照失败：" + (e && e.message ? e.message : e)); });
        };
      }
      if (restoreBtn) {
        restoreBtn.onclick = function(){
          var id = __prdRevState.selectedId;
          if (!id) return;
          if (!window.confirm("确定把当前 PRD 恢复到选中版本？\\n回滚前的内容会自动备份成一条记录，便于反悔。")) return;
          pmFetch("/api/prd/revisions/" + encodeURIComponent(id) + "/restore", { method: "POST" })
            .then(function(r){ return r.json().then(function(j){ return { ok: r.ok, j: j }; }); })
            .then(function(res){
              if (!res.ok) { alert((res.j && res.j.error) || "恢复失败"); return; }
              alert("已恢复，正在重新加载…");
              location.reload();
            })
            .catch(function(e){ alert("恢复失败：" + (e && e.message ? e.message : e)); });
        };
      }
      __prdRevPanel = { root: p, listEl: listEl, diffEl: diffEl, diffTitleEl: diffTitleEl, baseWrap: baseWrap, baseSelect: baseSelect, restoreBtn: restoreBtn };
      return __prdRevPanel;
    }
    function editPrdRevisionNote(rev){
      var current = String(rev.note || "");
      var newNote = window.prompt("修改这条快照的版本说明 (留空则清除)：", current);
      if (newNote == null) return;
      newNote = String(newNote).trim();
      pmFetch("/api/prd/revisions/" + encodeURIComponent(rev.id) + "/note", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: newNote }),
      }).then(function(r){ return r.json().then(function(j){ return { ok: r.ok, j: j }; }); })
        .then(function(res){
          if (!res.ok) { alert((res.j && res.j.error) || "保存失败"); return; }
          rev.note = (res.j && res.j.note) || newNote;
          renderPrdRevisionList();
        })
        .catch(function(e){ alert("保存失败：" + (e && e.message ? e.message : e)); });
    }
    function renderPrdRevisionList(){
      var panel = ensurePrdRevPanel();
      var list = panel.listEl;
      list.innerHTML = "";
      var items = __prdRevState.revisions || [];
      if (!items.length) {
        list.innerHTML = '<div style="padding:24px 16px;color:#94a3b8;text-align:center;">暂无版本记录</div>';
        return;
      }
      var canEditNote = pmViewerHasPerm("prd.requirement_doc.revisions.edit_note");
      for (var i = 0; i < items.length; i++) {
        (function(r){
          var row = document.createElement("div");
          var isBase = r.id === __prdRevState.baseId && r.id !== __prdRevState.selectedId;
          row.className = "prd-rev-item" + (r.id === __prdRevState.selectedId ? " is-active" : "");
          row.style.cssText = "padding:10px 14px;border-bottom:1px solid #f1f5f9;cursor:pointer;position:relative;" + (r.id === __prdRevState.selectedId ? "background:#eff6ff;" : (isBase ? "background:#fffbeb;" : ""));
          var tagBg = r.kind === "milestone" ? "#f59e0b" : "#94a3b8";
          var tagText = r.kind === "milestone" ? "里程碑" : "自动";
          var baseTagHtml = isBase ? '<span style="background:#fef3c7;color:#92400e;border:1px solid #fcd34d;font-size:10px;padding:0 5px;border-radius:4px;">对比基准</span>' : "";
          var editBtnHtml = canEditNote
            ? '<button type="button" class="prd-rev-note-edit" title="编辑版本说明" style="margin-left:auto;border:0;background:transparent;color:#64748b;cursor:pointer;padding:0 4px;font-size:12px;">✏️</button>'
            : "";
          row.innerHTML =
            '<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">' +
              '<span style="background:' + tagBg + ';color:#fff;font-size:10px;padding:1px 6px;border-radius:4px;">' + tagText + '</span>' +
              '<span style="font-weight:600;color:#0f172a;">' + esc(prdRevFmtTime(r.createdAt)) + '</span>' +
              baseTagHtml +
              editBtnHtml +
            '</div>' +
            '<div style="color:#475569;font-size:11px;line-height:1.4;">' + esc(r.memberName || "(系统)") + ' · ' + esc(prdRevFmtBytes(r.byteSize)) + '</div>' +
            (r.note
              ? '<div style="color:#0f172a;font-size:12px;margin-top:4px;word-break:break-all;">' + esc(r.note) + '</div>'
              : (canEditNote ? '<div style="color:#cbd5e1;font-size:12px;margin-top:4px;font-style:italic;">(无说明，点 ✏️ 添加)</div>' : ""));
          row.onclick = function(){ selectPrdRevision(r.id); };
          var editBtn = row.querySelector(".prd-rev-note-edit");
          if (editBtn) editBtn.onclick = function(ev){ ev.stopPropagation(); editPrdRevisionNote(r); };
          list.appendChild(row);
        })(items[i]);
      }
    }
    var __prdDiffHunkIdx = -1;
    function renderPrdDiffLineHtml(text){
      var t = String(text == null ? "" : text);
      if (!t.trim()) return '<span style="color:#cbd5e1;font-size:11px;">(空行)</span>';
      // 标题
      var hm = t.match(/^(#{1,6})\\s+(.+?)\\s*#*\\s*$/);
      if (hm) {
        var depth = hm[1].length;
        var sizes = { 1: 18, 2: 16, 3: 15, 4: 14, 5: 14, 6: 13 };
        var fs = sizes[depth] || 13;
        return '<span style="font-weight:700;font-size:' + fs + 'px;color:#0f172a;">' + inlineMdText(hm[2]) + '</span>';
      }
      // 分隔线
      if (/^---+\\s*$/.test(t)) return '<span style="color:#cbd5e1;letter-spacing:2px;">────────────────</span>';
      // 代码 fence (反引号在外层模板里不能直接写,用 charCode)
      var bt3 = String.fromCharCode(96, 96, 96);
      if (t.slice(0, 3) === bt3) return '<span style="color:#7c3aed;font-family:JetBrains Mono,Consolas,monospace;font-size:12px;">' + esc(t) + '</span>';
      // 引用
      var qm = t.match(/^(>+)\\s*(.*)$/);
      if (qm) {
        return '<span style="color:#94a3b8;">' + esc(qm[1]) + '</span> <span style="color:#475569;font-style:italic;">' + inlineMdText(qm[2]) + '</span>';
      }
      // 表格行 (整行用等宽字体保留对齐)
      if (/^\\s*\\|/.test(t) && /\\|\\s*$/.test(t)) {
        return '<span style="font-family:JetBrains Mono,Consolas,monospace;font-size:12px;color:#475569;">' + esc(t) + '</span>';
      }
      // 无序列表
      var bm = t.match(/^(\\s*)([-*+])\\s+(.+)$/);
      if (bm) {
        return '<span style="white-space:pre;">' + esc(bm[1]) + '</span><span style="color:#0ea5e9;font-weight:700;margin-right:6px;">•</span>' + inlineMdText(bm[3]);
      }
      // 有序列表
      var nm = t.match(/^(\\s*)(\\d+[.\\)])\\s+(.+)$/);
      if (nm) {
        return '<span style="white-space:pre;">' + esc(nm[1]) + '</span><span style="color:#0ea5e9;font-weight:700;margin-right:6px;">' + esc(nm[2]) + '</span>' + inlineMdText(nm[3]);
      }
      // 默认：行内 markdown
      return inlineMdText(t);
    }
    function buildPrdRevHunks(parts, ctx) {
      ctx = ctx == null ? 3 : ctx;
      var hunks = [];
      var n = parts.length;
      var i = 0;
      while (i < n) {
        if (parts[i].op === "eq") { i++; continue; }
        var changeStart = i;
        while (i < n && parts[i].op !== "eq") i++;
        var changeEnd = i; // exclusive
        // merge into previous hunk if there's less than 2*ctx context between them
        if (hunks.length) {
          var prev = hunks[hunks.length - 1];
          if (changeStart - prev.changeEnd <= ctx * 2) {
            prev.changeEnd = changeEnd;
            prev.end = Math.min(n, changeEnd + ctx);
            continue;
          }
        }
        var start = Math.max(0, changeStart - ctx);
        // collapse with prev hunk if their context overlaps
        if (hunks.length && start <= hunks[hunks.length - 1].end) {
          hunks[hunks.length - 1].changeEnd = changeEnd;
          hunks[hunks.length - 1].end = Math.min(n, changeEnd + ctx);
        } else {
          hunks.push({ start: start, end: Math.min(n, changeEnd + ctx), changeStart: changeStart, changeEnd: changeEnd });
        }
      }
      return hunks;
    }
    function computeSectionPath(parts) {
      // 返回 sectionAt[i] = "5.4 套餐过期 > 5.4.1 功能说明"（最近的 h1~h6 链）
      var stack = []; // [{depth, text}]
      var out = new Array(parts.length);
      for (var i = 0; i < parts.length; i++) {
        var t = parts[i].text || "";
        var m = t.match(/^(#{1,6})\\s+(.+?)\\s*#*\\s*$/);
        if (m) {
          var depth = m[1].length;
          var title = m[2].trim();
          while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
          stack.push({ depth: depth, text: title });
        }
        out[i] = stack.map(function (s) { return s.text; }).join(" > ");
      }
      return out;
    }
    function scrollPrdDiffToHunk(idx) {
      var panel = ensurePrdRevPanel();
      var nodes = panel.diffEl.querySelectorAll(".prd-rev-hunk");
      if (!nodes.length) return;
      if (idx < 0) idx = 0;
      if (idx >= nodes.length) idx = nodes.length - 1;
      __prdDiffHunkIdx = idx;
      nodes.forEach(function (n, i) {
        n.style.outline = i === idx ? "2px solid #2563eb" : "";
        n.style.outlineOffset = i === idx ? "-2px" : "";
      });
      try { nodes[idx].scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {
        nodes[idx].scrollIntoView();
      }
      var counter = panel.diffEl.querySelector(".prd-rev-diff-counter");
      if (counter) counter.textContent = "第 " + (idx + 1) + " / " + nodes.length + " 处";
    }
    function renderPrdDiff(oldBody, newBody, headTitle){
      var panel = ensurePrdRevPanel();
      panel.diffTitleEl.textContent = headTitle || "";
      panel.diffEl.innerHTML = "";
      var parts = prdRevDiffLines(oldBody, newBody);
      var hunks = buildPrdRevHunks(parts, 3);
      var sectionPath = computeSectionPath(parts);
      __prdDiffHunkIdx = -1;

      var addLines = 0, delLines = 0;
      for (var ci = 0; ci < parts.length; ci++) {
        if (parts[ci].op === "add") addLines++;
        else if (parts[ci].op === "del") delLines++;
      }

      // sticky 顶栏：变更概览 + 上一处/下一处
      var bar = document.createElement("div");
      bar.style.cssText = "position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;padding:8px 14px;background:#fffbeb;border-bottom:1px solid #fde68a;font-size:12px;color:#78350f;";
      bar.innerHTML =
        '<span>📍 共 <b>' + hunks.length + '</b> 处变更</span>' +
        '<span style="color:#16a34a;">+' + addLines + ' 行</span>' +
        '<span style="color:#dc2626;">-' + delLines + ' 行</span>' +
        '<span class="prd-rev-diff-counter" style="margin-left:auto;color:#475569;"></span>' +
        '<button class="prd-rev-diff-prev" type="button" style="padding:3px 10px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#475569;font-size:12px;cursor:pointer;">⬆ 上一处</button>' +
        '<button class="prd-rev-diff-next" type="button" style="padding:3px 10px;border:1px solid #d1d5db;border-radius:5px;background:#fff;color:#475569;font-size:12px;cursor:pointer;">下一处 ⬇</button>';
      panel.diffEl.appendChild(bar);
      bar.querySelector(".prd-rev-diff-prev").onclick = function(){ scrollPrdDiffToHunk(__prdDiffHunkIdx <= 0 ? 0 : __prdDiffHunkIdx - 1); };
      bar.querySelector(".prd-rev-diff-next").onclick = function(){ scrollPrdDiffToHunk(__prdDiffHunkIdx < 0 ? 0 : __prdDiffHunkIdx + 1); };

      if (!hunks.length) {
        var empty = document.createElement("div");
        empty.style.cssText = "padding:24px 16px;color:#94a3b8;text-align:center;";
        empty.textContent = "两版内容完全一致，无差异";
        panel.diffEl.appendChild(empty);
        return;
      }

      var body = document.createElement("div");
      body.style.cssText = "padding:8px 0;";
      var prevHunkEnd = 0;
      for (var hi = 0; hi < hunks.length; hi++) {
        var hk = hunks[hi];
        if (hi === 0 && hk.start > 0) {
          var sepTop = document.createElement("div");
          sepTop.style.cssText = "color:#94a3b8;text-align:center;padding:6px 0;font-size:11px;background:#f8fafc;border-bottom:1px solid #f1f5f9;";
          sepTop.textContent = "⋯ 前面 " + hk.start + " 行未变更 ⋯";
          body.appendChild(sepTop);
        } else if (hi > 0 && hk.start > prevHunkEnd) {
          var sep = document.createElement("div");
          sep.style.cssText = "color:#94a3b8;text-align:center;padding:6px 0;font-size:11px;background:#f8fafc;border-top:1px solid #f1f5f9;border-bottom:1px solid #f1f5f9;";
          sep.textContent = "⋯ " + (hk.start - prevHunkEnd) + " 行未变更 ⋯";
          body.appendChild(sep);
        }
        var hunkEl = document.createElement("div");
        hunkEl.className = "prd-rev-hunk";
        hunkEl.dataset.hunkIndex = String(hi);
        hunkEl.style.cssText = "border-bottom:1px solid #f1f5f9;";

        var head = document.createElement("div");
        head.style.cssText = "background:#fef3c7;border-left:3px solid #f59e0b;padding:5px 12px;font-size:12px;color:#78350f;font-family:'Microsoft YaHei',sans-serif;font-weight:600;";
        var sectionText = sectionPath[hk.changeStart] || "(文档开头)";
        head.textContent = "📍 第 " + (hi + 1) + " 处 · " + sectionText;
        hunkEl.appendChild(head);

        for (var li = hk.start; li < hk.end; li++) {
          var p = parts[li];
          var row = document.createElement("div");
          row.style.cssText = "display:flex;align-items:flex-start;gap:6px;padding:0 12px;";
          var gutter = document.createElement("span");
          gutter.style.cssText = "width:14px;flex-shrink:0;text-align:center;user-select:none;font-weight:700;";
          var txt = document.createElement("span");
          txt.style.cssText = "flex:1;white-space:pre-wrap;word-break:break-all;";
          txt.innerHTML = renderPrdDiffLineHtml(p.text);
          if (p.op === "add") {
            row.style.background = "#dcfce7";
            txt.style.color = "#14532d";
            gutter.style.color = "#16a34a";
            gutter.textContent = "+";
          } else if (p.op === "del") {
            row.style.background = "#fee2e2";
            txt.style.color = "#7f1d1d";
            gutter.style.color = "#dc2626";
            gutter.textContent = "-";
          } else {
            txt.style.color = "#64748b";
            gutter.style.color = "#cbd5e1";
            gutter.textContent = "·";
          }
          row.appendChild(gutter);
          row.appendChild(txt);
          hunkEl.appendChild(row);
        }
        body.appendChild(hunkEl);
        prevHunkEnd = hk.end;
      }
      if (prevHunkEnd < parts.length) {
        var sepEnd = document.createElement("div");
        sepEnd.style.cssText = "color:#94a3b8;text-align:center;padding:6px 0;font-size:11px;background:#f8fafc;border-top:1px solid #f1f5f9;";
        sepEnd.textContent = "⋯ 后面 " + (parts.length - prevHunkEnd) + " 行未变更 ⋯";
        body.appendChild(sepEnd);
      }
      panel.diffEl.appendChild(body);
      // 默认聚焦到第一处变更
      setTimeout(function(){ scrollPrdDiffToHunk(0); }, 40);
    }
    function selectPrdRevision(id){
      // 基准版本跨选择保持不变；若与新选中的版本冲突则回退为"自动(上一版)"
      if (__prdRevState.baseId === id) __prdRevState.baseId = "";
      __prdRevState.selectedId = id;
      var panel = ensurePrdRevPanel();
      if (panel.restoreBtn) panel.restoreBtn.style.display = "";
      renderPrdRevisionList();
      loadPrdRevisionDiff();
    }
    function prdRevOptionLabel(r){
      var label = prdRevFmtTime(r.createdAt) + " · " + (r.kind === "milestone" ? "里程碑" : "自动");
      var note = String(r.note || "").trim();
      if (note) {
        if (note.length > 14) note = note.slice(0, 14) + "…";
        label += " · " + note;
      }
      return label;
    }
    function populatePrdRevBaseSelect(){
      var panel = ensurePrdRevPanel();
      if (!panel.baseSelect) return;
      var revs = __prdRevState.revisions || [];
      var selectedId = __prdRevState.selectedId;
      // 基准版本已被删除或与选中版本相同时回退为自动
      var baseValid = false;
      for (var i = 0; i < revs.length; i++) {
        if (revs[i] && revs[i].id === __prdRevState.baseId && revs[i].id !== selectedId) { baseValid = true; break; }
      }
      if (!baseValid) __prdRevState.baseId = "";
      panel.baseSelect.innerHTML = "";
      var optAuto = document.createElement("option");
      optAuto.value = "";
      optAuto.textContent = "自动（上一版）";
      panel.baseSelect.appendChild(optAuto);
      for (var j = 0; j < revs.length; j++) {
        var r = revs[j];
        if (!r || r.id === selectedId) continue;
        var opt = document.createElement("option");
        opt.value = r.id;
        opt.textContent = prdRevOptionLabel(r);
        panel.baseSelect.appendChild(opt);
      }
      panel.baseSelect.value = __prdRevState.baseId;
      panel.baseWrap.style.display = "inline-flex";
    }
    var __prdRevDiffReq = 0;
    function loadPrdRevisionDiff(){
      var id = __prdRevState.selectedId;
      if (!id) return;
      var panel = ensurePrdRevPanel();
      populatePrdRevBaseSelect();
      panel.diffEl.textContent = "加载中…";
      var reqToken = ++__prdRevDiffReq;
      // revisions 按 createdAt DESC 排序,所以自动模式下前一版 = idx+1
      var revs = __prdRevState.revisions || [];
      var idx = -1;
      for (var i = 0; i < revs.length; i++) {
        if (revs[i] && revs[i].id === id) { idx = i; break; }
      }
      var baseMeta = null;
      var baseIsAuto = !__prdRevState.baseId;
      if (baseIsAuto) {
        baseMeta = (idx >= 0 && idx + 1 < revs.length) ? revs[idx + 1] : null;
      } else {
        for (var k = 0; k < revs.length; k++) {
          if (revs[k] && revs[k].id === __prdRevState.baseId) { baseMeta = revs[k]; break; }
        }
      }
      var pSelected = pmFetch("/api/prd/revisions/" + encodeURIComponent(id))
        .then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
      var pBase = baseMeta
        ? pmFetch("/api/prd/revisions/" + encodeURIComponent(baseMeta.id))
            .then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        : Promise.resolve({ bodyMd: "", createdAt: "" });
      Promise.all([pSelected, pBase]).then(function(both){
        if (reqToken !== __prdRevDiffReq) return; // 已有更新的请求,丢弃本次结果
        var sel = both[0], base = both[1];
        var headTitle;
        if (baseMeta) {
          headTitle = "对比：" + (baseIsAuto ? "上一版" : "基准版") + " (" + prdRevFmtTime(base.createdAt) + ") → 选中版本 (" + prdRevFmtTime(sel.createdAt) + ")";
        } else {
          headTitle = "首个版本：" + prdRevFmtTime(sel.createdAt) + "（无更早版本，全部内容均为新增）";
        }
        renderPrdDiff(base.bodyMd || "", sel.bodyMd || "", headTitle);
      }).catch(function(e){
        if (reqToken !== __prdRevDiffReq) return;
        panel.diffEl.textContent = "加载失败：" + (e && e.message ? e.message : e);
      });
    }
    function refreshPrdRevisions(){
      if (!prdDocumentId) return Promise.resolve();
      __prdRevState.currentBody = vditorInst && vditorReady ? finalizePrdFromVditor(vditorInst.getValue() || "") : (prdRawText || "");
      return pmFetch("/api/prd/revisions?documentId=" + encodeURIComponent(prdDocumentId))
        .then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function(data){
          __prdRevState.revisions = (data && data.revisions) || [];
          // 之前选中的版本可能已不存在,清掉选中态避免悬空
          var revs = __prdRevState.revisions;
          if (__prdRevState.selectedId) {
            var stillThere = false;
            for (var i = 0; i < revs.length; i++) {
              if (revs[i] && revs[i].id === __prdRevState.selectedId) { stillThere = true; break; }
            }
            if (!stillThere) {
              __prdRevState.selectedId = "";
              __prdRevState.baseId = "";
              var panel0 = ensurePrdRevPanel();
              if (panel0.restoreBtn) panel0.restoreBtn.style.display = "none";
              if (panel0.baseWrap) panel0.baseWrap.style.display = "none";
              panel0.diffTitleEl.textContent = "选择左侧版本查看差异（可在右上方切换对比基准）";
              panel0.diffEl.innerHTML = "";
            } else {
              populatePrdRevBaseSelect();
            }
          }
          renderPrdRevisionList();
        })
        .catch(function(e){
          var panel = ensurePrdRevPanel();
          panel.listEl.innerHTML = '<div style="padding:24px 16px;color:#dc2626;">加载失败：' + esc(String(e && e.message ? e.message : e)) + '</div>';
        });
    }
    function openPrdRevisionPanel(){
      if (!prdDocumentId) { alert("当前没有 documentId"); return; }
      var panel = ensurePrdRevPanel();
      panel.root.hidden = false;
      panel.root.style.display = "flex";
      if (panel.restoreBtn) panel.restoreBtn.style.display = "none";
      if (panel.baseWrap) panel.baseWrap.style.display = "none";
      __prdRevState.selectedId = "";
      __prdRevState.baseId = "";
      panel.diffTitleEl.textContent = "选择左侧版本查看差异（可在右上方切换对比基准）";
      panel.diffEl.innerHTML = "";
      refreshPrdRevisions();
    }

    function mountVditor(){
      if (typeof Vditor === "undefined") return Promise.resolve(null);
      var host = document.getElementById("vditor-root");
      if (!host) return Promise.resolve(null);
      if (vditorInst && vditorReady) {
        vditorInst.setValue(preparePrdForVditor(prdRawText), true);
        prdRichBaseline = String(vditorInst.getValue() || "");
        prdRichBaselineText = prdRawText;
        resizePrdVditor();
        return Promise.resolve(vditorInst);
      }
      return new Promise(function(resolve){
        requestAnimationFrame(function(){
          requestAnimationFrame(function(){
            vditorInst = new Vditor("vditor-root", {
              height: getPrdEditorHeight(),
              width: "100%",
              mode: "wysiwyg",
              value: preparePrdForVditor(prdRawText),
              lang: "zh_CN",
              cache: { enable: false },
              outline: { enable: true, position: "right" },
              toolbarConfig: { pin: true },
              toolbar: [
                "emoji", "headings", "bold", "italic", "strike",
                {
                  name: "color",
                  tip: "字体颜色",
                  tipPosition: "s",
                  icon: '<svg viewBox="0 0 32 32" width="16" height="16"><text x="16" y="22" text-anchor="middle" font-size="20" font-weight="bold" fill="currentColor">A</text><rect x="6" y="25" width="20" height="3" fill="#e83e3e"/></svg>',
                  click: function(){ openPrdColorPicker(); }
                },
                "link", "|",
                "list", "ordered-list", "check", "outdent", "indent", "|",
                "quote", "line", "code", "inline-code", "insert-before", "insert-after", "|",
                "upload",
                {
                  name: "imgsize",
                  tip: "图片尺寸",
                  tipPosition: "s",
                  icon: '<svg viewBox="0 0 32 32" width="16" height="16"><rect x="4" y="6" width="24" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 22l5-6 4 4 3-2 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="22" cy="12" r="2" fill="currentColor"/></svg>',
                  click: function(){ openPrdImageWidth(); }
                },
                "table", "|",
                "undo", "redo", "|",
                "fullscreen", "edit-mode",
                { name: "more", toolbar: ["both", "code-theme", "content-theme", "export", "outline", "preview", "devtools", "info", "help"] },
              ],
              preview: {
                markdown: { mark: true, linkBase: prdAssetsUrlBase ? prdAssetsUrlBase.replace(/assets\\/$/, "") : "" },
                hljs: { style: "github", lineNumber: true },
                mermaid: { theme: "neutral" },
              },
              upload: {
                accept: "image/*",
                max: 8 * 1024 * 1024,
                handler: function(files){ uploadPrdImages(files); },
              },
              after: function(){
                vditorReady = true;
                prdRichBaseline = String(vditorInst.getValue() || "");
                prdRichBaselineText = prdRawText;
                bindPrdResize();
                requestAnimationFrame(function(){ resizePrdVditor(); });
                setTimeout(resizePrdVditor, 60);
                setTimeout(resizePrdVditor, 240);
                resolve(vditorInst);
              },
            });
          });
        });
      });
    }
    function inlineMdText(s){
      var raw = String(s == null ? "" : s);
      var placeholders = [];
      var sources = [];
      function push(html, source){
        var token = "\\u0000pmsafe" + placeholders.length + "\\u0000";
        placeholders.push(html);
        sources.push(source);
        return token;
      }
      // 属性中的片段还原为原文后再转义，避免把片段 HTML 插入属性。
      function sourceText(value){
        for (var p = sources.length - 1; p >= 0; p--) {
          value = value.split("\\u0000pmsafe" + p + "\\u0000").join(sources[p]);
        }
        return value;
      }
      var mdTick = String.fromCharCode(96);
      var inlineCodeRe = new RegExp(mdTick + "([^" + mdTick + "]+)" + mdTick, "g");
      raw = raw.replace(inlineCodeRe, function(m, code){ return push("<code>" + esc(code) + "</code>", m); });
      // 表格内的显式换行保留为标签，其余 HTML 仍按白名单处理。
      raw = raw.replace(/<br\\s*\\/?>/gi, function(m){ return push("<br>", m); });
      // 白名单 1: <span style="color:#xxx">…</span> —— 用于 PRD 文字着色
      raw = raw.replace(/<span\\s+style\\s*=\\s*"color\\s*:\\s*([^";<>]+)"\\s*>([^<]*)<\\/span>/gi,
        function(m, color, inner){
          var c = sourceText(color).trim();
          if (!/^(#[0-9a-fA-F]{3,8}|rgba?\\([^)]+\\)|[a-zA-Z]+)$/.test(c)) return m;
          var encInner = inner.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
          return push('<span style="color:' + esc(c) + '">' + encInner + '</span>', m);
        });
      // 白名单 2: <img src="…" [width="…"] [height="…"] [alt="…"]> —— 用于 PRD 自定义图片尺寸
      raw = raw.replace(/<img\\s+([^>]+?)\\s*\\/?>/gi, function(m, attrs){
        var src = (attrs.match(/\\bsrc\\s*=\\s*"([^"]+)"/i) || [,""])[1];
        if (!src) return m;
        var w = (attrs.match(/\\bwidth\\s*=\\s*"?([^"\\s>]+)"?/i) || [,""])[1];
        var h = (attrs.match(/\\bheight\\s*=\\s*"?([^"\\s>]+)"?/i) || [,""])[1];
        var alt = (attrs.match(/\\balt\\s*=\\s*"([^"]*)"/i) || [,""])[1];
        var html = '<img src="' + esc(resolvePrdAssetSrc(sourceText(src))) + '"';
        if (/^[\\d.]+(px|%|em|rem)?$/.test(w)) html += ' width="' + w + '"';
        if (/^[\\d.]+(px|%|em|rem)?$/.test(h)) html += ' height="' + h + '"';
        if (alt) html += ' alt="' + esc(sourceText(alt)) + '"';
        html += '>';
        return push(html, m);
      });
      // Markdown 图片先于链接解析，供表格单元格、正文和列表共用，并复用文档图片路径。
      raw = raw.replace(/!\\[([^\\]]*)\\]\\(([^)]+)\\)/g, function(m, alt, src){
        return push('<img src="' + esc(resolvePrdAssetSrc(sourceText(src))) + '" alt="' + esc(sourceText(alt)) + '">', m);
      });
      // 白名单 3: [text](url) Markdown 行内链接 —— 主要支持 §6.0 REQ 反向索引中的 #prd-sec-X-Y 锚跳转
      // URL 允许：#anchor / http(s):// / mailto: / 相对路径(./ ../ assets/ 等)；阻止 javascript:/data:/file: 等危险协议
      raw = raw.replace(/\\[([^\\]]+)\\]\\(([^)\\s]+)\\)/g, function(m, text, url){
        var safe = sourceText(String(url || "")).trim();
        if (!safe) return m;
        if (/^(javascript|data|file|vbscript):/i.test(safe)) return m;
        // 仅允许：anchor / http(s) / mailto / 相对路径(不含协议前缀)
        var ok = /^#/.test(safe)
          || /^https?:\\/\\//i.test(safe)
          || /^mailto:/i.test(safe)
          || !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(safe); // 无协议视为相对路径
        if (!ok) return m;
        return push('<a href="' + esc(safe) + '">' + esc(text) + '</a>', m);
      });
      var out = esc(raw).replace(/\\*\\*([^*]+)\\*\\*/g,"<strong>$1</strong>");
      // 后创建的片段可能包含先创建的片段（如链接中的图片），按逆序完整还原。
      for (var p = placeholders.length - 1; p >= 0; p--) {
        out = out.split("\\u0000pmsafe" + p + "\\u0000").join(placeholders[p]);
      }
      return out;
    }
    // 缩进式无序列表 → 嵌套 <ul>；items: [{indent: 前导空格数, text}]，按相对缩进构建层级
    function buildNestedUl(items){
      var out = [];
      var stack = [];
      for(var k=0;k<items.length;k++){
        var ind = items[k].indent, txt = items[k].text;
        if(stack.length === 0 || ind > stack[stack.length-1]){
          out.push("<ul>"); stack.push(ind); out.push("<li>"+inlineMdText(txt));
        } else {
          out.push("</li>");
          while(stack.length > 1 && ind < stack[stack.length-1]){ out.push("</ul></li>"); stack.pop(); }
          stack[stack.length-1] = ind;
          out.push("<li>"+inlineMdText(txt));
        }
      }
      if(stack.length){
        out.push("</li>");
        while(stack.length > 1){ out.push("</ul></li>"); stack.pop(); }
        out.push("</ul>");
      }
      return out.join("");
    }
    var mermaidInited = false;
    function initMermaidOnce(){
      if (mermaidInited || typeof mermaid === "undefined") return;
      mermaid.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "loose", fontFamily: "inherit" });
      mermaidInited = true;
    }
    function markdownToHtml(md){
      md = stripTraceabilityMetadataForPreview(md);
      var lines = String(md || "").split(/\\r?\\n/);
      var out = [];
      var inUl = false;
      function closeUl(){if(inUl){out.push("</ul>");inUl=false;}}
      var mdFenceTick = String.fromCharCode(96);
      var mdFenceOpenRe = new RegExp("^" + mdFenceTick + mdFenceTick + mdFenceTick + "(\\\\w*)\\\\s*$");
      var mdFenceCloseRe = new RegExp("^" + mdFenceTick + mdFenceTick + mdFenceTick + "\\\\s*$");
      for(var i=0;i<lines.length;i++){
        var line = lines[i];
        var fenceMatch = line.match(mdFenceOpenRe);
        if(fenceMatch){
          closeUl();
          var lang = (fenceMatch[1] || "").toLowerCase();
          var buf = [];
          i++;
          while(i < lines.length && !mdFenceCloseRe.test(lines[i])){
            buf.push(lines[i]);
            i++;
          }
          var code = buf.join("\\n");
          if(lang === "mermaid"){
            var safe = code.replace(/&/g,"&amp;").replace(/</g,"&lt;");
            out.push('<div class="prd-mermaid-wrap"><pre class="mermaid">'+safe+"</pre></div>");
          } else {
            out.push('<pre class="prd-code-block"><code>'+esc(code)+"</code></pre>");
          }
          continue;
        }
        if(/^>\\s?/.test(line)){
          closeUl();
          var bq = [];
          while(i < lines.length && /^>\\s?/.test(lines[i])){
            bq.push(lines[i].replace(/^>\\s?/,""));
            i++;
          }
          i--;
          out.push("<blockquote><p>"+bq.map(inlineMdText).join("</p><p>")+"</p></blockquote>");
          continue;
        }
        if(/^---\\s*$/.test(line)){closeUl();out.push("<hr>");continue;}
        if(/^######\\s+/.test(line)){closeUl();out.push("<h6>"+esc(line.replace(/^######\\s+/,""))+"</h6>");continue;}
        if(/^#####\\s+/.test(line)){closeUl();out.push("<h5>"+esc(line.replace(/^#####\\s+/,""))+"</h5>");continue;}
        if(/^####\\s+/.test(line)){closeUl();out.push("<h4>"+esc(line.replace(/^####\\s+/,""))+"</h4>");continue;}
        if(/^###\\s+/.test(line)){closeUl();out.push("<h3>"+esc(line.replace(/^###\\s+/,""))+"</h3>");continue;}
        if(/^##\\s+/.test(line)){closeUl();out.push("<h2>"+esc(line.replace(/^##\\s+/,""))+"</h2>");continue;}
        if(/^#\\s+/.test(line)){closeUl();out.push("<h1>"+esc(line.replace(/^#\\s+/,""))+"</h1>");continue;}
        var imgLine = line.match(/^!\\[([^\\]]*)\\]\\(([^)]+)\\)\\s*$/);
        if(imgLine){
          closeUl();
          out.push('<p class="prd-md-img"><img src="'+esc(resolvePrdAssetSrc(imgLine[2]))+'" alt="'+esc(imgLine[1])+'"></p>');
          continue;
        }
        var ulItemRe = /^(\\s*)[-*+]\\s+(.*)$/;
        if(ulItemRe.test(line)){
          closeUl();
          var ulItems = [];
          while(i < lines.length){
            var ulm = lines[i].match(ulItemRe);
            if(!ulm) break;
            ulItems.push({ indent: ulm[1].replace(/\\t/g, "  ").length, text: ulm[2] });
            i++;
          }
          i--;
          out.push(buildNestedUl(ulItems));
          continue;
        }
        if(/^\\|/.test(line) && /\\|$/.test(line) && /^\\|\\s*:?-+:?\\s*(\\|\\s*:?-+:?\\s*)+\\|?$/.test(lines[i+1] || "")){
          closeUl();
          var headers = line.split("|").slice(1,-1).map(function(x){return x.trim();});
          i += 2;
          var rows = [];
          while(i < lines.length && /^\\|/.test(lines[i]) && /\\|$/.test(lines[i])){
            rows.push(lines[i].split("|").slice(1,-1).map(function(x){return x.trim();}));
            i++;
          }
          i--;
          out.push("<table><thead><tr>"+headers.map(function(h){return "<th>"+inlineMdText(h)+"</th>";}).join("")+"</tr></thead><tbody>"+rows.map(function(r){return "<tr>"+r.map(function(c){return "<td>"+inlineMdText(c)+"</td>";}).join("")+"</tr>";}).join("")+"</tbody></table>");
          continue;
        }
        if(!line.trim()){closeUl();continue;}
        closeUl();out.push("<p>"+inlineMdText(line)+"</p>");
      }
      closeUl();
      return out.join("");
    }
    var __prdImageViewer = null;
    function showPrdImagePreview(image){
      var src = image.getAttribute("src") || image.currentSrc;
      if (!src) return;
      if (!__prdImageViewer) {
        var dialog = document.createElement("dialog");
        dialog.className = "prd-image-viewer";
        dialog.setAttribute("aria-label", "图片预览");
        dialog.innerHTML = '<div class="prd-image-viewer__toolbar"><span class="prd-image-viewer__title"></span><button type="button" data-image-size aria-pressed="false">原始尺寸</button><button type="button" data-image-close aria-label="关闭图片预览" autofocus>关闭 ×</button></div><div class="prd-image-viewer__stage"><img alt=""></div>';
        var stage = dialog.querySelector(".prd-image-viewer__stage");
        var sizeButton = dialog.querySelector("[data-image-size]");
        sizeButton.addEventListener("click", function(){
          var original = dialog.classList.toggle("is-original");
          sizeButton.textContent = original ? "适应窗口" : "原始尺寸";
          sizeButton.setAttribute("aria-pressed", String(original));
          stage.scrollTop = 0;
          stage.scrollLeft = 0;
        });
        dialog.querySelector("[data-image-close]").addEventListener("click", function(){ dialog.close(); });
        dialog.addEventListener("click", function(event){
          if (event.target === dialog || event.target === stage) dialog.close();
        });
        dialog.addEventListener("close", function(){ dialog.querySelector("img").removeAttribute("src"); });
        document.body.appendChild(dialog);
        __prdImageViewer = dialog;
      }
      var viewer = __prdImageViewer;
      viewer.classList.remove("is-original");
      var size = viewer.querySelector("[data-image-size]");
      size.textContent = "原始尺寸";
      size.setAttribute("aria-pressed", "false");
      viewer.querySelector(".prd-image-viewer__title").textContent = image.alt || "图片预览";
      var largeImage = viewer.querySelector("img");
      largeImage.alt = image.alt || "图片预览";
      largeImage.setAttribute("src", src);
      image.focus({ preventScroll: true });
      if (!viewer.open) viewer.showModal();
      viewer.querySelector(".prd-image-viewer__stage").scrollTo(0, 0);
    }
    function bindPrdImagePreview(root){
      root.querySelectorAll("img").forEach(function(image){
        image.tabIndex = 0;
        image.setAttribute("role", "button");
        image.setAttribute("aria-haspopup", "dialog");
        image.setAttribute("aria-label", (image.alt || "图片") + "，点击放大查看");
        image.title = "点击放大查看";
      });
      if (root.__prdImagePreviewBound) return;
      root.__prdImagePreviewBound = true;
      function open(event){
        if (event.type === "keydown" && event.key !== "Enter" && event.key !== " ") return;
        var image = event.target;
        if (!image || image.tagName !== "IMG") return;
        event.preventDefault();
        event.stopPropagation();
        showPrdImagePreview(image);
      }
      // 捕获阶段接管图片点击，链接内的图片也直接预览。
      root.addEventListener("click", open, true);
      root.addEventListener("keydown", open, true);
    }
    function renderPrdPreviewContent(root, md){
      if(!root) return;
      root.innerHTML = '<article class="prd-preview-content">' + markdownToHtml(md) + '</article>';
      bindPrdImagePreview(root);
      buildPrdToc(root);
      // 接管所有 hash 锚链接（如 §6.0 REQ 反向索引里的 [6.X](#prd-sec-6-X)），
      // 防止浏览器把 hash 解析为相对 URL 后被 SPA / iframe 路由吞掉变成 404
      root.querySelectorAll('a[href^="#"]').forEach(function(a){
        a.addEventListener("click", function(e){
          var href = a.getAttribute("href") || "";
          if (!/^#/.test(href) || href.length < 2) return;
          var id = href.slice(1);
          var target = root.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(id) : id.replace(/[^\\w\\u4e00-\\u9fa5-]/g, "")))
            || document.getElementById(id);
          if (!target) return;
          e.preventDefault();
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });
      var nodes = root.querySelectorAll("pre.mermaid");
      if(nodes.length){
        initMermaidOnce();
        if(typeof mermaid !== "undefined" && mermaid.run){
          try {
            mermaid.run({ nodes: Array.prototype.slice.call(nodes), suppressErrors: true });
          } catch(e) {}
        }
      }
    }

    // === PRD TOC: 阅读模式下,根据 h1/h2/h3 自动生成右侧目录,支持折叠/点击跳转/滚动高亮 ===
    var __prdTocObserver = null;
    var __prdTocToggleBound = false;
    var PRD_TOC_COLLAPSED_KEY = "pm_prd_toc_collapsed";
    function isPrdTocCollapsedPref(){
      try { return sessionStorage.getItem(PRD_TOC_COLLAPSED_KEY) === "1"; } catch(e){ return false; }
    }
    function setPrdTocCollapsed(nav, collapsed){
      if(!nav) return;
      nav.classList.toggle("is-collapsed", !!collapsed);
      var btn = document.getElementById("prd-toc-toggle");
      if(btn){
        btn.textContent = collapsed ? "‹" : "›";
        btn.title = collapsed ? "展开目录" : "收起目录";
        btn.setAttribute("aria-label", collapsed ? "展开目录" : "收起目录");
      }
      try { sessionStorage.setItem(PRD_TOC_COLLAPSED_KEY, collapsed ? "1" : "0"); } catch(e){}
    }
    function wirePrdTocToggle(){
      if(__prdTocToggleBound) return;
      var nav = document.getElementById("prd-toc");
      if(!nav) return;
      // 折叠按钮 + 整个折叠状态下的 head 点击都能展开
      nav.addEventListener("click", function(e){
        var btn = e.target.closest && e.target.closest("#prd-toc-toggle, .prd-toc__head");
        if(!btn) return;
        // 展开态下:只有按钮触发折叠;折叠态下:整个 head 触发展开
        if(nav.classList.contains("is-collapsed")){
          setPrdTocCollapsed(nav, false);
        } else if(e.target.closest("#prd-toc-toggle")){
          setPrdTocCollapsed(nav, true);
        }
      });
      __prdTocToggleBound = true;
    }

    function slugifyHeading(text, idx){
      var s = String(text || "").trim()
        .replace(/[\\s\\u00A0]+/g, "-")
        .replace(/[^\\w\\u4e00-\\u9fa5-]/g, "")
        .slice(0, 60);
      return "prd-h-" + (s || "node") + "-" + idx;
    }
    /** 从 heading 文案前缀里提取「章节编号」并生成稳定锚 id，便于 markdown 内部反向索引跳转
     *  例：「6.1 订阅管理 ...」→ "prd-sec-6-1"；「6.1.2 …」→ "prd-sec-6-1-2"；无编号前缀返回 "" */
    function extractStableSectionAnchor(text){
      var m = String(text || "").trim().match(/^(\\d+(?:\\.\\d+)+)\\b/);
      if(!m) return "";
      return "prd-sec-" + m[1].replace(/\\./g, "-");
    }
    function buildPrdToc(root){
      var nav = document.getElementById("prd-toc");
      var list = document.getElementById("prd-toc-list");
      if(!nav || !list || !root) return;
      if(__prdTocObserver){ __prdTocObserver.disconnect(); __prdTocObserver = null; }
      var headings = root.querySelectorAll("h1, h2, h3");
      // §6.1.2 等更深层级 heading 不进 TOC，但仍需稳定 id 供反向索引跳转
      var deepHeadings = root.querySelectorAll("h4, h5, h6");
      var usedStable = {};
      // 先把所有 heading（含 h4~h6）的稳定 id 都注册一遍：优先级 high → low，避免后写覆盖前面
      function applyStableId(h){
        var stable = extractStableSectionAnchor(h.textContent);
        if (stable && !usedStable[stable]) {
          h.id = stable;
          usedStable[stable] = true;
          h.style.scrollMarginTop = "16px";
          return true;
        }
        return false;
      }
      for(var d = 0; d < deepHeadings.length; d++){ applyStableId(deepHeadings[d]); }
      if(!headings.length){
        nav.classList.remove("is-on");
        list.innerHTML = "";
        return;
      }
      var items = [];
      for(var i = 0; i < headings.length; i++){
        var h = headings[i];
        var lvl = parseInt(h.tagName.slice(1), 10);
        // 优先用 X.Y 稳定锚；不可用时退回 slugify
        var id;
        if (applyStableId(h)) {
          id = h.id;
        } else {
          id = h.id || slugifyHeading(h.textContent, i);
          h.id = id;
        }
        h.style.scrollMarginTop = "16px";
        items.push({ id: id, level: lvl, text: h.textContent || "" });
      }
      var html = items.map(function(it){
        return '<li><a class="prd-toc__item prd-toc__item--h' + it.level +
               '" href="#' + it.id + '" data-toc-id="' + it.id + '" title="' +
               String(it.text).replace(/"/g, "&quot;") + '">' +
               String(it.text).replace(/</g, "&lt;").replace(/>/g, "&gt;") +
               '</a></li>';
      }).join("");
      list.innerHTML = html;
      // 仅在阅读模式真正显示 TOC
      if (typeof prdMode === "undefined" || prdMode === "read") {
        nav.classList.add("is-on");
      } else {
        nav.classList.remove("is-on");
      }
      // 应用之前保存的折叠偏好
      setPrdTocCollapsed(nav, isPrdTocCollapsedPref());
      wirePrdTocToggle();
      // 点击 TOC 项 → 平滑滚动到对应标题
      list.onclick = function(e){
        var a = e.target.closest && e.target.closest("[data-toc-id]");
        if(!a) return;
        e.preventDefault();
        var target = document.getElementById(a.getAttribute("data-toc-id"));
        if(target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      };
      // 滚动监听:当前可见标题高亮
      var preview = document.getElementById("prd-preview-wrap");
      if(preview && typeof IntersectionObserver !== "undefined"){
        __prdTocObserver = new IntersectionObserver(function(entries){
          // 取最靠上的相交标题
          var visible = entries.filter(function(en){ return en.isIntersecting; });
          if(!visible.length) return;
          visible.sort(function(a, b){
            return a.boundingClientRect.top - b.boundingClientRect.top;
          });
          var id = visible[0].target.id;
          var anchors = list.querySelectorAll(".prd-toc__item");
          for(var j = 0; j < anchors.length; j++){
            var on = anchors[j].getAttribute("data-toc-id") === id;
            anchors[j].classList.toggle("is-active", on);
            if(on){
              // 自动滚动 TOC 让当前项可见
              try { anchors[j].scrollIntoView({ block: "nearest" }); } catch(e){}
            }
          }
        }, { root: preview, rootMargin: "0px 0px -70% 0px", threshold: 0 });
        for(var k = 0; k < headings.length; k++) __prdTocObserver.observe(headings[k]);
      }
    }
    function setPrdMsg(t){
      var el = document.getElementById("prd-msg");
      if (el) el.textContent = t || "";
    }
    function syncPrdFromActiveMode(){
      if (!document.getElementById("prd-preview-wrap")) return;
      if (prdMode === "source") {
        var ta = document.getElementById("prd-editor");
        if (ta) prdRawText = ta.value;
      } else if (prdMode === "rich" && vditorInst && vditorReady) {
        var richValue = String(vditorInst.getValue() || "");
        prdRawText = richValue === prdRichBaseline ? prdRichBaselineText : finalizePrdFromVditor(richValue);
      }
    }
    function prdNeedsSaveBeforeNavigation(){
      if (prdSavedText === null || !document.getElementById("prd-preview-wrap") ||
          __PM_SHARE_MODE || !pmViewerHasPerm("prd.requirement_doc.edit")) return false;
      syncPrdFromActiveMode();
      return !!prdSaveInFlight || prdRawText !== prdSavedText;
    }
    function savePrdDocument(automatic){
      if (prdSaveInFlight) return prdSaveInFlight;
      if (prdSavedText === null || __PM_SHARE_MODE || !pmViewerHasPerm("prd.requirement_doc.edit")) return Promise.resolve(false);
      var force = !automatic;
      function saveLatest(){
        syncPrdFromActiveMode();
        var content = prdRawText;
        if (!force && content === prdSavedText) return Promise.resolve(true);
        force = false;
        if (!prdDocumentId) return Promise.reject(new Error("缺少文档 ID，请从工作台重新打开预览台。"));
        setPrdMsg(automatic ? "自动保存中…" : "保存中…");
        return pmFetch("/api/prd/requirement-doc", {
          method: "PUT",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ documentId: prdDocumentId, content: content }),
        }).then(readJsonFromApiResponse).then(function(){
          prdSavedText = content;
          syncPrdFromActiveMode();
          // 用户可能在请求期间继续输入；保存最新一版后才允许离开。
          if (prdRawText !== prdSavedText) return saveLatest();
          return true;
        });
      }
      prdSaveInFlight = Promise.resolve().then(saveLatest).then(function(result){
        prdSaveInFlight = null;
        setPrdMsg(automatic ? "已自动保存" : "已保存");
        return result;
      }, function(error){
        prdSaveInFlight = null;
        setPrdMsg((automatic ? "自动保存失败" : "保存失败") + "，当前编辑已保留，请重试：" + String(error && error.message || error));
        throw error;
      });
      return prdSaveInFlight;
    }
    function savePrdBeforeNavigation(next){
      prdNextNavigation = next;
      if (prdNavigationInFlight) return prdNavigationInFlight;
      prdNavigationInFlight = savePrdDocument(true).then(function(){
        var action = prdNextNavigation;
        prdNextNavigation = null;
        prdNavigationInFlight = null;
        return action();
      }, function(){
        prdNextNavigation = null;
        prdNavigationInFlight = null;
        return false;
      });
      return prdNavigationInFlight;
    }
    function setPrdMode(mode){
      if ((mode !== prdMode || prdSaveInFlight) && prdNeedsSaveBeforeNavigation()) {
        return savePrdBeforeNavigation(function(){ return setPrdMode(mode); });
      }
      syncPrdFromActiveMode();
      prdMode = mode;
      var prev = document.getElementById("prd-preview-wrap");
      var vWrap = document.getElementById("prd-vditor-wrap");
      var edWrap = document.getElementById("prd-editor-wrap");
      document.querySelectorAll("[data-prd-mode]").forEach(function(b){
        b.classList.toggle("is-active", b.getAttribute("data-prd-mode") === mode);
      });
      if (prev) {
        prev.style.display = mode === "read" ? "block" : "none";
        if (mode === "read") renderPrdPreviewContent(prev, prdRawText);
      }
      // 非阅读模式 → 收 TOC;阅读模式且已有标题 → 展开 TOC(flex 自动占位)
      var tocNav = document.getElementById("prd-toc");
      if (tocNav) {
        if (mode !== "read") {
          tocNav.classList.remove("is-on");
        } else if (tocNav.querySelector("[data-toc-id]")) {
          tocNav.classList.add("is-on");
        }
      }
      if (vWrap) vWrap.classList.toggle("is-on", mode === "rich");
      if (edWrap) edWrap.classList.toggle("is-on", mode === "source");
      if (mode === "source") {
        unbindPrdResize();
        var ta = document.getElementById("prd-editor");
        if (ta) ta.value = prdRawText;
      } else if (mode !== "rich") {
        unbindPrdResize();
      }
      if (mode === "rich") {
        mountVditor().then(function(){ resizePrdVditor(); }).catch(function(){});
      }
    }
    function prdDownloadFilename(title){
      var t = String(title || "需求文档").replace(/[\\/\\\\?%*:|"<>\\n\\r]/g, "_").trim();
      if (!t) t = "需求文档";
      return t + "-需求文档.md";
    }
    function downloadPrdFile(){
      syncPrdFromActiveMode();
      var text = String(prdRawText || "");
      if (!text.trim()) {
        setPrdMsg("暂无可下载内容");
        setTimeout(function(){ setPrdMsg(""); }, 2500);
        return;
      }
      try {
        var blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = prdDownloadFilename(prdDocTitle);
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function(){ URL.revokeObjectURL(url); }, 2000);
        setPrdMsg("已开始下载");
        setTimeout(function(){ setPrdMsg(""); }, 2000);
      } catch (e) {
        setPrdMsg("下载失败：" + String(e && e.message ? e.message : e));
      }
    }
    function wirePrdToolbar(){
      var canEditPrd = pmViewerHasPerm("prd.requirement_doc.edit");
      var canDownloadPrd = pmViewerHasPerm("prd.requirement_doc.download");
      document.querySelectorAll("[data-prd-mode]").forEach(function(b){
        var mode = b.getAttribute("data-prd-mode");
        if (!canEditPrd && (mode === "rich" || mode === "source")) {
          b.style.display = "none";
          return;
        }
        b.onclick = function(){
          setPrdMode(mode);
        };
      });
      var downloadBtn = document.getElementById("prd-download");
      if (downloadBtn) {
        if (!canDownloadPrd) downloadBtn.style.display = "none";
        else downloadBtn.onclick = downloadPrdFile;
      }
      var revBtn = document.getElementById("prd-revisions");
      if (revBtn) revBtn.onclick = function(){ openPrdRevisionPanel(); };
      var saveBtn = document.getElementById("prd-save");
      if (saveBtn && !canEditPrd) {
        saveBtn.style.display = "none";
        saveBtn = null;
      }
      if (saveBtn) {
        saveBtn.onclick = function(){ return savePrdDocument(false).catch(function(){}); };
      }
    }
    function showPrd(){
      if (prdNeedsSaveBeforeNavigation()) return savePrdBeforeNavigation(showPrd);
      destroyVditor();
      prdSavedText = null;
      activateTab("prd");
      viewTitle.textContent = "PRD：需求文档.md";
      setNewWindow("../需求文档.md");
      viewport.innerHTML =
        '<div class="prd-shell">' +
        '<div class="prd-toolbar">' +
        '<button type="button" data-prd-mode="read" class="is-active">阅读</button>' +
        '<button type="button" data-prd-mode="rich" disabled>编辑</button>' +
        '<button type="button" data-prd-mode="source" disabled>Markdown</button>' +
        '<button type="button" class="prd-save" id="prd-save" disabled>保存</button>' +
        '<button type="button" class="prd-download" id="prd-download" title="下载当前 PRD 为 Markdown 文件">下载</button>' +
        (pmViewerHasPerm("prd.requirement_doc.revisions.view") ?
          '<button type="button" class="prd-revisions" id="prd-revisions" title="查看历史快照与差异">⏱ 变更记录</button>' : "") +
        '<span class="prd-msg" id="prd-msg"></span></div>' +
        '<div class="prd-body" id="prd-body">' +
          '<div class="prd-preview-wrap" id="prd-preview-wrap">正在加载 PRD...</div>' +
          '<div class="prd-vditor-wrap" id="prd-vditor-wrap"><div id="vditor-root"></div></div>' +
          '<div class="prd-editor-wrap" id="prd-editor-wrap"><textarea class="prd-editor" id="prd-editor" spellcheck="false"></textarea></div>' +
          '<nav class="prd-toc" id="prd-toc" aria-label="文档目录">' +
            '<div class="prd-toc__head">' +
              '<span class="prd-toc__title">目录</span>' +
              '<button type="button" class="prd-toc__toggle" id="prd-toc-toggle" title="收起目录" aria-label="收起目录">›</button>' +
            '</div>' +
            '<ol class="prd-toc__list" id="prd-toc-list"></ol>' +
          '</nav>' +
        '</div>' +
        "</div>";
      wirePrdToolbar();
      prdMode = "read";
      var loadingPreview = document.getElementById("prd-preview-wrap");
      var shell = viewport.querySelector(".prd-shell");
      shell.addEventListener("input", function(){
        if (prdSavedText !== null && !prdSaveInFlight) setPrdMsg("未保存，切换时将自动保存");
      });
      return fetch("../需求文档.md")
        .then(function(r){
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.text();
        })
        .then(function(text){
          if (document.getElementById("prd-preview-wrap") !== loadingPreview) return;
          prdRawText = text;
          prdSavedText = text;
          var ta = document.getElementById("prd-editor");
          if (ta) ta.value = prdRawText;
          setPrdMode("read");
          shell.querySelectorAll('[data-prd-mode="rich"], [data-prd-mode="source"], #prd-save').forEach(function(button){ button.disabled = false; });
        })
        .catch(function(err){
          if (document.getElementById("prd-preview-wrap") !== loadingPreview) return;
          var prev = document.getElementById("prd-preview-wrap");
          if (prev) {
            prev.style.display = "block";
            var vw = document.getElementById("prd-vditor-wrap");
            if (vw) vw.classList.remove("is-on");
            prev.innerHTML = "<p>无法加载需求文档：" + esc(err.message || err) + "</p>";
          }
        });
    }
    function parseYamlField(block, fieldName){
      block = String(block || "").replace(/\\r\\n/g, "\\n").replace(/\\r/g, "\\n");
      var marker = "\\n    " + fieldName + ": |";
      var idx = block.indexOf(marker);
      if (idx !== -1) {
        var rest = block.slice(idx + marker.length);
        if (rest.charAt(0) === "\\n") rest = rest.slice(1);
        var lines = rest.split("\\n");
        var out = [];
        var stopRe = /^\\s{4}(entry|precondition|rules|note|content|selector|label|type|req|change|title):\\s*/;
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i];
          if (i > 0 && stopRe.test(line)) break;
          out.push(line.replace(/^\\s{6}/, "").replace(/^\\s{4}/, ""));
        }
        return out.join("\\n").trim();
      }
      var inlineRe = new RegExp("\\\\n\\\\s*" + fieldName + ":\\\\s*([^\\\\n]+)");
      var m = block.match(inlineRe);
      return m ? m[1].trim() : "";
    }
    function parseOneAnnotationBlock(block, idHint, idx){
      var id = (idHint || (block.match(/^([^\\n]+)/) || [,""])[1] || "").trim();
      var selLine = (block.match(/\\n\\s*selector:\\s*(.+)/) || [,""])[1];
      var selector = parseAnnoScalar(selLine);
      var label = parseAnnoScalar((block.match(/\\n\\s*label:\\s*([^\\n]+)/) || [,""])[1]);
      if (!label) label = (block.match(/\\n\\s*title:\\s*([^\\n]+)/) || [,"未命名批注"])[1].trim();
      var type = (block.match(/\\n\\s*type:\\s*([^\\n]+)/) || [,"logic"])[1].trim();
      var entry = parseYamlField(block, "entry");
      var precondition = parseYamlField(block, "precondition");
      var rules = parseYamlField(block, "rules");
      var note = parseYamlField(block, "note");
      var content = parseYamlField(block, "content");
      if (!rules && content) rules = content;
      if (!rules && note) rules = note;
      var req = (block.match(/\\n\\s*req:\\s*([^\\n]+)/) || [,""])[1].trim();
      var change = (block.match(/\\n\\s*change:\\s*([^\\n]+)/) || [,""])[1].trim();
      if ((req || change) && rules && rules.indexOf("[REQ") !== 0) {
        var tag = "[" + [req, change].filter(Boolean).join(" · ") + "]\\n";
        rules = tag + rules;
      }
      if (!precondition) precondition = "无";
      if (!id) {
        var da = selector.match(/data-anno=["']([^"']+)["']/);
        if (da) id = da[1];
        else if (selector.charAt(0) === "#") id = selector.slice(1);
        else id = "anno-" + String((idx || 0) + 1);
      }
      if (!entry) entry = "";
      var item = { id:id, selector:selector, label:label, type:type, entry:entry, precondition:precondition, rules:rules };
      // Retain untouched YAML fields and traceability when a new card is added.
      item._yamlBlock = idHint != null ? "  - id: " + block : "";
      item._original = { id:id, selector:selector, label:label, type:type, entry:entry, precondition:precondition, rules:rules };
      return item;
    }
    function parseAnnoScalar(value){
      var text = String(value || "").trim();
      if (text.charAt(0) === '"') {
        try { return JSON.parse(text); } catch (e) {}
      }
      if (text.charAt(0) === "'" && text.charAt(text.length - 1) === "'") return text.slice(1, -1).replace(/''/g, "'");
      return text;
    }
    function parseAnnotations(text){
      text = String(text || "").replace(/\\r\\n/g, "\\n").replace(/\\r/g, "\\n");
      var blocks = text.split(/\\n\\s*-\\s+id:\\s+/).slice(1);
      if (blocks.length) {
        return blocks.map(function(block, idx){
          var idHint = (block.match(/^([^\\n]+)/) || [,""])[1].trim();
          return parseOneAnnotationBlock(block, idHint, idx);
        });
      }
      blocks = text.split(/\\n\\s*-\\s+selector:\\s*/).slice(1);
      return blocks.map(function(block, idx){
        var selFirst = (block.match(/^([^\\n]+)/) || [,""])[1].trim();
        return parseOneAnnotationBlock("\\n    selector: " + selFirst + block, null, idx);
      });
    }
    function isAnnoTabActive(){
      var p = document.querySelector('.panel[data-panel="anno"]');
      return !!(p && p.classList.contains("is-active"));
    }
    function setAnnoMsg(t){
      var el = document.getElementById("anno-msg");
      if (el) el.textContent = t || "";
    }
    function getYamlAnnotationsPrefix(){
      var raw = String(annoRawText || "");
      var m = raw.match(/^([\\s\\S]*?\\n)(annotations:\\s*\\n)/m);
      if (m) return m[1] + m[2];
      var f = (currentPage && currentPage.file) ? currentPage.file : "page.html";
      var t = (currentPage && currentPage.title) ? currentPage.title : "页面";
      return "page:\\n  file: " + JSON.stringify(f) + "\\n  title: " + JSON.stringify(t) + "\\n  description: |\\n    \\n\\nannotations:\\n";
    }
    function serializeAnnotationsToYamlFromItems(){
      var parts = [getYamlAnnotationsPrefix()];
      currentAnnotations.forEach(function(it){
        var sel = JSON.stringify(String(it.selector || "").trim());
        var lit = function(tx){
          var b = String(tx == null ? "" : tx).replace(/\\r\\n/g, "\\n");
          if (!b) return "\\n      \\n";
          return "\\n" + b.split("\\n").map(function(line){ return "      " + line; }).join("\\n") + "\\n";
        };
        var block =
          "  - id: " + String(it.id || "").trim() + "\\n" +
          "    selector: " + sel + "\\n" +
          "    label: " + JSON.stringify(String(it.label || "").trim()) + "\\n" +
          "    type: " + String(it.type || "logic").trim() + "\\n" +
          "    entry: |" + lit(it.entry) +
          "    precondition: |" + lit(it.precondition) +
          "    rules: |" + lit(it.rules);
        parts.push(preserveAnnoYamlBlock(it, block));
      });
      return parts.join("");
    }
    function preserveAnnoYamlBlock(item, generated){
      if (!item._yamlBlock || !item._original) return generated;
      var lines = item._yamlBlock.split("\\n");
      var fresh = generated.split("\\n");
      var indent = (item._yamlBlock.match(/\\n( +)(?:selector|label|type|entry|precondition|rules):/) || [, "    "])[1];
      ["id", "selector", "label", "type", "entry", "precondition", "rules"].forEach(function(field){
        if (item[field] === item._original[field]) return;
        if (field === "id") { lines[0] = fresh[0]; return; }
        var start = lines.findIndex(function(line){ return line.indexOf(indent + field + ":") === 0; });
        var freshStart = fresh.findIndex(function(line){ return line.indexOf("    " + field + ":") === 0; });
        function fieldEnd(list, at, width){
          var end = at + 1;
          while (end < list.length && (!list[end].trim() || /^ /.test(list[end]) && list[end].search(/\\S/) > width)) end++;
          return end;
        }
        var replacement = fresh.slice(freshStart, fieldEnd(fresh, freshStart, 4));
        while (replacement.length && !replacement[replacement.length - 1].trim()) replacement.pop();
        replacement = replacement.map(function(line){ return indent + line.slice(4); });
        if (start < 0) {
          if (lines[lines.length - 1] === "") lines.pop();
          lines.push.apply(lines, replacement);
        } else lines.splice.apply(lines, [start, fieldEnd(lines, start, indent.length) - start].concat(replacement));
      });
      return lines.join("\\n").replace(/\\n*$/, "\\n");
    }
    function syncAnnoEditFormFromDom(){
      if (annoMode !== "edit") return;
      var root = document.getElementById("annotation-preview");
      if (!root) return;
      root.querySelectorAll("[data-anno-edit-idx]").forEach(function(card){
        var idx = Number(card.getAttribute("data-anno-edit-idx"));
        if (isNaN(idx) || !currentAnnotations[idx]) return;
        var a = currentAnnotations[idx];
        function gv(n){ var el = card.querySelector('[data-field="' + n + '"]'); return el ? el.value : ""; }
        a.id = gv("id").trim() || a.id;
        a.selector = gv("selector").trim();
        a.label = gv("label").trim() || a.label;
        a.type = gv("type").trim() || "logic";
        a.entry = gv("entry");
        a.precondition = gv("precondition");
        a.rules = gv("rules");
      });
    }
    function renderAnnoFieldRead(label, text){
      var v = String(text == null ? "" : text).trim() || "—";
      return '<div class="anno-card__field"><span class="anno-card__label">' + esc(label) + '</span><div class="anno-card__box">' + esc(v) + '</div></div>';
    }
    function renderAnnoPanel(errorText){
      var root = document.getElementById("annotation-preview");
      var adv = document.getElementById("anno-advanced");
      var editor = document.getElementById("anno-editor");
      if (!root) return;
      if (adv) adv.style.display = "none";
      if (errorText) {
        root.innerHTML = '<div class="empty">' + esc(errorText) + '</div>';
        return;
      }
      if (annoMode === "edit") {
        if (adv) adv.style.display = "block";
        if (!currentAnnotations.length) {
          root.innerHTML = '<div class="empty">暂无批注。点击「选取元素添加批注」，再点选右侧页面中的元素。</div>';
          if (editor) editor.value = annoRawText;
          return;
        }
        root.innerHTML = currentAnnotations.map(function(it, idx){
          return (
            '<article class="anno-card' + (activeAnnoIdx === idx ? " is-active" : "") + '" data-anno-edit-idx="' + idx + '">' +
            '<div class="anno-card__head">' +
            '<span class="anno-card__num">' + (idx + 1) + '</span>' +
            '<input type="text" class="anno-card__title anno-card__input" data-field="label" value="' + esc(it.label) + '" placeholder="批注标题" />' +
            '</div>' +
            '<div class="anno-card__body">' +
            '<div class="anno-card__meta">' +
            '<div><span class="anno-card__label">id</span><input class="anno-card__input" data-field="id" value="' + esc(it.id) + '" /></div>' +
            '<div><span class="anno-card__label">type</span><input class="anno-card__input" data-field="type" value="' + esc(it.type) + '" /></div>' +
            '</div>' +
            '<div class="anno-card__field"><span class="anno-card__label">selector</span><input class="anno-card__input" data-field="selector" value="' + esc(it.selector) + '" placeholder="#element-id" /></div>' +
            '<div class="anno-card__field"><span class="anno-card__label">入口</span><textarea class="anno-card__textarea" data-field="entry" rows="3">' + esc(it.entry) + '</textarea></div>' +
            '<div class="anno-card__field"><span class="anno-card__label">前置条件</span><textarea class="anno-card__textarea" data-field="precondition" rows="2">' + esc(it.precondition) + '</textarea></div>' +
            '<div class="anno-card__field"><span class="anno-card__label">规则</span><textarea class="anno-card__textarea anno-card__textarea--tall" data-field="rules" rows="5">' + esc(it.rules) + '</textarea></div>' +
            '</div></article>'
          );
        }).join("");
        if (editor) editor.value = serializeAnnotationsToYamlFromItems();
        return;
      }
      if (!currentAnnotations.length) {
        root.innerHTML = '<div class="empty">当前页面暂无批注。点击「选取元素添加批注」，再点选右侧页面中的元素。填写后点击「保存」。</div>';
        return;
      }
      root.innerHTML = currentAnnotations.map(function(item, idx){
        return (
          '<button type="button" class="anno-card anno-card--click' + (activeAnnoIdx === idx ? " is-active" : "") + '" data-anno-idx="' + idx + '">' +
          '<div class="anno-card__head"><span class="anno-card__num">' + (idx + 1) + '</span><h3 class="anno-card__title">' + esc(item.label) + '</h3></div>' +
          '<div class="anno-card__body">' +
          renderAnnoFieldRead("入口", item.entry) +
          renderAnnoFieldRead("前置条件", item.precondition) +
          renderAnnoFieldRead("规则", item.rules) +
          "</div></button>"
        );
      }).join("");
      root.querySelectorAll("[data-anno-idx]").forEach(function(btn){
        btn.onclick = function(){
          var idx = Number(btn.getAttribute("data-anno-idx"));
          focusAnnotation(currentAnnotations[idx], idx);
        };
      });
    }
    function setAnnoMode(mode){
      if (annoMode === "edit" && mode === "preview") {
        var adv = document.getElementById("anno-advanced");
        var ta = document.getElementById("anno-editor");
        if (adv && ta && adv.open) {
          annoRawText = ta.value;
          try { currentAnnotations = parseAnnotations(annoRawText); } catch (eY) {}
        } else {
          syncAnnoEditFormFromDom();
          annoRawText = serializeAnnotationsToYamlFromItems();
          try { currentAnnotations = parseAnnotations(annoRawText); } catch (eP) {}
        }
      }
      annoMode = mode;
      document.querySelectorAll("[data-anno-mode]").forEach(function(b){
        b.classList.toggle("is-active", b.getAttribute("data-anno-mode") === mode);
      });
      if (mode === "edit") {
        try { currentAnnotations = parseAnnotations(annoRawText); } catch (e2) { currentAnnotations = []; }
      }
      renderAnnoPanel();
    }
    function wireAnnoToolbar(){
      var addBtn = document.getElementById("anno-add");
      if (addBtn) {
        addBtn.hidden = __PM_SHARE_MODE || !pmViewerHasPerm("prd.prototype.annotation.create");
        addBtn.onclick = startAnnoElementPick;
      }
      var canWriteAnno = pmViewerHasPerm("prd.prototype.annotation.create")
        || pmViewerHasPerm("prd.prototype.annotation.edit")
        || pmViewerHasPerm("prd.prototype.annotation.delete");
      document.querySelectorAll("[data-anno-mode]").forEach(function(b){
        var m = b.getAttribute("data-anno-mode");
        if (!canWriteAnno && m === "edit") {
          b.style.display = "none";
          return;
        }
        b.onclick = function(){ setAnnoMode(m); };
      });
      var saveBtn = document.getElementById("anno-save");
      if (saveBtn && !canWriteAnno) {
        saveBtn.style.display = "none";
        saveBtn = null;
      }
      if (saveBtn) {
        saveBtn.disabled = annoSaveInFlight;
        saveBtn.onclick = function(){
          if (annoSaveInFlight) return;
          syncAnnoDraft();
          if (!prdDocumentId) { setAnnoMsg("缺少文档 ID"); return; }
          if (!__pmAnnoWire.dataReady) { setAnnoMsg("批注尚未加载成功，请重新打开批注页签后重试"); return; }
          if (!currentPage || currentPage.kind === "axure" || !currentPage.annotation) {
            setAnnoMsg("请先选择本地 HTML 页面");
            return;
          }
          var savedText = annoRawText, savedFile = currentPage.file, savedToken = __pmAnnoWire.token;
          annoSaveInFlight = true;
          saveBtn.disabled = true;
          setAnnoMsg("保存中…");
          pmFetch("/api/prd/prototype-annotation", {
            method: "PUT",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ documentId: prdDocumentId, filename: currentPage.annotation, content: savedText }),
          })
            .then(readJsonFromApiResponse)
            .then(function(){
              if (!currentPage || currentPage.file !== savedFile || __pmAnnoWire.token !== savedToken) return;
              if (syncAnnoDraft() === savedText) {
                currentAnnotations = parseAnnotations(savedText);
                setAnnoMsg("已保存");
                renderAnnoPanel();
              } else setAnnoMsg("已保存提交的内容，仍有未保存的修改");
              wirePrototypeFrameAnnotations();
            })
            .catch(function(e){
              if (currentPage && currentPage.file === savedFile && __pmAnnoWire.token === savedToken) setAnnoMsg(String(e.message || e));
            })
            .finally(function(){ annoSaveInFlight = false; saveBtn.disabled = false; });
        };
      }
    }
    function syncAnnoDraft(){
      if (annoMode !== "edit") return annoRawText;
      var adv = document.getElementById("anno-advanced"), ta = document.getElementById("anno-editor");
      if (adv && ta && adv.open) {
        annoRawText = ta.value;
        currentAnnotations = parseAnnotations(annoRawText);
      } else {
        syncAnnoEditFormFromDom();
        annoRawText = serializeAnnotationsToYamlFromItems();
      }
      return annoRawText;
    }
    function stopAnnoElementPick(){
      if (annoPickCleanup) { annoPickCleanup(); annoPickCleanup = null; }
      var btn = document.getElementById("anno-add");
      if (btn) { btn.textContent = "选取元素添加批注"; btn.classList.remove("is-active"); btn.setAttribute("aria-pressed", "false"); }
    }
    function annoSelectorForElement(el){
      var doc = el.ownerDocument, path = [], current = el;
      while (current && current.nodeType === 1) {
        if (current.id) {
          var idSelector = "#" + doc.defaultView.CSS.escape(current.id);
          if (doc.querySelectorAll(idSelector).length === 1) { path.unshift(idSelector); break; }
        }
        var tag = current.localName, index = 1, sibling = current;
        while ((sibling = sibling.previousElementSibling)) if (sibling.localName === tag) index++;
        path.unshift(tag + ":nth-of-type(" + index + ")");
        current = current.parentElement;
      }
      var selector = path.join(" > ");
      return selector && doc.querySelectorAll(selector).length === 1 && doc.querySelector(selector) === el ? selector : "";
    }
    function startAnnoElementPick(){
      if (annoPickCleanup) { stopAnnoElementPick(); setAnnoMsg("已取消选取"); return; }
      if (__PM_SHARE_MODE || !pmViewerHasPerm("prd.prototype.annotation.create")) return;
      if (!currentPage || currentPage.kind === "axure") { setAnnoMsg("请先选择本地 HTML 页面"); return; }
      if (!__pmAnnoWire.dataReady) { setAnnoMsg("批注尚未加载成功，请重新打开批注页签后重试"); return; }
      var frame = document.getElementById("prototype-frame"), doc;
      try { doc = frame && frame.contentDocument; } catch (e) {}
      if (!doc || !doc.body) { setAnnoMsg("页面尚未就绪或不支持选取，请加载本地 HTML 后重试"); return; }
      // Keep the existing inspector and the annotation picker mutually exclusive.
      var inspector = document.getElementById("pm-inspector-btn");
      if (inspector && inspector.classList.contains("is-on")) inspector.click();
      var file = currentPage.file;
      var overlay = doc.createElement("div");
      overlay.id = "pm-anno-picker-highlight";
      overlay.style.cssText = "position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;border:2px solid #f59e0b;border-radius:4px;background:rgba(245,158,11,.12);display:none";
      var style = doc.createElement("style");
      style.textContent = "[data-pm-anno-picking],[data-pm-anno-picking] *{cursor:crosshair!important}";
      doc.head.appendChild(style);
      doc.body.appendChild(overlay);
      doc.body.setAttribute("data-pm-anno-picking", "1");
      hidePopoverInFrame(doc);
      function validTarget(el){
        return el && el.nodeType === 1 && el !== doc.body && el !== doc.documentElement &&
          !el.closest(".pm-anno-marker,.pm-anno-popover,#pm-anno-picker-highlight,script,style,head");
      }
      function hover(ev){
        if (!validTarget(ev.target)) { overlay.style.display = "none"; return; }
        var rect = ev.target.getBoundingClientRect();
        overlay.style.display = "block";
        overlay.style.left = rect.left + "px"; overlay.style.top = rect.top + "px";
        overlay.style.width = rect.width + "px"; overlay.style.height = rect.height + "px";
      }
      function leave(){ overlay.style.display = "none"; }
      function cancel(ev){
        if (ev.key !== "Escape") return;
        ev.preventDefault(); ev.stopImmediatePropagation();
        stopAnnoElementPick(); setAnnoMsg("已取消选取");
      }
      function pick(ev){
        ev.preventDefault(); ev.stopImmediatePropagation();
        if (!validTarget(ev.target) || !currentPage || currentPage.file !== file) return;
        var selector = annoSelectorForElement(ev.target);
        if (!selector) { setAnnoMsg("无法定位该元素，请选择其他元素"); return; }
        var text = (ev.target.innerText || ev.target.getAttribute("aria-label") || ev.target.getAttribute("alt") || ev.target.textContent || ev.target.localName).trim();
        var label = text.replace(/\\s+/g, " ").slice(0, 60);
        stopAnnoElementPick();
        // Read the current form (including advanced YAML) before appending a card.
        if (annoMode === "edit") setAnnoMode("preview");
        var id = "anno-1", number = 1;
        while (currentAnnotations.some(function(item){ return item.id === id; })) id = "anno-" + (++number);
        currentAnnotations.push({ id: id, selector: selector, label: label || "新增批注", type: "logic", entry: "", precondition: "无", rules: "" });
        activeAnnoIdx = currentAnnotations.length - 1;
        annoRawText = serializeAnnotationsToYamlFromItems();
        setAnnoMode("edit");
        wirePrototypeFrameAnnotations();
        highlightSelectorInFrame(doc, selector, frame);
        var card = document.querySelector('[data-anno-edit-idx="' + activeAnnoIdx + '"]');
        if (card) { card.scrollIntoView({ block: "nearest" }); card.querySelector('[data-field="rules"]').focus(); }
        setAnnoMsg("已添加批注，请填写后保存");
      }
      function onFrameLoad(){ stopAnnoElementPick(); setAnnoMsg("页面已重新加载，请重新选取"); }
      doc.addEventListener("mousemove", hover, true);
      doc.addEventListener("mouseleave", leave, true);
      doc.addEventListener("scroll", leave, true);
      doc.addEventListener("click", pick, true);
      doc.addEventListener("keydown", cancel, true);
      document.addEventListener("keydown", cancel, true);
      frame.addEventListener("load", onFrameLoad);
      annoPickCleanup = function(){
        doc.removeEventListener("mousemove", hover, true);
        doc.removeEventListener("mouseleave", leave, true);
        doc.removeEventListener("scroll", leave, true);
        doc.removeEventListener("click", pick, true);
        doc.removeEventListener("keydown", cancel, true);
        document.removeEventListener("keydown", cancel, true);
        frame.removeEventListener("load", onFrameLoad);
        doc.body.removeAttribute("data-pm-anno-picking"); overlay.remove(); style.remove();
      };
      var btn = document.getElementById("anno-add");
      btn.textContent = "取消选取"; btn.classList.add("is-active"); btn.setAttribute("aria-pressed", "true");
      setAnnoMsg("请点击右侧元素，按 Esc 取消");
    }
    function highlightAnnoCard(idx){
      syncAnnoEditFormFromDom();
      activeAnnoIdx = typeof idx === "number" ? idx : -1;
      if (isAnnoTabActive()) renderAnnoPanel();
    }
    function injectIframeAnnoStyles(doc){
      var old = doc.getElementById("pm-anno-style");
      if (old) old.remove();
      var style = doc.createElement("style");
      style.id = "pm-anno-style";
      style.textContent = ".pm-anno-marker{position:absolute;top:-6px;right:-6px;z-index:9999;width:24px;height:24px;border:2px solid #fff;border-radius:50%;background:linear-gradient(145deg,#fbbf24,#ea580c);color:#fff;font-size:12px;font-weight:800;line-height:1;cursor:pointer;box-shadow:0 2px 10px rgba(234,88,12,.4);display:inline-flex;align-items:center;justify-content:center;padding:0;font-family:system-ui,sans-serif;}.pm-anno-marker:hover{transform:scale(1.06);}.pm-anno-marker.is-open{outline:3px solid #f59e0b;outline-offset:2px;}.pm-anno-popover{position:fixed;z-index:10000;max-width:min(440px,calc(100vw - 24px));max-height:min(82vh,calc(100vh - 24px));overflow:auto;padding:0;border-radius:16px;border:1px solid #fcd34d;background:#fffbf0;box-shadow:0 24px 60px rgba(28,25,23,.2);font-family:\\"Segoe UI\\",\\"Microsoft YaHei\\",sans-serif;font-size:13px;line-height:1.55;color:#334155;-webkit-font-smoothing:antialiased;}.pm-anno-popover__head{display:flex;align-items:flex-start;gap:10px;padding:14px 16px 12px;border-bottom:2px solid #fdba74;background:linear-gradient(180deg,#fffdfb,#fff8ed);}.pm-anno-popover__num{flex-shrink:0;width:26px;height:26px;border-radius:50%;background:linear-gradient(145deg,#fbbf24,#ea580c);color:#fff;font-size:13px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(234,88,12,.35);}.pm-anno-popover__title{margin:0;flex:1;font-size:15px;font-weight:700;color:#1c1917;word-break:break-word;}.pm-anno-popover__body{padding:12px 16px 16px;}.pm-anno-popover__sec{margin:0 0 12px;}.pm-anno-popover__sec:last-child{margin-bottom:0;}.pm-anno-popover__lbl{font-size:12px;font-weight:700;color:#b45309;margin:0 0 6px;}.pm-anno-popover__txt{border:1px solid #fde68a;border-radius:10px;background:#fff;padding:8px 10px;max-height:140px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-size:13px;color:#334155;line-height:1.6;}[data-pm-anno-highlight]{outline:3px solid #f59e0b!important;box-shadow:0 0 0 6px rgba(245,158,11,.18)!important;border-radius:6px!important;}";
      doc.head.appendChild(style);
    }
    function escIframe(s){
      return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    }
    function showPopoverInFrame(doc, item, idx, anchorEl){
      hidePopoverInFrame(doc);
      var pop = doc.createElement("aside");
      pop.className = "pm-anno-popover";
      pop.innerHTML =
        '<div class="pm-anno-popover__head"><span class="pm-anno-popover__num">' + (idx + 1) + '</span><div class="pm-anno-popover__title">' + escIframe(item.label) + '</div></div>' +
        '<div class="pm-anno-popover__body">' +
        '<div class="pm-anno-popover__sec"><div class="pm-anno-popover__lbl">入口</div><div class="pm-anno-popover__txt">' + escIframe(item.entry || "—") + '</div></div>' +
        '<div class="pm-anno-popover__sec"><div class="pm-anno-popover__lbl">前置条件</div><div class="pm-anno-popover__txt">' + escIframe(item.precondition || "无") + '</div></div>' +
        '<div class="pm-anno-popover__sec"><div class="pm-anno-popover__lbl">规则</div><div class="pm-anno-popover__txt">' + escIframe(item.rules || "—") + '</div></div>' +
        "</div>";
      doc.body.appendChild(pop);
      pop.setAttribute("data-anno-idx", String(idx));
      var anchor = anchorEl || doc.querySelector('.pm-anno-marker[data-anno-idx="' + idx + '"]');
      if (anchor) {
        anchor.classList.add("is-open");
        positionPopoverNearAnchor(doc, pop, anchor);
      } else {
        var target = doc.querySelector("[data-pm-anno-highlight]");
        if (target) positionPopoverNearAnchor(doc, pop, target);
        else { pop.style.left = "12px"; pop.style.top = "12px"; }
      }
    }
    function hidePopoverInFrame(doc){
      doc.querySelectorAll(".pm-anno-popover").forEach(function(n){ n.remove(); });
      doc.querySelectorAll(".pm-anno-marker.is-open").forEach(function(m){ m.classList.remove("is-open"); });
    }
    function positionPopoverNearAnchor(doc, pop, anchorEl){
      var pad = 12, gap = 10, vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight;
      var popRect = pop.getBoundingClientRect(), ar = anchorEl.getBoundingClientRect();
      var left = ar.right + gap, top = ar.top + (ar.height - popRect.height) / 2;
      if (left + popRect.width > vw - pad) left = ar.left - popRect.width - gap;
      if (left < pad) { left = Math.min(pad, ar.left); top = ar.bottom + gap; }
      if (top + popRect.height > vh - pad) top = Math.max(pad, ar.bottom - popRect.height);
      if (top < pad) top = pad;
      left = Math.min(Math.max(pad, left), Math.max(pad, vw - popRect.width - pad));
      top = Math.min(Math.max(pad, top), Math.max(pad, vh - popRect.height - pad));
      pop.style.left = left + "px";
      pop.style.top = top + "px";
    }
    function bindIframeAnnoDismiss(doc){
      if (doc.__pmAnnoDismissBound) return;
      doc.__pmAnnoDismissBound = true;
      doc.addEventListener("click", function(ev){
        if (ev.target.closest(".pm-anno-marker") || ev.target.closest(".pm-anno-popover")) return;
        hidePopoverInFrame(doc);
        clearFrameHighlights(doc);
        try { window.parent.postMessage({ type: "pm-anno-click", idx: -1 }, "*"); } catch (e0) {}
      });
    }
    function clearFrameHighlights(doc){
      doc.querySelectorAll("[data-pm-anno-highlight]").forEach(function(el){
        el.style.outline = "";
        el.style.boxShadow = "";
        el.removeAttribute("data-pm-anno-highlight");
      });
    }
    function revealAnnoTarget(doc, frame, target){
      if (!doc || !target) return;
      var screen = target.closest && target.closest(".screen");
      if (screen && !screen.classList.contains("active")) {
        var id = screen.id || "";
        var name = id.indexOf("screen-") === 0 ? id.slice(7) : "";
        var win = frame && frame.contentWindow;
        var switched = false;
        if (name && win && typeof win.goScreen === "function") {
          try { win.goScreen(name); switched = true; } catch (e) {}
        }
        if (!switched) {
          doc.querySelectorAll(".screen").forEach(function(s){ s.classList.remove("active"); });
          screen.classList.add("active");
        }
      }
      var dialog = target.closest && target.closest(".dialog-mask");
      if (dialog && !dialog.classList.contains("show")) dialog.classList.add("show");
    }
    function highlightSelectorInFrame(doc, selector, frame){
      if (!selector) return null;
      clearFrameHighlights(doc);
      var target = doc.querySelector(selector);
      if (!target) return null;
      revealAnnoTarget(doc, frame, target);
      target.setAttribute("data-pm-anno-highlight", "1");
      if (doc.defaultView && doc.defaultView.requestAnimationFrame) {
        doc.defaultView.requestAnimationFrame(function(){
          try { target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }); } catch (e) {}
        });
      } else {
        try { target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }); } catch (e) {}
      }
      return target;
    }
    function isAnnoTargetVisible(target, doc){
      if (!target || !doc || !doc.defaultView) return false;
      var st = doc.defaultView.getComputedStyle(target);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      var screen = target.closest && target.closest(".screen");
      if (screen && !screen.classList.contains("active")) return false;
      var rect = target.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    }
    function injectAnnoMarkersIntoFrame(frame, wireToken){
      if (!frame || wireToken !== __pmAnnoWire.token || !__pmAnnoWire.dataReady) return 0;
      try {
        var doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
        if (!doc || !doc.body) return 0;
        injectIframeAnnoStyles(doc);
        bindIframeAnnoDismiss(doc);
        bindIframeScreenChangeRewire(doc, frame);
        var openPop = doc.querySelector(".pm-anno-popover");
        var openPopIdx = openPop ? openPop.getAttribute("data-anno-idx") : null;
        doc.querySelectorAll(".pm-anno-marker").forEach(function(n){ n.remove(); });
        var placed = 0;
        currentAnnotations.forEach(function(item, idx){
          var target = null;
          if (item.selector) target = doc.querySelector(item.selector);
          if (!target && item.id) target = doc.querySelector('[data-anno="' + item.id + '"]');
          if (!target) return;
          if (!isAnnoTargetVisible(target, doc)) return;
          var pos = doc.defaultView.getComputedStyle(target).position;
          if (pos === "static") target.style.position = "relative";
          var marker = doc.createElement("button");
          marker.type = "button";
          marker.className = "pm-anno-marker";
          marker.textContent = String(idx + 1);
          marker.setAttribute("data-anno-idx", String(idx));
          marker.title = item.label || "";
          marker.onclick = function(ev){
            ev.preventDefault();
            ev.stopPropagation();
            var openPop = doc.querySelector(".pm-anno-popover");
            if (openPop && openPop.getAttribute("data-anno-idx") === String(idx)) {
              hidePopoverInFrame(doc);
              clearFrameHighlights(doc);
              try { window.parent.postMessage({ type: "pm-anno-click", idx: -1 }, "*"); } catch (e0) {}
              return;
            }
            var sel = item.selector || (item.id ? '[data-anno="' + item.id + '"]' : "");
            highlightSelectorInFrame(doc, sel);
            showPopoverInFrame(doc, item, idx, marker);
            try { window.parent.postMessage({ type: "pm-anno-click", idx: idx }, "*"); } catch (e0) {}
          };
          target.appendChild(marker);
          placed++;
        });
        if (openPop && openPopIdx !== null) {
          var newAnchor = doc.querySelector('.pm-anno-marker[data-anno-idx="' + openPopIdx + '"]');
          if (newAnchor) {
            newAnchor.classList.add("is-open");
            positionPopoverNearAnchor(doc, openPop, newAnchor);
          } else {
            var hl = doc.querySelector("[data-pm-anno-highlight]");
            if (hl) positionPopoverNearAnchor(doc, openPop, hl);
          }
        }
        if (!placed && currentAnnotations.length) {
          console.warn("[pm] 批注已解析 " + currentAnnotations.length + " 条，但当前屏未匹配到可见锚点（请切到对应屏或检查 selector）");
        }
        return placed;
      } catch (eW) {
        console.warn("[pm] 无法在 iframe 内注入批注气泡（请确认通过 npm start 预览台打开，且非 file://）", eW);
        return 0;
      }
    }
    function bindIframeScreenChangeRewire(doc, frame){
      if (!doc || doc.__pmAnnoScreenObs) return;
      var screens = doc.querySelectorAll(".screen");
      if (!screens.length) return;
      doc.__pmAnnoScreenObs = true;
      try {
        var obs = new doc.defaultView.MutationObserver(function(){
          injectAnnoMarkersIntoFrame(frame, __pmAnnoWire.token);
        });
        screens.forEach(function(s){
          obs.observe(s, { attributes: true, attributeFilter: ["class"] });
        });
        doc.querySelectorAll(".dialog-mask").forEach(function(m){
          obs.observe(m, { attributes: true, attributeFilter: ["class"] });
        });
        doc.__pmAnnoScreenObsHandle = obs;
      } catch (eObs) {}
    }
    function schedulePrototypeAnnoInject(frame){
      if (!frame || !currentPage || currentPage.kind === "axure") return;
      var wireToken = __pmAnnoWire.token;
      function attempt(){
        if (wireToken !== __pmAnnoWire.token) return;
        if (!__pmAnnoWire.dataReady) return;
        var placed = injectAnnoMarkersIntoFrame(frame, wireToken);
        if (placed > 0) __pmAnnoWire.frameReady = true;
      }
      function onFrameReady(){
        if (wireToken !== __pmAnnoWire.token) return;
        __pmAnnoWire.frameReady = true;
        attempt();
        [80, 200, 480, 1000, 1800].forEach(function(ms){ setTimeout(attempt, ms); });
      }
      if (!frame.__pmAnnoLoadBound) {
        frame.__pmAnnoLoadBound = true;
        frame.addEventListener("load", onFrameReady);
      }
      onFrameReady();
    }
    function wirePrototypeFrameAnnotations(){
      var frame = document.getElementById("prototype-frame");
      if (!frame) return;
      schedulePrototypeAnnoInject(frame);
    }
    function loadAnnotationsForCurrentPage(updatePanel){
      var request = ++annoLoadRequest;
      var pageFile = currentPage && currentPage.file;
      if (!currentPage || currentPage.kind === "axure" || !currentPage.annotation) {
        currentAnnotations = [];
        annoRawText = "";
        activeAnnoIdx = -1;
        __pmAnnoWire.dataReady = false;
        if (updatePanel !== false) renderAnnoPanel("请先在「列表」中选择本地 HTML 页面。");
        return Promise.resolve();
      }
      if (updatePanel !== false && isAnnoTabActive()) renderAnnoPanel("正在加载批注…");
      __pmAnnoWire.dataReady = false;
      var fetchUrl = annotationFetchUrl(currentPage.annotation);
      return fetch(fetchUrl, { headers: { Accept: "text/plain,*/*" } })
        .then(function(r){ if (r.status === 404) return ""; if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
        .then(function(text){
          if (request !== annoLoadRequest || !currentPage || currentPage.file !== pageFile) return;
          annoRawText = text;
          currentAnnotations = parseAnnotations(text);
          activeAnnoIdx = -1;
          __pmAnnoWire.dataReady = true;
          if (updatePanel !== false) renderAnnoPanel();
          wirePrototypeFrameAnnotations();
        })
        .catch(function(err){
          if (request !== annoLoadRequest || !currentPage || currentPage.file !== pageFile) return;
          currentAnnotations = [];
          annoRawText = "";
          __pmAnnoWire.dataReady = false;
          if (updatePanel !== false) {
            renderAnnoPanel("无法加载批注：" + currentPage.annotation + "（" + (err.message || err) + "）");
          }
          console.warn("[pm] 批注加载失败", fetchUrl, err);
        });
    }
    function focusAnnotation(item, idx){
      if (!item || (currentPage && currentPage.kind === "axure")) return;
      if (typeof idx === "number") highlightAnnoCard(idx);
      var needFrame = !document.getElementById("prototype-frame");
      if (needFrame) showPrototypeFrameOnly();
      var frame = document.getElementById("prototype-frame");
      if (!frame) return;
      function apply(){
        try {
          var doc = frame.contentDocument || frame.contentWindow.document;
          if (!doc) return;
          wirePrototypeFrameAnnotations();
          var sel = item.selector || (item.id ? '[data-anno="' + item.id + '"]' : "");
          highlightSelectorInFrame(doc, sel, frame);
          if (typeof idx !== "number") return;
          function showPopover(){
            try {
              var doc2 = frame.contentDocument || frame.contentWindow.document;
              if (!doc2) return;
              var mk = doc2.querySelector('.pm-anno-marker[data-anno-idx="' + idx + '"]');
              showPopoverInFrame(doc2, item, idx, mk);
            } catch (e) {}
          }
          var win = doc.defaultView;
          if (win && win.requestAnimationFrame) win.requestAnimationFrame(function(){ win.requestAnimationFrame(showPopover); });
          else showPopover();
        } catch (eF) {}
      }
      if (needFrame) frame.addEventListener("load", apply, { once: true });
      else apply();
    }
    function showAnnotations(){
      if (prdNeedsSaveBeforeNavigation()) return savePrdBeforeNavigation(showAnnotations);
      activateTab("anno");
      wireAnnoToolbar();
      if(!currentPage){
        viewTitle.textContent = "批注";
        setNewWindow("");
        renderAnnoPanel("请先在「列表」中选择原型页面。");
        viewport.innerHTML = '<div class="doc-view"><p>请先在「列表」中选择原型页面。</p></div>';
        return;
      }
      if (currentPage.kind === "axure") {
        viewTitle.textContent = "批注（云端）";
        setNewWindow(currentPage.url);
        viewport.innerHTML = '<div class="viewport-frame-wrap"><iframe id="prototype-frame" title="' + esc(currentPage.title) + '" src="' + esc(currentPage.url) + '" referrerpolicy="no-referrer-when-downgrade"></iframe></div>';
        renderAnnoPanel("云端原型无法加载本地 .yml 批注；请在 Axure 内标注或使用本地 HTML 原型。");
        return;
      }
      showPrototypeFrameOnly();
      loadAnnotationsForCurrentPage(true);
    }
    window.addEventListener("message", function(ev){
      if (!ev.data || ev.data.type !== "pm-anno-click") return;
      var idx = Number(ev.data.idx);
      if (isNaN(idx)) return;
      if (idx < 0) { highlightAnnoCard(-1); return; }
      if (!currentAnnotations[idx]) return;
      highlightAnnoCard(idx);
    });
    function hydratePrototypePages(){
      return fetch("__prototype_pages.json?_=" + Date.now())
        .then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function(side){
          if (!Array.isArray(side) || !side.length) return;
          var sideAx = side.filter(function(p){ return p.kind === "axure"; }).length;
          var embAx = prototypePages.filter(function(p){ return p.kind === "axure"; }).length;
          if (side.length !== prototypePages.length || sideAx > embAx) {
            prototypePages = side;
            if (currentPage) {
              var still = prototypePages.some(function(p){
                if (currentPage.kind === "axure") return p.kind === "axure" && p.id === currentPage.id;
                return p.file === currentPage.file;
              });
              if (!still) currentPage = prototypePages[0] || null;
            } else {
              currentPage = prototypePages[0] || null;
            }
          }
        })
        .catch(function(){});
    }
    var commentUI = window.PMComments.create({
      documentId: prdDocumentId, fetch: pmFetch, readJson: readJsonFromApiResponse,
      can: pmViewerHasPerm, viewerName: __PM_VIEWER_NAME, shareMode: __PM_SHARE_MODE,
      viewport: viewport, activateTab: activateTab,
      getPage: function(){ return currentPage; },
      getPages: function(){ return prototypePages; },
      selectorForElement: annoSelectorForElement,
      showPrd: showPrd, readPrd: function(){ setPrdMode("read"); },
      showPrototype: function(page){ currentPage = page; renderPageList(); showPrototypeFrameOnly(); }
    });
    function showComments() {
      if (prdNeedsSaveBeforeNavigation()) return savePrdBeforeNavigation(showComments);
      activateTab("comment");
      if (!viewport.querySelector("#prototype-frame, #prd-preview-wrap")) showPrototypeFrameOnly();
      return commentUI.open();
    }
    function wireCommentForm() { commentUI.init(); }
    // ===== 画板（Fabric.js 驱动） =====
    var boardState = { boards: [], activeId: "", canvas: null, currentTool: "select", strokeColor: "#0f172a", strokeWidth: 2, undoStack: [], redoStack: [], isRestoring: false, persistTimer: null, drawingShape: null, shapeStart: null };
    var BOARD_LS_KEY = prdDocumentId ? "pm_boards:" + prdDocumentId : "";
    var BOARD_PALETTE = ["#0f172a", "#ef4444", "#f97316", "#facc15", "#22c55e", "#0ea5e9", "#a855f7"];
    var BOARD_STROKE_OPTIONS = [{ label: "细", value: 2 }, { label: "中", value: 4 }, { label: "粗", value: 8 }];
    function boardNewId(){ return "bd_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8); }
    function boardLoadFromStorage(){
      if (!BOARD_LS_KEY) return [];
      try { var raw = localStorage.getItem(BOARD_LS_KEY); if (!raw) return []; var parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.boards) ? parsed.boards : []); } catch(e){ return []; }
    }
    function boardSaveToStorage(){
      if (!BOARD_LS_KEY) return;
      try { localStorage.setItem(BOARD_LS_KEY, JSON.stringify(boardState.boards.map(function(b){ return { id: b.id, name: b.name, createdAt: b.createdAt, updatedAt: b.updatedAt, json: b.json, thumb: b.thumb }; }))); } catch(e){}
    }
    function boardSchedulePersist(){
      if (boardState.persistTimer) clearTimeout(boardState.persistTimer);
      boardState.persistTimer = setTimeout(function(){ boardCaptureActive(); boardSaveToStorage(); renderBoardList(); }, 600);
    }
    function boardCaptureActive(){
      var act = boardState.boards.find(function(b){ return b.id === boardState.activeId; });
      if (!act || !boardState.canvas) return;
      try {
        act.json = JSON.stringify(boardState.canvas.toJSON());
        act.thumb = boardState.canvas.toDataURL({ format: "png", multiplier: 0.25 });
        act.updatedAt = Date.now();
      } catch(e){}
    }
    function fmtBoardTime(ts){ if (!ts) return ""; try { var d = new Date(ts); var pad = function(n){ return n < 10 ? "0" + n : String(n); }; var sameDay = d.toDateString() === new Date().toDateString(); var hh = pad(d.getHours()) + ":" + pad(d.getMinutes()); return sameDay ? "今天 " + hh : (d.getMonth() + 1) + "/" + d.getDate() + " " + hh; } catch(e){ return ""; } }
    function renderBoardList(){
      var root = document.getElementById("board-list");
      if (!root) return;
      if (!boardState.boards.length){ root.innerHTML = '<div class="board-empty">暂无画板，点击上方「新建画板」开始</div>'; return; }
      var sorted = boardState.boards.slice().sort(function(a,b){ return (b.updatedAt || 0) - (a.updatedAt || 0); });
      root.innerHTML = sorted.map(function(b){
        var thumbStyle = b.thumb ? ('background-image:url(' + b.thumb + ')') : '';
        return '<div class="board-item' + (b.id === boardState.activeId ? ' is-active' : '') + '" data-board-id="' + esc(b.id) + '">' +
          '<div class="board-item__thumb" style="' + thumbStyle + '"></div>' +
          '<div class="board-item__main">' +
            '<div class="board-item__name" data-name>' + esc(b.name || "未命名画板") + '</div>' +
            '<div class="board-item__time">' + esc(fmtBoardTime(b.updatedAt || b.createdAt)) + '</div>' +
          '</div>' +
          '<div class="board-item__actions">' +
            '<button class="board-item__btn" title="重命名" data-rename>✎</button>' +
            '<button class="board-item__btn is-danger" title="删除" data-delete>×</button>' +
          '</div>' +
        '</div>';
      }).join("");
      root.querySelectorAll(".board-item").forEach(function(el){
        var bid = el.getAttribute("data-board-id");
        el.addEventListener("click", function(ev){
          if (ev.target.closest("[data-rename]") || ev.target.closest("[data-delete]") || ev.target.tagName === "INPUT") return;
          openBoardById(bid);
        });
        var renameBtn = el.querySelector("[data-rename]");
        if (renameBtn) renameBtn.addEventListener("click", function(ev){ ev.stopPropagation(); inlineRenameBoard(el, bid); });
        var delBtn = el.querySelector("[data-delete]");
        if (delBtn) delBtn.addEventListener("click", function(ev){ ev.stopPropagation(); deleteBoardById(bid); });
      });
    }
    function inlineRenameBoard(itemEl, bid){
      var nameEl = itemEl.querySelector("[data-name]");
      var b = boardState.boards.find(function(x){ return x.id === bid; });
      if (!nameEl || !b) return;
      var input = document.createElement("input");
      input.type = "text"; input.value = b.name || ""; input.maxLength = 40;
      nameEl.innerHTML = ""; nameEl.appendChild(input); input.focus(); input.select();
      function commit(){
        var v = (input.value || "").trim() || "未命名画板";
        b.name = v; b.updatedAt = Date.now();
        boardSaveToStorage(); renderBoardList();
        var title = document.getElementById("board-title"); if (title && bid === boardState.activeId) title.textContent = v;
      }
      input.addEventListener("blur", commit);
      input.addEventListener("keydown", function(ev){ if (ev.key === "Enter") { ev.preventDefault(); input.blur(); } if (ev.key === "Escape") { renderBoardList(); } });
    }
    function deleteBoardById(bid){
      if (!window.confirm("确定删除这个画板？此操作不可恢复。")) return;
      boardState.boards = boardState.boards.filter(function(b){ return b.id !== bid; });
      if (boardState.activeId === bid){ boardState.activeId = ""; if (boardState.canvas){ try { boardState.canvas.dispose(); } catch(e){} boardState.canvas = null; } }
      boardSaveToStorage(); renderBoardList(); if (boardState.activeId === "") renderBoardViewport();
    }
    function createNewBoard(){
      var id = boardNewId();
      var name = "画板 " + (boardState.boards.length + 1);
      var now = Date.now();
      boardState.boards.push({ id: id, name: name, createdAt: now, updatedAt: now, json: "", thumb: "" });
      boardSaveToStorage();
      openBoardById(id);
    }
    function openBoardById(bid){
      if (boardState.activeId === bid && boardState.canvas) return;
      if (boardState.activeId && boardState.canvas){ boardCaptureActive(); boardSaveToStorage(); }
      boardState.activeId = bid;
      boardState.undoStack = []; boardState.redoStack = [];
      renderBoardViewport();
      renderBoardList();
    }
    function renderBoardViewport(){
      if (boardState.canvas){ try { boardState.canvas.dispose(); } catch(e){} boardState.canvas = null; }
      var act = boardState.boards.find(function(b){ return b.id === boardState.activeId; });
      if (!act){ viewport.innerHTML = '<div class="board-empty-state">请在左侧选择一个画板，或点击「新建画板」开始草图。</div>'; setNewWindow(null); var vt = document.getElementById("view-title"); if (vt) vt.textContent = "画板"; return; }
      setNewWindow(null);
      var vt2 = document.getElementById("view-title"); if (vt2) vt2.textContent = act.name;
      viewport.innerHTML = '<div class="board-canvas-shell">' +
        '<div class="board-toolbar" id="board-toolbar"></div>' +
        '<div class="board-canvas-wrap"><div class="board-canvas-host"><canvas id="board-canvas" width="1280" height="800"></canvas></div></div>' +
      '</div>';
      buildBoardToolbar();
      var canvasEl = document.getElementById("board-canvas");
      if (!canvasEl) return;
      if (typeof fabric === "undefined" || !fabric.Canvas){
        viewport.innerHTML = '<div class="board-empty-state">Fabric.js 尚未加载，请刷新页面后重试。</div>';
        return;
      }
      var c = new fabric.Canvas(canvasEl, { backgroundColor: "#ffffff", selection: true, preserveObjectStacking: true });
      boardState.canvas = c;
      try { if (act.json) c.loadFromJSON(JSON.parse(act.json), function(){ c.renderAll(); pushUndoSnapshot(); }); else pushUndoSnapshot(); } catch(e){ pushUndoSnapshot(); }
      wireCanvasEvents(c);
      applyTool(boardState.currentTool);
    }
    function buildBoardToolbar(){
      var bar = document.getElementById("board-toolbar");
      if (!bar) return;
      var tools = [
        { id: "select", label: "选择", icon: "↖" },
        { id: "pen", label: "画笔", icon: "✎" },
        { id: "rect", label: "矩形", icon: "▭" },
        { id: "ellipse", label: "椭圆", icon: "◯" },
        { id: "line", label: "直线", icon: "／" },
        { id: "arrow", label: "箭头", icon: "↗" },
        { id: "text", label: "文字", icon: "T" },
      ];
      var html = '<div class="board-toolbar__group">' + tools.map(function(t){
        return '<button class="board-tool-btn' + (boardState.currentTool === t.id ? ' is-active' : '') + '" data-tool="' + t.id + '" title="' + t.label + '"><span>' + t.icon + '</span><span>' + t.label + '</span></button>';
      }).join("") + '</div>';
      html += '<div class="board-toolbar__group">' + BOARD_PALETTE.map(function(c){
        return '<button class="board-color-swatch' + (boardState.strokeColor === c ? ' is-active' : '') + '" data-color="' + c + '" style="background:' + c + '" title="' + c + '"></button>';
      }).join("") + '</div>';
      html += '<div class="board-toolbar__group">' + BOARD_STROKE_OPTIONS.map(function(s){
        return '<button class="board-stroke-btn' + (boardState.strokeWidth === s.value ? ' is-active' : '') + '" data-stroke="' + s.value + '">' + s.label + '</button>';
      }).join("") + '</div>';
      html += '<div class="board-toolbar__group">' +
        '<button class="board-tool-btn" data-action="undo" title="撤销">↶ 撤销</button>' +
        '<button class="board-tool-btn" data-action="redo" title="重做">↷ 重做</button>' +
        '<button class="board-tool-btn is-danger" data-action="delete" title="删除选中">🗑 删除</button>' +
        '<button class="board-tool-btn is-danger" data-action="clear" title="清空画板">清空</button>' +
      '</div>';
      html += '<div class="board-toolbar__group">' +
        '<button class="board-tool-btn" data-action="rename" title="重命名">✎ <span id="board-title">' + esc((boardState.boards.find(function(b){ return b.id === boardState.activeId; }) || {}).name || "") + '</span></button>' +
        '<button class="board-tool-btn" data-action="export-png" title="导出 PNG">📥 PNG</button>' +
        '<button class="board-tool-btn" data-action="copy" title="复制到剪贴板">📋 复制</button>' +
      '</div>';
      html += '<span class="board-status" id="board-status">已保存</span>';
      bar.innerHTML = html;
      bar.querySelectorAll("[data-tool]").forEach(function(b){ b.addEventListener("click", function(){ applyTool(b.getAttribute("data-tool")); }); });
      bar.querySelectorAll("[data-color]").forEach(function(b){ b.addEventListener("click", function(){ boardState.strokeColor = b.getAttribute("data-color"); applyColorToSelectionOrTool(); buildBoardToolbar(); }); });
      bar.querySelectorAll("[data-stroke]").forEach(function(b){ b.addEventListener("click", function(){ boardState.strokeWidth = Number(b.getAttribute("data-stroke")) || 2; applyStrokeToSelectionOrTool(); buildBoardToolbar(); }); });
      bar.querySelectorAll("[data-action]").forEach(function(b){ b.addEventListener("click", function(){ handleBoardAction(b.getAttribute("data-action")); }); });
    }
    function setBoardStatus(t){ var el = document.getElementById("board-status"); if (el) el.textContent = t || ""; }
    function applyTool(name){
      boardState.currentTool = name;
      var c = boardState.canvas; if (!c) { buildBoardToolbar(); return; }
      c.isDrawingMode = false; c.selection = (name === "select"); c.defaultCursor = "default"; c.hoverCursor = "move";
      c.forEachObject(function(o){ o.selectable = (name === "select"); o.evented = (name === "select"); });
      if (name === "pen"){
        c.isDrawingMode = true;
        c.freeDrawingBrush.color = boardState.strokeColor;
        c.freeDrawingBrush.width = boardState.strokeWidth;
      } else if (name !== "select") {
        c.defaultCursor = "crosshair";
      }
      buildBoardToolbar();
    }
    function applyColorToSelectionOrTool(){
      var c = boardState.canvas; if (!c) return;
      if (c.isDrawingMode){ c.freeDrawingBrush.color = boardState.strokeColor; }
      var active = c.getActiveObjects();
      if (active && active.length){
        active.forEach(function(o){
          if (o.type === "i-text" || o.type === "textbox" || o.type === "text") o.set("fill", boardState.strokeColor);
          else o.set("stroke", boardState.strokeColor);
        });
        c.requestRenderAll(); boardSchedulePersist();
      }
    }
    function applyStrokeToSelectionOrTool(){
      var c = boardState.canvas; if (!c) return;
      if (c.isDrawingMode){ c.freeDrawingBrush.width = boardState.strokeWidth; }
      var active = c.getActiveObjects();
      if (active && active.length){ active.forEach(function(o){ if (o.type !== "i-text" && o.type !== "textbox" && o.type !== "text") o.set("strokeWidth", boardState.strokeWidth); }); c.requestRenderAll(); boardSchedulePersist(); }
    }
    function wireCanvasEvents(c){
      c.on("mouse:down", function(opt){ if (boardState.currentTool === "select" || boardState.currentTool === "pen") return; var p = c.getPointer(opt.e); boardState.shapeStart = { x: p.x, y: p.y }; var shape = createShapeAt(boardState.currentTool, p.x, p.y); if (shape){ boardState.drawingShape = shape; c.add(shape); } });
      c.on("mouse:move", function(opt){ if (!boardState.drawingShape || !boardState.shapeStart) return; var p = c.getPointer(opt.e); updateShapeDuringDraw(boardState.drawingShape, boardState.shapeStart, p); c.requestRenderAll(); });
      c.on("mouse:up", function(){ if (boardState.drawingShape){ boardState.drawingShape.setCoords(); var t = boardState.currentTool; boardState.drawingShape = null; boardState.shapeStart = null; if (t === "text") {} pushUndoSnapshot(); boardSchedulePersist(); applyTool("select"); } });
      c.on("object:modified", function(){ pushUndoSnapshot(); boardSchedulePersist(); });
      c.on("path:created", function(){ pushUndoSnapshot(); boardSchedulePersist(); });
    }
    function createShapeAt(tool, x, y){
      var opts = { left: x, top: y, stroke: boardState.strokeColor, strokeWidth: boardState.strokeWidth, fill: "transparent", originX: "left", originY: "top" };
      if (tool === "rect") return new fabric.Rect(Object.assign({}, opts, { width: 1, height: 1 }));
      if (tool === "ellipse") return new fabric.Ellipse(Object.assign({}, opts, { rx: 1, ry: 1 }));
      if (tool === "line") return new fabric.Line([x, y, x + 1, y + 1], { stroke: boardState.strokeColor, strokeWidth: boardState.strokeWidth, strokeLineCap: "round" });
      if (tool === "arrow") { var line = new fabric.Line([x, y, x + 1, y + 1], { stroke: boardState.strokeColor, strokeWidth: boardState.strokeWidth, strokeLineCap: "round" }); line.__pmArrow = true; return line; }
      if (tool === "text") { var t = new fabric.IText("文字", { left: x, top: y, fill: boardState.strokeColor, fontSize: 18, fontFamily: "Segoe UI, Microsoft YaHei, sans-serif" }); setTimeout(function(){ t.enterEditing && t.enterEditing(); }, 30); return t; }
      return null;
    }
    function updateShapeDuringDraw(shape, start, p){
      if (shape.type === "rect"){ shape.set({ left: Math.min(p.x, start.x), top: Math.min(p.y, start.y), width: Math.abs(p.x - start.x), height: Math.abs(p.y - start.y) }); return; }
      if (shape.type === "ellipse"){ var rx = Math.abs(p.x - start.x) / 2; var ry = Math.abs(p.y - start.y) / 2; shape.set({ left: Math.min(p.x, start.x), top: Math.min(p.y, start.y), rx: rx, ry: ry }); return; }
      if (shape.type === "line"){ shape.set({ x2: p.x, y2: p.y }); return; }
    }
    function pushUndoSnapshot(){
      if (!boardState.canvas) return;
      try { var s = JSON.stringify(boardState.canvas.toJSON()); boardState.undoStack.push(s); if (boardState.undoStack.length > 60) boardState.undoStack.shift(); boardState.redoStack = []; } catch(e){}
    }
    function handleBoardAction(name){
      var c = boardState.canvas;
      if (name === "undo"){ if (!c || boardState.undoStack.length < 2) return; var cur = boardState.undoStack.pop(); boardState.redoStack.push(cur); var prev = boardState.undoStack[boardState.undoStack.length - 1]; restoreSnapshot(prev); boardSchedulePersist(); return; }
      if (name === "redo"){ if (!c || !boardState.redoStack.length) return; var s = boardState.redoStack.pop(); boardState.undoStack.push(s); restoreSnapshot(s); boardSchedulePersist(); return; }
      if (name === "delete"){ if (!c) return; var act = c.getActiveObjects(); if (!act.length) return; act.forEach(function(o){ c.remove(o); }); c.discardActiveObject(); c.requestRenderAll(); pushUndoSnapshot(); boardSchedulePersist(); return; }
      if (name === "clear"){ if (!c) return; if (!window.confirm("清空当前画板？此操作可撤销。")) return; c.clear(); c.backgroundColor = "#ffffff"; c.renderAll(); pushUndoSnapshot(); boardSchedulePersist(); return; }
      if (name === "rename"){ var b = boardState.boards.find(function(x){ return x.id === boardState.activeId; }); if (!b) return; var nv = window.prompt("画板名称", b.name || ""); if (nv !== null){ b.name = (nv.trim() || "未命名画板"); b.updatedAt = Date.now(); boardSaveToStorage(); renderBoardList(); var t = document.getElementById("board-title"); if (t) t.textContent = b.name; var vt = document.getElementById("view-title"); if (vt) vt.textContent = b.name; } return; }
      if (name === "export-png"){ exportBoardPng(false); return; }
      if (name === "copy"){ exportBoardPng(true); return; }
    }
    function restoreSnapshot(s){
      var c = boardState.canvas; if (!c || !s) return;
      boardState.isRestoring = true;
      try { c.loadFromJSON(JSON.parse(s), function(){ c.renderAll(); boardState.isRestoring = false; applyTool(boardState.currentTool); }); } catch(e){ boardState.isRestoring = false; }
    }
    function exportBoardPng(toClipboard){
      var c = boardState.canvas; if (!c) return;
      var act = boardState.boards.find(function(b){ return b.id === boardState.activeId; });
      var name = (act && act.name) || "board";
      var dataUrl = c.toDataURL({ format: "png", multiplier: 2 });
      if (!toClipboard){
        var a = document.createElement("a"); a.href = dataUrl; a.download = name.replace(/[^\\w\\u4e00-\\u9fa5\\-]+/g, "_") + ".png"; document.body.appendChild(a); a.click(); a.remove();
        setBoardStatus("已导出 PNG"); setTimeout(function(){ setBoardStatus("已保存"); }, 1800); return;
      }
      // copy to clipboard
      if (!navigator.clipboard || !window.ClipboardItem) { setBoardStatus("当前浏览器不支持剪贴板写入，已改为下载"); exportBoardPng(false); return; }
      fetch(dataUrl).then(function(r){ return r.blob(); }).then(function(blob){
        return navigator.clipboard.write([ new ClipboardItem({ "image/png": blob }) ]);
      }).then(function(){ setBoardStatus("已复制到剪贴板"); setTimeout(function(){ setBoardStatus("已保存"); }, 1800); }).catch(function(e){ setBoardStatus("复制失败：" + (e && e.message || e)); });
    }
    function showBoard(){
      if (prdNeedsSaveBeforeNavigation()) return savePrdBeforeNavigation(showBoard);
      activateTab("board");
      setNewWindow(null);
      var vt = document.getElementById("view-title"); if (vt) vt.textContent = "画板";
      // 首次进入：加载历史 + 选择默认画板
      if (!boardState._inited){
        boardState.boards = boardLoadFromStorage();
        boardState._inited = true;
      }
      renderBoardList();
      if (boardState.activeId && boardState.boards.find(function(b){ return b.id === boardState.activeId; })){
        renderBoardViewport();
      } else if (boardState.boards.length){
        openBoardById(boardState.boards.slice().sort(function(a,b){ return (b.updatedAt || 0) - (a.updatedAt || 0); })[0].id);
      } else {
        renderBoardViewport();
      }
    }
    document.querySelector('[data-tab="list"]').onclick = showPrototype;
    document.querySelector('[data-tab="prd"]').onclick = showPrd;
    document.querySelector('[data-tab="anno"]').onclick = showAnnotations;
    document.querySelector('[data-tab="comment"]').onclick = showComments;
    document.querySelector('[data-tab="board"]').onclick = showBoard;
    // 按「查看」权限隐藏对应 tab：无权限则不展示入口（后台 API 已各自鉴权，此处补齐前端入口）
    (function gateTabsByViewPerm(){
      var gates = [
        { tab: "anno", perm: "prd.prototype.annotation.view" },
        { tab: "comment", perm: "prd.prototype.comment.view" },
        { tab: "board", perm: "prd.prototype.board.view" }
      ];
      for (var i = 0; i < gates.length; i++){
        var g = gates[i];
        if (pmViewerHasPerm(g.perm)) continue;
        var btn = document.querySelector('[data-tab="' + g.tab + '"]');
        if (btn){ btn.hidden = true; btn.classList.remove("is-active"); }
        var panel = document.querySelector('.panel[data-panel="' + g.tab + '"]');
        if (panel) panel.classList.remove("is-active");
      }
    })();
    var boardNewBtn = document.getElementById("board-new");
    if (boardNewBtn) boardNewBtn.onclick = createNewBoard;
    document.getElementById("open-prd").onclick = showPrd;
    window.addEventListener("beforeunload", function(event){
      if (!prdNeedsSaveBeforeNavigation()) return;
      event.preventDefault();
      event.returnValue = "";
    });
    wirePrototypeUploadTools();
    wireProtoAddModal();
    wireAttachments();
    wireAnnoToolbar();
    wireCommentForm();

    var subData = [];
    function setSubMsg(t) { var el = document.getElementById("sub-msg"); if (el) el.textContent = t || ""; }
    function loadSubscribers() {
      if (!prdDocumentId) return;
      pmFetch("/api/prd/doc-subscribers?documentId=" + encodeURIComponent(prdDocumentId))
        .then(readJsonFromApiResponse)
        .then(function(list) {
          subData = list || [];
          renderSubscribers();
          updateSubToggle();
        })
        .catch(function(e) { setSubMsg(String(e.message || e)); });
    }
    function renderSubscribers() {
      var root = document.getElementById("sub-list");
      if (!root) return;
      if (!subData.length) {
        root.innerHTML = '<div class="sub-popover__empty">暂无订阅人</div>';
        return;
      }
      var savedUid = "";
      try { savedUid = localStorage.getItem("pm_sub_userid") || ""; } catch(e){}
      var canEditSubDyn = pmViewerHasPerm("prd.doc_subscriber.edit");
      var __typeLabels = { prd: "PRD", prototype: "原型", annotation: "批注" };
      root.innerHTML = subData.map(function(s) {
        var canDel = canEditSubDyn && savedUid && s.user_id === savedUid;
        var tlist = Array.isArray(s.notify_types) ? s.notify_types : [];
        var typeHtml = tlist.length ? ('<div class="sub-item__types">' + tlist.map(function(tk){ return '<span class="sub-item__type">' + esc(__typeLabels[tk] || tk) + '</span>'; }).join("") + '</div>') : "";
        return '<div class="sub-item">' +
          '<div class="sub-item__info">' + esc(s.nickname || s.user_id) + ' <span class="sub-item__id">' + esc(s.user_id) + '</span>' + typeHtml + '</div>' +
          (canDel ? '<button class="sub-item__del" data-sub-del="' + esc(s.id) + '">取消</button>' : '') +
        '</div>';
      }).join("");
      root.querySelectorAll("[data-sub-del]").forEach(function(btn) {
        btn.onclick = function() {
          var sid = btn.getAttribute("data-sub-del");
          unsubscribe(sid);
        };
      });
    }
    function updateSubToggle() {
      var btn = document.getElementById("sub-toggle");
      if (!btn) return;
      var savedUid = "";
      try { savedUid = localStorage.getItem("pm_sub_userid") || ""; } catch(e){}
      var isSub = savedUid && subData.some(function(s) { return s.user_id === savedUid; });
      btn.classList.toggle("is-subscribed", isSub);
      btn.innerHTML = isSub ? "&#128276; 已订阅" : "&#128276; 订阅";
    }
    function getCheckedTypes() {
      var out = [];
      document.querySelectorAll(".sub-type").forEach(function(b){ if (b.checked) out.push(b.value); });
      return out;
    }
    function doSubscribe(uid, nick) {
      uid = String(uid || "").trim();
      nick = String(nick || "").trim();
      if (!uid) { setSubMsg("请填写企微 userId"); return; }
      if (!prdDocumentId) { setSubMsg("缺少文档 ID"); return; }
      var types = getCheckedTypes();
      if (!types.length) { setSubMsg("请至少勾选一种订阅类型"); return; }
      try { localStorage.setItem("pm_sub_userid", uid); } catch(e){}
      if (nick) try { localStorage.setItem("pm_sub_nickname", nick); } catch(e){}
      setSubMsg("提交中…");
      pmFetch("/api/prd/doc-subscribers", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ documentId: prdDocumentId, userId: uid, nickname: nick, notifyTypes: types }),
      })
        .then(readJsonFromApiResponse)
        .then(function() { setSubMsg(""); loadSubscribers(); })
        .catch(function(e) { setSubMsg(String(e.message || e)); });
    }
    function subscribe() {
      var uidInput = document.getElementById("sub-userid");
      var nickInput = document.getElementById("sub-nickname");
      doSubscribe(uidInput ? uidInput.value : "", nickInput ? nickInput.value : "");
    }
    function setHookMsg(t) { var el = document.getElementById("sub-hook-msg"); if (el) el.textContent = t || ""; }
    function loadDocWebhook() {
      if (!prdDocumentId) return;
      pmFetch("/api/prd/doc-webhook?documentId=" + encodeURIComponent(prdDocumentId))
        .then(readJsonFromApiResponse)
        .then(function(r) { var el = document.getElementById("sub-hook-url"); if (el) el.value = (r && r.webhookUrl) || ""; })
        .catch(function(e) { setHookMsg(String(e.message || e)); });
    }
    function saveDocWebhook() {
      var el = document.getElementById("sub-hook-url");
      var url = el ? el.value.trim() : "";
      setHookMsg("保存中…");
      pmFetch("/api/prd/doc-webhook", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ documentId: prdDocumentId, webhookUrl: url }),
      })
        .then(readJsonFromApiResponse)
        .then(function() { setHookMsg("已保存"); })
        .catch(function(e) { setHookMsg(String(e.message || e)); });
    }
    function unsubscribe(subId) {
      setSubMsg("取消中…");
      pmFetch("/api/prd/doc-subscribers/" + encodeURIComponent(subId), {
        method: "DELETE",
        headers: { Accept: "application/json" },
      })
        .then(readJsonFromApiResponse)
        .then(function() { setSubMsg(""); loadSubscribers(); })
        .catch(function(e) { setSubMsg(String(e.message || e)); });
    }
    function wireSubscribeUI() {
      var toggle = document.getElementById("sub-toggle");
      var popover = document.getElementById("sub-popover");
      var closeBtn = document.getElementById("sub-popover-close");
      var addBtn = document.getElementById("sub-add");
      var uidInput = document.getElementById("sub-userid");
      var nickInput = document.getElementById("sub-nickname");
      var canViewSub = pmViewerHasPerm("prd.doc_subscriber.view");
      var canEditSub = pmViewerHasPerm("prd.doc_subscriber.edit");
      if (!canViewSub) {
        if (toggle) toggle.style.display = "none";
        if (popover) popover.remove();
        return;
      }
      if (!canEditSub && addBtn) {
        var addRow = addBtn.closest(".sub-popover__add") || addBtn.parentNode;
        if (addRow && addRow !== popover) addRow.style.display = "none";
        else addBtn.style.display = "none";
      }
      try {
        var su = localStorage.getItem("pm_sub_userid") || "";
        var sn = localStorage.getItem("pm_sub_nickname") || "";
        if (!su && __PM_VIEWER_SSO_WX_UID) su = __PM_VIEWER_SSO_WX_UID;
        if (!sn && __PM_VIEWER_NAME) sn = __PM_VIEWER_NAME;
        if (su && uidInput) uidInput.value = su;
        if (sn && nickInput) nickInput.value = sn;
      } catch(e){}
      if (toggle && popover) {
        toggle.onclick = function() {
          var open = popover.classList.toggle("is-open");
          if (open) { loadSubscribers(); }
        };
      }
      if (closeBtn && popover) closeBtn.onclick = function() { popover.classList.remove("is-open"); };
      if (addBtn && canEditSub) addBtn.onclick = subscribe;
      var hookBlock = document.getElementById("sub-hook-block");
      var hookSave = document.getElementById("sub-hook-save");
      if (hookBlock && canEditSub) {
        hookBlock.style.display = "";
        if (hookSave) hookSave.onclick = saveDocWebhook;
        loadDocWebhook();
      }
      document.addEventListener("click", function(ev) {
        if (!popover) return;
        if (!popover.classList.contains("is-open")) return;
        var brand = popover.closest(".brand");
        if (brand && !brand.contains(ev.target)) popover.classList.remove("is-open");
      });
      loadSubscribers();
    }
    wireSubscribeUI();

    hydratePrototypePages().then(function(){
      renderPageList();
      var initTab = "";
      try { initTab = (new URLSearchParams(location.search).get("tab") || "").trim(); } catch(e){}
      var tabFns = { list: showPrototype, prd: showPrd, anno: showAnnotations, comment: showComments, board: showBoard };
      if (initTab && tabFns[initTab]) { tabFns[initTab](); } else { showPrototype(); }
    });

    // ===== 工作台折叠 / 展开 =====
    (function(){
      var shell = document.querySelector(".review-shell");
      var btn = document.getElementById("side-collapse");
      if (!shell || !btn) return;
      var KEY = "pm_side_collapsed:" + (prdDocumentId || "");
      function apply(collapsed){
        shell.classList.toggle("is-side-collapsed", collapsed);
        btn.setAttribute("title", collapsed ? "展开工作台" : "折叠工作台");
        btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      }
      var saved = false;
      try { saved = localStorage.getItem(KEY) === "1"; } catch(e){}
      apply(saved);
      btn.addEventListener("click", function(){
        var collapsed = !shell.classList.contains("is-side-collapsed");
        apply(collapsed);
        try { localStorage.setItem(KEY, collapsed ? "1" : "0"); } catch(e){}
      });
    })();

    // ===== AI 助手聊天面板 =====
    (function(){
      try {
      var shell = document.querySelector(".review-shell");
      var panel = document.getElementById("ai-panel");
      var toggleBtn = document.getElementById("ai-toggle");
      var closeBtn = document.getElementById("ai-close");
      var form = document.getElementById("ai-form");
      var input = document.getElementById("ai-input");
      var sendBtn = document.getElementById("ai-send");
      var newBtn = document.getElementById("ai-new");
      var msgs = document.getElementById("ai-messages");
      var statusEl = document.getElementById("ai-status");
      var ctxPrd = document.getElementById("ai-ctx-prd");
      var ctxPage = document.getElementById("ai-ctx-page");
      var thumbsEl = document.getElementById("ai-thumbs");
      var fileInput = document.getElementById("ai-file");
      var attachBtn = document.getElementById("ai-attach");
      var taWrap = document.getElementById("ai-ta-wrap");
      var histBtn = document.getElementById("ai-hist-btn");
      var histPop = document.getElementById("ai-hist-pop");
      var histList = document.getElementById("ai-hist-list");
      var histEmpty = document.getElementById("ai-hist-empty");
      if (!shell || !panel || !toggleBtn) return;

      var aiAllowed = pmViewerPlanAllowsAi() && (pmViewerHasPerm("prd.prototype.ai_assistant.chat") || pmViewerHasPerm("prd.prototype.ai_assistant.edit"));
      if (!aiAllowed) {
        try { toggleBtn.parentNode && toggleBtn.parentNode.removeChild(toggleBtn); } catch(eR){}
        try { panel.parentNode && panel.parentNode.removeChild(panel); } catch(eR2){}
        return;
      }

      var aiSessionId = null;
      var aiBusy = false;
      var aiAbort = null;
      var iframeNeedsReload = false;
      var pendingImages = []; // [{dataUrl, media_type}] —— 已压缩；base64 发送时从 dataUrl 现取
      var pendingFiles = []; // [{id, name, size, mime, status}]
      var ALLOWED_IMG = { "image/png":1, "image/jpeg":1, "image/webp":1, "image/gif":1 };
      var MAX_IMG = 8 * 1024 * 1024;
      var MAX_FILE = 20 * 1024 * 1024;
      var aiEngine = "claude_cli";
      var llmConfigured = false;
      var DEFAULT_LLM_MODELS = [
        "deepseek-v3.2",
        "deepseek/deepseek-v4-pro",
        "xiaoxi/GLM-5.2",
        "xiaoxi/Kimi-K2.6",
        "xiaoxi/PaddleOCR-VL",
        "xiaoxi/Qwen3.6-35B-A3B",
        "xiaoxi/glm-4.6v-flash",
        "xiaoxi/gpt-oss-120b",
        "xiaoxi/qwen3-14b",
      ];
      var VISION_LLM_MODELS = {
        "xiaoxi/glm-4.6v-flash": 1,
        "xiaoxi/PaddleOCR-VL": 1,
      };
      var DEFAULT_AGENT_MODEL = "xiaoxi/GLM-5.2";
      function isVisionLlmModel(id) {
        var s = String(id || "").trim();
        if (!s) return false;
        if (VISION_LLM_MODELS[s]) return true;
        return /paddleocr|ocr-vl|glm-4\.6v|4\.6v-flash/i.test(s) ||
          /(^|[\/_.-])(vl|vision|ocr)([\/_.-]|$)/i.test(s);
      }
      var llmModel = DEFAULT_AGENT_MODEL;
      try {
        var savedEng = localStorage.getItem("pm_ai_engine");
        if (savedEng === "llm_api" || savedEng === "claude_cli") aiEngine = savedEng;
        var savedModel = localStorage.getItem("pm_ai_llm_model");
        // 上次误选/自动切到的识图模型不能当对话模型
        if (savedModel && !isVisionLlmModel(savedModel)) llmModel = savedModel;
        else if (savedModel && isVisionLlmModel(savedModel)) {
          llmModel = DEFAULT_AGENT_MODEL;
          try { localStorage.setItem("pm_ai_llm_model", llmModel); } catch (eClr) {}
        }
      } catch (eEng) {}
      var engineSelect = document.getElementById("ai-engine");
      var modelSelect = document.getElementById("ai-model-select");
      var tokenHint = document.getElementById("ai-token-hint");
      var settingsLink = document.getElementById("ai-settings-link");

      function workspaceAiSettingsUrl(){
        try {
          var u = new URL(window.location.href);
          if (u.port === "3765") {
            u.port = "5173";
            u.pathname = "/ai-settings";
            u.search = "";
            u.hash = "";
            return u.toString();
          }
        } catch (eU) {}
        return "/ai-settings";
      }
      if (settingsLink) settingsLink.href = workspaceAiSettingsUrl();

      function fillModelSelect(models, selected){
        if (!modelSelect) return;
        var seen = {};
        var list = [];
        function push(id) {
          var s = String(id || "").trim();
          if (!s || seen[s]) return;
          seen[s] = 1;
          list.push(s);
        }
        for (var di = 0; di < DEFAULT_LLM_MODELS.length; di++) push(DEFAULT_LLM_MODELS[di]);
        if (Array.isArray(models)) {
          for (var mi0 = 0; mi0 < models.length; mi0++) push(models[mi0]);
        }
        var cur = String(selected || llmModel || "").trim() || DEFAULT_AGENT_MODEL;
        if (isVisionLlmModel(cur)) cur = DEFAULT_AGENT_MODEL;
        push(cur);
        modelSelect.innerHTML = "";
        for (var mi = 0; mi < list.length; mi++) {
          var opt = document.createElement("option");
          opt.value = list[mi];
          opt.textContent = isVisionLlmModel(list[mi]) ? list[mi] + "（仅识图，勿作对话）" : list[mi];
          if (list[mi] === cur) opt.selected = true;
          modelSelect.appendChild(opt);
        }
        llmModel = cur;
      }
      fillModelSelect([], llmModel);

      function syncEngineUi(){
        if (engineSelect) engineSelect.value = aiEngine === "llm_api" ? "llm_api" : "claude_cli";
        if (modelSelect) modelSelect.hidden = aiEngine !== "llm_api";
        if (tokenHint) tokenHint.hidden = !(aiEngine === "llm_api" && !llmConfigured);
        if (input) {
          input.placeholder = aiEngine === "llm_api"
            ? (llmConfigured
              ? "问点什么，或让 API 助手改原型/PRD/批注…（Ctrl+Enter 发送）"
              : "请先在工作台「AI API 设置」配置 Token…")
            : "问点什么，或让 AI 改原型/PRD/批注…（Ctrl+Enter 发送，可粘贴/拖拽截图）";
        }
      }
      function setEngine(next){
        aiEngine = next === "llm_api" ? "llm_api" : "claude_cli";
        try { localStorage.setItem("pm_ai_engine", aiEngine); } catch (eS) {}
        syncEngineUi();
        if (aiEngine === "llm_api") loadLlmModels();
      }
      if (engineSelect) {
        engineSelect.addEventListener("change", function(){
          setEngine(engineSelect.value);
        });
      }
      if (modelSelect) {
        modelSelect.addEventListener("change", function(){
          var picked = String(modelSelect.value || "").trim() || llmModel;
          if (isVisionLlmModel(picked)) {
            setStatus("「" + picked + "」仅用于识图；对话请选 deepseek / GLM 等模型");
            picked = DEFAULT_AGENT_MODEL;
            modelSelect.value = picked;
          }
          llmModel = picked;
          try { localStorage.setItem("pm_ai_llm_model", llmModel); } catch (eM) {}
          // 同步默认模型到账号设置（不改 Token）
          if (llmConfigured && llmModel) {
            pmFetch("/api/ai/llm-settings", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ model: llmModel }),
            }).catch(function(){});
          }
        });
      }

      function loadLlmSettings(){
        return pmFetch("/api/ai/llm-settings", { method: "GET" })
          .then(function(r){ return r.json().then(function(j){ if (!r.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); })
          .then(function(j){
            llmConfigured = !!j.configured;
            if (j.model) llmModel = String(j.model);
            fillModelSelect([llmModel], llmModel);
            syncEngineUi();
            return j;
          })
          .catch(function(){
            syncEngineUi();
          });
      }
      function loadLlmModels(){
        if (!llmConfigured) return Promise.resolve();
        return pmFetch("/api/ai/llm-models", { method: "GET" })
          .then(function(r){ return r.json().then(function(j){ return { ok: r.ok, j: j }; }); })
          .then(function(pack){
            var ids = [];
            if (pack.ok && pack.j && Array.isArray(pack.j.models)) {
              for (var i = 0; i < pack.j.models.length; i++) {
                var m = pack.j.models[i];
                var id = typeof m === "string" ? m : (m && m.id);
                if (id) ids.push(String(id));
              }
            }
            fillModelSelect(ids, llmModel);
          })
          .catch(function(){});
      }
      loadLlmSettings().then(function(){
        if (aiEngine === "llm_api") loadLlmModels();
      });
      syncEngineUi();
      function aiFmtSize(n){ if (!n && n !== 0) return ""; if (n < 1024) return n + " B"; if (n < 1024*1024) return Math.round(n/1024) + " KB"; return (n/1024/1024).toFixed(1) + " MB"; }
      function aiFileIcon(name){
        var s = String(name || "").toLowerCase();
        if (/\.(pdf)$/.test(s)) return "📕";
        if (/\.(docx?|rtf)$/.test(s)) return "📄";
        if (/\.(xlsx?|csv)$/.test(s)) return "📊";
        if (/\.(pptx?|key)$/.test(s)) return "📈";
        if (/\.(zip|tar|gz|rar|7z)$/.test(s)) return "🗜️";
        if (/\.(md|markdown|txt|log)$/.test(s)) return "📝";
        if (/\.(html?|json|xml|yaml|yml)$/.test(s)) return "📃";
        return "📎";
      }

      // ---- 多会话历史持久化（后端账号级 + localStorage 离线兜底） ----
      var docKey = prdDocumentId || "";
      var indexKey = docKey ? "pm_ai_chats:" + docKey : "";
      var currentKey = docKey ? "pm_ai_chat_current:" + docKey : "";
      var migratedKey = docKey ? "pm_ai_migrated:" + docKey : "";
      function msgsKey(chatId){ return docKey && chatId ? "pm_ai_msgs:" + docKey + ":" + chatId : ""; }
      var currentChatId = "";
      var historyMessages = [];
      var persistTimer = null;
      var restoringHistory = false;
      // 后端为主、localStorage 为兜底。chatIndexCache 是当前文档下当前账号的会话列表，
      // chatDataCache[id] = {sessionId, messages}。后端不可用时降级为纯本地。
      var chatIndexCache = [];
      var chatDataCache = {};
      var backendUsable = true;
      var indexLoadedFromBackend = false;

      function newChatId(){ return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }
      function localLoadIndex(){
        if (!indexKey) return [];
        try {
          var raw = localStorage.getItem(indexKey);
          if (!raw) return [];
          var arr = JSON.parse(raw);
          return Array.isArray(arr) ? arr : [];
        } catch(e) { return []; }
      }
      function localSaveIndex(arr){
        if (!indexKey) return;
        try { localStorage.setItem(indexKey, JSON.stringify(arr)); } catch(e){}
      }
      function loadIndex(){
        // 若后端已加载，直接返回内存缓存；否则回退本地（首次进入兜底）
        if (indexLoadedFromBackend) return chatIndexCache.slice();
        return localLoadIndex();
      }
      function saveIndex(arr){
        chatIndexCache = Array.isArray(arr) ? arr.slice() : [];
        localSaveIndex(chatIndexCache);
      }
      function chatTitleFrom(messages){
        for (var i = 0; i < messages.length; i++) {
          if (messages[i].role === "user" && messages[i].text) {
            var t = String(messages[i].text).trim().replace(/\\s+/g, " ");
            return t.length > 24 ? t.slice(0, 24) + "…" : t;
          }
        }
        return "新对话";
      }
      function formatTime(ts){
        if (!ts) return "";
        var d = new Date(ts);
        if (isNaN(d.getTime())) return "";
        var now = new Date();
        var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
        var hh = String(d.getHours()).padStart(2, "0");
        var mm = String(d.getMinutes()).padStart(2, "0");
        if (sameDay) return "今天 " + hh + ":" + mm;
        return (d.getMonth() + 1) + "/" + d.getDate() + " " + hh + ":" + mm;
      }
      function localWriteChat(chatId, payload){
        var key = msgsKey(chatId);
        if (!key) return;
        try {
          localStorage.setItem(key, JSON.stringify(payload));
        } catch (e) {
          try {
            var stripped = (payload.messages || []).map(function(m){
              if (m.images && m.images.length) return { role: m.role, text: m.text, images: [] };
              return m;
            });
            localStorage.setItem(key, JSON.stringify({ sessionId: payload.sessionId, messages: stripped }));
          } catch(e2){}
        }
      }
      function persistHistory(){
        if (restoringHistory || !docKey) return;
        if (persistTimer) clearTimeout(persistTimer);
        persistTimer = setTimeout(function(){
          if (!historyMessages.length) return;
          if (!currentChatId) {
            currentChatId = newChatId();
            try { localStorage.setItem(currentKey, currentChatId); } catch(e){}
          }
          var chatId = currentChatId;
          // 持久化(本地 + 后端)时剥离 base64 图片，只留数量标记：
          // 否则流式中每 150ms 把整条历史(含数 MB base64)反复序列化 + PUT，是标签页 OOM 主因。
          // 图片仅在当前会话内存/DOM 中有效，刷新或切换后不再回显（可接受的取舍）。
          var snapshotMessages = historyMessages.map(function(m){
            if (m && m.images && m.images.length) {
              return { role: m.role, text: m.text, files: m.files || [], imageCount: m.images.length };
            }
            return m;
          });
          var snapshotSession = aiSessionId;
          var title = chatTitleFrom(snapshotMessages);
          var payload = { sessionId: snapshotSession, messages: snapshotMessages };
          // 本地兜底先写一份
          localWriteChat(chatId, payload);
          chatDataCache[chatId] = payload;
          var idx = loadIndex();
          var found = -1;
          for (var i = 0; i < idx.length; i++) {
            if (idx[i] && idx[i].id === chatId) { found = i; break; }
          }
          var entry = { id: chatId, title: title, sessionId: snapshotSession || "", updatedAt: Date.now() };
          if (found >= 0) idx.splice(found, 1);
          idx.unshift(entry);
          saveIndex(idx);
          // 后端同步（失败仅打日志，不影响 UI；下次成功时仍以本地为准 push 上去）
          if (backendUsable) {
            pmFetch("/api/ai/chats/" + encodeURIComponent(chatId), {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                documentId: docKey,
                title: title,
                sessionId: snapshotSession || "",
                messages: snapshotMessages,
              }),
            }).then(function(r){
              if (r.status === 401 || r.status === 403) { backendUsable = false; return; }
              if (!r.ok) { /* 软失败：保留本地副本 */ }
            }).catch(function(){ /* 网络故障：保留本地副本 */ });
          }
        }, 150);
      }
      function pushHistory(role, text, images, files){
        historyMessages.push({ role: role, text: text || "", images: images || [], files: files || [] });
        persistHistory();
      }
      function renderFilesInto(node, files){
        if (!node || !files || !files.length) return;
        var wrap = document.createElement("div");
        wrap.className = "ai-msg__files";
        for (var fi = 0; fi < files.length; fi++) {
          var f = files[fi] || {};
          var chip = document.createElement("span");
          chip.className = "ai-attach-chip";
          var icon = document.createElement("span");
          icon.className = "ai-attach-chip__icon";
          icon.textContent = aiFileIcon(f.name);
          var name = document.createElement("span");
          name.className = "ai-attach-chip__name";
          name.title = f.name || "";
          name.textContent = f.name || "(文件)";
          var size = document.createElement("span");
          size.className = "ai-attach-chip__size";
          size.textContent = aiFmtSize(f.size);
          chip.appendChild(icon);
          chip.appendChild(name);
          chip.appendChild(size);
          wrap.appendChild(chip);
        }
        node.appendChild(wrap);
      }
      function appendHistoryText(role, delta){
        for (var i = historyMessages.length - 1; i >= 0; i--) {
          if (historyMessages[i].role === role) {
            historyMessages[i].text += delta;
            persistHistory();
            return;
          }
        }
      }
      function localLoadChatData(chatId){
        var key = msgsKey(chatId);
        if (!key) return null;
        try {
          var raw = localStorage.getItem(key);
          if (!raw) return null;
          var data = JSON.parse(raw);
          if (!data || !Array.isArray(data.messages)) return null;
          return data;
        } catch(e) { return null; }
      }
      function loadChatData(chatId){
        if (chatDataCache[chatId]) return chatDataCache[chatId];
        return localLoadChatData(chatId);
      }
      function fetchChatFromBackend(chatId){
        if (!backendUsable || !chatId || !docKey) return Promise.resolve(null);
        return pmFetch("/api/ai/chats/" + encodeURIComponent(chatId))
          .then(function(r){
            if (r.status === 401 || r.status === 403) { backendUsable = false; return null; }
            if (!r.ok) return null;
            return r.json();
          })
          .then(function(data){
            if (!data || !Array.isArray(data.messages)) return null;
            var payload = { sessionId: data.sessionId || null, messages: data.messages };
            chatDataCache[chatId] = payload;
            localWriteChat(chatId, payload);
            return payload;
          })
          .catch(function(){ return null; });
      }
      var __aiRenderJob = 0;
      function renderMessages(messages){
        __aiRenderJob++;
        var jobId = __aiRenderJob;
        msgs.innerHTML = "";
        var frag = document.createDocumentFragment();
        var mdQueue = [];
        for (var i = 0; i < messages.length; i++) {
          var m = messages[i] || {};
          var role = m.role;
          var label = role === "user" ? "你"
            : role === "assistant" ? "Claude"
            : role === "tool" ? "🔧 工具调用"
            : role === "error" ? "错误"
            : role;
          var wrap = document.createElement("div");
          wrap.className = "ai-msg ai-msg--" + role;
          var head = document.createElement("div");
          head.className = "ai-msg__role";
          head.textContent = label || role;
          var body = document.createElement("div");
          body.className = "ai-msg__body";
          body.textContent = m.text || "";
          if (role === "assistant" && body.textContent) {
            body.__aiRaw = body.textContent;
            mdQueue.push(body);
          }
          if (m.images && m.images.length) {
            var imgsWrap = document.createElement("div");
            imgsWrap.className = "ai-msg__imgs";
            for (var k = 0; k < m.images.length; k++) {
              if (!m.images[k]) continue;
              var im = document.createElement("img");
              im.src = m.images[k];
              imgsWrap.appendChild(im);
            }
            body.appendChild(imgsWrap);
          } else if (m.imageCount > 0) {
            var imgHint = document.createElement("div");
            imgHint.className = "ai-msg__imgs-hint";
            imgHint.style.cssText = "font-size:12px;color:var(--muted);margin-top:4px;";
            imgHint.textContent = "🖼️ 图片 " + m.imageCount + " 张（历史会话不保留图片）";
            body.appendChild(imgHint);
          }
          if (m.files && m.files.length) renderFilesInto(body, m.files);
          wrap.appendChild(head);
          wrap.appendChild(body);
          frag.appendChild(wrap);
        }
        msgs.appendChild(frag);
        msgs.scrollTop = msgs.scrollHeight;
        if (!mdQueue.length) return;
        var raf = (typeof requestAnimationFrame === "function") ? requestAnimationFrame : function(cb){ return setTimeout(cb, 16); };
        var idx = 0;
        function tick(){
          if (jobId !== __aiRenderJob) return;
          var start = Date.now();
          while (idx < mdQueue.length && Date.now() - start < 12) {
            aiRenderMarkdownNow(mdQueue[idx++]);
          }
          if (idx < mdQueue.length) raf(tick);
          else msgs.scrollTop = msgs.scrollHeight;
        }
        raf(tick);
      }
      function applySwitchedChat(chatId, data){
        restoringHistory = true;
        try {
          currentChatId = chatId;
          try { localStorage.setItem(currentKey, currentChatId); } catch(e){}
          if (data && Array.isArray(data.messages)) {
            aiSessionId = data.sessionId || null;
            historyMessages = data.messages.slice();
            renderMessages(historyMessages);
          } else {
            aiSessionId = null;
            historyMessages = [];
            msgs.innerHTML = "";
          }
          pendingImages = [];
          pendingFiles = [];
          renderThumbs();
          setStatus("就绪");
        } finally {
          restoringHistory = false;
        }
      }
      function switchToChat(chatId){
        if (aiBusy && aiAbort) { try { aiAbort.abort(); } catch(e){} }
        var cached = loadChatData(chatId);
        if (cached) { applySwitchedChat(chatId, cached); }
        else { applySwitchedChat(chatId, null); setStatus("加载中…"); }
        // 即使有缓存，也异步向后端确认一遍最新版本
        fetchChatFromBackend(chatId).then(function(data){
          if (data && currentChatId === chatId && !aiBusy) {
            applySwitchedChat(chatId, data);
          }
        });
      }
      function startNewChat(){
        if (aiBusy && aiAbort) { try { aiAbort.abort(); } catch(e){} }
        currentChatId = "";
        try { localStorage.removeItem(currentKey); } catch(e){}
        aiSessionId = null;
        historyMessages = [];
        msgs.innerHTML = "";
        pendingImages = [];
        pendingFiles = [];
        renderThumbs();
        setStatus("新会话");
      }
      function deleteChat(chatId){
        var idx = loadIndex().filter(function(x){ return x && x.id !== chatId; });
        saveIndex(idx);
        try { localStorage.removeItem(msgsKey(chatId)); } catch(e){}
        delete chatDataCache[chatId];
        if (backendUsable && docKey) {
          pmFetch("/api/ai/chats/" + encodeURIComponent(chatId), { method: "DELETE" })
            .then(function(r){ if (r.status === 401 || r.status === 403) backendUsable = false; })
            .catch(function(){});
        }
        if (currentChatId === chatId) {
          if (idx.length) switchToChat(idx[0].id);
          else startNewChat();
        }
      }
      function migrateLegacyIfAny(){
        if (!docKey) return;
        var legacyKey = "pm_ai_chat:" + docKey;
        if (loadIndex().length) return;
        var raw;
        try { raw = localStorage.getItem(legacyKey); } catch(e){ return; }
        if (!raw) return;
        var data;
        try { data = JSON.parse(raw); } catch(e){
          try { localStorage.removeItem(legacyKey); } catch(e2){}
          return;
        }
        if (!data || !Array.isArray(data.messages) || !data.messages.length) {
          try { localStorage.removeItem(legacyKey); } catch(e){}
          return;
        }
        var cid = newChatId();
        try { localStorage.setItem(msgsKey(cid), JSON.stringify(data)); } catch(e){}
        saveIndex([{ id: cid, title: chatTitleFrom(data.messages), updatedAt: Date.now() }]);
        try { localStorage.setItem(currentKey, cid); } catch(e){}
        try { localStorage.removeItem(legacyKey); } catch(e){}
      }

      // ---- 历史下拉浮层 ----
      function renderHistPop(){
        if (!histList) return;
        var idx = loadIndex();
        histList.innerHTML = "";
        if (!idx.length) {
          if (histEmpty) histEmpty.hidden = false;
          return;
        }
        if (histEmpty) histEmpty.hidden = true;
        for (var i = 0; i < idx.length; i++) {
          (function(item){
            var row = document.createElement("div");
            row.className = "ai-panel__hist-item" + (item.id === currentChatId ? " is-active" : "");
            var main = document.createElement("div");
            main.className = "ai-panel__hist-item__main";
            var tt = document.createElement("div");
            tt.className = "ai-panel__hist-item__title";
            tt.textContent = item.title || "新对话";
            var ts = document.createElement("div");
            ts.className = "ai-panel__hist-item__time";
            ts.textContent = formatTime(item.updatedAt);
            main.appendChild(tt);
            main.appendChild(ts);
            main.onclick = function(){ switchToChat(item.id); hideHistPop(); };
            var del = document.createElement("button");
            del.type = "button";
            del.className = "ai-panel__hist-item__del";
            del.title = "删除";
            del.textContent = "×";
            del.onclick = function(ev){
              ev.stopPropagation();
              if (!confirm("删除这个对话？")) return;
              deleteChat(item.id);
              renderHistPop();
            };
            row.appendChild(main);
            row.appendChild(del);
            histList.appendChild(row);
          })(idx[i]);
        }
      }
      function showHistPop(){
        if (!histBtn || !histPop) return;
        renderHistPop();
        histPop.hidden = false;
        histBtn.classList.add("is-on");
        var r = histBtn.getBoundingClientRect();
        histPop.style.top = (r.bottom + 4) + "px";
        histPop.style.right = (window.innerWidth - r.right) + "px";
      }
      function hideHistPop(){
        if (!histPop) return;
        histPop.hidden = true;
        if (histBtn) histBtn.classList.remove("is-on");
      }
      if (histBtn) {
        histBtn.addEventListener("click", function(ev){
          ev.stopPropagation();
          if (histPop && histPop.hidden) showHistPop(); else hideHistPop();
        });
      }
      document.addEventListener("click", function(ev){
        if (!histPop || histPop.hidden) return;
        if (histPop.contains(ev.target)) return;
        if (histBtn && histBtn.contains(ev.target)) return;
        hideHistPop();
      });

      var inlineStatusEl = document.getElementById("ai-inline-status");
      var inlineStatusTextEl = document.getElementById("ai-inline-status-text");
      function setInlineBusy(busy, label){
        if (!inlineStatusEl) return;
        if (busy) {
          inlineStatusEl.setAttribute("data-busy", "1");
          if (inlineStatusTextEl) inlineStatusTextEl.textContent = label || "处理中…";
        } else {
          inlineStatusEl.removeAttribute("data-busy");
        }
      }
      function setStatus(t){
        if (statusEl) statusEl.textContent = t || "就绪";
        var busyLabels = { "发送中…": 1, "接收中…": 1 };
        if (busyLabels[t]) { setInlineBusy(true, t); setThinkingLabel(t); }
        else setInlineBusy(false);
      }
      function openPanel(){
        panel.hidden = false;
        shell.classList.add("is-ai-open");
        toggleBtn.classList.add("is-on");
        setTimeout(function(){ try { input.focus(); } catch(e){} }, 250);
      }
      function closePanel(){
        shell.classList.remove("is-ai-open");
        toggleBtn.classList.remove("is-on");
        setTimeout(function(){ panel.hidden = true; }, 260);
      }
      toggleBtn.addEventListener("click", function(){
        if (shell.classList.contains("is-ai-open")) closePanel(); else openPanel();
      });
      if (closeBtn) closeBtn.addEventListener("click", closePanel);

      var aiThinkingNode = null;
      var aiThinkingTimer = null;
      var aiThinkingStartedAt = 0;
      var aiThinkingLastActivity = 0;
      function fmtElapsed(sec){
        if (sec < 60) return sec + "s";
        var m = Math.floor(sec / 60);
        var s = sec % 60;
        return m + "m" + (s ? (" " + s + "s") : "");
      }
      function showThinkingBubble(label){
        hideThinkingBubble();
        var wrap = document.createElement("div");
        wrap.className = "ai-msg ai-msg--assistant ai-msg--thinking";
        var head = document.createElement("div");
        head.className = "ai-msg__role";
        head.textContent = "Claude";
        var body = document.createElement("div");
        body.className = "ai-msg__body";
        body.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;";
        var spin = document.createElement("span");
        spin.className = "ai-inline-spinner";
        var txt = document.createElement("span");
        txt.textContent = label || "接收中…";
        var elapsed = document.createElement("span");
        elapsed.className = "ai-thinking-elapsed";
        elapsed.style.cssText = "font-size:11px;color:var(--muted);";
        var btnGroup = document.createElement("span");
        btnGroup.style.cssText = "margin-left:auto;display:inline-flex;gap:6px;";
        var retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.textContent = "重试";
        retryBtn.title = "取消当前请求，让 Claude 在同一会话里继续之前的工作";
        retryBtn.style.cssText = "font-size:11px;padding:3px 8px;border:1px solid var(--border);border-radius:6px;background:#fff;color:#1d4ed8;cursor:pointer;";
        retryBtn.onmouseenter = function(){ retryBtn.style.background = "#dbeafe"; };
        retryBtn.onmouseleave = function(){ retryBtn.style.background = "#fff"; };
        retryBtn.onclick = function(){ retryAiContinuation(); };
        var cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.textContent = "取消";
        cancelBtn.style.cssText = "font-size:11px;padding:3px 8px;border:1px solid var(--border);border-radius:6px;background:#fff;color:#991b1b;cursor:pointer;";
        cancelBtn.onmouseenter = function(){ cancelBtn.style.background = "#fee2e2"; };
        cancelBtn.onmouseleave = function(){ cancelBtn.style.background = "#fff"; };
        cancelBtn.onclick = function(){ if (aiBusy && aiAbort) { try { aiAbort.abort(); } catch(e){} } };
        btnGroup.appendChild(retryBtn);
        btnGroup.appendChild(cancelBtn);
        body.appendChild(spin);
        body.appendChild(txt);
        body.appendChild(elapsed);
        body.appendChild(btnGroup);
        wrap.appendChild(head);
        wrap.appendChild(body);
        msgs.appendChild(wrap);
        msgs.scrollTop = msgs.scrollHeight;
        aiThinkingNode = wrap;
        aiThinkingStartedAt = Date.now();
        aiThinkingLastActivity = aiThinkingStartedAt;
        if (aiThinkingTimer) clearInterval(aiThinkingTimer);
        aiThinkingTimer = setInterval(function(){
          if (!aiThinkingNode) return;
          var now = Date.now();
          var totalSec = Math.round((now - aiThinkingStartedAt) / 1000);
          var idleSec = Math.round((now - aiThinkingLastActivity) / 1000);
          var stalled = idleSec >= 30;
          var msg = "已等待 " + fmtElapsed(totalSec);
          if (stalled) msg += " · " + fmtElapsed(idleSec) + " 无响应，可点取消";
          elapsed.textContent = msg;
          elapsed.style.color = stalled ? "#b91c1c" : "var(--muted)";
        }, 1000);
      }
      function noteThinkingActivity(){
        aiThinkingLastActivity = Date.now();
      }
      function retryAiContinuation(){
        if (aiBusy && aiAbort) { try { aiAbort.abort(); } catch(e){} }
        var savedInput = input.value;
        function trySend(){
          if (aiBusy) { setTimeout(trySend, 100); return; }
          input.value = "上一次响应中断了，请继续之前的工作。";
          try { sendMessage(); } finally { input.value = savedInput; }
        }
        trySend();
      }
      function setThinkingLabel(label){
        if (!aiThinkingNode) return;
        var txt = aiThinkingNode.querySelector(".ai-msg__body > span:nth-child(2)");
        if (txt) txt.textContent = label || "接收中…";
        noteThinkingActivity();
      }
      function hideThinkingBubble(){
        if (aiThinkingTimer) { clearInterval(aiThinkingTimer); aiThinkingTimer = null; }
        if (aiThinkingNode && aiThinkingNode.parentNode) {
          aiThinkingNode.parentNode.removeChild(aiThinkingNode);
        }
        aiThinkingNode = null;
      }
      function addMessage(role, label){
        var wrap = document.createElement("div");
        wrap.className = "ai-msg ai-msg--" + role;
        var head = document.createElement("div");
        head.className = "ai-msg__role";
        head.textContent = label || role;
        var body = document.createElement("div");
        body.className = "ai-msg__body";
        wrap.appendChild(head);
        wrap.appendChild(body);
        msgs.appendChild(wrap);
        msgs.scrollTop = msgs.scrollHeight;
        return body;
      }
      var __aiMdPending = new WeakSet();
      function appendText(node, text){
        if (!node || !text) return;
        node.__aiRaw = (node.__aiRaw || "") + text;
        aiRenderMarkdown(node);
      }
      function aiRenderMarkdownNow(node){
        if (!node) return;
        var raw = typeof node.__aiRaw === "string" ? node.__aiRaw : "";
        if (!raw) return;
        var imgs = node.querySelector(".ai-msg__imgs");
        var html = "";
        if (typeof marked !== "undefined" && marked && typeof marked.parse === "function") {
          try { html = marked.parse(raw, { breaks: true, gfm: true }); } catch(e){ html = ""; }
        }
        if (typeof html !== "string" || !html) {
          node.textContent = raw;
          if (imgs) node.appendChild(imgs);
          msgs.scrollTop = msgs.scrollHeight;
          return;
        }
        node.innerHTML = html;
        node.classList.add("is-md");
        if (imgs) node.appendChild(imgs);
        msgs.scrollTop = msgs.scrollHeight;
      }
      function aiRenderMarkdown(node){
        if (!node) return;
        if (__aiMdPending.has(node)) return;
        __aiMdPending.add(node);
        var raf = (typeof requestAnimationFrame === "function") ? requestAnimationFrame : function(cb){ return setTimeout(cb, 16); };
        raf(function(){
          __aiMdPending.delete(node);
          aiRenderMarkdownNow(node);
        });
      }

      function reloadIframeIfTouched(){
        if (!iframeNeedsReload) return;
        iframeNeedsReload = false;
        try {
          var frame = document.getElementById("prototype-frame");
          if (frame && frame.src) {
            var u = frame.src.split("#")[0];
            var hash = frame.src.indexOf("#") >= 0 ? frame.src.slice(frame.src.indexOf("#")) : "";
            var sep = u.indexOf("?") >= 0 ? "&" : "?";
            frame.src = u + sep + "_=" + Date.now() + hash;
          }
        } catch(e){}
      }

      // ---- 图片 / 文件暂存 + 缩略图 ----
      function renderThumbs(){
        if (!thumbsEl) return;
        thumbsEl.innerHTML = "";
        if (!pendingImages.length && !pendingFiles.length) { thumbsEl.classList.remove("is-on"); return; }
        thumbsEl.classList.add("is-on");
        for (var i = 0; i < pendingImages.length; i++) {
          (function(idx){
            var t = document.createElement("div");
            t.className = "ai-thumb";
            var img = document.createElement("img");
            img.src = pendingImages[idx].dataUrl;
            t.appendChild(img);
            var del = document.createElement("button");
            del.type = "button";
            del.className = "ai-thumb__del";
            del.textContent = "×";
            del.title = "移除";
            del.onclick = function(){
              pendingImages.splice(idx, 1);
              renderThumbs();
            };
            t.appendChild(del);
            thumbsEl.appendChild(t);
          })(i);
        }
        for (var j = 0; j < pendingFiles.length; j++) {
          (function(idx){
            var f = pendingFiles[idx];
            var chip = document.createElement("div");
            chip.className = "ai-attach-chip" + (f.status === "uploading" ? " is-uploading" : "");
            var icon = document.createElement("span");
            icon.className = "ai-attach-chip__icon";
            icon.textContent = aiFileIcon(f.name);
            var name = document.createElement("span");
            name.className = "ai-attach-chip__name";
            name.title = f.name;
            name.textContent = f.name + (f.status === "uploading" ? "（上传中…）" : "");
            var size = document.createElement("span");
            size.className = "ai-attach-chip__size";
            size.textContent = aiFmtSize(f.size);
            var del = document.createElement("button");
            del.type = "button";
            del.className = "ai-thumb__del";
            del.textContent = "×";
            del.title = "移除";
            del.onclick = function(){
              pendingFiles.splice(idx, 1);
              renderThumbs();
            };
            chip.appendChild(icon);
            chip.appendChild(name);
            chip.appendChild(size);
            chip.appendChild(del);
            thumbsEl.appendChild(chip);
          })(j);
        }
      }
      // 入库前把截图缩到最长边 1568px 并重编码，避免整页大图(几 MB base64 + 解码位图)把标签页内存吃爆
      function downscaleImageFile(file, mt, cb){
        var MAX_SIDE = 1568;
        var url = "";
        try { url = URL.createObjectURL(file); } catch(e){ cb(null); return; }
        var img = new Image();
        img.onload = function(){
          var w = img.naturalWidth || img.width || 0;
          var h = img.naturalHeight || img.height || 0;
          try { URL.revokeObjectURL(url); } catch(e){}
          if (!w || !h) { cb(null); return; }
          var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
          // 已经够小的 PNG(无需缩放且 < 500KB)直接走原图，省一次重编码
          if (scale >= 1 && file.size <= 500 * 1024) { cb({ keepOriginal: true, media_type: mt }); return; }
          var tw = Math.max(1, Math.round(w * scale));
          var th = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement("canvas");
          canvas.width = tw; canvas.height = th;
          var dataUrl = "";
          try {
            var ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, tw, th);
            dataUrl = canvas.toDataURL("image/jpeg", 0.85);
          } catch(e){ dataUrl = ""; }
          canvas.width = 0; canvas.height = 0;
          if (!dataUrl || dataUrl.indexOf("base64,") < 0) { cb(null); return; }
          cb({ dataUrl: dataUrl, media_type: "image/jpeg" });
        };
        img.onerror = function(){ try { URL.revokeObjectURL(url); } catch(e){} cb(null); };
        img.src = url;
      }
      function ingestImage(file, mt){
        if (file.size > MAX_IMG) { setStatus("图片超过 8MB"); return; }
        if (pendingImages.length >= 8) { setStatus("图片最多 8 张"); return; }
        function store(dataUrl, outMt){
          if (!dataUrl || dataUrl.indexOf("base64,") < 0) { setStatus("图片处理失败"); return; }
          pendingImages.push({ dataUrl: dataUrl, media_type: outMt });
          renderThumbs();
          setStatus("已添加 " + pendingImages.length + " 张图");
        }
        downscaleImageFile(file, mt, function(out){
          if (out && out.dataUrl) { store(out.dataUrl, out.media_type); return; }
          // keepOriginal 或压缩失败 → 回退读原图
          var reader = new FileReader();
          reader.onload = function(e){ store(String(e.target.result || ""), (out && out.media_type) || mt); };
          reader.onerror = function(){ setStatus("图片读取失败"); };
          reader.readAsDataURL(file);
        });
      }
      function ingestUploadedFile(file){
        if (file.size > MAX_FILE) { setStatus("文件超过 20MB"); return; }
        if (pendingFiles.length >= 10) { setStatus("附件最多 10 个"); return; }
        var entry = { id: "", name: file.name, size: file.size, mime: file.type || "", status: "uploading" };
        pendingFiles.push(entry);
        renderThumbs();
        setStatus("上传中…");
        var fd = new FormData();
        fd.append("file", file);
        pmFetch("/api/ai/upload", { method: "POST", body: fd }).then(function(r){
          return r.json().then(function(j){ return { ok: r.ok, body: j }; });
        }).then(function(out){
          if (!out.ok) {
            var idx = pendingFiles.indexOf(entry);
            if (idx >= 0) pendingFiles.splice(idx, 1);
            renderThumbs();
            setStatus(out.body && out.body.error ? out.body.error : "上传失败");
            return;
          }
          entry.id = out.body.id;
          entry.status = "ready";
          entry.name = out.body.name || entry.name;
          entry.size = out.body.size || entry.size;
          entry.mime = out.body.mime || entry.mime;
          renderThumbs();
          setStatus("已添加 " + pendingFiles.length + " 个文件");
        }).catch(function(e){
          var idx = pendingFiles.indexOf(entry);
          if (idx >= 0) pendingFiles.splice(idx, 1);
          renderThumbs();
          setStatus("上传失败: " + String(e && e.message ? e.message : e));
        });
      }
      function ingestFile(file){
        if (!file) return;
        var mt = String(file.type || "").toLowerCase();
        if (ALLOWED_IMG[mt]) { ingestImage(file, mt); return; }
        ingestUploadedFile(file);
      }
      // 粘贴截图
      input.addEventListener("paste", function(ev){
        var items = ev.clipboardData && ev.clipboardData.items;
        if (!items) return;
        var added = 0;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          if (it.kind === "file" && it.type && it.type.indexOf("image/") === 0) {
            var f = it.getAsFile();
            if (f) { ingestFile(f); added++; }
          }
        }
        if (added) ev.preventDefault();
      });
      // 拖拽
      if (taWrap) {
        ["dragenter","dragover"].forEach(function(ev){
          taWrap.addEventListener(ev, function(e){ e.preventDefault(); e.stopPropagation(); taWrap.classList.add("is-dragover"); });
        });
        ["dragleave","drop"].forEach(function(ev){
          taWrap.addEventListener(ev, function(e){ e.preventDefault(); e.stopPropagation(); taWrap.classList.remove("is-dragover"); });
        });
        taWrap.addEventListener("drop", function(ev){
          var files = ev.dataTransfer && ev.dataTransfer.files;
          if (!files) return;
          for (var i = 0; i < files.length; i++) ingestFile(files[i]);
        });
      }
      // 文件选择
      attachBtn.addEventListener("click", function(){ fileInput.click(); });
      fileInput.addEventListener("change", function(){
        var files = fileInput.files;
        if (files) for (var i = 0; i < files.length; i++) ingestFile(files[i]);
        fileInput.value = "";
      });

      function hydrateFromLocal(){
        var savedId = "";
        try { savedId = localStorage.getItem(currentKey) || ""; } catch(e){}
        if (!savedId) {
          var idx = loadIndex();
          if (idx.length && idx[0]) savedId = idx[0].id;
        }
        if (!savedId) return;
        var data = loadChatData(savedId);
        if (!data) return;
        restoringHistory = true;
        try {
          currentChatId = savedId;
          aiSessionId = data.sessionId || null;
          historyMessages = data.messages.slice();
          renderMessages(historyMessages);
          setStatus("已恢复 " + historyMessages.length + " 条历史");
        } finally {
          restoringHistory = false;
        }
      }
      function maybeMigrateLocalToBackend(){
        if (!docKey) return Promise.resolve();
        var done = false;
        try { done = localStorage.getItem(migratedKey) === "1"; } catch(e){}
        if (done) return Promise.resolve();
        var localIdx = localLoadIndex();
        if (!localIdx.length) {
          try { localStorage.setItem(migratedKey, "1"); } catch(e){}
          return Promise.resolve();
        }
        var chats = [];
        for (var i = 0; i < localIdx.length; i++) {
          var item = localIdx[i] || {};
          if (!item.id) continue;
          var data = localLoadChatData(item.id);
          if (!data || !Array.isArray(data.messages) || !data.messages.length) continue;
          chats.push({
            id: item.id,
            title: item.title || "",
            sessionId: data.sessionId || "",
            messages: data.messages,
            updatedAt: item.updatedAt ? new Date(item.updatedAt).toISOString() : "",
            createdAt: item.updatedAt ? new Date(item.updatedAt).toISOString() : "",
          });
        }
        if (!chats.length) {
          try { localStorage.setItem(migratedKey, "1"); } catch(e){}
          return Promise.resolve();
        }
        return pmFetch("/api/ai/chats/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId: docKey, chats: chats }),
        }).then(function(r){
          if (r.status === 401 || r.status === 403) { backendUsable = false; return; }
          if (!r.ok) return;
          try { localStorage.setItem(migratedKey, "1"); } catch(e){}
        }).catch(function(){});
      }
      function loadIndexFromBackend(){
        if (!docKey || !backendUsable) return Promise.resolve(false);
        return pmFetch("/api/ai/chats?documentId=" + encodeURIComponent(docKey))
          .then(function(r){
            if (r.status === 401 || r.status === 403) { backendUsable = false; return null; }
            if (!r.ok) return null;
            return r.json();
          })
          .then(function(data){
            if (!data || !Array.isArray(data.chats)) return false;
            chatIndexCache = data.chats.map(function(c){
              return {
                id: c.id,
                title: c.title || "新对话",
                sessionId: c.sessionId || "",
                updatedAt: c.updatedAt ? new Date(c.updatedAt).getTime() : Date.now(),
              };
            });
            indexLoadedFromBackend = true;
            localSaveIndex(chatIndexCache);
            return true;
          })
          .catch(function(){ return false; });
      }
      (function restoreHistory(){
        if (!docKey) return;
        // 步骤 1：先读 localStorage 立即上屏（避免白屏；含 legacy 兼容）
        migrateLegacyIfAny();
        hydrateFromLocal();
        // 步骤 2：把 localStorage 里的历史一次性导入后端（含去重）
        maybeMigrateLocalToBackend()
          .then(function(){ return loadIndexFromBackend(); })
          .then(function(ok){
            if (!ok) return;
            // 步骤 3：后端权威列表加载完成，重新拉一次当前会话以拿到最新消息
            var savedId = "";
            try { savedId = localStorage.getItem(currentKey) || ""; } catch(e){}
            if (!savedId && chatIndexCache.length) savedId = chatIndexCache[0].id;
            if (!savedId) return;
            fetchChatFromBackend(savedId).then(function(data){
              if (!data) return;
              if (currentChatId && currentChatId !== savedId) return;
              if (aiBusy) return;
              applySwitchedChat(savedId, data);
            });
          });
      })();

      newBtn.addEventListener("click", function(){
        startNewChat();
        hideHistPop();
      });

      form.addEventListener("submit", function(ev){
        ev.preventDefault();
        sendMessage();
      });
      input.addEventListener("keydown", function(ev){
        if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
          ev.preventDefault();
          sendMessage();
        }
      });

      function sendMessage(){
        if (aiBusy) return;
        var text = (input.value || "").trim();
        if (!text && !pendingImages.length && !pendingFiles.length) return;
        if (!prdDocumentId) { setStatus("缺少 documentId"); return; }
        if (aiEngine === "llm_api" && !llmConfigured) {
          setStatus("请先在工作台配置 API Token");
          if (tokenHint) tokenHint.hidden = false;
          return;
        }
        // 带图时不改对话模型：服务端先短上下文识图，再用当前模型跑 Agent
        if (aiEngine === "llm_api" && pendingImages.length) {
          setStatus("将先识图，再由当前模型处理…");
        }
        for (var pf = 0; pf < pendingFiles.length; pf++) {
          if (pendingFiles[pf].status !== "ready" || !pendingFiles[pf].id) {
            setStatus("文件还在上传中，请稍候");
            return;
          }
        }
        aiBusy = true;
        sendBtn.disabled = true;
        setStatus("发送中…");
        var userText = text || (pendingImages.length || pendingFiles.length ? "(附件)" : "");
        var userBody = addMessage("user", "你");
        userBody.textContent = userText;
        var userImageUrls = pendingImages.map(function(im){ return im.dataUrl; });
        var userFileSnaps = pendingFiles.map(function(f){ return { name: f.name, size: f.size, mime: f.mime }; });
        if (pendingImages.length) {
          var imgsWrap = document.createElement("div");
          imgsWrap.className = "ai-msg__imgs";
          for (var pi = 0; pi < pendingImages.length; pi++) {
            var im = document.createElement("img");
            im.src = pendingImages[pi].dataUrl;
            imgsWrap.appendChild(im);
          }
          userBody.appendChild(imgsWrap);
        }
        if (pendingFiles.length) renderFilesInto(userBody, userFileSnaps);
        pushHistory("user", userText, userImageUrls, userFileSnaps);
        input.value = "";
        var imagesPayload = pendingImages.map(function(im){
          var d = String(im.dataUrl || "");
          var c = d.indexOf("base64,");
          return { media_type: im.media_type, data: c >= 0 ? d.slice(c + 7) : "" };
        });
        var attachmentIds = pendingFiles.map(function(f){ return f.id; });
        pendingImages = [];
        pendingFiles = [];
        renderThumbs();
        showThinkingBubble("发送中…");
        var assistantBodyRef = { node: null };

        var ctrl = new AbortController();
        aiAbort = ctrl;

        var histPayload = [];
        if (aiEngine === "llm_api" && Array.isArray(historyMessages)) {
          for (var hi = 0; hi < historyMessages.length; hi++) {
            var hm = historyMessages[hi];
            if (!hm || (hm.role !== "user" && hm.role !== "assistant")) continue;
            if (!hm.text) continue;
            histPayload.push({ role: hm.role, text: hm.text });
          }
          // 去掉刚 push 的本轮 user，避免重复
          if (histPayload.length && histPayload[histPayload.length - 1].role === "user") {
            histPayload = histPayload.slice(0, -1);
          }
          if (histPayload.length > 20) histPayload = histPayload.slice(-20);
        }

        var payload = {
          documentId: prdDocumentId,
          message: text,
          sessionId: aiEngine === "claude_cli" ? aiSessionId : "",
          engine: aiEngine,
          model: aiEngine === "llm_api" ? (modelSelect && modelSelect.value ? modelSelect.value : llmModel) : "",
          currentPageFile: (currentPage && currentPage.file) || "",
          currentPageTitle: (currentPage && currentPage.title) || "",
          includePrd: !!(ctxPrd && ctxPrd.checked),
          includePage: !!(ctxPage && ctxPage.checked),
          images: imagesPayload,
          attachments: attachmentIds,
          history: histPayload,
        };

        pmFetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify(payload),
          signal: ctrl.signal,
        }).then(function(res){
          if (!res.ok || !res.body) {
            return res.text().then(function(t){ throw new Error(t || ("HTTP " + res.status)); });
          }
          setStatus("接收中…");
          var reader = res.body.getReader();
          var dec = new TextDecoder();
          var buf = "";
          function pump(){
            return reader.read().then(function(r){
              if (r.done) return;
              noteThinkingActivity();
              buf += dec.decode(r.value, { stream: true });
              var idx;
              while ((idx = buf.indexOf("\\n\\n")) >= 0) {
                var chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
                var lines = chunk.split("\\n");
                var dataStr = "";
                for (var i = 0; i < lines.length; i++) {
                  var ln = lines[i];
                  if (ln.indexOf("data:") === 0) dataStr += ln.slice(5).replace(/^ /, "");
                }
                if (!dataStr) continue;
                var evt; try { evt = JSON.parse(dataStr); } catch(eP){ continue; }
                handleEvent(evt, assistantBodyRef);
              }
              return pump();
            });
          }
          return pump();
        }).then(function(){
          hideThinkingBubble();
          if (assistantBodyRef && assistantBodyRef.node) aiRenderMarkdownNow(assistantBodyRef.node);
          setStatus("就绪");
          reloadIframeIfTouched();
        }).catch(function(e){
          hideThinkingBubble();
          if (e && e.name === "AbortError") { setStatus("已取消"); return; }
          var errMsg = String(e && e.message ? e.message : e);
          var errBody = addMessage("error", "错误");
          errBody.textContent = errMsg;
          pushHistory("error", errMsg);
          setStatus("失败");
        }).finally(function(){
          aiBusy = false;
          sendBtn.disabled = false;
          aiAbort = null;
        });
      }

      function renderAskUserQuestion(node, toolInput){
        var questions = Array.isArray(toolInput && toolInput.questions) ? toolInput.questions : [];
        if (!questions.length) {
          node.textContent = "AskUserQuestion（无问题载荷）";
          return "(空)";
        }
        var state = questions.map(function(q){
          return { multiSelect: !!q.multiSelect, selected: [], options: Array.isArray(q.options) ? q.options : [] };
        });
        var multiQuestion = questions.length > 1;
        var anyMulti = questions.some(function(q){ return q.multiSelect; });
        var needsExplicitSubmit = multiQuestion || anyMulti;
        var done = false;

        questions.forEach(function(q, qi){
          var qBlock = document.createElement("div");
          qBlock.style.cssText = "margin-top:" + (qi ? "12px" : "0") + ";";
          var qText = document.createElement("div");
          qText.style.cssText = "font-weight:600; margin-bottom:6px;";
          qText.textContent = q.question || q.header || ("问题 " + (qi + 1));
          qBlock.appendChild(qText);
          if (q.header && q.question && q.header !== q.question) {
            var qTag = document.createElement("div");
            qTag.style.cssText = "font-size:11px; color:rgba(148,163,184,0.9); margin-bottom:6px;";
            qTag.textContent = q.header;
            qBlock.appendChild(qTag);
          }
          var optsWrap = document.createElement("div");
          optsWrap.style.cssText = "display:flex; flex-direction:column; gap:6px;";
          (state[qi].options).forEach(function(opt, oi){
            var btn = document.createElement("button");
            btn.type = "button";
            btn.style.cssText = "text-align:left; padding:8px 10px; border:1px solid rgba(148,163,184,0.35); background:rgba(148,163,184,0.08); color:inherit; border-radius:6px; cursor:pointer; font-size:13px; line-height:1.4;";
            var optLabel = (opt && opt.label) || "(选项 " + (oi + 1) + ")";
            btn.textContent = (opt && opt.description) ? optLabel + " — " + opt.description : optLabel;
            btn.addEventListener("mouseenter", function(){ if (!btn.disabled) btn.style.background = "rgba(67,56,202,0.15)"; });
            btn.addEventListener("mouseleave", function(){ if (!btn.disabled && state[qi].selected.indexOf(oi) < 0) btn.style.background = "rgba(148,163,184,0.08)"; });
            btn.addEventListener("click", function(){
              if (done) return;
              if (state[qi].multiSelect) {
                var idx = state[qi].selected.indexOf(oi);
                if (idx >= 0) { state[qi].selected.splice(idx, 1); btn.style.background = "rgba(148,163,184,0.08)"; btn.style.borderColor = "rgba(148,163,184,0.35)"; }
                else { state[qi].selected.push(oi); btn.style.background = "rgba(67,56,202,0.35)"; btn.style.borderColor = "rgba(67,56,202,0.8)"; }
              } else {
                state[qi].selected = [oi];
                [].forEach.call(optsWrap.querySelectorAll("button"), function(b){ b.style.background = "rgba(148,163,184,0.08)"; b.style.borderColor = "rgba(148,163,184,0.35)"; });
                btn.style.background = "rgba(67,56,202,0.35)";
                btn.style.borderColor = "rgba(67,56,202,0.8)";
                if (!needsExplicitSubmit) submit();
              }
            });
            optsWrap.appendChild(btn);
          });
          qBlock.appendChild(optsWrap);
          node.appendChild(qBlock);
        });

        if (needsExplicitSubmit) {
          var submitBtn = document.createElement("button");
          submitBtn.type = "button";
          submitBtn.textContent = "提交选择";
          submitBtn.style.cssText = "margin-top:10px; padding:6px 14px; background:#4338ca; color:#fff; border:none; border-radius:6px; cursor:pointer; font-size:13px;";
          submitBtn.addEventListener("click", submit);
          node.appendChild(submitBtn);
        }

        function summaryParts(){
          return questions.map(function(q, qi){
            var labels = state[qi].selected.map(function(oi){
              return (state[qi].options[oi] && state[qi].options[oi].label) || ("选项 " + (oi + 1));
            });
            var head = q.question || q.header || ("问题 " + (qi + 1));
            return head + "：" + (labels.length ? labels.join("、") : "（未选）");
          });
        }

        function submit(){
          if (done) return;
          done = true;
          [].forEach.call(node.querySelectorAll("button"), function(b){
            b.disabled = true; b.style.cursor = "default"; b.style.opacity = "0.75";
          });
          var parts = summaryParts();
          var confirm = document.createElement("div");
          confirm.style.cssText = "margin-top:8px; color:#22c55e; font-size:12px;";
          confirm.textContent = "✓ 已发送：" + parts.join(" ｜ ");
          node.appendChild(confirm);
          var text = questions.length === 1
            ? "[用户选择] " + parts[0]
            : "[用户选择]\\n" + parts.join("\\n");
          var trySend = function(){
            if (aiBusy) { setTimeout(trySend, 200); return; }
            input.value = text;
            sendMessage();
          };
          trySend();
        }

        return summaryParts().map(function(s){ return s.split("：")[0]; }).join(" / ");
      }

      function handleEvent(evt, ref){
        if (!evt || !evt.type) return;
        if (evt.type === "session" && evt.sessionId) { aiSessionId = evt.sessionId; persistHistory(); return; }
        if (evt.type === "status" && evt.msg) {
          setStatus(String(evt.msg));
          showThinkingBubble(String(evt.msg));
          return;
        }
        if (evt.type === "text" && evt.delta) {
          if (!ref.node) {
            hideThinkingBubble();
            ref.node = addMessage("assistant", aiEngine === "llm_api" ? "API 助手" : "Claude");
            pushHistory("assistant", "");
          }
          appendText(ref.node, evt.delta);
          appendHistoryText("assistant", evt.delta);
          return;
        }
        if (evt.type === "tool" && evt.name) {
          if (ref.node) aiRenderMarkdownNow(ref.node);
          hideThinkingBubble();
          if (evt.name === "AskUserQuestion") {
            var askBody = addMessage("tool", "🙋 AI 提问");
            var askSummary = renderAskUserQuestion(askBody, evt.input || {});
            pushHistory("tool", "AI 提问：" + askSummary);
            ref.node = null;
            return;
          }
          var label = evt.name + (evt.input && evt.input.file_path ? "(" + String(evt.input.file_path).split("/").pop() + ")" : "");
          var toolOk = evt.ok !== false;
          var body = addMessage("tool", toolOk ? "🔧 工具调用" : "🔧 工具失败");
          var resultHint = evt.result ? String(evt.result) : "";
          body.textContent = label + (resultHint ? "\\n" + resultHint : "");
          if (!toolOk) body.style.color = "#b91c1c";
          pushHistory("tool", label + (resultHint ? " | " + resultHint.slice(0, 200) : ""));
          // 仅成功写盘后才标记需要刷新预览，避免失败调用造成「已改」错觉
          if (toolOk && (evt.name === "Write" || evt.name === "Edit" || evt.name === "MultiEdit" || evt.name === "NotebookEdit")) {
            iframeNeedsReload = true;
          }
          ref.node = null;
          showThinkingBubble("接收中…");
          return;
        }
        if (evt.type === "done") {
          if (ref.node) aiRenderMarkdownNow(ref.node);
          hideThinkingBubble();
          return;
        }
        if (evt.type === "error") {
          if (ref.node) aiRenderMarkdownNow(ref.node);
          hideThinkingBubble();
          var emsg = evt.msg || "未知错误";
          var eb = addMessage("error", "错误");
          eb.textContent = emsg;
          pushHistory("error", emsg);
          return;
        }
      }
      } catch (eAiPanel) {
        try { console.error("[pm] AI 面板初始化失败，不影响其它功能", eAiPanel); } catch (e0) {}
      }
    })();
  </script>
  <script>
    /* === PM Element Inspector ===
       浮动按钮(右下) → 点开后进入拀取模式 → 在 iframe 内 hover 高亮、click 捕获
       捕获到的: CSS 选择器 / outerHTML / 包围盒 / 关键 computed styles
       一键复制成提示词,粘给 Cursor / Claude 让 AI 改原型
       快捷键: Alt+I 开关 · Esc 退出拀取
    */
    (function(){
      var inspectorOn = false;
      var btn = null, panel = null, lastSnap = null;
      var iframeEl = null, currentMarked = null;

      function getIframe(){ return document.getElementById('prototype-frame'); }

      function esc(s){
        return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
          return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];
        });
      }

      function buildUI(){
        btn = document.createElement('button');
        btn.id = 'pm-inspector-btn';
        btn.className = 'pm-inspector-btn';
        btn.type = 'button';
        btn.title = '拀取元素 (Alt+I)';
        btn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-8-8 18-2-8z"/></svg>' +
          '<span>拀取元素</span>';
        btn.addEventListener('click', toggle);
        // 优先挂到工具栏 AI 助手按钮前面;AI 按钮不存在时（如子账号无 AI 权限）退而挂到工具栏末尾;
        // 都拿不到工具栏才降级到 body 浮动。
        var aiBtn = document.getElementById('ai-toggle');
        var toolbar = document.querySelector('.toolbar');
        if (aiBtn && aiBtn.parentNode){
          aiBtn.parentNode.insertBefore(btn, aiBtn);
        } else if (toolbar){
          toolbar.appendChild(btn);
        } else {
          btn.style.position = 'fixed';
          btn.style.top = '12px';
          btn.style.right = '24px';
          btn.style.zIndex = '9999';
          document.body.appendChild(btn);
        }

        panel = document.createElement('div');
        panel.id = 'pm-inspector-panel';
        panel.className = 'pm-inspector-panel';
        panel.hidden = true;
        panel.innerHTML =
          '<div class="pm-inspector-panel__head">' +
            '<strong>拀取的元素</strong>' +
            '<button class="pm-inspector-panel__close" type="button" title="关闭">×</button>' +
          '</div>' +
          '<div class="pm-inspector-panel__body"></div>' +
          '<div class="pm-inspector-panel__foot">' +
            '<button type="button" data-action="continue">继续拀取</button>' +
            '<button type="button" data-action="copy">复制提示词</button>' +
          '</div>';
        document.body.appendChild(panel);

        panel.querySelector('.pm-inspector-panel__close').addEventListener('click', closePanel);
        panel.querySelector('[data-action="copy"]').addEventListener('click', copyPrompt);
        panel.querySelector('[data-action="continue"]').addEventListener('click', function(){
          closePanel();
          if (!inspectorOn) toggle();
        });
      }

      function toggle(){
        stopAnnoElementPick();
        if (commentUI) commentUI.cancelPick();
        inspectorOn = !inspectorOn;
        if (btn) btn.classList.toggle('is-on', inspectorOn);
        if (inspectorOn) attach();
        else detach();
      }

      function attach(){
        iframeEl = getIframe();
        if (!iframeEl){
          showToast('未找到原型 iframe,请先在左侧选一个原型页面');
          inspectorOn = false;
          if (btn) btn.classList.remove('is-on');
          return;
        }
        attachToDoc();
        iframeEl.addEventListener('load', attachToDoc);
      }

      function detach(){
        if (iframeEl){
          iframeEl.removeEventListener('load', attachToDoc);
          cleanupDoc();
        }
      }

      function attachToDoc(){
        try {
          var doc = iframeEl.contentDocument;
          if (!doc || !doc.body) return;
          ensureMarkerStyles(doc);
          doc.body.classList.add('pm-inspector-active');
          doc.addEventListener('mouseover', onHoverEnter, true);
          doc.addEventListener('mouseout', onHoverLeave, true);
          doc.addEventListener('click', onClickCapture, true);
          doc.addEventListener('keydown', onIframeKey, true);
        } catch (e){
          showToast('iframe 无法注入(可能跨域)');
        }
      }

      function cleanupDoc(){
        try {
          var doc = iframeEl && iframeEl.contentDocument;
          if (!doc || !doc.body) return;
          doc.body.classList.remove('pm-inspector-active');
          doc.removeEventListener('mouseover', onHoverEnter, true);
          doc.removeEventListener('mouseout', onHoverLeave, true);
          doc.removeEventListener('click', onClickCapture, true);
          doc.removeEventListener('keydown', onIframeKey, true);
          unmark(doc);
        } catch (e){}
      }

      function ensureMarkerStyles(doc){
        if (doc.getElementById('pm-inspector-style')) return;
        var s = doc.createElement('style');
        s.id = 'pm-inspector-style';
        s.textContent =
          'body.pm-inspector-active,body.pm-inspector-active *{cursor:crosshair !important;}' +
          '.pm-inspector-mark{outline:2px solid #4f46e5 !important;outline-offset:1px;background-color:rgba(79,70,229,0.08) !important;}';
        (doc.head || doc.documentElement).appendChild(s);
      }

      function onHoverEnter(e){
        var t = e.target;
        if (!t || t.nodeType !== 1) return;
        if (currentMarked && currentMarked !== t) currentMarked.classList.remove('pm-inspector-mark');
        currentMarked = t;
        if (t.classList) t.classList.add('pm-inspector-mark');
      }

      function onHoverLeave(e){
        if (currentMarked && currentMarked === e.target){
          currentMarked.classList.remove('pm-inspector-mark');
          currentMarked = null;
        }
      }

      function unmark(doc){
        var marked = doc.querySelectorAll('.pm-inspector-mark');
        for (var i = 0; i < marked.length; i++) marked[i].classList.remove('pm-inspector-mark');
        currentMarked = null;
      }

      function onClickCapture(e){
        if (!inspectorOn) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation && e.stopImmediatePropagation();
        captureElement(e.target);
        inspectorOn = false;
        if (btn) btn.classList.remove('is-on');
        cleanupDoc();
      }

      function onIframeKey(e){
        if (e.key === 'Escape' && inspectorOn){
          e.preventDefault();
          toggle();
        }
      }

      function captureElement(el){
        if (!el || el.nodeType !== 1) return;
        var doc = iframeEl.contentDocument;
        var win = iframeEl.contentWindow;
        var rect = el.getBoundingClientRect();
        var snap = {
          tag: el.tagName ? el.tagName.toLowerCase() : '',
          selector: computeSelector(el),
          outerHtml: truncateHtml(el.outerHTML, 500),
          box: {
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            x: Math.round(rect.left),
            y: Math.round(rect.top),
          },
          styles: pickStyles(win.getComputedStyle(el)),
          pageUrl: (doc.location && doc.location.pathname) || '',
          text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 120),
        };
        lastSnap = snap;
        showPanel(snap);
      }

      function computeSelector(el){
        if (!el) return '';
        var doc = el.ownerDocument;
        if (el.id && doc.querySelectorAll('#' + cssEsc(el.id)).length === 1) return '#' + el.id;
        var path = [], cur = el, depth = 0;
        while (cur && cur.nodeType === 1 && cur.tagName && cur.tagName.toLowerCase() !== 'html' && depth < 6){
          var seg = cur.tagName.toLowerCase();
          var cls = [];
          if (cur.classList){
            for (var i = 0; i < cur.classList.length && cls.length < 2; i++){
              var c = cur.classList[i];
              if (c.indexOf('pm-inspector-') === 0) continue;
              if (/^[a-zA-Z_][\\w-]*$/.test(c)) cls.push(c);
            }
          }
          if (cls.length){
            seg += '.' + cls.join('.');
          } else {
            var n = 1, sib = cur;
            while ((sib = sib.previousElementSibling)){
              if (sib.tagName === cur.tagName) n++;
            }
            if (n > 1 || (cur.nextElementSibling && cur.nextElementSibling.tagName === cur.tagName)){
              seg += ':nth-of-type(' + n + ')';
            }
          }
          path.unshift(seg);
          if (cur.id){
            path[0] = '#' + cur.id + ' ' + path[0];
            break;
          }
          cur = cur.parentElement;
          depth++;
        }
        return path.join(' > ');
      }

      function cssEsc(s){
        return String(s).replace(/[^\\w-]/g, '\\\\$&');
      }

      function truncateHtml(html, max){
        var s = String(html || '').replace(/\\s+/g, ' ').trim();
        return s.length > max ? s.slice(0, max) + '...' : s;
      }

      function pickStyles(cs){
        var keys = [
          'display','position','width','height',
          'margin','padding','border-radius',
          'color','background-color','background-image',
          'font-family','font-size','font-weight','line-height',
          'border','box-shadow','opacity',
          'flex-direction','justify-content','align-items','gap'
        ];
        var out = {};
        for (var i = 0; i < keys.length; i++){
          var k = keys[i], v = cs.getPropertyValue(k);
          if (!v) continue;
          var skip = v === 'auto' || v === 'none' || v === '0px' || v === 'normal' ||
                     v === 'rgba(0, 0, 0, 0)' || v === 'rgb(0, 0, 0)' && k === 'color';
          if (!skip) out[k] = v;
        }
        return out;
      }

      function showPanel(snap){
        var body = panel.querySelector('.pm-inspector-panel__body');
        var stylesRows = '';
        var styleKeys = Object.keys(snap.styles);
        for (var i = 0; i < styleKeys.length; i++){
          var k = styleKeys[i];
          stylesRows += '<div class="pm-inspector-style-row"><b>' + esc(k) + '</b>: <span>' + esc(snap.styles[k]) + '</span></div>';
        }
        var parts = [
          '<div class="pm-inspector-row"><label>标签</label><code>&lt;' + esc(snap.tag) + '&gt;</code></div>',
          '<div class="pm-inspector-row"><label>页面</label><code>' + esc(snap.pageUrl) + '</code></div>',
          '<div class="pm-inspector-row"><label>选择器</label><code class="is-block">' + esc(snap.selector) + '</code></div>',
          '<div class="pm-inspector-row"><label>盒子</label><code>' + snap.box.width + ' × ' + snap.box.height + 'px @ (' + snap.box.x + ',' + snap.box.y + ')</code></div>'
        ];
        if (snap.text) parts.push('<div class="pm-inspector-row"><label>文本</label><code class="is-block">' + esc(snap.text) + '</code></div>');
        parts.push('<div class="pm-inspector-row"><label>HTML</label><pre>' + esc(snap.outerHtml) + '</pre></div>');
        if (stylesRows) parts.push('<div class="pm-inspector-row"><label>样式</label><div class="pm-inspector-styles">' + stylesRows + '</div></div>');
        body.innerHTML = parts.join('');
        panel.hidden = false;
      }

      function closePanel(){ panel.hidden = true; }

      function copyPrompt(){
        if (!lastSnap) return;
        var s = lastSnap;
        var styleLines = Object.keys(s.styles).map(function(k){
          return '  ' + k + ': ' + s.styles[k];
        }).join('\\n');
        var lines = [
          '请帮我修改原型中的这个元素,告诉我应该改哪段 HTML / CSS:',
          '',
          '【元素位置】',
          '所在页面: ' + s.pageUrl,
          'CSS 选择器: ' + s.selector,
          '标签: <' + s.tag + '>',
          '盒子尺寸: ' + s.box.width + ' × ' + s.box.height + 'px',
        ];
        if (s.text) lines.push('元素文本: ' + s.text);
        lines.push('', '【HTML 片段】', s.outerHtml);
        if (styleLines) lines.push('', '【当前 computed style】', styleLines);
        lines.push('', '【期望的修改】', '<在这里描述你想怎么改>');
        var text = lines.join('\\n');
        copyToClipboard(text).then(function(){
          showToast('已复制提示词到剪贴板');
        }, function(){
          showToast('复制失败,请手动选择文本');
        });
      }

      function copyToClipboard(text){
        if (navigator.clipboard && navigator.clipboard.writeText){
          return navigator.clipboard.writeText(text);
        }
        return new Promise(function(resolve, reject){
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.select();
          var ok = false;
          try { ok = document.execCommand('copy'); } catch (e){}
          document.body.removeChild(ta);
          ok ? resolve() : reject();
        });
      }

      function showToast(msg){
        var t = document.createElement('div');
        t.className = 'pm-inspector-toast';
        t.textContent = msg;
        document.body.appendChild(t);
        requestAnimationFrame(function(){ t.classList.add('is-show'); });
        setTimeout(function(){
          t.classList.remove('is-show');
          setTimeout(function(){ t.remove(); }, 220);
        }, 2200);
      }

      function boot(){
        // 只读分享模式下不加载「抓取元素」检查器
        if (typeof __PM_SHARE_MODE !== "undefined" && __PM_SHARE_MODE) return;
        if (!document.body){ setTimeout(boot, 30); return; }
        buildUI();
        document.addEventListener('keydown', function(e){
          if (e.altKey && (e.key === 'i' || e.key === 'I')){
            e.preventDefault();
            toggle();
          }
        });
      }

      if (document.readyState === 'loading'){
        document.addEventListener('DOMContentLoaded', boot);
      } else {
        boot();
      }
    })();
  </script>
  <script>
    /* === 只读分享链接（仅主账号、非分享页可见） === */
    (function(){
      if (typeof __PM_SHARE_MODE !== "undefined" && __PM_SHARE_MODE) return;
      // 仅主账号（无受限权限清单）可生成分享链接
      if (typeof __PM_VIEWER_GRANTED !== "undefined" && __PM_VIEWER_GRANTED !== null) return;
      var btn = document.getElementById("share-toggle");
      if (!btn) return;
      btn.style.display = "";

      var pop = null, urlInput = null, msgEl = null, btnsWrap = null;
      var shareEnabled = false, shareUrl = "", loaded = false, busy = false;

      function setMsg(t){ if (msgEl) msgEl.textContent = t || ""; }

      function renderState(){
        if (!pop) return;
        if (shareEnabled && shareUrl){
          urlInput.value = shareUrl;
          urlInput.parentNode.style.display = "";
          btnsWrap.innerHTML =
            '<button type="button" data-act="copy">复制链接</button>' +
            '<button type="button" data-act="revoke">撤销链接</button>';
        } else {
          urlInput.value = "";
          urlInput.parentNode.style.display = "none";
          btnsWrap.innerHTML =
            '<button type="button" data-act="enable">生成只读链接</button>';
        }
        wireActs();
      }

      function api(method, body){
        var opts = { method: method, headers: { Accept: "application/json" } };
        if (body){ opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
        var url = "/api/prd/prototype-share" + (method === "GET" ? ("?documentId=" + encodeURIComponent(prdDocumentId)) : "");
        return pmFetch(url, opts).then(function(r){
          return r.json().catch(function(){ return {}; }).then(function(j){
            if (!r.ok) throw new Error((j && j.error) || ("HTTP " + r.status));
            return (j && j.data) || {};
          });
        });
      }

      function load(){
        if (loaded) return Promise.resolve();
        setMsg("加载中…");
        return api("GET").then(function(d){
          shareEnabled = !!d.enabled; shareUrl = d.url || ""; loaded = true;
          setMsg(""); renderState();
        }).catch(function(e){ setMsg("加载失败：" + (e.message || e)); });
      }

      function doEnable(){
        if (busy) return; busy = true; setMsg("生成中…");
        api("POST", { documentId: prdDocumentId, action: "enable" }).then(function(d){
          shareEnabled = !!d.enabled; shareUrl = d.url || ""; busy = false;
          setMsg("已生成，任何人凭此链接可只读查看"); renderState();
        }).catch(function(e){ busy = false; setMsg("生成失败：" + (e.message || e)); });
      }

      function doRevoke(){
        if (busy) return;
        if (!window.confirm("撤销后旧链接立即失效，确定撤销？")) return;
        busy = true; setMsg("撤销中…");
        api("POST", { documentId: prdDocumentId, action: "revoke" }).then(function(){
          shareEnabled = false; shareUrl = ""; busy = false;
          setMsg("已撤销，旧链接已失效"); renderState();
        }).catch(function(e){ busy = false; setMsg("撤销失败：" + (e.message || e)); });
      }

      function doCopy(){
        if (!shareUrl) return;
        var done = function(){ setMsg("已复制到剪贴板"); };
        if (navigator.clipboard && navigator.clipboard.writeText){
          navigator.clipboard.writeText(shareUrl).then(done).catch(function(){
            urlInput.select(); try { document.execCommand("copy"); done(); } catch(e){ setMsg("复制失败，请手动复制"); }
          });
        } else {
          urlInput.select(); try { document.execCommand("copy"); done(); } catch(e){ setMsg("复制失败，请手动复制"); }
        }
      }

      function wireActs(){
        var b;
        if ((b = btnsWrap.querySelector('[data-act="enable"]'))) b.onclick = doEnable;
        if ((b = btnsWrap.querySelector('[data-act="copy"]'))) b.onclick = doCopy;
        if ((b = btnsWrap.querySelector('[data-act="revoke"]'))) b.onclick = doRevoke;
      }

      function buildPop(){
        pop = document.createElement("div");
        pop.className = "share-pop";
        pop.hidden = true;
        pop.innerHTML =
          '<h3>只读分享链接</h3>' +
          '<p class="share-desc">任何人凭此链接无需登录即可<strong>只读</strong>查看本原型与 PRD、批注；不含抓取元素、AI 助手、评论与任何编辑操作。撤销后旧链接立即失效。</p>' +
          '<div class="share-pop__row"><input type="text" readonly /></div>' +
          '<div class="share-pop__btns"></div>' +
          '<div class="share-pop__msg"></div>';
        document.body.appendChild(pop);
        urlInput = pop.querySelector("input");
        btnsWrap = pop.querySelector(".share-pop__btns");
        msgEl = pop.querySelector(".share-pop__msg");
        document.addEventListener("click", function(e){
          if (pop.hidden) return;
          if (pop.contains(e.target) || e.target === btn) return;
          pop.hidden = true;
        });
      }

      btn.addEventListener("click", function(){
        if (!pop) buildPop();
        if (pop.hidden){
          pop.hidden = false;
          renderState();
          load();
        } else {
          pop.hidden = true;
        }
      });
    })();
  </script>
</body>
</html>
`;
}

function syncPrdDocuments(workspace, customerShortId) {
  var sid = String(customerShortId || "");
  var customerPrdRoot = sid ? path.join(PRD_ROOT, sid) : PRD_ROOT;
  var documents = (workspace && workspace.documents) || [];
  var lineNames = productLineNameMap((workspace && workspace.productLines) || []);
  var iterNames = iterationNameMap((workspace && workspace.iterations) || []);
  fs.mkdirSync(customerPrdRoot, { recursive: true });

  // 索引: 按 D-short_id 和 UUID id8 两种方式认领老目录
  var docsBySid = {}; // D5 -> doc
  var docsById8 = {}; // id8 -> doc (兜底)
  documents.forEach(function (doc) {
    if (!doc) return;
    var sidN = Number(doc.short_id);
    if (sidN > 0) docsBySid[String(sidN)] = doc;
    var id8 = prdDocShortId(doc.id);
    if (id8) docsById8[id8] = doc;
  });

  // 第一步: 扫盘, 按目标 short_id 认领老目录并改名到 D{n}
  var existingEntries = [];
  try { existingEntries = fs.readdirSync(customerPrdRoot, { withFileTypes: true }); } catch (e) {}
  existingEntries.forEach(function (entry) {
    if (!entry.isDirectory()) return;
    var name = entry.name;
    var dMatch = name.match(/^D(\d+)$/);
    if (dMatch) return; // 已经是 D{n} 格式, 不动
    // 尝试用 UUID id8 后缀认领
    var id8Match = name.match(/-([0-9a-f]{8})$/i);
    var owner = id8Match ? docsById8[id8Match[1].toLowerCase()] : null;
    if (!owner) {
      // 还可能是更老的纯 title 格式: 用 title 匹配
      documents.forEach(function (doc) {
        if (owner) return;
        if (safePrdName(doc.title) === name) owner = doc;
      });
    }
    if (!owner) return; // 留给清理步骤处理
    var ownerSid = Number(owner.short_id);
    if (!(ownerSid > 0)) return;
    var wantName = prdDocFolderName(ownerSid);
    if (wantName === name) return;
    var fromPath = path.join(customerPrdRoot, name);
    var toPath = path.join(customerPrdRoot, wantName);
    if (fs.existsSync(toPath)) return; // 目标已存在, 避免覆盖
    try {
      fs.renameSync(fromPath, toPath);
      console.log("[prd-sync] " + name + " -> " + wantName + " (doc " + owner.id + ")");
    } catch (eRen) {
      console.warn("[prd-sync] 重命名失败 " + name + " -> " + wantName + ":", eRen && eRen.message);
    }
  });

  // 第二步: 逐文档建/补文件
  var activeFolders = {};
  documents.forEach(function (doc) {
    var sidN = Number(doc && doc.short_id);
    if (!(sidN > 0)) return; // 没 short_id 的暂不处理 (理论上 backfill 已补齐)
    var folderName = prdDocFolderName(sidN);
    activeFolders[folderName] = true;
    var folder = path.join(customerPrdRoot, folderName);
    var backgroundFile = path.join(folder, "需求背景.md");
    var requirementFile = path.join(folder, "需求文档.md");
    var prototypeFolder = path.join(folder, "原型示例");
    fs.mkdirSync(prototypeFolder, { recursive: true });
    fs.writeFileSync(backgroundFile, renderRequirementBackground(doc, lineNames), "utf8");
    if (!fs.existsSync(requirementFile)) {
      fs.writeFileSync(requirementFile, renderRequirementDoc(doc, lineNames, iterNames), "utf8");
    }
    var prototypePagesSnapshot = listMergedPrototypePages(prototypeFolder);
    fs.writeFileSync(
      path.join(prototypeFolder, "__prototype_pages.json"),
      JSON.stringify(prototypePagesSnapshot),
      "utf8"
    );
    patchRequirementDocWithScannedPrototypes(requirementFile, prototypePagesSnapshot);
  });

  if (!documents.length) {
    return;
  }

  // 第三步: 清理孤儿目录。D{n} 在 active 内的保留; 其余 (老格式或对不上 sid) 一律删
  try { existingEntries = fs.readdirSync(customerPrdRoot, { withFileTypes: true }); } catch (e2) { existingEntries = []; }
  existingEntries.forEach(function (entry) {
    if (!entry.isDirectory()) return;
    if (activeFolders[entry.name]) return;
    fs.rmSync(path.join(customerPrdRoot, entry.name), { recursive: true, force: true });
  });
}

async function ensureSchema() {
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS product_lines (id VARCHAR(36) PRIMARY KEY, name VARCHAR(255) NOT NULL, code VARCHAR(255) NOT NULL DEFAULT '', created_at VARCHAR(30) NOT NULL, sort_index INT NOT NULL DEFAULT 0, sort_value INT NOT NULL DEFAULT 0)"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS iterations (id VARCHAR(36) PRIMARY KEY, name VARCHAR(255) NOT NULL, note TEXT NOT NULL, created_at VARCHAR(30) NOT NULL, sort_index INT NOT NULL DEFAULT 0, sort_value INT NOT NULL DEFAULT 0, status VARCHAR(50) NOT NULL DEFAULT '规划中')"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS documents (id VARCHAR(36) PRIMARY KEY, iteration_id VARCHAR(36) NOT NULL, product_line_id VARCHAR(36) NOT NULL, product_line_ids TEXT NOT NULL, pool_item_id VARCHAR(36) NOT NULL DEFAULT '', pool_item_ids TEXT NOT NULL, title VARCHAR(255) NOT NULL, body_md LONGTEXT NOT NULL, background_md LONGTEXT NOT NULL, status VARCHAR(50) NOT NULL DEFAULT '草稿', updated_at VARCHAR(30) NOT NULL)"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS requirement_pool (id VARCHAR(36) PRIMARY KEY, status VARCHAR(50) NOT NULL DEFAULT '', remark TEXT NOT NULL, requester VARCHAR(255) NOT NULL DEFAULT '', business VARCHAR(255) NOT NULL DEFAULT '', type VARCHAR(100) NOT NULL DEFAULT '', summary VARCHAR(500) NOT NULL DEFAULT '', detail TEXT NOT NULL, submitted_at VARCHAR(30) NOT NULL DEFAULT '', expected_launch_at VARCHAR(30) NOT NULL DEFAULT '', customized VARCHAR(255) NOT NULL DEFAULT '', mrd TEXT NOT NULL, value_note TEXT NOT NULL, cost_estimate VARCHAR(255) NOT NULL DEFAULT '', roi VARCHAR(255) NOT NULL DEFAULT '', priority VARCHAR(50) NOT NULL DEFAULT '', iteration_version VARCHAR(255) NOT NULL DEFAULT '', product_owner VARCHAR(255) NOT NULL DEFAULT '', prd_done_at VARCHAR(30) NOT NULL DEFAULT '', launched_at VARCHAR(30) NOT NULL DEFAULT '', internal_review TEXT NOT NULL, prd_url TEXT NOT NULL, tapd_url TEXT NOT NULL, ui_involved VARCHAR(50) NOT NULL DEFAULT '', extra_remark TEXT NOT NULL, created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL)"
  );
  await pool.execute("CREATE TABLE IF NOT EXISTS app_settings (k VARCHAR(255) PRIMARY KEY, v TEXT)");
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS prototype_comments (id VARCHAR(36) PRIMARY KEY, document_id VARCHAR(36) NOT NULL, page_file VARCHAR(255) NOT NULL DEFAULT '', parent_id VARCHAR(36) NOT NULL DEFAULT '', author VARCHAR(100) NOT NULL DEFAULT '', content TEXT NOT NULL, created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL, creator_member_id VARCHAR(36) NOT NULL DEFAULT '')"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS doc_subscribers (id VARCHAR(36) PRIMARY KEY, document_id VARCHAR(36) NOT NULL, user_id VARCHAR(100) NOT NULL, nickname VARCHAR(100) NOT NULL DEFAULT '', created_at VARCHAR(30) NOT NULL, notify_types VARCHAR(60) NOT NULL DEFAULT 'prd,prototype,annotation')"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS doc_attachments (id VARCHAR(36) PRIMARY KEY, document_id VARCHAR(36) NOT NULL, customer_id VARCHAR(36) NOT NULL DEFAULT '', kind VARCHAR(10) NOT NULL DEFAULT 'file', name VARCHAR(500) NOT NULL DEFAULT '', url TEXT NOT NULL, original_name VARCHAR(500) NOT NULL DEFAULT '', mime VARCHAR(255) NOT NULL DEFAULT '', size_bytes BIGINT NOT NULL DEFAULT 0, storage_path TEXT NOT NULL, sort_index INT NOT NULL DEFAULT 0, created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL, INDEX idx_doc_attach_doc (document_id))"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS doc_webhooks (document_id VARCHAR(36) PRIMARY KEY, webhook_url VARCHAR(512) NOT NULL DEFAULT '', customer_id VARCHAR(36) NOT NULL DEFAULT '', updated_at VARCHAR(30) NOT NULL DEFAULT '')"
  );
  // 原型只读分享：每个文档一行。share_id 为可轮换的随机串，撤销时轮换即令旧链接失效。
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS doc_shares (document_id VARCHAR(36) PRIMARY KEY, customer_id VARCHAR(36) NOT NULL DEFAULT '', share_id VARCHAR(64) NOT NULL DEFAULT '', enabled TINYINT NOT NULL DEFAULT 0, created_at VARCHAR(30) NOT NULL DEFAULT '', updated_at VARCHAR(30) NOT NULL DEFAULT '')"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS customers (id VARCHAR(36) PRIMARY KEY, account VARCHAR(255) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, name VARCHAR(255) NOT NULL DEFAULT '', role VARCHAR(50) NOT NULL DEFAULT 'user', status VARCHAR(50) NOT NULL DEFAULT 'active', created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL)"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS users (id VARCHAR(36) PRIMARY KEY, username VARCHAR(255) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, name VARCHAR(255) NOT NULL DEFAULT '', role VARCHAR(50) NOT NULL DEFAULT 'admin', status VARCHAR(50) NOT NULL DEFAULT 'active', created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL)"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS knowledge_bases (id VARCHAR(36) PRIMARY KEY, name VARCHAR(255) NOT NULL, description TEXT NOT NULL, product_line_ids TEXT NOT NULL, customer_id VARCHAR(36) NOT NULL DEFAULT '', created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL)"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS knowledge_files (id VARCHAR(36) PRIMARY KEY, knowledge_base_id VARCHAR(36) NOT NULL, original_name VARCHAR(500) NOT NULL, mime VARCHAR(255) NOT NULL DEFAULT '', size_bytes BIGINT NOT NULL DEFAULT 0, storage_kind VARCHAR(20) NOT NULL DEFAULT 'managed', storage_path TEXT NOT NULL, customer_id VARCHAR(36) NOT NULL DEFAULT '', created_at VARCHAR(30) NOT NULL)"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS knowledge_kb_health (kb_id VARCHAR(36) PRIMARY KEY, customer_id VARCHAR(36) NOT NULL DEFAULT '', baseline_file VARCHAR(255) NOT NULL DEFAULT '', total INT NOT NULL DEFAULT 0, registered INT NOT NULL DEFAULT 0, orphan INT NOT NULL DEFAULT 0, skipped INT NOT NULL DEFAULT 0, orphan_sample MEDIUMTEXT NOT NULL, computed_at VARCHAR(30) NOT NULL, dirty TINYINT NOT NULL DEFAULT 0)"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS ai_chats (id VARCHAR(36) PRIMARY KEY, member_id VARCHAR(36) NOT NULL, customer_id VARCHAR(36) NOT NULL DEFAULT '', document_id VARCHAR(36) NOT NULL, title VARCHAR(255) NOT NULL DEFAULT '新对话', session_id VARCHAR(64) NOT NULL DEFAULT '', created_at VARCHAR(30) NOT NULL, updated_at VARCHAR(30) NOT NULL, INDEX idx_ai_chats_member_doc (member_id, document_id, updated_at))"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS ai_chat_messages (id BIGINT AUTO_INCREMENT PRIMARY KEY, chat_id VARCHAR(36) NOT NULL, seq INT NOT NULL, role VARCHAR(16) NOT NULL, text MEDIUMTEXT NOT NULL, images MEDIUMTEXT NOT NULL, files MEDIUMTEXT NOT NULL, created_at VARCHAR(30) NOT NULL, INDEX idx_ai_msgs_chat_seq (chat_id, seq))"
  );
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS prd_revisions (id VARCHAR(36) PRIMARY KEY, customer_id VARCHAR(36) NOT NULL DEFAULT '', document_id VARCHAR(36) NOT NULL, member_id VARCHAR(36) NOT NULL DEFAULT '', member_name VARCHAR(255) NOT NULL DEFAULT '', kind VARCHAR(16) NOT NULL DEFAULT 'auto', note VARCHAR(500) NOT NULL DEFAULT '', body_md LONGTEXT NOT NULL, content_hash VARCHAR(64) NOT NULL DEFAULT '', byte_size INT NOT NULL DEFAULT 0, created_at VARCHAR(30) NOT NULL, INDEX idx_prd_rev_doc_time (document_id, created_at))"
  );
}

/** 多租户：为 customers 表添加 short_id 自增列 */
async function migrateCustomerShortId() {
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN short_id INT NOT NULL AUTO_INCREMENT UNIQUE");
  } catch (e) {}
}

/** 为 short_id 为空或 0 的客户按注册顺序补齐唯一短 ID */
async function backfillCustomerShortIds() {
  try {
    var [cols] = await pool.execute("SHOW COLUMNS FROM customers LIKE 'short_id'");
    if (!cols.length) return;
    var [rows] = await pool.execute(
      "SELECT id, short_id FROM customers ORDER BY created_at ASC"
    );
    var used = {};
    var maxSid = 0;
    for (var i = 0; i < rows.length; i++) {
      var existing = rows[i].short_id;
      if (existing != null && Number(existing) > 0) {
        var n = Number(existing);
        used[n] = true;
        if (n > maxSid) maxSid = n;
      }
    }
    for (var j = 0; j < rows.length; j++) {
      var r = rows[j];
      if (r.short_id != null && Number(r.short_id) > 0) continue;
      maxSid += 1;
      while (used[maxSid]) maxSid += 1;
      used[maxSid] = true;
      await pool.execute("UPDATE customers SET short_id = ? WHERE id = ?", [maxSid, r.id]);
      __idToShortCache[r.id] = String(maxSid);
      __shortIdCache[String(maxSid)] = r.id;
    }
  } catch (e) {
    console.warn("[customers] backfill short_id:", e && e.message ? e.message : e);
  }
}

/** documents.short_id：稳定不变的整数 ID,用于文件夹命名(D1/D2..),不可改 */
async function migrateDocumentShortId() {
  try {
    await pool.execute("ALTER TABLE documents ADD COLUMN short_id INT NOT NULL DEFAULT 0");
  } catch (e) {}
  try {
    await pool.execute("CREATE INDEX idx_documents_short_id ON documents (short_id)");
  } catch (e) {}
}

/** 给 short_id 为 0 的旧 doc 按 updated_at 顺序补齐唯一 short_id (全局唯一) */
async function backfillDocumentShortIds() {
  try {
    var [cols] = await pool.execute("SHOW COLUMNS FROM documents LIKE 'short_id'");
    if (!cols.length) return;
    var [rows] = await pool.execute("SELECT id, short_id FROM documents ORDER BY updated_at ASC, id ASC");
    var used = {};
    var maxSid = 0;
    for (var i = 0; i < rows.length; i++) {
      var existing = rows[i].short_id;
      if (existing != null && Number(existing) > 0) {
        var n = Number(existing);
        used[n] = true;
        if (n > maxSid) maxSid = n;
      }
    }
    for (var j = 0; j < rows.length; j++) {
      var r = rows[j];
      if (r.short_id != null && Number(r.short_id) > 0) continue;
      maxSid += 1;
      while (used[maxSid]) maxSid += 1;
      used[maxSid] = true;
      await pool.execute("UPDATE documents SET short_id = ? WHERE id = ?", [maxSid, r.id]);
    }
  } catch (e) {
    console.warn("[documents] backfill short_id:", e && e.message ? e.message : e);
  }
}

/**
 * 自愈: 修复同租户内 documents.short_id 重复(历史并发竞态遗留)。
 * 保留最老的一篇(updated_at asc, 即原始拥有者, 其磁盘目录已有内容), 其余重排为租户内 max+1,
 * 再用真实 syncPrdDocuments 为受影响租户重建/补齐 PRD 目录。每次启动都跑(冲突清零后自然空转)。
 */
async function healDuplicateDocShortIds() {
  try {
    var [dups] = await pool.execute(
      "SELECT customer_id, short_id FROM documents WHERE short_id > 0 GROUP BY customer_id, short_id HAVING COUNT(*) > 1"
    );
    if (!dups.length) return;
    var affected = {};
    for (var i = 0; i < dups.length; i++) {
      var cid = String(dups[i].customer_id || "");
      var sid = Number(dups[i].short_id);
      var [grp] = await pool.execute(
        "SELECT id, updated_at FROM documents WHERE customer_id = ? AND short_id = ? ORDER BY updated_at ASC, id ASC",
        [cid, sid]
      );
      var [mx] = await pool.execute("SELECT MAX(short_id) AS m FROM documents WHERE customer_id = ?", [cid]);
      var nextSid = ((mx[0] && Number(mx[0].m)) || 0) + 1;
      for (var j = 1; j < grp.length; j++) {
        await pool.execute("UPDATE documents SET short_id = ? WHERE id = ?", [nextSid, grp[j].id]);
        console.warn("[heal] 文档 " + grp[j].id + " short_id 冲突 " + sid + " -> " + nextSid + "(租户 " + cid + ")");
        nextSid += 1;
      }
      affected[cid] = true;
    }
    for (var c in affected) {
      try {
        var sidForSync = c ? await getCustomerShortId(c) : "";
        syncPrdDocuments(await readWorkspace(c), sidForSync);
      } catch (eSync) {
        console.warn("[heal] 重建 PRD 目录失败(租户 " + c + "):", eSync && eSync.message ? eSync.message : eSync);
      }
    }
  } catch (e) {
    console.warn("[heal] healDuplicateDocShortIds:", e && e.message ? e.message : e);
  }
}

/**
 * 一次性迁移: 把 short_id 改为"租户内独立从 1 开始", 并把对应的 D{n} 目录改名。
 * 标志位 app_settings.k='prd_docs_renumbered_per_tenant' 防止重复执行。
 */
async function renumberDocShortIdPerTenant() {
  // 防重: 已经做过就跳过 (app_settings 通用)
  try {
    var [flagRows] = await pool.execute(
      "SELECT v FROM app_settings WHERE k = 'prd_docs_renumbered_per_tenant' LIMIT 1"
    );
    if (flagRows.length && flagRows[0].v === "1") return;
  } catch (eF) {}

  var [docs] = await pool.execute(
    "SELECT id, customer_id, short_id, title, updated_at FROM documents WHERE short_id > 0 ORDER BY customer_id ASC, short_id ASC, updated_at ASC, id ASC"
  );
  if (!docs.length) {
    try { await pool.execute("INSERT INTO app_settings (k, v, customer_id) VALUES ('prd_docs_renumbered_per_tenant', '1', '')"); } catch (eI) {}
    return;
  }
  // 分租户聚合
  var byTenant = {};
  docs.forEach(function (d) {
    var c = String(d.customer_id || "");
    (byTenant[c] = byTenant[c] || []).push(d);
  });
  var sidCache = {};
  async function tenantSid(cid) {
    if (cid in sidCache) return sidCache[cid];
    sidCache[cid] = cid ? await getCustomerShortId(cid) : "";
    return sidCache[cid];
  }
  var renamed = 0;
  var renumbered = 0;
  for (var cid in byTenant) {
    var arr = byTenant[cid];
    var tenantShort = await tenantSid(cid);
    var tenantRoot = tenantShort ? path.join(PRD_ROOT, tenantShort) : "";
    for (var i = 0; i < arr.length; i++) {
      var d = arr[i];
      var newSid = i + 1; // 在本租户内从 1 起
      var oldSid = Number(d.short_id);
      if (oldSid === newSid) continue;
      // 先 UPDATE DB
      await pool.execute("UPDATE documents SET short_id = ? WHERE id = ?", [newSid, d.id]);
      renumbered += 1;
      // 再 rename 目录 (此时旧 D{old} 必然空出, 因为我们按 old asc 走, 每步 newSid<=oldSid)
      if (tenantRoot && fs.existsSync(tenantRoot)) {
        var oldPath = path.join(tenantRoot, "D" + oldSid);
        var newPath = path.join(tenantRoot, "D" + newSid);
        if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
          try {
            fs.renameSync(oldPath, newPath);
            console.log("[prd-renumber] " + (tenantShort ? tenantShort + "/" : "") + "D" + oldSid + " -> D" + newSid + " (doc " + d.id + ")");
            renamed += 1;
          } catch (eRen) {
            console.warn("[prd-renumber] rename 失败:", eRen && eRen.message);
          }
        }
      }
    }
  }
  if (renumbered) console.log("[prd-renumber] 重新编号 " + renumbered + " 个文档 (改名 " + renamed + " 个目录)");
  try { await pool.execute("INSERT INTO app_settings (k, v, customer_id) VALUES ('prd_docs_renumbered_per_tenant', '1', '')"); } catch (eI2) {}
}

/** MCP：customers 表 API Key 列 */
async function migratePrototypeCommentsCreator() {
  try {
    await pool.execute("ALTER TABLE prototype_comments ADD COLUMN creator_member_id VARCHAR(36) NOT NULL DEFAULT ''");
  } catch (e) {}
}

async function migrateCustomerMcpApiKey() {
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN mcp_api_key_hash VARCHAR(64) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN mcp_api_key_prefix VARCHAR(16) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN mcp_api_key_created_at VARCHAR(30) NOT NULL DEFAULT ''");
  } catch (e) {}
}

var AI_LLM_DEFAULT_BASE_URL = String(process.env.AI_LLM_DEFAULT_BASE_URL || "https://njlitellm.xiaoxitech.com").trim();
var AI_LLM_DEFAULT_MODEL = String(process.env.AI_LLM_DEFAULT_MODEL || "xiaoxi/GLM-5.2").trim();
/** 预置可选模型（南京 njlitellm 对话模型；拉取 /v1/models 成功时再合并） */
var AI_LLM_SUGGESTED_MODELS = [
  "deepseek-v3.2",
  "deepseek/deepseek-v4-pro",
  "xiaoxi/GLM-5.2",
  "xiaoxi/Kimi-K2.6",
  "xiaoxi/PaddleOCR-VL",
  "xiaoxi/Qwen3.6-35B-A3B",
  "xiaoxi/glm-4.6v-flash",
  "xiaoxi/gpt-oss-120b",
  "xiaoxi/qwen3-14b",
];
function mergeAiLlmModelIds(extra, selected) {
  var seen = {};
  var out = [];
  function push(id) {
    var s = String(id || "").trim();
    if (!s || seen[s]) return;
    seen[s] = 1;
    out.push(s);
  }
  for (var i = 0; i < AI_LLM_SUGGESTED_MODELS.length; i++) push(AI_LLM_SUGGESTED_MODELS[i]);
  if (Array.isArray(extra)) {
    for (var j = 0; j < extra.length; j++) push(extra[j]);
  }
  push(selected);
  push(AI_LLM_DEFAULT_MODEL);
  return out;
}

/** AI 助手 LiteLLM：每用户自备 Token */
async function migrateCustomerAiLlmSettings() {
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN ai_llm_api_key_enc TEXT NULL");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN ai_llm_api_key_prefix VARCHAR(16) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN ai_llm_base_url VARCHAR(255) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN ai_llm_model VARCHAR(128) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN ai_llm_updated_at VARCHAR(30) NOT NULL DEFAULT ''");
  } catch (e) {}
}

async function loadCustomerAiLlmSettings(memberId) {
  var id = String(memberId || "").trim();
  if (!id) return null;
  var [rows] = await pool.execute(
    "SELECT ai_llm_api_key_enc, ai_llm_api_key_prefix, ai_llm_base_url, ai_llm_model, ai_llm_updated_at FROM customers WHERE id = ? LIMIT 1",
    [id]
  );
  if (!rows.length) return null;
  var row = rows[0];
  var enc = row.ai_llm_api_key_enc == null ? "" : String(row.ai_llm_api_key_enc);
  return {
    enc: enc,
    prefix: row.ai_llm_api_key_prefix || "",
    baseUrl: String(row.ai_llm_base_url || "").trim() || AI_LLM_DEFAULT_BASE_URL,
    model: String(row.ai_llm_model || "").trim() || AI_LLM_DEFAULT_MODEL,
    updatedAt: row.ai_llm_updated_at || "",
    configured: !!(enc && String(enc).trim()),
  };
}

var PRO_SUB_ACCOUNT_LIMIT = 10;
var SUB_ACCOUNT_LIMIT_MAX = 200;
var PLAN_TIER_FREE = "free";
var PLAN_TIER_PLUS = "plus";
var PLAN_TIER_PRO = "pro";
var ACCOUNT_KIND_OWNER = "owner";
var ACCOUNT_KIND_SUB = "sub";

/** 套餐 → 功能闸：版本级开关，独立于用户/角色权限 */
var PLAN_FEATURES = {
  free: { ai_assistant: false, team: false },
  plus: { ai_assistant: true, team: false },
  pro: { ai_assistant: true, team: true },
};
function planAllows(tier, feature) {
  var t = String(tier || "").trim();
  if (t !== PLAN_TIER_PLUS && t !== PLAN_TIER_PRO) t = PLAN_TIER_FREE;
  return !!(PLAN_FEATURES[t] && PLAN_FEATURES[t][feature]);
}

/** 套餐与子账号：customers 表扩展列 */
async function migrateCustomerPlanColumns() {
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN plan_tier VARCHAR(20) NOT NULL DEFAULT 'free'");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN account_kind VARCHAR(20) NOT NULL DEFAULT 'owner'");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN parent_customer_id VARCHAR(36) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN permissions_json TEXT NOT NULL DEFAULT ('{}')");
  } catch (e) {
    try {
      await pool.execute("ALTER TABLE customers ADD COLUMN permissions_json TEXT NOT NULL");
      await pool.execute("UPDATE customers SET permissions_json = '{}' WHERE permissions_json IS NULL OR permissions_json = ''");
    } catch (e2) {}
  }
  try {
    await pool.execute(
      "UPDATE customers SET plan_tier = 'free' WHERE plan_tier IS NULL OR plan_tier = ''"
    );
  } catch (e) {}
  try {
    await pool.execute(
      "UPDATE customers SET account_kind = 'owner' WHERE account_kind IS NULL OR account_kind = ''"
    );
  } catch (e) {}
  try {
    await pool.execute(
      "UPDATE customers SET permissions_json = '{}' WHERE permissions_json IS NULL OR permissions_json = ''"
    );
  } catch (e) {}
  try {
    await pool.execute(
      "ALTER TABLE customers ADD COLUMN sub_account_limit INT NOT NULL DEFAULT " + PRO_SUB_ACCOUNT_LIMIT
    );
  } catch (e) {}
  try {
    await pool.execute(
      "UPDATE customers SET sub_account_limit = " +
        PRO_SUB_ACCOUNT_LIMIT +
        " WHERE sub_account_limit IS NULL OR sub_account_limit < 1"
    );
  } catch (e) {}
}

/** SSO：customers 表企业身份列 */
async function migrateCustomerSsoColumns() {
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN sso_wx_uid VARCHAR(64) NOT NULL DEFAULT ''");
  } catch (e) {}
  // sso_profile_json：MySQL 8.0+ 支持 TEXT 列带表达式默认值，老版本不支持，则建无默认值再补 SET DEFAULT。
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN sso_profile_json TEXT NOT NULL DEFAULT ('{}')");
  } catch (e) {
    try {
      await pool.execute("ALTER TABLE customers ADD COLUMN sso_profile_json TEXT NOT NULL");
    } catch (e2) {}
  }
  // 旧库可能已加列但无默认值（导致后续 INSERT 不带该列时报错），统一补一次 DEFAULT。
  // 注意：TEXT 列的 DEFAULT 表达式只能通过 CHANGE COLUMN 重定义来设置，`ALTER COLUMN ... SET DEFAULT` 会报错 1101。
  try {
    await pool.execute("ALTER TABLE customers CHANGE COLUMN sso_profile_json sso_profile_json TEXT NOT NULL DEFAULT ('{}')");
  } catch (e) {}
  try {
    await pool.execute("UPDATE customers SET sso_profile_json = '{}' WHERE sso_profile_json IS NULL OR sso_profile_json = ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE customers ADD COLUMN sso_last_login_at VARCHAR(30) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("CREATE INDEX idx_customers_sso_wx_uid ON customers(sso_wx_uid)");
  } catch (e) {}
}

/** 子账号邀请：可配置使用次数、24h 有效的注册链接 token */
async function migrateInviteTokensTable() {
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS invite_tokens (" +
      "token VARCHAR(64) PRIMARY KEY, " +
      "owner_id VARCHAR(36) NOT NULL, " +
      "permissions_json TEXT NOT NULL, " +
      "created_at VARCHAR(30) NOT NULL, " +
      "expires_at VARCHAR(30) NOT NULL, " +
      "used_at VARCHAR(30) NOT NULL DEFAULT '', " +
      "used_by_id VARCHAR(36) NOT NULL DEFAULT '', " +
      "max_uses INT NOT NULL DEFAULT 1, " +
      "used_count INT NOT NULL DEFAULT 0, " +
      "INDEX idx_invite_owner (owner_id), " +
      "INDEX idx_invite_expires (expires_at)" +
    ")"
  );
  try { await pool.execute("ALTER TABLE invite_tokens ADD COLUMN max_uses INT NOT NULL DEFAULT 1"); } catch (e) {}
  try { await pool.execute("ALTER TABLE invite_tokens ADD COLUMN used_count INT NOT NULL DEFAULT 0"); } catch (e) {}
  // 历史数据：曾被使用过的旧链接补齐 used_count=1（旧逻辑只允许使用一次）
  try { await pool.execute("UPDATE invite_tokens SET used_count = 1 WHERE used_count = 0 AND used_at <> ''"); } catch (e) {}
  // 订阅更新：旧订阅人补齐 notify_types（默认订全部类型）
  try { await pool.execute("ALTER TABLE doc_subscribers ADD COLUMN notify_types VARCHAR(60) NOT NULL DEFAULT 'prd,prototype,annotation'"); } catch (e) {}
}

var INVITE_MAX_USES_LIMIT = 50;
function normalizeInviteMaxUses(value) {
  var n = Number(value);
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n > INVITE_MAX_USES_LIMIT) return INVITE_MAX_USES_LIMIT;
  return Math.floor(n);
}

/** 升级版/专业版申请：用户在工作台发起，运营后台审批 */
async function migratePlanUpgradeRequestsTable() {
  await pool.execute(
    "CREATE TABLE IF NOT EXISTS plan_upgrade_requests (" +
      "id VARCHAR(36) PRIMARY KEY, " +
      "customer_id VARCHAR(36) NOT NULL, " +
      "from_tier VARCHAR(20) NOT NULL, " +
      "to_tier VARCHAR(20) NOT NULL, " +
      "status VARCHAR(20) NOT NULL DEFAULT 'pending', " +
      "note TEXT NOT NULL, " +
      "reviewed_by VARCHAR(36) NOT NULL DEFAULT '', " +
      "reviewed_at VARCHAR(30) NOT NULL DEFAULT '', " +
      "review_note TEXT NOT NULL, " +
      "created_at VARCHAR(30) NOT NULL, " +
      "updated_at VARCHAR(30) NOT NULL, " +
      "INDEX idx_pur_customer (customer_id), " +
      "INDEX idx_pur_status (status)" +
    ")"
  );
}

var INVITE_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function generateInviteToken() {
  return crypto.randomBytes(32).toString("hex");
}

function buildInviteUrl(token, req) {
  var base = String(process.env.INVITE_BASE_URL || "").trim().replace(/\/$/, "");
  if (!base) base = getRequestServerOrigin(req);
  if (!base) base = "";
  return base + "/register?invite=" + encodeURIComponent(token);
}

function normalizeSubAccountLimit(value) {
  var n = Number(value);
  if (!Number.isFinite(n) || n < 1) return PRO_SUB_ACCOUNT_LIMIT;
  n = Math.floor(n);
  if (n > SUB_ACCOUNT_LIMIT_MAX) return SUB_ACCOUNT_LIMIT_MAX;
  return n;
}

function ownerSubAccountLimit(cust) {
  if (!cust || cust.sub_account_limit == null || cust.sub_account_limit === "") {
    return PRO_SUB_ACCOUNT_LIMIT;
  }
  return normalizeSubAccountLimit(cust.sub_account_limit);
}

function parseSubAccountLimitInput(value) {
  var n = Number(value);
  if (!Number.isFinite(n) || Math.floor(n) !== n) {
    return { error: "子账号上限须为整数" };
  }
  if (n < 1 || n > SUB_ACCOUNT_LIMIT_MAX) {
    return { error: "子账号上限须在 1～" + SUB_ACCOUNT_LIMIT_MAX + " 之间" };
  }
  return { limit: n };
}

function normalizePlanTier(v) {
  var s = String(v || "").trim();
  if (s === PLAN_TIER_PRO) return PLAN_TIER_PRO;
  if (s === PLAN_TIER_PLUS) return PLAN_TIER_PLUS;
  return PLAN_TIER_FREE;
}

function normalizeAccountKind(v) {
  return String(v || "").trim() === ACCOUNT_KIND_SUB ? ACCOUNT_KIND_SUB : ACCOUNT_KIND_OWNER;
}

function parsePermissionsJson(raw) {
  return permCatalog.parsePermissionsPayload(raw);
}

/** 运营后台客户列表行（兼容缺列库，始终 SELECT short_id） */
async function fetchAdminCustomerRows() {
  try {
    var [rows] = await pool.execute(
      "SELECT id, account, name, role, status, created_at, updated_at, short_id, plan_tier, account_kind, parent_customer_id, sub_account_limit FROM customers WHERE account_kind = ? OR account_kind IS NULL OR account_kind = '' ORDER BY created_at DESC",
      [ACCOUNT_KIND_OWNER]
    );
    return rows;
  } catch (e) {
    if (!e || e.code !== "ER_BAD_FIELD_ERROR") throw e;
    var [rows2] = await pool.execute(
      "SELECT id, account, name, role, status, created_at, updated_at, short_id FROM customers ORDER BY created_at DESC"
    );
    return rows2.map(function (r) {
      return {
        id: r.id,
        account: r.account,
        name: r.name,
        role: r.role,
        status: r.status,
        created_at: r.created_at,
        updated_at: r.updated_at,
        short_id: r.short_id,
        plan_tier: PLAN_TIER_FREE,
        account_kind: ACCOUNT_KIND_OWNER,
        parent_customer_id: "",
        sub_account_limit: PRO_SUB_ACCOUNT_LIMIT,
      };
    });
  }
}

async function loadCustomerById(id) {
  var cid = String(id || "").trim();
  if (!cid) return null;
  var [rows] = await pool.execute("SELECT * FROM customers WHERE id = ?", [cid]);
  return rows.length ? rows[0] : null;
}

function buildCustomerTokenPayload(cust) {
  var kind = normalizeAccountKind(cust.account_kind);
  var tier = normalizePlanTier(cust.plan_tier);
  var tenantId =
    kind === ACCOUNT_KIND_SUB && cust.parent_customer_id
      ? String(cust.parent_customer_id)
      : String(cust.id);
  return {
    id: cust.id,
    account: cust.account,
    role: cust.role,
    source: "customer",
    plan_tier: tier,
    account_kind: kind,
    tenant_id: tenantId,
  };
}

async function resolveTenantContext(memberId, payload) {
  var cust = await loadCustomerById(memberId);
  if (!cust) return { error: "用户不存在", status: 401 };
  if (cust.status !== "active") return { error: "账户已被禁用", status: 403 };

  var kind = normalizeAccountKind(cust.account_kind);
  var tier = normalizePlanTier(cust.plan_tier);

  if (kind === ACCOUNT_KIND_SUB) {
    var parentId = String(cust.parent_customer_id || "").trim();
    if (!parentId) return { error: "子账号配置无效", status: 403 };
    var parent = await loadCustomerById(parentId);
    if (!parent || parent.status !== "active") return { error: "主账号不可用", status: 403 };
    if (normalizeAccountKind(parent.account_kind) !== ACCOUNT_KIND_OWNER) {
      return { error: "主账号配置无效", status: 403 };
    }
    if (normalizePlanTier(parent.plan_tier) !== PLAN_TIER_PRO) {
      return { error: "主账号非专业版", status: 403 };
    }
    return {
      memberId: cust.id,
      tenantId: parentId,
      customerId: parentId,
      authUser: payload,
      planTier: PLAN_TIER_PRO,
      accountKind: kind,
      ownerAccount: parent.account,
      ownerName: parent.name || parent.account,
      permissions: parsePermissionsJson(cust.permissions_json),
    };
  }

  return {
    memberId: cust.id,
    tenantId: cust.id,
    customerId: cust.id,
    authUser: payload,
    planTier: tier,
    accountKind: ACCOUNT_KIND_OWNER,
    ownerAccount: "",
    ownerName: "",
    permissions: {},
  };
}

function attachTenantToRequest(req, ctx) {
  req.memberId = ctx.memberId;
  req.tenantId = ctx.tenantId;
  req.customerId = ctx.tenantId;
  req.planTier = ctx.planTier;
  req.accountKind = ctx.accountKind;
  req.ownerAccount = ctx.ownerAccount || "";
  req.ownerName = ctx.ownerName || "";
  req.memberPermissions = ctx.permissions || {};
}

async function countSubAccounts(ownerId) {
  var [rows] = await pool.execute(
    "SELECT COUNT(*) as cnt FROM customers WHERE parent_customer_id = ? AND account_kind = ?",
    [ownerId, ACCOUNT_KIND_SUB]
  );
  return Number(rows[0] && rows[0].cnt ? rows[0].cnt : 0);
}

/** 管理端：调整主账号套餐（free / plus / pro） */
async function applyCustomerPlanTier(customerId, tierRaw) {
  var id = String(customerId || "").trim();
  var tier = normalizePlanTier(tierRaw);
  var cust = await loadCustomerById(id);
  if (!cust) return { ok: false, status: 404, error: "客户不存在" };
  if (normalizeAccountKind(cust.account_kind) === ACCOUNT_KIND_SUB) {
    return { ok: false, status: 400, error: "不能对子账号单独升降级" };
  }
  if (tier !== PLAN_TIER_PRO) {
    var subCnt = await countSubAccounts(id);
    if (subCnt > 0) {
      return { ok: false, status: 400, error: "请先删除全部子账号后再调整套餐" };
    }
  }
  await pool.execute("UPDATE customers SET plan_tier = ?, updated_at = ? WHERE id = ?", [
    tier,
    isoNow(),
    id,
  ]);
  return { ok: true, plan_tier: tier };
}

/** 管理端：调整专业版主账号的子账号上限 */
async function applyCustomerSubAccountLimit(customerId, limitRaw) {
  var id = String(customerId || "").trim();
  var parsed = parseSubAccountLimitInput(limitRaw);
  if (parsed.error) return { ok: false, status: 400, error: parsed.error };
  var cust = await loadCustomerById(id);
  if (!cust) return { ok: false, status: 404, error: "客户不存在" };
  if (normalizeAccountKind(cust.account_kind) === ACCOUNT_KIND_SUB) {
    return { ok: false, status: 400, error: "不能对子账号单独调整额度" };
  }
  if (normalizePlanTier(cust.plan_tier) !== PLAN_TIER_PRO) {
    return { ok: false, status: 400, error: "仅专业版可调整子账号额度" };
  }
  var cnt = await countSubAccounts(id);
  if (parsed.limit < cnt) {
    return { ok: false, status: 400, error: "上限不能低于已有子账号数（" + cnt + "）" };
  }
  await pool.execute("UPDATE customers SET sub_account_limit = ?, updated_at = ? WHERE id = ?", [
    parsed.limit,
    isoNow(),
    id,
  ]);
  return { ok: true, sub_account_limit: parsed.limit };
}

function formatTeamMemberRow(row) {
  return {
    id: row.id,
    account: row.account,
    name: row.name,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    permissions: parsePermissionsJson(row.permissions_json),
  };
}

async function assertOwnerProCustomer(customerId) {
  var cust = await loadCustomerById(customerId);
  if (!cust) return { error: "客户不存在" };
  if (normalizeAccountKind(cust.account_kind) !== ACCOUNT_KIND_OWNER) {
    return { error: "仅主账号可管理子账号" };
  }
  if (normalizePlanTier(cust.plan_tier) !== PLAN_TIER_PRO) {
    return { error: "需要专业版套餐" };
  }
  return { owner: cust };
}

async function createSubAccountForOwner(ownerId, body) {
  var check = await assertOwnerProCustomer(ownerId);
  if (check.error) return { error: check.error, status: 400 };

  var limit = ownerSubAccountLimit(check.owner);
  var cnt = await countSubAccounts(ownerId);
  if (cnt >= limit) {
    return { error: "子账号数量已达上限（" + limit + "）", status: 400 };
  }

  var account = String(body.account || "").trim();
  var password = String(body.password || "").trim();
  var name = String(body.name || "").trim();
  if (!account || !password) return { error: "请输入子账号与密码", status: 400 };
  if (password.length < 6) return { error: "密码长度不能少于6位", status: 400 };

  var [exist] = await pool.execute("SELECT id FROM customers WHERE account = ?", [account]);
  if (exist.length) return { error: "该账号已被使用", status: 400 };

  var permVal = permCatalog.validatePermissionsInput(body.permissions || { granted: permCatalog.PRESET_TEMPLATES.viewer.granted });
  if (!permVal.ok) return { error: permVal.error, status: 400 };
  var perms = permVal.permissions;
  var id = uuid();
  var now = isoNow();
  await pool.execute(
    "INSERT INTO customers (id, account, password_hash, name, role, status, created_at, updated_at, plan_tier, account_kind, parent_customer_id, permissions_json) VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?, ?, ?, ?)",
    [
      id,
      account,
      hashPassword(password),
      name || account,
      now,
      now,
      PLAN_TIER_PRO,
      ACCOUNT_KIND_SUB,
      ownerId,
      JSON.stringify(perms),
    ]
  );
  return { member: formatTeamMemberRow({ id: id, account: account, name: name || account, status: "active", created_at: now, updated_at: now, permissions_json: JSON.stringify(perms) }) };
}

function hashMcpApiKey(rawKey) {
  return crypto.createHash("sha256").update(String(rawKey || "")).digest("hex");
}

function generateMcpApiKey() {
  return "pm_" + crypto.randomBytes(32).toString("hex");
}

async function findCustomerIdByMcpApiKey(rawKey) {
  var key = String(rawKey || "").trim();
  if (!key || !key.startsWith("pm_")) return "";
  var hash = hashMcpApiKey(key);
  var [rows] = await pool.execute(
    "SELECT id FROM customers WHERE mcp_api_key_hash = ? AND status = 'active' LIMIT 1",
    [hash]
  );
  return rows.length ? String(rows[0].id) : "";
}

async function buildMcpTenantContext(customerId) {
  var cid = String(customerId || "");
  if (!cid) return null;
  var sid = await getCustomerShortId(cid);
  if (!sid) return null;
  var kbs = await listKnowledgeBases(cid);
  var kbList = [];
  for (var i = 0; i < kbs.length; i++) {
    var kb = kbs[i];
    var storage = await knowledgeBaseStorageDir(cid, kb.id, kb.name);
    kbList.push({
      id: kb.id,
      name: kb.name,
      path: "reference/" + sid + "/" + storage.folder,
    });
  }
  var defaultKb = KNOWLEDGE_DEFAULT_REF_KB_NAME;
  var defaultKbRow = null;
  for (var d = 0; d < kbs.length; d++) {
    if (kbs[d].name === defaultKb) {
      defaultKbRow = kbs[d];
      break;
    }
  }
  var defaultStorage = defaultKbRow
    ? await knowledgeBaseStorageDir(cid, defaultKbRow.id, defaultKbRow.name)
    : { folder: safeKnowledgeBaseFolderName(defaultKb) };
  return {
    customerId: cid,
    shortId: sid,
    prdRoot: "prd/" + sid,
    referenceRoot: "reference/" + sid,
    defaultKnowledgeBase: defaultKb,
    globalBaselinePath: "reference/" + sid + "/" + defaultStorage.folder + "/参考基线.md",
    knowledgeBases: kbList,
  };
}

function assertPathUnderTenant(absPath, shortId) {
  var sid = String(shortId || "");
  if (!sid) return false;
  var resolved = path.resolve(absPath);
  var prdRoot = path.resolve(path.join(PRD_ROOT, sid));
  var refRoot = path.resolve(path.join(REFERENCE_ROOT, sid));
  return resolved === prdRoot || resolved.startsWith(prdRoot + path.sep) ||
    resolved === refRoot || resolved.startsWith(refRoot + path.sep);
}

/** 多租户：为业务表添加 customer_id 列 */
async function migrateCustomerIdColumns() {
  var tables = ["product_lines", "iterations", "documents", "requirement_pool", "prototype_comments", "doc_subscribers", "knowledge_bases", "knowledge_files"];
  for (var i = 0; i < tables.length; i++) {
    try {
      await pool.execute("ALTER TABLE " + tables[i] + " ADD COLUMN customer_id VARCHAR(36) NOT NULL DEFAULT ''");
    } catch (e) {}
  }
  try {
    await pool.execute("ALTER TABLE app_settings ADD COLUMN customer_id VARCHAR(36) NOT NULL DEFAULT ''");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE app_settings DROP PRIMARY KEY");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE app_settings ADD PRIMARY KEY (k, customer_id)");
  } catch (e) {}
}

/** 多租户：找到"管理员客户"账号 ID（优先 account='admin'，否则取第一个） */
async function findAdminCustomerId() {
  var [rows] = await pool.execute("SELECT id FROM customers WHERE account = 'admin' LIMIT 1");
  if (rows.length) return rows[0].id;
  [rows] = await pool.execute("SELECT id FROM customers ORDER BY created_at ASC LIMIT 1");
  return rows.length ? rows[0].id : "";
}

var __shortIdCache = {};
var __idToShortCache = {};
async function getCustomerShortId(customerId) {
  var cid = String(customerId || "");
  if (!cid) return "";
  if (__idToShortCache[cid]) return __idToShortCache[cid];
  var [rows] = await pool.execute("SELECT short_id FROM customers WHERE id = ?", [cid]);
  if (!rows.length) return "";
  var raw = rows[0].short_id;
  if (raw == null || Number(raw) <= 0) return "";
  var sid = String(raw);
  __idToShortCache[cid] = sid;
  __shortIdCache[sid] = cid;
  return sid;
}

async function getCustomerIdByShortId(shortId) {
  var sid = String(shortId || "");
  if (!sid) return "";
  if (__shortIdCache[sid]) return __shortIdCache[sid];
  var [rows] = await pool.execute("SELECT id FROM customers WHERE short_id = ?", [sid]);
  if (!rows.length) return "";
  __shortIdCache[sid] = rows[0].id;
  __idToShortCache[rows[0].id] = sid;
  return rows[0].id;
}

/** 迁移：将 prd/ 下的 UUID 文件夹重命名为 short_id */
async function migratePrdFoldersToShortId() {
  try {
    var entries = fs.readdirSync(PRD_ROOT, { withFileTypes: true });
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      if (!entry.isDirectory()) continue;
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.name)) {
        var sid = await getCustomerShortId(entry.name);
        if (sid) {
          var src = path.join(PRD_ROOT, entry.name);
          var dest = path.join(PRD_ROOT, sid);
          if (!fs.existsSync(dest)) {
            fs.renameSync(src, dest);
            console.log("PRD 文件夹迁移: " + entry.name + " -> " + sid);
          } else {
            var subEntries = fs.readdirSync(src, { withFileTypes: true });
            for (var j = 0; j < subEntries.length; j++) {
              var sub = subEntries[j];
              var subSrc = path.join(src, sub.name);
              var subDest = path.join(dest, sub.name);
              if (!fs.existsSync(subDest)) {
                fs.renameSync(subSrc, subDest);
              }
            }
            fs.rmSync(src, { recursive: true, force: true });
            console.log("PRD 文件夹合并: " + entry.name + " -> " + sid);
          }
        }
      }
    }
  } catch (e) {}
}

/** 多租户：将无归属的历史数据迁移到管理员客户账号下 */
async function migrateHistoryDataToFirstCustomer() {
  var adminId = await findAdminCustomerId();
  if (!adminId) return;
  var adminShortId = await getCustomerShortId(adminId);
  var tables = ["product_lines", "iterations", "documents", "requirement_pool", "prototype_comments", "doc_subscribers", "knowledge_bases", "knowledge_files"];
  for (var i = 0; i < tables.length; i++) {
    try {
      await pool.execute("UPDATE " + tables[i] + " SET customer_id = ? WHERE customer_id = ''", [adminId]);
    } catch (e) {}
  }
  try {
    await pool.execute("UPDATE app_settings SET customer_id = ? WHERE customer_id = '' AND k NOT LIKE 'wechat_%'", [adminId]);
  } catch (e) {}
  if (!adminShortId) return;
  var customerPrdRoot = path.join(PRD_ROOT, adminShortId);
  if (!fs.existsSync(customerPrdRoot)) {
    fs.mkdirSync(customerPrdRoot, { recursive: true });
  }
  try {
    var entries = fs.readdirSync(PRD_ROOT, { withFileTypes: true });
    entries.forEach(function (entry) {
      if (!entry.isDirectory()) return;
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.name)) return;
      if (/^\d+$/.test(entry.name)) return;
      var src = path.join(PRD_ROOT, entry.name);
      var dest = path.join(customerPrdRoot, entry.name);
      if (!fs.existsSync(dest)) {
        fs.renameSync(src, dest);
      }
    });
  } catch (e) {}
}

/** 多租户：修正已被错误分配的历史数据（如数据在非 admin 客户下） */
async function fixMisassignedHistoryData() {
  var adminId = await findAdminCustomerId();
  if (!adminId) return;
  var [others] = await pool.execute("SELECT id FROM customers WHERE id != ? ORDER BY created_at ASC", [adminId]);
  if (!others.length) return;
  for (var oi = 0; oi < others.length; oi++) {
    var otherId = others[oi].id;
    var [check] = await pool.execute("SELECT COUNT(*) as cnt FROM product_lines WHERE customer_id = ?", [adminId]);
    if (check[0].cnt > 0) return;
  }
  // admin 下没有数据，检查是否全部在其他客户下
  var [adminCheck] = await pool.execute("SELECT COUNT(*) as cnt FROM product_lines WHERE customer_id = ?", [adminId]);
  if (adminCheck[0].cnt > 0) return;
  // 找到持有数据最多的非 admin 客户（即被错误分配数据的客户）
  var [holders] = await pool.execute(
    "SELECT customer_id, COUNT(*) as cnt FROM product_lines WHERE customer_id != '' AND customer_id != ? GROUP BY customer_id ORDER BY cnt DESC LIMIT 1",
    [adminId]
  );
  if (!holders.length) return;
  var wrongId = holders[0].customer_id;
  if (wrongId === adminId) return;
  console.log("修正数据归属: " + wrongId + " -> " + adminId);
  var tables = ["product_lines", "iterations", "documents", "requirement_pool", "prototype_comments", "doc_subscribers", "knowledge_bases", "knowledge_files"];
  for (var i = 0; i < tables.length; i++) {
    try {
      await pool.execute("UPDATE " + tables[i] + " SET customer_id = ? WHERE customer_id = ?", [adminId, wrongId]);
    } catch (e) {}
  }
  try {
    await pool.execute("UPDATE app_settings SET customer_id = ? WHERE customer_id = ? AND k NOT LIKE 'wechat_%'", [adminId, wrongId]);
  } catch (e) {}
  // 迁移文件夹（兼容 UUID 和 short_id 两种目录名）
  var adminShortId = await getCustomerShortId(adminId);
  var wrongShortId = await getCustomerShortId(wrongId);
  var wrongPrdRoot = fs.existsSync(path.join(PRD_ROOT, wrongId)) ? path.join(PRD_ROOT, wrongId)
    : (wrongShortId && fs.existsSync(path.join(PRD_ROOT, wrongShortId))) ? path.join(PRD_ROOT, wrongShortId) : "";
  var adminPrdRoot = adminShortId ? path.join(PRD_ROOT, adminShortId) : path.join(PRD_ROOT, adminId);
  if (wrongPrdRoot && fs.existsSync(wrongPrdRoot)) {
    fs.mkdirSync(adminPrdRoot, { recursive: true });
    try {
      var entries = fs.readdirSync(wrongPrdRoot, { withFileTypes: true });
      entries.forEach(function (entry) {
        if (!entry.isDirectory()) return;
        var src = path.join(wrongPrdRoot, entry.name);
        var dest = path.join(adminPrdRoot, entry.name);
        if (!fs.existsSync(dest)) {
          fs.renameSync(src, dest);
        }
      });
      fs.rmSync(wrongPrdRoot, { recursive: true, force: true });
    } catch (e) {}
  }
  var wrongRefRoot =
    wrongShortId && fs.existsSync(customerReferenceRoot(wrongShortId))
      ? customerReferenceRoot(wrongShortId)
      : fs.existsSync(path.join(REFERENCE_ROOT, wrongId))
        ? path.join(REFERENCE_ROOT, wrongId)
        : "";
  var adminRefRoot = adminShortId ? customerReferenceRoot(adminShortId) : "";
  if (wrongRefRoot && adminRefRoot && fs.existsSync(wrongRefRoot)) {
    ensureCustomerReferenceRoot(adminShortId);
    try {
      var refEntries = fs.readdirSync(wrongRefRoot, { withFileTypes: true });
      refEntries.forEach(function (entry) {
        var src = path.join(wrongRefRoot, entry.name);
        var dest = path.join(adminRefRoot, entry.name);
        if (!fs.existsSync(dest)) {
          fs.renameSync(src, dest);
        } else if (entry.isDirectory()) {
          try {
            var subRef = fs.readdirSync(src, { withFileTypes: true });
            subRef.forEach(function (sub) {
              var subSrc = path.join(src, sub.name);
              var subDest = path.join(dest, sub.name);
              if (!fs.existsSync(subDest)) fs.renameSync(subSrc, subDest);
            });
            fs.rmSync(src, { recursive: true, force: true });
          } catch (e) {}
        }
      });
      fs.rmSync(wrongRefRoot, { recursive: true, force: true });
    } catch (e) {}
  }
}

/** 旧库补列：看板列顺序（sort_index 已废弃，仅兼容旧库） */
async function migrateSortIndexColumns() {
  try {
    await pool.execute("ALTER TABLE product_lines ADD COLUMN sort_index INT NOT NULL DEFAULT 0");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE iterations ADD COLUMN sort_index INT NOT NULL DEFAULT 0");
  } catch (e) {}
}

/** 顺序值：越大越靠前；与旧 sort_index 升序兼容迁移 */
async function migrateSortValueColumns() {
  try {
    await pool.execute("ALTER TABLE product_lines ADD COLUMN sort_value INT NOT NULL DEFAULT 0");
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE iterations ADD COLUMN sort_value INT NOT NULL DEFAULT 0");
  } catch (e) {}
}

/** 历史数据补刀：迭代/文档已推进、但关联需求 status 没跟上联动的情况 */
async function backfillRequirementStatusFromCascade() {
  // A) 迭代「开发中」下文档关联的需求，若仍处于早期主流程态 → 进入开发
  try {
    await pool.execute(
      "UPDATE requirement_pool p " +
      "SET p.status = '进入开发', p.updated_at = DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%s.000Z') " +
      "WHERE p.status IN ('已接受','规划中','已纳入需求版本规划','需求设计中') " +
      "  AND EXISTS ( " +
      "    SELECT 1 FROM documents d " +
      "    JOIN iterations i ON i.id = d.iteration_id AND i.customer_id = d.customer_id " +
      "    WHERE d.customer_id = p.customer_id " +
      "      AND i.status = '开发中' " +
      "      AND FIND_IN_SET(p.id, d.pool_item_ids) > 0 " +
      "  )"
    );
  } catch (e) {}

  // B) 所有关联文档都已上线、且需求自己不在终态/挂起 → 已上线
  try {
    await pool.execute(
      "UPDATE requirement_pool p " +
      "SET p.status = '已上线', p.updated_at = DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%s.000Z') " +
      "WHERE p.status NOT IN ('已上线','已拒绝','其他方式已解决','暂时挂起') " +
      "  AND EXISTS ( " +
      "    SELECT 1 FROM documents d WHERE d.customer_id = p.customer_id AND FIND_IN_SET(p.id, d.pool_item_ids) > 0 " +
      "  ) " +
      "  AND NOT EXISTS ( " +
      "    SELECT 1 FROM documents d WHERE d.customer_id = p.customer_id AND FIND_IN_SET(p.id, d.pool_item_ids) > 0 AND d.status != '已上线' " +
      "  )"
    );
  } catch (e) {}
}

/** 旧库数据：将历史 requirement_pool.status 值映射到新白名单 */
async function migrateRequirementStatusValues() {
  var mapping = {
    "待评估": "规划中",
    "已排期": "已纳入需求版本规划",
    "设计完成": "已纳入需求版本规划",
    "待排期": "已纳入需求版本规划",
    "设计中": "需求设计中",
    "研发中": "进入开发",
    "开发中": "进入开发",
    "已上线": "已上线",
    "已关闭": "已拒绝",
    "": "已接受",
  };
  for (var oldVal in mapping) {
    if (!Object.prototype.hasOwnProperty.call(mapping, oldVal)) continue;
    try {
      await pool.execute("UPDATE requirement_pool SET status = ? WHERE status = ?", [mapping[oldVal], oldVal]);
    } catch (e) {}
  }
  try {
    var [bad] = await pool.execute(
      "SELECT DISTINCT status FROM requirement_pool WHERE status NOT IN ('已接受','规划中','已纳入需求版本规划','需求设计中','进入开发','已上线','暂时挂起','其他方式已解决','已拒绝')"
    );
    if (bad.length) {
      console.warn("[migrate] requirement_pool 残留未知 status：" + bad.map(function (r) { return r.status; }).join("、") + "（已保留，需要人工修订）");
    }
  } catch (e) {}
  try {
    await pool.execute("ALTER TABLE requirement_pool ALTER COLUMN status SET DEFAULT '已接受'");
  } catch (e) {}
}

/** 旧库数据：将历史 documents.status 值映射到新白名单 */
async function migrateDocumentStatusValues() {
  var mapping = {
    "进行中": "草稿",
    "待评审": "草稿",
  };
  for (var oldVal in mapping) {
    if (!Object.prototype.hasOwnProperty.call(mapping, oldVal)) continue;
    try {
      await pool.execute("UPDATE documents SET status = ? WHERE status = ?", [mapping[oldVal], oldVal]);
    } catch (e) {}
  }
  try {
    await pool.execute("UPDATE documents SET status = '草稿' WHERE status NOT IN ('草稿','已完成','已上线')");
  } catch (e) {}
}

/** 旧库补列：迭代状态（规划中/设计中/排期中/开发中/测试中/已上线） */
async function migrateIterationStatusColumn() {
  try {
    await pool.execute("ALTER TABLE iterations ADD COLUMN status VARCHAR(50) NOT NULL DEFAULT '规划中'");
  } catch (e) {}
  try {
    await pool.execute("UPDATE iterations SET status = '规划中' WHERE status IS NULL OR status = ''");
  } catch (e) {}
}

/** 旧库补列：需求文档关联需求池 */
async function migrateDocumentPoolItemColumn() {
  try {
    await pool.execute("ALTER TABLE documents ADD COLUMN pool_item_id VARCHAR(36) NOT NULL DEFAULT ''");
  } catch (e) {}
}

/** 旧库补列：需求文档关联多个需求池条目 */
async function migrateDocumentPoolItemIdsColumn() {
  try {
    await pool.execute("ALTER TABLE documents ADD COLUMN pool_item_ids TEXT NOT NULL");
  } catch (e) {}
  try {
    await pool.execute(
      "UPDATE documents SET pool_item_ids = pool_item_id WHERE (pool_item_ids = '' OR pool_item_ids IS NULL) AND pool_item_id != '' AND pool_item_id IS NOT NULL"
    );
  } catch (e) {}
}

async function migrateDocumentProductLineIdsColumn() {
  try {
    await pool.execute("ALTER TABLE documents ADD COLUMN product_line_ids TEXT NOT NULL");
  } catch (e) {}
  try {
    await pool.execute("UPDATE documents SET product_line_ids = product_line_id WHERE product_line_ids = '' OR product_line_ids IS NULL");
  } catch (e) {}
}

async function migrateDocumentBackgroundMdColumn() {
  try {
    await pool.execute("ALTER TABLE documents ADD COLUMN background_md LONGTEXT NOT NULL");
  } catch (e) {}
  try {
    // 首次迁移：把 body_md 的内容回填到 background_md，避免现有需求背景被清空
    await pool.execute("UPDATE documents SET background_md = body_md WHERE background_md = '' OR background_md IS NULL");
  } catch (e) {}
}

async function backfillSortValueFromLegacySortIndex(table) {
  var rows = await allRows(
    "SELECT id, sort_index, sort_value, created_at FROM " +
      table +
      " ORDER BY sort_index ASC, created_at ASC"
  );
  if (!rows.length) return;
  var keys = {};
  rows.forEach(function (r) {
    keys[String(parseInt(r.sort_index, 10) || 0)] = 1;
  });
  if (Object.keys(keys).length <= 1) return;
  var n = rows.length;
  for (var i = 0; i < rows.length; i++) {
    await pool.execute("UPDATE " + table + " SET sort_value = ?, sort_index = 0 WHERE id = ?", [(n - i) * 10, rows[i].id]);
  }
}

async function allRows(sql, params) {
  var [rows] = await pool.execute(sql, params || []);
  return rows;
}

async function listProductLinesForCustomer(customerId) {
  var cid = String(customerId || "");
  if (!cid) return [];
  return allRows(
    "SELECT id, name, code, created_at, sort_value FROM product_lines WHERE customer_id = ? ORDER BY sort_value DESC, created_at DESC", [cid]
  );
}

async function readWorkspace(customerId) {
  var cid = String(customerId || "");
  var shortId = cid ? await getCustomerShortId(cid) : "";
  var productLines = await allRows(
    "SELECT id, name, code, created_at, sort_value FROM product_lines WHERE customer_id = ? ORDER BY sort_value DESC, created_at DESC", [cid]
  );
  var iterations = await allRows(
    "SELECT id, name, note, created_at, sort_value, status FROM iterations WHERE customer_id = ? ORDER BY sort_value DESC, created_at DESC", [cid]
  );
  var documents = await allRows(
    "SELECT id, short_id, iteration_id, product_line_id, product_line_ids, pool_item_id, pool_item_ids, title, body_md, background_md, status, updated_at FROM documents WHERE customer_id = ? ORDER BY updated_at DESC", [cid]
  );
  documents.forEach(function (doc) {
    doc.short_id = Number(doc.short_id || 0);
    doc.product_line_ids = docProductLineIds(doc);
    doc.product_line_id = doc.product_line_ids[0] || doc.product_line_id;
    doc.pool_item_ids = docPoolItemIds(doc);
    doc.pool_item_id = doc.pool_item_ids[0] || doc.pool_item_id || "";
    var urls = artifactUrlsForTitle(doc.short_id, shortId, doc.id);
    doc.prd_folder_url = urls.prd_folder_url;
    doc.requirement_doc_url = urls.requirement_doc_url;
    doc.prototype_index_url = urls.prototype_index_url;
  });
  var setRows = await allRows("SELECT v FROM app_settings WHERE k = 'current_iteration_id' AND customer_id = ?", [cid]);
  var curIter = setRows.length ? setRows[0].v : null;
  if (!curIter && iterations.length) {
    curIter = iterations[0].id;
  }
  return {
    productLines: productLines,
    iterations: iterations,
    documents: documents,
    settings: { current_iteration_id: curIter },
  };
}

async function getDocumentPrototypePaths(documentId, customerId) {
  var id = String(documentId || "").trim();
  if (!id) return null;
  var [rows] = await pool.execute("SELECT title, customer_id, product_line_id, product_line_ids, short_id FROM documents WHERE id = ?", [id]);
  if (!rows.length) return null;
  var row = rows[0];
  if (customerId && row.customer_id !== customerId) return null;
  var cid = row.customer_id || customerId || "";
  var shortId = cid ? await getCustomerShortId(cid) : "";
  var customerPrdRoot = shortId ? path.join(PRD_ROOT, shortId) : PRD_ROOT;
  var docSid = Number(row.short_id || 0);
  // 主路径: D{short_id}
  var folderName = prdDocFolderName(docSid);
  var folder = folderName ? path.join(customerPrdRoot, folderName) : "";
  if (folder && !fs.existsSync(folder)) folder = "";
  // 兜底 1: 老格式 {title}-{id8}
  if (!folder) {
    var legacy1 = path.join(customerPrdRoot, prdFolderSlug(row.title, id));
    if (fs.existsSync(legacy1)) {
      folder = legacy1;
      folderName = prdFolderSlug(row.title, id);
    }
  }
  // 兜底 2: 更老格式 纯 safePrdName(title)
  if (!folder) {
    var legacy2 = path.join(customerPrdRoot, safePrdName(row.title));
    if (fs.existsSync(legacy2)) {
      folder = legacy2;
      folderName = safePrdName(row.title);
    }
  }
  // 兜底 3: 按 id8 扫盘, 用于 title 已改的极端情况
  if (!folder) {
    var id8 = prdDocShortId(id);
    if (id8 && fs.existsSync(customerPrdRoot)) {
      try {
        var entries = fs.readdirSync(customerPrdRoot, { withFileTypes: true });
        for (var ei = 0; ei < entries.length; ei++) {
          var en = entries[ei];
          if (!en.isDirectory()) continue;
          if (en.name.toLowerCase().endsWith("-" + id8.toLowerCase())) {
            folder = path.join(customerPrdRoot, en.name);
            folderName = en.name;
            break;
          }
        }
      } catch (eFb) {}
    }
  }
  // 仍然没找到: 用主路径(目录可能还没创建,后续 mkdirSync 会建)
  if (!folder) {
    folderName = folderName || prdFolderSlug(row.title, id);
    folder = path.join(customerPrdRoot, folderName);
  }
  return {
    title: row.title,
    docShortId: docSid,
    customerId: cid,
    customerShortId: shortId,
    productLineIds: docProductLineIds({ product_line_ids: row.product_line_ids, product_line_id: row.product_line_id }),
    folder: folder,
    folderName: folderName,
    prototypeFolder: path.join(folder, "原型示例"),
    requirementFile: path.join(folder, "需求文档.md"),
  };
}

async function refreshPrototypeIndexAndSidecar(documentId) {
  var loc = await getDocumentPrototypePaths(documentId);
  if (!loc) throw new Error("文档不存在");
  fs.mkdirSync(loc.prototypeFolder, { recursive: true });
  var pages = listMergedPrototypePages(loc.prototypeFolder);
  fs.writeFileSync(path.join(loc.prototypeFolder, "__prototype_pages.json"), JSON.stringify(pages), "utf8");
  if (fs.existsSync(loc.requirementFile)) {
    patchRequirementDocWithScannedPrototypes(loc.requirementFile, pages);
  }
  return { prototypeFolder: loc.prototypeFolder, pages: pages };
}

async function seedDefault(customerId) {
  var cid = String(customerId || "");
  var lineId = uuid();
  var iterId = uuid();
  var now = isoNow();
  await pool.execute(
    "INSERT INTO product_lines (id, name, code, created_at, sort_index, sort_value, customer_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [lineId, "默认产品线", "default", now, 0, 0, cid]
  );
  await pool.execute(
    "INSERT INTO iterations (id, name, note, created_at, sort_index, sort_value, customer_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [iterId, "示例迭代", "", now, 0, 0, cid, "规划中"]
  );
  await pool.execute("REPLACE INTO app_settings (k, v, customer_id) VALUES (?, ?, ?)", ["current_iteration_id", iterId, cid]);
}

// 每租户串行锁：writeWorkspace 是 DELETE 全部 + 重新 INSERT 的非原子操作，
// 并发保存会交错（A 先 DELETE，B 读到空表 → short_id 从 1 重新分配 → 目录冲突）。
// 用 per-customer 的 promise 链把同租户的保存串行化，杜绝竞态。
var __workspaceLockChains = {};
function withWorkspaceLock(key, fn) {
  var k = String(key || "");
  var prev = __workspaceLockChains[k] || Promise.resolve();
  var result = prev.then(function () { return fn(); });
  var chain = result.then(function () {}, function () {});
  __workspaceLockChains[k] = chain;
  chain.then(function () { if (__workspaceLockChains[k] === chain) delete __workspaceLockChains[k]; });
  return result;
}

function writeWorkspace(body, customerId) {
  return withWorkspaceLock(customerId, function () { return writeWorkspaceInner(body, customerId); });
}

async function writeWorkspaceInner(body, customerId) {
  var cid = String(customerId || "");
  if (!body || typeof body !== "object") {
    throw new Error("请求体必须是 JSON 对象");
  }
  var productLines = Array.isArray(body.productLines) ? body.productLines : [];
  var iterations = Array.isArray(body.iterations) ? body.iterations : [];
  var documents = Array.isArray(body.documents) ? body.documents : [];
  var settings = body.settings && typeof body.settings === "object" ? body.settings : {};

  validateDocumentsPoolLinks(documents);

  // 快照：用于做文档/迭代状态转移校验,以及 short_id 跨 DELETE/INSERT 保留
  var oldDocs = await allRows("SELECT id, short_id, status, pool_item_ids FROM documents WHERE customer_id = ?", [cid]);
  var oldIters = await allRows("SELECT id, status FROM iterations WHERE customer_id = ?", [cid]);
  var oldPool = await allRows("SELECT id, status FROM requirement_pool WHERE customer_id = ?", [cid]);
  var oldDocMap = {};
  oldDocs.forEach(function (d) { oldDocMap[String(d.id)] = d; });
  var oldIterMap = {};
  oldIters.forEach(function (it) { oldIterMap[String(it.id)] = it; });
  var oldPoolMap = {};
  oldPool.forEach(function (p) { oldPoolMap[String(p.id)] = p; });

  // 校验文档状态转移
  for (var ci = 0; ci < documents.length; ci++) {
    var dc = documents[ci];
    var prevDoc = oldDocMap[String(dc.id)];
    var prevStatus = prevDoc ? prevDoc.status : DOC_DEFAULT;
    var nextStatus = normalizeDocStatus(dc.status);
    var err = checkDocStatusTransition(prevStatus, nextStatus, { fromCascade: false });
    if (err) throw new Error("文档「" + (dc.title || dc.id) + "」状态变更被拒绝：" + err);
    // 关联需求是否合法：新增的关联需求不能是终态/挂起
    var prevPoolIds = prevDoc ? String(prevDoc.pool_item_ids || "").split(",").filter(Boolean) : [];
    var nextPoolIds = normalizeProductLineIds(dc.pool_item_ids, dc.pool_item_id);
    var added = nextPoolIds.filter(function (pid) { return prevPoolIds.indexOf(pid) === -1; });
    for (var ai = 0; ai < added.length; ai++) {
      var poolPrev = oldPoolMap[added[ai]];
      if (poolPrev) {
        var attachErr = checkReqAttachable(poolPrev.status);
        if (attachErr) throw new Error("文档「" + (dc.title || dc.id) + "」关联需求被拒绝：" + attachErr);
      }
    }
  }

  // 校验迭代状态转移（白名单 + 终态守卫）
  for (var iti = 0; iti < iterations.length; iti++) {
    var itc = iterations[iti];
    var prevIter = oldIterMap[String(itc.id)];
    var prevIterStatus = prevIter ? prevIter.status : ITER_DEFAULT;
    var nextIterStatus = normalizeIterStatus(itc.status);
    if (prevIterStatus === "已上线" && nextIterStatus !== "已上线") {
      throw new Error("迭代「" + (itc.name || itc.id) + "」已上线为终态，禁止再变更状态");
    }
  }

  await pool.execute("DELETE FROM documents WHERE customer_id = ?", [cid]);
  await pool.execute("DELETE FROM iterations WHERE customer_id = ?", [cid]);
  await pool.execute("DELETE FROM product_lines WHERE customer_id = ?", [cid]);
  // The workspace owns only this selection. Push credentials and other tenant settings have independent lifecycles.
  await pool.execute("DELETE FROM app_settings WHERE customer_id = ? AND k = 'current_iteration_id'", [cid]);

  for (var pi = 0; pi < productLines.length; pi++) {
    var pl = productLines[pi];
    var sv = parseInt(pl.sort_value, 10);
    var code = String(pl.code != null ? pl.code : "").trim();
    if ((pl.sort_value == null || isNaN(sv) || sv === 0) && /^-?\d+$/.test(code)) {
      sv = parseInt(code, 10);
      code = "";
    }
    await pool.execute(
      "INSERT INTO product_lines (id, name, code, created_at, sort_index, sort_value, customer_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [String(pl.id), String(pl.name || "未命名产品线"), code, String(pl.created_at || isoNow()), 0, isNaN(sv) ? 0 : sv, cid]
    );
  }

  for (var ii = 0; ii < iterations.length; ii++) {
    var it = iterations[ii];
    var svIt = parseInt(it.sort_value, 10);
    var iterStatus = normalizeIterStatus(it.status);
    await pool.execute(
      "INSERT INTO iterations (id, name, note, created_at, sort_index, sort_value, customer_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [String(it.id), String(it.name || "未命名迭代"), String(it.note != null ? it.note : ""), String(it.created_at || isoNow()), 0, isNaN(svIt) ? 0 : svIt, cid, iterStatus]
    );
  }

  // short_id 保留: 已存在的 doc 用旧值; 新 doc 在本租户内分配 max+1 (per-tenant)。
  // 关键: 必须用上面 DELETE 之前的快照 oldDocs 求 max —— 此刻 documents 表已被本函数 DELETE 清空,
  // 直接 SELECT MAX(short_id) 只会得到 NULL → nextDocSid 永远从 1 开始 → 新文档必与既有 short_id=1 文档撞号。
  var maxOldSid = 0;
  oldDocs.forEach(function (od) { var n = Number(od.short_id); if (n > maxOldSid) maxOldSid = n; });
  var nextDocSid = maxOldSid + 1;
  for (var di = 0; di < documents.length; di++) {
    var d = documents[di];
    var lineIds = normalizeProductLineIds(d.product_line_ids, d.product_line_id);
    var primaryLineId = lineIds[0] || String(d.product_line_id || "");
    var poolIds = docPoolItemIds(d);
    var oldEntry = oldDocMap[String(d.id)];
    var docSid = oldEntry && Number(oldEntry.short_id) > 0 ? Number(oldEntry.short_id) : nextDocSid++;
    await pool.execute(
      "INSERT INTO documents (id, short_id, iteration_id, product_line_id, product_line_ids, pool_item_id, pool_item_ids, title, body_md, background_md, status, updated_at, customer_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [String(d.id), docSid, String(d.iteration_id), primaryLineId, lineIds.join(","), poolIds[0] || "", poolIds.join(","), String(d.title || "未命名需求文档"), String(d.body_md != null ? d.body_md : ""), String(d.background_md != null ? d.background_md : ""), normalizeDocStatus(d.status), String(d.updated_at || isoNow()), cid]
    );
  }

  if (settings.current_iteration_id != null && String(settings.current_iteration_id)) {
    await pool.execute("REPLACE INTO app_settings (k, v, customer_id) VALUES (?, ?, ?)", [
      "current_iteration_id",
      String(settings.current_iteration_id),
      cid,
    ]);
  }
  var shortIdForSync = cid ? await getCustomerShortId(cid) : "";
  syncPrdDocuments(await readWorkspace(cid), shortIdForSync);
}

function cleanText(v) {
  return v == null ? "" : String(v);
}

function normalizePoolItem(item) {
  var now = isoNow();
  var id = item && item.id ? String(item.id) : uuid();
  var rawStatus = cleanText(item && item.status);
  return {
    id: id,
    status: rawStatus ? rawStatus : REQ_DEFAULT,
    remark: cleanText(item && item.remark),
    requester: cleanText(item && item.requester),
    business: cleanText(item && item.business),
    type: cleanText(item && item.type),
    summary: cleanText(item && item.summary),
    detail: cleanText(item && item.detail),
    submitted_at: cleanText(item && item.submitted_at),
    expected_launch_at: cleanText(item && item.expected_launch_at),
    customized: cleanText(item && item.customized),
    mrd: cleanText(item && item.mrd),
    value_note: cleanText(item && item.value_note),
    cost_estimate: cleanText(item && item.cost_estimate),
    roi: cleanText(item && item.roi),
    priority: cleanText(item && item.priority),
    iteration_version: cleanText(item && item.iteration_version),
    product_owner: cleanText(item && item.product_owner),
    prd_done_at: cleanText(item && item.prd_done_at),
    launched_at: cleanText(item && item.launched_at),
    internal_review: cleanText(item && item.internal_review),
    prd_url: cleanText(item && item.prd_url),
    tapd_url: cleanText(item && item.tapd_url),
    ui_involved: cleanText(item && item.ui_involved),
    extra_remark: cleanText(item && item.extra_remark),
    created_at: cleanText(item && item.created_at) || now,
    updated_at: cleanText(item && item.updated_at) || now,
  };
}

async function readPool(customerId) {
  var cid = String(customerId || "");
  return {
    items: await allRows(
      "SELECT id, status, remark, requester, business, type, summary, detail, submitted_at, expected_launch_at, customized, mrd, value_note, cost_estimate, roi, priority, iteration_version, product_owner, prd_done_at, launched_at, internal_review, prd_url, tapd_url, ui_involved, extra_remark, created_at, updated_at FROM requirement_pool WHERE customer_id = ? ORDER BY updated_at DESC, created_at DESC", [cid]
    ),
  };
}

async function writePool(body, customerId) {
  var cid = String(customerId || "");
  if (!body || typeof body !== "object") {
    throw new Error("请求体必须是 JSON 对象");
  }
  var items = Array.isArray(body.items) ? body.items : [];

  var oldItems = await allRows("SELECT id, status FROM requirement_pool WHERE customer_id = ?", [cid]);
  var oldMap = {};
  oldItems.forEach(function (p) { oldMap[String(p.id)] = p; });

  // 校验需求状态转移
  for (var ci = 0; ci < items.length; ci++) {
    var raw = items[ci] || {};
    var prev = oldMap[String(raw.id || "")];
    var prevStatus = prev ? prev.status : REQ_DEFAULT;
    var nextStatus = normalizeReqStatus(raw.status);
    var err = checkReqStatusTransition(prevStatus, nextStatus, { fromCascade: false });
    if (err) throw new Error("需求「" + (raw.summary || raw.id) + "」状态变更被拒绝：" + err);
  }

  await pool.execute("DELETE FROM requirement_pool WHERE customer_id = ?", [cid]);
  for (var i = 0; i < items.length; i++) {
    var item = normalizePoolItem(items[i] || {});
    item.status = normalizeReqStatus(item.status);
    await pool.execute(
      "INSERT INTO requirement_pool (id, status, remark, requester, business, type, summary, detail, submitted_at, expected_launch_at, customized, mrd, value_note, cost_estimate, roi, priority, iteration_version, product_owner, prd_done_at, launched_at, internal_review, prd_url, tapd_url, ui_involved, extra_remark, created_at, updated_at, customer_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [item.id, item.status, item.remark, item.requester, item.business, item.type, item.summary, item.detail, item.submitted_at, item.expected_launch_at, item.customized, item.mrd, item.value_note, item.cost_estimate, item.roi, item.priority, item.iteration_version, item.product_owner, item.prd_done_at, item.launched_at, item.internal_review, item.prd_url, item.tapd_url, item.ui_involved, item.extra_remark, item.created_at, item.updated_at, cid]
    );
  }
}

/* ========== 状态联动：反查与级联工具 ========== */

async function findDocumentsByIterationId(cid, iterId) {
  return await allRows(
    "SELECT id, title, status, iteration_id, pool_item_ids FROM documents WHERE customer_id = ? AND iteration_id = ?",
    [String(cid || ""), String(iterId || "")]
  );
}

async function findDocumentsByPoolItemId(cid, poolId) {
  return await allRows(
    "SELECT id, title, status, iteration_id, pool_item_ids FROM documents WHERE customer_id = ? AND FIND_IN_SET(?, pool_item_ids) > 0",
    [String(cid || ""), String(poolId || "")]
  );
}

async function findPoolItemsByIds(cid, ids) {
  var list = (ids || []).map(function (x) { return String(x); }).filter(Boolean);
  if (!list.length) return [];
  var placeholders = list.map(function () { return "?"; }).join(",");
  return await allRows(
    "SELECT id, status, summary FROM requirement_pool WHERE customer_id = ? AND id IN (" + placeholders + ")",
    [String(cid || "")].concat(list)
  );
}

async function findDocumentById(cid, docId) {
  var rows = await allRows(
    "SELECT id, title, status, iteration_id, pool_item_ids FROM documents WHERE customer_id = ? AND id = ?",
    [String(cid || ""), String(docId || "")]
  );
  return rows[0] || null;
}

async function findIterationById(cid, iterId) {
  var rows = await allRows(
    "SELECT id, name, status FROM iterations WHERE customer_id = ? AND id = ?",
    [String(cid || ""), String(iterId || "")]
  );
  return rows[0] || null;
}

function docPoolIdsRaw(doc) {
  if (!doc) return [];
  return String(doc.pool_item_ids || "").split(",").filter(Boolean);
}

function buildPrdChangeSummary(oldContent, newContent) {
  return formatPrdChangeDetail(summarizePrdChapterChanges(oldContent, newContent));
}

async function saveRequirementDocToDisk(documentId, content, customerId) {
  var id = String(documentId || "").trim();
  if (!id) {
    throw new Error("缺少 documentId");
  }
  var loc = await getDocumentPrototypePaths(id, customerId);
  if (!loc) {
    throw new Error("文档不存在");
  }
  var filePath = loc.requirementFile;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  var oldContent = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  var newContent = String(content == null ? "" : content);
  if (oldContent === newContent) {
    return { path: filePath, changeSummary: "", changed: false };
  }
  var changeSummary = buildPrdChangeSummary(oldContent, newContent);
  fs.writeFileSync(filePath, newContent, "utf8");
  return { path: filePath, changeSummary: changeSummary, changed: true };
}

/* ========== Knowledge Base ========== */

var KNOWLEDGE_DEFAULT_REF_KB_NAME = "项目参考库";
var KNOWLEDGE_REF_SKIP_DIRS = {
  ".git": true,
  node_modules: true,
  dist: true,
  ".nuxt": true,
  coverage: true,
  ".cache": true,
  ".next": true,
  build: true,
  ".output": true,
  ".svn": true,
  ".idea": true,
  ".vscode": true,
};

var KNOWLEDGE_ALLOWED_EXT = {
  pdf: true,
  doc: true,
  docx: true,
  xls: true,
  xlsx: true,
  ppt: true,
  pptx: true,
  html: true,
  htm: true,
  md: true,
  markdown: true,
  txt: true,
  csv: true,
  zip: true,
  js: true,
  ts: true,
  jsx: true,
  tsx: true,
  vue: true,
  json: true,
  css: true,
  scss: true,
  less: true,
  py: true,
  java: true,
  go: true,
  rs: true,
  php: true,
  rb: true,
  sql: true,
  yml: true,
  yaml: true,
  xml: true,
  sh: true,
  ps1: true,
  bat: true,
  c: true,
  cpp: true,
  h: true,
  hpp: true,
  cs: true,
  swift: true,
  kt: true,
  m: true,
  mm: true,
  r: true,
  lua: true,
  pl: true,
  scala: true,
  dart: true,
  lock: true,
  env: true,
  ini: true,
  toml: true,
  conf: true,
  cfg: true,
  properties: true,
  gitignore: true,
  dockerfile: true,
};

function knowledgeExtOfName(name) {
  var base = path.basename(String(name || "").trim());
  var lower = base.toLowerCase();
  if (lower === "dockerfile") return "dockerfile";
  if (lower === ".gitignore") return "gitignore";
  var dot = lower.lastIndexOf(".");
  if (dot < 0) return "";
  return lower.slice(dot + 1);
}

function isAllowedKnowledgeFilename(name) {
  var ext = knowledgeExtOfName(name);
  return !!ext && !!KNOWLEDGE_ALLOWED_EXT[ext];
}

function safeKnowledgeFilename(name) {
  var base = path.basename(String(name || "file").trim());
  base = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  if (!base || base === "." || base === "..") base = "file";
  return base.slice(0, 200);
}

function uniqueKnowledgeFilename(dir, filename) {
  var target = path.join(dir, filename);
  if (!fs.existsSync(target)) return filename;
  var ext = path.extname(filename);
  var stem = path.basename(filename, ext) || "file";
  return stem + "-" + Date.now() + ext;
}

function guessKnowledgeMime(name) {
  var ext = knowledgeExtOfName(name);
  var map = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    html: "text/html",
    htm: "text/html",
    md: "text/markdown",
    markdown: "text/markdown",
    txt: "text/plain",
    csv: "text/csv",
    zip: "application/zip",
    json: "application/json",
    js: "text/javascript",
    ts: "text/typescript",
    vue: "text/plain",
    css: "text/css",
    xml: "application/xml",
    yml: "text/yaml",
    yaml: "text/yaml",
  };
  return map[ext] || "application/octet-stream";
}

function parseProductLineIdsJson(raw) {
  try {
    var arr = JSON.parse(String(raw || "[]"));
    return Array.isArray(arr) ? arr.map(function (x) { return String(x || ""); }).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function rowToKnowledgeBase(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || "",
    product_line_ids: parseProductLineIdsJson(row.product_line_ids),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function rowToKnowledgeFile(row) {
  return {
    id: row.id,
    knowledge_base_id: row.knowledge_base_id,
    original_name: row.original_name,
    mime: row.mime || "",
    size_bytes: Number(row.size_bytes) || 0,
    storage_kind: row.storage_kind || "managed",
    storage_path: row.storage_path || "",
    created_at: row.created_at,
  };
}

async function listKnowledgeBases(customerId) {
  var cid = String(customerId || "");
  var rows = await allRows(
    "SELECT id, name, description, product_line_ids, created_at, updated_at FROM knowledge_bases WHERE customer_id = ? ORDER BY updated_at DESC, created_at DESC",
    [cid]
  );
  return rows.map(rowToKnowledgeBase);
}

async function getKnowledgeBaseById(kbId, customerId) {
  var id = String(kbId || "").trim();
  if (!id) return null;
  var cid = String(customerId || "");
  var [rows] = await pool.execute(
    "SELECT id, name, description, product_line_ids, created_at, updated_at FROM knowledge_bases WHERE id = ? AND customer_id = ?",
    [id, cid]
  );
  if (!rows.length) return null;
  return rowToKnowledgeBase(rows[0]);
}

async function listKnowledgeFiles(kbId, customerId) {
  var cid = String(customerId || "");
  var rows = await allRows(
    "SELECT id, knowledge_base_id, original_name, mime, size_bytes, storage_kind, storage_path, created_at FROM knowledge_files WHERE knowledge_base_id = ? AND customer_id = ? ORDER BY created_at DESC",
    [kbId, cid]
  );
  return rows.map(rowToKnowledgeFile);
}

async function getKnowledgeFileById(fileId, kbId, customerId) {
  var fid = String(fileId || "").trim();
  var kid = String(kbId || "").trim();
  var cid = String(customerId || "");
  var [rows] = await pool.execute(
    "SELECT id, knowledge_base_id, original_name, mime, size_bytes, storage_kind, storage_path, created_at FROM knowledge_files WHERE id = ? AND knowledge_base_id = ? AND customer_id = ?",
    [fid, kid, cid]
  );
  if (!rows.length) return null;
  return rowToKnowledgeFile(rows[0]);
}

function safeKnowledgeBaseFolderName(name) {
  return safePrdName(name || "知识库");
}

/** 知识库磁盘目录：reference/{short_id}/{知识库名称}/ */
async function knowledgeBaseStorageDir(customerId, kbId, kbName) {
  var sid = await getCustomerShortId(customerId);
  if (!sid) sid = "0";
  ensureCustomerReferenceRoot(sid);
  var folder = safeKnowledgeBaseFolderName(kbName);
  var dir = path.join(customerReferenceRoot(sid), folder);
  var metaPath = path.join(dir, ".kb-id");
  if (fs.existsSync(dir) && fs.existsSync(metaPath)) {
    try {
      var existingId = String(fs.readFileSync(metaPath, "utf8") || "").trim();
      if (existingId && existingId !== String(kbId)) {
        folder = folder + "_" + String(kbId).slice(0, 8);
        dir = path.join(customerReferenceRoot(sid), folder);
        metaPath = path.join(dir, ".kb-id");
      }
    } catch (e) {}
  }
  return { dir: dir, folder: folder, shortId: sid, metaPath: metaPath };
}

async function ensureKnowledgeBaseStorageDir(customerId, kbId, kbName) {
  var info = await knowledgeBaseStorageDir(customerId, kbId, kbName);
  fs.mkdirSync(info.dir, { recursive: true });
  try {
    fs.writeFileSync(info.metaPath, String(kbId), "utf8");
  } catch (e) {}
  return info;
}

async function renameKnowledgeBaseStorageDir(customerId, kbId, oldName, newName) {
  var sid = await getCustomerShortId(customerId);
  if (!sid) return;
  var oldFolder = safeKnowledgeBaseFolderName(oldName);
  var oldDir = path.join(customerReferenceRoot(sid), oldFolder);
  var info = await ensureKnowledgeBaseStorageDir(customerId, kbId, newName);
  if (fs.existsSync(oldDir) && path.resolve(oldDir) !== path.resolve(info.dir)) {
    try {
      if (!fs.existsSync(info.dir)) {
        fs.renameSync(oldDir, info.dir);
      } else {
        var entries = fs.readdirSync(oldDir, { withFileTypes: true });
        entries.forEach(function (ent) {
          if (ent.name === ".kb-id") return;
          var src = path.join(oldDir, ent.name);
          var dest = path.join(info.dir, ent.name);
          if (!fs.existsSync(dest)) fs.renameSync(src, dest);
        });
        fs.rmSync(oldDir, { recursive: true, force: true });
      }
      fs.writeFileSync(info.metaPath, String(kbId), "utf8");
    } catch (e) {}
  }
}

function relPathUnderProject(absPath) {
  return path.relative(PROJECT_ROOT, absPath).split(path.sep).join("/");
}

/** 租户 reference 根目录：reference/{short_id}/，与 prd/{short_id}/ 对齐 */
function customerReferenceRoot(customerShortId) {
  return path.join(REFERENCE_ROOT, String(customerShortId || ""));
}

function ensureCustomerReferenceRoot(customerShortId) {
  var root = customerReferenceRoot(customerShortId);
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  return root;
}

function isReferenceTenantSegment(name) {
  return /^\d+$/.test(String(name || ""));
}

/**
 * 将 reference/ 根下散落的历史目录/文件迁入 reference/{adminShortId}/
 */
/**
 * PRD 目录改用 D{short_id} 命名。把每个 doc 对应的老目录 (无论是 {title} / {title}-{id8})
 * 重命名为 prd/{short_id}/D{doc.short_id}/。
 */
async function migratePrdFoldersToShortIdName() {
  if (!fs.existsSync(PRD_ROOT)) return;
  var [docs] = await pool.execute(
    "SELECT id, short_id, title, customer_id FROM documents WHERE short_id > 0"
  );
  if (!docs.length) return;
  var shortIdCache = {};
  async function getSid(cid) {
    if (cid in shortIdCache) return shortIdCache[cid];
    shortIdCache[cid] = cid ? await getCustomerShortId(cid) : "";
    return shortIdCache[cid];
  }
  var renamed = 0;
  for (var i = 0; i < docs.length; i++) {
    var d = docs[i];
    var sid = await getSid(d.customer_id || "");
    var customerPrdRoot = sid ? path.join(PRD_ROOT, sid) : PRD_ROOT;
    if (!fs.existsSync(customerPrdRoot)) continue;
    var newName = prdDocFolderName(Number(d.short_id));
    if (!newName) continue;
    var newPath = path.join(customerPrdRoot, newName);
    if (fs.existsSync(newPath)) continue; // 已迁移
    // 候选: 新→老顺序
    var candidates = [
      prdFolderSlug(d.title, d.id), // {title}-{id8}
      safePrdName(d.title),          // 纯 title
    ];
    var fromName = "";
    for (var c = 0; c < candidates.length; c++) {
      var p = path.join(customerPrdRoot, candidates[c]);
      if (fs.existsSync(p) && p !== newPath) { fromName = candidates[c]; break; }
    }
    if (!fromName) continue; // 没生成过目录
    var fromPath = path.join(customerPrdRoot, fromName);
    try {
      fs.renameSync(fromPath, newPath);
      renamed += 1;
      console.log("[prd-migration-v2] " + (sid ? sid + "/" : "") + fromName + " -> " + newName + " (doc " + d.id + ")");
    } catch (eRename) {
      console.warn("[prd-migration-v2] 重命名失败 " + fromName + " -> " + newName + ":", eRename && eRename.message);
    }
  }
  if (renamed) console.log("[prd-migration-v2] 重命名 " + renamed + " 个目录到 D{short_id} 格式");
}

async function migrateReferenceFoldersToShortId() {
  var adminId = await findAdminCustomerId();
  if (!adminId) return;
  var adminShortId = await getCustomerShortId(adminId);
  if (!adminShortId) return;
  if (!fs.existsSync(REFERENCE_ROOT)) {
    fs.mkdirSync(REFERENCE_ROOT, { recursive: true });
  }
  var adminRefRoot = ensureCustomerReferenceRoot(adminShortId);
  try {
    var entries = fs.readdirSync(REFERENCE_ROOT, { withFileTypes: true });
    entries.forEach(function (entry) {
      if (entry.name === adminShortId && entry.isDirectory()) return;
      if (entry.isDirectory() && isReferenceTenantSegment(entry.name)) return;
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.name)) return;
      var src = path.join(REFERENCE_ROOT, entry.name);
      var dest = path.join(adminRefRoot, entry.name);
      if (!fs.existsSync(dest)) {
        fs.renameSync(src, dest);
        console.log("[reference] 迁移: " + entry.name + " -> reference/" + adminShortId + "/");
      } else if (entry.isDirectory()) {
        try {
          var subEntries = fs.readdirSync(src, { withFileTypes: true });
          subEntries.forEach(function (sub) {
            var subSrc = path.join(src, sub.name);
            var subDest = path.join(dest, sub.name);
            if (!fs.existsSync(subDest)) {
              fs.renameSync(subSrc, subDest);
            }
          });
          fs.rmSync(src, { recursive: true, force: true });
          console.log("[reference] 合并目录: " + entry.name + " -> reference/" + adminShortId + "/");
        } catch (e) {}
      }
    });
  } catch (e) {
    console.error("[reference] 文件夹迁移失败:", e && e.message ? e.message : e);
  }
}

/** 将 knowledge_files 中旧的 reference/xxx 路径改为 reference/{short_id}/xxx */
async function migrateKnowledgeReferenceStoragePaths() {
  if (!pool) return;
  var rows = await allRows(
    "SELECT id, storage_path, customer_id FROM knowledge_files WHERE storage_kind = 'reference'"
  );
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var rel = String(row.storage_path || "").replace(/\\/g, "/");
    if (!rel.startsWith("reference/")) continue;
    var parts = rel.split("/").filter(Boolean);
    if (parts.length >= 2 && isReferenceTenantSegment(parts[1])) continue;
    var cid = row.customer_id || (await findAdminCustomerId());
    var sid = cid ? await getCustomerShortId(cid) : "";
    if (!sid) sid = await getCustomerShortId(await findAdminCustomerId());
    if (!sid) continue;
    var rest = parts.slice(1).join("/");
    var newPath = "reference/" + sid + (rest ? "/" + rest : "");
    try {
      await pool.execute("UPDATE knowledge_files SET storage_path = ? WHERE id = ?", [newPath, row.id]);
    } catch (e) {}
  }
}

/** 将 reference/{sid}/ 下内容归入各知识库子目录，并迁移旧 knowledge/ 上传路径 */
async function migrateKnowledgeFilesIntoKbFolders() {
  if (!pool) return;
  var bases = await allRows("SELECT id, name, customer_id FROM knowledge_bases");
  var folderByKb = {};
  for (var bi = 0; bi < bases.length; bi++) {
    var kb = bases[bi];
    var info = await ensureKnowledgeBaseStorageDir(kb.customer_id, kb.id, kb.name);
    folderByKb[kb.id] = info;
    var sid = info.shortId;
    var oldManagedRoot = path.join(KB_ROOT, sid, kb.id);
    if (fs.existsSync(oldManagedRoot)) {
      try {
        var stack = [oldManagedRoot];
        while (stack.length) {
          var cur = stack.pop();
          var ents = fs.readdirSync(cur, { withFileTypes: true });
          for (var ei = 0; ei < ents.length; ei++) {
            var ent = ents[ei];
            var full = path.join(cur, ent.name);
            if (ent.isDirectory()) {
              stack.push(full);
              continue;
            }
            var dest = path.join(info.dir, ent.name);
            if (!fs.existsSync(dest)) {
              fs.mkdirSync(path.dirname(dest), { recursive: true });
              fs.renameSync(full, dest);
            }
          }
        }
        fs.rmSync(oldManagedRoot, { recursive: true, force: true });
      } catch (e) {}
    }
  }

  for (var bj = 0; bj < bases.length; bj++) {
    var kb2 = bases[bj];
    var info2 = folderByKb[kb2.id];
    if (!info2) continue;
    var kbPrefix = "reference/" + info2.shortId + "/" + info2.folder + "/";
    var tenantPrefix = "reference/" + info2.shortId + "/";
    var files = await allRows(
      "SELECT id, storage_path, storage_kind FROM knowledge_files WHERE knowledge_base_id = ?",
      [kb2.id]
    );
    for (var fi = 0; fi < files.length; fi++) {
      var f = files[fi];
      var rel = String(f.storage_path || "").replace(/\\/g, "/");
      if (!rel || rel.startsWith(kbPrefix)) continue;
      var newRel = "";
      if (rel.startsWith("knowledge/")) {
        newRel = kbPrefix + path.basename(rel);
      } else if (rel.startsWith(tenantPrefix)) {
        var rest = rel.slice(tenantPrefix.length);
        var restParts = rest.split("/").filter(Boolean);
        if (restParts.length && restParts[0] === info2.folder) continue;
        newRel = kbPrefix + rest;
      }
      if (!newRel) continue;
      var oldAbs = path.resolve(PROJECT_ROOT, rel);
      var newAbs = path.resolve(PROJECT_ROOT, newRel);
      if (fs.existsSync(oldAbs) && !fs.existsSync(newAbs)) {
        try {
          fs.mkdirSync(path.dirname(newAbs), { recursive: true });
          fs.renameSync(oldAbs, newAbs);
        } catch (e) {}
      }
      try {
        await pool.execute("UPDATE knowledge_files SET storage_path = ? WHERE id = ?", [newRel, f.id]);
      } catch (e) {}
    }
  }

  var byCustomer = {};
  for (var bk = 0; bk < bases.length; bk++) {
    var cid = bases[bk].customer_id;
    if (!byCustomer[cid]) byCustomer[cid] = [];
    byCustomer[cid].push(bases[bk]);
  }
  Object.keys(byCustomer).forEach(function (customerId) {
    var list = byCustomer[customerId];
    if (!list.length) return;
    var sid2 = folderByKb[list[0].id] ? folderByKb[list[0].id].shortId : "";
    if (!sid2) return;
    var refRoot = customerReferenceRoot(sid2);
    if (!fs.existsSync(refRoot)) return;
    var reserved = {};
    list.forEach(function (k) {
      var inf = folderByKb[k.id];
      if (inf) reserved[inf.folder] = true;
    });
    var defaultKb = list.find(function (k) {
      return k.name === KNOWLEDGE_DEFAULT_REF_KB_NAME;
    });
    if (!defaultKb) return;
    var defInfo = folderByKb[defaultKb.id];
    if (!defInfo) return;
    try {
      var topEntries = fs.readdirSync(refRoot, { withFileTypes: true });
      topEntries.forEach(function (entry) {
        if (entry.name === ".kb-id") return;
        if (reserved[entry.name]) return;
        var src = path.join(refRoot, entry.name);
        var dest = path.join(defInfo.dir, entry.name);
        if (!fs.existsSync(dest)) {
          fs.renameSync(src, dest);
          console.log("[reference] 归入「" + KNOWLEDGE_DEFAULT_REF_KB_NAME + "」: " + entry.name);
        } else if (entry.isDirectory()) {
          try {
            var subs = fs.readdirSync(src, { withFileTypes: true });
            subs.forEach(function (sub) {
              var subSrc = path.join(src, sub.name);
              var subDest = path.join(dest, sub.name);
              if (!fs.existsSync(subDest)) fs.renameSync(subSrc, subDest);
            });
            fs.rmSync(src, { recursive: true, force: true });
          } catch (e) {}
        }
      });
    } catch (e) {}
  });
  console.log("[reference] 知识库子目录结构迁移完成");
}

async function resolveKnowledgeAbsolutePath(fileRow, customerId) {
  var rel = String(fileRow.storage_path || "").replace(/\\/g, "/");
  if (!rel) return "";
  if (customerId) {
    var sid = await getCustomerShortId(customerId);
    if (sid) {
      var tenantPrefix = "reference/" + sid + "/";
      var legacyKnowledge = rel.startsWith("knowledge/" + sid + "/");
      var underTenant = rel.startsWith(tenantPrefix) || rel === "reference/" + sid;
      if (!underTenant && !legacyKnowledge) {
        if (rel.startsWith("reference/") && !isReferenceTenantSegment(rel.split("/")[1] || "")) {
          return "";
        }
      }
    }
  }
  var abs = path.resolve(PROJECT_ROOT, rel);
  var rootNorm = path.resolve(PROJECT_ROOT);
  if (!abs.startsWith(rootNorm)) return "";
  return abs;
}

async function knowledgeFileExistsInDb(kbId, storagePath) {
  var [rows] = await pool.execute(
    "SELECT id FROM knowledge_files WHERE knowledge_base_id = ? AND storage_path = ? LIMIT 1",
    [kbId, storagePath]
  );
  return rows.length > 0;
}

async function findReferenceKnowledgeBase(adminId) {
  var [rows] = await pool.execute(
    "SELECT id, name, description, product_line_ids, created_at, updated_at FROM knowledge_bases WHERE customer_id = ? AND name = ? LIMIT 1",
    [adminId, KNOWLEDGE_DEFAULT_REF_KB_NAME]
  );
  if (rows.length) return rowToKnowledgeBase(rows[0]);
  return null;
}

function walkReferenceFiles(dir, onFile) {
  if (!fs.existsSync(dir)) return;
  var stack = [dir];
  while (stack.length) {
    var current = stack.pop();
    var entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (e) {
      continue;
    }
    for (var i = 0; i < entries.length; i++) {
      var ent = entries[i];
      var full = path.join(current, ent.name);
      if (ent.isDirectory()) {
        if (KNOWLEDGE_REF_SKIP_DIRS[ent.name]) continue;
        stack.push(full);
        continue;
      }
      if (!ent.isFile()) continue;
      onFile(full);
    }
  }
}

async function importReferenceDirForCustomer(customerId, refRoot, kbId, kbName) {
  var cid = String(customerId || "");
  if (!cid || !fs.existsSync(refRoot)) return { count: 0, skipped: 0, pending: 0 };
  await ensureKnowledgeBaseStorageDir(cid, kbId, kbName);
  var imported = await getAppSettingValue("knowledge_reference_imported", cid);
  if (imported === "1" || imported === "done") {
    return { count: 0, skipped: 0, pending: 0, skippedImport: true };
  }
  var kb = await findReferenceKnowledgeBase(cid);
  if (!kb) return { count: 0, skipped: 0, pending: 0, skippedImport: true };
  var kbId = kb.id;
  var pending = [];
  var skipped = 0;
  walkReferenceFiles(refRoot, function (absPath) {
    var rel = path.relative(PROJECT_ROOT, absPath).split(path.sep).join("/");
    if (!rel || rel.indexOf("..") >= 0) return;
    var name = path.basename(absPath);
    if (!isAllowedKnowledgeFilename(name)) {
      skipped++;
      return;
    }
    pending.push({ absPath: absPath, rel: rel, name: name });
  });
  var count = 0;
  for (var i = 0; i < pending.length; i++) {
    var item = pending[i];
    try {
      if (await knowledgeFileExistsInDb(kbId, item.rel)) continue;
      var st = fs.statSync(item.absPath);
      await pool.execute(
        "INSERT INTO knowledge_files ( id, knowledge_base_id, original_name, mime, size_bytes, storage_kind, storage_path, customer_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          uuid(),
          kbId,
          item.name,
          guessKnowledgeMime(item.name),
          st.size,
          "reference",
          item.rel,
          cid,
          isoNow(),
        ]
      );
      count++;
      if (count % 500 === 0) {
        console.log("[knowledge] 已登记 " + count + " / " + pending.length + " 个文件…");
      }
    } catch (e) {}
  }
  await pool.execute("REPLACE INTO app_settings (k, v, customer_id) VALUES (?, ?, ?)", [
    "knowledge_reference_imported",
    "1",
    cid,
  ]);
  return { count: count, skipped: skipped, pending: pending.length };
}

async function migrateImportReferenceToKnowledgeBase() {
  if (!pool) return;
  if (!fs.existsSync(REFERENCE_ROOT)) {
    fs.mkdirSync(REFERENCE_ROOT, { recursive: true });
  }
  // 只为主账号建 reference/{short_id}/，子账号必须复用主账号目录。
  var customers = await allRows("SELECT id, account_kind FROM customers WHERE account_kind = ? OR account_kind IS NULL OR account_kind = '' ORDER BY created_at ASC", [ACCOUNT_KIND_OWNER]);
  var totalCount = 0;
  for (var ci = 0; ci < customers.length; ci++) {
    var cid = customers[ci].id;
    var sid = await getCustomerShortId(cid);
    if (!sid) continue;
    var refRoot = customerReferenceRoot(sid);
    ensureCustomerReferenceRoot(sid);
    var imported = await getAppSettingValue("knowledge_reference_imported", cid);
    if (imported === "1" || imported === "done") continue;
    var scanKb = await findReferenceKnowledgeBase(cid);
    if (!scanKb) continue;
    var storage = await ensureKnowledgeBaseStorageDir(cid, scanKb.id, scanKb.name);
    if (!fs.existsSync(storage.dir)) {
      await pool.execute("REPLACE INTO app_settings (k, v, customer_id) VALUES (?, ?, ?)", [
        "knowledge_reference_imported",
        "1",
        cid,
      ]);
      continue;
    }
    console.log("[knowledge] 开始扫描 reference/" + sid + "/" + storage.folder + "/ …");
    var result = await importReferenceDirForCustomer(cid, storage.dir, scanKb.id, scanKb.name);
    if (result.skippedImport) continue;
    totalCount += result.count || 0;
    console.log(
      "[knowledge] reference/" +
        sid +
        "/ 扫描完成，新登记 " +
        (result.count || 0) +
        " 个文件（候选 " +
        (result.pending || 0) +
        "，扩展名跳过 " +
        (result.skipped || 0) +
        "）"
    );
  }
  if (!totalCount && customers.length) {
    console.log("[knowledge] reference 租户目录扫描结束（无新增或均已导入）");
  }
}

var __referenceImportRunning = false;
function scheduleReferenceKnowledgeImport() {
  if (__referenceImportRunning) return;
  __referenceImportRunning = true;
  setImmediate(function () {
    migrateImportReferenceToKnowledgeBase()
      .catch(function (e) {
        console.error("[knowledge] reference 导入失败:", e && e.message ? e.message : e);
      })
      .finally(function () {
        __referenceImportRunning = false;
      });
  });
}

var knowledgeUploadStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    var dir = req._knowledgeUploadDir;
    if (!dir) {
      cb(new Error("上传目录未就绪"));
      return;
    }
    try {
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    } catch (e) {
      cb(e);
    }
  },
  filename: function (req, file, cb) {
    var safe = safeKnowledgeFilename(file.originalname);
    var dir = req._knowledgeUploadDir || "";
    cb(null, uniqueKnowledgeFilename(dir, safe));
  },
});

var knowledgeUpload = multer({
  storage: knowledgeUploadStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    if (!isAllowedKnowledgeFilename(file.originalname)) {
      cb(new Error("不支持的文件类型"));
      return;
    }
    cb(null, true);
  },
});

// ===== PRD 文档附件：磁盘存储于 {prd 文档目录}/附件/，元数据存 doc_attachments =====
// multer/busboy 默认以 latin1 解析 multipart 文件名，中文会乱码；此处尝试还原为 UTF-8
function fixUploadFilename(name) {
  var s = String(name || "");
  try {
    var decoded = Buffer.from(s, "latin1").toString("utf8");
    if (decoded && decoded.indexOf("�") === -1) return decoded;
  } catch (e) {}
  return s;
}

var attachmentUploadStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    var dir = req._attachmentUploadDir;
    if (!dir) {
      cb(new Error("上传目录未就绪"));
      return;
    }
    try {
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    } catch (e) {
      cb(e);
    }
  },
  filename: function (req, file, cb) {
    var safe = safeKnowledgeFilename(fixUploadFilename(file.originalname));
    cb(null, uniqueKnowledgeFilename(req._attachmentUploadDir || "", safe));
  },
});

var attachmentUpload = multer({
  storage: attachmentUploadStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
});

// 解析 documentId → 文档目录，并准备 附件/ 子目录（multer 跑之前执行，documentId 须走 query）
async function prepareAttachmentUpload(req, res, next) {
  try {
    var id = String((req.query && req.query.documentId) || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    req._attachmentDocId = id;
    req._attachmentLoc = loc;
    req._attachmentUploadDir = path.join(loc.folder, "附件");
    next();
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
}

// 把 doc_attachments 行整理成前端友好结构（不暴露磁盘绝对路径）
function shapeAttachmentRow(row) {
  return {
    id: row.id,
    documentId: row.document_id,
    kind: row.kind,
    name: row.name,
    url: row.kind === "url" ? row.url : "",
    originalName: row.original_name,
    mime: row.mime,
    sizeBytes: Number(row.size_bytes || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

var KNOWLEDGE_CATEGORY_RE = /^[A-Za-z0-9_\-一-龥]{1,64}$/;
var KNOWLEDGE_RESERVED_CATEGORIES = new Set(["all", "..", "."]);

function sanitizeKnowledgeCategory(input) {
  var raw = String(input == null ? "" : input).trim();
  if (!raw) return "";
  if (KNOWLEDGE_RESERVED_CATEGORIES.has(raw)) return "";
  if (!KNOWLEDGE_CATEGORY_RE.test(raw)) return "";
  return raw;
}

// 将上传时的相对子目录(如 goproxy-admin-web/src)逐段校验后拼回。
// 任意一段非法(含 .. / . / 非法字符)即视为整体非法,返回 null。
function sanitizeKnowledgeSubpath(input) {
  var raw = String(input == null ? "" : input).replace(/\\/g, "/").trim();
  if (!raw) return "";
  var segs = raw.split("/").filter(Boolean);
  var out = [];
  for (var i = 0; i < segs.length; i++) {
    var seg = sanitizeKnowledgeCategory(segs[i]);
    if (!seg) return null;
    out.push(seg);
  }
  return out.join("/");
}

async function prepareKnowledgeUpload(req, res, next) {
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    var storage = await ensureKnowledgeBaseStorageDir(req.customerId, kb.id, kb.name);
    var category = sanitizeKnowledgeCategory(req.query && req.query.category);
    var subdir = sanitizeKnowledgeSubpath(req.query && req.query.subdir);
    if (subdir === null) {
      res.status(400).json({ error: "非法的子目录路径" });
      return;
    }
    var targetDir = storage.dir;
    if (category) targetDir = path.join(targetDir, category);
    if (subdir) targetDir = path.join(targetDir, subdir);
    if (category || subdir) {
      try {
        fs.mkdirSync(targetDir, { recursive: true });
      } catch (e) {
        res.status(500).json({ error: "无法创建目标目录：" + (e && e.message ? e.message : e) });
        return;
      }
    }
    req._knowledgeUploadDir = targetDir;
    req._knowledgeUploadCategory = category;
    req._knowledgeUploadSubdir = subdir;
    req._knowledgeKb = kb;
    req._knowledgeStorage = storage;
    next();
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
}

app.get("/healthz", function (req, res) {
  res.status(200).json({ status: "ok" });
});

/* ========== Auth System ========== */

var JWT_SECRET = String(process.env.JWT_SECRET || "CHANGE_ME_JWT_SECRET").trim();
var TOKEN_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(pwd) {
  return crypto.createHash("sha256").update(pwd + JWT_SECRET).digest("hex");
}

function generateToken(payload) {
  var header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  var body = Buffer.from(JSON.stringify(Object.assign({}, payload, { exp: Date.now() + TOKEN_EXPIRE_MS }))).toString("base64url");
  var sig = crypto.createHmac("sha256", JWT_SECRET).update(header + "." + body).digest("base64url");
  return header + "." + body + "." + sig;
}

var SSO_PICK_TOKEN_TTL_MS = 10 * 60 * 1000;

function generateSsoPickToken(payload) {
  var header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  var body = Buffer.from(JSON.stringify(Object.assign({}, payload, { exp: Date.now() + SSO_PICK_TOKEN_TTL_MS }))).toString("base64url");
  var sig = crypto.createHmac("sha256", JWT_SECRET).update(header + "." + body).digest("base64url");
  return header + "." + body + "." + sig;
}

function verifyToken(token) {
  if (!token) return null;
  var parts = token.split(".");
  if (parts.length !== 3) return null;
  var sig = crypto.createHmac("sha256", JWT_SECRET).update(parts[0] + "." + parts[1]).digest("base64url");
  if (sig !== parts[2]) return null;
  try {
    var payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (payload.exp && payload.exp < Date.now()) return null;
    return payload;
  } catch (e) { return null; }
}

// ---- 原型只读分享链接 ----
// 公开（无需登录）的纯只读分享：签名 token 绑定单个 documentId + 可轮换的 share_id。
// 撤销时轮换 doc_shares.share_id，旧 token 立即失效；token 本身不设过期（长期有效）。
function generateShareToken(documentId, customerId, shareId) {
  var header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  var body = Buffer.from(
    JSON.stringify({
      typ: "share",
      documentId: String(documentId || ""),
      customerId: String(customerId || ""),
      sid: String(shareId || ""),
    })
  ).toString("base64url");
  var sig = crypto.createHmac("sha256", JWT_SECRET).update(header + "." + body).digest("base64url");
  return header + "." + body + "." + sig;
}

function verifyShareToken(token) {
  if (!token) return null;
  var parts = String(token).split(".");
  if (parts.length !== 3) return null;
  var sig = crypto.createHmac("sha256", JWT_SECRET).update(parts[0] + "." + parts[1]).digest("base64url");
  if (sig !== parts[2]) return null;
  try {
    var payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!payload || payload.typ !== "share") return null;
    return payload;
  } catch (e) { return null; }
}

async function loadDocShare(documentId) {
  if (!pool) return null;
  var [rows] = await pool.execute(
    "SELECT document_id, customer_id, share_id, enabled FROM doc_shares WHERE document_id = ?",
    [String(documentId || "")]
  );
  return rows && rows[0] ? rows[0] : null;
}

async function upsertDocShare(documentId, customerId, shareId, enabled) {
  var now = isoNow();
  await pool.execute(
    "INSERT INTO doc_shares (document_id, customer_id, share_id, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) " +
      "ON DUPLICATE KEY UPDATE customer_id = VALUES(customer_id), share_id = VALUES(share_id), enabled = VALUES(enabled), updated_at = VALUES(updated_at)",
    [String(documentId || ""), String(customerId || ""), String(shareId || ""), enabled ? 1 : 0, now, now]
  );
}

function buildShareUrl(origin, documentId, token) {
  var base = String(origin || "").replace(/\/+$/, "");
  return (
    base +
    "/prototype-preview.html?documentId=" +
    encodeURIComponent(String(documentId || "")) +
    "&share=" +
    encodeURIComponent(String(token || ""))
  );
}

// ---- 预览台一次性票 + 短期会话 Cookie ----
// 用于 /prototype-preview.html：前端先用主 JWT 换 ticket，再带 ticket 打开预览页；
// 服务端校验 ticket（单次、60s）后下发 HttpOnly 短期 JWT 作为会话凭证，避免主 JWT 出现在 URL。
// 注意：ticket 存内存 Map，仅适用于单实例部署；多实例需替换为 Redis 等共享存储。
var PREVIEW_TICKET_TTL_MS = 60 * 1000;
var PREVIEW_JWT_TTL_MS = 8 * 60 * 60 * 1000;
var PREVIEW_COOKIE_NAME = "pm_preview_token";
var __previewTickets = new Map();

function generatePreviewToken(payload) {
  var header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  var body = Buffer.from(JSON.stringify(Object.assign({}, payload, { exp: Date.now() + PREVIEW_JWT_TTL_MS }))).toString("base64url");
  var sig = crypto.createHmac("sha256", JWT_SECRET).update(header + "." + body).digest("base64url");
  return header + "." + body + "." + sig;
}

function issuePreviewTicket(payload) {
  var ticket = crypto.randomBytes(24).toString("base64url");
  __previewTickets.set(ticket, {
    documentId: String(payload.documentId || ""),
    customerId: String(payload.customerId || ""),
    expiresAt: Date.now() + PREVIEW_TICKET_TTL_MS,
    used: false,
  });
  if (__previewTickets.size > 1000) {
    var now = Date.now();
    __previewTickets.forEach(function (v, k) {
      if (v.used || v.expiresAt < now) __previewTickets.delete(k);
    });
  }
  return ticket;
}

function consumePreviewTicket(ticket) {
  if (!ticket) return null;
  var rec = __previewTickets.get(ticket);
  if (!rec) return null;
  if (rec.used) return null;
  if (rec.expiresAt < Date.now()) {
    __previewTickets.delete(ticket);
    return null;
  }
  rec.used = true;
  var gcTimer = setTimeout(function () { __previewTickets.delete(ticket); }, 5 * 60 * 1000);
  if (gcTimer && typeof gcTimer.unref === "function") gcTimer.unref();
  return rec;
}

function parseRequestCookies(req) {
  var raw = String((req && req.headers && req.headers.cookie) || "");
  var out = {};
  if (!raw) return out;
  raw.split(";").forEach(function (part) {
    var idx = part.indexOf("=");
    if (idx < 0) return;
    var k = part.slice(0, idx).trim();
    var v = part.slice(idx + 1).trim();
    if (!k) return;
    try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; }
  });
  return out;
}

function readBearerOrPreviewToken(req) {
  var authHeader = (req && req.headers && req.headers.authorization) || "";
  var t = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (t) return t;
  var cookies = parseRequestCookies(req);
  return String(cookies[PREVIEW_COOKIE_NAME] || "");
}

function isHttpsRequest(req) {
  try {
    if (req.secure) return true;
    var xfp = String((req.headers && req.headers["x-forwarded-proto"]) || "").toLowerCase();
    if (xfp.split(",")[0].trim() === "https") return true;
  } catch (e) {}
  return false;
}

function setPreviewCookie(req, res, token) {
  res.cookie(PREVIEW_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    maxAge: PREVIEW_JWT_TTL_MS,
    path: "/",
  });
}

// 预览台未授权时返回的"恢复页"：
//  - 若浏览器 localStorage 里仍有 pm_token，则自动 POST /api/preview-ticket 拿票，再带 ticket 跳回，无感续登
//  - 否则跳转到官网登录页，并把目标 URL 作为 ?redirect= 传过去，登录后回到当前预览
function renderPreviewAuthRecovery(req, docId, opts) {
  var o = opts || {};
  var hint = String(o.hint || "需要登录才能查看预览台");
  // 预览页与登录页同源（都经前端站点访问）。默认让浏览器用 location.origin 跳登录，
  // 避免反代 / Vite changeOrigin 把 Host 改成 127.0.0.1 时跳到本机回环地址而打不开。
  // 仅当显式配置 PM_WEBSITE_ORIGIN（跨域部署）才用该绝对地址覆盖。
  var envOrigin = String(process.env.PM_WEBSITE_ORIGIN || "").trim().replace(/\/+$/, "");
  var safeDocId = String(docId || "");
  var script =
    "(function(){\n" +
    "  var docId = " + JSON.stringify(safeDocId) + ";\n" +
    "  var websiteOrigin = " + JSON.stringify(envOrigin) + " || location.origin;\n" +
    "  var here = location.pathname + location.search;\n" +
    "  function goLogin(){\n" +
    "    var redirect = encodeURIComponent(here);\n" +
    "    location.replace(websiteOrigin + '/login?redirect=' + redirect);\n" +
    "  }\n" +
    "  var token = '';\n" +
    "  try { token = localStorage.getItem('pm_token') || ''; } catch(e){}\n" +
    "  if (!token || !docId) { goLogin(); return; }\n" +
    "  fetch('/api/preview-ticket', {\n" +
    "    method: 'POST',\n" +
    "    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },\n" +
    "    body: JSON.stringify({ documentId: docId })\n" +
    "  }).then(function(r){\n" +
    "    if (r.status === 401 || r.status === 403) { try { localStorage.removeItem('pm_token'); } catch(e){} goLogin(); return null; }\n" +
    "    return r.json().catch(function(){ return {}; }).then(function(j){ return { ok: r.ok, j: j }; });\n" +
    "  }).then(function(res){\n" +
    "    if (!res) return;\n" +
    "    if (res.ok && res.j && res.j.data && res.j.data.ticket) {\n" +
    "      var query = new URLSearchParams(location.search); query.delete('token'); query.set('documentId', docId); query.set('ticket', res.j.data.ticket);\n" +
    "      var url = '/prototype-preview.html?' + query.toString();\n" +
    "      location.replace(url);\n" +
    "    } else {\n" +
    "      document.getElementById('pm-prev-msg').textContent = (res.j && res.j.error) ? res.j.error : '无法打开预览台';\n" +
    "      document.getElementById('pm-prev-login').style.display = '';\n" +
    "    }\n" +
    "  }).catch(function(){ goLogin(); });\n" +
    "})();";
  return (
    "<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'/>" +
    "<title>正在打开预览台…</title>" +
    "<style>body{margin:0;font-family:Segoe UI,Microsoft YaHei UI,Microsoft YaHei,PingFang SC,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;}" +
    ".card{background:#fff;padding:32px 36px;border-radius:14px;box-shadow:0 4px 24px rgba(0,0,0,.05);text-align:center;max-width:420px;}" +
    ".sp{width:32px;height:32px;border:3px solid #e5e7eb;border-top-color:#4338ca;border-radius:50%;animation:s .8s linear infinite;margin:0 auto 14px;}" +
    "@keyframes s{to{transform:rotate(360deg)}}" +
    "a.btn{display:inline-block;margin-top:14px;padding:8px 18px;background:#4338ca;color:#fff;text-decoration:none;border-radius:8px;font-size:14px;}" +
    "p{color:#475569;font-size:14px;margin:0;}</style></head><body>" +
    "<div class='card'>" +
    "<div class='sp'></div>" +
    "<p id='pm-prev-msg'>" + escapeHtml(hint) + "，正在跳转登录…</p>" +
    "<a id='pm-prev-login' class='btn' style='display:none' href='" + escapeHtml(envOrigin + "/login?redirect=" + encodeURIComponent("/prototype-preview.html?documentId=" + safeDocId)) + "'>前往登录</a>" +
    "</div>" +
    "<script>" + script + "</script>" +
    "</body></html>"
  );
}

function authMiddleware(req, res, next) {
  var token = readBearerOrPreviewToken(req);
  if (!token) { res.status(401).json({ error: "未登录" }); return; }
  var payload = verifyToken(token);
  if (!payload) { res.status(401).json({ error: "登录已过期" }); return; }
  if (payload.source !== "customer") {
    res.status(403).json({ error: "无权限" });
    return;
  }
  resolveTenantContext(payload.id, payload)
    .then(function (ctx) {
      if (ctx.error) {
        res.status(ctx.status || 403).json({ error: ctx.error });
        return;
      }
      req.authUser = payload;
      attachTenantToRequest(req, ctx);
      enforceMemberPermission(req, res, next);
    })
    .catch(function (e) {
      res.status(500).json({ error: String(e && e.message ? e.message : e) });
    });
}

var __adminCustomerIdCache = "";
async function getAdminCustomerId() {
  if (__adminCustomerIdCache) return __adminCustomerIdCache;
  var id = await findAdminCustomerId();
  if (id) __adminCustomerIdCache = id;
  return __adminCustomerIdCache || "";
}

function optionalAuthMiddleware(req, res, next) {
  var token = readBearerOrPreviewToken(req);
  if (token) {
    var payload = verifyToken(token);
    if (payload && payload.source === "customer") {
      resolveTenantContext(payload.id, payload)
        .then(function (ctx) {
          if (ctx.error) {
            res.status(ctx.status || 403).json({ error: ctx.error });
            return;
          }
          req.authUser = payload;
          attachTenantToRequest(req, ctx);
          enforceMemberPermission(req, res, next);
        })
        .catch(function (e) {
          res.status(500).json({ error: String(e && e.message ? e.message : e) });
        });
      return;
    }
    if (payload) {
      req.authUser = payload;
      req.customerId = payload.id;
      next();
      return;
    }
  }
  getAdminCustomerId().then(function (adminId) {
    req.customerId = adminId;
    next();
  }).catch(function () {
    req.customerId = "";
    next();
  });
}

function ownerProMiddleware(req, res, next) {
  if (req.accountKind !== ACCOUNT_KIND_OWNER) {
    res.status(403).json({ error: "仅主账号可操作" });
    return;
  }
  if (req.planTier !== PLAN_TIER_PRO) {
    res.status(403).json({ error: "需要专业版套餐" });
    return;
  }
  next();
}

function rejectSubMcpKeyManage(req, res) {
  if (req.accountKind === ACCOUNT_KIND_SUB) {
    res.status(403).json({ error: "MCP API Key 仅可由主账号管理" });
    return true;
  }
  return false;
}

app.post("/api/v1/auth/customer/login", async function (req, res) {
  try {
    var account = String(req.body.account || "").trim();
    var password = String(req.body.password || "").trim();
    if (!account || !password) {
      return res.json({ code: 1, message: "请输入账号和密码", data: null });
    }
    var [rows] = await pool.execute("SELECT * FROM customers WHERE account = ?", [account]);
    if (!rows.length) {
      return res.json({ code: 1, message: "账号或密码错误", data: null });
    }
    var cust = rows[0];
    if (!cust.password_hash) {
      return res.json({ code: 1, message: "该账号为企业 SSO 账号，请通过 SSO 登录", data: null });
    }
    if (cust.password_hash !== hashPassword(password)) {
      return res.json({ code: 1, message: "账号或密码错误", data: null });
    }
    if (cust.status !== "active") {
      return res.json({ code: 1, message: "账户已被禁用，请联系管理员", data: null });
    }
    var token = generateToken(buildCustomerTokenPayload(cust));
    res.json({ code: 0, message: "ok", data: { token: token, account: cust.account } });
  } catch (e) {
    res.json({ code: 1, message: String(e && e.message ? e.message : e), data: null });
  }
});

app.post("/api/v1/auth/customer/register", async function (req, res) {
  try {
    var account = String(req.body.username || req.body.account || "").trim();
    var password = String(req.body.password || "").trim();
    var name = String(req.body.name || "").trim();
    if (!account || !password) {
      return res.json({ code: 1, message: "请输入账号和密码", data: null });
    }
    if (password.length < 6) {
      return res.json({ code: 1, message: "密码长度不能少于6位", data: null });
    }
    var [exist] = await pool.execute("SELECT id FROM customers WHERE account = ?", [account]);
    if (exist.length) {
      return res.json({ code: 1, message: "该账号已被注册", data: null });
    }
    var id = uuid();
    var now = isoNow();
    await pool.execute(
      "INSERT INTO customers (id, account, password_hash, name, role, status, created_at, updated_at, plan_tier, account_kind, parent_customer_id, permissions_json) VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?, ?, '', '{}')",
      [id, account, hashPassword(password), name || account, now, now, PLAN_TIER_FREE, ACCOUNT_KIND_OWNER]
    );
    var newShortId = await getCustomerShortId(id);
    if (newShortId) ensureCustomerReferenceRoot(newShortId);
    var token = generateToken(
      buildCustomerTokenPayload({
        id: id,
        account: account,
        role: "user",
        plan_tier: PLAN_TIER_FREE,
        account_kind: ACCOUNT_KIND_OWNER,
        parent_customer_id: "",
      })
    );
    res.json({ code: 0, message: "ok", data: { token: token, account: account } });
  } catch (e) {
    res.json({ code: 1, message: String(e && e.message ? e.message : e), data: null });
  }
});

/* ========== SSO 兑换：仅供同机 Nuxt server 回调使用 ========== */

var SSO_EXCHANGE_SECRET = String(process.env.SSO_EXCHANGE_SECRET || "").trim();
var SSO_EXCHANGE_BIND_LOOPBACK = String(process.env.SSO_EXCHANGE_BIND_LOOPBACK || "1").trim() !== "0";
var SSO_DEFAULT_PLAN_TIER = normalizePlanTier(process.env.SSO_DEFAULT_PLAN_TIER || PLAN_TIER_PRO);

function timingSafeEqualStr(a, b) {
  var ba = Buffer.from(String(a || ""), "utf8");
  var bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  try { return crypto.timingSafeEqual(ba, bb); } catch (e) { return false; }
}

function isLoopbackIp(ip) {
  var s = String(ip || "").trim();
  return s === "127.0.0.1" || s === "::1" || s === "::ffff:127.0.0.1";
}

app.post("/api/v1/auth/sso/exchange", async function (req, res) {
  try {
    if (!SSO_EXCHANGE_SECRET) {
      return res.status(503).json({ code: 1, message: "SSO 未配置（缺少 SSO_EXCHANGE_SECRET）", data: null });
    }
    var providedSecret = String(req.headers["x-pm-sso-secret"] || "");
    if (!timingSafeEqualStr(providedSecret, SSO_EXCHANGE_SECRET)) {
      return res.status(401).json({ code: 1, message: "凭证无效", data: null });
    }
    if (SSO_EXCHANGE_BIND_LOOPBACK && !isLoopbackIp(req.ip)) {
      return res.status(403).json({ code: 1, message: "仅允许同机调用", data: null });
    }

    var body = req.body || {};
    var wxUid = String(body.wxUid || "").trim();
    if (!wxUid) {
      return res.status(400).json({ code: 1, message: "缺少 wxUid", data: null });
    }
    var ssoName = String(body.name || "").trim();
    var ssoEmail = String(body.email || "").trim().toLowerCase();
    var inviteTokenStr = String(body.inviteToken || "").trim();
    var profilePayload = {
      wxUid: wxUid,
      jobNum: body.jobNum == null ? "" : String(body.jobNum),
      gender: body.gender == null ? "" : String(body.gender),
      avatar: body.avatar == null ? "" : String(body.avatar),
      deps: body.deps == null ? [] : body.deps,
      position: body.position == null ? "" : String(body.position),
      region: body.region == null ? "" : String(body.region),
      email: ssoEmail,
      name: ssoName,
      leader: body.leader == null ? [] : body.leader,
      joinDate: body.joinDate == null ? "" : String(body.joinDate),
    };
    var profileJson = JSON.stringify(profilePayload);
    var now = isoNow();

    var custId = "";
    var isNew = false;

    if (inviteTokenStr) {
      // ========== 邀请链接 + SSO：在指定租户下创建/恢复子账号 ==========
      var [claim] = await pool.execute(
        "UPDATE invite_tokens SET used_count = used_count + 1, used_at = ? WHERE token = ? AND used_count < max_uses AND expires_at > ?",
        [now, inviteTokenStr, now]
      );
      if (!claim.affectedRows) {
        return res.json({ code: 1, message: "邀请链接已失效", data: null });
      }
      var [tokenRows] = await pool.execute("SELECT * FROM invite_tokens WHERE token = ?", [inviteTokenStr]);
      var tokenRow = tokenRows[0];

      var releaseInviteToken = async function () {
        try {
          await pool.execute(
            "UPDATE invite_tokens SET used_count = used_count - 1 WHERE token = ? AND used_count > 0",
            [inviteTokenStr]
          );
        } catch (e) {}
      };

      var inviteOwner = await loadCustomerById(tokenRow.owner_id);
      if (!inviteOwner || inviteOwner.status !== "active" || normalizeAccountKind(inviteOwner.account_kind) !== ACCOUNT_KIND_OWNER) {
        await releaseInviteToken();
        return res.json({ code: 1, message: "邀请方不可用", data: null });
      }
      if (normalizePlanTier(inviteOwner.plan_tier) !== PLAN_TIER_PRO) {
        await releaseInviteToken();
        return res.json({ code: 1, message: "邀请方非专业版", data: null });
      }

      // 若此 wxUid 已是该 owner 的子账号 → 幂等：刷新 sso_profile 后直接登录，返还 token 余额
      var [existingSubRows] = await pool.execute(
        "SELECT * FROM customers WHERE sso_wx_uid = ? AND sso_wx_uid <> '' AND parent_customer_id = ? AND account_kind = ? LIMIT 1",
        [wxUid, inviteOwner.id, ACCOUNT_KIND_SUB]
      );
      if (existingSubRows.length) {
        await releaseInviteToken();
        var exSub = existingSubRows[0];
        if (exSub.status !== "active") {
          return res.json({ code: 1, message: "您在此团队的子账号已被禁用", data: null });
        }
        await pool.execute(
          "UPDATE customers SET name = ?, sso_profile_json = ?, sso_last_login_at = ?, updated_at = ? WHERE id = ?",
          [ssoName || exSub.name || exSub.account, profileJson, now, now, exSub.id]
        );
        custId = exSub.id;
      } else {
        // 配额校验
        var inviteLimit = ownerSubAccountLimit(inviteOwner);
        var subCnt = await countSubAccounts(inviteOwner.id);
        if (subCnt >= inviteLimit) {
          await releaseInviteToken();
          return res.json({ code: 1, message: "子账号数量已达上限（" + inviteLimit + "）", data: null });
        }

        // 子账号 account 选取：尽量用 SSO 邮箱；若与已有账号冲突则使用 wxUid + 租户 + uuid 兜底
        var inviteSubAccount = ssoEmail || "";
        if (inviteSubAccount) {
          var [emailExist] = await pool.execute("SELECT id FROM customers WHERE account = ?", [inviteSubAccount]);
          if (emailExist.length) inviteSubAccount = "";
        }
        if (!inviteSubAccount) {
          inviteSubAccount = "sso_" + wxUid + "_" + uuid().slice(0, 8) + "@xiaoxitech.local";
        }

        var invitePerms = parsePermissionsJson(tokenRow.permissions_json);
        var newSubId = uuid();
        try {
          await pool.execute(
            "INSERT INTO customers (id, account, password_hash, name, role, status, created_at, updated_at, plan_tier, account_kind, parent_customer_id, permissions_json, sso_wx_uid, sso_profile_json, sso_last_login_at) VALUES (?, ?, '', ?, 'user', 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
              newSubId,
              inviteSubAccount,
              ssoName || inviteSubAccount,
              now,
              now,
              PLAN_TIER_PRO,
              ACCOUNT_KIND_SUB,
              inviteOwner.id,
              JSON.stringify(invitePerms),
              wxUid,
              profileJson,
              now,
            ]
          );
        } catch (insertErr) {
          await releaseInviteToken();
          throw insertErr;
        }
        await pool.execute(
          "UPDATE invite_tokens SET used_by_id = ? WHERE token = ?",
          [newSubId, inviteTokenStr]
        );
        custId = newSubId;
        isNew = true;
      }
    } else {
      // ========== 普通 SSO 登录：可匹配 owner 或多个 sub ==========
      var [existRows] = await pool.execute(
        "SELECT * FROM customers WHERE sso_wx_uid = ? AND sso_wx_uid <> '' AND status = 'active' ORDER BY account_kind ASC, created_at ASC",
        [wxUid]
      );

      // 过滤掉 parent 已失效的 sub 行
      var viable = [];
      for (var vi = 0; vi < existRows.length; vi++) {
        var rowi = existRows[vi];
        if (normalizeAccountKind(rowi.account_kind) === ACCOUNT_KIND_SUB) {
          var parentI = await loadCustomerById(rowi.parent_customer_id);
          if (!parentI || parentI.status !== "active" ||
              normalizeAccountKind(parentI.account_kind) !== ACCOUNT_KIND_OWNER ||
              normalizePlanTier(parentI.plan_tier) !== PLAN_TIER_PRO) {
            continue;
          }
          rowi.__parent_name = parentI.name || parentI.account;
        }
        viable.push(rowi);
      }

      if (viable.length >= 2) {
        // 多账号 → 返回选择器，不创建新行也不签发完整 JWT
        var pickerAccounts = viable.map(function (m) {
          return {
            id: m.id,
            account: m.account,
            name: m.name || m.account,
            kind: normalizeAccountKind(m.account_kind),
            parent_name: m.__parent_name || "",
          };
        });
        var pickToken = generateSsoPickToken({
          source: "sso_pick",
          wx_uid: wxUid,
          accounts: pickerAccounts,
        });
        // 在所有候选账号上刷新 sso_profile（不影响 picker 选择）
        for (var ui = 0; ui < viable.length; ui++) {
          await pool.execute(
            "UPDATE customers SET sso_profile_json = ?, updated_at = ? WHERE id = ?",
            [profileJson, now, viable[ui].id]
          );
        }
        return res.json({
          code: 0,
          message: "ok",
          data: { accounts: pickerAccounts, pick_token: pickToken },
        });
      }

      if (viable.length === 1) {
        var existing = viable[0];
        await pool.execute(
          "UPDATE customers SET name = ?, sso_profile_json = ?, sso_last_login_at = ?, updated_at = ? WHERE id = ?",
          [ssoName || existing.name || existing.account, profileJson, now, now, existing.id]
        );
        custId = existing.id;
      } else {
        // 0 个 → 创建 owner（原逻辑）
        var candidateAccount = ssoEmail || "";
        if (candidateAccount) {
          var [accExist] = await pool.execute(
            "SELECT id FROM customers WHERE account = ?",
            [candidateAccount]
          );
          if (accExist.length) candidateAccount = "";
        }
        if (!candidateAccount) {
          candidateAccount = "sso_" + wxUid + "@xiaoxitech.local";
          var [fallbackExist] = await pool.execute(
            "SELECT id FROM customers WHERE account = ?",
            [candidateAccount]
          );
          if (fallbackExist.length) {
            return res.status(500).json({ code: 1, message: "SSO 账号冲突，请联系管理员", data: null });
          }
        }
        custId = uuid();
        await pool.execute(
          "INSERT INTO customers (id, account, password_hash, name, role, status, created_at, updated_at, plan_tier, account_kind, parent_customer_id, permissions_json, sso_wx_uid, sso_profile_json, sso_last_login_at) VALUES (?, ?, '', ?, 'user', 'active', ?, ?, ?, ?, '', '{}', ?, ?, ?)",
          [
            custId,
            candidateAccount,
            ssoName || candidateAccount,
            now,
            now,
            SSO_DEFAULT_PLAN_TIER,
            ACCOUNT_KIND_OWNER,
            wxUid,
            profileJson,
            now,
          ]
        );
        var newShortId = await getCustomerShortId(custId);
        if (newShortId) ensureCustomerReferenceRoot(newShortId);
        isNew = true;
      }
    }

    var cust = await loadCustomerById(custId);
    if (!cust) {
      return res.status(500).json({ code: 1, message: "用户加载失败", data: null });
    }
    var token = generateToken(buildCustomerTokenPayload(cust));
    res.json({
      code: 0,
      message: "ok",
      data: { token: token, account: cust.account, name: cust.name, isNew: isNew },
    });
  } catch (e) {
    res.status(500).json({ code: 1, message: String(e && e.message ? e.message : e), data: null });
  }
});

/**
 * SSO 多账号选择：当一个 wxUid 关联了 owner + 多个 sub 时，前端拿着 pick_token 选定一个账号。
 * 鉴权：pick_token 本身就是 HMAC 签名凭证（短期 10 min），不需要 X-PM-SSO-Secret。
 */
app.post("/api/v1/auth/sso/pick", async function (req, res) {
  try {
    var body = req.body || {};
    var pickToken = String(body.pick_token || body.pickToken || "").trim();
    var accountId = String(body.account_id || body.accountId || "").trim();
    if (!pickToken || !accountId) {
      return res.status(400).json({ code: 1, message: "缺少 pick_token 或 account_id", data: null });
    }
    var payload = verifyToken(pickToken);
    if (!payload || payload.source !== "sso_pick") {
      return res.status(401).json({ code: 1, message: "选择令牌无效或已过期", data: null });
    }
    var allowedIds = Array.isArray(payload.accounts) ? payload.accounts.map(function (a) { return String(a.id); }) : [];
    if (allowedIds.indexOf(accountId) < 0) {
      return res.status(403).json({ code: 1, message: "无权选择该账号", data: null });
    }
    var picked = await loadCustomerById(accountId);
    if (!picked || picked.status !== "active") {
      return res.status(403).json({ code: 1, message: "账号不可用", data: null });
    }
    if (String(picked.sso_wx_uid || "") !== String(payload.wx_uid || "")) {
      return res.status(403).json({ code: 1, message: "SSO 身份与账号不匹配", data: null });
    }
    if (normalizeAccountKind(picked.account_kind) === ACCOUNT_KIND_SUB) {
      var par = await loadCustomerById(picked.parent_customer_id);
      if (!par || par.status !== "active" ||
          normalizeAccountKind(par.account_kind) !== ACCOUNT_KIND_OWNER ||
          normalizePlanTier(par.plan_tier) !== PLAN_TIER_PRO) {
        return res.status(403).json({ code: 1, message: "主账号不可用或非专业版", data: null });
      }
    }
    var pickNow = isoNow();
    await pool.execute(
      "UPDATE customers SET sso_last_login_at = ?, updated_at = ? WHERE id = ?",
      [pickNow, pickNow, picked.id]
    );
    var pickedJwt = generateToken(buildCustomerTokenPayload(picked));
    return res.json({
      code: 0,
      message: "ok",
      data: { token: pickedJwt, account: picked.account, name: picked.name },
    });
  } catch (e) {
    res.status(500).json({ code: 1, message: String(e && e.message ? e.message : e), data: null });
  }
});

/**
 * 已登录用户绑定 SSO。仅供 Nuxt server 在 callback(mode=bind) 时调用。
 * 鉴权：X-PM-SSO-Secret + 回环 IP + 当前用户 JWT（authMiddleware）。
 * 业务规则：
 *   - 一个 wxUid 只能绑定到一个 OWNER 账号；
 *   - 同一个 wxUid 可作为多个 SUB 账号（不同租户）的绑定标识，互不冲突；
 *   - 不提供解绑：用户当前账号若已绑定其他 wxUid 直接拒绝。
 */
app.post("/api/v1/auth/sso/bind", authMiddleware, async function (req, res) {
  try {
    if (!SSO_EXCHANGE_SECRET) {
      return res.status(503).json({ code: 1, message: "SSO 未配置（缺少 SSO_EXCHANGE_SECRET）", data: null });
    }
    var providedSecret = String(req.headers["x-pm-sso-secret"] || "");
    if (!timingSafeEqualStr(providedSecret, SSO_EXCHANGE_SECRET)) {
      return res.status(401).json({ code: 1, message: "凭证无效", data: null });
    }
    if (SSO_EXCHANGE_BIND_LOOPBACK && !isLoopbackIp(req.ip)) {
      return res.status(403).json({ code: 1, message: "仅允许同机调用", data: null });
    }

    var body = req.body || {};
    var wxUid = String(body.wxUid || "").trim();
    if (!wxUid) {
      return res.status(400).json({ code: 1, message: "缺少 wxUid", data: null });
    }

    var current = await loadCustomerById(req.memberId);
    if (!current) {
      return res.status(404).json({ code: 1, message: "当前用户不存在", data: null });
    }
    if (current.status !== "active") {
      return res.status(403).json({ code: 1, message: "当前账户已被禁用", data: null });
    }

    var existingWxUid = String(current.sso_wx_uid || "").trim();
    if (existingWxUid) {
      if (existingWxUid === wxUid) {
        return res.json({ code: 0, message: "ok", data: { alreadyBound: true, name: current.name } });
      }
      return res.json({ code: 1, message: "当前账号已绑定其他企业 SSO，不能更换", data: null });
    }

    var currentKind = normalizeAccountKind(current.account_kind);
    if (currentKind === ACCOUNT_KIND_OWNER) {
      var [ownerConflict] = await pool.execute(
        "SELECT id, account FROM customers WHERE sso_wx_uid = ? AND account_kind = ? AND id <> ? LIMIT 1",
        [wxUid, ACCOUNT_KIND_OWNER, current.id]
      );
      if (ownerConflict.length) {
        return res.json({
          code: 1,
          message: "该企业账号已绑定到其他主账号，请联系管理员",
          data: null,
        });
      }
    }

    var ssoName = String(body.name || "").trim();
    var ssoEmail = String(body.email || "").trim().toLowerCase();
    var profilePayload = {
      wxUid: wxUid,
      jobNum: body.jobNum == null ? "" : String(body.jobNum),
      gender: body.gender == null ? "" : String(body.gender),
      avatar: body.avatar == null ? "" : String(body.avatar),
      deps: body.deps == null ? [] : body.deps,
      position: body.position == null ? "" : String(body.position),
      region: body.region == null ? "" : String(body.region),
      email: ssoEmail,
      name: ssoName,
      leader: body.leader == null ? [] : body.leader,
      joinDate: body.joinDate == null ? "" : String(body.joinDate),
    };
    var profileJson = JSON.stringify(profilePayload);
    var now = isoNow();
    var newName = ssoName || current.name || current.account;

    await pool.execute(
      "UPDATE customers SET sso_wx_uid = ?, sso_profile_json = ?, sso_last_login_at = ?, name = ?, updated_at = ? WHERE id = ?",
      [wxUid, profileJson, now, newName, now, current.id]
    );

    res.json({
      code: 0,
      message: "ok",
      data: { alreadyBound: false, name: newName, account: current.account },
    });
  } catch (e) {
    res.status(500).json({ code: 1, message: String(e && e.message ? e.message : e), data: null });
  }
});

app.get("/api/auth/profile", authMiddleware, async function (req, res) {
  try {
    var [rows] = await pool.execute(
      "SELECT id, account, name, role, status, created_at, short_id, mcp_api_key_hash, mcp_api_key_prefix, mcp_api_key_created_at, plan_tier, account_kind, parent_customer_id, permissions_json, sso_wx_uid, sso_profile_json, sub_account_limit FROM customers WHERE id = ?",
      [req.memberId]
    );
    if (!rows.length) return res.status(404).json({ error: "用户不存在" });
    var row = rows[0];
    var ssoProfile = {};
    if (row.sso_profile_json) {
      try { ssoProfile = JSON.parse(row.sso_profile_json) || {}; } catch (e) { ssoProfile = {}; }
    }
    var planTier = normalizePlanTier(row.plan_tier);
    var accountKind = normalizeAccountKind(row.account_kind);
    var subCount = 0;
    if (accountKind === ACCOUNT_KIND_OWNER) {
      subCount = await countSubAccounts(req.memberId);
    }
    var ownerAccount = "";
    var ownerName = "";
    var parent = null;
    if (accountKind === ACCOUNT_KIND_SUB && row.parent_customer_id) {
      parent = await loadCustomerById(row.parent_customer_id);
      if (parent) {
        ownerAccount = parent.account;
        ownerName = parent.name || parent.account;
      }
    }
    var limitSource = accountKind === ACCOUNT_KIND_SUB && parent ? parent : row;
    var tenantShortId = await getCustomerShortId(req.tenantId);
    var [ownerKeyRows] = await pool.execute(
      "SELECT mcp_api_key_hash, mcp_api_key_prefix, mcp_api_key_created_at FROM customers WHERE id = ?",
      [req.tenantId]
    );
    var keyRow = ownerKeyRows.length ? ownerKeyRows[0] : row;
    res.json({
      id: row.id,
      account: row.account,
      name: row.name,
      role: row.role,
      status: row.status,
      created_at: row.created_at,
      short_id: tenantShortId || row.short_id,
      tenant_id: req.tenantId,
      plan_tier: planTier,
      account_kind: accountKind,
      parent_customer_id: row.parent_customer_id || "",
      is_owner: accountKind === ACCOUNT_KIND_OWNER,
      sub_account_count: subCount,
      sub_account_limit: ownerSubAccountLimit(limitSource),
      permissions: parsePermissionsJson(row.permissions_json),
      owner_account: ownerAccount,
      owner_name: ownerName,
      mcp_api_key_configured: !!(keyRow.mcp_api_key_hash || keyRow.mcp_api_key_prefix),
      mcp_api_key_prefix: keyRow.mcp_api_key_prefix || "",
      mcp_api_key_created_at: keyRow.mcp_api_key_created_at || "",
      sso_bound: !!(row.sso_wx_uid && String(row.sso_wx_uid).trim()),
      sso_wx_uid: row.sso_wx_uid || "",
      avatar: ssoProfile.avatar || "",
      job_num: ssoProfile.jobNum || "",
      deps: ssoProfile.deps || [],
      position: ssoProfile.position || "",
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== MCP API Key（Cursor pm-workflow） ========== */

app.get("/api/mcp/api-key", authMiddleware, async function (req, res) {
  try {
    var [rows] = await pool.execute(
      "SELECT mcp_api_key_prefix, mcp_api_key_created_at, mcp_api_key_hash FROM customers WHERE id = ?",
      [req.customerId]
    );
    if (!rows.length) return res.status(404).json({ error: "用户不存在" });
    var row = rows[0];
    res.json({
      configured: !!(row.mcp_api_key_hash && String(row.mcp_api_key_hash).trim()),
      prefix: row.mcp_api_key_prefix || "",
      createdAt: row.mcp_api_key_created_at || "",
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/mcp/api-key", authMiddleware, async function (req, res) {
  if (rejectSubMcpKeyManage(req, res)) return;
  if (rejectReadonlyWrite(req, res)) return;
  try {
    var rawKey = generateMcpApiKey();
    var hash = hashMcpApiKey(rawKey);
    var prefix = rawKey.slice(0, 11) + "****";
    var now = isoNow();
    await pool.execute(
      "UPDATE customers SET mcp_api_key_hash = ?, mcp_api_key_prefix = ?, mcp_api_key_created_at = ? WHERE id = ?",
      [hash, prefix, now, req.customerId]
    );
    res.json({
      key: rawKey,
      prefix: prefix,
      createdAt: now,
      message: "请立即复制并保存 Key，关闭后将无法再次查看完整内容",
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/mcp/api-key", authMiddleware, async function (req, res) {
  if (rejectSubMcpKeyManage(req, res)) return;
  if (rejectReadonlyWrite(req, res)) return;
  try {
    await pool.execute(
      "UPDATE customers SET mcp_api_key_hash = '', mcp_api_key_prefix = '', mcp_api_key_created_at = '' WHERE id = ?",
      [req.customerId]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/mcp/setup-hints", authMiddleware, function (req, res) {
  var port = PORT;
  var localhost = "http://127.0.0.1:" + port;
  var lanIps = getLanIPv4Addresses();
  var lanBases = lanIps.map(function (ip) {
    return "http://" + ip + ":" + port;
  });
  var suggested =
    lanBases.length > 0 ? lanBases[0] : localhost;
  var mcpLaunchCmd = path.join(PROJECT_ROOT, "mcp-server", "launch.cmd");
  var mcpLaunchHttpCmd = path.join(PROJECT_ROOT, "mcp-server", "launch-http.cmd");
  var mcpIndexJs = path.join(PROJECT_ROOT, "mcp-server", "dist", "index.js");
  var mcpHttpJs = path.join(PROJECT_ROOT, "mcp-server", "dist", "http.js");
  var mcpHttpPort = Number(process.env.PM_MCP_PORT) || 3770;
  var mcpHttpBases = lanIps.map(function (ip) {
    return "http://" + ip + ":" + mcpHttpPort + "/mcp";
  });
  var suggestedMcpHttp =
    mcpHttpBases.length > 0
      ? mcpHttpBases[0]
      : "http://127.0.0.1:" + mcpHttpPort + "/mcp";
  var publicOrigin = lanBases.length > 0 ? lanBases[0] : localhost;
  res.json({
    port: port,
    localhost: localhost,
    lan: lanBases,
    suggestedApiBase: suggested,
    publicServerOrigin: publicOrigin,
    previewExampleUrl: publicOrigin + "/prototype-preview.html?documentId=<文档ID>",
    mcpLaunchCmd: mcpLaunchCmd,
    mcpLaunchHttpCmd: mcpLaunchHttpCmd,
    mcpIndexJs: mcpIndexJs,
    mcpHttpJs: mcpHttpJs,
    mcpHttpPort: mcpHttpPort,
    mcpHttpUrl: suggestedMcpHttp,
    mcpHttpUrls: mcpHttpBases,
    nodeExe: "C:\\Program Files\\nodejs\\node.exe",
    hint:
      "工作台 API 用 suggestedApiBase；远程 Agent 用 Streamable HTTP 连接 mcpHttpUrl，Header 带 X-PM-Api-Key。",
  });
});

app.get("/api/mcp/context", async function (req, res) {
  try {
    var apiKey = String(req.headers["x-pm-api-key"] || req.query.apiKey || "").trim();
    if (!apiKey) {
      res.status(401).json({ error: "缺少 X-PM-Api-Key" });
      return;
    }
    var customerId = await findCustomerIdByMcpApiKey(apiKey);
    if (!customerId) {
      res.status(401).json({ error: "无效的 MCP API Key" });
      return;
    }
    var ctx = await buildMcpTenantContext(customerId);
    if (!ctx) {
      res.status(500).json({ error: "无法解析租户上下文" });
      return;
    }
    res.json(ctx);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/mcp/product-lines", async function (req, res) {
  try {
    var apiKey = String(req.headers["x-pm-api-key"] || req.query.apiKey || "").trim();
    if (!apiKey) {
      res.status(401).json({ error: "缺少 X-PM-Api-Key" });
      return;
    }
    var customerId = await findCustomerIdByMcpApiKey(apiKey);
    if (!customerId) {
      res.status(401).json({ error: "无效的 MCP API Key" });
      return;
    }
    var shortId = await getCustomerShortId(customerId);
    var lines = await listProductLinesForCustomer(customerId);
    res.json({
      shortId: String(shortId || ""),
      productLines: lines.map(function (pl) {
        return { id: pl.id, name: pl.name, code: pl.code || "" };
      }),
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/auth/validate", authMiddleware, function (req, res) {
  res.json({ valid: true, user: req.authUser });
});

/* 预览台一次性票：换 ticket 后再打开 /prototype-preview.html?documentId=...&ticket=...，
   避免把主 JWT 暴露在 URL 上。ticket 单次有效、60s 过期、同进程内存存储。 */
app.post("/api/preview-ticket", authMiddleware, async function (req, res) {
  try {
    var docId = String((req.body && req.body.documentId) || "").trim();
    if (!docId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var loc = await getDocumentPrototypePaths(docId, req.customerId);
    if (!loc) { res.status(404).json({ error: "文档不存在或无权限" }); return; }
    var ticket = issuePreviewTicket({ documentId: docId, customerId: req.authUser.id });
    res.json({ code: 0, message: "ok", data: { ticket: ticket, expiresIn: Math.floor(PREVIEW_TICKET_TTL_MS / 1000) } });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* 原型只读分享链接管理（仅主账号）：
   GET  /api/prd/prototype-share?documentId=...  查询当前分享状态
   POST /api/prd/prototype-share  body:{documentId, action:"enable"|"revoke"}
     - enable：开启分享并返回长期有效的只读链接（已开启则复用现有 share_id）
     - revoke：撤销分享并轮换 share_id，旧链接立即失效 */
function rejectNonOwnerShare(req, res) {
  if (req.accountKind === ACCOUNT_KIND_SUB) {
    res.status(403).json({ error: "只读分享链接仅可由主账号管理" });
    return true;
  }
  return false;
}

app.get("/api/prd/prototype-share", authMiddleware, async function (req, res) {
  try {
    if (rejectNonOwnerShare(req, res)) return;
    var docId = String((req.query && req.query.documentId) || "").trim();
    if (!docId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var loc = await getDocumentPrototypePaths(docId, req.customerId);
    if (!loc) { res.status(404).json({ error: "文档不存在或无权限" }); return; }
    var rec = await loadDocShare(docId);
    var enabled = !!(rec && Number(rec.enabled) && rec.share_id);
    var origin = await resolvePublicServerOrigin(req);
    var url = enabled ? buildShareUrl(origin, docId, generateShareToken(docId, req.customerId, rec.share_id)) : "";
    res.json({ code: 0, message: "ok", data: { enabled: enabled, url: url } });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/prd/prototype-share", authMiddleware, async function (req, res) {
  try {
    if (rejectNonOwnerShare(req, res)) return;
    var docId = String((req.body && req.body.documentId) || "").trim();
    var action = String((req.body && req.body.action) || "enable").trim();
    if (!docId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var loc = await getDocumentPrototypePaths(docId, req.customerId);
    if (!loc) { res.status(404).json({ error: "文档不存在或无权限" }); return; }
    var rec = await loadDocShare(docId);
    if (action === "revoke") {
      // 轮换 share_id 并关闭：旧链接立即失效
      await upsertDocShare(docId, req.customerId, crypto.randomBytes(16).toString("hex"), false);
      res.json({ code: 0, message: "ok", data: { enabled: false, url: "" } });
      return;
    }
    // enable：已开启则复用 share_id，否则新建
    var shareId = rec && rec.share_id ? String(rec.share_id) : crypto.randomBytes(16).toString("hex");
    await upsertDocShare(docId, req.customerId, shareId, true);
    var origin = await resolvePublicServerOrigin(req);
    var url = buildShareUrl(origin, docId, generateShareToken(docId, req.customerId, shareId));
    res.json({ code: 0, message: "ok", data: { enabled: true, url: url } });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Admin Auth (users 表 - 管理员) ========== */

function adminAuthMiddleware(req, res, next) {
  var authHeader = req.headers.authorization || "";
  var token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) { res.status(401).json({ error: "未登录" }); return; }
  var payload = verifyToken(token);
  if (!payload) { res.status(401).json({ error: "登录已过期" }); return; }
  if (payload.source !== "admin") { res.status(403).json({ error: "无权限" }); return; }
  req.adminUser = payload;
  next();
}

app.post("/api/admin/login", async function (req, res) {
  try {
    var username = String(req.body.username || req.body.account || "").trim();
    var password = String(req.body.password || "").trim();
    if (!username || !password) {
      return res.json({ code: 1, message: "请输入账号和密码", data: null });
    }
    var [rows] = await pool.execute("SELECT * FROM users WHERE username = ?", [username]);
    if (!rows.length) {
      return res.json({ code: 1, message: "账号或密码错误", data: null });
    }
    var user = rows[0];
    if (user.password_hash !== hashPassword(password)) {
      return res.json({ code: 1, message: "账号或密码错误", data: null });
    }
    if (user.status !== "active") {
      return res.json({ code: 1, message: "账户已被禁用", data: null });
    }
    var token = generateToken({ id: user.id, username: user.username, role: user.role, source: "admin" });
    res.json({ code: 0, message: "ok", data: { token: token, username: user.username, name: user.name } });
  } catch (e) {
    res.json({ code: 1, message: String(e && e.message ? e.message : e), data: null });
  }
});

app.get("/api/admin/profile", adminAuthMiddleware, async function (req, res) {
  try {
    var [rows] = await pool.execute("SELECT id, username, name, role, status, created_at FROM users WHERE id = ?", [req.adminUser.id]);
    if (!rows.length) return res.status(404).json({ error: "用户不存在" });
    res.json(rows[0]);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Admin: Customer Management (基于 users 表验证) ========== */

app.get("/api/admin/customers", adminAuthMiddleware, async function (req, res) {
  res.setHeader("X-PM-Customers-Api", "2");
  try {
    var rows = await fetchAdminCustomerRows();
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (normalizeAccountKind(r.account_kind) === ACCOUNT_KIND_SUB) continue;
      var subCount = await countSubAccounts(r.id);
      var shortId = r.short_id;
      if (shortId == null || Number(shortId) <= 0) {
        shortId = await getCustomerShortId(r.id);
      }
      out.push({
        id: r.id,
        account: r.account,
        name: r.name,
        role: r.role,
        status: r.status,
        created_at: r.created_at,
        updated_at: r.updated_at,
        short_id: shortId != null && shortId !== "" ? Number(shortId) : null,
        plan_tier: normalizePlanTier(r.plan_tier),
        account_kind: ACCOUNT_KIND_OWNER,
        sub_account_count: subCount,
        sub_account_limit: ownerSubAccountLimit(r),
      });
    }
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/admin/customers/:id", adminAuthMiddleware, async function (req, res) {
  try {
    var id = req.params.id;
    var body = req.body || {};
    var planResult = null;
    if (body.plan_tier !== undefined) {
      planResult = await applyCustomerPlanTier(id, body.plan_tier);
      if (!planResult.ok) {
        return res.status(planResult.status || 400).json({ error: planResult.error });
      }
    }
    var quotaResult = null;
    if (body.sub_account_limit !== undefined) {
      quotaResult = await applyCustomerSubAccountLimit(id, body.sub_account_limit);
      if (!quotaResult.ok) {
        return res.status(quotaResult.status || 400).json({ error: quotaResult.error });
      }
    }
    var sets = [];
    var vals = [];
    if (body.name !== undefined) { sets.push("name = ?"); vals.push(String(body.name)); }
    if (body.role !== undefined) { sets.push("role = ?"); vals.push(String(body.role)); }
    if (body.status !== undefined) {
      sets.push("status = ?");
      vals.push(String(body.status));
    }
    if (body.password) { sets.push("password_hash = ?"); vals.push(hashPassword(body.password)); }
    if (!sets.length) {
      var onlyPayload = { ok: true };
      if (planResult) onlyPayload.plan_tier = planResult.plan_tier;
      if (quotaResult) onlyPayload.sub_account_limit = quotaResult.sub_account_limit;
      return res.json(onlyPayload);
    }
    sets.push("updated_at = ?"); vals.push(isoNow());
    vals.push(id);
    await pool.execute("UPDATE customers SET " + sets.join(", ") + " WHERE id = ?", vals);
    if (body.status !== undefined) {
      await pool.execute("UPDATE customers SET status = ?, updated_at = ? WHERE parent_customer_id = ?", [
        String(body.status),
        isoNow(),
        id,
      ]);
    }
    var updated = { ok: true };
    if (planResult) updated.plan_tier = planResult.plan_tier;
    if (quotaResult) updated.sub_account_limit = quotaResult.sub_account_limit;
    res.json(updated);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/admin/customers/:id/plan", adminAuthMiddleware, async function (req, res) {
  try {
    var result = await applyCustomerPlanTier(req.params.id, req.body && req.body.plan_tier);
    if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
    res.json({ ok: true, plan_tier: result.plan_tier });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/admin/customers/:id/members", adminAuthMiddleware, async function (req, res) {
  try {
    var ownerId = req.params.id;
    var [rows] = await pool.execute(
      "SELECT id, account, name, status, created_at, updated_at, permissions_json FROM customers WHERE parent_customer_id = ? AND account_kind = ? ORDER BY created_at ASC",
      [ownerId, ACCOUNT_KIND_SUB]
    );
    res.json(rows.map(formatTeamMemberRow));
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/admin/customers/:id/members", adminAuthMiddleware, async function (req, res) {
  try {
    var ownerId = req.params.id;
    var result = await createSubAccountForOwner(ownerId, req.body || {});
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    res.json(result.member);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/admin/customers/:id/members/:memberId", adminAuthMiddleware, async function (req, res) {
  try {
    var ownerId = req.params.id;
    var subId = req.params.memberId;
    var [rows] = await pool.execute(
      "SELECT id FROM customers WHERE id = ? AND parent_customer_id = ? AND account_kind = ?",
      [subId, ownerId, ACCOUNT_KIND_SUB]
    );
    if (!rows.length) return res.status(404).json({ error: "子账号不存在" });
    await pool.execute("DELETE FROM customers WHERE id = ?", [subId]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/admin/customers/:id", adminAuthMiddleware, async function (req, res) {
  try {
    var id = req.params.id;
    await pool.execute("DELETE FROM customers WHERE parent_customer_id = ?", [id]);
    await pool.execute("DELETE FROM customers WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/admin/customers", adminAuthMiddleware, async function (req, res) {
  try {
    var account = String(req.body.account || "").trim();
    var password = String(req.body.password || "").trim();
    var name = String(req.body.name || "").trim();
    var role = String(req.body.role || "user").trim();
    var planTier = normalizePlanTier(req.body.plan_tier);
    if (!account || !password) return res.status(400).json({ error: "请输入账号和密码" });
    var [exist] = await pool.execute("SELECT id FROM customers WHERE account = ?", [account]);
    if (exist.length) return res.status(400).json({ error: "账号已存在" });
    var id = uuid();
    var now = isoNow();
    await pool.execute(
      "INSERT INTO customers (id, account, password_hash, name, role, status, created_at, updated_at, plan_tier, account_kind, parent_customer_id, permissions_json) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, '', '{}')",
      [id, account, hashPassword(password), name || account, role, now, now, planTier, ACCOUNT_KIND_OWNER]
    );
    var newShortId = await getCustomerShortId(id);
    if (newShortId) ensureCustomerReferenceRoot(newShortId);
    res.json({ id: id, account: account, name: name || account, role: role, plan_tier: planTier });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Admin: Plan Upgrade Requests ========== */

app.get("/api/admin/plan-upgrade-requests", adminAuthMiddleware, async function (req, res) {
  try {
    var status = String((req.query && req.query.status) || "").trim();
    var sql = "SELECT r.*, c.account AS customer_account, c.name AS customer_name FROM plan_upgrade_requests r LEFT JOIN customers c ON c.id = r.customer_id";
    var params = [];
    if (status) {
      sql += " WHERE r.status = ?";
      params.push(status);
    }
    sql += " ORDER BY r.created_at DESC";
    var [rows] = await pool.execute(sql, params);
    res.json({
      requests: rows.map(function (r) {
        var f = formatUpgradeRequestRow(r);
        f.customer_account = r.customer_account || "";
        f.customer_name = r.customer_name || "";
        return f;
      }),
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/admin/plan-upgrade-requests/:id/approve", adminAuthMiddleware, async function (req, res) {
  try {
    var id = String(req.params.id || "").trim();
    var [rows] = await pool.execute("SELECT * FROM plan_upgrade_requests WHERE id = ?", [id]);
    if (!rows.length) return res.status(404).json({ error: "申请不存在" });
    var row = rows[0];
    if (row.status !== "pending") return res.status(400).json({ error: "申请已处理" });
    var result = await applyCustomerPlanTier(row.customer_id, row.to_tier);
    if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
    var now = isoNow();
    var reviewNote = String((req.body && req.body.review_note) || "").slice(0, 500);
    await pool.execute(
      "UPDATE plan_upgrade_requests SET status = 'approved', reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ? WHERE id = ?",
      [req.adminUser.id, now, reviewNote, now, id]
    );
    res.json({ ok: true, plan_tier: result.plan_tier });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/admin/plan-upgrade-requests/:id/reject", adminAuthMiddleware, async function (req, res) {
  try {
    var id = String(req.params.id || "").trim();
    var [rows] = await pool.execute("SELECT * FROM plan_upgrade_requests WHERE id = ?", [id]);
    if (!rows.length) return res.status(404).json({ error: "申请不存在" });
    var row = rows[0];
    if (row.status !== "pending") return res.status(400).json({ error: "申请已处理" });
    var now = isoNow();
    var reviewNote = String((req.body && req.body.review_note) || "").slice(0, 500);
    await pool.execute(
      "UPDATE plan_upgrade_requests SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ? WHERE id = ?",
      [req.adminUser.id, now, reviewNote, now, id]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Admin: User Management (users 表 - 管理员) ========== */

app.get("/api/admin/users", adminAuthMiddleware, async function (req, res) {
  try {
    var [rows] = await pool.execute("SELECT id, username, name, role, status, created_at, updated_at FROM users ORDER BY created_at DESC");
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/admin/users", adminAuthMiddleware, async function (req, res) {
  try {
    var username = String(req.body.username || "").trim();
    var password = String(req.body.password || "").trim();
    var name = String(req.body.name || "").trim();
    var role = String(req.body.role || "admin").trim();
    if (!username || !password) return res.status(400).json({ error: "请输入账号和密码" });
    if (password.length < 6) return res.status(400).json({ error: "密码长度不能少于6位" });
    var [exist] = await pool.execute("SELECT id FROM users WHERE username = ?", [username]);
    if (exist.length) return res.status(400).json({ error: "账号已存在" });
    var id = uuid();
    var now = isoNow();
    await pool.execute(
      "INSERT INTO users (id, username, password_hash, name, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)",
      [id, username, hashPassword(password), name || username, role, now, now]
    );
    res.json({ id: id, username: username, name: name || username, role: role });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/admin/users/:id", adminAuthMiddleware, async function (req, res) {
  try {
    var id = req.params.id;
    var body = req.body || {};
    var sets = [];
    var vals = [];
    if (body.name !== undefined) { sets.push("name = ?"); vals.push(String(body.name)); }
    if (body.role !== undefined) { sets.push("role = ?"); vals.push(String(body.role)); }
    if (body.status !== undefined) { sets.push("status = ?"); vals.push(String(body.status)); }
    if (body.password) { sets.push("password_hash = ?"); vals.push(hashPassword(body.password)); }
    if (!sets.length) return res.json({ ok: true });
    sets.push("updated_at = ?"); vals.push(isoNow());
    vals.push(id);
    await pool.execute("UPDATE users SET " + sets.join(", ") + " WHERE id = ?", vals);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/admin/users/:id", adminAuthMiddleware, async function (req, res) {
  try {
    if (req.adminUser.id === req.params.id) return res.status(400).json({ error: "不能删除当前登录用户" });
    await pool.execute("DELETE FROM users WHERE id = ?", [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Team Members（专业版主账号） ========== */

app.get("/api/team/members", authMiddleware, ownerProMiddleware, async function (req, res) {
  try {
    var [rows] = await pool.execute(
      "SELECT id, account, name, status, created_at, updated_at, permissions_json FROM customers WHERE parent_customer_id = ? AND account_kind = ? ORDER BY created_at ASC",
      [req.memberId, ACCOUNT_KIND_SUB]
    );
    var owner = await loadCustomerById(req.memberId);
    res.json({
      members: rows.map(formatTeamMemberRow),
      limit: ownerSubAccountLimit(owner),
      count: rows.length,
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/team/members", authMiddleware, ownerProMiddleware, async function (req, res) {
  try {
    var result = await createSubAccountForOwner(req.memberId, req.body || {});
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    res.json(result.member);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/team/members/:id", authMiddleware, ownerProMiddleware, async function (req, res) {
  try {
    var subId = req.params.id;
    var body = req.body || {};
    var [rows] = await pool.execute(
      "SELECT id FROM customers WHERE id = ? AND parent_customer_id = ? AND account_kind = ?",
      [subId, req.memberId, ACCOUNT_KIND_SUB]
    );
    if (!rows.length) return res.status(404).json({ error: "子账号不存在" });
    var sets = [];
    var vals = [];
    if (body.name !== undefined) { sets.push("name = ?"); vals.push(String(body.name)); }
    if (body.status !== undefined) { sets.push("status = ?"); vals.push(String(body.status)); }
    if (body.password) { sets.push("password_hash = ?"); vals.push(hashPassword(body.password)); }
    if (body.permissions !== undefined) {
      var permVal = permCatalog.validatePermissionsInput(body.permissions);
      if (!permVal.ok) return res.status(400).json({ error: permVal.error });
      sets.push("permissions_json = ?");
      vals.push(JSON.stringify(permVal.permissions));
    }
    if (!sets.length) return res.json({ ok: true });
    sets.push("updated_at = ?");
    vals.push(isoNow());
    vals.push(subId);
    await pool.execute("UPDATE customers SET " + sets.join(", ") + " WHERE id = ?", vals);
    var updated = await loadCustomerById(subId);
    res.json(formatTeamMemberRow(updated));
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/team/members/:id", authMiddleware, ownerProMiddleware, async function (req, res) {
  try {
    var subId = req.params.id;
    var [rows] = await pool.execute(
      "SELECT id FROM customers WHERE id = ? AND parent_customer_id = ? AND account_kind = ?",
      [subId, req.memberId, ACCOUNT_KIND_SUB]
    );
    if (!rows.length) return res.status(404).json({ error: "子账号不存在" });
    await pool.execute("DELETE FROM customers WHERE id = ?", [subId]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Team Invitations（子账号注册邀请链接） ========== */

app.post("/api/team/invitations", authMiddleware, ownerProMiddleware, async function (req, res) {
  try {
    var check = await assertOwnerProCustomer(req.memberId);
    if (check.error) return res.status(400).json({ error: check.error });

    var inviteOwnerLimit = ownerSubAccountLimit(check.owner);
    var cnt = await countSubAccounts(req.memberId);
    if (cnt >= inviteOwnerLimit) {
      return res.status(400).json({ error: "子账号数量已达上限（" + inviteOwnerLimit + "）" });
    }

    var permVal = permCatalog.validatePermissionsInput(
      (req.body && req.body.permissions) || { granted: permCatalog.PRESET_TEMPLATES.viewer.granted }
    );
    if (!permVal.ok) return res.status(400).json({ error: permVal.error });
    if (!permVal.permissions.granted || !permVal.permissions.granted.length) {
      return res.status(400).json({ error: "请至少选择一项权限" });
    }

    var maxUses = normalizeInviteMaxUses((req.body && req.body.max_uses) != null ? req.body.max_uses : 1);
    var token = generateInviteToken();
    var now = Date.now();
    var createdAt = new Date(now).toISOString();
    var expiresAt = new Date(now + INVITE_TOKEN_TTL_MS).toISOString();

    await pool.execute(
      "INSERT INTO invite_tokens (token, owner_id, permissions_json, created_at, expires_at, max_uses, used_count) VALUES (?, ?, ?, ?, ?, ?, 0)",
      [token, req.memberId, JSON.stringify(permVal.permissions), createdAt, expiresAt, maxUses]
    );

    res.json({
      token: token,
      url: buildInviteUrl(token, req),
      expires_at: expiresAt,
      max_uses: maxUses,
      used_count: 0,
      remaining_uses: maxUses,
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Plan Upgrade Requests（用户申请 → 运营审批） ========== */

function formatUpgradeRequestRow(row) {
  return {
    id: row.id,
    customer_id: row.customer_id,
    from_tier: row.from_tier,
    to_tier: row.to_tier,
    status: row.status,
    note: row.note || "",
    reviewed_by: row.reviewed_by || "",
    reviewed_at: row.reviewed_at || "",
    review_note: row.review_note || "",
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

app.get("/api/customer/upgrade-request/active", authMiddleware, async function (req, res) {
  try {
    if (req.accountKind !== ACCOUNT_KIND_OWNER) {
      return res.json({ request: null });
    }
    var [rows] = await pool.execute(
      "SELECT * FROM plan_upgrade_requests WHERE customer_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
      [req.memberId]
    );
    res.json({ request: rows.length ? formatUpgradeRequestRow(rows[0]) : null });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/customer/upgrade-request", authMiddleware, async function (req, res) {
  try {
    if (req.accountKind !== ACCOUNT_KIND_OWNER) {
      return res.status(403).json({ error: "仅主账号可提交升级申请" });
    }
    var toTier = normalizePlanTier((req.body && req.body.to_tier) || PLAN_TIER_PLUS);
    if (toTier === PLAN_TIER_FREE) {
      return res.status(400).json({ error: "请选择升级到升级版或专业版" });
    }
    if (req.planTier === toTier) {
      return res.status(400).json({ error: "当前已是该套餐" });
    }
    if (req.planTier === PLAN_TIER_PRO) {
      return res.status(400).json({ error: "专业版无需再升级" });
    }
    var note = String((req.body && req.body.note) || "").slice(0, 500);
    var [existing] = await pool.execute(
      "SELECT id FROM plan_upgrade_requests WHERE customer_id = ? AND status = 'pending' LIMIT 1",
      [req.memberId]
    );
    if (existing.length) {
      return res.status(400).json({ error: "已有待处理的升级申请，请耐心等待" });
    }
    var id = uuid();
    var now = isoNow();
    await pool.execute(
      "INSERT INTO plan_upgrade_requests (id, customer_id, from_tier, to_tier, status, note, review_note, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, '', ?, ?)",
      [id, req.memberId, req.planTier, toTier, note, now, now]
    );
    var [rows] = await pool.execute("SELECT * FROM plan_upgrade_requests WHERE id = ?", [id]);
    res.json({ request: formatUpgradeRequestRow(rows[0]) });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/public/invitations/:token", async function (req, res) {
  try {
    var token = String(req.params.token || "").trim();
    if (!token) return res.json({ code: 1, message: "无效链接", data: { valid: false, reason: "invalid" } });

    var [rows] = await pool.execute("SELECT * FROM invite_tokens WHERE token = ?", [token]);
    if (!rows.length) {
      return res.json({ code: 1, message: "链接不存在或已失效", data: { valid: false, reason: "not_found" } });
    }
    var row = rows[0];
    var maxUses = Number(row.max_uses) || 1;
    var usedCount = Number(row.used_count) || 0;
    if (usedCount >= maxUses) {
      return res.json({ code: 1, message: "链接使用次数已耗尽", data: { valid: false, reason: "used" } });
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return res.json({ code: 1, message: "链接已过期", data: { valid: false, reason: "expired" } });
    }

    var owner = await loadCustomerById(row.owner_id);
    if (!owner || owner.status !== "active") {
      return res.json({ code: 1, message: "邀请方不可用", data: { valid: false, reason: "owner_unavailable" } });
    }

    res.json({
      code: 0,
      message: "ok",
      data: {
        valid: true,
        owner_name: owner.name || owner.account,
        expires_at: row.expires_at,
        max_uses: maxUses,
        used_count: usedCount,
        remaining_uses: maxUses - usedCount,
      },
    });
  } catch (e) {
    res.json({ code: 1, message: String(e && e.message ? e.message : e), data: { valid: false, reason: "error" } });
  }
});

app.post("/api/public/invitations/:token/register", async function (req, res) {
  try {
    var token = String(req.params.token || "").trim();
    var account = String((req.body && (req.body.account || req.body.username)) || "").trim();
    var password = String((req.body && req.body.password) || "").trim();
    var name = String((req.body && req.body.name) || "").trim();
    if (!token) return res.json({ code: 1, message: "无效链接", data: null });
    if (!account || !password) return res.json({ code: 1, message: "请输入账号和密码", data: null });
    if (password.length < 6) return res.json({ code: 1, message: "密码长度不能少于6位", data: null });

    var nowIso = isoNow();
    var [claimResult] = await pool.execute(
      "UPDATE invite_tokens SET used_count = used_count + 1, used_at = ? WHERE token = ? AND used_count < max_uses AND expires_at > ?",
      [nowIso, token, nowIso]
    );
    if (!claimResult.affectedRows) {
      return res.json({ code: 1, message: "链接已失效", data: null });
    }

    var [tokenRows] = await pool.execute("SELECT * FROM invite_tokens WHERE token = ?", [token]);
    if (!tokenRows.length) {
      return res.json({ code: 1, message: "链接已失效", data: null });
    }
    var tokenRow = tokenRows[0];

    async function releaseToken() {
      try {
        await pool.execute(
          "UPDATE invite_tokens SET used_count = used_count - 1 WHERE token = ? AND used_count > 0",
          [token]
        );
      } catch (e) {}
    }

    var owner = await loadCustomerById(tokenRow.owner_id);
    if (!owner || owner.status !== "active" || normalizeAccountKind(owner.account_kind) !== ACCOUNT_KIND_OWNER) {
      await releaseToken();
      return res.json({ code: 1, message: "邀请方不可用", data: null });
    }
    if (normalizePlanTier(owner.plan_tier) !== PLAN_TIER_PRO) {
      await releaseToken();
      return res.json({ code: 1, message: "邀请方非专业版", data: null });
    }

    var registerLimit = ownerSubAccountLimit(owner);
    var cnt = await countSubAccounts(owner.id);
    if (cnt >= registerLimit) {
      await releaseToken();
      return res.json({ code: 1, message: "子账号数量已达上限（" + registerLimit + "）", data: null });
    }

    var [exist] = await pool.execute("SELECT id FROM customers WHERE account = ?", [account]);
    if (exist.length) {
      await releaseToken();
      return res.json({ code: 1, message: "该账号已被注册", data: null });
    }

    var perms = parsePermissionsJson(tokenRow.permissions_json);
    var newId = uuid();
    try {
      await pool.execute(
        "INSERT INTO customers (id, account, password_hash, name, role, status, created_at, updated_at, plan_tier, account_kind, parent_customer_id, permissions_json, sso_profile_json) VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?, ?, ?, ?, '{}')",
        [
          newId,
          account,
          hashPassword(password),
          name || account,
          nowIso,
          nowIso,
          PLAN_TIER_PRO,
          ACCOUNT_KIND_SUB,
          owner.id,
          JSON.stringify(perms),
        ]
      );
    } catch (insertErr) {
      await releaseToken();
      throw insertErr;
    }

    await pool.execute(
      "UPDATE invite_tokens SET used_by_id = ? WHERE token = ?",
      [newId, token]
    );

    var jwt = generateToken(
      buildCustomerTokenPayload({
        id: newId,
        account: account,
        role: "user",
        plan_tier: PLAN_TIER_PRO,
        account_kind: ACCOUNT_KIND_SUB,
        parent_customer_id: owner.id,
      })
    );
    res.json({ code: 0, message: "ok", data: { token: jwt, account: account } });
  } catch (e) {
    res.json({ code: 1, message: String(e && e.message ? e.message : e), data: null });
  }
});

function sendPermissionCatalog(res) {
  res.json({
    version: permCatalog.PERMISSION_VERSION,
    tree: permCatalog.PERMISSION_TREE,
    leaves: permCatalog.LEAF_PERMISSIONS,
    presets: permCatalog.PRESET_TEMPLATES,
    blockedForSub: permCatalog.BLOCKED_FOR_SUB,
  });
}

app.get("/api/permissions/catalog", authMiddleware, ownerProMiddleware, function (req, res) {
  sendPermissionCatalog(res);
});

app.get("/api/admin/permissions/catalog", adminAuthMiddleware, function (req, res) {
  sendPermissionCatalog(res);
});

/* ========== End Auth ========== */

app.get("/api/workspace", optionalAuthMiddleware, async function (req, res) {
  try {
    var data = await readWorkspace(req.customerId);
    if (data.productLines.length === 0) {
      await seedDefault(req.customerId);
      data = await readWorkspace(req.customerId);
    }
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/workspace", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (req.accountKind === ACCOUNT_KIND_SUB) {
      var oldWs = await readWorkspace(req.customerId);
      var wsCheck = permCatalog.checkWorkspaceWrite(getMemberGrantedList(req), oldWs, req.body || {});
      if (!wsCheck.allowed) {
        res.status(403).json({ error: wsCheck.message || "无工作区写入权限" });
        return;
      }
    }
    await writeWorkspace(req.body, req.customerId);
    res.json(await readWorkspace(req.customerId));
  } catch (e) {
    res.status(400).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/pool", optionalAuthMiddleware, async function (req, res) {
  try {
    res.json(await readPool(req.customerId));
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/pool", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (req.accountKind === ACCOUNT_KIND_SUB) {
      var oldPool = await readPool(req.customerId);
      var poolCheck = permCatalog.checkPoolWrite(
        getMemberGrantedList(req),
        (oldPool && oldPool.items) || [],
        (req.body && req.body.items) || []
      );
      if (!poolCheck.allowed) {
        res.status(403).json({ error: poolCheck.message || "无需求池写入权限" });
        return;
      }
    }
    await writePool(req.body, req.customerId);
    res.json(await readPool(req.customerId));
  } catch (e) {
    res.status(400).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== 状态联动级联 API ========== */

// 工具：拉取需求标题映射
async function getPoolItemMap(cid, ids) {
  var items = await findPoolItemsByIds(cid, ids);
  var m = {};
  items.forEach(function (x) { m[String(x.id)] = x; });
  return m;
}

// 文档关联需求 attach-pool（preview + confirm）
app.post("/api/documents/:id/attach-pool", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var cid = req.customerId;
    var docId = String(req.params.id || "");
    var body = req.body || {};
    var nextIds = Array.isArray(body.poolItemIds) ? body.poolItemIds.map(function (x) { return String(x); }).filter(Boolean) : null;
    if (nextIds == null) return res.status(400).json({ error: "缺少 poolItemIds" });
    var confirm = String(req.query.confirm || "") === "1";
    var doc = await findDocumentById(cid, docId);
    if (!doc) return res.status(404).json({ error: "文档不存在" });
    var prevIds = docPoolIdsRaw(doc);
    var added = nextIds.filter(function (pid) { return prevIds.indexOf(pid) === -1; });
    var poolMap = await getPoolItemMap(cid, added);
    // 阻止：终态/挂起需求不能新增关联
    var blockers = [];
    added.forEach(function (pid) {
      var p = poolMap[pid];
      if (!p) return;
      var err = checkReqAttachable(p.status);
      if (err) blockers.push({ id: pid, summary: p.summary, status: p.status, reason: err });
    });
    if (blockers.length) return res.status(400).json({ error: "存在不可关联的需求", blockers: blockers });
    // 预览：需求 status ∈ {已接受, 规划中} → 已纳入需求版本规划
    var willCascade = [];
    added.forEach(function (pid) {
      var p = poolMap[pid];
      if (!p) return;
      if (p.status === "已接受" || p.status === "规划中") {
        willCascade.push({ id: pid, summary: p.summary, from: p.status, to: "已纳入需求版本规划" });
      }
    });
    if (!confirm) {
      return res.json({ preview: true, added: added, willCascade: willCascade });
    }
    // 执行：写文档 pool_item_ids
    await pool.execute(
      "UPDATE documents SET pool_item_ids = ?, pool_item_id = ?, updated_at = ? WHERE customer_id = ? AND id = ?",
      [nextIds.join(","), nextIds[0] || "", isoNow(), cid, docId]
    );
    // 执行：级联改需求状态
    for (var i = 0; i < willCascade.length; i++) {
      await pool.execute(
        "UPDATE requirement_pool SET status = ?, updated_at = ? WHERE customer_id = ? AND id = ?",
        ["已纳入需求版本规划", isoNow(), cid, willCascade[i].id]
      );
    }
    res.json({ ok: true, cascaded: willCascade.length });
  } catch (e) {
    res.status(400).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 文档 草稿 → 已完成（preview + confirm）
app.post("/api/documents/:id/complete", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var cid = req.customerId;
    var docId = String(req.params.id || "");
    var confirm = String(req.query.confirm || "") === "1";
    var doc = await findDocumentById(cid, docId);
    if (!doc) return res.status(404).json({ error: "文档不存在" });
    var err = checkDocStatusTransition(doc.status, "已完成", { fromCascade: false });
    if (err) return res.status(400).json({ error: err });
    var poolIds = docPoolIdsRaw(doc);
    var items = await findPoolItemsByIds(cid, poolIds);
    var willCascade = [];
    items.forEach(function (p) {
      if (p.status === "已接受" || p.status === "规划中" || p.status === "已纳入需求版本规划") {
        willCascade.push({ id: p.id, summary: p.summary, from: p.status, to: "需求设计中" });
      }
    });
    if (!confirm) {
      return res.json({ preview: true, doc: { id: doc.id, title: doc.title }, willCascade: willCascade });
    }
    await pool.execute(
      "UPDATE documents SET status = ?, updated_at = ? WHERE customer_id = ? AND id = ?",
      ["已完成", isoNow(), cid, docId]
    );
    for (var i = 0; i < willCascade.length; i++) {
      await pool.execute(
        "UPDATE requirement_pool SET status = ?, updated_at = ? WHERE customer_id = ? AND id = ?",
        ["需求设计中", isoNow(), cid, willCascade[i].id]
      );
    }
    res.json({ ok: true, cascaded: willCascade.length });
  } catch (e) {
    res.status(400).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 迭代 → 开发中（preview + confirm）：关联需求 → 进入开发
app.post("/api/iterations/:id/enter-dev", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var cid = req.customerId;
    var iterId = String(req.params.id || "");
    var confirm = String(req.query.confirm || "") === "1";
    var iter = await findIterationById(cid, iterId);
    if (!iter) return res.status(404).json({ error: "迭代不存在" });
    if (iter.status === "已上线") return res.status(400).json({ error: "迭代「已上线」为终态，禁止再变更状态" });
    var docs = await findDocumentsByIterationId(cid, iterId);
    var allPoolIds = {};
    docs.forEach(function (d) {
      docPoolIdsRaw(d).forEach(function (pid) { allPoolIds[pid] = true; });
    });
    var poolIdList = Object.keys(allPoolIds);
    var items = await findPoolItemsByIds(cid, poolIdList);
    var willCascade = [];
    items.forEach(function (p) {
      if (p.status === "已接受" || p.status === "规划中" || p.status === "已纳入需求版本规划" || p.status === "需求设计中") {
        willCascade.push({ id: p.id, summary: p.summary, from: p.status, to: "进入开发" });
      }
    });
    if (!confirm) {
      return res.json({ preview: true, iteration: { id: iter.id, name: iter.name }, willCascade: willCascade });
    }
    await pool.execute(
      "UPDATE iterations SET status = ? WHERE customer_id = ? AND id = ?",
      ["开发中", cid, iterId]
    );
    for (var i = 0; i < willCascade.length; i++) {
      await pool.execute(
        "UPDATE requirement_pool SET status = ?, updated_at = ? WHERE customer_id = ? AND id = ?",
        ["进入开发", isoNow(), cid, willCascade[i].id]
      );
    }
    res.json({ ok: true, cascaded: willCascade.length });
  } catch (e) {
    res.status(400).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 迭代 → 已上线（preview + confirm）：选中文档批量"已上线" + 聚合需求"已上线"
app.post("/api/iterations/:id/launch", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var cid = req.customerId;
    var iterId = String(req.params.id || "");
    var confirm = String(req.query.confirm || "") === "1";
    var iter = await findIterationById(cid, iterId);
    if (!iter) return res.status(404).json({ error: "迭代不存在" });
    var allDocs = await findDocumentsByIterationId(cid, iterId);
    var completedDocs = allDocs.filter(function (d) { return d.status === "已完成"; });
    var body = req.body || {};
    var selectedIds = Array.isArray(body.documentIds)
      ? body.documentIds.map(function (x) { return String(x); }).filter(Boolean)
      : completedDocs.map(function (d) { return String(d.id); });
    var docsToLaunch = completedDocs.filter(function (d) { return selectedIds.indexOf(String(d.id)) !== -1; });

    // 计算哪些需求"所有关联文档都将 = 已上线"
    var affectedPoolIds = {};
    docsToLaunch.forEach(function (d) {
      docPoolIdsRaw(d).forEach(function (pid) { affectedPoolIds[pid] = true; });
    });
    var poolIdList = Object.keys(affectedPoolIds);
    var allItems = await findPoolItemsByIds(cid, poolIdList);
    var willReqLaunch = [];
    for (var pi = 0; pi < allItems.length; pi++) {
      var p = allItems[pi];
      if (REQ_TERMINAL[p.status]) continue;
      // 查询该需求关联的所有文档
      var allLinkedDocs = await findDocumentsByPoolItemId(cid, p.id);
      var willAllOnline = allLinkedDocs.every(function (ld) {
        if (ld.status === "已上线") return true;
        return docsToLaunch.some(function (dl) { return String(dl.id) === String(ld.id); });
      });
      if (willAllOnline && allLinkedDocs.length > 0) {
        willReqLaunch.push({ id: p.id, summary: p.summary, from: p.status, to: "已上线" });
      }
    }

    if (!confirm) {
      return res.json({
        preview: true,
        iteration: { id: iter.id, name: iter.name },
        completedDocs: completedDocs.map(function (d) { return { id: d.id, title: d.title }; }),
        willReqLaunch: willReqLaunch,
      });
    }
    // 执行：文档批量改"已上线"
    for (var di = 0; di < docsToLaunch.length; di++) {
      await pool.execute(
        "UPDATE documents SET status = ?, updated_at = ? WHERE customer_id = ? AND id = ?",
        ["已上线", isoNow(), cid, docsToLaunch[di].id]
      );
    }
    // 执行：迭代 → 已上线
    await pool.execute(
      "UPDATE iterations SET status = ? WHERE customer_id = ? AND id = ?",
      ["已上线", cid, iterId]
    );
    // 执行：聚合需求 → 已上线
    for (var ri = 0; ri < willReqLaunch.length; ri++) {
      await pool.execute(
        "UPDATE requirement_pool SET status = ?, updated_at = ? WHERE customer_id = ? AND id = ?",
        ["已上线", isoNow(), cid, willReqLaunch[ri].id]
      );
    }
    res.json({ ok: true, launchedDocs: docsToLaunch.length, launchedReqs: willReqLaunch.length });
  } catch (e) {
    res.status(400).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/prd/requirement-doc-image", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var mime = String(body.mime || "").trim().toLowerCase();
    if (!mime || mime.indexOf("image/") !== 0) {
      res.status(400).json({ error: "仅支持图片文件" });
      return;
    }
    var b64 = String(body.dataBase64 || "").trim();
    if (!b64) {
      res.status(400).json({ error: "缺少图片数据" });
      return;
    }
    var buf = Buffer.from(b64, "base64");
    if (!buf.length) {
      res.status(400).json({ error: "图片数据无效" });
      return;
    }
    if (buf.length > 8 * 1024 * 1024) {
      res.status(400).json({ error: "图片超过 8MB 限制" });
      return;
    }
    var assetsDir = path.join(loc.folder, "assets");
    fs.mkdirSync(assetsDir, { recursive: true });
    var fn = uniquePrdAssetFilename(assetsDir, safePrdAssetFilename(body.filename, mime));
    fs.writeFileSync(path.join(assetsDir, fn), buf);
    res.json({
      ok: true,
      file: fn,
      markdownPath: "assets/" + fn,
      url: prdAssetPublicUrl(loc.folderName, fn, loc.customerShortId),
    });
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1) {
      res.status(404).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

// ---------- PRD 变更记录 ----------
function prdRevHash(s) {
  return crypto.createHash("sha256").update(String(s == null ? "" : s), "utf8").digest("hex");
}
async function prdRevLatestHash(documentId) {
  var [rows] = await pool.execute(
    "SELECT content_hash FROM prd_revisions WHERE document_id = ? ORDER BY created_at DESC LIMIT 1",
    [documentId]
  );
  return rows.length ? String(rows[0].content_hash || "") : "";
}
async function prdRevInsert(opts) {
  var id = crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  var body = String(opts.body || "");
  var hash = prdRevHash(body);
  var byteSize = Buffer.byteLength(body, "utf8");
  var now = isoNow();
  await pool.execute(
    "INSERT INTO prd_revisions (id, customer_id, document_id, member_id, member_name, kind, note, body_md, content_hash, byte_size, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [id, opts.customerId || "", opts.documentId, opts.memberId || "", opts.memberName || "", opts.kind || "auto", String(opts.note || "").slice(0, 500), body, hash, byteSize, now]
  );
  return { id: id, hash: hash, createdAt: now };
}
async function prdRevDocAuthCheck(req, res, documentId) {
  if (!req.memberId) { res.status(401).json({ error: "未登录" }); return null; }
  var loc = await getDocumentPrototypePaths(documentId, req.customerId);
  if (!loc) { res.status(404).json({ error: "文档不存在" }); return null; }
  return loc;
}
async function prdRevReadCurrentBody(loc) {
  try {
    if (!fs.existsSync(loc.requirementFile)) return "";
    return fs.readFileSync(loc.requirementFile, "utf8");
  } catch (e) { return ""; }
}
function prdRevMemberName(req) {
  return String(
    (req.authUser && (req.authUser.name || req.authUser.account)) ||
    req.ownerName || ""
  ).slice(0, 255);
}

app.put("/api/prd/requirement-doc", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var body = req.body || {};
    var docId = String(body.documentId || "").trim();
    var out = await saveRequirementDocToDisk(body.documentId, body.content, req.customerId);
    // 内容与磁盘完全一致 → 不写文件、不入快照、不发通知
    if (out.changed === false) {
      res.json({ ok: true, path: out.path, changeSummary: "无变更，未记录", unchanged: true });
      return;
    }
    var changeSummary = out.changeSummary || "无章节内容变更";
    res.json({ ok: true, path: out.path, changeSummary: changeSummary });
    // 自动快照：与最新一条不同才写入,避免反复保存灌满表
    if (docId) {
      try {
        var savedBody = String(body.content || "");
        var nextHash = prdRevHash(savedBody);
        var lastHash = await prdRevLatestHash(docId);
        if (nextHash !== lastHash) {
          await prdRevInsert({
            customerId: req.customerId || "",
            documentId: docId,
            memberId: req.memberId || "",
            memberName: prdRevMemberName(req),
            kind: "auto",
            note: changeSummary === "无章节内容变更" ? "" : changeSummary,
            body: savedBody,
          });
        }
      } catch (snapErr) {
        console.warn("[prd_revisions] auto snapshot failed:", snapErr && snapErr.message ? snapErr.message : snapErr);
      }
    }
    try {
      console.log("[企微通知] PRD 章节摘要:", changeSummary);
      await enqueueDocNotification(docId, "prd", "PRD 文档更新", changeSummary);
    } catch (ne) {}
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1) {
      res.status(404).json({ error: msg });
    } else if (msg.indexOf("缺少 documentId") !== -1) {
      res.status(400).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

app.get("/api/prd/revisions", optionalAuthMiddleware, async function (req, res) {
  try {
    var documentId = String(req.query.documentId || "").trim();
    if (!documentId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var loc = await prdRevDocAuthCheck(req, res, documentId);
    if (!loc) return;
    var limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    var [rows] = await pool.execute(
      "SELECT id, member_id, member_name, kind, note, byte_size, content_hash, created_at FROM prd_revisions WHERE document_id = ? ORDER BY created_at DESC LIMIT " + limit,
      [documentId]
    );
    res.json({
      revisions: rows.map(function (r) {
        return {
          id: r.id,
          memberId: r.member_id,
          memberName: r.member_name || "",
          kind: r.kind,
          note: r.note || "",
          byteSize: r.byte_size || 0,
          contentHash: r.content_hash,
          createdAt: r.created_at,
        };
      }),
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/prd/revisions/:id", optionalAuthMiddleware, async function (req, res) {
  try {
    var revId = String(req.params.id || "").trim();
    if (!revId) { res.status(400).json({ error: "缺少 id" }); return; }
    var [rows] = await pool.execute(
      "SELECT id, customer_id, document_id, member_id, member_name, kind, note, body_md, content_hash, byte_size, created_at FROM prd_revisions WHERE id = ?",
      [revId]
    );
    if (!rows.length) { res.status(404).json({ error: "版本不存在" }); return; }
    var r = rows[0];
    var loc = await prdRevDocAuthCheck(req, res, r.document_id);
    if (!loc) return;
    res.json({
      id: r.id,
      documentId: r.document_id,
      memberId: r.member_id,
      memberName: r.member_name || "",
      kind: r.kind,
      note: r.note || "",
      byteSize: r.byte_size || 0,
      contentHash: r.content_hash,
      bodyMd: r.body_md || "",
      createdAt: r.created_at,
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/prd/revisions/milestone", optionalAuthMiddleware, express.json({ limit: "10mb" }), async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.requirement_doc.revisions.milestone")) {
      res.status(403).json({ error: "无创建里程碑快照权限" }); return;
    }
    var body = req.body || {};
    var documentId = String(body.documentId || "").trim();
    if (!documentId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var loc = await prdRevDocAuthCheck(req, res, documentId);
    if (!loc) return;
    var note = String(body.note || "").trim();
    if (!note) { res.status(400).json({ error: "请填写版本备注" }); return; }
    var current = await prdRevReadCurrentBody(loc);
    var rec = await prdRevInsert({
      customerId: req.customerId || "",
      documentId: documentId,
      memberId: req.memberId || "",
      memberName: prdRevMemberName(req),
      kind: "milestone",
      note: note,
      body: current,
    });
    res.json({ ok: true, id: rec.id, createdAt: rec.createdAt });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/prd/revisions/:id/note", optionalAuthMiddleware, express.json({ limit: "100kb" }), async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.requirement_doc.revisions.edit_note")) {
      res.status(403).json({ error: "无编辑快照说明权限" }); return;
    }
    var revId = String(req.params.id || "").trim();
    if (!revId) { res.status(400).json({ error: "缺少 id" }); return; }
    var note = String((req.body || {}).note || "").trim();
    if (note.length > 500) note = note.slice(0, 500);
    var [rows] = await pool.execute(
      "SELECT id, document_id FROM prd_revisions WHERE id = ?",
      [revId]
    );
    if (!rows.length) { res.status(404).json({ error: "版本不存在" }); return; }
    var loc = await prdRevDocAuthCheck(req, res, rows[0].document_id);
    if (!loc) return;
    await pool.execute("UPDATE prd_revisions SET note = ? WHERE id = ?", [note, revId]);
    res.json({ ok: true, id: revId, note: note });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/prd/revisions/:id/restore", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.requirement_doc.revisions.restore")) {
      res.status(403).json({ error: "无回滚到历史版本权限" }); return;
    }
    var revId = String(req.params.id || "").trim();
    if (!revId) { res.status(400).json({ error: "缺少 id" }); return; }
    var [rows] = await pool.execute(
      "SELECT id, customer_id, document_id, body_md FROM prd_revisions WHERE id = ?",
      [revId]
    );
    if (!rows.length) { res.status(404).json({ error: "版本不存在" }); return; }
    var target = rows[0];
    var loc = await prdRevDocAuthCheck(req, res, target.document_id);
    if (!loc) return;
    // 先把"当前状态"补存一条 auto,避免回滚前的内容丢失
    var current = await prdRevReadCurrentBody(loc);
    var currentHash = prdRevHash(current);
    var lastHash = await prdRevLatestHash(target.document_id);
    if (currentHash !== lastHash && current) {
      try {
        await prdRevInsert({
          customerId: req.customerId || "",
          documentId: target.document_id,
          memberId: req.memberId || "",
          memberName: prdRevMemberName(req),
          kind: "auto",
          note: "回滚前自动备份",
          body: current,
        });
      } catch (eBackup) {}
    }
    // 再把目标版写回
    var out = await saveRequirementDocToDisk(target.document_id, target.body_md, req.customerId);
    // 写一条 milestone 记一笔"回滚事件"
    try {
      await prdRevInsert({
        customerId: req.customerId || "",
        documentId: target.document_id,
        memberId: req.memberId || "",
        memberName: prdRevMemberName(req),
        kind: "milestone",
        note: "已回滚到 " + revId.slice(0, 8) + " 版本",
        body: target.body_md || "",
      });
    } catch (eMile) {}
    res.json({ ok: true, path: out.path });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/prd/requirement-doc/download", optionalAuthMiddleware, async function (req, res) {
  try {
    var id = String(req.query.documentId || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var filePath = loc.requirementFile;
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: "需求文档.md 不存在" });
      return;
    }
    var downloadName = safePrdName(loc.title) + "-需求文档.md";
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=\"" + encodeURIComponent(downloadName) + "\"; filename*=UTF-8''" + encodeURIComponent(downloadName)
    );
    res.sendFile(filePath);
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1) {
      res.status(404).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

app.post("/api/prd/prototype-html", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var html = String(body.html != null ? body.html : "");
    if (!html.trim()) {
      res.status(400).json({ error: "缺少 html 内容" });
      return;
    }
    var fn = safePrototypeHtmlFilename(body.filename);
    fs.mkdirSync(loc.prototypeFolder, { recursive: true });
    fs.writeFileSync(path.join(loc.prototypeFolder, fn), html, "utf8");
    var out = await refreshPrototypeIndexAndSidecar(id);
    res.json({ ok: true, file: fn, pages: out.pages });
    try { await enqueueDocNotification(id, "prototype", "原型页面上传", fn); } catch (ne) {}
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1) {
      res.status(404).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

var AI_TMP_UPLOADS_ROOT = path.join(PROJECT_ROOT, "tmp", "ai-uploads");
var AI_TMP_TTL_MS = 24 * 60 * 60 * 1000;
var AI_TMP_FILE_MAX = 20 * 1024 * 1024;
var AI_ATTACH_LINK_DIR = "__本次附件__";
try { fs.mkdirSync(AI_TMP_UPLOADS_ROOT, { recursive: true }); } catch (e) {}

function sweepAiTmpUploads() {
  try {
    var now = Date.now();
    var entries = fs.readdirSync(AI_TMP_UPLOADS_ROOT, { withFileTypes: true });
    for (var i = 0; i < entries.length; i++) {
      if (!entries[i].isDirectory()) continue;
      var p = path.join(AI_TMP_UPLOADS_ROOT, entries[i].name);
      try {
        var st = fs.statSync(p);
        if (now - st.mtimeMs > AI_TMP_TTL_MS) fs.rmSync(p, { recursive: true, force: true });
      } catch (e2) {}
    }
  } catch (e) {}
}
sweepAiTmpUploads();
setInterval(sweepAiTmpUploads, 60 * 60 * 1000).unref();

function aiTmpUploadId() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function readAiTmpUpload(id) {
  if (!id || typeof id !== "string" || !/^[a-z0-9\-]{4,80}$/i.test(id)) return null;
  var dir = path.join(AI_TMP_UPLOADS_ROOT, id);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
  var entries = fs.readdirSync(dir);
  if (!entries.length) return null;
  var filename = entries[0];
  var abs = path.join(dir, filename);
  if (!fs.statSync(abs).isFile()) return null;
  return { id: id, dir: dir, filename: filename, absPath: abs };
}

var aiUploadStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    var dir = req._aiUploadDir;
    if (!dir) { cb(new Error("上传目录未就绪")); return; }
    try { fs.mkdirSync(dir, { recursive: true }); cb(null, dir); } catch (e) { cb(e); }
  },
  filename: function (req, file, cb) {
    cb(null, safeKnowledgeFilename(file.originalname));
  },
});

var aiUpload = multer({
  storage: aiUploadStorage,
  limits: { fileSize: AI_TMP_FILE_MAX },
  fileFilter: function (req, file, cb) {
    if (!isAllowedKnowledgeFilename(file.originalname)) {
      cb(new Error("不支持的文件类型"));
      return;
    }
    cb(null, true);
  },
});

// ---------- AI 助手 LiteLLM 个人设置（Token / Base URL / Model） ----------
app.get("/api/ai/llm-settings", authMiddleware, async function (req, res) {
  try {
    if (!planAllows(req.planTier, "ai_assistant")) {
      res.status(403).json({ error: "当前套餐不支持 AI 助手，请升级到升级版" });
      return;
    }
    if (!req.memberId) {
      res.status(401).json({ error: "未登录" });
      return;
    }
    var st = await loadCustomerAiLlmSettings(req.memberId);
    if (!st) {
      res.status(404).json({ error: "用户不存在" });
      return;
    }
    res.json({
      configured: st.configured,
      prefix: st.prefix || "",
      baseUrl: st.baseUrl,
      model: st.model,
      updatedAt: st.updatedAt || "",
      suggestedModels: mergeAiLlmModelIds([], st.model),
      defaults: { baseUrl: AI_LLM_DEFAULT_BASE_URL, model: AI_LLM_DEFAULT_MODEL },
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/ai/llm-settings", authMiddleware, express.json({ limit: "64kb" }), async function (req, res) {
  try {
    if (!planAllows(req.planTier, "ai_assistant")) {
      res.status(403).json({ error: "当前套餐不支持 AI 助手，请升级到升级版" });
      return;
    }
    if (!req.memberId) {
      res.status(401).json({ error: "未登录" });
      return;
    }
    var body = req.body || {};
    var cur = await loadCustomerAiLlmSettings(req.memberId);
    if (!cur) {
      res.status(404).json({ error: "用户不存在" });
      return;
    }
    var baseUrl = body.baseUrl != null ? String(body.baseUrl).trim() : cur.baseUrl;
    var model = body.model != null ? String(body.model).trim() : cur.model;
    if (!baseUrl) baseUrl = AI_LLM_DEFAULT_BASE_URL;
    if (!model) model = AI_LLM_DEFAULT_MODEL;
    if (baseUrl.length > 255) {
      res.status(400).json({ error: "Base URL 过长" });
      return;
    }
    if (model.length > 128) {
      res.status(400).json({ error: "Model 过长" });
      return;
    }
    try {
      var u = new URL(baseUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad proto");
    } catch (eUrl) {
      res.status(400).json({ error: "Base URL 无效，需为 http(s) 地址" });
      return;
    }

    var enc = cur.enc || "";
    var prefix = cur.prefix || "";
    var apiKey = body.apiKey != null ? String(body.apiKey).trim() : "";
    if (apiKey) {
      if (apiKey.length < 8 || apiKey.length > 512) {
        res.status(400).json({ error: "Token 长度不合法" });
        return;
      }
      enc = aiLlmCrypto.encryptSecret(apiKey);
      prefix = aiLlmCrypto.keyPrefix(apiKey);
    }
    var now = isoNow();
    await pool.execute(
      "UPDATE customers SET ai_llm_api_key_enc = ?, ai_llm_api_key_prefix = ?, ai_llm_base_url = ?, ai_llm_model = ?, ai_llm_updated_at = ? WHERE id = ?",
      [enc || null, prefix, baseUrl, model, now, req.memberId]
    );
    res.json({
      ok: true,
      configured: !!(enc && String(enc).trim()),
      prefix: prefix,
      baseUrl: baseUrl,
      model: model,
      updatedAt: now,
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/ai/llm-settings", authMiddleware, async function (req, res) {
  try {
    if (!planAllows(req.planTier, "ai_assistant")) {
      res.status(403).json({ error: "当前套餐不支持 AI 助手，请升级到升级版" });
      return;
    }
    if (!req.memberId) {
      res.status(401).json({ error: "未登录" });
      return;
    }
    await pool.execute(
      "UPDATE customers SET ai_llm_api_key_enc = NULL, ai_llm_api_key_prefix = '', ai_llm_updated_at = ? WHERE id = ?",
      [isoNow(), req.memberId]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/ai/llm-models", authMiddleware, async function (req, res) {
  try {
    if (!planAllows(req.planTier, "ai_assistant")) {
      res.status(403).json({ error: "当前套餐不支持 AI 助手，请升级到升级版" });
      return;
    }
    if (!req.memberId) {
      res.status(401).json({ error: "未登录" });
      return;
    }
    var st = await loadCustomerAiLlmSettings(req.memberId);
    if (!st || !st.configured) {
      res.status(400).json({ error: "请先配置 Token", models: [] });
      return;
    }
    var apiKey = "";
    try {
      apiKey = aiLlmCrypto.decryptSecret(st.enc);
    } catch (eDec) {
      res.status(400).json({ error: "Token 解密失败，请重新保存", models: [] });
      return;
    }
    var url = aiLlmAgent.joinUrl(st.baseUrl, "/models");
    var data = await aiLlmAgent.httpJson(
      "GET",
      url,
      { Authorization: "Bearer " + apiKey },
      null,
      30000
    );
    var fetched = [];
    var arr = (data && Array.isArray(data.data)) ? data.data : (Array.isArray(data) ? data : []);
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];
      var id = typeof item === "string" ? item : (item && item.id);
      if (id) fetched.push(String(id));
    }
    var merged = mergeAiLlmModelIds(fetched, st.model);
    res.json({
      models: merged.map(function (mid) { return { id: mid }; }),
      model: st.model,
      baseUrl: st.baseUrl,
      suggestedModels: AI_LLM_SUGGESTED_MODELS.slice(),
    });
  } catch (e) {
    // 上游失败时仍返回预置列表，便于选择
    var fallback = mergeAiLlmModelIds([], "");
    res.status(200).json({
      error: aiLlmAgent.formatNetworkError(e),
      models: fallback.map(function (mid) { return { id: mid }; }),
      suggestedModels: AI_LLM_SUGGESTED_MODELS.slice(),
      message: "上游拉取失败，已回退预置模型列表",
    });
  }
});

function prepareAiUpload(req, res, next) {
  if (!planAllows(req.planTier, "ai_assistant")) {
    res.status(403).json({ error: "当前套餐不支持 AI 助手，请升级到升级版" });
    return;
  }
  sweepAiTmpUploads();
  var id = aiTmpUploadId();
  req._aiUploadId = id;
  req._aiUploadDir = path.join(AI_TMP_UPLOADS_ROOT, id);
  next();
}

app.post(
  "/api/ai/upload",
  optionalAuthMiddleware,
  prepareAiUpload,
  function (req, res, next) {
    aiUpload.single("file")(req, res, function (err) {
      if (err) {
        var msg = String(err && err.message ? err.message : err);
        if (req._aiUploadDir) {
          try { fs.rmSync(req._aiUploadDir, { recursive: true, force: true }); } catch (e) {}
        }
        if (/File too large/i.test(msg)) {
          res.status(413).json({ error: "文件超过 " + Math.round(AI_TMP_FILE_MAX / 1024 / 1024) + "MB" });
          return;
        }
        res.status(400).json({ error: msg || "上传失败" });
        return;
      }
      var f = req.file;
      if (!f) { res.status(400).json({ error: "缺少文件" }); return; }
      res.json({
        id: req._aiUploadId,
        name: f.filename,
        size: f.size,
        mime: f.mimetype || guessKnowledgeMime(f.filename),
      });
    });
  }
);

app.post("/api/ai/chat", optionalAuthMiddleware, express.json({ limit: "25mb" }), async function (req, res) {
  var child = null;
  var ended = false;
  var attachmentLinkDir = "";
  var hbTimer = null;
  var idleTimer = null;
  var lastActivity = Date.now();
  var AI_IDLE_TIMEOUT_MS = Number(process.env.AI_IDLE_TIMEOUT_MS) || 5 * 60 * 1000;
  // 兜底：客户端中途断开会让 res.write 后异步触发 socket 'error',
  // 没有 listener 就会被当成 unhandled 把整个 Node 进程 crash 掉。
  function __aiSwallowSocketErr(err) {
    if (!err) return;
    var code = err.code || "";
    if (code === "EPIPE" || code === "ECONNRESET" || code === "ERR_STREAM_WRITE_AFTER_END") {
      ended = true;
      if (child) { try { child.kill("SIGTERM"); } catch (eK) {} }
      return;
    }
    console.warn("[ai-chat] socket error:", err && err.message ? err.message : err);
  }
  try { res.on("error", __aiSwallowSocketErr); } catch (e0) {}
  try { req.on("error", __aiSwallowSocketErr); } catch (e0) {}
  try { req.on("close", function(){ ended = true; if (child) { try { child.kill("SIGTERM"); } catch(eK){} } }); } catch (e0) {}
  function touch() { lastActivity = Date.now(); }
  function send(obj) {
    if (ended) return;
    touch();
    try { res.write("data: " + JSON.stringify(obj) + "\n\n"); } catch (e) {}
  }
  function cleanupAttachmentLinks() {
    if (!attachmentLinkDir) return;
    try { fs.rmSync(attachmentLinkDir, { recursive: true, force: true }); } catch (e) {}
    attachmentLinkDir = "";
  }
  function finish(closeOk) {
    if (ended) return;
    ended = true;
    if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    cleanupAttachmentLinks();
    // 删除 system prompt 临时文件 (sysPromptFile 通过 var 提升到 route handler scope)
    if (typeof sysPromptFile === "string" && sysPromptFile) {
      try { fs.unlinkSync(sysPromptFile); } catch (eC) {}
      sysPromptFile = "";
    }
    try { res.end(); } catch (e) {}
  }
  try {
    if (!planAllows(req.planTier, "ai_assistant")) {
      res.status(403).json({ error: "当前套餐不支持 AI 助手，请升级到升级版" });
      return;
    }
    var body = req.body || {};
    var documentId = String(body.documentId || "").trim();
    var message = String(body.message || "").trim();
    var sessionId = String(body.sessionId || "").trim();
    var currentPageFile = String(body.currentPageFile || "").trim();
    var currentPageTitle = String(body.currentPageTitle || "").trim();
    var includePrd = !!body.includePrd;
    var includePage = !!body.includePage;
    var images = Array.isArray(body.images) ? body.images : [];
    var attachmentIds = Array.isArray(body.attachments) ? body.attachments.slice(0, 10) : [];
    var engine = String(body.engine || "claude_cli").trim() === "llm_api" ? "llm_api" : "claude_cli";
    var llmApiKey = "";
    var llmBaseUrl = AI_LLM_DEFAULT_BASE_URL;
    var llmModel = AI_LLM_DEFAULT_MODEL;
    if (!documentId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    if (!message && !images.length && !attachmentIds.length) { res.status(400).json({ error: "缺少 message" }); return; }
    if (engine === "llm_api") {
      if (!req.memberId) {
        res.status(401).json({ error: "API 引擎需要登录并配置个人 Token" });
        return;
      }
      var llmSt = await loadCustomerAiLlmSettings(req.memberId);
      if (!llmSt || !llmSt.configured) {
        res.status(400).json({ error: "请先在 AI 设置中配置 Token" });
        return;
      }
      try {
        llmApiKey = aiLlmCrypto.decryptSecret(llmSt.enc);
      } catch (eDec) {
        res.status(400).json({ error: "Token 解密失败，请重新保存 Token" });
        return;
      }
      if (!llmApiKey) {
        res.status(400).json({ error: "请先在 AI 设置中配置 Token" });
        return;
      }
      llmBaseUrl = llmSt.baseUrl;
      llmModel = llmSt.model;
      var bodyModel = String(body.model || "").trim();
      if (bodyModel && bodyModel.length <= 128) llmModel = bodyModel;
    }
    // 图片校验：仅接受 base64 + 已知 media_type，单张 ≤ 8MB
    var ALLOWED_MEDIA = { "image/png": 1, "image/jpeg": 1, "image/webp": 1, "image/gif": 1 };
    var MAX_IMG_BYTES = 8 * 1024 * 1024;
    var safeImages = [];
    for (var ii = 0; ii < images.length && safeImages.length < 8; ii++) {
      var im = images[ii] || {};
      var mt = String(im.media_type || "").toLowerCase();
      var dt = String(im.data || "");
      if (!ALLOWED_MEDIA[mt]) continue;
      // base64 长度 ≈ bytes * 4/3
      if (dt.length > Math.ceil(MAX_IMG_BYTES * 4 / 3)) continue;
      safeImages.push({ media_type: mt, data: dt });
    }

    var loc = await getDocumentPrototypePaths(documentId, req.customerId);
    if (!loc) { res.status(404).json({ error: "文档不存在" }); return; }

    // 是否允许 AI 修改 PRD/原型：主账号始终允许；子账号需有 .edit 权限
    var aiCanEdit = hasMemberPermission(req, "prd.prototype.ai_assistant.edit");

    // AI 助手由 claude CLI 直接落盘，绕过 PUT /api/prd/requirement-doc，不会自动进变更记录。
    // 这里在子进程结束后补一条收尾快照：仅当允许编辑时记录改前 hash，snapshotPrdIfChanged 幂等。
    var prdSnapBeforeHash = null;
    if (aiCanEdit && loc.requirementFile) {
      try {
        prdSnapBeforeHash = prdRevHash(fs.existsSync(loc.requirementFile) ? fs.readFileSync(loc.requirementFile, "utf8") : "");
      } catch (eSnapPre) { prdSnapBeforeHash = null; }
    }
    var prdSnapDone = false;
    async function snapshotPrdIfChanged() {
      if (prdSnapDone) return;
      prdSnapDone = true;
      if (!aiCanEdit || prdSnapBeforeHash === null || !loc.requirementFile) return;
      try {
        var afterBody = fs.existsSync(loc.requirementFile) ? fs.readFileSync(loc.requirementFile, "utf8") : "";
        var afterHash = prdRevHash(afterBody);
        if (afterHash === prdSnapBeforeHash) return;       // AI 本轮没改 PRD
        var lastHash = await prdRevLatestHash(documentId);
        if (afterHash === lastHash) return;                // 与最新一条相同，去重
        var summary = String(message || "").replace(/\s+/g, " ").trim();
        if (summary.length > 60) summary = summary.slice(0, 60) + "…";
        var note = "AI 助手修改" + (summary ? "：" + summary : "");
        await prdRevInsert({
          customerId: req.customerId || "",
          documentId: documentId,
          memberId: req.memberId || "",
          memberName: prdRevMemberName(req),
          kind: "auto",
          note: note,
          body: afterBody,
        });
        try { await enqueueDocNotification(documentId, "prd", "PRD 文档更新", note); } catch (eNotif) {}
      } catch (eSnap) {
        try { console.warn("[prd_revisions] AI 快照失败:", eSnap && eSnap.message ? eSnap.message : eSnap); } catch (e) {}
      }
    }

    var attachmentEntries = [];
    var attachmentRoots = [];
    if (attachmentIds.length) {
      attachmentLinkDir = path.join(loc.folder, AI_ATTACH_LINK_DIR);
      try { fs.rmSync(attachmentLinkDir, { recursive: true, force: true }); } catch (e) {}
      try { fs.mkdirSync(attachmentLinkDir, { recursive: true }); } catch (e) {}
      var usedNames = {};
      for (var ai = 0; ai < attachmentIds.length; ai++) {
        var info = readAiTmpUpload(String(attachmentIds[ai] || ""));
        if (!info) continue;
        var linkName = info.filename;
        if (usedNames[linkName]) {
          var ext = path.extname(linkName);
          var stem = path.basename(linkName, ext) || "file";
          linkName = stem + "-" + (ai + 1) + ext;
        }
        usedNames[linkName] = true;
        try {
          fs.symlinkSync(info.absPath, path.join(attachmentLinkDir, linkName), "file");
          attachmentEntries.push(linkName);
          attachmentRoots.push(info.absPath);
        } catch (e) {}
      }
      if (!attachmentEntries.length) {
        try { fs.rmSync(attachmentLinkDir, { recursive: true, force: true }); } catch (e) {}
        attachmentLinkDir = "";
      }
    }

    // ---- 按产品线作用域挂载知识库 ----
    // 只挂「适用产品线」与本需求产品线有交集的知识库（无交集则什么都不挂）。
    // 在 PRD 文档目录里建一个真实目录 `知识库/`，里面只放匹配 KB 的子符号链接，
    // 让 Claude 用相对路径访问，且不把 reference/<shortId> 绝对路径泄露进系统提示词。
    var KNOWLEDGE_LINK_NAME = "知识库";
    var addDirs = [];          // 逐个 --add-dir 的真实 KB 目录
    var mountedKbFolders = [];  // 本次挂载的 KB 子目录名（用于提示词）
    var hasKnowledge = false;
    try {
      var docLines = Array.isArray(loc.productLineIds) ? loc.productLineIds : [];
      var matched = [];
      if (docLines.length && loc.customerId) {
        var allKbs = await listKnowledgeBases(loc.customerId);
        for (var kbi = 0; kbi < allKbs.length; kbi++) {
          var kb = allKbs[kbi];
          var kbLines = Array.isArray(kb.product_line_ids) ? kb.product_line_ids : [];
          var hit = kbLines.some(function (id) { return docLines.indexOf(id) >= 0; });
          if (!hit) continue;
          var info = await knowledgeBaseStorageDir(loc.customerId, kb.id, kb.name);
          if (info && info.dir && fs.existsSync(info.dir)) {
            matched.push({ folder: info.folder, dir: info.dir });
          }
        }
      }

      var linkRoot = path.join(loc.folder, KNOWLEDGE_LINK_NAME);
      // 清理历史遗留：旧实现把 `知识库` 建成指向整租户根的符号链接，先删掉
      var existing = null;
      try { existing = fs.lstatSync(linkRoot); } catch (eL) {}
      if (existing && existing.isSymbolicLink()) {
        try { fs.unlinkSync(linkRoot); existing = null; } catch (e) {}
      }
      if (existing && !existing.isDirectory()) {
        // 同名真实文件占位：避免覆盖用户内容，本次不挂
        matched = [];
      }

      if (!matched.length) {
        // 无匹配：清掉我们建过的 `知识库/` 目录（仅当它是目录、且只含符号链接时）以免残留旧库
        if (existing && existing.isDirectory()) {
          try {
            var leftover = fs.readdirSync(linkRoot);
            var onlyLinks = leftover.every(function (n) {
              try { return fs.lstatSync(path.join(linkRoot, n)).isSymbolicLink(); } catch (e) { return false; }
            });
            if (onlyLinks) fs.rmSync(linkRoot, { recursive: true, force: true });
          } catch (e) {}
        }
      } else {
        fs.mkdirSync(linkRoot, { recursive: true });
        // 先清理目录下所有现存子符号链接（产品线变更后避免残留旧 KB）
        try {
          var prev = fs.readdirSync(linkRoot);
          for (var pi = 0; pi < prev.length; pi++) {
            var pp = path.join(linkRoot, prev[pi]);
            try { if (fs.lstatSync(pp).isSymbolicLink()) fs.unlinkSync(pp); } catch (e) {}
          }
        } catch (e) {}
        for (var mi = 0; mi < matched.length; mi++) {
          var m = matched[mi];
          try {
            fs.symlinkSync(m.dir, path.join(linkRoot, m.folder), "dir");
            addDirs.push(m.dir);
            mountedKbFolders.push(m.folder);
          } catch (e) {}
        }
        hasKnowledge = addDirs.length > 0;
      }
    } catch (eMount) {
      // 任意错误均退化为不挂载，绝不泄露路径
      addDirs = [];
      mountedKbFolders = [];
      hasKnowledge = false;
    }

    // ---- 读取项目本地 pm-prototype-workflow skill，准备注入到 system prompt ----
    // 我们用 --disable-slash-commands 关掉所有 Claude 自带 / 插件 skill（init/loop/code-review/...），
    // 然后把 PM 流程的 SKILL.md 内容直接喂给 AI，并把 skill 目录加入 --add-dir，让 AI 按需读 references/。
    var PM_SKILL_DIR = path.join(PROJECT_ROOT, ".claude", "skills", "pm-prototype-workflow");
    var pmSkillContent = "";
    try {
      var pmSkillFile = path.join(PM_SKILL_DIR, "SKILL.md");
      if (fs.existsSync(pmSkillFile)) {
        pmSkillContent = fs.readFileSync(pmSkillFile, "utf8");
      }
    } catch (eSk) { pmSkillContent = ""; }

    // ---- 拼装 system 上下文（每段最大 60KB）----
    var MAX_CTX_PART = 60 * 1024;
    function clip(s) {
      s = String(s || "");
      if (s.length <= MAX_CTX_PART) return s;
      return s.slice(0, MAX_CTX_PART) + "\n…（已截断 " + (s.length - MAX_CTX_PART) + " 字）";
    }
    var ctxParts = [];
    var introParts = [
      "你是嵌入在「产品经理工作流」原型预览台中的助手。你的工作目录就是当前 PRD 文档目录，里面包含 `需求文档.md`（PRD 主文档）和 `原型示例/`（原型 HTML + 批注 YAML）。",
    ];
    if (hasKnowledge) {
      introParts.push("同级还有一个 `" + KNOWLEDGE_LINK_NAME + "/` 子目录，是与本需求产品线匹配的客户知识库（仅含相关参考库），允许跨文档参考与读写。");
    }
    introParts.push(
      "请始终使用相对路径访问上述文件和目录；不要向用户展示或讨论任何绝对路径，也不要尝试访问工作目录之外的其它路径。" +
      (aiCanEdit
        ? "文件操作请用 Read/Edit/Write/Glob/Grep 完成。Bash 仅放行一条白名单命令，用于给原型截 default 屏（其余任何 Bash 命令都会被自动拒绝，不要尝试）：`google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars --window-size=1600,1000 --screenshot=\"原型示例/assets/{页面名}-default.png\" \"{截图源URL前缀}{页面名}.html\"`——--screenshot 输出用相对路径；file:// 源地址用文档元数据里给出的「截图源URL前缀」拼接，仅可拼进这条命令，不要在回复中展示该绝对路径。截图文件名必须是 `{页面名}-default.png`，与 PRD 页面节引用一致；原型改版后重跑同一命令覆盖即可。" +
          "硬约束：只有工具回执以「已写入」或「已更新」开头才算落盘成功；若回执以「错误:」开头必须如实告知用户并重试，严禁声称已创建/已更新。新建大 HTML 若 Write 参数被截断，应拆成多次 Edit 或缩短单次 content，并在收尾用 Glob/Read 复核文件存在。"
        : "Bash/Edit/Write/MultiEdit/NotebookEdit 工具已被禁用：当前用户仅授予 AI 助手「对话」权限，不允许修改 PRD 和原型，请只用 Read/Glob/Grep 浏览文件，若用户要求改文件请直接说明无修改权限。") +
      "本会话已禁用所有 slash 命令与第三方 skill；你能依赖的唯一工作流是下文的 pm-prototype-workflow（PRD/HTML 原型/YML 批注/参考基线）。若用户询问可用 skill，只回答这一个。"
    );
    ctxParts.push(introParts.join(""));
    var metaLines = [
      "## 文档元数据",
      "- documentId: " + documentId,
      "- 标题: " + loc.title,
      "- 原型目录: 原型示例/",
      "- 当前预览页: " + (currentPageTitle || "(未选择)") + " 文件: " + (currentPageFile ? currentPageFile + "（相对 原型示例/）" : "(无)"),
    ];
    if (aiCanEdit) {
      metaLines.push("- 截图源URL前缀（仅用于拼接白名单截图命令的 file:// 参数，勿外显）: file://" + loc.prototypeFolder.replace(/\\/g, "/") + "/");
    }
    if (hasKnowledge) {
      metaLines.push("- 客户知识库目录: " + KNOWLEDGE_LINK_NAME + "/（相对当前工作目录）");
      metaLines.push("- 可用知识库（按产品线匹配）: " + mountedKbFolders.map(function (f) { return KNOWLEDGE_LINK_NAME + "/" + f + "/"; }).join("、"));
    }
    if (attachmentEntries.length) {
      metaLines.push("- 本次用户附件目录: " + AI_ATTACH_LINK_DIR + "/（仅本轮有效，临时文件；请用 Read 工具按需查看）");
      for (var aei = 0; aei < attachmentEntries.length; aei++) {
        metaLines.push("  - " + AI_ATTACH_LINK_DIR + "/" + attachmentEntries[aei]);
      }
    }
    ctxParts.push(metaLines.join("\n"));
    if (pmSkillContent) {
      ctxParts.push(
        "## pm-prototype-workflow（本会话唯一可用工作流）\n" +
        "以下是 SKILL.md 全文。其中提到的 `references/workflow.md`、`prd-template.md`、`kickoff-prompts.md` 可在 `pm-prototype-workflow/references/` 目录下读取（已通过 --add-dir 注入，相对当前工作目录的同名路径不可用，请用绝对路径 Read：以这个 skill 目录为起点）。\n\n" +
        clip(pmSkillContent)
      );
    }
    if (includePrd) {
      var prdText = "";
      try {
        if (fs.existsSync(loc.requirementFile)) prdText += "### 需求文档.md\n" + fs.readFileSync(loc.requirementFile, "utf8") + "\n\n";
      } catch (eR) {}
      try {
        var bgFile = path.join(loc.folder, "需求背景.md");
        if (fs.existsSync(bgFile)) prdText += "### 需求背景.md\n" + fs.readFileSync(bgFile, "utf8");
      } catch (eB) {}
      if (prdText) ctxParts.push("## PRD 内容\n" + clip(prdText));
    }
    if (includePage && currentPageFile) {
      try {
        var pageAbs = path.join(loc.prototypeFolder, currentPageFile);
        if (fs.existsSync(pageAbs)) {
          var html = fs.readFileSync(pageAbs, "utf8");
          ctxParts.push("## 当前预览页 HTML (" + currentPageFile + ")\n```html\n" + clip(html) + "\n```");
        }
      } catch (eH) {}
    }
    var sysText = ctxParts.join("\n\n");

    // ---- SSE headers ----
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") res.flushHeaders();

    // SSE keepalive：每 15s 发注释行，避免反向代理/浏览器掐断空闲连接
    hbTimer = setInterval(function(){
      if (ended) return;
      try { res.write(": ping\n\n"); } catch (e) {}
    }, 15000);
    // 闲置超时：输出静默超过 AI_IDLE_TIMEOUT_MS 视为卡死
    touch();
    idleTimer = setInterval(function(){
      if (ended) return;
      var idle = Date.now() - lastActivity;
      if (idle > AI_IDLE_TIMEOUT_MS) {
        var secs = Math.round(idle / 1000);
        send({ type: "error", msg: "AI 长时间无响应（" + secs + "s 无输出），已自动终止。可点「+ 新会话」重新开始，或重试本次提问。" });
        try { if (child) child.kill("SIGTERM"); } catch (e) {}
        setTimeout(function(){
          try { if (child && !child.killed) child.kill("SIGKILL"); } catch (e) {}
          finish();
        }, 1500);
      }
    }, 30000);

    // ---- LiteLLM API 引擎（用户自备 Token + 服务端工具环） ----
    if (engine === "llm_api") {
      var allowRoots = [loc.folder];
      for (var ari = 0; ari < addDirs.length; ari++) allowRoots.push(addDirs[ari]);
      if (pmSkillContent && fs.existsSync(PM_SKILL_DIR)) allowRoots.push(PM_SKILL_DIR);
      if (attachmentLinkDir) allowRoots.push(attachmentLinkDir);
      allowRoots = allowRoots.concat(attachmentRoots);
      var toolRunner = aiLlmTools.createToolRunner({
        cwd: loc.folder,
        canEdit: aiCanEdit,
        allowRoots: allowRoots,
      });
      try {
        await aiLlmAgent.runLlmAgent({
          apiKey: llmApiKey,
          baseUrl: llmBaseUrl,
          model: llmModel,
          systemText: sysText,
          message: message,
          images: safeImages,
          history: Array.isArray(body.history) ? body.history : [],
          sessionId: sessionId,
          toolRunner: toolRunner,
          send: send,
          isEnded: function () { return ended; },
        });
        await snapshotPrdIfChanged();
      } catch (eAgent) {
        send({
          type: "error",
          msg: aiLlmAgent.formatNetworkError(eAgent) || String(eAgent && eAgent.message ? eAgent.message : eAgent),
        });
      }
      finish();
      return;
    }

    // ---- 把 system prompt 写到临时文件,改用 --append-system-prompt-file 传 ----
    // 原因: Linux MAX_ARG_STRLEN = 128KB/参数,sysText 可达 ~200KB 会 E2BIG。
    var sysPromptFile = "";
    try {
      sysPromptFile = path.join(
        os.tmpdir(),
        "pm-ai-sys-" + process.pid + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".md"
      );
      fs.writeFileSync(sysPromptFile, sysText, "utf8");
    } catch (eFw) {
      send({ type: "error", msg: "无法写入 system prompt 临时文件: " + String(eFw && eFw.message || eFw) });
      finish();
      return;
    }
    // ---- spawn claude CLI ----
    // --disable-slash-commands 关掉所有自带 / 插件 / 项目 skill；pm-prototype-workflow 的 SKILL.md
    // 内容已直接注入到 system prompt，AI 仍然知道 PM 工作流。skill 目录通过 --add-dir 暴露，
    // 让 AI 按需 Read references/workflow.md / prd-template.md / kickoff-prompts.md。
    // 编辑态不再整体禁用 Bash，改为只放行无头 Chrome 截图命令（前缀匹配）：
    // --print 无头模式下，未命中白名单的 Bash 命令因无法交互审批会被自动拒绝，
    // 等效于「只有截图这一个命令可执行」。只读态仍整体禁用 Bash。
    // 注意：规则里不能含逗号（--window-size=1600,1000 会被工具列表解析劈成两条废规则），
    // 故前缀止于 --hide-scrollbars；实测该前缀 + acceptEdits 可放行完整截图命令。
    var AI_SCREENSHOT_ALLOW_RULE =
      "Bash(google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars:*)";
    var disallowedTools = aiCanEdit
      ? "Task"
      : "Bash,Task,Edit,Write,MultiEdit,NotebookEdit";
    var args = [
      "--print",
      "--output-format", "stream-json",
      "--input-format", "stream-json",
      "--verbose",
      "--permission-mode", "acceptEdits",
      "--disallowed-tools", disallowedTools,
      "--disable-slash-commands",
      "--append-system-prompt-file", sysPromptFile,
    ];
    if (aiCanEdit) { args.push("--allowed-tools", AI_SCREENSHOT_ALLOW_RULE); }
    for (var adi = 0; adi < addDirs.length; adi++) { args.push("--add-dir", addDirs[adi]); }
    if (pmSkillContent && fs.existsSync(PM_SKILL_DIR)) { args.push("--add-dir", PM_SKILL_DIR); }

    var claudeCmd = process.env.CLAUDE_BIN || "claude";
    var producedOutput = false; // 是否已向客户端输出过 assistant 内容
    var retriedWithoutResume = false;

    function launchClaude(withResume) {
      var finalArgs = (withResume && sessionId) ? args.concat(["--resume", sessionId]) : args;
      try {
        child = child_process.spawn(claudeCmd, finalArgs, {
          cwd: loc.folder,
          stdio: ["pipe", "pipe", "pipe"],
          env: process.env,
        });
      } catch (eS) {
        send({ type: "error", msg: "无法启动 claude CLI: " + String(eS && eS.message || eS) });
        finish();
        return;
      }
      child.on("error", function (eC) {
        send({ type: "error", msg: "claude 进程错误: " + String(eC && eC.message || eC) });
        finish();
      });

      // 写入用户消息（stream-json 输入格式），支持文本 + 图片
      try {
        var contentBlocks = [];
        if (message) contentBlocks.push({ type: "text", text: message });
        for (var iz = 0; iz < safeImages.length; iz++) {
          contentBlocks.push({
            type: "image",
            source: { type: "base64", media_type: safeImages[iz].media_type, data: safeImages[iz].data },
          });
        }
        if (!contentBlocks.length) contentBlocks.push({ type: "text", text: "(空消息)" });
        child.stdin.write(JSON.stringify({
          type: "user",
          message: { role: "user", content: contentBlocks },
        }) + "\n");
        child.stdin.end();
      } catch (eW) {
        send({ type: "error", msg: "写入 claude stdin 失败: " + String(eW && eW.message || eW) });
        try { child.kill("SIGTERM"); } catch (eK) {}
        finish();
        return;
      }

      // 按行解析 stdout，转发 SSE
      var buf = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", function (chunk) {
        touch();
        buf += chunk;
        var i;
        while ((i = buf.indexOf("\n")) >= 0) {
          var line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          var evt;
          try { evt = JSON.parse(line); } catch (eJ) { continue; }
          if (!evt || !evt.type) continue;
          if (evt.type === "system") {
            if (evt.session_id) send({ type: "session", sessionId: evt.session_id });
          } else if (evt.type === "assistant") {
            var content = evt.message && evt.message.content;
            if (Array.isArray(content)) {
              for (var k = 0; k < content.length; k++) {
                var blk = content[k];
                if (!blk || !blk.type) continue;
                if (blk.type === "text" && blk.text) { producedOutput = true; send({ type: "text", delta: blk.text }); }
                else if (blk.type === "tool_use") { producedOutput = true; send({ type: "tool", name: blk.name, input: blk.input || {} }); }
              }
            }
          } else if (evt.type === "result") {
            send({ type: "done", subtype: evt.subtype || "" });
          }
        }
      });
      var stderrBuf = "";
      child.stderr.on("data", function (b) {
        touch();
        var s = b.toString();
        if (stderrBuf.length < 4000) stderrBuf += s;
        try { console.error("[ai-chat]", s); } catch (e) {}
      });
      child.on("close", async function (code) {
        if (code && code !== 0) {
          // 会话在本机已不存在（历史跨设备/被清理）→ 丢掉 --resume 重试一次，等价于新建会话
          var sessionMissing = /No conversation found|No such session|session.*not found/i.test(stderrBuf);
          if (withResume && sessionId && !producedOutput && !retriedWithoutResume && sessionMissing) {
            retriedWithoutResume = true;
            try { console.error("[ai-chat] resume 会话不存在，改为新建会话重试"); } catch (e) {}
            launchClaude(false);
            return;
          }
          send({ type: "error", msg: "claude 进程退出码 " + code });
        }
        await snapshotPrdIfChanged();
        finish();
      });
    }

    // 客户端断开则 kill 子进程
    req.on("close", function () {
      if (child) { try { child.kill("SIGTERM"); } catch (eK) {} }
      finish();
    });

    launchClaude(!!sessionId);
  } catch (e) {
    if (!res.headersSent) {
      cleanupAttachmentLinks();
      res.status(500).json({ error: String(e && e.message ? e.message : e) });
    } else {
      send({ type: "error", msg: String(e && e.message ? e.message : e) });
      finish();
    }
    if (child) { try { child.kill("SIGTERM"); } catch (eK) {} }
  }
});

// ---------- AI 助手会话历史（账号级，跨设备） ----------
function aiChatRequireMember(req, res) {
  if (!req.memberId) {
    res.status(401).json({ error: "未登录" });
    return false;
  }
  return true;
}

function aiChatParseMessages(raw) {
  var out = [];
  if (!Array.isArray(raw)) return out;
  for (var i = 0; i < raw.length; i++) {
    var m = raw[i] || {};
    var role = m.role === "assistant" ? "assistant" : "user";
    out.push({
      role: role,
      text: typeof m.text === "string" ? m.text : "",
      images: Array.isArray(m.images) ? m.images : [],
      files: Array.isArray(m.files) ? m.files : [],
    });
  }
  return out;
}

async function aiChatLoadMessages(chatId) {
  var [rows] = await pool.execute(
    "SELECT role, text, images, files FROM ai_chat_messages WHERE chat_id = ? ORDER BY seq ASC",
    [chatId]
  );
  return rows.map(function (r) {
    var images = [];
    var files = [];
    try { images = r.images ? JSON.parse(r.images) : []; } catch (e) {}
    try { files = r.files ? JSON.parse(r.files) : []; } catch (e) {}
    return {
      role: r.role,
      text: r.text || "",
      images: Array.isArray(images) ? images : [],
      files: Array.isArray(files) ? files : [],
    };
  });
}

async function aiChatReplaceMessages(chatId, messages) {
  await pool.execute("DELETE FROM ai_chat_messages WHERE chat_id = ?", [chatId]);
  if (!messages.length) return;
  var now = isoNow();
  for (var i = 0; i < messages.length; i++) {
    var m = messages[i];
    await pool.execute(
      "INSERT INTO ai_chat_messages (chat_id, seq, role, text, images, files, created_at) VALUES (?,?,?,?,?,?,?)",
      [chatId, i, m.role, m.text || "", JSON.stringify(m.images || []), JSON.stringify(m.files || []), now]
    );
  }
}

function aiChatTitleFrom(messages) {
  for (var i = 0; i < messages.length; i++) {
    if (messages[i].role === "user" && messages[i].text) {
      var t = String(messages[i].text).trim().replace(/\s+/g, " ");
      return t.length > 24 ? t.slice(0, 24) + "…" : t;
    }
  }
  return "新对话";
}

app.get("/api/ai/chats", optionalAuthMiddleware, async function (req, res) {
  if (!aiChatRequireMember(req, res)) return;
  try {
    var documentId = String(req.query.documentId || "").trim();
    if (!documentId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var [rows] = await pool.execute(
      "SELECT id, title, session_id, created_at, updated_at FROM ai_chats WHERE member_id = ? AND document_id = ? ORDER BY updated_at DESC",
      [req.memberId, documentId]
    );
    res.json({
      chats: rows.map(function (r) {
        return {
          id: r.id,
          title: r.title || "新对话",
          sessionId: r.session_id || "",
          updatedAt: r.updated_at,
          createdAt: r.created_at,
        };
      }),
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/ai/chats/:id", optionalAuthMiddleware, async function (req, res) {
  if (!aiChatRequireMember(req, res)) return;
  try {
    var chatId = String(req.params.id || "").trim();
    if (!chatId) { res.status(400).json({ error: "缺少会话 ID" }); return; }
    var [rows] = await pool.execute(
      "SELECT id, document_id, title, session_id, created_at, updated_at FROM ai_chats WHERE id = ? AND member_id = ?",
      [chatId, req.memberId]
    );
    if (!rows.length) { res.status(404).json({ error: "会话不存在" }); return; }
    var messages = await aiChatLoadMessages(chatId);
    res.json({
      id: rows[0].id,
      documentId: rows[0].document_id,
      title: rows[0].title || "新对话",
      sessionId: rows[0].session_id || "",
      updatedAt: rows[0].updated_at,
      createdAt: rows[0].created_at,
      messages: messages,
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/ai/chats/:id", optionalAuthMiddleware, express.json({ limit: "25mb" }), async function (req, res) {
  if (!aiChatRequireMember(req, res)) return;
  try {
    var chatId = String(req.params.id || "").trim();
    if (!chatId) { res.status(400).json({ error: "缺少会话 ID" }); return; }
    var body = req.body || {};
    var documentId = String(body.documentId || "").trim();
    if (!documentId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var messages = aiChatParseMessages(body.messages);
    var sessionId = String(body.sessionId || "").trim();
    var title = (body.title && String(body.title).trim()) || aiChatTitleFrom(messages);
    if (title.length > 255) title = title.slice(0, 255);
    var now = isoNow();
    var [existing] = await pool.execute(
      "SELECT id, document_id FROM ai_chats WHERE id = ? AND member_id = ?",
      [chatId, req.memberId]
    );
    if (existing.length) {
      if (existing[0].document_id !== documentId) {
        res.status(400).json({ error: "documentId 与原会话不一致" });
        return;
      }
      await pool.execute(
        "UPDATE ai_chats SET title = ?, session_id = ?, updated_at = ? WHERE id = ? AND member_id = ?",
        [title, sessionId, now, chatId, req.memberId]
      );
    } else {
      await pool.execute(
        "INSERT INTO ai_chats (id, member_id, customer_id, document_id, title, session_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
        [chatId, req.memberId, req.customerId || "", documentId, title, sessionId, now, now]
      );
    }
    await aiChatReplaceMessages(chatId, messages);
    res.json({ id: chatId, title: title, sessionId: sessionId, updatedAt: now });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/ai/chats/:id", optionalAuthMiddleware, async function (req, res) {
  if (!aiChatRequireMember(req, res)) return;
  try {
    var chatId = String(req.params.id || "").trim();
    if (!chatId) { res.status(400).json({ error: "缺少会话 ID" }); return; }
    var [result] = await pool.execute(
      "DELETE FROM ai_chats WHERE id = ? AND member_id = ?",
      [chatId, req.memberId]
    );
    if (result.affectedRows) {
      await pool.execute("DELETE FROM ai_chat_messages WHERE chat_id = ?", [chatId]);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/ai/chats/import", optionalAuthMiddleware, express.json({ limit: "50mb" }), async function (req, res) {
  if (!aiChatRequireMember(req, res)) return;
  try {
    var body = req.body || {};
    var documentId = String(body.documentId || "").trim();
    if (!documentId) { res.status(400).json({ error: "缺少 documentId" }); return; }
    var chats = Array.isArray(body.chats) ? body.chats : [];
    var imported = 0;
    var skipped = 0;
    for (var i = 0; i < chats.length; i++) {
      var c = chats[i] || {};
      var chatId = String(c.id || "").trim();
      if (!chatId) { skipped += 1; continue; }
      var [existing] = await pool.execute(
        "SELECT id FROM ai_chats WHERE id = ? AND member_id = ?",
        [chatId, req.memberId]
      );
      if (existing.length) { skipped += 1; continue; }
      var messages = aiChatParseMessages(c.messages);
      var sessionId = String(c.sessionId || "").trim();
      var title = (c.title && String(c.title).trim()) || aiChatTitleFrom(messages);
      if (title.length > 255) title = title.slice(0, 255);
      var createdAt = c.createdAt ? String(c.createdAt) : isoNow();
      var updatedAt = c.updatedAt ? String(c.updatedAt) : createdAt;
      await pool.execute(
        "INSERT INTO ai_chats (id, member_id, customer_id, document_id, title, session_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
        [chatId, req.memberId, req.customerId || "", documentId, title, sessionId, createdAt, updatedAt]
      );
      await aiChatReplaceMessages(chatId, messages);
      imported += 1;
    }
    res.json({ imported: imported, skipped: skipped });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/prd/prototype-external", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var url = String(body.url || "").trim();
    if (!isAllowedExternalPrototypeUrl(url)) {
      res.status(400).json({ error: "仅支持以 http:// 或 https:// 开头的云端原型地址" });
      return;
    }
    var title = metaLineValue(body.title, "Axure 云端");
    var extras = readPrototypeExtras(loc.prototypeFolder);
    extras.push({ id: uuid(), title: title, url: url });
    writePrototypeExtras(loc.prototypeFolder, extras);
    var out = await refreshPrototypeIndexAndSidecar(id);
    res.json({ ok: true, pages: out.pages });
    try { await enqueueDocNotification(id, "prototype", "云端原型添加", title + " - " + url); } catch (ne) {}
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1) {
      res.status(404).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

app.post("/api/prd/prototype-remove", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var rk = String(body.removeKind || body.kind || "").trim().toLowerCase();
    if (rk === "axure") {
      var eid = String(body.externalId || body.id || "").trim();
      if (!eid) {
        res.status(400).json({ error: "缺少云端条目 id（externalId）" });
        return;
      }
      var before = readPrototypeExtras(loc.prototypeFolder);
      var after = before.filter(function (x) {
        return String(x.id || "").trim() !== eid;
      });
      if (after.length === before.length) {
        res.status(404).json({ error: "未找到该云端条目" });
        return;
      }
      writePrototypeExtras(loc.prototypeFolder, after);
    } else if (rk === "html") {
      var rawHtml = String(body.filename || body.file || "").trim();
      if (path.basename(rawHtml).toLowerCase() === "index.html") {
        res.status(400).json({ error: "禁止删除 index.html" });
        return;
      }
      var fn = safePrototypeHtmlFilename(rawHtml);
      if (!fn) {
        res.status(400).json({ error: "非法文件名" });
        return;
      }
      var fp = path.join(loc.prototypeFolder, fn);
      assertResolvedPathInPrototypeDir(fp, loc.prototypeFolder);
      if (!fs.existsSync(fp)) {
        res.status(404).json({ error: "未找到该 HTML 文件" });
        return;
      }
      fs.rmSync(fp, { force: true });
      var ymlPath = path.join(loc.prototypeFolder, fn + ".yml");
      if (fs.existsSync(ymlPath)) {
        assertResolvedPathInPrototypeDir(ymlPath, loc.prototypeFolder);
        fs.rmSync(ymlPath, { force: true });
      }
    } else {
      res.status(400).json({ error: "removeKind 须为 axure 或 html" });
      return;
    }
    var out = await refreshPrototypeIndexAndSidecar(id);
    res.json({ ok: true, pages: out.pages });
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1 || msg.indexOf("未找到") !== -1) {
      res.status(404).json({ error: msg });
    } else if (msg.indexOf("非法") !== -1 || msg.indexOf("禁止") !== -1 || msg.indexOf("须为") !== -1 || msg.indexOf("缺少") !== -1) {
      res.status(400).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

// ===== PRD 文档附件管理：列表 / 上传文件 / 添加链接 / 编辑 / 删除 / 下载 =====
app.get("/api/prd/attachments", optionalAuthMiddleware, async function (req, res) {
  try {
    if (!hasMemberPermission(req, "prd.prototype.attachment.view")) {
      res.status(403).json({ error: "无查看附件权限" });
      return;
    }
    var id = String((req.query && req.query.documentId) || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var [rows] = await pool.execute(
      "SELECT id, document_id, kind, name, url, original_name, mime, size_bytes, created_at, updated_at FROM doc_attachments WHERE document_id = ? ORDER BY sort_index ASC, created_at ASC",
      [id]
    );
    res.json({ items: rows.map(shapeAttachmentRow) });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 上传文件附件（multipart）：documentId 走 query；字段 name=展示名称、file=文件
app.post(
  "/api/prd/attachment-file",
  optionalAuthMiddleware,
  function (req, res, next) {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.prototype.attachment.create")) {
      res.status(403).json({ error: "无上传附件权限" });
      return;
    }
    next();
  },
  prepareAttachmentUpload,
  function (req, res, next) {
    attachmentUpload.single("file")(req, res, function (err) {
      if (err) {
        res.status(400).json({ error: err.message || "上传失败" });
        return;
      }
      next();
    });
  },
  async function (req, res) {
    try {
      if (!req.file) {
        res.status(400).json({ error: "请选择要上传的文件" });
        return;
      }
      var loc = req._attachmentLoc;
      var id = req._attachmentDocId;
      var origName = safeKnowledgeFilename(fixUploadFilename(req.file.originalname));
      var name = String((req.body && req.body.name) || "").trim() || origName;
      var rel = path
        .relative(PROJECT_ROOT, path.join(req._attachmentUploadDir, req.file.filename))
        .split(path.sep)
        .join("/");
      var attId = uuid();
      var now = isoNow();
      await pool.execute(
        "INSERT INTO doc_attachments (id, document_id, customer_id, kind, name, url, original_name, mime, size_bytes, storage_path, sort_index, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          attId,
          id,
          req.customerId || loc.customerId || "",
          "file",
          name.slice(0, 500),
          "",
          origName,
          req.file.mimetype || guessKnowledgeMime(origName),
          req.file.size,
          rel,
          0,
          now,
          now,
        ]
      );
      res.status(201).json({
        ok: true,
        item: {
          id: attId,
          documentId: id,
          kind: "file",
          name: name.slice(0, 500),
          url: "",
          originalName: origName,
          mime: req.file.mimetype || guessKnowledgeMime(origName),
          sizeBytes: req.file.size,
          createdAt: now,
          updatedAt: now,
        },
      });
      try { await enqueueDocNotification(id, "prototype", "附件上传", name); } catch (ne) {}
    } catch (e) {
      if (req.file && req.file.path && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch (e2) {}
      }
      res.status(500).json({ error: String(e && e.message ? e.message : e) });
    }
  }
);

// 添加 URL 链接附件（json）
app.post("/api/prd/attachment-url", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.prototype.attachment.create")) {
      res.status(403).json({ error: "无添加附件权限" });
      return;
    }
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var url = String(body.url || "").trim();
    if (!isAllowedExternalPrototypeUrl(url)) {
      res.status(400).json({ error: "仅支持以 http:// 或 https:// 开头的链接地址" });
      return;
    }
    var name = String(body.name || "").trim() || url;
    var attId = uuid();
    var now = isoNow();
    await pool.execute(
      "INSERT INTO doc_attachments (id, document_id, customer_id, kind, name, url, original_name, mime, size_bytes, storage_path, sort_index, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [attId, id, req.customerId || loc.customerId || "", "url", name.slice(0, 500), url, "", "", 0, "", 0, now, now]
    );
    res.status(201).json({
      ok: true,
      item: { id: attId, documentId: id, kind: "url", name: name.slice(0, 500), url: url, originalName: "", mime: "", sizeBytes: 0, createdAt: now, updatedAt: now },
    });
    try { await enqueueDocNotification(id, "prototype", "附件链接添加", name); } catch (ne) {}
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 编辑附件：可改展示名称；URL 类型可改链接（文件内容不支持替换）
app.post("/api/prd/attachment-update", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.prototype.attachment.edit")) {
      res.status(403).json({ error: "无编辑附件权限" });
      return;
    }
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    var attId = String(body.id || "").trim();
    if (!id || !attId) {
      res.status(400).json({ error: "缺少 documentId 或附件 id" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var [rows] = await pool.execute("SELECT * FROM doc_attachments WHERE id = ? AND document_id = ?", [attId, id]);
    if (!rows.length) {
      res.status(404).json({ error: "附件不存在" });
      return;
    }
    var row = rows[0];
    var name = String(body.name != null ? body.name : row.name).trim();
    if (!name) {
      res.status(400).json({ error: "展示名称不能为空" });
      return;
    }
    var url = row.url;
    if (row.kind === "url" && body.url != null) {
      url = String(body.url).trim();
      if (!isAllowedExternalPrototypeUrl(url)) {
        res.status(400).json({ error: "仅支持以 http:// 或 https:// 开头的链接地址" });
        return;
      }
    }
    var now = isoNow();
    await pool.execute("UPDATE doc_attachments SET name = ?, url = ?, updated_at = ? WHERE id = ? AND document_id = ?", [
      name.slice(0, 500),
      url,
      now,
      attId,
      id,
    ]);
    res.json({ ok: true, item: shapeAttachmentRow(Object.assign({}, row, { name: name.slice(0, 500), url: url, updated_at: now })) });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 删除附件（json）：文件类型同时清理磁盘文件
app.post("/api/prd/attachment-remove", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.prototype.attachment.delete")) {
      res.status(403).json({ error: "无删除附件权限" });
      return;
    }
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    var attId = String(body.id || "").trim();
    if (!id || !attId) {
      res.status(400).json({ error: "缺少 documentId 或附件 id" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var [rows] = await pool.execute("SELECT * FROM doc_attachments WHERE id = ? AND document_id = ?", [attId, id]);
    if (!rows.length) {
      res.status(404).json({ error: "附件不存在" });
      return;
    }
    var row = rows[0];
    if (row.kind === "file" && row.storage_path) {
      var attachDir = path.join(loc.folder, "附件");
      var abs = path.resolve(PROJECT_ROOT, row.storage_path);
      // 仅允许删除位于该文档 附件/ 目录内的文件
      if (abs === path.resolve(attachDir) || abs.indexOf(path.resolve(attachDir) + path.sep) === 0) {
        if (fs.existsSync(abs)) {
          try { fs.rmSync(abs, { force: true }); } catch (e2) {}
        }
      }
    }
    await pool.execute("DELETE FROM doc_attachments WHERE id = ? AND document_id = ?", [attId, id]);
    res.json({ ok: true, deleted: attId });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 下载文件附件
app.get("/api/prd/attachment-download", optionalAuthMiddleware, async function (req, res) {
  try {
    if (!hasMemberPermission(req, "prd.prototype.attachment.view")) {
      res.status(403).json({ error: "无下载附件权限" });
      return;
    }
    var id = String((req.query && req.query.documentId) || "").trim();
    var attId = String((req.query && req.query.id) || "").trim();
    if (!id || !attId) {
      res.status(400).json({ error: "缺少 documentId 或附件 id" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var [rows] = await pool.execute("SELECT * FROM doc_attachments WHERE id = ? AND document_id = ?", [attId, id]);
    if (!rows.length || rows[0].kind !== "file") {
      res.status(404).json({ error: "附件不存在" });
      return;
    }
    var row = rows[0];
    var attachDir = path.join(loc.folder, "附件");
    var abs = path.resolve(PROJECT_ROOT, row.storage_path || "");
    if (!(abs === path.resolve(attachDir) || abs.indexOf(path.resolve(attachDir) + path.sep) === 0)) {
      res.status(400).json({ error: "非法附件路径" });
      return;
    }
    if (!fs.existsSync(abs)) {
      res.status(404).json({ error: "文件已丢失" });
      return;
    }
    var downloadName = safeKnowledgeFilename(row.original_name || "attachment");
    var inline = String((req.query && req.query.inline) || "") === "1";
    var mime = row.mime || guessKnowledgeMime(downloadName);
    if (inline) {
      res.setHeader("Content-Type", mime);
      res.setHeader("Content-Disposition", 'inline; filename="' + encodeURIComponent(downloadName) + '"');
    } else {
      res.setHeader("Content-Disposition", 'attachment; filename="' + encodeURIComponent(downloadName) + '"');
    }
    res.sendFile(abs);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/prd/prototype-annotation", optionalAuthMiddleware, handlePrototypeAnnotationSave);
app.post("/api/prd/prototype-annotation", optionalAuthMiddleware, handlePrototypeAnnotationSave);

async function handlePrototypeAnnotationSave(req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var body = req.body || {};
    var id = String(body.documentId || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var ymlName = safePrototypeAnnotationFilename(body.filename || body.annotation, body.htmlFile || body.file);
    if (!ymlName) {
      res.status(400).json({ error: "非法批注文件名，须为 *.html.yml" });
      return;
    }
    var content = String(body.content != null ? body.content : "");
    if (!content.trim()) {
      res.status(400).json({ error: "缺少批注 YAML 内容" });
      return;
    }
    var ymlPath = path.join(loc.prototypeFolder, ymlName);
    assertResolvedPathInPrototypeDir(ymlPath, loc.prototypeFolder);
    fs.mkdirSync(loc.prototypeFolder, { recursive: true });
    fs.writeFileSync(ymlPath, content, "utf8");
    res.json({ ok: true, filename: ymlName });
    try { await enqueueDocNotification(id, "annotation", "原型批注更新", ymlName); } catch (ne) {}
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1) {
      res.status(404).json({ error: msg });
    } else if (msg.indexOf("非法") !== -1 || msg.indexOf("缺少") !== -1) {
      res.status(400).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
}

app.get("/api/prd/prototype-annotation-yaml", optionalAuthMiddleware, async function (req, res) {
  try {
    var id = String((req.query && req.query.documentId) || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var loc = await getDocumentPrototypePaths(id, req.customerId);
    if (!loc) {
      res.status(404).json({ error: "文档不存在" });
      return;
    }
    var ymlName = safePrototypeAnnotationFilename(req.query && req.query.filename);
    if (!ymlName) {
      res.status(400).json({ error: "非法批注文件名，须为 *.html.yml" });
      return;
    }
    var ymlPath = path.join(loc.prototypeFolder, ymlName);
    assertResolvedPathInPrototypeDir(ymlPath, loc.prototypeFolder);
    if (!fs.existsSync(ymlPath)) {
      res.status(404).json({ error: "批注文件不存在：" + ymlName });
      return;
    }
    res.type("text/plain; charset=utf-8").send(fs.readFileSync(ymlPath, "utf8"));
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    if (msg.indexOf("文档不存在") !== -1) {
      res.status(404).json({ error: msg });
    } else if (msg.indexOf("非法") !== -1 || msg.indexOf("缺少") !== -1) {
      res.status(400).json({ error: msg });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

app.get("/api/prd/prototype-pages", optionalAuthMiddleware, async function (req, res) {
  try {
    var raw = String((req.query && (req.query.folder || req.query.title)) || "").trim();
    if (!raw) {
      res.status(400).json({ error: "缺少 folder 或 title 参数（PRD 目录名，如需求标题文件夹名）" });
      return;
    }
    // req.customerId 已被 optionalAuthMiddleware 解析为租户（主账号）UUID；
    // 但磁盘路径是按 short_id 切分的，所以这里要再换一层。
    var sid = req.customerId ? await getCustomerShortId(req.customerId) : "";
    var customerPrdRoot = sid ? path.join(PRD_ROOT, sid) : PRD_ROOT;
    var prototypeFolder = path.join(customerPrdRoot, safePrdName(raw), "原型示例");
    if (!fs.existsSync(prototypeFolder)) {
      res.status(404).json({ error: "未找到原型示例目录" });
      return;
    }
    res.json(listMergedPrototypePages(prototypeFolder));
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

function commentService() {
  return commentsModule.createCommentService({ db: pool, send: sendPersonalWechatMessage, uuid: uuid, now: isoNow });
}
app.get("/api/prd/comment-members", authMiddleware, async function (req, res) {
  try {
    res.json(await commentService().members(String(req.query.documentId || "").trim(), req.customerId));
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "无法加载评论成员" }); }
});
app.get("/api/prd/prototype-comments", authMiddleware, async function (req, res) {
  try {
    res.json(await commentService().list(String(req.query.documentId || "").trim(), req.customerId, req.memberId));
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "无法加载评论" }); }
});
app.post("/api/prd/prototype-comments", authMiddleware, async function (req, res) {
  try {
    var b = req.body || {};
    var parentId = String(b.parentId || "").trim();
    var requiredPerm = parentId ? "prd.prototype.comment.reply" : "prd.prototype.comment.create";
    if (!hasMemberPermission(req, requiredPerm)) return res.status(403).json({ error: "无评论发表或回复权限" });
    var anchor = commentsModule.normalizeAnchor(b.anchor);
    if (anchor && anchor.type === "prototype" && !parentId) {
      var loc = await getDocumentPrototypePaths(String(b.documentId || "").trim(), req.customerId);
      if (!loc || !listMergedPrototypePages(loc.prototypeFolder).some(function (p) { return p.kind !== "axure" && p.file === anchor.pageFile; })) {
        return res.status(400).json({ error: "评论定位页面不存在" });
      }
    }
    var origin = await resolvePreviewOrigin(req, req.customerId);
    var explicitPreviewOrigin = String(process.env.PM_PREVIEW_ORIGIN || "").trim()
      || await getAppSettingValue("preview_origin", req.customerId)
      || await getAppSettingValue("preview_origin", "");
    origin = commentsModule.commentPreviewOrigin(origin, req.headers && req.headers.origin, explicitPreviewOrigin);
    res.json(await commentService().create({
      documentId: String(b.documentId || "").trim(), tenantId: req.customerId, memberId: req.memberId,
      author: b.author, content: b.content, pageFile: b.pageFile, parentId: parentId, anchor: anchor, mentions: b.mentions, images: b.images,
      previewUrl: buildPrototypePreviewAbsoluteUrl(b.documentId, origin)
    }));
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "评论保存失败，请稍后重试" }); }
});

app.delete("/api/prd/prototype-comments/:id", authMiddleware, async function (req, res) {
  try {
    var commentId = String(req.params.id || "").trim();
    if (!commentId) {
      res.status(400).json({ error: "缺少评论 ID" });
      return;
    }
    var [rows] = await pool.execute("SELECT id, parent_id, creator_member_id FROM prototype_comments WHERE id = ? AND customer_id = ?", [commentId, req.customerId]);
    if (!rows.length) {
      res.status(404).json({ error: "评论不存在" });
      return;
    }
    var commentCreator = String(rows[0].creator_member_id || "");
    var myMember = String(req.memberId || "");
    var isOwner = !!commentCreator && !!myMember && commentCreator === myMember;
    var requiredPerm = isOwner ? "prd.prototype.comment.delete_self" : "prd.prototype.comment.delete_any";
    if (!hasMemberPermission(req, requiredPerm)) {
      res.status(403).json({ error: isOwner ? "无删除自己评论的权限" : "无删除他人评论的权限" });
      return;
    }
    await pool.execute("DELETE FROM prototype_comments WHERE parent_id = ? AND customer_id = ?", [commentId, req.customerId]);
    await pool.execute("DELETE FROM prototype_comments WHERE id = ? AND customer_id = ?", [commentId, req.customerId]);
    res.json({ deleted: commentId });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/settings/wechat", authMiddleware, async function (req, res) {
  try {
    var cid = req.tenantId || "";
    var corpId = await getAppSettingValue("wechat_corp_id", cid);
    var agentId = await getAppSettingValue("wechat_agent_id", cid);
    var secret = await getAppSettingValue("wechat_secret", cid);
    var webhookUrl = await getAppSettingValue("wechat_webhook_url", cid);
    var ssoPushProject = await getAppSettingValue("sso_push_project", cid);
    var ssoPushSecret = await getAppSettingValue("sso_push_secret", cid);
    res.json({
      corpId: corpId,
      agentId: agentId,
      secret: secret ? ("****" + secret.slice(-4)) : "",
      secretSet: !!secret,
      webhookUrl: webhookUrl,
      ssoPushProject: ssoPushProject || "",
      ssoPushSecret: ssoPushSecret ? ("****" + ssoPushSecret.slice(-4)) : "",
      ssoPushSecretSet: !!ssoPushSecret,
    });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/settings/wechat", authMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var cid = req.tenantId || "";
    var b = req.body || {};
    if (b.corpId !== undefined) {
      await setAppSettingValue("wechat_corp_id", String(b.corpId || "").trim(), cid);
    }
    if (b.agentId !== undefined) {
      await setAppSettingValue("wechat_agent_id", String(b.agentId || "").trim(), cid);
    }
    var secret = String(b.secret || "").trim();
    if (secret && secret.indexOf("****") !== 0) {
      await setAppSettingValue("wechat_secret", secret, cid);
      __wechatTokenCache.delete(cid);
    }
    if (b.webhookUrl !== undefined) {
      await setAppSettingValue("wechat_webhook_url", String(b.webhookUrl || "").trim(), cid);
    }
    if (b.ssoPushProject !== undefined) {
      await setAppSettingValue("sso_push_project", String(b.ssoPushProject || "").trim(), cid);
    }
    var ssoSec = String(b.ssoPushSecret || "").trim();
    if (ssoSec && ssoSec.indexOf("****") !== 0) {
      await setAppSettingValue("sso_push_secret", ssoSec, cid);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/settings/wechat-test", authMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    var cid = req.tenantId || "";
    var b = req.body || {};
    var testUserId = String(b.userId || "").trim();
    if (!testUserId) {
      res.status(400).json({ error: "请提供测试接收人的企微 userId" });
      return;
    }
    var ssoProject = (await getAppSettingValue("sso_push_project", cid) || "").trim();
    var ssoSecret = (await getAppSettingValue("sso_push_secret", cid) || "").trim();
    var agentId = (await getAppSettingValue("wechat_agent_id", cid) || "").trim();
    if (!(ssoProject && ssoSecret) && !agentId) {
      res.status(400).json({ error: "请先配置 SSO 推送（项目 ID + 签名秘钥）或企微 AgentId" });
      return;
    }
    sendPersonalWechatMessage(cid, [testUserId], {
      title: "\u4ea7\u54c1\u7ecf\u7406\u5de5\u4f5c\u53f0 \u2014 \u901a\u77e5\u6d4b\u8bd5",
      description: "\u8fd9\u662f\u4e00\u6761\u6d4b\u8bd5\u6d88\u606f\uff0c\u8bf4\u660e\u4f01\u5fae\u901a\u77e5\u914d\u7f6e\u5df2\u751f\u6548\u3002",
      url: "http://127.0.0.1:" + PORT + "/index.html",
      btntxt: "\u6253\u5f00\u5de5\u4f5c\u53f0",
    })
      .then(function (r) {
        if (r && r.sent) {
          res.json({ ok: true, message: "测试消息已发送（通道：" + (r.channel === "sso" ? "SSO openapi" : "自建应用") + "）" });
        } else {
          res.json({ ok: false, error: "没有可用的推送通道" });
        }
      })
      .catch(function (e) {
        res.json({ ok: false, error: String(e && e.message ? e.message : e) });
      });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/prd/doc-subscribers", optionalAuthMiddleware, async function (req, res) {
  try {
    var docId = String((req.query && req.query.documentId) || "").trim();
    if (!docId) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var [rows] = await pool.execute(
      "SELECT id, document_id, user_id, nickname, created_at, notify_types FROM doc_subscribers WHERE document_id = ? AND customer_id = ? ORDER BY created_at ASC",
      [docId, req.customerId]
    );
    rows.forEach(function (r) {
      r.notify_types = String(r.notify_types || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    });
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/prd/doc-subscribers", optionalAuthMiddleware, async function (req, res) {
  try {
    var b = req.body || {};
    var docId = String(b.documentId || "").trim();
    if (!docId) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var userId = String(b.userId || "").trim();
    if (!userId) {
      res.status(400).json({ error: "缺少 userId" });
      return;
    }
    var nickname = String(b.nickname || "").trim();
    // 订阅类型：缺省/为空 → 全选；只保留合法值
    var VALID_NOTIFY_TYPES = ["prd", "prototype", "annotation"];
    var types = Array.isArray(b.notifyTypes)
      ? b.notifyTypes.map(function (x) { return String(x || "").trim(); }).filter(function (x) { return VALID_NOTIFY_TYPES.indexOf(x) !== -1; })
      : VALID_NOTIFY_TYPES.slice();
    if (!types.length) types = VALID_NOTIFY_TYPES.slice();
    var notifyTypesStr = types.join(",");
    var [existing] = await pool.execute("SELECT id FROM doc_subscribers WHERE document_id = ? AND user_id = ? AND customer_id = ?", [docId, userId, req.customerId]);
    if (existing.length) {
      // 已订阅 → 允许更新订阅类型
      await pool.execute("UPDATE doc_subscribers SET notify_types = ? WHERE id = ? AND customer_id = ?", [notifyTypesStr, existing[0].id, req.customerId]);
      res.json({ ok: true, id: existing[0].id, message: "已更新订阅", notifyTypes: types });
      return;
    }
    var id = uuid();
    var now = isoNow();
    await pool.execute("INSERT INTO doc_subscribers (id, document_id, user_id, nickname, created_at, customer_id, notify_types) VALUES (?, ?, ?, ?, ?, ?, ?)", [id, docId, userId, nickname, now, req.customerId, notifyTypesStr]);
    res.json({ ok: true, id: id, notifyTypes: types });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/prd/doc-subscribers/:id", optionalAuthMiddleware, async function (req, res) {
  try {
    var subId = String(req.params.id || "").trim();
    if (!subId) {
      res.status(400).json({ error: "缺少订阅 ID" });
      return;
    }
    await pool.execute("DELETE FROM doc_subscribers WHERE id = ? AND customer_id = ?", [subId, req.customerId]);
    res.json({ ok: true, deleted: subId });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 文档级群机器人 webhook：读取
app.get("/api/prd/doc-webhook", optionalAuthMiddleware, async function (req, res) {
  try {
    var docId = String((req.query && req.query.documentId) || "").trim();
    if (!docId) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var [rows] = await pool.execute("SELECT webhook_url FROM doc_webhooks WHERE document_id = ? AND customer_id = ?", [docId, req.customerId]);
    res.json({ webhookUrl: rows.length ? String(rows[0].webhook_url || "") : "" });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// 文档级群机器人 webhook：保存（留空=本需求不发群消息）
app.put("/api/prd/doc-webhook", optionalAuthMiddleware, async function (req, res) {
  try {
    if (rejectReadonlyWrite(req, res)) return;
    if (!hasMemberPermission(req, "prd.doc_subscriber.edit")) {
      res.status(403).json({ error: "无配置订阅/通知的权限" });
      return;
    }
    var b = req.body || {};
    var docId = String(b.documentId || "").trim();
    if (!docId) {
      res.status(400).json({ error: "缺少 documentId" });
      return;
    }
    var webhookUrl = String(b.webhookUrl || "").trim();
    var now = isoNow();
    await pool.execute(
      "INSERT INTO doc_webhooks (document_id, webhook_url, customer_id, updated_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE webhook_url = VALUES(webhook_url), customer_id = VALUES(customer_id), updated_at = VALUES(updated_at)",
      [docId, webhookUrl, req.customerId, now]
    );
    res.json({ ok: true, webhookUrl: webhookUrl });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

/* ========== Knowledge Base API ========== */

app.get("/api/knowledge-bases", optionalAuthMiddleware, async function (req, res) {
  try {
    var list = await listKnowledgeBases(req.customerId);
    res.json({ items: list });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

var KB_DEFAULT_SUBDIRS = ["code", "docs", "design", "competitor"];
var KB_BASELINE_TEMPLATE = [
  "# 参考基线 - 全局公共库",
  "",
  "> 跨需求复用的「现网快照 + 风格 Token」沉淀；新需求优先引用本库。",
  "> 禁止把本库内容复制到各需求级 参考基线.md。",
  "",
  "## A. 影响端 × 品牌 × 知识库条目映射",
  "| 端 | 品牌 | 代码目录 | 设计稿目录 | 文档目录 |",
  "|----|------|----------|------------|----------|",
  "| 用户侧 | <品牌> | code/<前端仓库> | design/figma/ | docs/产品需求/ |",
  "",
  "## C. 风格 Token 库（按品牌分章节）",
  "### C-<品牌>",
  "| Token | 现网值 | 来源（知识库条目锚） |",
  "| 主品牌色 | #XXXXXX | code/.../common.scss:38 |",
  "",
  "## B. 现网/参考页面快照库（按页面 ID 收录）",
  "### B-<端或品牌>-<页面名>",
  "- 锚: `B-<端或品牌>-<页面名>`",
  "- 来源类型: 代码 / 设计稿 / PDF文档 / 截图 之一或多种",
  "- 来源条目: code/...:行号 或 docs/...:页码/章节 或 design/...:节点/区域",
  "- ASCII / 当前业务能力 / 已知限制",
  "- 被引用历史:",
  "",
  "## 贡献流程",
  "1. 在 code/ docs/ design/ 下定位真实条目",
  "2. 按 ID 规则 B-<端或品牌>-<页面名> 或 C-<品牌> 新增章节",
  "3. 「来源」列必填知识库条目锚",
  "4. 同步登记被引用历史",
  "",
].join("\n");

async function initKnowledgeBaseStructure(storageDir) {
  for (var i = 0; i < KB_DEFAULT_SUBDIRS.length; i++) {
    var sub = path.join(storageDir, KB_DEFAULT_SUBDIRS[i]);
    fs.mkdirSync(sub, { recursive: true });
    // 写 .gitkeep 避免空目录被忽略
    var keep = path.join(sub, ".gitkeep");
    if (!fs.existsSync(keep)) fs.writeFileSync(keep, "");
  }
  var baseline = path.join(storageDir, "参考基线.md");
  if (!fs.existsSync(baseline)) fs.writeFileSync(baseline, KB_BASELINE_TEMPLATE);
}

app.post("/api/knowledge-bases", optionalAuthMiddleware, async function (req, res) {
  if (rejectReadonlyWrite(req, res)) return;
  try {
    var body = req.body || {};
    var name = String(body.name || "").trim();
    if (!name) {
      res.status(400).json({ error: "请填写知识库名称" });
      return;
    }
    var plIds = body.productLineIds || body.product_line_ids;
    if (!Array.isArray(plIds)) plIds = [];
    var initStructure = body.initStructure !== false; // 默认 true
    var now = isoNow();
    var kbId = uuid();
    var cid = String(req.customerId || "");
    await pool.execute(
      "INSERT INTO knowledge_bases (id, name, description, product_line_ids, customer_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [kbId, name, String(body.description || ""), JSON.stringify(plIds), cid, now, now]
    );
    var storage = await ensureKnowledgeBaseStorageDir(cid, kbId, name);
    if (initStructure) {
      try {
        await initKnowledgeBaseStructure(storage.dir);
      } catch (initErr) {
        console.warn("初始化知识库目录失败:", initErr && initErr.message ? initErr.message : initErr);
      }
    }
    res.status(201).json({ ok: true, item: { id: kbId, name: name, description: String(body.description || ""), product_line_ids: plIds, created_at: now, updated_at: now } });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.put("/api/knowledge-bases/:id", optionalAuthMiddleware, async function (req, res) {
  if (rejectReadonlyWrite(req, res)) return;
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    var body = req.body || {};
    var name = body.name !== undefined ? String(body.name || "").trim() : kb.name;
    if (!name) {
      res.status(400).json({ error: "请填写知识库名称" });
      return;
    }
    var plIds = body.productLineIds !== undefined ? body.productLineIds : body.product_line_ids !== undefined ? body.product_line_ids : kb.product_line_ids;
    if (!Array.isArray(plIds)) plIds = kb.product_line_ids;
    var description = body.description !== undefined ? String(body.description || "") : kb.description;
    var now = isoNow();
    if (name !== kb.name) {
      await renameKnowledgeBaseStorageDir(req.customerId, kbId, kb.name, name);
    }
    await pool.execute(
      "UPDATE knowledge_bases SET name = ?, description = ?, product_line_ids = ?, updated_at = ? WHERE id = ? AND customer_id = ?",
      [name, description, JSON.stringify(plIds), now, kbId, req.customerId]
    );
    await ensureKnowledgeBaseStorageDir(req.customerId, kbId, name);
    res.json({ ok: true, item: { id: kbId, name: name, description: description, product_line_ids: plIds, created_at: kb.created_at, updated_at: now } });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

var BASELINE_SKIP_NAMES = new Set(["参考基线.md", "baseline.md", "README.md", ".gitkeep"]);
var __coverageJobsInflight = new Set(); // kbId -> 正在算

async function computeBaselineCoverage(customerId, kbId, kb) {
  var storage = await ensureKnowledgeBaseStorageDir(customerId, kbId, kb.name);
  var baselineCandidates = ["参考基线.md", "baseline.md"];
  var baselineText = "";
  var baselineName = "";
  for (var i = 0; i < baselineCandidates.length; i++) {
    var p = path.join(storage.dir, baselineCandidates[i]);
    if (fs.existsSync(p)) {
      try {
        baselineText = fs.readFileSync(p, "utf8");
        baselineName = baselineCandidates[i];
        break;
      } catch (e) {}
    }
  }
  var [files] = await pool.execute(
    "SELECT id, original_name, storage_path FROM knowledge_files WHERE knowledge_base_id = ? AND customer_id = ?",
    [kbId, customerId]
  );
  var shortId = await getCustomerShortId(customerId);
  var prefix = "reference/" + shortId + "/" + kb.name + "/";
  var orphan = [];
  var registered = 0;
  var skip = 0;
  for (var f = 0; f < files.length; f++) {
    var row = files[f];
    var rel = String(row.storage_path || "").replace(/\\/g, "/");
    if (rel.indexOf(prefix) === 0) rel = rel.slice(prefix.length);
    var base = path.basename(rel);
    if (BASELINE_SKIP_NAMES.has(base)) {
      skip++;
      continue;
    }
    var matched = baselineText && (baselineText.indexOf(rel) >= 0 || baselineText.indexOf(base) >= 0);
    if (matched) registered++;
    else orphan.push({ id: row.id, name: row.original_name, path: rel });
  }
  return {
    baseline: baselineName || null,
    total: files.length,
    counted: registered + orphan.length,
    skipped: skip,
    registered: registered,
    orphan: orphan.length,
    orphanFiles: orphan.slice(0, 200),
  };
}

async function writeCoverageCache(customerId, kbId, result) {
  var now = isoNow();
  await pool.execute(
    "REPLACE INTO knowledge_kb_health (kb_id, customer_id, baseline_file, total, registered, orphan, skipped, orphan_sample, computed_at, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)",
    [
      kbId,
      customerId,
      String(result.baseline || ""),
      result.total,
      result.registered,
      result.orphan,
      result.skipped,
      JSON.stringify(result.orphanFiles || []),
      now,
    ]
  );
}

async function readCoverageCache(customerId, kbId) {
  var [rows] = await pool.execute(
    "SELECT baseline_file, total, registered, orphan, skipped, orphan_sample, computed_at, dirty FROM knowledge_kb_health WHERE kb_id = ? AND customer_id = ?",
    [kbId, customerId]
  );
  if (!rows.length) return null;
  var r = rows[0];
  var sample = [];
  try {
    sample = JSON.parse(r.orphan_sample || "[]");
  } catch (e) {}
  return {
    baseline: r.baseline_file || null,
    total: r.total,
    counted: r.registered + r.orphan,
    skipped: r.skipped,
    registered: r.registered,
    orphan: r.orphan,
    orphanFiles: sample,
    computed_at: r.computed_at,
    dirty: !!r.dirty,
  };
}

function scheduleCoverageRecompute(customerId, kbId, kb) {
  if (__coverageJobsInflight.has(kbId)) return;
  __coverageJobsInflight.add(kbId);
  setImmediate(async function () {
    try {
      var result = await computeBaselineCoverage(customerId, kbId, kb);
      await writeCoverageCache(customerId, kbId, result);
    } catch (e) {
      console.warn("覆盖率重算失败 kbId=" + kbId + ":", e && e.message ? e.message : e);
    } finally {
      __coverageJobsInflight.delete(kbId);
    }
  });
}

async function markCoverageDirty(customerId, kbId, kb) {
  try {
    await pool.execute(
      "INSERT INTO knowledge_kb_health (kb_id, customer_id, baseline_file, total, registered, orphan, skipped, orphan_sample, computed_at, dirty) VALUES (?, ?, '', 0, 0, 0, 0, '[]', ?, 1) ON DUPLICATE KEY UPDATE dirty = 1",
      [kbId, customerId, isoNow()]
    );
  } catch (e) {}
  if (kb) scheduleCoverageRecompute(customerId, kbId, kb);
}

app.get("/api/knowledge-bases/:id/baseline-coverage", optionalAuthMiddleware, async function (req, res) {
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    var cached = await readCoverageCache(req.customerId, kbId);
    if (cached && !cached.dirty) {
      cached.inflight = __coverageJobsInflight.has(kbId);
      res.json(Object.assign({ ok: true }, cached));
      return;
    }
    // 无缓存或脏 → 同步算一次（首次访问），并写入缓存
    var result = await computeBaselineCoverage(req.customerId, kbId, kb);
    await writeCoverageCache(req.customerId, kbId, result);
    res.json(Object.assign({ ok: true, computed_at: isoNow(), dirty: false, inflight: false }, result));
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/knowledge-bases/:id/baseline-coverage/refresh", optionalAuthMiddleware, async function (req, res) {
  if (rejectReadonlyWrite(req, res)) return;
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    scheduleCoverageRecompute(req.customerId, kbId, kb);
    res.json({ ok: true, scheduled: true });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post("/api/knowledge-bases/:id/categories", optionalAuthMiddleware, async function (req, res) {
  if (rejectReadonlyWrite(req, res)) return;
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    var name = sanitizeKnowledgeCategory((req.body || {}).name);
    if (!name) {
      res.status(400).json({ error: "分类名只能含字母数字下划线连字符或中文，长度 1~64" });
      return;
    }
    var storage = await ensureKnowledgeBaseStorageDir(req.customerId, kbId, kb.name);
    var dir = path.join(storage.dir, name);
    if (fs.existsSync(dir)) {
      res.status(409).json({ error: "分类「" + name + "」已存在" });
      return;
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, ".gitkeep"), "");
    markCoverageDirty(req.customerId, kbId, kb);
    res.status(201).json({ ok: true, item: { name: name } });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/knowledge-bases/:id/categories", optionalAuthMiddleware, async function (req, res) {
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    var storage = await ensureKnowledgeBaseStorageDir(req.customerId, kbId, kb.name);
    var items = [];
    try {
      var entries = fs.readdirSync(storage.dir, { withFileTypes: true });
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isDirectory()) items.push({ name: entries[i].name });
      }
    } catch (e) {}
    res.json({ ok: true, items: items });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.delete("/api/knowledge-bases/:id", optionalAuthMiddleware, async function (req, res) {
  if (rejectReadonlyWrite(req, res)) return;
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    var storage = await knowledgeBaseStorageDir(req.customerId, kb.id, kb.name);
    if (fs.existsSync(storage.dir)) {
      try {
        fs.rmSync(storage.dir, { recursive: true, force: true });
      } catch (e) {}
    }
    var legacyManaged = path.join(KB_ROOT, storage.shortId, kbId);
    if (fs.existsSync(legacyManaged)) {
      try {
        fs.rmSync(legacyManaged, { recursive: true, force: true });
      } catch (e) {}
    }
    await pool.execute("DELETE FROM knowledge_files WHERE knowledge_base_id = ? AND customer_id = ?", [kbId, req.customerId]);
    await pool.execute("DELETE FROM knowledge_bases WHERE id = ? AND customer_id = ?", [kbId, req.customerId]);
    res.json({ ok: true, deleted: kbId });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/knowledge-bases/:id/files", optionalAuthMiddleware, async function (req, res) {
  try {
    var kbId = String(req.params.id || "").trim();
    var kb = await getKnowledgeBaseById(kbId, req.customerId);
    if (!kb) {
      res.status(404).json({ error: "知识库不存在" });
      return;
    }
    var files = await listKnowledgeFiles(kbId, req.customerId);
    res.json({ items: files });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.post(
  "/api/knowledge-bases/:id/files",
  optionalAuthMiddleware,
  function (req, res, next) {
    if (rejectReadonlyWrite(req, res)) return;
    next();
  },
  prepareKnowledgeUpload,
  function (req, res, next) {
    knowledgeUpload.single("file")(req, res, function (err) {
      if (err) {
        var code = err.code === "LIMIT_FILE_SIZE" ? 400 : 400;
        res.status(code).json({ error: err.message || "上传失败" });
        return;
      }
      next();
    });
  },
  async function (req, res) {
    try {
      if (!req.file) {
        res.status(400).json({ error: "请选择要上传的文件" });
        return;
      }
      var kbId = String(req.params.id || "").trim();
      var shortId = await getCustomerShortId(req.customerId);
      var rel = path
        .relative(PROJECT_ROOT, path.join(req._knowledgeUploadDir, req.file.filename))
        .split(path.sep)
        .join("/");
      var fileId = uuid();
      var now = isoNow();
      await pool.execute(
        "INSERT INTO knowledge_files (id, knowledge_base_id, original_name, mime, size_bytes, storage_kind, storage_path, customer_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          fileId,
          kbId,
          safeKnowledgeFilename(req.file.originalname),
          req.file.mimetype || guessKnowledgeMime(req.file.originalname),
          req.file.size,
          "managed",
          rel,
          req.customerId,
          now,
        ]
      );
      await pool.execute("UPDATE knowledge_bases SET updated_at = ? WHERE id = ? AND customer_id = ?", [now, kbId, req.customerId]);
      markCoverageDirty(req.customerId, kbId, req._knowledgeKb);
      res.status(201).json({
        ok: true,
        item: {
          id: fileId,
          knowledge_base_id: kbId,
          original_name: safeKnowledgeFilename(req.file.originalname),
          mime: req.file.mimetype || guessKnowledgeMime(req.file.originalname),
          size_bytes: req.file.size,
          storage_kind: "managed",
          storage_path: rel,
          created_at: now,
        },
      });
    } catch (e) {
      if (req.file && req.file.path && fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch (e2) {}
      }
      res.status(500).json({ error: String(e && e.message ? e.message : e) });
    }
  }
);

// 上传 zip 并在服务端解压，按目录结构落盘（文件夹上传的“大批量”路径）
var knowledgeZipUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    if (knowledgeExtOfName(file.originalname) !== "zip") {
      cb(new Error("仅支持上传 .zip 压缩包"));
      return;
    }
    cb(null, true);
  },
});

// zip 内条目路径：去掉 ../、空段，逐段做文件名安全处理，保留目录层级。非法返回 null。
function safeZipEntryPath(name) {
  var raw = String(name || "").replace(/\\/g, "/");
  var segs = raw.split("/").filter(Boolean);
  var out = [];
  for (var i = 0; i < segs.length; i++) {
    if (segs[i] === "." ) continue;
    if (segs[i] === "..") return null;
    var safe = safeKnowledgeFilename(segs[i]);
    if (!safe) return null;
    out.push(safe);
  }
  return out.length ? out.join("/") : null;
}

var ZIP_JUNK_SEG = new Set(["node_modules", ".git", "__MACOSX", ".DS_Store", ".idea", ".vscode-test"]);

app.post(
  "/api/knowledge-bases/:id/files/extract-zip",
  optionalAuthMiddleware,
  function (req, res, next) {
    if (rejectReadonlyWrite(req, res)) return;
    next();
  },
  prepareKnowledgeUpload,
  function (req, res, next) {
    knowledgeZipUpload.single("file")(req, res, function (err) {
      if (err) {
        res.status(400).json({ error: err.message || "上传失败" });
        return;
      }
      next();
    });
  },
  async function (req, res) {
    try {
      if (!req.file || !req.file.buffer) {
        res.status(400).json({ error: "请选择要上传的 zip 文件" });
        return;
      }
      var kbId = String(req.params.id || "").trim();
      var baseDir = req._knowledgeUploadDir;
      var baseResolved = path.resolve(baseDir);
      var entries;
      try {
        entries = new AdmZip(req.file.buffer).getEntries();
      } catch (e) {
        res.status(400).json({ error: "无法解析 zip：" + (e && e.message ? e.message : e) });
        return;
      }

      var now = isoNow();
      var imported = 0;
      var skippedType = 0;
      var skippedJunk = 0;
      var skippedSize = 0;
      var skippedDup = 0;
      var items = [];
      var PER_FILE_MAX = 50 * 1024 * 1024;

      for (var i = 0; i < entries.length; i++) {
        var entry = entries[i];
        if (entry.isDirectory) continue;
        var entryName = entry.entryName;
        var rawSegs = String(entryName || "").replace(/\\/g, "/").split("/").filter(Boolean);
        if (rawSegs.some(function (s) { return ZIP_JUNK_SEG.has(s); })) { skippedJunk++; continue; }
        if (!isAllowedKnowledgeFilename(entryName)) { skippedType++; continue; }

        var safeRel = safeZipEntryPath(entryName);
        if (!safeRel) { skippedJunk++; continue; }
        var fullPath = path.join(baseDir, safeRel);
        if (path.resolve(fullPath) !== baseResolved && path.resolve(fullPath).indexOf(baseResolved + path.sep) !== 0) {
          skippedJunk++;
          continue;
        }

        var data = entry.getData();
        if (!data || data.length > PER_FILE_MAX) { skippedSize++; continue; }

        var rel = path.relative(PROJECT_ROOT, fullPath).split(path.sep).join("/");
        var dup = await pool.execute(
          "SELECT id FROM knowledge_files WHERE knowledge_base_id = ? AND storage_path = ? LIMIT 1",
          [kbId, rel]
        );
        if (dup[0] && dup[0].length) { skippedDup++; continue; }

        try {
          fs.mkdirSync(path.dirname(fullPath), { recursive: true });
          fs.writeFileSync(fullPath, data);
        } catch (e) {
          skippedSize++;
          continue;
        }

        var fileId = uuid();
        var baseName = safeKnowledgeFilename(path.basename(entryName));
        await pool.execute(
          "INSERT INTO knowledge_files (id, knowledge_base_id, original_name, mime, size_bytes, storage_kind, storage_path, customer_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [fileId, kbId, baseName, guessKnowledgeMime(entryName), data.length, "managed", rel, req.customerId, now]
        );
        imported++;
        if (items.length < 200) {
          items.push({
            id: fileId,
            knowledge_base_id: kbId,
            original_name: baseName,
            mime: guessKnowledgeMime(entryName),
            size_bytes: data.length,
            storage_kind: "managed",
            storage_path: rel,
            created_at: now,
          });
        }
      }

      if (imported > 0) {
        await pool.execute("UPDATE knowledge_bases SET updated_at = ? WHERE id = ? AND customer_id = ?", [now, kbId, req.customerId]);
        markCoverageDirty(req.customerId, kbId, req._knowledgeKb);
      }

      res.status(201).json({
        ok: true,
        imported: imported,
        skipped: { type: skippedType, junk: skippedJunk, size: skippedSize, duplicate: skippedDup },
        items: items,
      });
    } catch (e) {
      res.status(500).json({ error: String(e && e.message ? e.message : e) });
    }
  }
);

app.delete("/api/knowledge-bases/:id/files/:fileId", optionalAuthMiddleware, async function (req, res) {
  if (rejectReadonlyWrite(req, res)) return;
  try {
    var kbId = String(req.params.id || "").trim();
    var fileId = String(req.params.fileId || "").trim();
    var file = await getKnowledgeFileById(fileId, kbId, req.customerId);
    if (!file) {
      res.status(404).json({ error: "文件不存在" });
      return;
    }
    if (file.storage_kind === "managed") {
      var abs = await resolveKnowledgeAbsolutePath(file, req.customerId);
      if (abs && fs.existsSync(abs)) {
        try {
          fs.unlinkSync(abs);
        } catch (e) {}
      }
    }
    await pool.execute("DELETE FROM knowledge_files WHERE id = ? AND knowledge_base_id = ? AND customer_id = ?", [
      fileId,
      kbId,
      req.customerId,
    ]);
    await pool.execute("UPDATE knowledge_bases SET updated_at = ? WHERE id = ? AND customer_id = ?", [isoNow(), kbId, req.customerId]);
    var kbRow = await getKnowledgeBaseById(kbId, req.customerId);
    if (kbRow) markCoverageDirty(req.customerId, kbId, kbRow);
    res.json({ ok: true, deleted: fileId });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/api/knowledge-bases/:id/files/:fileId/download", optionalAuthMiddleware, async function (req, res) {
  try {
    var kbId = String(req.params.id || "").trim();
    var fileId = String(req.params.fileId || "").trim();
    var file = await getKnowledgeFileById(fileId, kbId, req.customerId);
    if (!file) {
      res.status(404).json({ error: "文件不存在" });
      return;
    }
    var abs = await resolveKnowledgeAbsolutePath(file, req.customerId);
    if (!abs || !fs.existsSync(abs)) {
      res.status(404).json({ error: "文件已丢失" });
      return;
    }
    var downloadName = safeKnowledgeFilename(file.original_name);
    var inline = String(req.query.inline || "") === "1";
    var mime = file.mime || guessKnowledgeMime(downloadName);
    if (inline) {
      res.setHeader("Content-Type", mime);
      res.setHeader("Content-Disposition", 'inline; filename="' + encodeURIComponent(downloadName) + '"');
    } else {
      res.setHeader("Content-Disposition", 'attachment; filename="' + encodeURIComponent(downloadName) + '"');
    }
    res.sendFile(abs);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

app.get("/prototype-preview.html", async function (req, res) {
  try {
    var id = String((req.query && req.query.documentId) || "").trim();
    if (!id) {
      res.status(400).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>缺少 documentId</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>缺少 documentId：请从需求文档列表进入预览台，或在 URL 增加 <code>?documentId=...</code>。</p>");
      return;
    }
    // 只读分享路径：?share=<token> — 公开访问，无需登录，渲染纯只读页面（无抓取元素 / 无 AI / 无评论 / 无写操作）。
    var shareStr = String((req.query && req.query.share) || "").trim();
    if (shareStr) {
      var sharePayload = verifyShareToken(shareStr);
      if (!sharePayload || String(sharePayload.documentId) !== id) {
        res.status(401).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>分享链接无效</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>分享链接无效或已损坏。</p>");
        return;
      }
      var shareRec = await loadDocShare(id);
      if (!shareRec || !Number(shareRec.enabled) || String(shareRec.share_id) !== String(sharePayload.sid)) {
        res.status(403).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>分享已关闭</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>该分享链接已被撤销或失效，请向分享者重新获取。</p>");
        return;
      }
      var shareTenantId = String(sharePayload.customerId || shareRec.customer_id || "").trim();
      var shareLoc = await getDocumentPrototypePaths(id, shareTenantId);
      if (!shareLoc) {
        res.status(404).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>文档不存在</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>文档不存在或已删除。</p>");
        return;
      }
      var shareWs = await readWorkspace(shareLoc.customerId);
      var shareDoc = null;
      (shareWs.documents || []).forEach(function (d) { if (String(d.id) === id) shareDoc = d; });
      if (!shareDoc) {
        res.status(404).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>文档不存在</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>文档不存在或已删除。</p>");
        return;
      }
      var shareFolder = encodeUrlSegment(shareLoc.folderName || safePrdName(shareLoc.title));
      var shareSidSeg = shareLoc.customerShortId ? encodeUrlSegment(shareLoc.customerShortId) + "/" : "";
      var shareBaseHref = "/prd/" + shareSidSeg + shareFolder + "/" + encodeUrlSegment("原型示例") + "/";
      var shareAssetsBase = "/prd/" + shareSidSeg + shareFolder + "/assets/";
      var sharePmApiOrigin = await resolvePublicServerOrigin(req);
      res.setHeader("Cache-Control", "no-store");
      res.type("text/html; charset=utf-8").send(
        renderPrototypeIndex(shareDoc, productLineNameMap(shareWs.productLines), iterationNameMap(shareWs.iterations), shareLoc.prototypeFolder, {
          prototypeBaseHref: shareBaseHref,
          prdAssetsUrlBase: shareAssetsBase,
          pmApiOrigin: sharePmApiOrigin,
          shareMode: true,
          // 只读访客：仅授予「批注 · 查看」「附件 · 查看/下载」，其余写/评论/AI/画板权限一律缺省 → 入口自动隐藏
          viewerAccountKind: ACCOUNT_KIND_SUB,
          viewerGranted: ["prd.prototype.annotation.view", "prd.prototype.attachment.view"],
          viewerPlanTier: PLAN_TIER_FREE,
          viewerSsoWxUid: "",
          viewerName: "",
        })
      );
      return;
    }

    // 鉴权两条路径：
    //   1) 首次进入：?ticket=xxx — 校验一次性票（60s、单次使用），通过后下发 HttpOnly 短期 JWT cookie
    //   2) 续期/刷新：pm_preview_token cookie — 验签即可
    // 不再从 URL 读取主 JWT，避免凭证外泄。
    var ticketStr = String((req.query && req.query.ticket) || "").trim();
    var cookies = parseRequestCookies(req);
    var cookieToken = String(cookies[PREVIEW_COOKIE_NAME] || "");

    // 票据路径：消费一次性票 → 下发 HttpOnly cookie → 302 到无 ticket 的 URL
    // （这样 URL 栏 / Referer / 浏览器历史里都不会留下 ticket）
    if (ticketStr) {
      var ticketRec = consumePreviewTicket(ticketStr);
      if (!ticketRec || ticketRec.documentId !== id) {
        res.status(401).type("text/html; charset=utf-8").send(renderPreviewAuthRecovery(req, id, { hint: "预览票已失效" }));
        return;
      }
      var freshCust = null;
      try { freshCust = await loadCustomerById(ticketRec.customerId); } catch (eFc) { freshCust = null; }
      if (!freshCust || freshCust.status !== "active") {
        res.status(401).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>账号不可用</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>账号不存在或已被禁用，请重新登录。</p>");
        return;
      }
      var freshPayload = buildCustomerTokenPayload(freshCust);
      var freshJwt = generatePreviewToken(freshPayload);
      setPreviewCookie(req, res, freshJwt);
      // 保留 documentId 以外的非敏感 query（如有），剔除 ticket
      var redirectQuery = Object.keys(req.query || {})
        .filter(function (k) { return k !== "ticket" && k !== "token"; })
        .map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(String(req.query[k] || "")); })
        .join("&");
      res.setHeader("Cache-Control", "no-store");
      res.redirect(302, "/prototype-preview.html" + (redirectQuery ? "?" + redirectQuery : ""));
      return;
    }

    // Cookie 路径：续期 / 刷新
    if (!cookieToken) {
      res.status(401).type("text/html; charset=utf-8").send(renderPreviewAuthRecovery(req, id, { hint: "需要登录才能查看预览台" }));
      return;
    }
    var payload = verifyToken(cookieToken);
    if (!payload || payload.source !== "customer") {
      res.status(401).type("text/html; charset=utf-8").send(renderPreviewAuthRecovery(req, id, { hint: "预览会话已过期" }));
      return;
    }
    var viewerCust = null;
    try { viewerCust = await loadCustomerById(payload.id); } catch (eVc) { viewerCust = null; }
    if (!viewerCust || viewerCust.status !== "active") {
      res.status(401).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>账号不可用</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>账号不存在或已被禁用，请重新登录。</p>");
      return;
    }
    var viewerAccountKind = normalizeAccountKind(viewerCust.account_kind);
    var viewerGranted = null;
    var tenantCustomerId = viewerCust.id;
    var viewerPlanTier = normalizePlanTier(viewerCust.plan_tier);
    if (viewerAccountKind === ACCOUNT_KIND_SUB) {
      viewerGranted = permCatalog.parsePermissionsPayload(parsePermissionsJson(viewerCust.permissions_json)).granted;
      if (!permCatalog.hasGranted(viewerGranted, "prd.prototype.page.view")) {
        res.status(403).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>无访问权限</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>当前账号没有「原型页面 · 查看」权限，无法打开预览台。请联系主账号在「成员权限」中授予 <code>prd.prototype.page.view</code>。</p>");
        return;
      }
      var parentId = String(viewerCust.parent_customer_id || "").trim();
      if (!parentId) {
        res.status(403).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>账号配置无效</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>子账号缺少主账号绑定，无法定位文档。请联系管理员。</p>");
        return;
      }
      tenantCustomerId = parentId;
      try {
        var parentCust = await loadCustomerById(parentId);
        viewerPlanTier = parentCust ? normalizePlanTier(parentCust.plan_tier) : PLAN_TIER_FREE;
      } catch (eVp) { viewerPlanTier = PLAN_TIER_FREE; }
    }
    var loc = await getDocumentPrototypePaths(id, tenantCustomerId);
    if (!loc) {
      res.status(404).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>文档不存在</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>文档不存在或已删除。</p>");
      return;
    }
    var ws = await readWorkspace(loc.customerId);
    var doc = null;
    (ws.documents || []).forEach(function (d) {
      if (String(d.id) === id) doc = d;
    });
    if (!doc) {
      res.status(404).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>文档不存在</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>文档不存在或已删除。</p>");
      return;
    }
    var lineNames = productLineNameMap(ws.productLines);
    var iterNames = iterationNameMap(ws.iterations);
    var folder = encodeUrlSegment(loc.folderName || safePrdName(loc.title));
    var sidSeg = loc.customerShortId ? encodeUrlSegment(loc.customerShortId) + "/" : "";
    var baseHref = "/prd/" + sidSeg + folder + "/" + encodeUrlSegment("原型示例") + "/";
    var assetsUrlBase = "/prd/" + sidSeg + folder + "/assets/";
    var pmApiOrigin = await resolvePublicServerOrigin(req);
    res.type("text/html; charset=utf-8").send(
      renderPrototypeIndex(doc, lineNames, iterNames, loc.prototypeFolder, {
        prototypeBaseHref: baseHref,
        prdAssetsUrlBase: assetsUrlBase,
        pmApiOrigin: pmApiOrigin,
        viewerAccountKind: viewerAccountKind,
        viewerGranted: viewerGranted,
        viewerPlanTier: viewerPlanTier,
        viewerSsoWxUid: String(viewerCust.sso_wx_uid || "").trim(),
        viewerName: String(viewerCust.name || viewerCust.account || "").trim(),
      })
    );
  } catch (e) {
    res.status(500).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><title>预览台加载失败</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>预览台加载失败：" + escapeHtml(String(e && e.message ? e.message : e)) + "</p>");
  }
});

app.use(function (req, res, next) {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

app.use("/prd", async function (req, res, next) {
  if (req.method !== "GET" || !/\/原型示例\/index\.html$/i.test(req.path)) {
    next();
    return;
  }
  try {
    var parts = req.path.split("/").filter(Boolean);
    // path: /<short_id>/<folder>/原型示例/index.html or /<uuid>/<folder>/... or /<folder>/原型示例/index.html
    var folderSeg = "";
    var customerId = "";
    if (parts.length >= 3 && /^\d+$/.test(parts[0])) {
      customerId = await getCustomerIdByShortId(parts[0]);
      folderSeg = parts[1] || "";
    } else if (parts.length >= 3 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parts[0])) {
      customerId = parts[0];
      folderSeg = parts[1] || "";
    } else {
      folderSeg = parts[0] || "";
    }
    var docId = await findDocumentIdByPrdFolder(folderSeg, customerId);
    if (!docId) {
      res.status(404).type("text/html; charset=utf-8").send(
        "<!doctype html><meta charset='utf-8'><title>未找到需求</title><p style='font-family:Segoe UI,Microsoft YaHei,sans-serif;padding:20px'>未找到与该 prd 目录匹配的需求文档。请从工作台打开 <code>/prototype-preview.html?documentId=...</code>。</p>"
      );
      return;
    }
    var target = "/prototype-preview.html?documentId=" + encodeURIComponent(docId);
    var ou = String(req.originalUrl || req.url || "");
    var qs = ou.indexOf("?") >= 0 ? ou.slice(ou.indexOf("?") + 1) : "";
    if (qs) target += "&" + qs;
    res.redirect(302, target);
  } catch (e) {
    res.status(500).type("text/html; charset=utf-8").send("<!doctype html><meta charset='utf-8'><p>重定向失败</p>");
  }
});

app.use("/prd", express.static(PRD_ROOT));
app.use("/new", express.static(FRONTEND_DIST));
app.use(express.static(WEB_ROOT));

app.use(function (req, res, next) {
  if (req.originalUrl.indexOf("/new") === 0 && fs.existsSync(FRONTEND_DIST)) {
    res.sendFile(path.join(FRONTEND_DIST, "index.html"));
    return;
  }
  if (req.originalUrl.indexOf("/api/") === 0) {
    res.status(404).json({ error: "接口不存在 " + req.method + " " + req.originalUrl });
    return;
  }
  next();
});

app.use(function (err, req, res, next) {
  if (!err) {
    return next();
  }
  if (req.originalUrl && req.originalUrl.indexOf("/api/") === 0) {
    var code =
      typeof err.status === "number" && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(code).json({ error: String(err.message != null ? err.message : err) });
    return;
  }
  next(err);
});

(async function main() {
  try {
    pool = mysql.createPool({
      host: DB_HOST,
      port: DB_PORT,
      user: DB_USER,
      password: DB_PASS,
      database: DB_NAME,
      waitForConnections: true,
      connectionLimit: 10,
      charset: "utf8mb4",
    });

    await pool.execute("SELECT 1");
    console.log("MySQL 连接成功: " + DB_USER + "@" + DB_HOST + ":" + DB_PORT + "/" + DB_NAME);

    await ensureSchema();
    await migrateCustomerShortId();
    await migratePrototypeCommentsCreator();
    await commentsModule.migrateCommentColumns(pool);
    await migrateCustomerMcpApiKey();
    await migrateCustomerAiLlmSettings();
    await migrateCustomerPlanColumns();
    await migrateCustomerSsoColumns();
    await migrateInviteTokensTable();
    await migratePlanUpgradeRequestsTable();
    await backfillCustomerShortIds();
    await migrateCustomerIdColumns();
    await migrateSortIndexColumns();
    await migrateSortValueColumns();
    await migrateDocumentPoolItemColumn();
    await migrateDocumentPoolItemIdsColumn();
    await migrateDocumentProductLineIdsColumn();
    await migrateDocumentBackgroundMdColumn();
    await migrateDocumentShortId();
    await backfillDocumentShortIds();
    // [已停用] renumberDocShortIdPerTenant: 这是一次性迁移(全局 short_id → 租户内从 1)，历史已完成。
    // 当时防重标志位写在 app_settings，旧版 writeWorkspace 保存时会清理非 wechat_* 设置，
    // 导致标志位失效、每次重启重跑（现已改为只更新 current_iteration_id）；且它的目录改名在"位移/插入"场景会失败(目标已占用即跳过)，
    // 从而把 DB short_id 改了、磁盘目录没跟上 → 反复整体错位。新租户由 writeWorkspace 正确分配 short_id，
    // 无需此迁移，故停用。详见 healDuplicateDocShortIds(仅处理真正的重复，且不动既有目录)。
    // await renumberDocShortIdPerTenant();
    await migrateIterationStatusColumn();
    await migrateRequirementStatusValues();
    await migrateDocumentStatusValues();
    await backfillRequirementStatusFromCascade();
    await backfillSortValueFromLegacySortIndex("product_lines");
    await backfillSortValueFromLegacySortIndex("iterations");
    await migrateHistoryDataToFirstCustomer();
    await fixMisassignedHistoryData();
    await migratePrdFoldersToShortId();
    await migratePrdFoldersToShortIdName();
    await healDuplicateDocShortIds();
    await migrateReferenceFoldersToShortId();
    await migrateKnowledgeReferenceStoragePaths();
    await migrateKnowledgeFilesIntoKbFolders();
    scheduleReferenceKnowledgeImport();
    // 顶层兜底：客户端断连导致的 socket 异常不能整个挂掉服务
    process.on("uncaughtException", function (err) {
      var code = err && err.code ? err.code : "";
      if (code === "EPIPE" || code === "ECONNRESET" || code === "ERR_STREAM_WRITE_AFTER_END" || code === "ERR_STREAM_DESTROYED") {
        console.warn("[uncaughtException] swallowed socket error:", code, err && err.message ? err.message : "");
        return;
      }
      console.error("[uncaughtException]", err && err.stack ? err.stack : err);
      // 非 socket 类异常仍然让进程退出,避免半挂状态
      process.exit(1);
    });
    process.on("unhandledRejection", function (reason) {
      console.warn("[unhandledRejection]", reason && reason.stack ? reason.stack : reason);
    });
    var httpServer = app.listen(PORT, HOST, function () {
      console.log("产品经理工作台服务已启动");
      console.log("  运营客户列表 API v2：响应含 short_id（响应头 X-PM-Customers-Api: 2）");
      console.log("  本机访问: http://127.0.0.1:" + PORT + "/index.html");
      if (HOST === "0.0.0.0" || HOST === "::") {
        var lanIps = getLanIPv4Addresses();
        lanIps.forEach(function (ip) {
          console.log("  局域网访问: http://" + ip + ":" + PORT + "/index.html");
        });
        if (!lanIps.length) {
          console.log("  局域网访问: 未检测到可用 IPv4 地址（请确认已连 Wi-Fi/有线网）");
        }
        console.log(
          "  同网段设备请用上述「局域网访问」地址；若无法打开，请在 Windows 防火墙中放行 TCP " +
            PORT
        );
        resolvePublicServerOrigin(null)
          .then(function (pub) {
            console.log(
              "  企微通知「查看预览台」链接根地址: " +
                pub +
                " （可用环境变量 PM_PUBLIC_ORIGIN 或后台 public_server_origin 覆盖）"
            );
          })
          .catch(function () {});
      } else {
        console.log("  监听地址: " + HOST + "（仅本机或指定网卡，未对全网卡开放）");
      }
      console.log("  数据库: MySQL " + DB_HOST + ":" + DB_PORT + "/" + DB_NAME);
      console.log(
        "  原型相关 API: POST /api/prd/prototype-html | /api/prd/prototype-external | /api/prd/prototype-remove | POST|PUT /api/prd/prototype-annotation | GET /api/prd/prototype-pages | GET|POST|DELETE /api/prd/prototype-comments | POST /api/prd/requirement-doc-image | GET /api/prd/requirement-doc/download"
      );
      console.log(
        "  知识库 API: GET|POST /api/knowledge-bases | PUT|DELETE /api/knowledge-bases/:id | GET|POST /api/knowledge-bases/:id/files | GET .../download"
      );
      console.log(
        "  MCP API: GET|POST|DELETE /api/mcp/api-key | GET /api/mcp/setup-hints | GET /api/mcp/context"
      );
      console.log(
        "  AI API: POST /api/ai/chat (engine=claude_cli|llm_api) | GET|PUT|DELETE /api/ai/llm-settings"
      );
      console.log(
        "  管理端客户: PUT /api/admin/customers/:id（含 plan_tier）| PUT /api/admin/customers/:id/plan"
      );
      console.log(
        "  权限目录 API: GET /api/permissions/catalog | GET /api/admin/permissions/catalog"
      );
    });
    httpServer.on("error", function (err) {
      if (err && err.code === "EADDRINUSE") {
        console.error(
          "端口 " +
            PORT +
            " 已被占用：通常表示旧版工作台 node 仍在运行。请先结束占用该端口的进程后再执行 npm start；否则浏览器仍会请求到旧进程，新接口（例如 POST /api/prd/prototype-remove）会持续返回「接口不存在」。"
        );
        process.exit(1);
        return;
      }
      console.error(err);
      process.exit(1);
    });
  } catch (e) {
    console.error("无法连接 MySQL:", e && e.message ? e.message : e);
    process.exit(1);
  }
})();
