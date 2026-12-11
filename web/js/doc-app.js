(function () {
  var TAB_KEY = "pm_doc_ui_tab";
  var state = null;
  var readonlyMode = !!(window.DocStore && DocStore.isReadonly && DocStore.isReadonly());

  function appendShareParams(url) {
    var u = String(url || "");
    var ctx = window.DocStore && DocStore.readonlyContext ? DocStore.readonlyContext() : { enabled: false, token: "" };
    if (!ctx || !ctx.enabled) return u;
    var parts = [];
    if (!/([?&])readonly=/.test(u)) parts.push("readonly=1");
    if (ctx.token && !/([?&])roToken=/.test(u)) parts.push("roToken=" + encodeURIComponent(ctx.token));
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

  function getActiveTab() {
    var t = sessionStorage.getItem(TAB_KEY);
    if (t === "iter" || t === "list") return t;
    return "line";
  }

  function setActiveTab(t) {
    sessionStorage.setItem(TAB_KEY, t);
  }

  function iterName(id) {
    var it = DocStore.getIteration(state, id);
    return it ? it.name : "—";
  }

  function lineName(id) {
    var pl = DocStore.getProductLine(state, id);
    return pl ? pl.name : "—";
  }

  function docLineIds(d) {
    if (!d) return [];
    if (Array.isArray(d.product_line_ids)) return d.product_line_ids;
    return d.product_line_id ? [d.product_line_id] : [];
  }

  function docHasLine(d, productLineId) {
    return docLineIds(d).indexOf(productLineId) !== -1;
  }

  function docLineNames(d) {
    var names = docLineIds(d)
      .map(lineName)
      .filter(function (name) {
        return name && name !== "—";
      });
    return names.length ? names.join("、") : "—";
  }

  function docDisplayStatus(d) {
    var s = d && d.status;
    if (s == null || String(s).trim() === "") return "草稿";
    return String(s).trim();
  }

  function docArtifactLinks(d) {
    if (DocStore.isOffline() || !d) {
      return '<span class="doc-artifact-link doc-artifact-link--muted">离线模式暂无本地产物入口</span>';
    }
    var prototypeUrl = d.prototype_index_url || "";
    if (!prototypeUrl) {
      return '<span class="doc-artifact-link doc-artifact-link--muted">保存后生成产物入口</span>';
    }
    return (
      '<span class="doc-artifact-links">' +
      '<a class="doc-artifact-link doc-artifact-link--primary" href="' +
      esc(prototypeUrlWithDocumentId(prototypeUrl, d.id)) +
      '" target="_blank" rel="noopener">进入预览台</a>' +
      "</span>"
    );
  }

  function docActionCells(d) {
    var editHref = appendShareParams("doc-edit.html?id=" + encodeURIComponent(d.id));
    if (readonlyMode) {
      return '<td class="doc-actions"><a class="doc-link" href="' + editHref + '">查看</a></td>';
    }
    return (
      '<td class="doc-actions"><a class="doc-link" href="' +
      editHref +
      '">编辑</a> <button type="button" class="doc-btn-del" data-doc-id="' +
      esc(d.id) +
      '">删除</button></td>'
    );
  }

  /** 产品线看板：可拖拽卡片（跨列更新产品线） */
  function buildKanbanCardForLine(d) {
    return (
      '<article class="doc-line-card doc-line-card--draggable" draggable="true" data-doc-id="' +
      esc(d.id) +
      '">' +
      '<a class="doc-line-card__title" draggable="false" href="doc-edit.html?id=' +
      encodeURIComponent(d.id) +
      '">' +
      esc(d.title) +
      "</a>" +
      '<div class="doc-line-card__patch doc-line-card__patch--tr">' +
      '<span class="doc-line-card__k">状态</span>' +
      '<span class="doc-line-card__v">' +
      esc(docDisplayStatus(d)) +
      "</span></div>" +
      '<div class="doc-line-card__patch doc-line-card__patch--bl">' +
      '<span class="doc-line-card__k">所属迭代</span>' +
      '<span class="doc-line-card__v">' +
      esc(iterName(d.iteration_id)) +
      "</span></div>" +
      '<div class="doc-line-card__patch doc-line-card__patch--br">' +
      '<span class="doc-line-card__k">更新时间</span>' +
      '<span class="doc-line-card__v">' +
      esc(fmt(d.updated_at)) +
      "</span></div>" +
      '<div class="doc-line-card__actions">' +
      docArtifactLinks(d) +
      (readonlyMode
        ? ""
        : '<button type="button" class="doc-btn-del doc-btn-del--card" draggable="false" data-doc-id="' +
          esc(d.id) +
          '">删除</button>') +
      "</div></article>"
    );
  }

  /** Tab1：按产品线 — 横向看板，每列一条产品线 */
  function buildPanelByLine() {
    var desc =
      '<p class="doc-tab-desc">横向看板：每列为一条产品线；列顺序由「产品线管理」中的<strong>顺序值</strong>决定（越大越靠前，相同则创建越晚越靠前）；<strong>拖卡片</strong>可变更所属产品线。</p>';
    if (!state.productLines.length) {
      return desc + '<p class="doc-muted">暂无产品线数据。</p>';
    }
    var cols = state.productLines
      .map(function (pl, colIdx) {
        var tone = colIdx % 6;
        var docs = state.documents
          .filter(function (d) {
            return docHasLine(d, pl.id);
          })
          .sort(function (a, b) {
            return new Date(b.updated_at) - new Date(a.updated_at);
          });
        var cardsHtml =
          docs.length === 0
            ? '<p class="doc-line-col__empty doc-muted">暂无文档（可将其他列卡片拖入）</p>'
            : docs.map(buildKanbanCardForLine).join("");
        return (
          '<section class="doc-line-col doc-line-col--tone-' +
          tone +
          '" data-drop-pl="' +
          esc(pl.id) +
          '" aria-labelledby="line-head-' +
          pl.id +
          '">' +
          '<header class="doc-line-col__head" id="line-head-' +
          pl.id +
          '"><span class="doc-line-col__head-main">' +
          esc(pl.name) +
          (pl.code ? ' <span class="doc-line-col__code">' + esc(pl.code) + "</span>" : "") +
          "</span></header>" +
          '<div class="doc-line-col__body">' +
          cardsHtml +
          "</div></section>"
        );
      })
      .join("");
    return desc + '<div class="doc-line-board">' + cols + "</div>";
  }

  /** Tab2：按迭代 — 可拖卡片跨列变更所属迭代 */
  function buildKanbanCardForIter(d) {
    return (
      '<article class="doc-line-card doc-line-card--draggable" draggable="true" data-doc-id="' +
      esc(d.id) +
      '">' +
      '<a class="doc-line-card__title" draggable="false" href="doc-edit.html?id=' +
      encodeURIComponent(d.id) +
      '">' +
      esc(d.title) +
      "</a>" +
      '<div class="doc-line-card__patch doc-line-card__patch--tr">' +
      '<span class="doc-line-card__k">状态</span>' +
      '<span class="doc-line-card__v">' +
      esc(docDisplayStatus(d)) +
      "</span></div>" +
      '<div class="doc-line-card__patch doc-line-card__patch--bl">' +
      '<span class="doc-line-card__k">所属产品线</span>' +
      '<span class="doc-line-card__v">' +
      esc(docLineNames(d)) +
      "</span></div>" +
      '<div class="doc-line-card__patch doc-line-card__patch--br">' +
      '<span class="doc-line-card__k">更新时间</span>' +
      '<span class="doc-line-card__v">' +
      esc(fmt(d.updated_at)) +
      "</span></div>" +
      '<div class="doc-line-card__actions">' +
      docArtifactLinks(d) +
      (readonlyMode
        ? ""
        : '<button type="button" class="doc-btn-del doc-btn-del--card" draggable="false" data-doc-id="' +
          esc(d.id) +
          '">删除</button>') +
      "</div></article>"
    );
  }

  function buildPanelByIter() {
    var descIter =
      '<p class="doc-tab-desc">横向看板：每列为一个迭代；列顺序由「迭代管理」中的<strong>顺序值</strong>决定（越大越靠前，相同则创建越晚越靠前）；<strong>拖卡片</strong>可变更所属迭代。</p>';
    if (!state.iterations.length) {
      return descIter + '<p class="doc-muted">请先添加迭代。</p>';
    }
    var cols = state.iterations
      .map(function (it, colIdx) {
        var tone = colIdx % 6;
        var docs = state.documents
          .filter(function (d) {
            return d.iteration_id === it.id;
          })
          .sort(function (a, b) {
            return new Date(b.updated_at) - new Date(a.updated_at);
          });
        var cardsHtml =
          docs.length === 0
            ? '<p class="doc-line-col__empty doc-muted">暂无文档（可将其他列卡片拖入）</p>'
            : docs.map(buildKanbanCardForIter).join("");
        return (
          '<section class="doc-line-col doc-line-col--tone-' +
          tone +
          '" data-drop-it="' +
          esc(it.id) +
          '" aria-labelledby="iter-head-' +
          it.id +
          '">' +
          '<header class="doc-line-col__head" id="iter-head-' +
          it.id +
          '"><span class="doc-line-col__head-main">' +
          esc(it.name) +
          (it.note ? '<div class="doc-line-col__sub">' + esc(it.note) + "</div>" : "") +
          "</span></header>" +
          '<div class="doc-line-col__body">' +
          cardsHtml +
          "</div></section>"
        );
      })
      .join("");
    return descIter + '<div class="doc-line-board">' + cols + "</div>";
  }

  /** Tab3：扁平需求（文档）列表 */
  function buildPanelList() {
    var docs = state.documents.slice().sort(function (a, b) {
      return new Date(b.updated_at) - new Date(a.updated_at);
    });
    var rows =
      docs.length === 0
        ? '<tr><td colspan="7" class="doc-muted">暂无文档，点击右上角「新建需求文档」。</td></tr>'
        : docs
            .map(function (d) {
              return (
                "<tr><td>" +
                esc(d.title) +
                "</td><td>" +
                esc(docDisplayStatus(d)) +
                "</td><td>" +
                esc(docLineNames(d)) +
                "</td><td>" +
                esc(iterName(d.iteration_id)) +
                "</td><td>" +
                fmt(d.updated_at) +
                "</td><td>" +
                docArtifactLinks(d) +
                "</td>" +
                docActionCells(d) +
                "</tr>"
              );
            })
            .join("");
    return (
      '<p class="doc-tab-desc">需求列表：所有文档的扁平视图，便于按标题检索与批量浏览。</p>' +
      '<table class="doc-table"><thead><tr><th>文档标题</th><th>状态</th><th>产品线</th><th>所属迭代</th><th>更新</th><th>产物入口</th><th style="width:180px">操作</th></tr></thead><tbody>' +
      rows +
      "</tbody></table>"
    );
  }

  function bindDelete(root) {
    if (readonlyMode) return;
    root.querySelectorAll(".doc-btn-del").forEach(function (btn) {
      btn.onclick = function () {
        var id = btn.getAttribute("data-doc-id");
        if (!id || !confirm("确定删除该文档？")) return;
        DocStore.deleteDocument(state, id)
          .then(function () {
            state = DocStore.loadState();
            render();
          })
          .catch(function (err) {
            alert("删除失败：" + (err && err.message ? err.message : String(err)));
          });
      };
    });
  }

  function bindTabs(root) {
    root.querySelectorAll(".doc-tab").forEach(function (btn) {
      btn.onclick = function () {
        setActiveTab(btn.getAttribute("data-tab"));
        render();
      };
    });
  }

  function bindKanbanDrag(root) {
    if (readonlyMode) return;
    if (root._kanbanUnbind) {
      root._kanbanUnbind();
      root._kanbanUnbind = null;
    }
    function clearDropHover() {
      root.querySelectorAll(".doc-line-col__body--drop-hover").forEach(function (el) {
        el.classList.remove("doc-line-col__body--drop-hover");
      });
    }
    function onDragStart(e) {
      var card = e.target.closest(".doc-line-card--draggable");
      if (!card) return;
      var id = card.getAttribute("data-doc-id");
      if (!id) return;
      e.dataTransfer.setData("text/plain", id);
      e.dataTransfer.effectAllowed = "move";
      card.classList.add("doc-line-card--dragging");
    }
    function onDragEnd(e) {
      var card = e.target.closest(".doc-line-card--draggable");
      if (card) card.classList.remove("doc-line-card--dragging");
      clearDropHover();
    }
    function onDragOver(e) {
      var body = e.target.closest(".doc-line-col__body");
      if (!body) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      clearDropHover();
      body.classList.add("doc-line-col__body--drop-hover");
    }
    function onDrop(e) {
      var body = e.target.closest(".doc-line-col__body");
      if (!body) return;
      e.preventDefault();
      clearDropHover();
      var docId = e.dataTransfer.getData("text/plain");
      if (!docId || docId.indexOf("pm-col:") === 0) return;
      var col = body.closest("[data-drop-pl],[data-drop-it]");
      if (!col) return;
      var plId = col.getAttribute("data-drop-pl");
      var itId = col.getAttribute("data-drop-it");
      var doc = DocStore.getDocument(state, docId);
      if (!doc) return;
      if (plId) {
        if (docHasLine(doc, plId)) return;
        DocStore.updateDocument(state, docId, { product_line_ids: docLineIds(doc).concat([plId]) })
          .then(function () {
            state = DocStore.loadState();
            render();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      } else if (itId) {
        if (doc.iteration_id === itId) return;
        DocStore.updateDocument(state, docId, { iteration_id: itId })
          .then(function () {
            state = DocStore.loadState();
            render();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      }
    }
    root.addEventListener("dragstart", onDragStart);
    root.addEventListener("dragend", onDragEnd);
    root.addEventListener("dragover", onDragOver);
    root.addEventListener("drop", onDrop);
    root._kanbanUnbind = function () {
      root.removeEventListener("dragstart", onDragStart);
      root.removeEventListener("dragend", onDragEnd);
      root.removeEventListener("dragover", onDragOver);
      root.removeEventListener("drop", onDrop);
    };
  }

  function closeModal() {
    var m = document.getElementById("doc-modal-root");
    if (m) m.remove();
    document.removeEventListener("keydown", onModalKey);
  }

  function onModalKey(e) {
    if (e.key === "Escape") closeModal();
  }

  function openModalShell(title, bodyHtml) {
    closeModal();
    var wrap = document.createElement("div");
    wrap.id = "doc-modal-root";
    wrap.className = "doc-modal-backdrop";
    wrap.innerHTML =
      '<div class="doc-modal" role="dialog" aria-modal="true" aria-labelledby="doc-modal-title">' +
      '<div class="doc-modal__head">' +
      '<h2 class="doc-modal__title" id="doc-modal-title">' +
      esc(title) +
      "</h2>" +
      '<button type="button" class="doc-modal__close" aria-label="关闭">&times;</button>' +
      "</div>" +
      '<div class="doc-modal__body" id="doc-modal-body">' +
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

  function renderLineManagerBody() {
    var only = state.productLines.length <= 1;
    var rows = state.productLines
      .map(function (pl) {
        var hasDocs = state.documents.some(function (d) {
          return docHasLine(d, pl.id);
        });
        var delDis = only || hasDocs ? " disabled" : "";
        var delTitle = hasDocs ? ' title="该产品线下有文档，无法删除"' : "";
        return (
          '<tr data-id="' +
          esc(pl.id) +
          '"><td><input type="text" class="doc-input doc-input--table" id="pm-pl-name-' +
          pl.id +
          '" autocomplete="off" data-field="name" value="' +
          esc(pl.name) +
          '" /></td><td><input type="text" class="doc-input doc-input--table" id="pm-pl-code-' +
          pl.id +
          '" autocomplete="off" data-field="code" value="' +
          esc(pl.code || "") +
          '" /></td><td><input type="number" class="doc-input doc-input--table" id="pm-pl-sort-' +
          pl.id +
          '" autocomplete="off" data-field="sort_value" step="1" value="' +
          esc(String(parseInt(pl.sort_value, 10) || 0)) +
          '" title="越大越靠前" /></td><td class="doc-modal-actions"><button type="button" class="doc-btn doc-btn--sm" data-action="save-pl">保存</button> ' +
          '<button type="button" class="doc-btn-del doc-btn-del--modal"' +
          delDis +
          delTitle +
          ' data-action="del-pl">删除</button></td></tr>'
        );
      })
      .join("");
    return (
      '<p class="doc-muted doc-modal-hint">在列表中修改名称、标识或<strong>顺序值</strong>后点「保存」；顺序值<strong>越大越靠前</strong>，相同则<strong>创建时间越晚越靠前</strong>。删除前需保证该产品线下无文档，且至少保留一条产品线。</p>' +
      '<table class="doc-modal-table"><thead><tr><th>名称</th><th>标识</th><th>顺序值</th><th>操作</th></tr></thead><tbody>' +
      rows +
      "</tbody></table>" +
      '<div class="doc-modal-add"><h4 class="doc-modal-add__tit">新增产品线</h4>' +
      '<div class="doc-modal-add__row">' +
      '<input type="text" class="doc-input" id="add-pl-name" placeholder="名称" />' +
      '<input type="text" class="doc-input" id="add-pl-code" placeholder="标识（如 my-line）" />' +
      '<input type="number" class="doc-input" id="add-pl-sort" placeholder="顺序值" step="1" value="0" title="越大越靠前" />' +
      '<button type="button" class="doc-btn doc-btn--primary" id="add-pl-btn">添加</button></div></div>'
    );
  }

  function wireLineManager() {
    var body = document.getElementById("doc-modal-body");
    if (!body) return;
    body.onclick = function (e) {
      var btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      var tr = btn.closest("tr[data-id]");
      var action = btn.getAttribute("data-action");
      if (action === "save-pl" && tr) {
        var id = tr.getAttribute("data-id");
        if (!id) return;
        var escId = id.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        var nameInp = tr.querySelector('[id="pm-pl-name-' + escId + '"]');
        var codeInp = tr.querySelector('[id="pm-pl-code-' + escId + '"]');
        var sortInp = tr.querySelector('[id="pm-pl-sort-' + escId + '"]');
        if (!nameInp || !codeInp || !sortInp) {
          alert("未能读取产品线表单（名称 / 标识 / 顺序值），请刷新页面后重试。");
          return;
        }
        DocStore.updateProductLine(state, id, {
          name: nameInp.value,
          code: codeInp.value,
          sort_value: sortInp.value,
        })
          .then(function () {
            state = DocStore.loadState();
            render();
            openLineManager();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      }
      if (action === "del-pl" && tr) {
        var delId = tr.getAttribute("data-id");
        if (!confirm("确定删除该产品线？")) return;
        DocStore.deleteProductLine(state, delId)
          .then(function () {
            state = DocStore.loadState();
            render();
            openLineManager();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      }
    };
    var addBtn = document.getElementById("add-pl-btn");
    if (addBtn) {
      addBtn.onclick = function () {
        var n = document.getElementById("add-pl-name");
        var c = document.getElementById("add-pl-code");
        var s = document.getElementById("add-pl-sort");
        DocStore.addProductLine(state, n.value, c.value, s ? s.value : "0")
          .then(function () {
            state = DocStore.loadState();
            n.value = "";
            c.value = "";
            if (s) s.value = "0";
            render();
            openLineManager();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      };
    }
  }

  function openLineManager() {
    state = DocStore.loadState();
    openModalShell("产品线管理", renderLineManagerBody());
    wireLineManager();
  }

  function renderIterManagerBody() {
    var only = state.iterations.length <= 1;
    var rows = state.iterations
      .map(function (it) {
        var hasDocs = state.documents.some(function (d) {
          return d.iteration_id === it.id;
        });
        var delDis = only || hasDocs ? " disabled" : "";
        var delTitle = hasDocs ? ' title="该迭代下有文档，无法删除"' : "";
        return (
          '<tr data-id="' +
          esc(it.id) +
          '"><td><input type="text" class="doc-input doc-input--table" id="pm-it-name-' +
          it.id +
          '" autocomplete="off" data-field="name" value="' +
          esc(it.name) +
          '" /></td><td><textarea class="doc-input doc-textarea--modal" id="pm-it-note-' +
          it.id +
          '" autocomplete="off" data-field="note" rows="2">' +
          esc(it.note || "") +
          '</textarea></td><td><input type="number" class="doc-input doc-input--table" id="pm-it-sort-' +
          it.id +
          '" autocomplete="off" data-field="sort_value" step="1" value="' +
          esc(String(parseInt(it.sort_value, 10) || 0)) +
          '" title="越大越靠前" /></td><td class="doc-modal-actions"><button type="button" class="doc-btn doc-btn--sm" data-action="save-it">保存</button> ' +
          '<button type="button" class="doc-btn-del doc-btn-del--modal"' +
          delDis +
          delTitle +
          ' data-action="del-it">删除</button></td></tr>'
        );
      })
      .join("");
    return (
      '<p class="doc-muted doc-modal-hint">修改名称、备注或<strong>顺序值</strong>后点「保存」；顺序值<strong>越大越靠前</strong>，相同则<strong>创建时间越晚越靠前</strong>。删除前需保证该迭代下无文档，且至少保留一个迭代。</p>' +
      '<table class="doc-modal-table doc-modal-table--iter"><thead><tr><th>名称</th><th>备注</th><th>顺序值</th><th>操作</th></tr></thead><tbody>' +
      rows +
      "</tbody></table>" +
      '<div class="doc-modal-add"><h4 class="doc-modal-add__tit">新增迭代</h4>' +
      '<div class="doc-modal-add__row doc-modal-add__row--iter">' +
      '<input type="text" class="doc-input" id="add-it-name" placeholder="名称（如 迭代V2.01）" />' +
      '<input type="text" class="doc-input" id="add-it-note" placeholder="备注（可选）" />' +
      '<input type="number" class="doc-input" id="add-it-sort" placeholder="顺序值" step="1" value="0" title="越大越靠前" />' +
      '<button type="button" class="doc-btn doc-btn--primary" id="add-it-btn">添加</button></div></div>'
    );
  }

  function wireIterManager() {
    var body = document.getElementById("doc-modal-body");
    if (!body) return;
    body.onclick = function (e) {
      var btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      var tr = btn.closest("tr[data-id]");
      var action = btn.getAttribute("data-action");
      if (action === "save-it" && tr) {
        var id = tr.getAttribute("data-id");
        if (!id) return;
        var escId = id.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        var nameInp = tr.querySelector('[id="pm-it-name-' + escId + '"]');
        var noteTa = tr.querySelector('[id="pm-it-note-' + escId + '"]');
        var sortInp = tr.querySelector('[id="pm-it-sort-' + escId + '"]');
        if (!nameInp || !noteTa || !sortInp) {
          alert("未能读取迭代表单（名称 / 备注 / 顺序值），请刷新页面后重试。");
          return;
        }
        DocStore.updateIteration(state, id, {
          name: nameInp.value,
          note: noteTa.value,
          sort_value: sortInp.value,
        })
          .then(function () {
            state = DocStore.loadState();
            render();
            openIterManager();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      }
      if (action === "del-it" && tr) {
        var delId = tr.getAttribute("data-id");
        if (!confirm("确定删除该迭代？")) return;
        DocStore.deleteIteration(state, delId)
          .then(function () {
            state = DocStore.loadState();
            render();
            openIterManager();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      }
    };
    var addBtn = document.getElementById("add-it-btn");
    if (addBtn) {
      addBtn.onclick = function () {
        var n = document.getElementById("add-it-name");
        var note = document.getElementById("add-it-note");
        var s = document.getElementById("add-it-sort");
        DocStore.addIteration(state, n.value, note.value, s ? s.value : "0")
          .then(function () {
            state = DocStore.loadState();
            n.value = "";
            note.value = "";
            if (s) s.value = "0";
            render();
            openIterManager();
          })
          .catch(function (err) {
            alert(err.message || String(err));
          });
      };
    }
  }

  function openIterManager() {
    state = DocStore.loadState();
    openModalShell("迭代管理", renderIterManagerBody());
    wireIterManager();
  }

  function bindManageToolbar() {
    var bpl = document.getElementById("btn-manage-pl");
    var bit = document.getElementById("btn-manage-it");
    if (readonlyMode) {
      if (bpl) bpl.style.display = "none";
      if (bit) bit.style.display = "none";
      return;
    }
    if (bpl) {
      bpl.onclick = function () {
        openLineManager();
      };
    }
    if (bit) {
      bit.onclick = function () {
        openIterManager();
      };
    }
  }

  function render() {
    var root = document.getElementById("doc-app");
    if (!root) return;

    state = DocStore.loadState();
    var tab = getActiveTab();

    var tabLineCls = tab === "line" ? " doc-tab is-active" : " doc-tab";
    var tabIterCls = tab === "iter" ? " doc-tab is-active" : " doc-tab";
    var tabListCls = tab === "list" ? " doc-tab is-active" : " doc-tab";

    var panelLineCls = tab === "line" ? "doc-tab-panel is-active" : "doc-tab-panel";
    var panelIterCls = tab === "iter" ? "doc-tab-panel is-active" : "doc-tab-panel";
    var panelListCls = tab === "list" ? "doc-tab-panel is-active" : "doc-tab-panel";

    root.innerHTML =
      (readonlyMode
        ? '<p class="doc-banner doc-banner--warn">当前为只读分享模式：已禁用新建、删除、拖拽变更与管理配置。</p>'
        : "") +
      (DocStore.isOffline()
        ? '<p class="doc-banner doc-banner--warn">当前未连上服务端，数据暂写入本机 <strong>localStorage</strong>。启动 Node 服务后刷新页面即可使用 <strong>MySQL</strong> 持久化（见项目说明）。</p>'
        : "") +
      '<div class="doc-main doc-main--solo">' +
      '<div class="doc-card doc-card--emph">' +
      '<div class="doc-tab-bar">' +
      '<div class="doc-tabs" role="tablist">' +
      '<button type="button" role="tab" class="' +
      tabLineCls.trim() +
      '" data-tab="line">按产品线</button>' +
      '<button type="button" role="tab" class="' +
      tabIterCls.trim() +
      '" data-tab="iter">按迭代</button>' +
      '<button type="button" role="tab" class="' +
      tabListCls.trim() +
      '" data-tab="list">需求列表</button></div></div>' +
      '<div class="' +
      panelLineCls +
      '" data-panel="line" role="tabpanel">' +
      buildPanelByLine() +
      '</div><div class="' +
      panelIterCls +
      '" data-panel="iter" role="tabpanel">' +
      buildPanelByIter() +
      '</div><div class="' +
      panelListCls +
      '" data-panel="list" role="tabpanel">' +
      buildPanelList() +
      "</div></div></div>";

    var linkNew = document.getElementById("link-new-doc");
    if (linkNew) {
      if (readonlyMode) {
        linkNew.href = "#";
        linkNew.onclick = function (e) {
          e.preventDefault();
          alert("只读分享模式下不可新建需求文档。");
        };
        linkNew.classList.add("is-disabled");
        linkNew.setAttribute("aria-disabled", "true");
      } else if (state.iterations.length) {
        linkNew.href = appendShareParams("doc-edit.html?new=1");
        linkNew.onclick = null;
      } else {
        linkNew.href = "#";
        linkNew.onclick = function (e) {
          e.preventDefault();
          alert("暂无迭代数据，无法新建。请在数据中至少配置一条迭代。");
        };
      }
    }

    bindDelete(root);
    bindTabs(root);
    bindKanbanDrag(root);
  }

  DocStore.ready()
    .then(function () {
      state = DocStore.loadState();
      render();
      bindManageToolbar();
    })
    .catch(function (err) {
      var root = document.getElementById("doc-app");
      if (root) {
        root.innerHTML =
          '<p class="doc-muted">工作区加载异常：' +
          esc(err && err.message ? err.message : String(err)) +
          "</p>";
      }
    });
})();
