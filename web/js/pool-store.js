(function (global) {
  var STORAGE_KEY = "pm_requirement_pool_v1";
  var _cache = null;
  var _readyPromise = null;
  var _offline = false;
  var _readonlyCtx = resolveReadonlyContext();

  var FIELDS = [
    { key: "status", label: "需求状态" },
    { key: "requester", label: "提出人" },
    { key: "business", label: "所属业务" },
    { key: "type", label: "需求类型" },
    { key: "summary", label: "需求名称" },
    { key: "detail", label: "需求详述" },
    { key: "submitted_at", label: "提出时间" },
    { key: "expected_launch_at", label: "期望上线时间" },
    { key: "customized", label: "是否定制" },
    { key: "mrd", label: "MRD" },
    { key: "value_note", label: "价值说明(重要)" },
    { key: "cost_estimate", label: "成本预估" },
    { key: "roi", label: "ROI" },
    { key: "priority", label: "优先级" },
    { key: "iteration_version", label: "迭代版本" },
    { key: "product_owner", label: "对接产品" },
    { key: "prd_done_at", label: "PRD完成时间" },
    { key: "launched_at", label: "上线时间" },
    { key: "internal_review", label: "是否内审" },
    { key: "prd_url", label: "PRD地址" },
    { key: "tapd_url", label: "TAPD地址" },
    { key: "ui_involved", label: "是否涉及UI" },
    { key: "extra_remark", label: "备注" },
  ];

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

  function clean(v) {
    return v == null ? "" : String(v);
  }

  function normalizeItem(raw) {
    var now = isoNow();
    var item = {
      id: raw && raw.id ? String(raw.id) : uuid(),
      created_at: clean(raw && raw.created_at) || now,
      updated_at: clean(raw && raw.updated_at) || now,
    };
    FIELDS.forEach(function (f) {
      item[f.key] = clean(raw && raw[f.key]);
    });
    return item;
  }

  function normalizeState(data) {
    var items = data && Array.isArray(data.items) ? data.items : [];
    items = items.map(normalizeItem);
    items.sort(function (a, b) {
      return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
    });
    return { items: items };
  }

  function loadFromLocalStorage() {
    var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { items: [] };
    try {
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      return { items: [] };
    }
  }

  function saveToLocalStorage(state) {
    if (!global.localStorage) return;
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function fetchPool() {
    return fetch(apiPath("/api/pool"), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function putPool(state) {
    if (_readonlyCtx.enabled) return Promise.reject(readonlyError());
    return fetch(apiPath("/api/pool"), {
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

  function maybeMigrateLocalToServer(serverData) {
    if (_readonlyCtx.enabled) return Promise.resolve(normalizeState(serverData));
    var serverState = normalizeState(serverData);
    if (serverState.items.length > 0 || !global.localStorage) return Promise.resolve(serverState);
    var local = loadFromLocalStorage();
    if (!local.items.length) return Promise.resolve(serverState);
    return putPool(local).then(normalizeState);
  }

  function ready() {
    if (_readyPromise) return _readyPromise;
    _readyPromise = fetchPool()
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

  function loadState() {
    if (!_cache) throw new Error("PoolStore 尚未就绪：请先调用 PoolStore.ready()");
    return _cache;
  }

  function isOffline() {
    return !!_offline;
  }

  function persist() {
    if (_readonlyCtx.enabled) return Promise.reject(readonlyError());
    _cache = normalizeState(_cache);
    if (_offline) {
      saveToLocalStorage(_cache);
      return Promise.resolve(_cache);
    }
    return putPool(_cache).then(function (data) {
      _cache = normalizeState(data);
      return _cache;
    });
  }

  function getItem(state, id) {
    return state.items.find(function (x) {
      return x.id === id;
    });
  }

  function createItem(state, patch) {
    var item = normalizeItem(patch || {});
    item.id = uuid();
    item.created_at = isoNow();
    item.updated_at = item.created_at;
    state.items.push(item);
    return persist().then(function () {
      return item;
    });
  }

  function updateItem(state, id, patch) {
    var item = getItem(state, id);
    if (!item) return Promise.resolve(null);
    FIELDS.forEach(function (f) {
      if (Object.prototype.hasOwnProperty.call(patch, f.key)) {
        item[f.key] = clean(patch[f.key]);
      }
    });
    item.updated_at = isoNow();
    return persist().then(function () {
      return item;
    });
  }

  function deleteItem(state, id) {
    var idx = state.items.findIndex(function (x) {
      return x.id === id;
    });
    if (idx === -1) return Promise.resolve(false);
    state.items.splice(idx, 1);
    return persist().then(function () {
      return true;
    });
  }

  global.PoolStore = {
    STORAGE_KEY: STORAGE_KEY,
    FIELDS: FIELDS,
    ready: ready,
    isOffline: isOffline,
    isReadonly: function () {
      return !!_readonlyCtx.enabled;
    },
    readonlyContext: function () {
      return { enabled: !!_readonlyCtx.enabled, token: String(_readonlyCtx.token || "") };
    },
    loadState: loadState,
    getItem: getItem,
    createItem: createItem,
    updateItem: updateItem,
    deleteItem: deleteItem,
  };
})(typeof window !== "undefined" ? window : this);
