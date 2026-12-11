(function (global) {
  'use strict';
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function create(ctx) {
    let comments = [], members = [], membersPromise, draft = null, selectedId = '', picking = null, listRequest = 0;
    const states = new WeakMap();
    let observedFrame = null, frameCleanup = () => {};
    let menu, menuInput, menuItems = [], menuIndex = 0, menuMatch, selectionAction, savedSelection, imageViewer;
    const can = ctx.can;
    const mainInput = () => document.getElementById('comment-content');
    const msg = text => { const el = document.getElementById('comment-msg'); if (el) el.textContent = text || ''; };
    async function api(path, options) { const r = await ctx.fetch(path, options); return ctx.readJson(r); }
    const endpoint = '/api/prd/prototype-comments';
    const json = body => ({ method: 'POST', headers: { 'Content-Type':'application/json', Accept:'application/json' }, body: JSON.stringify(body) });
    const roots = () => comments.filter(c => !c.parent_id);
    const numberOf = id => roots().findIndex(c => c.id === id) + 1;
    const activeComment = () => comments.find(c => c.id === selectedId);
    const label = anchor => anchor.type === 'prd' ? 'PRD · ' + (anchor.heading || anchor.exact.slice(0,30)) : '原型 · ' + (anchor.label || anchor.pageFile);
    function notificationText(n) {
      if (!n || n.status === 'none') return '';
      const base = { sent: '企微提醒已发送', failed: '企微提醒发送失败，请检查通知配置', pending: '企微提醒结果尚未确认', unbound: '未发送企微提醒' }[n.status] || '';
      return base + (n.unbound && n.unbound.length ? '；' + n.unbound.join('、') + '未绑定企微' : '');
    }
    function bodyHtml(c) {
      let body = esc(c.content);
      // Escape first; only selected mentions get the visual mention treatment.
      const names = [...new Set((c.mentions || []).map(m => m.name))].sort((a,b) => b.length-a.length);
      if (names.length) {
        const pattern = names.map(n => ('@' + esc(n)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        body = body.replace(new RegExp(pattern, 'g'), text => '<span class="comment-mention">' + text + '</span>');
      }
      const images = (c.images || []).map((image,i) => '<button type="button" data-comment-image="' + esc(c.id) + '" data-image-index="' + i + '" aria-label="查看图片：' + esc(image.name || '图片') + '"><img src="' + esc(image.dataUrl) + '" alt="' + esc(image.name || '图片') + '" loading="lazy"></button>').join('');
      return body + (images ? '<div class="comment-images">' + images + '</div>' : '');
    }
    function renderCard(c, reply) {
      const own = c.is_own;
      const del = can('prd.prototype.comment.delete_any') || (own && can('prd.prototype.comment.delete_self'));
      const n = notificationText(c.notification);
      const anchor = !reply && c.anchor ? '<button class="comment-location" data-locate="' + esc(c.id) + '" title="' + esc(label(c.anchor)) + '">⌖ #' + numberOf(c.id) + ' ' + esc(label(c.anchor)) + '</button>' : '';
      return '<div class="' + (reply ? 'comment-reply-card' : 'comment-card') + (selectedId === c.id ? ' is-focused' : '') + '" id="comment-' + esc(c.id) + '">' +
        '<div class="comment-card__head"><span class="comment-card__avatar">' + esc((c.author || '?').slice(0,1)) + '</span><div class="comment-card__info"><span class="comment-card__author">' + esc(c.author) + '</span><span class="comment-card__time">' + esc(c.created_at ? new Date(c.created_at).toLocaleString('zh-CN', {hour12:false}) : '') + '</span></div>' +
        (del ? '<button class="comment-card__del" data-delete="' + esc(c.id) + '">删除</button>' : '') + '</div>' + anchor + '<div class="comment-card__body">' + bodyHtml(c) + '</div>' +
        (n ? '<div class="comment-notify" data-status="' + esc(c.notification.status) + '">' + esc(n) + '</div>' : '') +
        '<div class="comment-card__actions">' + (can('prd.prototype.comment.reply') ? '<button class="comment-card__reply-btn" data-reply="' + esc(c.parent_id || c.id) + '">回复</button>' : '') + '</div>' +
        (!reply ? '<div class="comment-replies">' + comments.filter(r => r.parent_id === c.id).map(r => renderCard(r, true)).join('') + '</div><div id="reply-slot-' + esc(c.id) + '"></div>' : '') + '</div>';
    }
    function render() {
      const root = document.getElementById('comment-list');
      if (!root) return;
      root.innerHTML = roots().slice().reverse().map(c => renderCard(c, false)).join('') || '<div class="comment-empty">暂无评论，选取原型元素或选择 PRD 文字，发表第一条评论吧</div>';
      root.querySelectorAll('[data-locate]').forEach(b => { b.onclick = () => locate(b.dataset.locate); });
      root.querySelectorAll('[data-reply]').forEach(b => { b.onclick = () => reply(b.dataset.reply); });
      root.querySelectorAll('[data-delete]').forEach(b => { b.onclick = () => remove(b.dataset.delete); });
      root.querySelectorAll('[data-comment-image]').forEach(b => { b.onclick = () => {
        const c = comments.find(c => c.id === b.dataset.commentImage);
        const image = c && c.images[Number(b.dataset.imageIndex)];
        if (image) showImage(image);
      }; });
      paintPins();
    }
    async function load() {
      if (!can('prd.prototype.comment.view')) return;
      const request = ++listRequest;
      try { const list = await api(endpoint + '?documentId=' + encodeURIComponent(ctx.documentId)); if (request !== listRequest) return; comments = list; render(); }
      catch (e) { msg(e.message); }
    }
    function fetchMembers() {
      if (!membersPromise) membersPromise = api('/api/prd/comment-members?documentId=' + encodeURIComponent(ctx.documentId))
        .then(list => { members = list; return list; }).catch(e => { membersPromise = null; throw e; });
      return membersPromise;
    }
    function drawDraft() {
      const root = document.getElementById('comment-draft');
      root.hidden = !draft;
      root.innerHTML = draft ? '<button type="button" aria-label="移除定位">×</button>⌖ ' + esc(label(draft)) + (draft.type === 'prd' ? '<br>“' + esc(draft.exact.slice(0,100)) + '”' : '') : '';
      const clear = root.querySelector('button'); if (clear) clear.onclick = () => { draft = null; drawDraft(); clearPrdHighlights(); paintPins(); };
    }
    function focusCard(id) {
      selectedId = id;
      document.querySelectorAll('.comment-card,.comment-reply-card').forEach(el => el.classList.toggle('is-focused', el.id === 'comment-' + id));
      const el = document.getElementById('comment-' + id);
      if (el) el.scrollIntoView({ block:'nearest' });
    }
    function state(input) {
      if (!states.has(input)) states.set(input, { value: input.value, tokens: [], busy:false, images:[] });
      return states.get(input);
    }
    function showImage(image) {
      const img = imageViewer.querySelector('img'); img.src = image.dataUrl; img.alt = image.name || '评论图片';
      if (!imageViewer.open) imageViewer.showModal();
    }
    function drawImages(input) {
      const s = state(input), root = s.imageDraft;
      root.hidden = !s.images.length;
      root.replaceChildren();
      s.images.forEach(image => {
        const item = document.createElement('div'); item.className = 'comment-image-draft__item';
        if (image.dataUrl) {
          const preview = document.createElement('button'); preview.type = 'button'; preview.className = 'comment-image-draft__preview'; preview.setAttribute('aria-label','查看图片：' + image.name);
          const img = document.createElement('img'); img.src = image.dataUrl; img.alt = image.name; preview.appendChild(img);
          preview.onclick = () => showImage(image); item.appendChild(preview);
        } else {
          const pending = document.createElement('span'); pending.textContent = '读取中…'; item.appendChild(pending);
        }
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'comment-image-draft__remove'; remove.textContent = '×'; remove.setAttribute('aria-label','移除图片'); remove.disabled = s.busy;
        remove.onclick = () => { if (s.busy) return; s.images = s.images.filter(i => i !== image); if (image.reader && image.reader.readyState === 1) image.reader.abort(); drawImages(input); input.focus(); };
        item.appendChild(remove); root.appendChild(item);
      });
    }
    function pasteImages(input, ev) {
      const clipboard = ev.clipboardData; if (!clipboard) return;
      let files = Array.from(clipboard.items || []).filter(item => item.kind === 'file' && item.type.startsWith('image/')).map(item => item.getAsFile()).filter(Boolean);
      if (!files.length) files = Array.from(clipboard.files || []).filter(file => file.type.startsWith('image/'));
      if (!files.length) return;
      ev.preventDefault();
      const s = state(input); if (s.busy) return;
      closeMenu();
      const pastedText = clipboard.getData('text/plain');
      if (pastedText) {
        const start = input.selectionStart, end = input.selectionEnd;
        const max = input.maxLength < 0 ? pastedText.length : Math.max(0,input.maxLength-input.value.length+end-start);
        input.setRangeText(pastedText.slice(0,max),start,end,'end'); syncTokens(input,{start,end,type:'insertFromPaste'});
      }
      const errors = [];
      files.forEach(file => {
        if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { errors.push('仅支持 PNG、JPEG、GIF、WebP 图片'); return; }
        if (!file.size || file.size > 2 * 1024 * 1024) { errors.push('单张图片不能超过 2MB，且不能为空'); return; }
        if (s.images.length >= 4) { errors.push('每条评论最多 4 张图片'); return; }
        const image = {name:file.name || '粘贴图片',dataUrl:'',reader:new FileReader()};
        s.images.push(image);
        image.reader.onload = () => {
          if (!s.images.includes(image)) return;
          image.dataUrl = image.reader.result; drawImages(input);
        };
        image.reader.onerror = () => { s.images = s.images.filter(i => i !== image); drawImages(input); msg('图片读取失败，请重新粘贴'); };
        image.reader.readAsDataURL(file);
      });
      drawImages(input);
      msg(errors.length ? [...new Set(errors)].join('；') : '图片已添加，点击发表后保存');
    }
    function syncTokens(input, edit) {
      const s = state(input), old = s.value, next = input.value;
      edit = edit || s.edit; s.edit = null;
      if (old === next && !edit) return s;
      // Track the actual edit range: text diff cannot distinguish two equal display names.
      // For undo/programmatic replacements without an edit range, discard identities safely.
      if (!edit || /^history/.test(edit.type || '')) s.tokens = [];
      else {
        let start = edit.start, end = edit.end;
        const shift = next.length - old.length;
        if (start === end && shift < 0) {
          if (/Backward$/.test(edit.type || '')) start += shift;
          else if (/Forward$/.test(edit.type || '')) end -= shift;
        }
        const inserted = next.length - old.length + end - start;
        if (inserted < 0 || old.slice(0,start) !== next.slice(0,start) || old.slice(end) !== next.slice(start+inserted)) s.tokens=[];
        else s.tokens = s.tokens.filter(t => {
          if (t.end <= start) return true;
          if (t.start >= end) { t.start += shift; t.end += shift; return true; }
          return false;
        });
      }
      s.tokens = s.tokens.filter(t => next.slice(t.start,t.end) === '@' + t.name &&
        (!t.start || /[\s(（]/.test(next[t.start-1])) && (t.end === next.length || /[\s，。！？,.!?;；:：()（）]/.test(next[t.end])));
      s.value = next;
      return s;
    }
    function closeMenu() { if (menu) menu.hidden = true; menuInput = null; }
    async function showMenu(input) {
      const prefix = input.value.slice(0,input.selectionStart), match = prefix.match(/(?:^|[\s(（])@([^\s@]{0,40})$/);
      if (!match) { closeMenu(); return; }
      try { await fetchMembers(); } catch (e) { msg('无法加载 @ 成员：' + e.message); return; }
      if (document.activeElement !== input) return;
      menuInput = input; menuMatch = { start: input.selectionStart - match[1].length - 1, end: input.selectionStart };
      const query = match[1].toLocaleLowerCase();
      menuItems = members.filter(m => m.name.toLocaleLowerCase().includes(query)); menuIndex = 0;
      menu.innerHTML = menuItems.map((m,i) => '<button type="button" role="option" data-index="' + i + '" class="' + (!i ? 'is-active' : '') + '">' + esc(m.name) + '<small>' + esc(m.account || '') + ' · ' + (m.source === 'team' ? '团队成员' : '文档订阅人') + (m.bound ? ' · 企微提醒' : ' · 未绑定企微') + '</small></button>').join('') || '<div class="comment-mention-empty">没有匹配的成员；可在团队账号或文档订阅中添加</div>';
      const rect = input.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth-288)) + 'px';
      menu.style.top = Math.max(8, rect.top - Math.min(240, menuItems.length * 55 + 12)) + 'px';
      menu.hidden = false;
      menu.querySelectorAll('button').forEach(b => { b.onmousedown = ev => ev.preventDefault(); b.onclick = () => chooseMember(Number(b.dataset.index)); });
    }
    function chooseMember(index) {
      const member = menuItems[index], input = menuInput;
      if (!member || !input) return;
      const start = menuMatch.start, token = '@' + member.name;
      input.setRangeText(token + ' ', start, menuMatch.end, 'end');
      const s = syncTokens(input, {start, end:menuMatch.end}); s.tokens.push({ id:member.id, name:member.name, start, end:start + token.length });
      closeMenu(); input.focus();
      if (!member.bound) msg(member.name + '未绑定企微，评论会保留 @，但无法发送企微提醒');
    }
    function wireInput(input) {
      const s = state(input);
      s.imageDraft = document.createElement('div'); s.imageDraft.className = 'comment-image-draft'; s.imageDraft.hidden = true;
      (input.closest('.comment-form__row') || input).insertAdjacentElement('afterend',s.imageDraft);
      input.addEventListener('paste',ev => pasteImages(input,ev));
      input.addEventListener('beforeinput', ev => { state(input).edit = { start:input.selectionStart, end:input.selectionEnd, type:ev.inputType }; });
      input.addEventListener('input', ev => { syncTokens(input); if (!ev.isComposing) showMenu(input); });
      input.addEventListener('compositionend', () => showMenu(input));
      input.addEventListener('keydown', ev => {
        if (!menu || menu.hidden || menuInput !== input || ev.isComposing) return;
        if (ev.key === 'Escape') { ev.preventDefault(); closeMenu(); }
        if (ev.key === 'Enter' && menuItems.length) { ev.preventDefault(); chooseMember(menuIndex); }
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault(); menuIndex = (menuIndex + (ev.key === 'ArrowDown' ? 1 : menuItems.length - 1)) % Math.max(1,menuItems.length);
          menu.querySelectorAll('button').forEach((b,i) => b.classList.toggle('is-active', i === menuIndex));
          const selected = menu.querySelector('.is-active'); if (selected) selected.scrollIntoView({block:'nearest'});
        }
      });
    }
    function startMention(input) { if (input.disabled) return; input.focus(); const start=input.selectionStart,end=input.selectionEnd; input.setRangeText((start && !/\s/.test(input.value[start-1]) ? ' ' : '') + '@', start, end, 'end'); syncTokens(input,{start,end}); showMenu(input); }
    async function post(parentId, input, button) {
      const s = syncTokens(input); if (s.busy) return;
      if (s.images.some(image => !image.dataUrl)) { msg('图片读取中，请稍后发表'); return; }
      if (!input.value.trim() && !s.images.length) { msg('请输入评论内容或粘贴图片'); return; }
      const authorInput = document.getElementById('comment-author');
      const author = (authorInput.value || ctx.viewerName || '').trim();
      if (!author) { msg('请填写昵称'); authorInput.focus(); return; }
      s.busy = true; button.disabled = true; input.disabled = true; drawImages(input); msg('发表中…'); closeMenu();
      try {
        const result = await api(endpoint, json({ documentId: ctx.documentId, parentId: parentId || '', author, content:input.value,
          pageFile: ctx.getPage() && ctx.getPage().file || '', anchor: parentId ? null : draft, mentions:[...new Set(s.tokens.map(t => t.id))],
          images:s.images.map(image => ({name:image.name,dataUrl:image.dataUrl})) }));
        try { localStorage.setItem('pm_comment_author', author); } catch {}
        input.value = ''; s.value = ''; s.tokens = []; s.images = []; drawImages(input);
        if (!parentId) { draft = null; drawDraft(); }
        selectedId = result.id;
        await load(); focusCard(result.id);
        msg('评论已发表' + (notificationText(result.notification) ? '；' + notificationText(result.notification) : ''));
      } catch (e) { msg(e.message); }
      finally { s.busy = false; button.disabled = false; input.disabled = false; drawImages(input); }
    }
    function reply(id) {
      const slot = document.getElementById('reply-slot-' + id); if (!slot) return;
      if (slot.childNodes.length) { slot.replaceChildren(); return; }
      document.querySelectorAll('[id^="reply-slot-"]').forEach(el => el.replaceChildren());
      slot.innerHTML = '<div class="comment-inline-form"><textarea placeholder="回复，支持粘贴图片、输入 @ 提醒成员…" maxlength="2000"></textarea><div class="comment-tools__hint">可直接粘贴图片，每条最多 4 张，单张不超过 2MB</div><div class="comment-inline-form__btns"><button type="button" class="comment-inline-form__mention">@ 成员</button><button type="button" class="comment-inline-form__cancel">取消</button><button type="button" class="comment-inline-form__send">发送</button></div></div>';
      const input = slot.querySelector('textarea'), button = slot.querySelector('.comment-inline-form__send');
      wireInput(input); slot.querySelector('.comment-inline-form__cancel').onclick = () => { closeMenu(); slot.replaceChildren(); };
      slot.querySelector('.comment-inline-form__mention').onclick = () => startMention(input);
      button.onclick = () => post(id,input,button); input.focus();
    }
    async function remove(id) {
      if (!window.confirm('确定删除这条评论？')) return;
      try { await api(endpoint + '/' + encodeURIComponent(id), { method:'DELETE' }); await load(); msg('已删除'); }
      catch (e) { msg(e.message); }
    }
    function frameDoc() { const frame = ctx.viewport.querySelector('#prototype-frame'); try { return frame && frame.contentDocument && frame.contentDocument.body ? frame.contentDocument : null; } catch { return null; } }
    function dimensions(doc) { return { width: Math.max(doc.documentElement.clientWidth,doc.documentElement.scrollWidth,doc.body.scrollWidth), height:Math.max(doc.documentElement.clientHeight,doc.documentElement.scrollHeight,doc.body.scrollHeight) }; }
    function elementFor(anchor, doc) {
      try { return anchor.selector ? doc.querySelector(anchor.selector) : null; } catch { return null; }
    }
    function pinStyle(doc) {
      if (doc.getElementById('pm-comment-style')) return;
      const style = doc.createElement('style'); style.id = 'pm-comment-style'; style.textContent = '.pm-comment-pin{position:absolute;z-index:2147483000;border:2px solid #2563eb;border-radius:4px;pointer-events:none;box-sizing:border-box;background:#2563eb08}.pm-comment-pin.is-active{border-color:#f59e0b;background:#f59e0b20}.pm-comment-pin button{pointer-events:auto;position:absolute;top:0;left:0;transform:translate(-30%,-50%);min-width:26px;height:26px;border:2px solid #fff;border-radius:15px;background:#2563eb;color:#fff;font:700 12px sans-serif;cursor:pointer;box-shadow:0 2px 8px #0003}.pm-comment-pin.is-active button{background:#b45309}'; doc.head.appendChild(style);
    }
    function rectFor(anchor, doc) {
      if (anchor.mode === 'element') {
        const target = elementFor(anchor, doc);
        if (target) {
          const rect = target.getBoundingClientRect(), win = doc.defaultView;
          return { left: rect.left + win.scrollX, top: rect.top + win.scrollY, width: rect.width, height: rect.height };
        }
      }
      const size = dimensions(doc);
      // Preserve historical free-form regions, and keep a fallback when an element is removed.
      return { left:anchor.x*size.width, top:anchor.y*size.height, width:anchor.width*size.width, height:anchor.height*size.height };
    }
    function paintPins() {
      const doc = frameDoc(), page = ctx.getPage(); if (!doc || !page || page.kind === 'axure') return;
      pinStyle(doc); doc.querySelectorAll('.pm-comment-pin').forEach(el => el.remove());
      const pins = roots().slice();
      if (draft && draft.type === 'prototype') pins.push({ id: '', anchor: draft });
      pins.filter(c => c.anchor && c.anchor.type === 'prototype' && c.anchor.pageFile === page.file).forEach(c => {
        const rect = rectFor(c.anchor,doc), box = doc.createElement('div');
        box.className = 'pm-comment-pin' + (selectedId === c.id || activeComment() && activeComment().parent_id === c.id ? ' is-active' : '');
        box.dataset.commentId = c.id; Object.assign(box.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
        const button = doc.createElement('button'); button.type='button'; button.textContent=numberOf(c.id); button.title='查看评论 #' + numberOf(c.id); button.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); ctx.activateTab('comment'); focusCard(c.id); paintPins(); };
        // The body can have margins/positioning; document coordinates belong to the root.
        if (c.id) box.appendChild(button);
        doc.documentElement.appendChild(box);
      });
    }
    function cancelPick() {
      if (picking) { picking(); picking = null; }
      const button = document.getElementById('comment-pick');
      if (button) { button.textContent = '选取元素'; button.setAttribute('aria-pressed', 'false'); }
    }
    function beginPick() {
      if (picking) { cancelPick(); msg('已取消选取'); return; }
      const doc = frameDoc(), page = ctx.getPage();
      if (!doc || !page || page.kind === 'axure') { msg('请先选择本地 HTML 原型；跨域云端页面暂不支持元素定位'); return; }
      ctx.activateTab('comment');
      const inspector = document.getElementById('pm-inspector-btn');
      if (inspector && inspector.classList.contains('is-on')) inspector.click();
      const box = doc.createElement('div'), style = doc.createElement('style');
      box.id = 'pm-comment-picker-highlight';
      box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;border:2px solid #2563eb;border-radius:4px;background:#2563eb22;display:none';
      style.textContent = '[data-pm-comment-picking],[data-pm-comment-picking] *{cursor:crosshair!important}';
      doc.head.appendChild(style); doc.documentElement.appendChild(box); doc.body.setAttribute('data-pm-comment-picking', '1');
      const valid = target => target && target.nodeType === 1 && target !== doc.body && target !== doc.documentElement &&
        !target.closest('.pm-comment-pin,.pm-anno-marker,.pm-anno-popover,#pm-comment-picker-highlight,script,style,head');
      const leave = () => { box.style.display = 'none'; };
      const hover = ev => {
        if (!valid(ev.target)) { leave(); return; }
        const rect = ev.target.getBoundingClientRect();
        Object.assign(box.style, { display: 'block', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
      };
      const cancel = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); cancelPick(); msg('已取消选取'); } };
      const pick = ev => {
        ev.preventDefault(); ev.stopImmediatePropagation();
        const target = ev.target;
        if (!valid(target) || !ctx.getPage() || ctx.getPage().file !== page.file) return;
        const selector = ctx.selectorForElement(target);
        if (!selector || selector.length > 1000) { msg('无法定位该元素，请选择其他元素'); return; }
        const rect = target.getBoundingClientRect(), size = dimensions(doc), win = doc.defaultView;
        const left = Math.max(0, rect.left + win.scrollX), top = Math.max(0, rect.top + win.scrollY);
        const width = Math.min(rect.width, size.width - left), height = Math.min(rect.height, size.height - top);
        if (width <= 0 || height <= 0) { msg('无法定位该元素，请选择其他元素'); return; }
        cancelPick();
        const text = (target.textContent || '').trim().slice(0, 300);
        draft = { type: 'prototype', mode: 'element', pageFile: page.file, label: (target.innerText || target.getAttribute('aria-label') || target.getAttribute('alt') || page.title || page.file).trim().replace(/\s+/g, ' ').slice(0, 200),
          x: left / size.width, y: top / size.height, width: width / size.width, height: height / size.height, selector, text };
        drawDraft(); paintPins(); msg('已关联原型元素，填写评论后发表'); mainInput().focus();
      };
      const onLoad = () => { cancelPick(); msg('页面已重新加载，请重新选取'); };
      const frame = ctx.viewport.querySelector('#prototype-frame');
      doc.addEventListener('mousemove', hover, true); doc.addEventListener('mouseleave', leave, true); doc.addEventListener('scroll', leave, true);
      doc.addEventListener('click', pick, true); doc.addEventListener('keydown', cancel, true); document.addEventListener('keydown', cancel, true); frame.addEventListener('load', onLoad);
      picking = () => {
        doc.removeEventListener('mousemove', hover, true); doc.removeEventListener('mouseleave', leave, true); doc.removeEventListener('scroll', leave, true);
        doc.removeEventListener('click', pick, true); doc.removeEventListener('keydown', cancel, true); document.removeEventListener('keydown', cancel, true); frame.removeEventListener('load', onLoad);
        doc.body.removeAttribute('data-pm-comment-picking'); box.remove(); style.remove();
      };
      const button = document.getElementById('comment-pick'); button.textContent = '取消选取'; button.setAttribute('aria-pressed', 'true');
      msg('请点击右侧原型元素，按 Esc 取消');
    }
    function clearPrdHighlights() {
      const root = document.getElementById('prd-preview-wrap'); if (!root) return;
      root.querySelectorAll('mark.comment-prd-highlight').forEach(mark => mark.replaceWith(...mark.childNodes)); root.normalize();
    }
    function textNodes(root) {
      const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode: node => node.parentElement.closest('script,style,button,.pm-comment-pin') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
      const nodes=[]; let node; while((node=walker.nextNode())) nodes.push(node); return nodes;
    }
    function findQuote(anchor,root) {
      const nodes=textNodes(root), text=nodes.map(n=>n.data).join(''), matches=[];
      let at=text.indexOf(anchor.exact); while(at>=0){ matches.push(at); at=text.indexOf(anchor.exact,at+1); }
      if (!matches.length) return null;
      const contextual=matches.filter(at => (!anchor.prefix || text.slice(Math.max(0,at-anchor.prefix.length),at)===anchor.prefix) && (!anchor.suffix || text.slice(at+anchor.exact.length,at+anchor.exact.length+anchor.suffix.length)===anchor.suffix));
      // Never silently jump to a different repeated paragraph after an edit.
      const start = contextual.length === 1 ? contextual[0] : matches.length === 1 && (anchor.occurrences || 1) === 1 ? matches[0] : null;
      if (start == null) return null;
      const end=start+anchor.exact.length; let offset=0; const ranges=[];
      nodes.forEach(node=>{ const next=offset+node.length; if(next>start&&offset<end){ const r=document.createRange();r.setStart(node,Math.max(0,start-offset));r.setEnd(node,Math.min(node.length,end-offset));ranges.push(r);} offset=next; });
      return ranges;
    }
    function highlightPrd(anchor) {
      clearPrdHighlights(); const root=document.getElementById('prd-preview-wrap'); if(!root) return false;
      const ranges=findQuote(anchor,root); if(!ranges) return false;
      ranges.reverse().forEach(range=>{const mark=document.createElement('mark');mark.className='comment-prd-highlight'; range.surroundContents(mark);});
      const first=root.querySelector('.comment-prd-highlight'); if(first) first.scrollIntoView({block:'center'}); return true;
    }
    function captureSelection() {
      const root=document.getElementById('prd-preview-wrap'), selection=window.getSelection();
      selectionAction.hidden=true; savedSelection=null;
      if(!root||!selection||!selection.rangeCount||selection.isCollapsed||root.offsetParent===null) return;
      const range=selection.getRangeAt(0); if(!root.contains(range.startContainer)||!root.contains(range.endContainer)) return;
      const exact=range.toString(); if(!exact.trim()||exact.length>2000) return;
      const before=document.createRange();before.selectNodeContents(root);before.setEnd(range.startContainer,range.startOffset);
      const start=before.toString().length, text=root.textContent;
      let heading=''; const headings=[...root.querySelectorAll('h1,h2,h3,h4')]; headings.forEach(el=>{if(el.compareDocumentPosition(range.startContainer)&Node.DOCUMENT_POSITION_FOLLOWING) heading=el.textContent;});
      let occurrences=0,at=text.indexOf(exact);while(at>=0){occurrences++;at=text.indexOf(exact,at+1);}
      savedSelection={type:'prd',exact,prefix:text.slice(Math.max(0,start-80),start),suffix:text.slice(start+exact.length,start+exact.length+80),start,occurrences,heading};
      const rect=range.getBoundingClientRect(); selectionAction.style.left=Math.max(8,Math.min(rect.left,innerWidth-160))+'px'; selectionAction.style.top=Math.max(8,Math.min(rect.bottom+6,innerHeight-45))+'px';selectionAction.hidden=false;
    }
    async function locate(id) {
      const c=comments.find(c=>c.id===id);if(!c)return;
      const rootComment=c.parent_id?comments.find(p=>p.id===c.parent_id):c, anchor=rootComment&&rootComment.anchor;
      cancelPick();closeMenu();focusCard(id);
      if(!anchor){msg('这条评论未关联具体位置');return;}
      if(anchor.type==='prd'){
        if(!can('prd.requirement_doc.view')){msg('无 PRD 查看权限');return;}
        if(!document.getElementById('prd-preview-wrap')) await ctx.showPrd();
        else ctx.readPrd();
        ctx.activateTab('comment');focusCard(id);
        msg(highlightPrd(anchor)?'已定位到 PRD 原文':'定位内容已变更，原文已删除或无法唯一匹配');
      }else{
        if(!can('prd.prototype.page.view')){msg('无原型查看权限');return;}
        const page=ctx.getPages().find(p=>p.file===anchor.pageFile&&p.kind!=='axure');
        if(!page){msg('定位页面已被删除，评论已保留');return;}
        if(!ctx.getPage()||ctx.getPage().file!==page.file||!frameDoc()){
          ctx.showPrototype(page); const frame=ctx.viewport.querySelector('#prototype-frame');
          if(frame) await new Promise(resolve=>{const timer=setTimeout(resolve,8000);frame.addEventListener('load',()=>{clearTimeout(timer);resolve();},{once:true});});
        }
        ctx.activateTab('comment');focusCard(id);paintPins();
        const doc=frameDoc();if(!doc){msg('无法访问定位页面');return;}
        const target = elementFor(anchor, doc);
        msg(anchor.selector && (!target || (anchor.text && target.textContent.trim().slice(0,300) !== anchor.text)) ? '定位内容已变更，已展示原区域供参考' : '已定位到原型' + (anchor.mode === 'element' ? '元素' : '区域'));
        const pin=[...doc.querySelectorAll('.pm-comment-pin')].find(el=>el.dataset.commentId===rootComment.id);if(pin)pin.scrollIntoView({block:'center'});
      }
    }
    function wireViewport() {
      cancelPick();selectionAction.hidden=true;
      const frame=ctx.viewport.querySelector('#prototype-frame');
      if (frame !== observedFrame) {
        frameCleanup(); observedFrame = frame;
        let stopTracking = () => {};
        const track = () => {
          cancelPick(); stopTracking();
          const doc = frameDoc(); if (!doc) return;
          const win = doc.defaultView, observer = new ResizeObserver(paintPins);
          observer.observe(doc.documentElement); observer.observe(doc.body);
          win.addEventListener('resize', paintPins); doc.addEventListener('scroll', paintPins, true);
          stopTracking = () => { observer.disconnect(); win.removeEventListener('resize', paintPins); doc.removeEventListener('scroll', paintPins, true); };
          paintPins();
        };
        if (frame) { frame.addEventListener('load', track); track(); }
        frameCleanup = () => { stopTracking(); if (frame) frame.removeEventListener('load', track); };
      }
      paintPins();
    }
    function init() {
      if(ctx.shareMode)return;
      const form=document.getElementById('comment-form'),top=document.querySelector('.comment-panel-top');
      if(top)top.querySelector('.hint').textContent='选取原型元素或选择 PRD 文字添加定位评论；输入 @ 提醒成员。';
      if(!can('prd.prototype.comment.create')&&!can('prd.prototype.comment.reply'))form.hidden=true;
      imageViewer=document.createElement('dialog');imageViewer.className='comment-image-viewer';imageViewer.setAttribute('aria-label','查看评论图片');
      imageViewer.innerHTML='<button type="button" aria-label="关闭图片">关闭 ×</button><img alt="评论图片">';document.body.appendChild(imageViewer);
      imageViewer.querySelector('button').onclick=()=>imageViewer.close();
      imageViewer.onclick=ev=>{if(ev.target===imageViewer)imageViewer.close();};
      imageViewer.addEventListener('close',()=>imageViewer.querySelector('img').removeAttribute('src'));
      menu=document.createElement('div');menu.className='comment-mention-picker';menu.role='listbox';menu.hidden=true;document.body.appendChild(menu);
      selectionAction=document.createElement('button');selectionAction.type='button';selectionAction.className='comment-selection-action';selectionAction.textContent='评论所选文字';selectionAction.hidden=true;document.body.appendChild(selectionAction);
      if(can('prd.prototype.comment.create')){
        top.insertAdjacentHTML('beforeend','<div class="comment-tools"><button type="button" id="comment-pick" aria-pressed="false">选取元素</button><button type="button" id="comment-prd">PRD 选文评论</button></div>');
        form.insertAdjacentHTML('afterbegin','<div class="comment-draft" id="comment-draft" hidden></div><div class="comment-tools"><button type="button" id="comment-at">@ 成员</button></div><div class="comment-tools__hint">可直接粘贴图片，每条最多 4 张，单张不超过 2MB</div>');
        document.getElementById('comment-pick').onclick=beginPick;
        document.getElementById('comment-prd').onclick=async()=>{cancelPick();await ctx.showPrd();ctx.activateTab('comment');msg('在右侧 PRD 正文中选择文字，再点击“评论所选文字”');};
        document.getElementById('comment-at').onclick=()=>startMention(mainInput());
        selectionAction.onmousedown=ev=>ev.preventDefault();selectionAction.onclick=()=>{if(!savedSelection)return;draft=savedSelection;drawDraft();highlightPrd(draft);selectionAction.hidden=true;ctx.activateTab('comment');mainInput().focus();};
        document.addEventListener('mouseup',()=>setTimeout(captureSelection,0));
        document.addEventListener('keyup',ev=>{if(ev.shiftKey)setTimeout(captureSelection,0);});
      }else{mainInput().hidden=true;document.getElementById('comment-submit').hidden=true;}
      const author=document.getElementById('comment-author');try{author.value=ctx.viewerName||localStorage.getItem('pm_comment_author')||'';}catch{author.value=ctx.viewerName||'';}
      wireInput(mainInput());mainInput().placeholder='写下评论，支持粘贴图片、输入 @ 提醒成员…';
      document.getElementById('comment-submit').onclick=()=>post('',mainInput(),document.getElementById('comment-submit'));
      document.addEventListener('mousedown',ev=>{if(menu&&!menu.contains(ev.target)&&ev.target!==menuInput)closeMenu();});
      window.addEventListener('resize',()=>{closeMenu();paintPins();});
      new MutationObserver(wireViewport).observe(ctx.viewport,{childList:true});
      load();
    }
    async function open() {
      await load();
      const id=new URLSearchParams(location.search).get('commentId');
      if(id&&!selectedId){if(comments.some(c=>c.id===id))await locate(id);else msg('该评论已删除或无权查看');}
    }
    return {init,open,cancelPick};
  }
  global.PMComments={create};
})(window);
