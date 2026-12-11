"use strict";

var PERMISSION_VERSION = 1;

/** 子账号不可被授予的权限 */
var BLOCKED_FOR_SUB = ["mcp.integration.manage"];

var LEAF_PERMISSIONS = [
  "dashboard.home.view",
  "docs.product_line.view",
  "docs.product_line.create",
  "docs.product_line.edit",
  "docs.product_line.delete",
  "docs.iteration.view",
  "docs.iteration.create",
  "docs.iteration.edit",
  "docs.iteration.delete",
  "docs.document.view",
  "docs.document.create",
  "docs.document.edit",
  "docs.document.delete",
  "prd.requirement_doc.view",
  "prd.requirement_doc.source_view",
  "prd.requirement_doc.download",
  "prd.requirement_doc.edit",
  "prd.requirement_doc.revisions.view",
  "prd.requirement_doc.revisions.milestone",
  "prd.requirement_doc.revisions.restore",
  "prd.requirement_doc.revisions.edit_note",
  "prd.prototype.page.view",
  "prd.prototype.page.create",
  "prd.prototype.page.delete",
  "prd.prototype.annotation.view",
  "prd.prototype.annotation.create",
  "prd.prototype.annotation.edit",
  "prd.prototype.annotation.delete",
  "prd.prototype.comment.view",
  "prd.prototype.comment.create",
  "prd.prototype.comment.reply",
  "prd.prototype.comment.delete_self",
  "prd.prototype.comment.delete_any",
  "prd.prototype.ai_assistant.chat",
  "prd.prototype.ai_assistant.edit",
  "prd.prototype.board.view",
  "prd.prototype.board.create",
  "prd.prototype.board.edit",
  "prd.prototype.board.delete",
  "prd.prototype.attachment.view",
  "prd.prototype.attachment.create",
  "prd.prototype.attachment.edit",
  "prd.prototype.attachment.delete",
  "prd.doc_subscriber.view",
  "prd.doc_subscriber.edit",
  "pool.item.view",
  "pool.item.create",
  "pool.item.edit",
  "pool.item.delete",
  "knowledge.base.view",
  "knowledge.base.create",
  "knowledge.base.edit",
  "knowledge.base.delete",
  "knowledge.file.view",
  "knowledge.file.create",
  "knowledge.file.delete",
  "mcp.integration.view",
  "settings.wechat.view",
  "settings.wechat.edit",
];

var LEAF_SET = {};
LEAF_PERMISSIONS.forEach(function (id) {
  LEAF_SET[id] = true;
});

/**
 * 历史权限 ID -> 等价新权限 ID 列表。
 * 用户邀请存量里 `prd.prototype.ai_assistant.use` 等价于同时拥有 `.chat` 和 `.edit`。
 */
var LEGACY_ALIASES = {
  "prd.prototype.ai_assistant.use": [
    "prd.prototype.ai_assistant.chat",
    "prd.prototype.ai_assistant.edit",
  ],
};

function expandLegacyAliases(list) {
  if (!Array.isArray(list)) return [];
  var out = [];
  list.forEach(function (id) {
    var s = String(id || "").trim();
    if (LEGACY_ALIASES[s]) {
      LEGACY_ALIASES[s].forEach(function (n) { out.push(n); });
    } else {
      out.push(s);
    }
  });
  return out;
}

function leaf(id, label) {
  return { id: id, label: label, isLeaf: true };
}

function group(id, label, children) {
  return { id: id, label: label, children: children };
}

