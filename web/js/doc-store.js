(function (global) {
  var STORAGE_KEY = "pm_doc_workspace_v1";
  var _cache = null;
  var _readyPromise = null;
  var _offline = false;
  var _readonlyCtx = resolveReadonlyContext();

  function isTruthyFlag(v) {
    var s = String(v == null ? "" : v).trim().toLowerCase();
    return s === "1" || s === "true" || s === "yes" || s === "on";
  }

  function resolveReadonlyContext() {
    if (global.PM_SHARE_CONTEXT && typeof global.PM_SHARE_CONTEXT === "object") {
      return {
        enabled: !!global.PM_SHARE_CONTEXT.enabled,
        token: String(global.PM_SHARE_CONTEXT.token || ""),
      };
    }
    var enabled = false;
    var token = "";
    try {
      if (global.location && typeof global.location.search === "string") {
        var sp = new URLSearchParams(global.location.search);
        enabled = isTruthyFlag(sp.get("readonly"));
        token = String(sp.get("roToken") || "").trim();
        if (token) enabled = true;
      }
    } catch (e) {}
    var ctx = { enabled: enabled, token: token };
    global.PM_SHARE_CONTEXT = ctx;
    return ctx;
  }

  function hasQueryKey(url, key) {
    return new RegExp("([?&])" + key + "=").test(String(url || ""));
  }

  function appendReadonlyParams(url) {
    var out = String(url || "");
    if (!_readonlyCtx.enabled) return out;
    var parts = [];
    if (!hasQueryKey(out, "readonly")) parts.push("readonly=1");
    if (_readonlyCtx.token && !hasQueryKey(out, "roToken")) {
      parts.push("roToken=" + encodeURIComponent(_readonlyCtx.token));
    }
    if (!parts.length) return out;
    return out + (out.indexOf("?") >= 0 ? "&" : "?") + parts.join("&");
  }

  function readonlyError() {
    return new Error("当前为只读分享模式，已禁用写入操作。");
  }

  function uuid() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return global.crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function isoNow() {
    return new Date().toISOString();
  }

  function apiPath(p) {
    var base =
      typeof global.PM_API_BASE !== "undefined" && global.PM_API_BASE != null
        ? String(global.PM_API_BASE).replace(/\/$/, "")
        : "";
    return appendReadonlyParams(base + p);
  }

  function coerceSortValue(x) {
    var v = parseInt(x.sort_value, 10);
    x.sort_value = isNaN(v) ? 0 : v;
  }

  /** 修复历史脏数据：旧前端曾把顺序值误写进产品线 code */
  function recoverProductLineSortValueFromNumericCode(arr) {
    arr.forEach(function (x) {
      var code = String(x.code == null ? "" : x.code).trim();
      var sv = parseInt(x.sort_value, 10);
      if (/^-?\d+$/.test(code) && (!Object.prototype.hasOwnProperty.call(x, "sort_value") || isNaN(sv) || sv === 0)) {
        x.sort_value = parseInt(code, 10);
        x.code = "";
      }
    });
  }

  /** 旧数据无 sort_value 字段时，由 sort_index 迁移；否则顺序值相同由创建时间决定 */
  function migrateLegacySortValue(arr) {
    var need = arr.some(function (x) {
      return !Object.prototype.hasOwnProperty.call(x, "sort_value");
    });
    if (!need) return;
    var keys = {};
    arr.forEach(function (x) {
      keys[String(parseInt(x.sort_index, 10) || 0)] = 1;
    });
    if (Object.keys(keys).length <= 1) {
      arr.forEach(function (x) {
        x.sort_value = 0;
      });
      return;
    }
    var sorted = arr.slice().sort(function (a, b) {
      return (
        (parseInt(a.sort_index, 10) || 0) - (parseInt(b.sort_index, 10) || 0) ||
        new Date(a.created_at || 0) - new Date(b.created_at || 0)
      );
    });
    var n = sorted.length;
    sorted.forEach(function (x, i) {
      x.sort_value = (n - i) * 10;
    });
  }

  /** 顺序值越大越靠前；相同则创建时间越晚越靠前 */
  function sortBySortValue(arr) {
    migrateLegacySortValue(arr);
    arr.forEach(coerceSortValue);
    arr.sort(function (a, b) {
      if (b.sort_value !== a.sort_value) return b.sort_value - a.sort_value;
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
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

  function documentHasProductLine(doc, productLineId) {
    return normalizeProductLineIds(doc && doc.product_line_ids, doc && doc.product_line_id).indexOf(productLineId) !== -1;
  }

  function normalizeState(parsed) {
    if (!parsed.productLines) parsed.productLines = [];
    if (!parsed.iterations) parsed.iterations = [];
    if (!parsed.documents) parsed.documents = [];
    if (!parsed.settings) parsed.settings = { current_iteration_id: null };
    parsed.documents.forEach(function (d) {
      if (d.status == null || String(d.status).trim() === "") d.status = "草稿";
      if (d.pool_item_id == null) d.pool_item_id = "";
      d.pool_item_ids = normalizePoolItemIds(d.pool_item_ids, d.pool_item_id);
      d.pool_item_id = d.pool_item_ids[0] || d.pool_item_id || "";
      d.product_line_ids = normalizeProductLineIds(d.product_line_ids, d.product_line_id);
      d.product_line_id = d.product_line_ids[0] || d.product_line_id || "";
    });
    recoverProductLineSortValueFromNumericCode(parsed.productLines);
    sortBySortValue(parsed.productLines);
    sortBySortValue(parsed.iterations);
    parsed.productLines.forEach(function (pl) {
      var v = parseInt(pl.sort_value, 10);
      pl.sort_value = isNaN(v) ? 0 : v;
    });
    parsed.iterations.forEach(function (it) {
      var v = parseInt(it.sort_value, 10);
      it.sort_value = isNaN(v) ? 0 : v;
    });
    return parsed;
  }

  function defaultState() {
    var lineId = uuid();
    var iterId = uuid();
    return {
      productLines: [{ id: lineId, name: "默认产品线", code: "default", created_at: isoNow(), sort_value: 0 }],
      iterations: [{ id: iterId, name: "示例迭代", note: "", created_at: isoNow(), sort_value: 0 }],
      documents: [],
      settings: { current_iteration_id: iterId },
    };
  }

  function loadFromLocalStorage() {
    var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultState();
    }
    try {
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      return defaultState();
    }
  }

  function saveToLocalStorage(state) {
    if (!global.localStorage) return;
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function fetchWorkspace() {
    return fetch(apiPath("/api/workspace"), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function putWorkspace(state) {
    if (_readonlyCtx.enabled) return Promise.reject(readonlyError());
    return fetch(apiPath("/api/workspace"), {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(state),
    }).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (t) {
          throw new Error(t || "HTTP " + r.status);
        });
      }
      return r.json();
    });
  }

  /** 若服务端尚无文档且本机 localStorage 有旧数据，则一次性写回服务端 */
  function maybeMigrateLocalToServer(serverData) {
    if (_readonlyCtx.enabled) return Promise.resolve(serverData);
    var docs = serverData.documents || [];
    if (docs.length > 0) return Promise.resolve(serverData);
    if (!global.localStorage) return Promise.resolve(serverData);
    var raw = global.localStorage.getItem(STORAGE_KEY);
    if (!raw) return Promise.resolve(serverData);
    try {
      var local = normalizeState(JSON.parse(raw));
      if (!local.documents || local.documents.length === 0) return Promise.resolve(serverData);
      return putWorkspace(local);
    } catch (e) {
      return Promise.resolve(serverData);
    }
  }

  function ready() {
    if (_readyPromise) return _readyPromise;
    _readyPromise = fetchWorkspace()
      .then(normalizeState)
      .then(maybeMigrateLocalToServer)
      .then(function (data) {
        _cache = normalizeState(data);
        _offline = false;
      })
      .catch(function () {
        _cache = loadFromLocalStorage();
        _offline = true;
      });
    return _readyPromise;
  }

  function isOffline() {
    return !!_offline;
  }

  function loadState() {
    if (!_cache) {
      throw new Error("DocStore 尚未就绪：请先调用 DocStore.ready()");
    }
    return _cache;
  }

  function persist() {
    if (_readonlyCtx.enabled) return Promise.reject(readonlyError());
    if (_offline) {
      saveToLocalStorage(_cache);
      return Promise.resolve();
    }
    return putWorkspace(_cache).then(function (data) {
      _cache = normalizeState(data);
    });
  }

  function getProductLine(state, id) {
    return state.productLines.find(function (x) {
      return x.id === id;
    });
  }

  function getIteration(state, id) {
    return state.iterations.find(function (x) {
      return x.id === id;
    });
  }

  function getDocument(state, id) {
    return state.documents.find(function (x) {
      return x.id === id;
    });
  }

  function addProductLine(state, name, code, sortValueInput) {
    var sv = parseInt(sortValueInput, 10);
    if (isNaN(sv)) sv = 0;
    var pl = {
      id: uuid(),
      name: (name || "").trim() || "未命名产品线",
      code: ((code || "").trim() || "line-" + uuid().slice(0, 8)).replace(/\s+/g, "-"),
      created_at: isoNow(),
      sort_value: sv,
    };
    state.productLines.push(pl);
    sortBySortValue(state.productLines);
    return persist().then(function () {
      return pl;
    });
  }

  function addIteration(state, name, note, sortValueInput) {
    var sv = parseInt(sortValueInput, 10);
    if (isNaN(sv)) sv = 0;
    var it = {
      id: uuid(),
      name: (name || "").trim() || "未命名迭代",
      note: (note || "").trim(),
      created_at: isoNow(),
      sort_value: sv,
    };
    state.iterations.push(it);
    sortBySortValue(state.iterations);
    return persist().then(function () {
      return it;
    });
  }

  function patchHas(patch, key) {
    return patch != null && Object.prototype.hasOwnProperty.call(patch, key);
  }

  function updateProductLine(state, id, patch) {
    var pl = getProductLine(state, id);
    if (!pl) return Promise.resolve(null);
    if (patchHas(patch, "sort_value")) {
      var vs = parseInt(patch.sort_value, 10);
      pl.sort_value = isNaN(vs) ? 0 : vs;
    }
    if (patchHas(patch, "name")) {
      pl.name = (patch.name || "").trim() || pl.name;
    }
    if (patchHas(patch, "code")) {
      pl.code = String(patch.code == null ? "" : patch.code)
        .trim()
        .replace(/\s+/g, "-");
    }
    sortBySortValue(state.productLines);
    return persist().then(function () {
      return pl;
    });
  }

  function deleteProductLine(state, id) {
    if (state.productLines.length <= 1) {
      return Promise.reject(new Error("至少保留一条产品线。"));
    }
    var used = state.documents.some(function (d) {
      return documentHasProductLine(d, id);
    });
    if (used) {
      return Promise.reject(new Error("该产品线下还有文档，请先在编辑页调整文档所属产品线或删除文档。"));
    }
    var idx = state.productLines.findIndex(function (p) {
      return p.id === id;
    });
    if (idx === -1) return Promise.resolve(false);
    state.productLines.splice(idx, 1);
    sortBySortValue(state.productLines);
    return persist().then(function () {
      return true;
    });
  }

  function updateIteration(state, id, patch) {
    var it = getIteration(state, id);
    if (!it) return Promise.resolve(null);
    if (patchHas(patch, "sort_value")) {
      var vs = parseInt(patch.sort_value, 10);
      it.sort_value = isNaN(vs) ? 0 : vs;
    }
    if (patchHas(patch, "name")) {
      it.name = (patch.name || "").trim() || it.name;
    }
    if (patchHas(patch, "note")) {
      it.note = String(patch.note == null ? "" : patch.note).trim();
    }
    sortBySortValue(state.iterations);
    return persist().then(function () {
      return it;
    });
  }

  function deleteIteration(state, id) {
    if (state.iterations.length <= 1) {
      return Promise.reject(new Error("至少保留一个迭代。"));
    }
    var used = state.documents.some(function (d) {
      return d.iteration_id === id;
    });
    if (used) {
      return Promise.reject(new Error("该迭代下还有文档，请先在编辑页调整文档所属迭代或删除文档。"));
    }
    var idx = state.iterations.findIndex(function (x) {
      return x.id === id;
    });
    if (idx === -1) return Promise.resolve(false);
    state.iterations.splice(idx, 1);
    sortBySortValue(state.iterations);
    if (state.settings.current_iteration_id === id) {
      state.settings.current_iteration_id = state.iterations[0] ? state.iterations[0].id : null;
    }
    return persist().then(function () {
      return true;
    });
  }

  function setCurrentIteration(state, iterationId) {
    if (!getIteration(state, iterationId)) return Promise.resolve();
    state.settings.current_iteration_id = iterationId;
    return persist();
  }

  function listDocumentsForIteration(state, iterationId) {
    return state.documents.filter(function (d) {
      return d.iteration_id === iterationId;
    });
  }

  function groupDocumentsByProductLine(state, iterationId) {
    var lineIds = state.productLines.map(function (pl) {
      return pl.id;
    });
    var groups = state.productLines.map(function (pl) {
      var docs = state.documents.filter(function (d) {
        return d.iteration_id === iterationId && documentHasProductLine(d, pl.id);
      });
      docs.sort(function (a, b) {
        return (a.title || "").localeCompare(b.title || "", "zh");
      });
      return { line: pl, documents: docs };
    });
    var orphans = state.documents.filter(function (d) {
      var ids = normalizeProductLineIds(d.product_line_ids, d.product_line_id);
      return (
        d.iteration_id === iterationId &&
        ids.every(function (id) {
          return lineIds.indexOf(id) === -1;
        })
      );
    });
    if (orphans.length) {
      groups.push({
        line: { id: "_orphan", name: "（未匹配产品线）", code: "" },
        documents: orphans,
      });
    }
    return groups;
  }

  function normalizeDocStatus(s) {
    var t = (s == null ? "" : String(s)).trim();
    return t || "草稿";
  }

  /** 需求池条目 id -> { docId, title }（不含 excludeDocId 对应文档） */
  function collectPoolItemUsage(documents, excludeDocId) {
    var usage = {};
    (documents || []).forEach(function (doc) {
      if (excludeDocId && String(doc.id) === String(excludeDocId)) return;
      normalizePoolItemIds(doc.pool_item_ids, doc.pool_item_id).forEach(function (pid) {
        if (!usage[pid]) {
          usage[pid] = {
            docId: doc.id,
            title: (doc.title || "").trim() || "未命名需求文档",
          };
        }
      });
    });
    return usage;
  }

  function findPoolLinkConflicts(documents, poolIds, excludeDocId) {
    var usage = collectPoolItemUsage(documents, excludeDocId);
    var conflicts = [];
    normalizePoolItemIds(poolIds, null).forEach(function (pid) {
      if (usage[pid]) conflicts.push({ poolId: pid, docTitle: usage[pid].title });
    });
    return conflicts;
  }

  function poolLinkConflictMessage(conflicts) {
    if (!conflicts.length) return "";
    return (
      "以下需求池条目已被其他需求文档关联，无法重复关联：" +
      conflicts
        .map(function (c) {
          return "「" + c.docTitle + "」";
        })
        .join("、")
    );
  }

  function createDocument(state, iterationId, productLineIds, title, bodyMd, status, poolItemIds) {
    var it = getIteration(state, iterationId);
    var lineIds = normalizeProductLineIds(productLineIds, null).filter(function (id) {
      return !!getProductLine(state, id);
    });
    if (!it || !lineIds.length) return Promise.resolve(null);
    var poolIds = normalizePoolItemIds(poolItemIds, null);
    var poolConflicts = findPoolLinkConflicts(state.documents, poolIds, null);
    if (poolConflicts.length) {
      return Promise.reject(new Error(poolLinkConflictMessage(poolConflicts)));
    }
    var doc = {
      id: uuid(),
      iteration_id: iterationId,
      product_line_id: lineIds[0],
      product_line_ids: lineIds,
      title: (title || "").trim() || "未命名需求文档",
      body_md: bodyMd || "",
      status: normalizeDocStatus(status),
      pool_item_ids: poolIds,
      pool_item_id: poolIds[0] || "",
      updated_at: isoNow(),
    };
    state.documents.push(doc);
    return persist().then(function () {
      return doc;
    });
  }

  function updateDocument(state, id, patch) {
    var d = getDocument(state, id);
    if (!d) return Promise.resolve(null);
    if (patch.title != null) d.title = (patch.title || "").trim() || d.title;
    if (patch.body_md != null) d.body_md = patch.body_md;
    if (patch.product_line_ids != null) {
      var nextLineIds = normalizeProductLineIds(patch.product_line_ids, d.product_line_id).filter(function (id) {
        return !!getProductLine(state, id);
      });
      if (nextLineIds.length) {
        d.product_line_ids = nextLineIds;
        d.product_line_id = nextLineIds[0];
      }
    } else if (patch.product_line_id != null && getProductLine(state, patch.product_line_id)) {
      d.product_line_id = patch.product_line_id;
      d.product_line_ids = [patch.product_line_id];
    }
    if (patch.iteration_id != null && getIteration(state, patch.iteration_id)) {
      d.iteration_id = patch.iteration_id;
    }
    if (patch.status != null) {
      d.status = normalizeDocStatus(patch.status);
    }
    if (patch.pool_item_ids != null) {
      var nextPoolIds = normalizePoolItemIds(patch.pool_item_ids, d.pool_item_id);
      var poolConflicts = findPoolLinkConflicts(state.documents, nextPoolIds, id);
      if (poolConflicts.length) {
        return Promise.reject(new Error(poolLinkConflictMessage(poolConflicts)));
      }
      d.pool_item_ids = nextPoolIds;
      d.pool_item_id = nextPoolIds[0] || "";
    } else if (patch.pool_item_id != null) {
      var singlePool = String(patch.pool_item_id || "").trim();
      var singleConflicts = findPoolLinkConflicts(state.documents, singlePool ? [singlePool] : [], id);
      if (singleConflicts.length) {
        return Promise.reject(new Error(poolLinkConflictMessage(singleConflicts)));
      }
      d.pool_item_id = singlePool;
      d.pool_item_ids = singlePool ? [singlePool] : [];
    }
    d.updated_at = isoNow();
    return persist().then(function () {
      return d;
    });
  }

  function deleteDocument(state, id) {
    var idx = state.documents.findIndex(function (d) {
      return d.id === id;
    });
    if (idx === -1) return Promise.resolve(false);
    state.documents.splice(idx, 1);
    return persist().then(function () {
      return true;
    });
  }

  global.DocStore = {
    STORAGE_KEY: STORAGE_KEY,
    ready: ready,
    isOffline: isOffline,
    isReadonly: function () {
      return !!_readonlyCtx.enabled;
    },
    readonlyContext: function () {
      return { enabled: !!_readonlyCtx.enabled, token: String(_readonlyCtx.token || "") };
    },
    loadState: loadState,
    getProductLine: getProductLine,
    getIteration: getIteration,
    getDocument: getDocument,
    addProductLine: addProductLine,
    addIteration: addIteration,
    updateProductLine: updateProductLine,
    deleteProductLine: deleteProductLine,
    updateIteration: updateIteration,
    deleteIteration: deleteIteration,
    setCurrentIteration: setCurrentIteration,
    listDocumentsForIteration: listDocumentsForIteration,
    groupDocumentsByProductLine: groupDocumentsByProductLine,
    documentHasProductLine: documentHasProductLine,
    collectPoolItemUsage: collectPoolItemUsage,
    findPoolLinkConflicts: findPoolLinkConflicts,
    poolLinkConflictMessage: poolLinkConflictMessage,
    createDocument: createDocument,
    updateDocument: updateDocument,
    deleteDocument: deleteDocument,
  };
})(typeof window !== "undefined" ? window : this);
