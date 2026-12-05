// Level editor (Phase 3): list of levels, the tile editor, the Rule checker panel.
(function (GS) {
  var el = GS.el, D = GS.data, api = GS.api, LV = window.GS_LEVELS;
  var S = GS.screens;
  var ZOOMS = [12, 16, 20, 24, 28, 32, 40, 48];
  var RULER = 20;       // px band above the grid with column numbers
  var MAX_UNDO = 100;
  var SAVE_DELAY = 3000;
  var TRACE = 'gs-lv-trace';

  function isDad() { return GS.who === 'dad'; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function back(href, text) { return el('a', { class: 'back', href: href }, GS.icon('back', 20), el('span', { text: text || 'Home' })); }
  function page(cls) { return el('div', { class: 'page ' + (cls || '') }); }
  function head(text, sub) { return el('header', { class: 'page-head' }, el('h1', { text: text }), sub ? el('p', { class: 'lede', text: sub }) : null); }
  function statusLine() {
    var n = el('p', { class: 'save-line', role: 'status', 'aria-live': 'polite' });
    function paint(s) { n.className = 'save-line ' + s.state; n.textContent = s.state === 'saving' ? 'Saving...' : s.state === 'saved' ? 'Saved' : s.state === 'error' ? s.msg : ''; }
    paint(api.status());
    n._off = api.onStatus(paint);
    return n;
  }
  function chip(status) {
    if (status === 'locked') return el('span', { class: 'chip locked' }, GS.seal('tiny'), el('span', { text: 'Locked' }));
    return el('span', { class: 'chip draft', text: 'Draft' });
  }
  function locked(title) {
    var root = page();
    root.appendChild(back('#/'));
    root.appendChild(head(title));
    root.appendChild(el('p', { class: 'empty-state', text: 'This tool opens when you reach M2 Teaching the Player. Dad marks M1 done to open it.' }));
    return { node: root };
  }
  function tutMapSketch() {
    var r = D.lockedRow('tut-map') || D.latest('tut-map');
    var id = r ? D.parse(r.value).sketchId : '';
    return id && D.sketch(id) ? id : '';
  }
  function writeLevel(uid, data, status, extra) {
    api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'level:' + uid, status: status,
      value: JSON.stringify(Object.assign({ name: data.name, w: data.w, h: data.h, rows: data.rows, sketchId: data.sketchId || '' }, extra || {})) });
  }

  // ---- drawing tiles (canvas), shared by the grid and the palette ----
  function colors() {
    var cs = getComputedStyle(document.documentElement);
    function v(n, d) { return (cs.getPropertyValue(n) || '').trim() || d; }
    return { ink: v('--ink', '#1B1D2A'), seal: v('--seal', '#CF3A22'), paper: v('--paper', '#E8E1CC'), card: v('--card', '#F3EDDA'), soft: v('--ink-soft', '#4B4D5A') };
  }
  function drawTile(g, ch, x, y, s, C) {
    var u = s / 16;
    g.save();
    if (ch === '#') {
      g.fillStyle = C.ink; g.fillRect(x, y, s, s);
    } else if (ch === '=') {
      g.fillStyle = C.ink; g.fillRect(x, y, s, Math.max(3, s * 0.3));
      g.fillStyle = C.paper; g.fillRect(x + 2 * u, y + s * 0.1, s - 4 * u, Math.max(1, u));
    } else if (ch === '^') {
      g.fillStyle = C.seal; g.strokeStyle = C.ink; g.lineWidth = Math.max(1, u);
      for (var i = 0; i < 2; i++) {
        g.beginPath(); g.moveTo(x + i * s / 2 + u, y + s); g.lineTo(x + i * s / 2 + s / 4, y + s * 0.3); g.lineTo(x + (i + 1) * s / 2 - u, y + s); g.closePath(); g.fill(); g.stroke();
      }
    } else if (ch === 'B') {
      g.fillStyle = C.ink; g.fillRect(x + u, y + s * 0.62, s - 2 * u, s * 0.22);
      g.fillRect(x + u, y + s * 0.35, 2 * u, s * 0.65); g.fillRect(x + s - 3 * u, y + s * 0.5, 2 * u, s * 0.5);
      g.fillStyle = C.seal; g.fillRect(x + 3.5 * u, y + s * 0.47, s * 0.45, s * 0.15);
    } else if (ch === 'a') {
      g.fillStyle = C.ink;
      [[0.25, 0.72, 0.2], [0.5, 0.68, 0.17], [0.75, 0.72, 0.2]].forEach(function (e) { g.beginPath(); g.ellipse(x + s * e[0], y + s * e[1], s * e[2], s * e[2] * 0.8, 0, 0, Math.PI * 2); g.fill(); });
      g.strokeStyle = C.ink; g.lineWidth = Math.max(1, u);
      g.beginPath(); g.moveTo(x + s * 0.88, y + s * 0.6); g.lineTo(x + s * 0.95, y + s * 0.38); g.stroke();
      g.fillStyle = C.paper; g.beginPath(); g.arc(x + s * 0.82, y + s * 0.68, Math.max(1, u * 0.9), 0, Math.PI * 2); g.fill();
    } else if (ch === 'S') {
      g.fillStyle = C.ink;
      g.fillRect(x + s * 0.38, y + s * 0.48, s * 0.24, s * 0.52);
      g.beginPath(); g.arc(x + s * 0.5, y + s * 0.42, s * 0.13, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(x + s * 0.1, y + s * 0.36); g.lineTo(x + s * 0.9, y + s * 0.36); g.lineTo(x + s * 0.5, y + s * 0.06); g.closePath(); g.fill();
      g.strokeStyle = C.seal; g.lineWidth = Math.max(1.5, u * 1.5);
      g.strokeRect(x + u * 0.8, y + u * 0.8, s - 1.6 * u, s - 1.6 * u);
    } else if (ch === 'E') {
      g.fillStyle = C.seal; g.strokeStyle = C.ink; g.lineWidth = Math.max(1.5, u * 1.5);
      g.beginPath(); g.moveTo(x + s * 0.2, y + s); g.lineTo(x + s * 0.2, y + s * 0.35); g.arc(x + s * 0.5, y + s * 0.35, s * 0.3, Math.PI, 0); g.lineTo(x + s * 0.8, y + s); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = C.ink; g.beginPath(); g.arc(x + s * 0.65, y + s * 0.66, Math.max(1, u), 0, Math.PI * 2); g.fill();
    } else if (ch === 'eraser') {
      g.translate(x + s / 2, y + s / 2); g.rotate(-0.6);
      g.fillStyle = C.card; g.strokeStyle = C.ink; g.lineWidth = Math.max(1.5, u * 1.5);
      g.fillRect(-s * 0.38, -s * 0.18, s * 0.76, s * 0.36); g.strokeRect(-s * 0.38, -s * 0.18, s * 0.76, s * 0.36);
      g.fillStyle = C.seal; g.fillRect(-s * 0.38, -s * 0.18, s * 0.28, s * 0.36);
    }
    g.restore();
  }

  // ---------------- Levels list ----------------
  function newLevelDialog() {
    var name = el('input', { class: 'field', id: 'nl-name', type: 'text', maxlength: 60, value: 'Tutorial fortress', autocomplete: 'off' });
    var w = el('input', { class: 'field', id: 'nl-w', type: 'number', inputmode: 'numeric', min: 30, max: 150, value: 60 });
    var h = el('input', { class: 'field', id: 'nl-h', type: 'number', inputmode: 'numeric', min: 12, max: 34, value: 17 });
    var msg = el('p', { class: 'inline-msg err', role: 'alert' });
    var dlg;
    var form = el('form', { class: 'apply-form', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var n = name.value.trim(), wv = parseInt(w.value, 10), hv = parseInt(h.value, 10);
      if (!n) { msg.textContent = 'Give the level a name.'; return; }
      if (!(wv >= 30 && wv <= 150)) { msg.textContent = 'Width must be from 30 to 150 tiles.'; return; }
      if (!(hv >= 12 && hv <= 34)) { msg.textContent = 'Height must be from 12 to 34 tiles.'; return; }
      var uid = GS.uid();
      writeLevel(uid, { name: n, w: wv, h: hv, rows: LV.blankRows(wv, hv), sketchId: tutMapSketch() }, 'draft');
      dlg.close();
      location.hash = '#/levels/' + uid;
    } },
      el('h2', { text: 'New level' }),
      el('label', { class: 'label', for: 'nl-name', text: 'Name' }), name,
      el('div', { class: 'size-pair' },
        el('div', null, el('label', { class: 'label', for: 'nl-w', text: 'Width (30 to 150 tiles)' }), w),
        el('div', null, el('label', { class: 'label', for: 'nl-h', text: 'Height (12 to 34 tiles)' }), h)),
      msg,
      el('div', { class: 'row end' },
        el('button', { class: 'btn ghost', type: 'button', text: 'Not yet', onclick: function () { dlg.close(); } }),
        el('button', { class: 'btn seal-btn', type: 'submit', id: 'nl-make', text: 'Make the level' })));
    dlg = GS.dialog('New level', form);
  }
  GS.newLevelDialog = newLevelDialog; // also used by "+ New room" on the World map

  S.levels = function () {
    if (!D.unlocked('M2')) return locked('Level editor');
    var root = page('levels');
    root.appendChild(back('#/'));
    root.appendChild(head('Level editor', 'Build a level from tiles, check it against design rules, then play it.'));
    root.appendChild(el('div', { class: 'row' }, el('button', { class: 'btn seal-btn', type: 'button', id: 'new-level', onclick: newLevelDialog }, GS.icon('plus', 20), el('span', { text: 'New level' }))));
    var list = D.levels();
    if (!list.length) root.appendChild(el('p', { class: 'empty-state', text: 'No levels yet. Tap New level to start building the tutorial fortress.' }));
    var ul = el('ul', { class: 'req-list lv-list' });
    list.forEach(function (l) {
      ul.appendChild(el('li', null, el('a', { class: 'req-row', href: '#/levels/' + l.uid, 'data-uid': l.uid },
        el('span', { class: 'req-title', text: l.data.name }),
        el('span', { class: 'muted', text: l.data.w + ' × ' + l.data.h + ' tiles' }),
        el('span', { class: 'muted lv-when', text: 'Edited ' + GS.fmtDate(l.ts) }),
        chip(l.status))));
    });
    root.appendChild(ul);
    return { node: root };
  };

  // ---------------- The editor ----------------
  S.levelEdit = function (uid, ctx) {
    if (!D.unlocked('M2')) return locked('Level editor');
    var lv = D.level(uid);
    var root = page('level-edit');
    root.appendChild(back('#/levels', 'All levels'));
    if (!lv) {
      root.appendChild(head('That level is not here'));
      root.appendChild(el('p', { class: 'empty-state', text: 'It may have been deleted. Go back to the list and pick another one.' }));
      return { node: root };
    }
    var data = { name: lv.data.name, w: lv.data.w, h: lv.data.h, sketchId: lv.data.sketchId || tutMapSketch() };
    var grid = lv.data.rows.map(function (s) { return s.split(''); });
    var status = lv.status === 'locked' ? 'locked' : 'draft';
    var editing = status !== 'locked';
    var undo = [], redo = [];
    var dirty = false, timer = null;
    var tool = '#', forcedMove = false;
    var zi = lsGet('gs-lv-zoom') ? Math.max(0, Math.min(ZOOMS.length - 1, parseInt(lsGet('gs-lv-zoom'), 10) || 3)) : 3;
    var cell = ZOOMS[zi];
    var ruleOpts = D.levelRuleOpts();
    var result = null, openWhy = {};
    var trace = { show: true, opacity: 0.45 };
    try { Object.assign(trace, JSON.parse(lsGet(TRACE)) || {}); } catch (e) {}
    var offs = [];

    function rows() { return grid.map(function (r) { return r.join(''); }); }
    function snap() { return { w: data.w, h: data.h, rows: rows() }; }
    function restore(s) { data.w = s.w; data.h = s.h; grid = s.rows.map(function (r) { return r.split(''); }); sizeBoard(); }
    function levelNow() { return { name: data.name, w: data.w, h: data.h, rows: rows(), sketchId: data.sketchId }; }

    // ---- saving ----
    var hint = el('span', { class: 'lv-pending', 'aria-live': 'polite' });
    function saveDraft() {
      clearTimeout(timer); timer = null;
      if (!dirty) return;
      dirty = false; hint.textContent = ''; line.hidden = false;
      status = 'draft';
      writeLevel(uid, levelNow(), 'draft');
      paintHead();
    }
    function changed() {
      dirty = true;
      hint.textContent = 'Saves in a moment'; line.hidden = true;
      clearTimeout(timer);
      timer = setTimeout(saveDraft, SAVE_DELAY);
      scheduleRules();
      paintUndo();
    }
    // Name and sketch changes keep the status (a locked level stays locked).
    function saveMeta() {
      if (dirty) { saveDraft(); return; }
      writeLevel(uid, levelNow(), status);
      paintHead();
    }
    function onHide() { saveDraft(); }
    window.addEventListener('pagehide', onHide);

    // ---- header ----
    var title = el('h1', { class: 'lv-name' });
    var chipBox = el('span');
    var line = statusLine(); offs.push(line);
    function paintHead() {
      title.textContent = data.name;
      chipBox.textContent = ''; chipBox.appendChild(chip(status));
    }
    root.appendChild(el('header', { class: 'lv-head' }, el('div', { class: 'lv-title' }, title, chipBox), el('div', { class: 'lv-save' }, line, hint)));

    // ---- toolbar ----
    function tbtn(id, icon, text, fn, label) {
      return el('button', { class: 'btn small-tool', type: 'button', id: id, onclick: fn, 'aria-label': label || text }, icon ? GS.icon(icon, 20) : null, text ? el('span', { text: text }) : null);
    }
    var undoBtn = tbtn('lv-undo', 'undo', 'Undo', doUndo);
    var redoBtn = tbtn('lv-redo', 'redo', 'Redo', doRedo);
    var zoomOut = tbtn('lv-zoom-out', 'minus', '', function () { zoom(-1); }, 'Zoom out');
    var zoomIn = tbtn('lv-zoom-in', 'plus', '', function () { zoom(1); }, 'Zoom in');
    var zoomVal = el('span', { class: 'lv-zoom-val', 'aria-live': 'polite' });
    var traceBtn = tbtn('lv-trace', 'image', 'Trace my sketch', function () { tracePanel.hidden = !tracePanel.hidden; traceBtn.setAttribute('aria-expanded', tracePanel.hidden ? 'false' : 'true'); paintTrace(); });
    traceBtn.setAttribute('aria-expanded', 'false');
    var renameBtn = tbtn('lv-rename', 'pen', 'Rename', renameDialog);
    var resizeBtn = tbtn('lv-resize', 'resize', 'Resize', resizeDialog);
    var deleteBtn = tbtn('lv-delete', 'trash', 'Delete', deleteLevel);
    root.appendChild(el('div', { class: 'lv-tools' },
      el('div', { class: 'lv-group' }, undoBtn, redoBtn),
      el('div', { class: 'lv-group' }, zoomOut, zoomVal, zoomIn),
      el('div', { class: 'lv-group' }, traceBtn),
      el('div', { class: 'lv-group' }, renameBtn, resizeBtn, deleteBtn)));

    // ---- trace my sketch ----
    var tracePanel = el('section', { class: 'card lv-trace-panel', hidden: true, 'aria-label': 'Trace my sketch' });
    root.appendChild(tracePanel);
    var traceImg = el('img', { class: 'lv-sketch', alt: '', draggable: 'false' });
    var traceMsg = el('p', { class: 'inline-msg err', role: 'alert' });
    traceImg.addEventListener('error', function () { if (traceImg.getAttribute('src')) traceMsg.textContent = "That drawing can't load on this iPad right now. Check Wi-Fi, or pick another one."; });
    traceImg.addEventListener('load', function () { traceMsg.textContent = ''; });
    function paintTraceImg() {
      var s = data.sketchId ? D.sketch(data.sketchId) : null;
      var src = s ? api.imgUrl(s) : '';
      if (src) { if (traceImg.getAttribute('src') !== src) traceImg.src = src; } else traceImg.removeAttribute('src');
      traceImg.hidden = !src || !trace.show;
      traceImg.style.opacity = trace.opacity;
    }
    function paintTrace() {
      paintTraceImg();
      if (tracePanel.hidden) return;
      tracePanel.textContent = '';
      tracePanel.appendChild(el('h2', { class: 'small-h', text: 'Trace my sketch' }));
      var all = D.sketches();
      if (!all.length) {
        tracePanel.appendChild(el('p', null, 'Your sketchbook is empty. Add your fortress drawing in the ', el('a', { href: '#/sketchbook', text: 'Sketchbook' }), ' first.'));
        return;
      }
      tracePanel.appendChild(el('p', { class: 'muted', text: 'Pick a drawing. It shows behind the grid, stretched to the level size.' }));
      var ul = el('ul', { class: 'book-thumbs' });
      all.forEach(function (s) {
        var src = api.imgUrl(s), on = data.sketchId === s.id;
        ul.appendChild(el('li', null, el('button', { class: 'book-thumb' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-id': s.id,
          onclick: function () { data.sketchId = s.id; trace.show = true; keepTrace(); saveMeta(); paintTrace(); } },
          src ? el('img', { src: src, alt: '' }) : el('span', { class: 'noimg', text: 'Not here yet' }),
          el('span', { class: 'cap', text: s.title || 'Drawing' }))));
      });
      tracePanel.appendChild(ul);
      var showBtn = el('button', { class: 'btn', type: 'button', id: 'lv-trace-show', 'aria-pressed': trace.show ? 'true' : 'false', text: trace.show ? 'Hide the sketch' : 'Show the sketch',
        onclick: function () { trace.show = !trace.show; keepTrace(); paintTrace(); } });
      var op = el('input', { class: 'slider', id: 'lv-opacity', type: 'range', min: 0.1, max: 1, step: 0.05, value: trace.opacity, 'aria-label': 'How see-through the sketch is' });
      op.addEventListener('input', function () { trace.opacity = Number(op.value); keepTrace(); paintTraceImg(); });
      tracePanel.appendChild(el('div', { class: 'lv-trace-row' }, showBtn,
        el('label', { class: 'tune-label', for: 'lv-opacity', text: 'See-through' }), el('div', { class: 'slider-wrap' }, op)));
      tracePanel.appendChild(traceMsg);
    }
    function keepTrace() { lsSet(TRACE, JSON.stringify(trace)); }

    // ---- palette ----
    var lockBar = el('div', { class: 'lv-lockbar', role: 'status' });
    root.appendChild(lockBar);
    var palette = el('div', { class: 'lv-palette', role: 'radiogroup', 'aria-label': 'Tiles' });
    var palBtns = {};
    var C0 = colors();
    LV.TILES.concat([{ ch: 'move', key: 'move', name: 'Move' }]).forEach(function (t) {
      var ico;
      if (t.ch === 'move') ico = GS.icon('move', 30);
      else {
        ico = el('canvas', { width: 64, height: 64, class: 'pal-ico', 'aria-hidden': 'true' });
        var g = ico.getContext('2d');
        drawTile(g, t.ch === '.' ? 'eraser' : t.ch, 6, 6, 52, C0);
      }
      var b = el('button', { class: 'btn pal', type: 'button', role: 'radio', 'data-tile': t.key, 'aria-checked': 'false',
        onclick: function () { tool = t.ch; paintPalette(); } }, ico, el('span', { text: t.name }));
      palBtns[t.ch] = b;
      palette.appendChild(b);
    });
    function paintPalette() {
      Object.keys(palBtns).forEach(function (k) {
        var on = k === tool;
        palBtns[k].className = 'btn pal' + (on ? ' on' : '');
        palBtns[k].setAttribute('aria-checked', on ? 'true' : 'false');
        palBtns[k].disabled = !editing && k !== 'move';
      });
      board.classList.toggle('moving', tool === 'move' || !editing);
    }
    root.appendChild(palette);

    // ---- board ----
    var scroller = el('div', { class: 'lv-scroll', id: 'lv-scroll' });
    var board = el('div', { class: 'lv-board' });
    var canvas = el('canvas', { class: 'lv-canvas', id: 'lv-canvas', 'aria-label': 'Level grid. Tap or drag to paint tiles.' });
    var rulerCv = el('canvas', { class: 'lv-ruler', 'aria-hidden': 'true' });
    board.appendChild(rulerCv);
    board.appendChild(traceImg);
    board.appendChild(canvas);
    scroller.appendChild(board);
    var rulesBox = el('aside', { class: 'card lv-rules', 'aria-label': 'Rule checker' });
    root.appendChild(el('div', { class: 'lv-main' }, scroller, rulesBox));
    var g = canvas.getContext('2d'), rg = rulerCv.getContext('2d');
    var C = colors();

    function sizeBoard() {
      var cw = data.w * cell, ch = data.h * cell + RULER;
      var dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(15e6 / (cw * ch)));
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
      canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
      board.style.width = cw + 'px'; board.style.height = ch + 'px';
      traceImg.style.top = RULER + 'px'; traceImg.style.width = cw + 'px'; traceImg.style.height = (data.h * cell) + 'px';
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      var rd = Math.min(window.devicePixelRatio || 1, 3, 32000 / cw);
      rulerCv.width = Math.round(cw * rd); rulerCv.height = Math.round(RULER * rd);
      rulerCv.style.width = cw + 'px'; rulerCv.style.height = RULER + 'px';
      rg.setTransform(rd, 0, 0, rd, 0, 0);
      scroller.style.maxHeight = (ch + 6) + 'px';
      zoomVal.textContent = Math.round(cell / 24 * 100) + '%';
      zoomOut.disabled = zi === 0; zoomIn.disabled = zi === ZOOMS.length - 1;
      draw();
    }
    var drawQueued = false;
    function draw() {
      drawQueued = false;
      var cw = data.w * cell, chh = data.h * cell;
      g.clearRect(0, 0, cw, chh + RULER);
      // ruler: column numbers every 5, on its own canvas that stays at the top while scrolling
      rg.clearRect(0, 0, cw, RULER);
      rg.fillStyle = C.card; rg.fillRect(0, 0, cw, RULER);
      rg.fillStyle = C.soft; rg.font = '700 11px ' + getComputedStyle(document.body).fontFamily; rg.textBaseline = 'middle'; rg.textAlign = 'center';
      for (var c = 0; c < data.w; c++) {
        if ((c + 1) % 5 === 0 || c === 0) rg.fillText(String(c + 1), c * cell + cell / 2, RULER / 2);
      }
      rg.fillStyle = C.ink; rg.fillRect(0, RULER - 2, cw, 2);
      // grid lines
      g.save(); g.translate(0, RULER);
      g.lineWidth = 1;
      for (var x = 0; x <= data.w; x++) {
        g.strokeStyle = x % 5 === 0 ? 'rgba(128,128,128,.55)' : 'rgba(128,128,128,.25)';
        g.beginPath(); g.moveTo(x * cell + 0.5, 0); g.lineTo(x * cell + 0.5, chh); g.stroke();
      }
      for (var y = 0; y <= data.h; y++) {
        g.strokeStyle = 'rgba(128,128,128,.25)';
        g.beginPath(); g.moveTo(0, y * cell + 0.5); g.lineTo(cw, y * cell + 0.5); g.stroke();
      }
      for (var r = 0; r < data.h; r++) for (var c2 = 0; c2 < data.w; c2++) {
        var t = grid[r][c2];
        if (t !== '.') drawTile(g, t, c2 * cell, r * cell, cell, C);
      }
      // what the Rule checker points at
      if (result) {
        var m = result.marks;
        if (m.column >= 0) {
          g.fillStyle = 'rgba(207,58,34,.14)'; g.fillRect(m.column * cell, 0, cell, chh);
          g.strokeStyle = C.seal; g.lineWidth = 2; g.setLineDash([6, 4]);
          g.strokeRect(m.column * cell + 1, 1, cell - 2, chh - 2); g.setLineDash([]);
        }
        g.strokeStyle = C.seal; g.lineWidth = Math.max(2, cell / 10);
        m.cells.forEach(function (p) { g.beginPath(); g.arc(p.c * cell + cell / 2, p.r * cell + cell / 2, cell * 0.62, 0, Math.PI * 2); g.stroke(); });
      }
      g.restore();
      g.strokeStyle = C.ink; g.lineWidth = 2; g.strokeRect(1, RULER, cw - 2, chh - 1);
    }
    function queueDraw() { if (!drawQueued) { drawQueued = true; requestAnimationFrame(draw); } }

    function zoom(d) {
      var nz = Math.max(0, Math.min(ZOOMS.length - 1, zi + d));
      if (nz === zi) return;
      var fx = (scroller.scrollLeft + scroller.clientWidth / 2) / (data.w * cell);
      var fy = (scroller.scrollTop + scroller.clientHeight / 2) / (data.h * cell + RULER);
      zi = nz; cell = ZOOMS[zi]; lsSet('gs-lv-zoom', String(zi));
      sizeBoard();
      scroller.scrollLeft = fx * data.w * cell - scroller.clientWidth / 2;
      scroller.scrollTop = fy * (data.h * cell + RULER) - scroller.clientHeight / 2;
    }

    // ---- painting ----
    var pointers = {}, stroke = null, pan = null;
    function cellAt(e) {
      var r = canvas.getBoundingClientRect();
      var c = Math.floor((e.clientX - r.left) / cell), row = Math.floor((e.clientY - r.top - RULER) / cell);
      if (c < 0 || row < 0 || c >= data.w || row >= data.h) return null;
      return { c: c, r: row };
    }
    function put(p) {
      if (!p || grid[p.r][p.c] === tool) return false;
      if (tool === 'S') {
        for (var r = 0; r < data.h; r++) for (var c = 0; c < data.w; c++) if (grid[r][c] === 'S') grid[r][c] = '.';
      }
      grid[p.r][p.c] = tool;
      return true;
    }
    function paintLine(a, b) {
      var n = Math.max(Math.abs(b.c - a.c), Math.abs(b.r - a.r)), any = false;
      for (var i = 1; i <= n; i++) {
        var p = { c: Math.round(a.c + (b.c - a.c) * i / n), r: Math.round(a.r + (b.r - a.r) * i / n) };
        if (put(p)) any = true;
      }
      return any;
    }
    function midpoint() {
      var ids = Object.keys(pointers), x = 0, y = 0;
      ids.forEach(function (id) { x += pointers[id].x; y += pointers[id].y; });
      return { x: x / ids.length, y: y / ids.length };
    }
    function cancelStroke() {
      if (stroke && stroke.changed) { restore(stroke.before); }
      stroke = null;
    }
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var n = Object.keys(pointers).length;
      if (n >= 2 || tool === 'move' || !editing) {
        if (!editing && tool !== 'move' && n === 1) showLockedHint();
        cancelStroke();
        pan = midpoint();
        return;
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
      var p = cellAt(e);
      stroke = { id: e.pointerId, before: snap(), changed: false, last: p };
      if (p && put(p)) { stroke.changed = true; queueDraw(); }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (pan) {
        var m = midpoint();
        scroller.scrollLeft -= m.x - pan.x; scroller.scrollTop -= m.y - pan.y;
        pan = m;
        return;
      }
      if (!stroke || stroke.id !== e.pointerId) return;
      var p = cellAt(e);
      if (!p) return;
      var any = stroke.last ? paintLine(stroke.last, p) : put(p);
      stroke.last = p;
      if (any) { stroke.changed = true; queueDraw(); }
    });
    function endPointer(e) {
      if (!pointers[e.pointerId]) return;
      delete pointers[e.pointerId];
      if (stroke && stroke.id === e.pointerId) {
        if (stroke.changed) {
          undo.push(stroke.before); if (undo.length > MAX_UNDO) undo.shift();
          redo = [];
          changed();
        }
        stroke = null;
      }
      if (!Object.keys(pointers).length) pan = null;
      else if (pan) pan = midpoint();
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', function (e) { if (stroke && stroke.id === e.pointerId) cancelStroke(); queueDraw(); endPointer(e); });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    function doUndo() {
      if (!editing || !undo.length) return;
      redo.push(snap()); restore(undo.pop()); changed();
    }
    function doRedo() {
      if (!editing || !redo.length) return;
      undo.push(snap()); restore(redo.pop()); changed();
    }
    function paintUndo() {
      undoBtn.disabled = !editing || !undo.length;
      redoBtn.disabled = !editing || !redo.length;
    }
    function onKey(e) {
      var a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
    }
    window.addEventListener('keydown', onKey);

    // ---- rule checker ----
    var rulesQueued = false;
    function scheduleRules() { if (!rulesQueued) { rulesQueued = true; requestAnimationFrame(runRules); } }
    function runRules() {
      rulesQueued = false;
      try { result = LV.check(levelNow(), ruleOpts); }
      catch (e) { console.error(e); result = null; rulesBox.textContent = ''; rulesBox.appendChild(el('p', { class: 'inline-msg err', text: 'The Rule checker broke on this level: ' + e.message + '. Tell Dad.' })); return; }
      paintRules();
      queueDraw();
    }
    function paintRules() {
      rulesBox.textContent = '';
      var bad = result.rules.filter(function (r) { return !r.ok; }).length;
      rulesBox.appendChild(el('div', { class: 'lv-rules-head' }, el('h2', { text: 'Rule checker' }),
        el('span', { class: 'muted', text: bad ? bad + ' to look at' : 'All good' })));
      var ul = el('ul', { class: 'rule-list' });
      result.rules.forEach(function (r, i) {
        var open = !!openWhy[r.id];
        var li = el('li', { class: 'rule ' + (r.ok ? 'ok' : 'warn'), 'data-rule': r.id },
          el('span', { class: 'rule-mark', 'aria-hidden': 'true', text: r.ok ? '✓' : '!' }),
          el('div', { class: 'rule-body' },
            el('p', { class: 'rule-text' }, el('span', { class: 'sr', text: r.ok ? 'Good: ' : 'Look at this: ' }), r.text),
            r.link ? el('a', { class: 'rule-link', href: r.link, text: r.linkText || 'Open' }) : null),
          el('button', { class: 'btn ghost why-btn', type: 'button', 'aria-expanded': open ? 'true' : 'false', text: open ? 'Hide' : 'Why?',
            onclick: function () { openWhy[r.id] = !openWhy[r.id]; paintRules(); } }),
          open ? el('p', { class: 'rule-why', text: r.why }) : null);
        ul.appendChild(li);
      });
      rulesBox.appendChild(ul);
      rulesBox.appendChild(el('p', { class: 'muted rule-foot', text: 'The checker never stops you saving or playing. It only points at things.' }));
    }

    // ---- lock, play ----
    var actMsg = el('p', { class: 'inline-msg err', role: 'alert' });
    var lockBtn = el('button', { class: 'btn', type: 'button', id: 'lv-lock', onclick: async function () {
      if (!editing) { editing = true; paintMode(); return; }
      var ok = await GS.confirm({ title: 'Lock this level?', body: 'A locked level is your finished version. You can still change it later.', ok: 'Lock it in', cancel: 'Not yet' });
      if (!ok) return;
      clearTimeout(timer); timer = null; dirty = false; hint.textContent = ''; line.hidden = false;
      status = 'locked'; editing = false;
      writeLevel(uid, levelNow(), 'locked');
      paintHead(); paintMode();
    } });
    var playBtn = el('button', { class: 'btn seal-btn', type: 'button', id: 'lv-play', onclick: function () {
      if (!D.unlocked('M1')) { actMsg.textContent = 'The game opens at M1.'; return; }
      saveDraft();
      var err = GS.writeLevelLive({ uid: uid, data: levelNow() });
      if (err) { actMsg.textContent = err; return; }
      actMsg.textContent = '';
      location.hash = '#/play/level/' + uid;
    } }, GS.icon('play', 20), el('span', { text: 'Play this level' }));
    root.appendChild(el('div', { class: 'row actions sticky-actions lv-actions' }, lockBtn, playBtn, actMsg));

    function showLockedHint() { lockBar.classList.remove('flash'); void lockBar.offsetWidth; lockBar.classList.add('flash'); }
    function paintMode() {
      lockBtn.textContent = '';
      if (editing) { lockBtn.className = 'btn'; lockBtn.appendChild(GS.seal('tiny')); lockBtn.appendChild(el('span', { text: 'Lock it in' })); }
      else { lockBtn.className = 'btn'; lockBtn.appendChild(el('span', { text: 'Change this level' })); }
      lockBar.textContent = '';
      lockBar.hidden = editing;
      if (!editing) lockBar.appendChild(el('span', { text: 'This level is locked. Tap Change this level to paint again. You can still look around with Move.' }));
      if (!editing && tool !== 'move') { tool = 'move'; forcedMove = true; }
      if (editing && forcedMove) { tool = '#'; forcedMove = false; }
      renameBtn.disabled = false; resizeBtn.disabled = !editing; deleteBtn.disabled = false;
      paintPalette(); paintUndo();
    }

    // ---- rename, resize, delete ----
    function renameDialog() {
      var inp = el('input', { class: 'field', id: 'rn-name', type: 'text', maxlength: 60, value: data.name, autocomplete: 'off' });
      var msg = el('p', { class: 'inline-msg err', role: 'alert' });
      var dlg;
      dlg = GS.dialog('Rename', el('form', { onsubmit: function (e) {
        e.preventDefault();
        var n = inp.value.trim();
        if (!n) { msg.textContent = 'Give the level a name.'; return; }
        data.name = n; dlg.close(); saveMeta();
      } }, el('h2', { text: 'Rename the level' }), el('label', { class: 'label', for: 'rn-name', text: 'Name' }), inp, msg,
        el('div', { class: 'row end' }, el('button', { class: 'btn ghost', type: 'button', text: 'Not yet', onclick: function () { dlg.close(); } }),
          el('button', { class: 'btn seal-btn', type: 'submit', text: 'Save the name' }))));
    }
    function resizeDialog() {
      var w = el('input', { class: 'field', id: 'rs-w', type: 'number', inputmode: 'numeric', min: 30, max: 150, value: data.w });
      var h = el('input', { class: 'field', id: 'rs-h', type: 'number', inputmode: 'numeric', min: 12, max: 34, value: data.h });
      var msg = el('p', { class: 'inline-msg err', role: 'alert' });
      var dlg;
      dlg = GS.dialog('Resize', el('form', { novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var wv = parseInt(w.value, 10), hv = parseInt(h.value, 10);
        if (!(wv >= 30 && wv <= 150)) { msg.textContent = 'Width must be from 30 to 150 tiles.'; return; }
        if (!(hv >= 12 && hv <= 34)) { msg.textContent = 'Height must be from 12 to 34 tiles.'; return; }
        if (wv === data.w && hv === data.h) { dlg.close(); return; }
        undo.push(snap()); if (undo.length > MAX_UNDO) undo.shift(); redo = [];
        var nl = LV.resize(levelNow(), wv, hv);
        restore({ w: nl.w, h: nl.h, rows: nl.rows });
        dlg.close(); changed();
      } }, el('h2', { text: 'Resize the level' }),
        el('p', { class: 'muted', text: 'Your tiles stay. Width changes on the right side, height changes at the top. Undo brings back anything that gets cut.' }),
        el('div', { class: 'size-pair' },
          el('div', null, el('label', { class: 'label', for: 'rs-w', text: 'Width (30 to 150)' }), w),
          el('div', null, el('label', { class: 'label', for: 'rs-h', text: 'Height (12 to 34)' }), h)), msg,
        el('div', { class: 'row end' }, el('button', { class: 'btn ghost', type: 'button', text: 'Not yet', onclick: function () { dlg.close(); } }),
          el('button', { class: 'btn seal-btn', type: 'submit', id: 'rs-ok', text: 'Resize' }))));
    }
    async function deleteLevel() {
      var ok = await GS.confirm({ title: 'Delete "' + data.name + '"?', body: 'It disappears from your list of levels. Dad can still find it in the sheet.', ok: 'Delete it', cancel: 'Keep it' });
      if (!ok) return;
      clearTimeout(timer); timer = null; dirty = false;
      writeLevel(uid, levelNow(), status, { deleted: true });
      location.hash = '#/levels';
    }

    // ---- notes ----
    var notesBox = el('section', { class: 'notes' });
    root.appendChild(notesBox);
    function paintNotes() {
      notesBox.textContent = '';
      var notes = D.notesFor('level:' + uid);
      notesBox.appendChild(el('h2', { class: 'small-h', text: 'Notes' }));
      if (!notes.length) notesBox.appendChild(el('p', { class: 'muted', text: 'No notes on this level yet.' }));
      notes.forEach(function (n) {
        notesBox.appendChild(el('div', { class: 'note-card ' + (n.who || '') },
          el('strong', { text: n.who === 'claude' ? 'Claude' : n.who === 'dad' ? 'Dad' : (n.who || 'Someone') }),
          el('span', { class: 'when', text: GS.fmtDate(n.ts) }), el('p', { text: n.text })));
      });
      if (isDad()) {
        var ta = el('textarea', { class: 'field', rows: 3, 'aria-label': 'Add a note', placeholder: 'Write a note for Jayden' });
        var m = el('p', { class: 'inline-msg err', role: 'alert' });
        notesBox.appendChild(el('div', { class: 'note-form' }, ta, el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', text: 'Add a note', onclick: function () {
          var t = ta.value.trim(); if (!t) { m.textContent = 'Write the note first.'; return; }
          api.write('notes', { id: GS.uid(), who: 'dad', targetId: 'level:' + uid, text: t });
          paintNotes();
        } })), m));
      }
    }

    root.appendChild(el('p', { class: 'muted lv-help', text: 'Pick a tile, then tap or drag a finger on the grid. Two fingers move around, or pick Move. Placing a new Start removes the old one.' }));

    paintHead(); paintMode(); sizeBoard(); paintTrace(); runRules(); paintNotes();
    // start at the bottom left, where the ground is
    requestAnimationFrame(function () { scroller.scrollTop = scroller.scrollHeight; });

    return { node: root, destroy: function () {
      saveDraft();
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('keydown', onKey);
      offs.forEach(function (l) { l._off && l._off(); });
    } };
  };
})(window.GS);
