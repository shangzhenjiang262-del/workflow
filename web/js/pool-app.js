(function () {
  var state = null;
  var docState = { productLines: [], iterations: [] };
  var readonlyMode = !!(window.PoolStore && PoolStore.isReadonly && PoolStore.isReadonly());
  var filters = {
    keyword: "",
    status: "",
    business: "",
    priority: "",
    iteration_version: "",
  };

  var TEXTAREA_FIELDS = {
    detail: true,
    value_note: true,
    extra_remark: true,
  };

  var WIDE_FIELDS = {
    summary: true,
    detail: true,
    value_note: true,
    prd_url: true,
    tapd_url: true,
    extra_remark: true,
  };

  var STATUS_OPTIONS = ["规划中", "设计中", "设计完成", "待排期", "研发中", "已上线"];
  var TYPE_OPTIONS = ["增加营收", "降本增效", "合法合规", "规避风险", "其他"];
  var YES_NO_OPTIONS = ["是", "否"];
  var PRIORITY_OPTIONS = ["P0", "P1", "P2", "P3"];
  var DATE_FIELDS = {
    submitted_at: true,
    expected_launch_at: true,
  };

  var FORM_GROUPS = [
    {
      title: "核心信息",
      desc: "先把需求是什么、归属哪里、当前卡在哪个阶段说清楚。",
      keys: ["summary", "status", "priority", "business", "type", "requester", "product_owner"],
    },
    {
      title: "需求内容",
      desc: "补充业务背景、详细范围和价值判断。",
      keys: ["detail", "value_note"],
    },
    {
      title: "排期与评估",
      desc: "用于评估优先级、排期和交付节奏。",
      keys: [
        "submitted_at",
        "expected_launch_at",
        "iteration_version",
        "customized",
        "internal_review",
        "ui_involved",
        "mrd",
        "cost_estimate",
        "roi",
      ],
    },
    {
      title: "交付跟踪",
      desc: "记录 PRD、TAPD 与上线进度。",
      keys: ["prd_done_at", "launched_at", "prd_url", "tapd_url", "extra_remark"],
    },
  ];

  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (e) {
      return iso;
    }
  }

  function display(v) {
    return v == null || String(v).trim() === "" ? "—" : esc(v);
  }

  function isUrl(v) {
    return /^https?:\/\//i.test(String(v || "").trim());
  }

  function linkOrText(v) {
    var t = String(v || "").trim();
    if (!t) return "—";
    if (!isUrl(t)) return esc(t);
    return '<a class="pool-link" href="' + esc(t) + '" target="_blank" rel="noreferrer">打开</a>';
  }

  function uniqueOptions(key) {
    var seen = {};
    state.items.forEach(function (item) {
      var v = String(item[key] || "").trim();
      if (v) seen[v] = true;
    });
    return Object.keys(seen).sort(function (a, b) {
      return a.localeCompare(b, "zh-CN");
    });
  }

  function mergeOptions(primary, fallbackKey) {
    var seen = {};
    var out = [];
    function add(v) {
      var s = String(v || "").trim();
      if (!s || seen[s]) return;
      seen[s] = true;
      out.push(s);
    }
    (primary || []).forEach(add);
    uniqueOptions(fallbackKey).forEach(add);
    return out;
  }

  function businessOptions() {
    return mergeOptions(
      docState.productLines.map(function (pl) {
        return pl.name;
      }),
      "business"
    );
  }

  function iterationOptions() {
    return mergeOptions(
      docState.iterations.map(function (it) {
        return it.name;
      }),
      "iteration_version"
    );
  }

  function optionsForKey(key) {
    if (key === "status") return STATUS_OPTIONS;
    if (key === "business") return businessOptions();
    if (key === "type") return TYPE_OPTIONS;
    if (key === "customized" || key === "internal_review" || key === "ui_involved") return YES_NO_OPTIONS;
    if (key === "priority") return PRIORITY_OPTIONS;
    if (key === "iteration_version") return iterationOptions();
    return null;
  }

  function selectHtml(key, label) {
    var source = optionsForKey(key) || uniqueOptions(key);
    var opts = source
      .map(function (v) {
        return '<option value="' + esc(v) + '"' + (filters[key] === v ? " selected" : "") + ">" + esc(v) + "</option>";
      })
      .join("");
    return (
      '<select class="doc-input" data-filter="' +
      esc(key) +
      '" aria-label="' +
      esc(label) +
      '"><option value="">' +
      esc(label) +
      "</option>" +
      opts +
      "</select>"
    );
  }

  function matches(item) {
    if (filters.status && item.status !== filters.status) return false;
    if (filters.business && item.business !== filters.business) return false;
    if (filters.priority && item.priority !== filters.priority) return false;
    if (filters.iteration_version && item.iteration_version !== filters.iteration_version) return false;
    var kw = filters.keyword.trim().toLowerCase();
    if (!kw) return true;
    return PoolStore.FIELDS.some(function (f) {
      return String(item[f.key] || "").toLowerCase().indexOf(kw) !== -1;
    });
  }

  function filteredItems() {
    return state.items.filter(matches);
  }

  function rowHtml(item) {
    return (
      '<tr data-id="' +
      esc(item.id) +
      '">' +
      '<td><span class="pool-status">' +
      display(item.status) +
      "</span></td>" +
      "<td>" +
      display(item.business) +
      "</td>" +
      "<td>" +
      display(item.type) +
      "</td>" +
      '<td class="pool-table__name">' +
      display(item.summary) +
      "</td>" +
      '<td class="pool-table__detail">' +
      display(item.detail) +
      "</td>" +
      "<td>" +
      display(item.requester) +
      "</td>" +
      "<td>" +
      display(item.submitted_at) +
      "</td>" +
      "<td>" +
      display(item.expected_launch_at) +
      "</td>" +
      '<td><span class="pool-priority">' +
      display(item.priority) +
      "</span></td>" +
      "<td>" +
      display(item.iteration_version) +
      "</td>" +
      "<td>" +
      display(item.product_owner) +
      "</td>" +
      "<td>" +
      display(item.launched_at) +
      "</td>" +
      "<td>" +
      linkOrText(item.prd_url) +
      "</td>" +
      "<td>" +
      linkOrText(item.tapd_url) +
      "</td>" +
      '<td class="pool-actions-cell"><div class="pool-actions">' +
      (readonlyMode
        ? '<span class="doc-muted">只读</span>'
        : '<button type="button" class="doc-btn doc-btn--sm" data-action="edit">编辑</button>' +
          '<button type="button" class="doc-btn-del doc-btn-del--modal" data-action="delete">删除</button>') +
      "</div></td>" +
      "</tr>"
    );
  }

  function renderTable(items) {
    if (!items.length) {
      return '<div class="pool-empty">暂无需求，点击右上角「新增需求」。</div>';
    }
    return (
      '<div class="pool-table-wrap"><table class="doc-modal-table pool-table"><thead><tr>' +
      '<th>需求状态</th><th>所属业务</th><th>需求类型</th><th>需求名称</th><th>需求详述</th><th>提出人</th><th>提出时间</th><th>期望上线</th><th>优先级</th><th>迭代版本</th><th>对接产品</th><th>上线时间</th><th>PRD</th><th>TAPD</th><th class="pool-actions-head">操作</th>' +
      "</tr></thead><tbody>" +
      items.map(rowHtml).join("") +
      "</tbody></table></div>"
    );
  }

  function render() {
    var root = document.getElementById("pool-app");
    if (!root) return;
    state = PoolStore.loadState();
    var items = filteredItems();
    root.innerHTML =
      (readonlyMode
        ? '<p class="pool-banner">当前为只读分享模式：已禁用新增、编辑与删除操作。</p>'
        : "") +
      (PoolStore.isOffline()
        ? '<p class="pool-banner">当前未连上服务端，数据暂写入本机 <strong>localStorage</strong>。启动 Node 服务后刷新页面即可使用 MySQL 持久化。</p>'
        : "") +
      '<section class="pool-card">' +
      '<div class="pool-filter">' +
      '<input class="doc-input" data-filter="keyword" placeholder="搜索需求名称、详述、提出人、链接等" value="' +
      esc(filters.keyword) +
      '" />' +
      selectHtml("status", "全部状态") +
      selectHtml("business", "全部业务") +
      selectHtml("priority", "全部优先级") +
      selectHtml("iteration_version", "全部迭代") +
      '<div class="pool-filter-actions">' +
      (readonlyMode ? "" : '<button type="button" class="doc-btn doc-btn--primary" id="btn-new-pool-item">新增需求</button>') +
      '<button type="button" class="doc-btn doc-btn--secondary" id="pool-filter-reset">重置</button>' +
      "</div>" +
      "</div>" +
      '<div class="pool-summary"><span>共 ' +
      state.items.length +
      " 条</span><span>当前显示 " +
      items.length +
      " 条</span></div>" +
      renderTable(items) +
      "</section>";
    bindList(root);
  }

  function closeModal() {
    var m = document.getElementById("pool-modal-root");
    if (m) m.remove();
    document.removeEventListener("keydown", onModalKey);
  }

  function onModalKey(e) {
    if (e.key === "Escape") closeModal();
  }

  function openModal(title, bodyHtml) {
    closeModal();
    var wrap = document.createElement("div");
    wrap.id = "pool-modal-root";
    wrap.className = "doc-modal-backdrop";
    wrap.innerHTML =
      '<div class="doc-modal pool-modal" role="dialog" aria-modal="true" aria-labelledby="pool-modal-title">' +
      '<div class="doc-modal__head"><h2 class="doc-modal__title" id="pool-modal-title">' +
      esc(title) +
      '</h2><button type="button" class="doc-modal__close" aria-label="关闭">&times;</button></div>' +
      '<div class="doc-modal__body">' +
      bodyHtml +
      "</div></div>";
    wrap.addEventListener("click", function (e) {
      if (e.target === wrap) closeModal();
    });
    wrap.querySelector(".doc-modal__close").onclick = closeModal;
    wrap.querySelector(".doc-modal").addEventListener("click", function (e) {
      e.stopPropagation();
    });
    document.body.appendChild(wrap);
    document.addEventListener("keydown", onModalKey);
  }

  function fieldInput(f, item) {
    var value = item ? item[f.key] || "" : "";
    var wide = WIDE_FIELDS[f.key] ? " pool-form__field--wide" : "";
    var id = "pool-field-" + f.key;
    var label = esc(f.label);
    var options = optionsForKey(f.key);
    if (options) {
      var opts =
        '<option value="">请选择</option>' +
        mergeOptions(options, f.key)
          .map(function (v) {
            return '<option value="' + esc(v) + '"' + (value === v ? " selected" : "") + ">" + esc(v) + "</option>";
          })
          .join("");
      return (
        '<div class="pool-form__field' +
        wide +
        '"><label for="' +
        id +
        '">' +
        label +
        '</label><select class="doc-input" id="' +
        id +
        '" data-field="' +
        esc(f.key) +
        '">' +
        opts +
        "</select></div>"
      );
    }
    if (DATE_FIELDS[f.key]) {
      return (
        '<div class="pool-form__field' +
        wide +
        '"><label for="' +
        id +
        '">' +
        label +
        '</label><input type="date" class="doc-input" id="' +
        id +
        '" data-field="' +
        esc(f.key) +
        '" value="' +
        esc(String(value).slice(0, 10)) +
        '" /></div>'
      );
    }
    if (TEXTAREA_FIELDS[f.key]) {
      return (
        '<div class="pool-form__field' +
        wide +
        '"><label for="' +
        id +
        '">' +
        label +
        '</label><textarea class="doc-input doc-textarea--modal" id="' +
        id +
        '" data-field="' +
        esc(f.key) +
        '" rows="4">' +
        esc(value) +
        "</textarea></div>"
      );
    }
    return (
      '<div class="pool-form__field' +
      wide +
      '"><label for="' +
      id +
      '">' +
      label +
      '</label><input type="text" class="doc-input" id="' +
      id +
      '" data-field="' +
      esc(f.key) +
      '" value="' +
      esc(value) +
      '" /></div>'
    );
  }

  function fieldByKey(key) {
    return PoolStore.FIELDS.find(function (f) {
      return f.key === key;
    });
  }

  function formGroupHtml(group, item) {
    var fields = group.keys
      .map(fieldByKey)
      .filter(Boolean)
      .map(function (f) {
        return fieldInput(f, item);
      })
      .join("");
    return (
      '<section class="pool-form-section"><div class="pool-form-section__head"><h3>' +
      esc(group.title) +
      "</h3><p>" +
      esc(group.desc) +
      '</p></div><div class="pool-form-grid">' +
      fields +
      "</div></section>"
    );
  }

  function openEditor(item) {
    if (readonlyMode) {
      alert("只读分享模式下不可编辑需求池。");
      return;
    }
    var isEdit = !!item;
    var form =
      '<form id="pool-form" class="pool-form">' +
      FORM_GROUPS.map(function (group) {
        return formGroupHtml(group, item);
      }).join("") +
      '<div class="pool-form__actions">' +
      '<button type="button" class="doc-btn doc-btn--secondary" id="pool-cancel">取消</button>' +
      '<button type="submit" class="doc-btn doc-btn--primary">保存</button>' +
      "</div></form>";
    openModal(isEdit ? "编辑需求" : "新增需求", form);
    document.getElementById("pool-cancel").onclick = closeModal;
    document.getElementById("pool-form").onsubmit = function (e) {
      e.preventDefault();
      var formEl = document.getElementById("pool-form");
      var patch = {};
      PoolStore.FIELDS.forEach(function (f) {
        var el = formEl.querySelector('[data-field="' + f.key + '"]');
        patch[f.key] = el ? el.value : "";
      });
      var op = isEdit ? PoolStore.updateItem(state, item.id, patch) : PoolStore.createItem(state, patch);
      op.then(function () {
        state = PoolStore.loadState();
        closeModal();
        render();
      }).catch(function (err) {
        alert(err && err.message ? err.message : String(err));
      });
    };
  }

  function bindList(root) {
    root.querySelectorAll("[data-filter]").forEach(function (el) {
      el.oninput = el.onchange = function () {
        filters[el.getAttribute("data-filter")] = el.value;
        render();
      };
    });
    var reset = document.getElementById("pool-filter-reset");
    if (reset) {
      reset.onclick = function () {
        filters = { keyword: "", status: "", business: "", priority: "", iteration_version: "" };
        render();
      };
    }
    var newBtn = document.getElementById("btn-new-pool-item");
    if (newBtn && !readonlyMode) {
      newBtn.onclick = function () {
        openEditor(null);
      };
    }
    if (readonlyMode) return;
    root.querySelectorAll("tr[data-id]").forEach(function (tr) {
      tr.onclick = function (e) {
        var btn = e.target.closest("button[data-action]");
        if (!btn) return;
        var id = tr.getAttribute("data-id");
        var item = PoolStore.getItem(state, id);
        if (!item) return;
        if (btn.getAttribute("data-action") === "edit") {
          openEditor(item);
        } else if (btn.getAttribute("data-action") === "delete") {
          if (!confirm("确定删除该需求？")) return;
          PoolStore.deleteItem(state, id)
            .then(function () {
              state = PoolStore.loadState();
              render();
            })
            .catch(function (err) {
              alert(err && err.message ? err.message : String(err));
            });
        }
      };
    });
  }

  PoolStore.ready()
    .then(function () {
      if (!window.DocStore) return null;
      return DocStore.ready()
        .then(function () {
          docState = DocStore.loadState();
        })
        .catch(function () {
          docState = { productLines: [], iterations: [] };
        });
    })
    .then(function () {
      state = PoolStore.loadState();
      render();
    })
    .catch(function (err) {
      var root = document.getElementById("pool-app");
      if (root) root.innerHTML = '<p class="doc-muted">需求池加载异常：' + esc(err && err.message ? err.message : String(err)) + "</p>";
    });
})();
