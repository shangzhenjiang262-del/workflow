(function () {
  function qs(name) {
    return new URLSearchParams(location.search).get(name);
  }

  var readonlyMode = !!(window.DocStore && DocStore.isReadonly && DocStore.isReadonly());
  var readonlyCtx = window.DocStore && DocStore.readonlyContext ? DocStore.readonlyContext() : { enabled: false, token: "" };

  function appendShareParams(url) {
    var u = String(url || "");
    if (!readonlyMode) return u;
    var parts = [];
    if (!/([?&])readonly=/.test(u)) parts.push("readonly=1");
    if (readonlyCtx && readonlyCtx.token && !/([?&])roToken=/.test(u)) {
      parts.push("roToken=" + encodeURIComponent(readonlyCtx.token));
    }
    if (!parts.length) return u;
    return u + (u.indexOf("?") >= 0 ? "&" : "?") + parts.join("&");
  }

  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function prototypeUrlWithDocumentId(url, docId) {
    if (!url || !docId) return url || "";
    var u = String(url);
    if (u.indexOf("documentId=") !== -1) return appendShareParams(u);
    var sep = u.indexOf("?") >= 0 ? "&" : "?";
    return appendShareParams(u + sep + "documentId=" + encodeURIComponent(String(docId)));
  }

  var STATUS_LIST = ["草稿", "进行中", "待评审", "已完成"];

  var isNew = qs("new") === "1";
  var docId = qs("id");
  var presetIter = qs("iteration_id");

  function docStatusForEdit(d) {
    if (!d) return "草稿";
    var s = d.status;
    if (s == null || String(s).trim() === "") return "草稿";
    return String(s).trim();
  }

  function artifactPanelHtml(d) {
    if (!d || DocStore.isOffline()) return "";
    var prototypeUrl = d.prototype_index_url || "";
    if (!prototypeUrl) return "";
    return (
      '<div class="doc-artifact-panel">' +
      '<div><strong>本地产物入口</strong><p>保存后已同步到当前需求目录，可在预览台查看 PRD、原型和批注。</p></div>' +
      '<div class="doc-artifact-panel__links">' +
      '<a class="doc-artifact-link doc-artifact-link--primary" href="' +
      esc(prototypeUrlWithDocumentId(prototypeUrl, d.id)) +
      '" target="_blank" rel="noopener">进入预览台</a>' +
      "</div></div>"
    );
  }

  function buildStatusSelectOptions(selected) {
    var sel = (selected && String(selected).trim()) || "草稿";
    var parts = [];
    if (STATUS_LIST.indexOf(sel) === -1) {
      parts.push('<option value="' + esc(sel) + '" selected>' + esc(sel) + "</option>");
    }
    STATUS_LIST.forEach(function (s) {
      parts.push('<option value="' + esc(s) + '"' + (s === sel ? " selected" : "") + ">" + esc(s) + "</option>");
    });
    return parts.join("");
  }

  function findPoolItem(poolState, id) {
    var items = poolState && Array.isArray(poolState.items) ? poolState.items : [];
    return items.find(function (item) {
      return item.id === id;
    });
  }

  function poolItemLabel(item) {
    if (!item) return "未命名需求";
    var name = item.summary || item.detail || "未命名需求";
    var meta = [item.business, item.priority, item.status].filter(Boolean).join(" / ");
    return name + (meta ? "（" + meta + "）" : "");
  }

  function docPoolIds(d) {
    if (d && Array.isArray(d.pool_item_ids)) return d.pool_item_ids;
    if (d && d.pool_item_id) return [d.pool_item_id];
    return [];
  }

  function buildPoolTags(poolState, selectedIds, poolUsage) {
    var items = poolState && Array.isArray(poolState.items) ? poolState.items : [];
    if (!items.length) {
      return '<p class="doc-field-hint">需求池暂无条目，请先在「需求池管理」中新增。</p>';
    }
    var sel = Array.isArray(selectedIds) ? selectedIds : [];
    var usage = poolUsage || {};
    return items
      .map(function (item) {
        var taken = usage[item.id];
        if (taken && sel.indexOf(item.id) === -1) {
          return (
            '<span class="line-tag pool-tag is-taken" title="已关联文档：' +
            esc(taken.title) +
            '">' +
            '<span class="line-tag-text">' +
            esc(poolItemLabel(item)) +
            ' <em class="pool-tag-taken">已关联</em></span></span>'
          );
        }
        var isChecked = sel.indexOf(item.id) !== -1;
        return (
          '<label class="line-tag pool-tag' +
          (isChecked ? " is-active" : "") +
          '">' +
          '<input type="checkbox" class="line-tag-input pool-tag-input" name="pool_item_ids" value="' +
          esc(item.id) +
          '"' +
          (isChecked ? " checked" : "") +
          ">" +
          '<span class="line-tag-text">' +
          esc(poolItemLabel(item)) +
          "</span>" +
          "</label>"
        );
      })
      .join("");
  }

  function selectedPoolIds() {
    var checked = document.querySelectorAll(".pool-tag-input:checked");
    return Array.from(checked).map(function (cb) {
      return cb.value;
    });
  }

  function setSelectedPoolIds(ids) {
    var values = Array.isArray(ids) ? ids : [ids];
    document.querySelectorAll(".pool-tag-input").forEach(function (cb) {
      cb.checked = values.indexOf(cb.value) !== -1;
      var label = cb.closest(".line-tag");
      if (label) label.classList.toggle("is-active", cb.checked);
    });
  }

  function applyPoolSelection(poolState, state, ids) {
    var items = (ids || [])
      .map(function (id) {
        return findPoolItem(poolState, id);
      })
      .filter(Boolean);
    if (!items.length) return;
    document.getElementById("f-title").value = items
      .map(function (item) {
        return item.summary || "";
      })
      .filter(Boolean)
      .join("；");
    document.getElementById("f-body").value = buildBodyFromPoolItems(items);
    var first = items[0];
    var line = findByName(state.productLines, first.business);
    if (line) setSelectedLineIds([line.id]);
    var iter = findByName(state.iterations, first.iteration_version);
    if (iter) document.getElementById("f-iter").value = iter.id;
  }

  function wirePoolTagInputs(poolState, state) {
    document.querySelectorAll(".pool-tag-input").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var label = cb.closest(".line-tag");
        if (label) label.classList.toggle("is-active", cb.checked);
        applyPoolSelection(poolState, state, selectedPoolIds());
      });
    });
  }

  function findByName(list, name) {
    var n = String(name || "").trim();
    if (!n) return null;
    return list.find(function (x) {
      return String(x.name || "").trim() === n;
    });
  }

  function docLineIds(d, fallback) {
    if (d && Array.isArray(d.product_line_ids)) return d.product_line_ids;
    if (d && d.product_line_id) return [d.product_line_id];
    return fallback ? [fallback] : [];
  }

  function selectedLineIds() {
    var checked = document.querySelectorAll(".line-tag-input:not(.pool-tag-input):checked");
    return Array.from(checked).map(function (cb) {
      return cb.value;
    });
  }

  function setSelectedLineIds(ids) {
    var values = Array.isArray(ids) ? ids : [ids];
    document.querySelectorAll(".line-tag-input:not(.pool-tag-input)").forEach(function (cb) {
      cb.checked = values.indexOf(cb.value) !== -1;
      var label = cb.closest(".line-tag");
      if (label) label.classList.toggle("is-active", cb.checked);
    });
  }

  function buildBodyFromPoolItem(item, withHeading) {
    var detail = String((item && item.detail) || "").trim();
    var valueNote = String((item && item.value_note) || "").trim();
    var heading =
      withHeading && item && item.summary
        ? "## " + String(item.summary).trim() + "\n\n"
        : withHeading
          ? "## 未命名需求\n\n"
          : "";
    return (
      heading +
      "### 需求详述\n\n" +
      (detail || "（暂无）") +
      "\n\n### 价值说明\n\n" +
      (valueNote || "（暂无）") +
      "\n"
    );
  }

  function buildBodyFromPoolItems(items) {
    if (!items || !items.length) return "";
    if (items.length === 1) return buildBodyFromPoolItem(items[0], false);
    return items
      .map(function (item) {
        return buildBodyFromPoolItem(item, true);
      })
      .join("\n---\n\n");
  }

  function runEditPage(poolState) {
    var state = DocStore.loadState();
    var doc = !isNew && docId ? DocStore.getDocument(state, docId) : null;
    if (readonlyMode && isNew) {
      document.getElementById("edit-root").innerHTML =
        '<p class="doc-muted">当前为只读分享模式，不可新建文档。<a href="' + esc(appendShareParams("doc.html")) + '">返回</a></p>';
      return;
    }
    if (!isNew && docId && !doc) {
      document.getElementById("edit-root").innerHTML =
        '<p class="doc-muted">文档不存在。<a href="' + esc(appendShareParams("doc.html")) + '">返回</a></p>';
      return;
    }

    var defaultIter =
      (presetIter && DocStore.getIteration(state, presetIter) && presetIter) ||
      (state.settings && state.settings.current_iteration_id) ||
      (state.iterations[0] && state.iterations[0].id) ||
      "";

    var defaultLine = state.productLines[0] && state.productLines[0].id;

    var preselectedIds = doc ? docLineIds(doc, defaultLine) : [defaultLine];
    var lineTags = state.productLines
      .map(function (pl) {
        var isChecked = preselectedIds.indexOf(pl.id) !== -1;
        return (
          '<label class="line-tag' + (isChecked ? ' is-active' : '') + '">' +
          '<input type="checkbox" class="line-tag-input" name="product_line_ids" value="' + esc(pl.id) + '"' + (isChecked ? ' checked' : '') + '>' +
          '<span class="line-tag-text">' + esc(pl.name) + '</span>' +
          '</label>'
        );
      })
      .join("");

    var iterOpts = state.iterations
      .map(function (it) {
        return (
          '<option value="' +
          esc(it.id) +
          '"' +
          (doc
            ? it.id === doc.iteration_id
              ? " selected"
              : ""
            : it.id === defaultIter
              ? " selected"
              : "") +
          ">" +
          esc(it.name) +
          "</option>"
        );
      })
      .join("");

    var preselectedPoolIds = doc ? docPoolIds(doc) : [];
    var poolUsage = DocStore.collectPoolItemUsage(state.documents, doc ? doc.id : null);
    var poolFieldHtml =
      '<div class="doc-field doc-field--wide"><label>关联需求池需求（可多选）</label><div class="line-tags pool-tags" id="f-pool">' +
      buildPoolTags(poolState, preselectedPoolIds, poolUsage) +
      '</div><p class="doc-field-hint">点击标签即可选择或取消；选中后会合并填充标题与正文。已被其他需求文档关联的条目不可再选。</p></div>';

    if (!state.productLines.length || !state.iterations.length) {
      document.getElementById("edit-root").innerHTML =
        '<p class="doc-muted">工作区中缺少产品线或迭代数据。<a href="' + esc(appendShareParams("doc.html")) + '">返回</a></p>';
      return;
    }

    document.getElementById("edit-page-title").textContent = readonlyMode ? "查看需求文档（只读）" : isNew ? "新建需求文档" : "编辑需求文档";

    document.getElementById("edit-root").innerHTML =
      (DocStore.isOffline()
        ? '<p class="doc-banner doc-banner--warn">未连接服务端，保存将写入本机 localStorage。</p>'
        : "") +
      '<form id="form-doc" class="doc-edit-form">' +
      '<div class="doc-edit-grid">' +
      poolFieldHtml +
      '<div class="doc-field"><label>标题</label><input class="doc-input" name="title" required id="f-title" /></div>' +
      '<div class="doc-field"><label>产品线（可多选）</label><div class="line-tags" id="f-line">' +
      lineTags +
      '</div><p class="doc-field-hint">点击标签即可选择或取消，支持多选。</p></div>' +
      '<div class="doc-field"><label>所属迭代</label><select class="doc-input" name="iteration_id" id="f-iter">' +
      iterOpts +
      "</select></div>" +
      '<div class="doc-field"><label>状态</label><select class="doc-input" name="status" id="f-status">' +
      buildStatusSelectOptions(doc ? docStatusForEdit(doc) : "草稿") +
      "</select></div></div>" +
      '<div class="doc-field"><label>正文（Markdown）</label><textarea class="doc-textarea" name="body" id="f-body" placeholder="# 背景\n\n## 目标\n"></textarea></div>' +
      '<div class="doc-edit-actions">' +
      (readonlyMode
        ? '<button type="button" class="doc-btn doc-btn--secondary" disabled>只读模式</button>'
        : '<button type="submit" class="doc-btn doc-btn--primary">保存</button>') +
      '<a class="doc-btn" href="' +
      esc(appendShareParams("doc.html")) +
      '">返回</a>' +
      '<span class="doc-save-msg" id="save-msg" style="display:none"></span></div></form>' +
      artifactPanelHtml(doc);

    if (doc) {
      document.getElementById("f-title").value = doc.title;
      document.getElementById("f-body").value = doc.body_md || "";
    }

    document.querySelectorAll(".line-tag-input:not(.pool-tag-input)").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var label = cb.closest(".line-tag");
        if (label) label.classList.toggle("is-active", cb.checked);
      });
    });
    wirePoolTagInputs(poolState, state);

    document.getElementById("form-doc").onsubmit = function (e) {
      e.preventDefault();
      if (readonlyMode) {
        alert("只读分享模式下不可保存。");
        return;
      }
      var title = document.getElementById("f-title").value;
      var lineIds = selectedLineIds();
      var iterId = document.getElementById("f-iter").value;
      var body = document.getElementById("f-body").value;
      var statusVal = document.getElementById("f-status").value;
      var poolIds = selectedPoolIds();
      var poolConflicts = DocStore.findPoolLinkConflicts(
        state.documents,
        poolIds,
        isNew ? null : docId
      );
      if (poolConflicts.length) {
        alert(DocStore.poolLinkConflictMessage(poolConflicts));
        return;
      }
      if (isNew) {
        DocStore.createDocument(state, iterId, lineIds, title, body, statusVal, poolIds)
          .then(function (created) {
            if (created) {
              location.href = appendShareParams("doc-edit.html?id=" + encodeURIComponent(created.id));
            } else {
              alert("创建失败：产品线或迭代无效。");
            }
          })
          .catch(function (err) {
            alert("保存失败：" + (err && err.message ? err.message : String(err)));
          });
      } else {
        DocStore.updateDocument(state, docId, {
          title: title,
          product_line_ids: lineIds,
          pool_item_ids: poolIds,
          iteration_id: iterId,
          body_md: body,
          status: statusVal,
        })
          .then(function () {
            var sm = document.getElementById("save-msg");
            if (sm) {
              sm.textContent = "已保存";
              sm.style.display = "inline";
              clearTimeout(window._docSaveT);
              window._docSaveT = setTimeout(function () {
                sm.style.display = "none";
              }, 2000);
            }
          })
          .catch(function (err) {
            alert("保存失败：" + (err && err.message ? err.message : String(err)));
          });
      }
    };

    if (readonlyMode) {
      document.querySelectorAll("#form-doc input, #form-doc textarea, #form-doc select").forEach(function (el) {
        el.disabled = true;
      });
      document.querySelectorAll(".pool-tag-input, .line-tag-input").forEach(function (el) {
        el.disabled = true;
      });
    }
  }

  Promise.all([DocStore.ready(), window.PoolStore ? PoolStore.ready() : Promise.resolve()])
    .then(function () {
      runEditPage(window.PoolStore ? PoolStore.loadState() : { items: [] });
    })
    .catch(function (err) {
      document.getElementById("edit-root").innerHTML =
        '<p class="doc-muted">无法加载工作区：' +
        esc(err && err.message ? err.message : String(err)) +
        '。<a href="doc.html">返回</a></p>';
    });
})();