var PERMISSION_TREE = [
  group("dashboard", "首页", [leaf("dashboard.home.view", "查看工作台首页")]),
  group("docs", "需求文档", [
    group("docs.product_line", "产品线", [
      leaf("docs.product_line.view", "查看"),
      leaf("docs.product_line.create", "新建"),
      leaf("docs.product_line.edit", "编辑"),
      leaf("docs.product_line.delete", "删除"),
    ]),
    group("docs.iteration", "迭代", [
      leaf("docs.iteration.view", "查看"),
      leaf("docs.iteration.create", "新建"),
      leaf("docs.iteration.edit", "编辑"),
      leaf("docs.iteration.delete", "删除"),
    ]),
    group("docs.document", "需求文档卡片", [
      leaf("docs.document.view", "查看"),
      leaf("docs.document.create", "新建"),
      leaf("docs.document.edit", "编辑"),
      leaf("docs.document.delete", "删除"),
    ]),
  ]),
  group("prd", "需求与原型", [
    group("prd.requirement_doc", "需求文档 Markdown", [
      leaf("prd.requirement_doc.view", "阅读(渲染预览)"),
      leaf("prd.requirement_doc.source_view", "查看原始 Markdown 源码"),
      leaf("prd.requirement_doc.download", "下载"),
      leaf("prd.requirement_doc.edit", "编辑保存"),
      leaf("prd.requirement_doc.revisions.view", "查看变更记录与差异"),
      leaf("prd.requirement_doc.revisions.milestone", "创建里程碑快照"),
      leaf("prd.requirement_doc.revisions.restore", "回滚到历史版本"),
      leaf("prd.requirement_doc.revisions.edit_note", "编辑快照版本说明"),
    ]),
    group("prd.prototype", "原型预览台", [
      group("prd.prototype.page", "原型页面", [
        leaf("prd.prototype.page.view", "查看"),
        leaf("prd.prototype.page.create", "上传/添加链接"),
        leaf("prd.prototype.page.delete", "移除页面"),
      ]),
      group("prd.prototype.annotation", "批注", [
        leaf("prd.prototype.annotation.view", "查看"),
        leaf("prd.prototype.annotation.create", "新建"),
        leaf("prd.prototype.annotation.edit", "编辑"),
        leaf("prd.prototype.annotation.delete", "删除"),
      ]),
      group("prd.prototype.comment", "评论", [
        leaf("prd.prototype.comment.view", "查看"),
        leaf("prd.prototype.comment.create", "发表主帖"),
        leaf("prd.prototype.comment.reply", "回复他人"),
        leaf("prd.prototype.comment.delete_self", "删除自己的评论"),
        leaf("prd.prototype.comment.delete_any", "删除任何人的评论"),
      ]),
      group("prd.prototype.ai_assistant", "AI 助手", [
        leaf("prd.prototype.ai_assistant.chat", "对话（只读，禁止改 PRD/原型）"),
        leaf("prd.prototype.ai_assistant.edit", "允许 AI 修改 PRD 和原型"),
      ]),
      group("prd.prototype.board", "画板", [
        leaf("prd.prototype.board.view", "查看"),
        leaf("prd.prototype.board.create", "新建"),
        leaf("prd.prototype.board.edit", "编辑"),
        leaf("prd.prototype.board.delete", "删除"),
      ]),
      group("prd.prototype.attachment", "附件", [
        leaf("prd.prototype.attachment.view", "查看/下载"),
        leaf("prd.prototype.attachment.create", "上传文件/添加链接"),
        leaf("prd.prototype.attachment.edit", "编辑名称/链接"),
        leaf("prd.prototype.attachment.delete", "删除"),
      ]),
    ]),
    group("prd.doc_subscriber", "文档订阅", [
      leaf("prd.doc_subscriber.view", "查看"),
      leaf("prd.doc_subscriber.edit", "管理"),
    ]),
  ]),
  group("pool", "需求池", [
    group("pool.item", "需求池条目", [
      leaf("pool.item.view", "查看"),
      leaf("pool.item.create", "新建"),
      leaf("pool.item.edit", "编辑"),
      leaf("pool.item.delete", "删除"),
    ]),
  ]),
  group("knowledge", "知识库", [
    group("knowledge.base", "知识库", [
      leaf("knowledge.base.view", "查看"),
      leaf("knowledge.base.create", "新建"),
      leaf("knowledge.base.edit", "编辑"),
      leaf("knowledge.base.delete", "删除"),
    ]),
    group("knowledge.file", "文件", [
      leaf("knowledge.file.view", "查看/下载"),
      leaf("knowledge.file.create", "上传"),
      leaf("knowledge.file.delete", "删除"),
    ]),
  ]),
  group("mcp", "MCP 集成", [leaf("mcp.integration.view", "查看配置说明与 Key 状态")]),
  group("settings", "租户设置", [
    group("settings.wechat", "企微通知", [
      leaf("settings.wechat.view", "查看"),
      leaf("settings.wechat.edit", "编辑"),
    ]),
  ]),
];

