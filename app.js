/* 灯下 · 朋友清单
   纯前端单机应用：所有数据保存在 localStorage，不发起任何网络请求。 */
(function () {
  'use strict';

  var STORE_KEY = 'lamp_friends_v1';
  var BOOST = 3;                 // 每次「亲近一下」增加的亲密度
  var MAX_SUB = 12;              // 每位朋友最多可添加的自定义值 / 文本段数量
  var NOTE_LIMIT = 100;

  // 兼容较老的移动浏览器内核（微信 X5 等）
  if (window.NodeList && !NodeList.prototype.forEach) {
    NodeList.prototype.forEach = Array.prototype.forEach;
  }

  var $ = function (id) { return document.getElementById(id); };
  var state = { friends: [], query: '', filter: 'all', sort: 'intimacy' };
  var draft = null;
  var toastTimer = null;

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uid() {
    return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function clamp(n, lo, hi) {
    n = Number(n);
    if (!isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, Math.round(n)));
  }
  function rank(v) {
    if (v < 20) return '初识';
    if (v < 40) return '点头之交';
    if (v < 60) return '熟络';
    if (v < 80) return '亲近';
    return '交心';
  }
  function relTime(ts) {
    if (!ts) return '尚未记录';
    var d = Date.now() - ts;
    if (d < 0) d = 0;
    var min = Math.floor(d / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return min + ' 分钟前';
    var h = Math.floor(min / 60);
    if (h < 24) return h + ' 小时前';
    var day = Math.floor(h / 24);
    if (day < 30) return day + ' 天前';
    if (day < 365) return Math.floor(day / 30) + ' 个月前';
    var dt = new Date(ts);
    return dt.getFullYear() + '/' + (dt.getMonth() + 1) + '/' + dt.getDate();
  }
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2600);
  }
  function show(id) { $(id).hidden = false; }
  function hide(id) { $(id).hidden = true; }
  function setRangeFill(el) {
    var min = Number(el.min) || 0, max = Number(el.max) || 100;
    el.style.setProperty('--fill', ((Number(el.value) - min) / (max - min) * 100) + '%');
  }
  function sparkAt(evt) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var x = evt && evt.clientX ? evt.clientX : window.innerWidth / 2;
    var y = evt && evt.clientY ? evt.clientY : window.innerHeight / 2;
    var layer = $('sparkLayer');
    for (var i = 0; i < 8; i++) {
      var s = document.createElement('span');
      s.className = 'spark';
      s.style.left = x + 'px';
      s.style.top = y + 'px';
      s.style.setProperty('--dx', (Math.random() * 130 - 65) + 'px');
      s.style.setProperty('--dy', (-40 - Math.random() * 100) + 'px');
      s.style.animationDelay = (i * 28) + 'ms';
      layer.appendChild(s);
      (function (node) { setTimeout(function () { node.remove(); }, 1100); })(s);
    }
  }

  /* ---------------- 数据 ---------------- */
  function normalize(raw) {
    var now = Date.now();
    var f = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
      name: String(raw.name == null ? '' : raw.name).slice(0, 24),
      background: String(raw.background == null ? '' : raw.background).slice(0, 600),
      intimacy: clamp(raw.intimacy, 0, 100),
      dim: !!raw.dim,
      values: [], notes: [],
      createdAt: Number(raw.createdAt) || now,
      updatedAt: Number(raw.updatedAt) || now,
      lastTouch: Number(raw.lastTouch) || 0
    };
    if (Array.isArray(raw.values)) {
      raw.values.slice(0, MAX_SUB).forEach(function (v) {
        f.values.push({
          id: typeof v.id === 'string' && v.id ? v.id : uid(),
          name: String(v.name == null ? '' : v.name).slice(0, 16),
          value: clamp(v.value, 0, 100)
        });
      });
    }
    if (Array.isArray(raw.notes)) {
      raw.notes.slice(0, MAX_SUB).forEach(function (n) {
        f.notes.push({
          id: typeof n.id === 'string' && n.id ? n.id : uid(),
          name: String(n.name == null ? '' : n.name).slice(0, 16),
          text: String(n.text == null ? '' : n.text).slice(0, NOTE_LIMIT)
        });
      });
    }
    return f;
  }
  function blankFriend() {
    return {
      id: uid(), name: '', background: '', intimacy: 0, dim: false,
      values: [], notes: [], createdAt: Date.now(), updatedAt: Date.now(), lastTouch: 0
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      var arr = Array.isArray(data) ? data : (data && Array.isArray(data.friends) ? data.friends : []);
      return arr.filter(function (x) { return x && typeof x === 'object'; }).map(normalize);
    } catch (e) {
      return [];
    }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state.friends));
      return true;
    } catch (e) {
      toast('保存失败：浏览器禁止了本地存储，请检查无痕模式或隐私设置');
      return false;
    }
  }
  function find(id) {
    for (var i = 0; i < state.friends.length; i++) if (state.friends[i].id === id) return state.friends[i];
    return null;
  }

  /* ---------------- 渲染 ---------------- */
  function visibleFriends() {
    var q = state.query.trim().toLowerCase();
    var list = state.friends.filter(function (f) {
      if (state.filter === 'lit' && f.dim) return false;
      if (state.filter === 'dim' && !f.dim) return false;
      if (!q) return true;
      var hay = [f.name, f.background];
      f.values.forEach(function (v) { hay.push(v.name); });
      f.notes.forEach(function (n) { hay.push(n.name, n.text); });
      return hay.join(' ').toLowerCase().indexOf(q) !== -1;
    });
    var s = state.sort;
    list.sort(function (a, b) {
      if (s === 'recent') return (b.lastTouch || b.createdAt) - (a.lastTouch || a.createdAt);
      if (s === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      if (s === 'oldest') return a.createdAt - b.createdAt;
      return (b.intimacy - a.intimacy) || (b.updatedAt - a.updatedAt);
    });
    return list;
  }
  function renderStats() {
    var n = state.friends.length;
    var dim = state.friends.filter(function (f) { return f.dim; }).length;
    var sum = state.friends.reduce(function (a, f) { return a + f.intimacy; }, 0);
    $('statTotal').textContent = n;
    $('statLit').textContent = n - dim;
    $('statDim').textContent = dim;
    $('statAvg').textContent = n ? Math.round(sum / n) : 0;
  }
  function cardHTML(f) {
    var circ = 2 * Math.PI * 26;
    var dash = (f.intimacy / 100) * circ;
    var bars = f.values.slice(0, 3).map(function (v) {
      return '<div class="mini-bar"><span class="mini-bar-name" title="' + esc(v.name) + '">' + esc(v.name || '未命名') + '</span>' +
        '<span class="mini-bar-track"><span class="mini-bar-fill" style="width:' + v.value + '%"></span></span>' +
        '<span class="mini-bar-val">' + v.value + '</span></div>';
    }).join('');
    var notes = f.notes.slice(0, 2).map(function (n) {
      return '<div class="note-text">' + (n.name ? '<b>' + esc(n.name) + '</b>' : '') + esc(n.text) + '</div>';
    }).join('');
    var hiddenCount = (f.values.length > 3 ? f.values.length - 3 : 0) + (f.notes.length > 2 ? f.notes.length - 2 : 0);
    var meta = f.dim
      ? '<span class="dim-tag">● 灯熄着</span><span>最近互动 ' + relTime(f.lastTouch || f.createdAt) + '</span>'
      : '<span>' + rank(f.intimacy) + '</span><span>互动于 ' + relTime(f.lastTouch || f.createdAt) + '</span>';

    return '<article class="card' + (f.dim ? ' is-dim' : '') + '" data-id="' + esc(f.id) + '">' +
      '<div class="card-top">' +
        '<span class="lamp-dot" aria-hidden="true"></span>' +
        '<div class="card-id"><h3 class="card-name" title="' + esc(f.name) + '">' + esc(f.name) + '</h3>' +
          '<div class="card-meta">' + meta + '</div></div>' +
        '<div class="ring-wrap"><svg class="ring" viewBox="0 0 62 62" aria-hidden="true">' +
          '<circle class="ring-track" cx="31" cy="31" r="26" fill="none" stroke-width="4"/>' +
          '<circle class="ring-progress" cx="31" cy="31" r="26" fill="none" stroke-width="4" ' +
            'stroke-dasharray="' + dash.toFixed(2) + ' ' + circ.toFixed(2) + '"/></svg>' +
          '<span class="ring-num">' + f.intimacy + '</span></div>' +
      '</div>' +
      '<p class="card-bg' + (f.background ? '' : ' is-placeholder') + '">' +
        (f.background ? esc(f.background) : '还没写下背景资料') + '</p>' +
      (bars ? '<div class="mini-bars">' + bars + '</div>' : '') +
      (notes ? '<div class="notes-preview">' + notes + '</div>' : '') +
      (hiddenCount ? '<div class="more-hint" style="margin-top:8px">还有 ' + hiddenCount + ' 项内容，点「编辑」查看</div>' : '') +
      '<div class="card-foot">' +
        '<button type="button" class="btn btn-primary" data-act="boost"' + (f.intimacy >= 100 ? ' title="已满 100"' : '') + '>♡ 亲近一下 +' + BOOST + '</button>' +
        '<button type="button" class="btn btn-ghost" data-act="dim">' + (f.dim ? '把灯点亮' : '熄灯') + '</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn btn-ghost" data-act="edit">编辑</button>' +
        '<button type="button" class="icon-btn" data-act="del" aria-label="删除 ' + esc(f.name) + '" title="删除">✕</button>' +
      '</div></article>';
  }
  function render() {
    renderStats();
    var list = visibleFriends();
    $('grid').innerHTML = list.map(cardHTML).join('');
    var empty = $('empty');
    if (list.length) { empty.hidden = true; return; }
    var hasAny = state.friends.length > 0;
    $('emptyTitle').textContent = hasAny ? '没有找到匹配的朋友' : '这里还没有亮着的灯';
    $('emptyHint').textContent = hasAny
      ? '换个关键词，或者把筛选切回「全部」。'
      : '添加第一位朋友，把关于 ta 的事慢慢记下来。';
    $('btnEmptyAdd').textContent = hasAny ? '清除筛选' : '＋ 添加朋友';
    $('btnEmptyAdd').dataset.mode = hasAny ? 'reset' : 'add';
    empty.hidden = false;
  }

  /* ---------------- 卡片操作 ---------------- */
  function boost(id, evt) {
    var f = find(id);
    if (!f) return;
    if (f.intimacy >= 100) { toast('亲密度已经满啦，剩下的交给时间'); return; }
    var wasDim = f.dim;
    f.intimacy = Math.min(100, f.intimacy + BOOST);
    f.dim = false;
    f.lastTouch = Date.now();
    f.updatedAt = Date.now();
    save(); render(); sparkAt(evt);
    toast(wasDim ? '灯重新亮了 · 亲密度 +' + BOOST : '亲密度 +' + BOOST + ' · 现在是「' + rank(f.intimacy) + '」');
  }
  function toggleDim(id) {
    var f = find(id);
    if (!f) return;
    f.dim = !f.dim;
    f.updatedAt = Date.now();
    save(); render();
    toast(f.dim ? '灯熄了，就先放一放吧' : '灯亮了，' + f.name + ' 回到清单里');
  }
  function confirmDialog(title, text, actions) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    var box = $('confirmActions');
    box.innerHTML = '';
    actions.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (a.style || 'btn-ghost');
      b.textContent = a.label;
      b.addEventListener('click', function () { hide('confirmOverlay'); if (a.onClick) a.onClick(); });
      box.appendChild(b);
    });
    show('confirmOverlay');
  }
  function askDelete(id) {
    var f = find(id);
    if (!f) return;
    confirmDialog('删除 ' + f.name + '？',
      '删除后，这位朋友的所有资料、亲密度、自定义值和文本段都会被彻底移除，本地存储里不会留下任何记录，也无法撤销。',
      [
        { label: '取消' },
        { label: '确认删除', style: 'btn-danger', onClick: function () {
          state.friends = state.friends.filter(function (x) { return x.id !== id; });
          save(); render();
          if (!$('editorOverlay').hidden) closeEditor();
          toast('已删除，没有留下记录');
        }}
      ]);
  }

  /* ---------------- 编辑抽屉 ---------------- */
  function openEditor(id) {
    var f = id ? find(id) : null;
    draft = f ? JSON.parse(JSON.stringify(f)) : blankFriend();
    draft.__isNew = !f;
    $('editorTitle').textContent = f ? '编辑 · ' + f.name : '添加朋友';
    $('editorSub').textContent = f ? '改完记得保存，资料只留在这台浏览器' : '记下你愿意记住的部分';
    $('btnDelete').hidden = !f;
    $('fName').value = draft.name;
    $('fBackground').value = draft.background;
    $('bgCount').textContent = draft.background.length;
    $('fIntimacy').value = draft.intimacy;
    setRangeFill($('fIntimacy'));
    updateIntimacyReadout();
    $('fDim').setAttribute('aria-checked', draft.dim ? 'true' : 'false');
    renderSubLists();
    show('editorOverlay');
    $('drawerBody').scrollTop = 0;
    setTimeout(function () { $('fName').focus(); }, 60);
  }
  function closeEditor() { hide('editorOverlay'); draft = null; }
  function updateIntimacyReadout() {
    $('fIntimacyVal').textContent = draft.intimacy;
    $('fIntimacyRank').textContent = rank(draft.intimacy);
  }
  function renderSubLists() {
    var vb = $('valuesList');
    vb.innerHTML = draft.values.length ? draft.values.map(function (v) {
      return '<div class="sub-item" data-id="' + esc(v.id) + '">' +
        '<div class="sub-item-top">' +
          '<input type="text" maxlength="16" placeholder="给这个值取个名字" value="' + esc(v.name) + '" data-k="vname" aria-label="值的名称">' +
          '<button type="button" class="sub-del" data-k="vdel" aria-label="删除这个值">✕</button>' +
        '</div>' +
        '<div class="sub-value"><input type="range" min="0" max="100" step="1" value="' + v.value + '" data-k="vval" aria-label="数值">' +
          '<b>' + v.value + '</b></div>' +
      '</div>';
    }).join('') : '<div class="sub-empty">还没有自定义值，点右上「＋ 加一个值」</div>';
    vb.querySelectorAll('input[type=range]').forEach(setRangeFill);

    var nb = $('notesList');
    nb.innerHTML = draft.notes.length ? draft.notes.map(function (n) {
      return '<div class="sub-item" data-id="' + esc(n.id) + '">' +
        '<div class="sub-item-top">' +
          '<input type="text" maxlength="16" placeholder="小标题（可留空）" value="' + esc(n.name) + '" data-k="nname" aria-label="文本段标题">' +
          '<button type="button" class="sub-del" data-k="ndel" aria-label="删除这段">✕</button>' +
        '</div>' +
        '<textarea rows="2" maxlength="' + NOTE_LIMIT + '" placeholder="100 字以内" data-k="ntext" aria-label="文本内容">' + esc(n.text) + '</textarea>' +
        '<div class="sub-count"><span>' + n.text.length + '</span>/' + NOTE_LIMIT + '</div>' +
      '</div>';
    }).join('') : '<div class="sub-empty">还没有文本段，点右上「＋ 加一段」</div>';
  }
  function saveEditor() {
    if (!draft) return;
    var name = $('fName').value.trim();
    if (!name) { toast('先给这位朋友写个名字吧'); $('fName').focus(); return; }
    draft.name = name;
    draft.updatedAt = Date.now();
    var isNew = draft.__isNew;
    delete draft.__isNew;
    if (isNew) state.friends.unshift(draft);
    else {
      for (var i = 0; i < state.friends.length; i++) {
        if (state.friends[i].id === draft.id) { state.friends[i] = draft; break; }
      }
    }
    save(); closeEditor(); render();
    toast(isNew ? '已添加 ' + name : '已保存 ' + name + ' 的资料');
  }

  /* ---------------- 备份 ---------------- */
  function exportData() {
    var payload = { app: '灯下 · 朋友清单', version: 1, exportedAt: new Date().toISOString(), friends: state.friends };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var d = new Date();
    a.href = url;
    a.download = '灯下-朋友清单-' + d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('备份文件已下载，建议存到微信之外的位置');
  }
  function applyImport(list, mode) {
    var incoming = list.map(normalize);
    if (mode === 'overwrite') state.friends = incoming;
    else {
      var ids = {};
      state.friends.forEach(function (f) { ids[f.id] = true; });
      incoming.forEach(function (f) { if (!ids[f.id]) { state.friends.push(f); ids[f.id] = true; } });
    }
    save(); render();
    toast('已导入 ' + incoming.length + ' 位朋友（' + (mode === 'overwrite' ? '覆盖' : '合并') + '）');
  }
  function handleImportFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result)); }
      catch (e) { toast('文件不是有效的 JSON 备份'); return; }
      var arr = Array.isArray(data) ? data : (data && data.friends);
      if (!Array.isArray(arr)) { toast('备份文件里没有找到朋友列表'); return; }
      var list = arr.filter(function (x) { return x && typeof x === 'object' && x.name; });
      if (!list.length) { toast('备份文件里没有可导入的朋友'); return; }
      confirmDialog('读入 ' + list.length + ' 位朋友',
        '要覆盖当前清单，还是只把不重复的朋友合并进来？覆盖会移除现有的 ' + state.friends.length + ' 位朋友，操作不可撤销。',
        [
          { label: '取消' },
          { label: '合并', onClick: function () { applyImport(list, 'merge'); } },
          { label: '覆盖导入', style: 'btn-danger', onClick: function () { applyImport(list, 'overwrite'); } }
        ]);
    };
    reader.onerror = function () { toast('读取文件失败'); };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------------- 事件 ---------------- */
  function bind() {
    $('btnAdd').addEventListener('click', function () { openEditor(null); });
    $('btnEmptyAdd').addEventListener('click', function () {
      if ($('btnEmptyAdd').dataset.mode === 'reset') {
        state.query = ''; state.filter = 'all';
        $('search').value = '';
        document.querySelectorAll('#filterChips .chip').forEach(function (c) {
          c.classList.toggle('is-active', c.dataset.filter === 'all');
        });
        render();
      } else openEditor(null);
    });
    $('btnNotice').addEventListener('click', function () { show('noticeOverlay'); });
    $('btnNoticeFooter').addEventListener('click', function () { show('noticeOverlay'); });
    $('btnNoticeOk').addEventListener('click', function () { hide('noticeOverlay'); });

    $('btnExport').addEventListener('click', exportData);
    $('btnImport').addEventListener('click', function () { $('importFile').click(); });
    $('importFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) handleImportFile(e.target.files[0]);
      e.target.value = '';
    });

    $('search').addEventListener('input', function (e) { state.query = e.target.value; render(); });
    $('sort').addEventListener('change', function (e) { state.sort = e.target.value; render(); });
    $('filterChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip');
      if (!c) return;
      state.filter = c.dataset.filter;
      document.querySelectorAll('#filterChips .chip').forEach(function (x) { x.classList.toggle('is-active', x === c); });
      render();
    });

    $('grid').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var id = btn.closest('.card').dataset.id;
      var act = btn.dataset.act;
      if (act === 'boost') boost(id, e);
      else if (act === 'dim') toggleDim(id);
      else if (act === 'edit') openEditor(id);
      else if (act === 'del') askDelete(id);
    });

    $('btnEditorClose').addEventListener('click', closeEditor);
    $('btnCancel').addEventListener('click', closeEditor);
    $('btnSave').addEventListener('click', saveEditor);
    $('btnDelete').addEventListener('click', function () { if (draft) askDelete(draft.id); });

    $('fName').addEventListener('input', function (e) { if (draft) draft.name = e.target.value; });
    $('fBackground').addEventListener('input', function (e) {
      if (draft) draft.background = e.target.value;
      $('bgCount').textContent = e.target.value.length;
    });
    $('fIntimacy').addEventListener('input', function (e) {
      if (!draft) return;
      draft.intimacy = clamp(e.target.value, 0, 100);
      setRangeFill(e.target); updateIntimacyReadout();
    });
    $('fDim').addEventListener('click', function () {
      if (!draft) return;
      draft.dim = !draft.dim;
      $('fDim').setAttribute('aria-checked', draft.dim ? 'true' : 'false');
    });
    $('btnAddValue').addEventListener('click', function () {
      if (!draft) return;
      if (draft.values.length >= MAX_SUB) { toast('每位朋友最多 ' + MAX_SUB + ' 个自定义值'); return; }
      draft.values.push({ id: uid(), name: '', value: 50 });
      renderSubLists();
      var last = $('valuesList').querySelector('.sub-item:last-child input[data-k=vname]');
      if (last) last.focus();
    });
    $('btnAddNote').addEventListener('click', function () {
      if (!draft) return;
      if (draft.notes.length >= MAX_SUB) { toast('每位朋友最多 ' + MAX_SUB + ' 个文本段'); return; }
      draft.notes.push({ id: uid(), name: '', text: '' });
      renderSubLists();
      var last = $('notesList').querySelector('.sub-item:last-child textarea');
      if (last) last.focus();
    });

    // 自定义值 / 文本段：输入时只更新草稿与局部显示，不重建 DOM，避免丢失焦点
    function subItemOf(el) { return el.closest('.sub-item'); }
    function byId(arr, id) {
      for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
      return null;
    }
    $('valuesList').addEventListener('input', function (e) {
      if (!draft) return;
      var el = e.target, item = subItemOf(el);
      if (!item) return;
      var v = byId(draft.values, item.dataset.id);
      if (!v) return;
      if (el.dataset.k === 'vname') v.name = el.value;
      if (el.dataset.k === 'vval') {
        v.value = clamp(el.value, 0, 100);
        setRangeFill(el);
        var b = item.querySelector('.sub-value b');
        if (b) b.textContent = v.value;
      }
    });
    $('notesList').addEventListener('input', function (e) {
      if (!draft) return;
      var el = e.target, item = subItemOf(el);
      if (!item) return;
      var n = byId(draft.notes, item.dataset.id);
      if (!n) return;
      if (el.dataset.k === 'nname') n.name = el.value;
      if (el.dataset.k === 'ntext') {
        n.text = el.value.slice(0, NOTE_LIMIT);
        var c = item.querySelector('.sub-count span');
        if (c) c.textContent = n.text.length;
      }
    });
    function subClick(e, kind) {
      if (!draft) return;
      var el = e.target.closest('[data-k]');
      if (!el) return;
      var item = subItemOf(el);
      if (!item) return;
      var arr = kind === 'v' ? draft.values : draft.notes;
      var key = kind === 'v' ? 'vdel' : 'ndel';
      if (el.dataset.k !== key) return;
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].id === item.dataset.id) { arr.splice(i, 1); break; }
      }
      renderSubLists();
    }
    $('valuesList').addEventListener('click', function (e) { subClick(e, 'v'); });
    $('notesList').addEventListener('click', function (e) { subClick(e, 'n'); });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('confirmOverlay').hidden) { hide('confirmOverlay'); return; }
      if (!$('editorOverlay').hidden) { closeEditor(); return; }
      if (!$('noticeOverlay').hidden) { hide('noticeOverlay'); }
    });
  }

  /* ---------------- 启动 ---------------- */
  bind();
  state.friends = load();
  render();
  show('noticeOverlay');   // 每次进入都提醒：数据只在本机，请勿清除缓存（尤其微信）
})();