var READONLY_ACTIONS = [".view", ".source_view", ".download"];

function isReadonlyAction(id) {
  return READONLY_ACTIONS.some(function (suffix) {
    return id.endsWith(suffix);
  });
}

var PRESET_TEMPLATES = {
  viewer: {
    label: "只读协作者",
    description: "全部查看权限，不可修改",
    granted: LEAF_PERMISSIONS.filter(isReadonlyAction),
  },
  editor: {
    label: "产品编辑",
    description: "文档、PRD、原型、需求池可查看与编辑；可回复评论、删自己评论；不可删他人/批注/页面",
    granted: LEAF_PERMISSIONS.filter(function (id) {
      if (isReadonlyAction(id)) return true;
      if (id.startsWith("prd.prototype.attachment.")) return false; // 附件增删改仅主账号/管理员，子账号预设默认不授予
      if (id.startsWith("settings.")) return false;
      if (id.startsWith("knowledge.")) return false;
      if (id.startsWith("mcp.")) return true;
      if (id === "prd.prototype.ai_assistant.chat") return true;
      if (id === "prd.prototype.ai_assistant.edit") return true;
      if (id.startsWith("prd.prototype.board.")) return true;
      if (id === "prd.prototype.comment.reply") return true;
      if (id === "prd.prototype.comment.delete_self") return true;
      if (id === "prd.prototype.comment.delete_any") return false;
      if (id === "prd.prototype.annotation.delete") return false;
      if (id.endsWith(".delete")) return false;
      if (id.endsWith(".create") || id.endsWith(".edit")) return true;
      return false;
    }),
  },
  full: {
    label: "全功能协作者",
    description: "除 MCP Key 管理外全部权限",
    granted: LEAF_PERMISSIONS.slice(),
  },
};

function viewPermForResource(permId) {
  var parts = String(permId || "").split(".");
  if (parts.length < 2) return "";
  var action = parts[parts.length - 1];
  if (action === "view") return permId;
  parts[parts.length - 1] = "view";
  return parts.join(".");
}

var WRITE_ACTION_SUFFIXES = [
  ".create",
  ".edit",
  ".delete",
  ".reply",
  ".delete_self",
  ".delete_any",
];

function isWriteAction(id) {
  return WRITE_ACTION_SUFFIXES.some(function (suffix) {
    return id.endsWith(suffix);
  });
}

function normalizeGranted(granted) {
  var list = expandLegacyAliases(Array.isArray(granted) ? granted : []);
  var out = {};
  list.forEach(function (id) {
    var s = String(id || "").trim();
    if (LEAF_SET[s]) out[s] = true;
  });
  Object.keys(out).forEach(function (id) {
    if (isWriteAction(id)) {
      var v = viewPermForResource(id);
      if (v && LEAF_SET[v]) out[v] = true;
    }
  });
  return Object.keys(out).sort();
}

function sanitizeGrantedForSub(granted) {
  return normalizeGranted(granted).filter(function (id) {
    return BLOCKED_FOR_SUB.indexOf(id) < 0;
  });
}

function isValidLeaf(id) {
  return !!LEAF_SET[String(id || "").trim()];
}

function parsePermissionsPayload(raw) {
  if (!raw) return { version: PERMISSION_VERSION, granted: [] };
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch (e) {
      return { version: PERMISSION_VERSION, granted: [] };
    }
  }
  if (Array.isArray(raw)) {
    return { version: PERMISSION_VERSION, granted: normalizeGranted(raw) };
  }
  if (raw && typeof raw === "object") {
    return {
      version: raw.version || PERMISSION_VERSION,
      granted: normalizeGranted(raw.granted || []),
    };
  }
  return { version: PERMISSION_VERSION, granted: [] };
}

function hasGranted(grantedList, permId) {
  if (!permId) return false;
  var set = {};
  (grantedList || []).forEach(function (id) {
    set[id] = true;
  });
  return !!set[permId];
}

/** HTTP method + path -> required permission(s); first match wins */
var ROUTE_PERM_RULES = [
  { method: "GET", pattern: /^\/api\/workspace$/, perm: "docs.document.view", alt: ["docs.product_line.view", "docs.iteration.view", "dashboard.home.view"] },
  { method: "PUT", pattern: /^\/api\/workspace$/, perm: "__workspace_write__" },
  { method: "GET", pattern: /^\/api\/pool$/, perm: "pool.item.view" },
  { method: "PUT", pattern: /^\/api\/pool$/, perm: "__pool_write__" },
  { method: "POST", pattern: /^\/api\/prd\/requirement-doc-image$/, perm: "prd.requirement_doc.edit" },
  { method: "GET", pattern: /^\/api\/prd\/requirement-doc\/download$/, perm: "prd.requirement_doc.download" },
  { method: "PUT", pattern: /^\/api\/prd\/requirement-doc$/, perm: "prd.requirement_doc.edit" },
  { method: "POST", pattern: /^\/api\/prd\/revisions\/milestone$/, perm: "prd.requirement_doc.revisions.milestone" },
  { method: "POST", pattern: /^\/api\/prd\/revisions\/[^/]+\/restore$/, perm: "prd.requirement_doc.revisions.restore" },
  { method: "PUT", pattern: /^\/api\/prd\/revisions\/[^/]+\/note$/, perm: "prd.requirement_doc.revisions.edit_note" },
  { method: "GET", pattern: /^\/api\/prd\/revisions\/[^/]+$/, perm: "prd.requirement_doc.revisions.view" },
  { method: "GET", pattern: /^\/api\/prd\/revisions$/, perm: "prd.requirement_doc.revisions.view" },
  { method: "POST", pattern: /^\/api\/ai\/chat$/, perm: "prd.prototype.ai_assistant.chat", alt: ["prd.prototype.ai_assistant.edit"] },
  { method: "GET", pattern: /^\/api\/ai\/llm-settings$/, perm: "prd.prototype.ai_assistant.chat", alt: ["prd.prototype.ai_assistant.edit"] },
  { method: "PUT", pattern: /^\/api\/ai\/llm-settings$/, perm: "prd.prototype.ai_assistant.chat", alt: ["prd.prototype.ai_assistant.edit"] },
  { method: "DELETE", pattern: /^\/api\/ai\/llm-settings$/, perm: "prd.prototype.ai_assistant.chat", alt: ["prd.prototype.ai_assistant.edit"] },
  { method: "GET", pattern: /^\/api\/ai\/llm-models$/, perm: "prd.prototype.ai_assistant.chat", alt: ["prd.prototype.ai_assistant.edit"] },
  { method: "POST", pattern: /^\/api\/prd\/prototype-html$/, perm: "prd.prototype.page.create" },
  { method: "POST", pattern: /^\/api\/prd\/prototype-external$/, perm: "prd.prototype.page.create" },
  { method: "POST", pattern: /^\/api\/prd\/prototype-remove$/, perm: "prd.prototype.page.delete" },
  { method: "GET", pattern: /^\/api\/prd\/prototype-annotation/, perm: "prd.prototype.annotation.view" },
  { method: "PUT", pattern: /^\/api\/prd\/prototype-annotation$/, perm: "__annotation_write__" },
  { method: "POST", pattern: /^\/api\/prd\/prototype-annotation$/, perm: "__annotation_write__" },
  { method: "GET", pattern: /^\/api\/prd\/prototype-pages$/, perm: "prd.prototype.page.view" },
  { method: "GET", pattern: /^\/api\/prd\/prototype-comments$/, perm: "prd.prototype.comment.view" },
  { method: "GET", pattern: /^\/api\/prd\/comment-members$/, perm: "prd.prototype.comment.view", alt: ["prd.prototype.comment.create", "prd.prototype.comment.reply"] },
  { method: "POST", pattern: /^\/api\/prd\/prototype-comments$/, perm: "__comment_post__" },
  { method: "DELETE", pattern: /^\/api\/prd\/prototype-comments\//, perm: "__comment_delete__" },
  { method: "GET", pattern: /^\/api\/prd\/boards$/, perm: "prd.prototype.board.view" },
  { method: "GET", pattern: /^\/api\/prd\/board$/, perm: "prd.prototype.board.view" },
  { method: "PUT", pattern: /^\/api\/prd\/board$/, perm: "__board_write__" },
  { method: "DELETE", pattern: /^\/api\/prd\/board$/, perm: "prd.prototype.board.delete" },
  { method: "GET", pattern: /^\/api\/prd\/doc-subscribers$/, perm: "prd.doc_subscriber.view" },
  { method: "POST", pattern: /^\/api\/prd\/doc-subscribers$/, perm: "prd.doc_subscriber.edit" },
  { method: "DELETE", pattern: /^\/api\/prd\/doc-subscribers\//, perm: "prd.doc_subscriber.edit" },
  { method: "GET", pattern: /^\/api\/settings\/wechat$/, perm: "settings.wechat.view" },
  { method: "PUT", pattern: /^\/api\/settings\/wechat$/, perm: "settings.wechat.edit" },
  { method: "POST", pattern: /^\/api\/settings\/wechat-test$/, perm: "settings.wechat.edit" },
  { method: "GET", pattern: /^\/api\/knowledge-bases$/, perm: "knowledge.base.view" },
  { method: "POST", pattern: /^\/api\/knowledge-bases$/, perm: "knowledge.base.create" },
  { method: "PUT", pattern: /^\/api\/knowledge-bases\/[^/]+$/, perm: "knowledge.base.edit" },
  { method: "DELETE", pattern: /^\/api\/knowledge-bases\/[^/]+$/, perm: "knowledge.base.delete" },
  { method: "GET", pattern: /^\/api\/knowledge-bases\/[^/]+\/files$/, perm: "knowledge.file.view" },
  { method: "POST", pattern: /^\/api\/knowledge-bases\/[^/]+\/files$/, perm: "knowledge.file.create" },
  { method: "DELETE", pattern: /^\/api\/knowledge-bases\/[^/]+\/files\//, perm: "knowledge.file.delete" },
  { method: "GET", pattern: /^\/api\/knowledge-bases\/[^/]+\/files\/[^/]+\/download$/, perm: "knowledge.file.view" },
  { method: "GET", pattern: /^\/api\/mcp\/api-key$/, perm: "mcp.integration.view" },
  { method: "GET", pattern: /^\/api\/mcp\/setup-hints$/, perm: "mcp.integration.view" },
  { method: "POST", pattern: /^\/api\/mcp\/api-key$/, perm: "mcp.integration.manage" },
  { method: "DELETE", pattern: /^\/api\/mcp\/api-key$/, perm: "mcp.integration.manage" },
];

var WORKSPACE_WRITE_PERMS = [
  "docs.product_line.create",
  "docs.product_line.edit",
  "docs.product_line.delete",
  "docs.iteration.create",
  "docs.iteration.edit",
  "docs.iteration.delete",
  "docs.document.create",
  "docs.document.edit",
  "docs.document.delete",
];

var POOL_WRITE_PERMS = ["pool.item.create", "pool.item.edit", "pool.item.delete"];

var ANNOTATION_WRITE_PERMS = [
  "prd.prototype.annotation.create",
  "prd.prototype.annotation.edit",
  "prd.prototype.annotation.delete",
];

var COMMENT_POST_PERMS = [
  "prd.prototype.comment.create",
  "prd.prototype.comment.reply",
];

var COMMENT_DELETE_PERMS = [
  "prd.prototype.comment.delete_self",
  "prd.prototype.comment.delete_any",
];

var BOARD_WRITE_PERMS = [
  "prd.prototype.board.create",
  "prd.prototype.board.edit",
];

function matchRouteRule(method, path) {
  var m = String(method || "GET").toUpperCase();
  var p = String(path || "").split("?")[0];
  for (var i = 0; i < ROUTE_PERM_RULES.length; i++) {
    var rule = ROUTE_PERM_RULES[i];
    if (rule.method === m && rule.pattern.test(p)) return rule;
  }
  return null;
}

function checkRoutePermission(grantedList, method, path) {
  var rule = matchRouteRule(method, path);
  if (!rule) return { allowed: true };
  if (rule.perm === "__workspace_write__") {
    var ok = WORKSPACE_WRITE_PERMS.some(function (p) {
      return hasGranted(grantedList, p);
    });
    return ok ? { allowed: true } : { allowed: false, perm: "docs.document.edit", message: "无工作区写入权限" };
  }
  if (rule.perm === "__pool_write__") {
    var okPool = POOL_WRITE_PERMS.some(function (p) {
      return hasGranted(grantedList, p);
    });
    var needCreate = hasGranted(grantedList, "pool.item.create");
    var needEdit = hasGranted(grantedList, "pool.item.edit");
    var needDel = hasGranted(grantedList, "pool.item.delete");
    if (okPool || needCreate || needEdit || needDel) return { allowed: true };
    return { allowed: false, perm: "pool.item.edit", message: "无需求池写入权限" };
  }
  if (rule.perm === "__annotation_write__") {
    var okAnn = ANNOTATION_WRITE_PERMS.some(function (p) {
      return hasGranted(grantedList, p);
    });
    return okAnn ? { allowed: true } : { allowed: false, perm: "prd.prototype.annotation.edit", message: "无批注写入权限" };
  }
  if (rule.perm === "__comment_post__") {
    var okPost = COMMENT_POST_PERMS.some(function (p) {
      return hasGranted(grantedList, p);
    });
    return okPost ? { allowed: true } : { allowed: false, perm: "prd.prototype.comment.create", message: "无评论发布权限" };
  }
  if (rule.perm === "__comment_delete__") {
    var okDel = COMMENT_DELETE_PERMS.some(function (p) {
      return hasGranted(grantedList, p);
    });
    return okDel ? { allowed: true } : { allowed: false, perm: "prd.prototype.comment.delete_any", message: "无评论删除权限" };
  }
  if (rule.perm === "__board_write__") {
    var okBd = BOARD_WRITE_PERMS.some(function (p) {
      return hasGranted(grantedList, p);
    });
    return okBd ? { allowed: true } : { allowed: false, perm: "prd.prototype.board.edit", message: "无画板写入权限" };
  }
  if (rule.alt && Array.isArray(rule.alt)) {
    var any = rule.alt.some(function (p) {
      return hasGranted(grantedList, p);
    });
    if (any || hasGranted(grantedList, rule.perm)) return { allowed: true };
    return { allowed: false, perm: rule.perm, message: "无访问权限" };
  }
  if (hasGranted(grantedList, rule.perm)) return { allowed: true };
  return { allowed: false, perm: rule.perm, message: "无访问权限: " + rule.perm };
}

function indexById(list) {
  var m = {};
  (list || []).forEach(function (row) {
    if (row && row.id) m[String(row.id)] = row;
  });
  return m;
}

function shallowChanged(a, b, keys) {
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (String(a[k] != null ? a[k] : "") !== String(b[k] != null ? b[k] : "")) return true;
  }
  return false;
}

/** P4：对比 workspace 变更所需权限 */
function checkWorkspaceWrite(grantedList, oldBody, newBody) {
  var needed = {};
  function need(p) {
    needed[p] = true;
  }
  var oPl = indexById(oldBody && oldBody.productLines);
  var nPl = indexById(newBody && newBody.productLines);
  Object.keys(nPl).forEach(function (id) {
    if (!oPl[id]) need("docs.product_line.create");
    else if (shallowChanged(oPl[id], nPl[id], ["name", "code", "sort_value"])) need("docs.product_line.edit");
  });
  Object.keys(oPl).forEach(function (id) {
    if (!nPl[id]) need("docs.product_line.delete");
  });

  var oIt = indexById(oldBody && oldBody.iterations);
  var nIt = indexById(newBody && newBody.iterations);
  Object.keys(nIt).forEach(function (id) {
    if (!oIt[id]) need("docs.iteration.create");
    else if (shallowChanged(oIt[id], nIt[id], ["name", "note", "sort_value"])) need("docs.iteration.edit");
  });
  Object.keys(oIt).forEach(function (id) {
    if (!nIt[id]) need("docs.iteration.delete");
  });

  var oDoc = indexById(oldBody && oldBody.documents);
  var nDoc = indexById(newBody && newBody.documents);
  Object.keys(nDoc).forEach(function (id) {
    if (!oDoc[id]) need("docs.document.create");
    else if (
      shallowChanged(nDoc[id], oDoc[id], [
        "title",
        "body_md",
        "status",
        "iteration_id",
        "product_line_id",
        "product_line_ids",
        "pool_item_id",
        "pool_item_ids",
      ])
    ) {
      need("docs.document.edit");
    }
  });
  Object.keys(oDoc).forEach(function (id) {
    if (!nDoc[id]) need("docs.document.delete");
  });

  var missing = Object.keys(needed).filter(function (p) {
    return !hasGranted(grantedList, p);
  });
  return {
    allowed: missing.length === 0,
    missing: missing,
    message: missing.length ? "缺少权限: " + missing.join(", ") : "",
  };
}

function checkPoolWrite(grantedList, oldItems, newItems) {
  var needed = {};
  function need(p) {
    needed[p] = true;
  }
  var o = indexById(oldItems);
  var n = indexById(newItems);
  Object.keys(n).forEach(function (id) {
    if (!o[id]) need("pool.item.create");
    else if (shallowChanged(o[id], n[id], ["status", "summary", "detail", "priority", "remark"])) need("pool.item.edit");
  });
  Object.keys(o).forEach(function (id) {
    if (!n[id]) need("pool.item.delete");
  });
  var missing = Object.keys(needed).filter(function (p) {
    return !hasGranted(grantedList, p);
  });
  return {
    allowed: missing.length === 0,
    missing: missing,
    message: missing.length ? "缺少权限: " + missing.join(", ") : "",
  };
}

function validatePermissionsInput(raw) {
  var parsed = parsePermissionsPayload(raw);
  var granted = sanitizeGrantedForSub(parsed.granted);
  var invalid = (Array.isArray(parsed.granted) ? parsed.granted : []).filter(function (id) {
    return !isValidLeaf(id);
  });
  if (invalid.length) {
    return { ok: false, error: "存在无效权限: " + invalid.join(", ") };
  }
  return { ok: true, permissions: { version: PERMISSION_VERSION, granted: granted } };
}

module.exports = {
  PERMISSION_VERSION: PERMISSION_VERSION,
  PERMISSION_TREE: PERMISSION_TREE,
  LEAF_PERMISSIONS: LEAF_PERMISSIONS,
  LEAF_SET: LEAF_SET,
  BLOCKED_FOR_SUB: BLOCKED_FOR_SUB,
  PRESET_TEMPLATES: PRESET_TEMPLATES,
  normalizeGranted: normalizeGranted,
  sanitizeGrantedForSub: sanitizeGrantedForSub,
  isValidLeaf: isValidLeaf,
  parsePermissionsPayload: parsePermissionsPayload,
  hasGranted: hasGranted,
  matchRouteRule: matchRouteRule,
  checkRoutePermission: checkRoutePermission,
  WORKSPACE_WRITE_PERMS: WORKSPACE_WRITE_PERMS,
  viewPermForResource: viewPermForResource,
  checkWorkspaceWrite: checkWorkspaceWrite,
  checkPoolWrite: checkPoolWrite,
  validatePermissionsInput: validatePermissionsInput,
};
