// Mini-engine E1 screens: World map (#/world), Game settings (#/game-settings), Build & Play (#/build),
// and test play (#/play/game[/<roomUid>]). The model lives in js/world-model.js.
(function (GS) {
  var el = GS.el, D = GS.data, api = GS.api, U = GS.toolUI, W = window.GS_WORLD, S = GS.screens;
  var CARD_W = 180, CARD_H = 112;
  var ZOOMS = [0.5, 0.65, 0.8, 1, 1.2];
  var NOTES_KEY = 'gs-bp-notes';

  function msName(id) { var m = D.milestones.filter(function (x) { return x.id === id; })[0]; return m ? m.name : ''; }
  function locked(title) { return U.locked(title, 'M2', 'M1', msName('M2')); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function shortDate(ts) { var d = new Date(ts); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }

  function currentWorld() { var r = D.worldRow(); return r ? r.data : W.clean(null); }
  function writeWorld(w) {
    api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'world:current', status: 'draft', value: JSON.stringify(w) });
  }
  function writeSettings(s, status) {
    api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'game:settings', status: status, value: JSON.stringify(s) });
  }

  // Top tabs shared by the three screens, as in the mockup.
  function tabs(active) {
    function tab(id, href, text) {
      return el('a', { class: 'wm-tab' + (active === id ? ' on' : ''), href: href, 'aria-current': active === id ? 'page' : null, text: text });
    }
    return el('nav', { class: 'wm-tabs', 'aria-label': 'Mini-engine' },
      U.back('#/'),
      el('div', { class: 'wm-tab-row' },
        tab('world', '#/world', 'World map'), tab('rooms', '#/levels', 'Rooms'), tab('settings', '#/game-settings', 'Game settings')),
      el('a', { class: 'btn seal-btn wm-buildbtn' + (active === 'build' ? ' on' : ''), href: '#/build', 'aria-current': active === 'build' ? 'page' : null },
        GS.icon('play', 18), el('span', { text: 'Build & Play' })));
  }

  function facts(lv) {
    var c = W.counts(lv.data);
    return lv.data.w + ' × ' + lv.data.h + ' · ' + plural(c.beds, 'bed') + ' · ' + plural(c.ants, 'ant');
  }

  // ======================= World map =======================
  S.world = function () {
    if (!D.unlocked('M2')) return locked('World map');
    var world = currentWorld();
    var levels = D.levelMap();
    var sel = null, openWhy = {};
    var zi = Math.max(0, Math.min(ZOOMS.length - 1, parseInt(U.lsGet('gs-wm-zoom'), 10) >= 0 ? parseInt(U.lsGet('gs-wm-zoom'), 10) : 3));
    var z = ZOOMS[zi], pan = { x: 30, y: 30 };
    var saver = U.saver(function () { writeWorld(world); }, 3000);
    function changed() { saver.changed(); paint(); }

    var root = U.page('world-page');
    root.appendChild(tabs('world'));
    var zoomVal = el('span', { class: 'lv-zoom-val', 'aria-live': 'polite' });
    var zOut = el('button', { class: 'btn small-tool', type: 'button', id: 'wm-zoom-out', 'aria-label': 'Zoom out', onclick: function () { zoom(-1); } }, GS.icon('minus', 20));
    var zIn = el('button', { class: 'btn small-tool', type: 'button', id: 'wm-zoom-in', 'aria-label': 'Zoom in', onclick: function () { zoom(1); } }, GS.icon('plus', 20));
    root.appendChild(el('header', { class: 'wm-head' },
      el('div', { class: 'lv-title' }, el('h1', { text: 'World map' })),
      el('div', { class: 'lv-save' }, saver.line, saver.hint),
      el('div', { class: 'lv-group wm-tools' }, zOut, zoomVal, zIn,
        el('button', { class: 'btn small-tool', type: 'button', id: 'wm-fit', onclick: function () { fit(); paintLayer(); } }, el('span', { text: 'Show all' })),
        el('button', { class: 'btn small-tool', type: 'button', id: 'wm-areas', onclick: areasDialog }, el('span', { text: 'Areas' })))));

    var side = el('aside', { class: 'wm-side', 'aria-label': 'Not placed yet' });
    var view = el('div', { class: 'wm-view', id: 'wm-view', 'aria-label': 'World map. Drag rooms to move them. Drag empty space to look around.' });
    var layer = el('div', { class: 'wm-layer' });
    var svg = U.svg('svg', { class: 'wm-links', width: 8000, height: 8000, 'aria-hidden': 'true' });
    var zonesBox = el('div', { class: 'wm-zones' }), cardsBox = el('div', { class: 'wm-cards' });
    layer.appendChild(zonesBox); layer.appendChild(svg); layer.appendChild(cardsBox);
    view.appendChild(layer);
    view.appendChild(el('p', { class: 'wm-empty', hidden: true }));
    var insp = el('aside', { class: 'wm-insp', 'aria-label': 'Selected room' });
    var inspBody = el('div', { class: 'wm-insp-body' });
    var checker = el('section', { class: 'wm-checker', id: 'wm-checker', 'aria-label': 'Map checker' });
    insp.appendChild(inspBody); insp.appendChild(checker);
    root.appendChild(el('div', { class: 'wm-layout' }, side, view, insp));

    function onMap() { return W.placed(world, levels); }
    function cardRect(u) { var r = world.rooms[u]; return { x: r.x, y: r.y, w: CARD_W, h: CARD_H }; }

    // ---- painting ----
    function paint() { paintLayer(); paintSide(); paintInsp(); paintChecker(); }
    function applyView() {
      layer.style.transform = 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + z + ')';
      view.style.backgroundPosition = pan.x + 'px ' + pan.y + 'px';
      view.style.backgroundSize = (18 * z) + 'px ' + (18 * z) + 'px';
      zoomVal.textContent = Math.round(z * 100) + '%';
      zOut.disabled = zi === 0; zIn.disabled = zi === ZOOMS.length - 1;
    }
    function zoneRects() {
      var out = [];
      world.areas.forEach(function (a) {
        var us = onMap().filter(function (u) { return world.rooms[u].area === a.id; });
        if (!us.length) return;
        var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        us.forEach(function (u) { var r = cardRect(u); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); });
        out.push({ area: a, x: x0 - 16, y: y0 - 40, w: x1 - x0 + 32, h: y1 - y0 + 56 });
      });
      return out;
    }
    function paintLayer() {
      applyView();
      zonesBox.textContent = '';
      zoneRects().forEach(function (zr) {
        zonesBox.appendChild(el('div', { class: 'wm-zone', 'data-area': zr.area.id, style: 'left:' + zr.x + 'px;top:' + zr.y + 'px;width:' + zr.w + 'px;height:' + zr.h + 'px' },
          el('span', { class: 'wm-zone-name', text: zr.area.name })));
      });
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      world.links.forEach(function (l) {
        if (!world.rooms[l.a.room] || !world.rooms[l.b.room] || !levels[l.a.room] || !levels[l.b.room]) return;
        var a = cardRect(l.a.room), b = cardRect(l.b.room);
        svg.appendChild(U.svg('line', { class: 'wm-link', 'data-a': l.a.room, 'data-b': l.b.room,
          x1: a.x + a.w / 2, y1: a.y + a.h / 2, x2: b.x + b.w / 2, y2: b.y + b.h / 2 }));
      });
      cardsBox.textContent = '';
      onMap().forEach(function (u) {
        var lv = levels[u], r = world.rooms[u], c = W.counts(lv.data);
        var card = el('button', { class: 'wm-room' + (sel === u ? ' on' : '') + (world.startRoom === u ? ' start' : ''), type: 'button', 'data-uid': u,
          style: 'left:' + r.x + 'px;top:' + r.y + 'px;width:' + CARD_W + 'px;height:' + CARD_H + 'px' },
          el('span', { class: 'wm-room-name' }, world.startRoom === u ? el('span', { class: 'wm-flag', 'aria-label': 'Start room', text: '⚑ ' }) : null, lv.data.name),
          el('span', { class: 'wm-room-facts', text: facts(lv) }),
          el('span', { class: 'wm-room-facts', text: c.exits ? plural(c.exits, 'exit') : 'No exit' }),
          el('span', { class: 'wm-tag' + (lv.status === 'locked' ? ' locked' : ''), text: lv.status === 'locked' ? 'Locked' : 'Draft' }));
        cardDrag(card, u);
        cardsBox.appendChild(card);
      });
      var empty = view.querySelector('.wm-empty');
      empty.hidden = onMap().length > 0;
      empty.textContent = D.levels().length ? 'Drag a room from Not placed yet onto the map.' : 'No rooms yet. Tap + New room to build the first one.';
    }

    function paintSide() {
      side.textContent = '';
      side.appendChild(el('h2', { class: 'wm-side-h', text: 'Not placed yet' }));
      side.appendChild(el('p', { class: 'muted wm-help', text: 'Drag a room onto the map, or tap it.' }));
      var ul = el('ul', { class: 'wm-unplaced-list' });
      D.levels().filter(function (l) { return !world.rooms[l.uid]; }).forEach(function (l) {
        var item = el('li', null, el('button', { class: 'wm-unplaced' + (sel === l.uid ? ' on' : ''), type: 'button', 'data-uid': l.uid },
          el('strong', { text: l.data.name }),
          el('span', { class: 'muted', text: (l.status === 'locked' ? 'Locked' : 'Draft') + ' · ' + l.data.w + ' × ' + l.data.h })));
        sideDrag(item.firstChild, l.uid);
        ul.appendChild(item);
      });
      if (!ul.children.length) side.appendChild(el('p', { class: 'muted wm-help', text: 'Every room is on the map.' }));
      side.appendChild(ul);
      side.appendChild(el('button', { class: 'btn wm-new', type: 'button', id: 'wm-new', onclick: function () { saver.flush(); if (GS.newLevelDialog) GS.newLevelDialog(); else location.hash = '#/levels'; } },
        GS.icon('plus', 18), el('span', { text: 'New room' })));
      side.appendChild(el('div', { class: 'wm-key' }, el('strong', { text: 'Key' }),
        el('span', null, el('span', { class: 'wm-key-line', 'aria-hidden': 'true' }), ' door link'),
        el('span', { text: '⚑ start room' }),
        el('span', null, el('span', { class: 'wm-key-zone', 'aria-hidden': 'true' }), ' area')));
    }

    function paintInsp() {
      inspBody.textContent = '';
      if (!sel || !levels[sel]) {
        inspBody.appendChild(el('p', { class: 'wm-insp-label', text: 'Selected room' }));
        inspBody.appendChild(el('p', { class: 'muted', text: onMap().length ? 'Tap a room on the map to set its area and where its doors lead.' : 'Put a room on the map to begin.' }));
        return;
      }
      var lv = levels[sel];
      inspBody.appendChild(el('p', { class: 'wm-insp-label', text: 'Selected room' }));
      inspBody.appendChild(el('h2', { class: 'wm-insp-name', id: 'wm-name', text: lv.data.name }));
      inspBody.appendChild(el('p', { class: 'wm-insp-facts' }, U.chip(lv.status), el('span', { class: 'muted', text: ' ' + facts(lv) })));
      if (!world.rooms[sel]) {
        inspBody.appendChild(el('p', { class: 'muted', text: 'This room is not on the map yet.' }));
        inspBody.appendChild(el('button', { class: 'btn seal-btn', type: 'button', id: 'wm-place', text: 'Put it on the map', onclick: function () { placeAtFreeSpot(sel); } }));
        inspBody.appendChild(el('a', { class: 'btn', href: '#/levels/' + sel, text: 'Open in room editor' }));
        return;
      }
      var areaSel = el('select', { class: 'field', id: 'wm-area' });
      areaSel.appendChild(el('option', { value: '', text: 'No area' }));
      world.areas.forEach(function (a) { var o = el('option', { value: a.id, text: a.name }); if (world.rooms[sel].area === a.id) o.selected = true; areaSel.appendChild(o); });
      areaSel.addEventListener('change', function () { world.rooms[sel].area = areaSel.value; changed(); });
      inspBody.appendChild(el('label', { class: 'label wm-label', for: 'wm-area', text: 'Area' }));
      inspBody.appendChild(areaSel);
      var isStart = world.startRoom === sel;
      inspBody.appendChild(el('button', { class: 'btn wm-start' + (isStart ? ' on' : ''), type: 'button', id: 'wm-start', 'aria-pressed': isStart ? 'true' : 'false',
        onclick: function () { if (world.startRoom !== sel) { world.startRoom = sel; changed(); } } },
        el('span', { text: isStart ? '⚑ This is the start room' : '⚑ Make this the start' })));
      inspBody.appendChild(el('h3', { class: 'wm-doors-h', text: 'Doors' }));
      var ex = W.exits(lv.data);
      if (!ex.length) inspBody.appendChild(el('p', { class: 'muted', text: 'No Exit tiles in this room. Add one in the room editor to make a door.' }));
      var targets = onMap().filter(function (u) { return u !== sel && W.counts(levels[u].data).exits; });
      ex.forEach(function (e) {
        var to = W.linkOf(world, sel, e.key);
        if (to && (!world.rooms[to.room] || !levels[to.room])) to = null;
        var roomSel = el('select', { class: 'field wm-to-room', 'data-exit': e.key, 'aria-label': e.name + ' leads to room' });
        roomSel.appendChild(el('option', { value: '', text: 'Not linked' }));
        targets.forEach(function (u) { var o = el('option', { value: u, text: levels[u].data.name }); if (to && to.room === u) o.selected = true; roomSel.appendChild(o); });
        roomSel.addEventListener('change', function () {
          var u = roomSel.value;
          world = W.setLink(world, { room: sel, exit: e.key }, u ? { room: u, exit: W.pickExit(world, u, levels[u].data, e.side) } : null);
          changed();
        });
        var box = el('div', { class: 'wm-exit', 'data-exit': e.key },
          el('p', { class: 'wm-exit-name' }, el('strong', { text: e.name }), el('span', { class: 'muted', text: ' leads to' })), roomSel);
        if (to) {
          var exSel = el('select', { class: 'field wm-to-exit', 'data-exit': e.key, 'aria-label': e.name + ' leads to door' });
          W.exits(levels[to.room].data).forEach(function (te) { var o = el('option', { value: te.key, text: te.name }); if (te.key === to.exit) o.selected = true; exSel.appendChild(o); });
          exSel.addEventListener('change', function () { world = W.setLink(world, { room: sel, exit: e.key }, { room: to.room, exit: exSel.value }); changed(); });
          box.appendChild(exSel);
        }
        inspBody.appendChild(box);
      });
      inspBody.appendChild(el('div', { class: 'wm-insp-btns' },
        el('a', { class: 'btn', id: 'wm-open', href: '#/levels/' + sel, text: 'Open in room editor' }),
        el('button', { class: 'btn ghost', type: 'button', id: 'wm-remove', text: 'Remove from map', onclick: function () { world = W.removeRoom(world, sel); changed(); } })));
    }

    function paintChecker() {
      var rules;
      try { rules = W.check(world, levels); }
      catch (e) { console.error(e); checker.textContent = ''; checker.appendChild(el('p', { class: 'inline-msg err', text: 'The Map checker broke: ' + e.message + '. Tell Dad.' })); return; }
      U.rules(checker, 'Map checker', rules, openWhy);
    }

    // ---- view: zoom, pan, fit ----
    function zoom(d) {
      var nz = Math.max(0, Math.min(ZOOMS.length - 1, zi + d));
      if (nz === zi) return;
      var cx = view.clientWidth / 2, cy = view.clientHeight / 2;
      var mx = (cx - pan.x) / z, my = (cy - pan.y) / z;
      zi = nz; z = ZOOMS[zi]; U.lsSet('gs-wm-zoom', String(zi));
      pan.x = cx - mx * z; pan.y = cy - my * z;
      applyView();
    }
    // Show all: the biggest zoom (up to 100 %) that fits every room, top-left aligned with a margin.
    function fit() {
      var us = onMap();
      if (!us.length) { pan = { x: 30, y: 30 }; return; }
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      us.forEach(function (u) { var r = cardRect(u); x0 = Math.min(x0, r.x - 16); y0 = Math.min(y0, r.y - 40); x1 = Math.max(x1, r.x + r.w + 16); y1 = Math.max(y1, r.y + r.h + 16); });
      var vw = view.clientWidth - 60, vh = view.clientHeight - 50, best = 0;
      for (var i = 0; i < ZOOMS.length && ZOOMS[i] <= 1; i++) if ((x1 - x0) * ZOOMS[i] <= vw && (y1 - y0) * ZOOMS[i] <= vh) best = i;
      zi = best; z = ZOOMS[zi]; U.lsSet('gs-wm-zoom', String(zi));
      pan = { x: 40 - x0 * z, y: 30 - y0 * z };
    }
    function toMap(clientX, clientY) {
      var r = view.getBoundingClientRect();
      return { x: (clientX - r.left - pan.x) / z, y: (clientY - r.top - pan.y) / z };
    }

    var pointers = {}, panning = null;
    function mid() { var ids = Object.keys(pointers), x = 0, y = 0; ids.forEach(function (i) { x += pointers[i].x; y += pointers[i].y; }); return { x: x / ids.length, y: y / ids.length }; }
    view.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.wm-room') && !Object.keys(pointers).length) return; // cards handle their own drag
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { view.setPointerCapture(e.pointerId); } catch (x) {}
      panning = mid();
      e.preventDefault();
    });
    view.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var m = mid();
      pan.x += m.x - panning.x; pan.y += m.y - panning.y; panning = m;
      applyView();
    });
    function endPan(e) { if (!pointers[e.pointerId]) return; delete pointers[e.pointerId]; panning = Object.keys(pointers).length ? mid() : null; }
    view.addEventListener('pointerup', endPan);
    view.addEventListener('pointercancel', endPan);

    // Cards: tap selects, drag moves (snaps to the grid).
    function cardDrag(card, u) {
      var st = null;
      card.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (Object.keys(pointers).length) return;
        e.stopPropagation();
        try { card.setPointerCapture(e.pointerId); } catch (x) {}
        st = { id: e.pointerId, x: e.clientX, y: e.clientY, rx: world.rooms[u].x, ry: world.rooms[u].y, moved: false };
      });
      card.addEventListener('pointermove', function (e) {
        if (!st || st.id !== e.pointerId) return;
        var dx = (e.clientX - st.x) / z, dy = (e.clientY - st.y) / z;
        if (!st.moved && Math.abs(dx) * z + Math.abs(dy) * z < 8) return;
        st.moved = true;
        world.rooms[u].x = W.snap(st.rx + dx); world.rooms[u].y = W.snap(st.ry + dy);
        card.style.left = world.rooms[u].x + 'px'; card.style.top = world.rooms[u].y + 'px';
        card.classList.add('dragging');
      });
      function end(e) {
        if (!st || st.id !== e.pointerId) return;
        var moved = st.moved; st = null;
        if (moved) { sel = u; changed(); }
        else { sel = u; paint(); }
      }
      card.addEventListener('pointerup', end);
      card.addEventListener('pointercancel', function (e) { if (st && st.id === e.pointerId) { world.rooms[u].x = st.rx; world.rooms[u].y = st.ry; st = null; paintLayer(); } });
      card.addEventListener('click', function (e) { e.preventDefault(); });
    }

    // Sidebar: drag onto the map places the room where it is dropped; a tap selects it.
    var ghost = null;
    function sideDrag(btn, u) {
      var st = null;
      btn.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        st = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false };
        try { btn.setPointerCapture(e.pointerId); } catch (x) {}
      });
      btn.addEventListener('pointermove', function (e) {
        if (!st || st.id !== e.pointerId) return;
        if (!st.drag && Math.abs(e.clientX - st.x) + Math.abs(e.clientY - st.y) < 10) return;
        if (!st.drag) {
          st.drag = true;
          ghost = el('div', { class: 'wm-ghost', 'aria-hidden': 'true', text: levels[u].data.name });
          document.body.appendChild(ghost);
        }
        ghost.style.left = (e.clientX - CARD_W * z / 2) + 'px'; ghost.style.top = (e.clientY - 24) + 'px';
        var r = view.getBoundingClientRect();
        view.classList.toggle('drop-here', e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
      });
      function end(e, cancel) {
        if (!st || st.id !== e.pointerId) return;
        var was = st.drag; st = null;
        if (ghost) { ghost.remove(); ghost = null; }
        view.classList.remove('drop-here');
        if (cancel) return;
        if (!was) { sel = u; paint(); return; }
        var r = view.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
        var p = toMap(e.clientX, e.clientY);
        placeRoom(u, p.x - CARD_W / 2, p.y - CARD_H / 2);
      }
      btn.addEventListener('pointerup', function (e) { end(e, false); });
      btn.addEventListener('pointercancel', function (e) { end(e, true); });
    }
    function placeRoom(u, x, y) {
      var cx = x + CARD_W / 2, cy = y + CARD_H / 2, area = '';
      zoneRects().forEach(function (zr) { if (cx >= zr.x && cx <= zr.x + zr.w && cy >= zr.y && cy <= zr.y + zr.h) area = zr.area.id; });
      world.rooms[u] = { area: area, x: W.snap(x), y: W.snap(y) };
      sel = u;
      changed();
    }
    function placeAtFreeSpot(u) {
      var us = onMap(), x = 40, y = 40;
      if (us.length) {
        us.forEach(function (k) { x = Math.max(x, world.rooms[k].x + CARD_W + 80); });
        y = Math.min.apply(null, us.map(function (k) { return world.rooms[k].y; }));
      }
      placeRoom(u, x, y);
      var r = cardRect(u);
      if ((r.x + r.w) * z + pan.x > view.clientWidth - 20) { pan.x = view.clientWidth - (r.x + r.w + 30) * z; applyView(); }
      if ((r.y + r.h) * z + pan.y > view.clientHeight - 20 || r.y * z + pan.y < 0) { pan.y = 40 - (r.y - 40) * z; applyView(); }
    }

    // ---- areas: add, rename, delete ----
    function areasDialog() {
      var box = el('div', { class: 'wm-areas' });
      var dlg;
      function paintAreas() {
        box.textContent = '';
        box.appendChild(el('h2', { text: 'Areas' }));
        box.appendChild(el('p', { class: 'muted', text: 'Rooms in the same area get a dashed box around them. A room in a deleted area gets No area.' }));
        world.areas.forEach(function (a, i) {
          var inp = el('input', { class: 'field', type: 'text', maxlength: 40, value: a.name, 'aria-label': 'Area name', 'data-area': a.id });
          inp.addEventListener('change', function () { var n = inp.value.trim(); if (!n) { inp.value = a.name; return; } a.name = n; changed(); });
          box.appendChild(el('div', { class: 'wm-area-row' }, inp,
            el('button', { class: 'btn', type: 'button', 'aria-label': 'Delete ' + a.name, onclick: function () {
              world.areas.splice(i, 1);
              Object.keys(world.rooms).forEach(function (k) { if (world.rooms[k].area === a.id) world.rooms[k].area = ''; });
              changed(); paintAreas();
            } }, GS.icon('trash', 20))));
        });
        var add = el('input', { class: 'field', type: 'text', maxlength: 40, id: 'wm-area-new', placeholder: 'New area name', 'aria-label': 'New area name' });
        var msg = el('p', { class: 'inline-msg err', role: 'alert' });
        box.appendChild(el('form', { class: 'wm-area-row', onsubmit: function (e) {
          e.preventDefault();
          var n = add.value.trim();
          if (!n) { msg.textContent = 'Type a name for the area first.'; return; }
          world.areas.push({ id: 'area-' + GS.uid(), name: n.slice(0, 40) });
          changed(); paintAreas();
        } }, add, el('button', { class: 'btn seal-btn', type: 'submit', text: 'Add area' })));
        box.appendChild(msg);
      }
      paintAreas();
      dlg = GS.dialog('Areas', box);
    }

    function onHide() { saver.flush(); }
    window.addEventListener('pagehide', onHide);
    paint();
    requestAnimationFrame(function () { fit(); applyView(); });
    return { node: root, destroy: function () {
      saver.flush();
      window.removeEventListener('pagehide', onHide);
      if (ghost) ghost.remove();
      if (saver.line._off) saver.line._off();
      if (checker._off) checker._off();
    } };
  };

  // ======================= Game settings =======================
  S.gameSettings = function () {
    if (!D.unlocked('M2')) return locked('Game settings');
    var gs = D.gameSettings();
    var data = Object.assign({}, gs.data);
    var status = gs.status === 'locked' ? 'locked' : 'draft';
    var saver = U.saver(function () { status = 'draft'; writeSettings(data, 'draft'); paintChip(); }, 3000);
    function changed() { saver.changed(); }
    var root = U.page('world-page settings-page');
    root.appendChild(tabs('settings'));
    var chipBox = el('span');
    function paintChip() { chipBox.textContent = ''; chipBox.appendChild(U.chip(status)); }
    root.appendChild(el('header', { class: 'wm-head' }, el('div', { class: 'lv-title' }, el('h1', { text: 'Game settings' }), chipBox), el('div', { class: 'lv-save' }, saver.line, saver.hint)));

    var card = el('section', { class: 'card gs-card' });
    var title = el('input', { class: 'field big', id: 'gs-title', type: 'text', maxlength: 60, value: data.title, autocomplete: 'off' });
    title.addEventListener('input', function () { data.title = title.value.trim() || D.settingsDefaults().title; changed(); paintPreview(); });
    card.appendChild(el('label', { class: 'label', for: 'gs-title', text: 'Title' }));
    card.appendChild(title);
    card.appendChild(el('p', { class: 'muted gs-hint', text: 'Shown big on the title screen.' }));

    // cover
    var preview = el('div', { class: 'bp-preview gs-preview' });
    var thumbs = el('ul', { class: 'book-thumbs', id: 'gs-covers' });
    function paintPreview() {
      preview.textContent = '';
      preview.appendChild(coverNode(data.coverSketchId));
      preview.appendChild(el('p', { class: 'bp-title', text: data.title }));
    }
    function paintThumbs() {
      thumbs.textContent = '';
      var all = D.sketches();
      if (!all.length) { thumbs.appendChild(el('li', null, el('p', null, 'Your sketchbook is empty. Draw the cover in the ', el('a', { href: '#/sketchbook', text: 'Sketchbook' }), ' first.'))); return; }
      all.forEach(function (s) {
        var src = api.imgUrl(s), on = data.coverSketchId === s.id;
        thumbs.appendChild(el('li', null, el('button', { class: 'book-thumb' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-id': s.id,
          onclick: function () { data.coverSketchId = s.id; changed(); paintThumbs(); paintPreview(); } },
          src ? el('img', { src: src, alt: '' }) : el('span', { class: 'noimg', text: 'Not here yet' }),
          el('span', { class: 'cap', text: s.title || 'Drawing' }))));
      });
    }
    card.appendChild(el('h2', { class: 'label', text: 'Cover' }));
    card.appendChild(el('div', { class: 'gs-cover-row' }, preview, el('div', { class: 'gs-cover-pick' }, el('p', { class: 'muted', text: 'Pick a drawing from your Sketchbook.' }), thumbs)));

    // opening
    card.appendChild(el('h2', { class: 'label', text: 'Opening' }));
    card.appendChild(U.numField({ id: 'gs-lie', label: 'How long the hero lies on the ground before standing up', value: data.openingLieSeconds, min: 0, max: 6, step: 0.5, unit: 's',
      onChange: function (v) { data.openingLieSeconds = v; changed(); } }));

    // start room (same as the map's flag)
    var world = currentWorld(), levels = D.levelMap();
    var startSel = el('select', { class: 'field', id: 'gs-start' });
    startSel.appendChild(el('option', { value: '', text: 'Not chosen yet' }));
    W.placed(world, levels).forEach(function (u) { var o = el('option', { value: u, text: levels[u].data.name }); if (world.startRoom === u) o.selected = true; startSel.appendChild(o); });
    startSel.addEventListener('change', function () { world = currentWorld(); world.startRoom = startSel.value; writeWorld(world); });
    card.appendChild(el('label', { class: 'label', for: 'gs-start', text: 'Start room' }));
    card.appendChild(startSel);
    card.appendChild(el('p', { class: 'muted gs-hint', text: W.placed(world, levels).length ? 'The same as the ⚑ on the World map.' : 'Put rooms on the World map first.' }));
    root.appendChild(card);

    var lockBtn = el('button', { class: 'btn', type: 'button', id: 'gs-lock', onclick: async function () {
      var ok = await GS.confirm({ title: 'Lock the game settings?', body: 'Locked settings are your finished version. You can still change them later.', ok: 'Lock it in', cancel: 'Not yet' });
      if (!ok) return;
      saver.drop(); status = 'locked'; writeSettings(data, 'locked'); paintChip();
    } }, GS.seal('tiny'), el('span', { text: 'Lock it in' }));
    root.appendChild(el('div', { class: 'row actions sticky-actions' }, lockBtn, el('a', { class: 'btn seal-btn', href: '#/build' }, GS.icon('play', 20), el('span', { text: 'Build & Play' }))));
    paintChip(); paintPreview(); paintThumbs();
    function onHide() { saver.flush(); }
    window.addEventListener('pagehide', onHide);
    return { node: root, destroy: function () { saver.flush(); window.removeEventListener('pagehide', onHide); if (saver.line._off) saver.line._off(); } };
  };

  function coverNode(sketchId) {
    var s = sketchId ? D.sketch(sketchId) : null, src = s ? api.imgUrl(s) : '';
    if (!src) return el('div', { class: 'bp-cover none', text: 'No cover yet' });
    var img = el('img', { class: 'bp-cover', src: src, alt: 'Cover drawing' });
    img.addEventListener('error', function () { var n = el('div', { class: 'bp-cover none', text: "Cover can't load" }); if (img.parentNode) img.parentNode.replaceChild(n, img); });
    return img;
  }

  // ======================= Build snapshots =======================
  // Everything a build needs, from the latest rows. onlyLocked = what a published build gets.
  function buildSnapshot(onlyLocked, version, notes) {
    var settings = D.gameSettings().data, sk = settings.coverSketchId ? D.sketch(settings.coverSketchId) : null;
    var cur = D.tuningCurrent();
    return W.snapshot({ world: currentWorld(), levels: D.levelMap(), settings: settings, onlyLocked: onlyLocked, version: version, notes: notes,
      tuning: cur ? cur.values : D.defaultTuning(), coverFileId: sk && sk.fileId ? sk.fileId : '' });
  }
  GS.buildSnapshot = buildSnapshot;

  function bossHeadsUp() {
    return D.bosses().filter(function (b) {
      return !b.data.phases.some(function (p) { return p.attacks.some(function (a) { return String(a.name || '').trim(); }); });
    }).map(function (b) { return b.data.name; });
  }

  // ======================= Build & Play =======================
  S.build = function () {
    if (!D.unlocked('M2')) return locked('Build & Play');
    var builds = D.builds();
    var next = W.nextVersion(builds.map(function (b) { return b.version; }));
    var settings = D.gameSettings().data;
    var last = builds[builds.length - 1];
    var root = U.page('world-page build-page');
    root.appendChild(tabs('build'));
    root.appendChild(el('header', { class: 'wm-head' }, el('div', { class: 'lv-title' }, el('h1', { text: 'Build & Play' })),
      el('span', { class: 'muted bp-last', text: last ? 'Last build ' + last.version + ' · ' + shortDate(last.ts) : 'No builds yet' })));
    var left = el('div', { class: 'bp-col' }), right = el('div', { class: 'bp-col' });
    root.appendChild(el('div', { class: 'bp-grid' }, left, right));

    // title screen preview
    left.appendChild(el('div', { class: 'bp-preview', id: 'bp-preview' },
      el('span', { class: 'bp-preview-label', text: 'Preview · title screen' }),
      coverNode(settings.coverSketchId),
      el('p', { class: 'bp-title', text: settings.title }),
      el('div', { class: 'bp-fake-btns', 'aria-hidden': 'true' }, el('span', { text: 'New game' }), el('span', { class: 'dim', text: 'Continue' }))));
    var playMsg = el('p', { class: 'inline-msg err', role: 'alert' });
    var world = currentWorld(), levels = D.levelMap(), onMap = W.placed(world, levels);
    left.appendChild(el('div', { class: 'bp-play-row' },
      el('button', { class: 'btn seal-btn big', type: 'button', id: 'bp-play', onclick: function () {
        if (!onMap.length) { playMsg.textContent = 'Put a room on the World map first.'; return; }
        if (!world.startRoom || !world.rooms[world.startRoom]) { playMsg.textContent = 'Pick a start room on the World map first (⚑ Make this the start).'; return; }
        location.hash = '#/play/game';
      } }, GS.icon('play', 20), el('span', { text: 'Play whole game' })),
      el('button', { class: 'btn big', type: 'button', id: 'bp-from', onclick: fromRoomDialog, text: 'Play from a room…' })));
    left.appendChild(playMsg);

    function fromRoomDialog() {
      var box = el('div', null, el('h2', { text: 'Play from a room' }), el('p', { class: 'muted', text: 'The game starts in this room, without the title screen. Drafts are fine.' }));
      var dlg;
      if (!onMap.length) box.appendChild(el('p', { text: 'No rooms on the World map yet.' }));
      var ul = el('ul', { class: 'bp-room-list' });
      onMap.forEach(function (u) {
        ul.appendChild(el('li', null, el('button', { class: 'btn', type: 'button', 'data-uid': u, onclick: function () { dlg.close(); location.hash = '#/play/game/' + u; } },
          el('span', { text: levels[u].data.name }), U.chip(levels[u].status))));
      });
      box.appendChild(ul);
      dlg = GS.dialog('Play from a room', box);
    }

    // builds list
    var bl = el('section', { class: 'card bp-card', id: 'bp-builds' }, el('h2', { text: 'Builds' }));
    if (!builds.length) bl.appendChild(el('p', { class: 'muted', text: 'No builds yet. Publish one to get a link to share.' }));
    builds.slice().reverse().forEach(function (b) {
      var row = el('div', { class: 'bp-build', 'data-version': b.version },
        el('p', { class: 'bp-build-line' }, el('strong', { text: b.version }), el('span', { text: ' · ' + (String(b.notes || '').split('\n')[0] || 'No notes') })));
      if (b.status === 'live' && b.url) {
        var msg = el('span', { class: 'inline-msg', role: 'status' });
        row.appendChild(el('div', { class: 'bp-live' },
          el('span', { class: 'chip locked' }, GS.seal('tiny'), el('span', { text: 'Live' })),
          el('a', { class: 'bp-url', href: b.url, target: '_blank', rel: 'noopener', text: b.url }),
          el('button', { class: 'btn small', type: 'button', text: 'Copy', onclick: function () {
            var fail = function () { msg.className = 'inline-msg err'; msg.textContent = "Couldn't copy. This iPad blocked the clipboard."; };
            if (!navigator.clipboard || !navigator.clipboard.writeText) { fail(); return; }
            navigator.clipboard.writeText(b.url).then(function () { msg.className = 'inline-msg'; msg.textContent = 'Copied'; }, fail);
          } }),
          el('a', { class: 'btn small', href: b.url, target: '_blank', rel: 'noopener', text: 'Open' }), msg));
      } else {
        row.appendChild(el('div', { class: 'bp-live' }, el('span', { class: 'chip waiting', text: 'Waiting to go live' }),
          el('span', { class: 'muted', text: 'Claude puts it online, usually the same day.' })));
      }
      bl.appendChild(row);
    });
    left.appendChild(bl);

    // what goes in
    var snap = buildSnapshot(true, next, '');
    var inRooms = Object.keys(snap.rooms).map(function (u) { return snap.rooms[u].name; });
    var lockedLv = {}; Object.keys(snap.rooms).forEach(function (u) { lockedLv[u] = levels[u]; });
    var dead = onMap.length ? W.deadExits(snap.world, lockedLv) : [];
    var drafts = onMap.filter(function (u) { return levels[u].status !== 'locked'; }).map(function (u) { return levels[u].data.name; });
    var cur = D.tuningCurrent(), tv = cur ? cur.values : D.defaultTuning();
    var lines = [];
    function line(id, ok, text) { lines.push(el('li', { class: 'bp-line ' + (ok ? 'ok' : 'warn'), 'data-line': id }, el('span', { class: 'bp-mark', 'aria-hidden': 'true', text: ok ? '✓' : '!' }), el('span', { text: text }))); }
    line('title', true, 'Title screen "' + settings.title + '" and opening (lie down ' + settings.openingLieSeconds + ' s, then get up)');
    line('rooms', inRooms.length > 0, inRooms.length ? plural(inRooms.length, 'room') + ': ' + inRooms.join(', ') : 'No locked rooms on the map yet, so the build would be empty.');
    if (inRooms.length && !snap.world.startRoom) line('start', false, world.startRoom && levels[world.startRoom] ? levels[world.startRoom].data.name + ' is the start room but it is a draft. Lock it so the build has a start.' : 'No start room yet. Pick one on the World map.');
    line('tuning', true, (cur ? 'Your tuning from ' + shortDate(cur.ts) : 'The starting tuning numbers') + ' (jump ' + tv.jumpHeight + ', ' + tv.startHealth + ' health)');
    line('beds', true, 'Beds save the game on this device');
    if (drafts.length) line('drafts', false, 'Left out because they are drafts: ' + drafts.join(', ') + '.');
    if (dead.length) line('doors', false, 'Doors that lead nowhere: ' + dead.map(function (d) { return d.text; }).join('; ') + '.');
    bossHeadsUp().forEach(function (n) { line('boss', false, n + ' has no attacks named yet. Bosses do not fight in this build.'); });
    right.appendChild(el('section', { class: 'card bp-card', id: 'bp-what' }, el('h2', { text: 'What goes into build ' + next }),
      el('ul', { class: 'bp-lines' }, lines), el('p', { class: 'muted bp-foot', text: 'Drafts are left out. Only locked rooms go in.' })));

    var notes = el('textarea', { class: 'field', id: 'bp-notes', rows: 4, maxlength: 600, 'aria-label': "What's new" });
    notes.value = U.lsGet(NOTES_KEY) || '';
    notes.addEventListener('input', function () { U.lsSet(NOTES_KEY, notes.value); });
    right.appendChild(el('section', { class: 'card bp-card' }, el('h2', null, el('label', { for: 'bp-notes', text: "What's new (players see this)" })), notes));
    var pubMsg = el('p', { class: 'inline-msg err', role: 'alert', id: 'bp-pub-msg' });
    right.appendChild(el('button', { class: 'btn big bp-publish', type: 'button', id: 'bp-publish', onclick: publish, text: 'Publish build ' + next + ' and get a link' }));
    right.appendChild(pubMsg);
    right.appendChild(el('p', { class: 'muted bp-foot', text: 'Each published build keeps its own link, so friends can play ' + next + ' while you work on the next one.' }));

    async function publish() {
      pubMsg.textContent = '';
      var text = notes.value.trim();
      if (!inRooms.length) { pubMsg.textContent = 'There are no locked rooms on the map, so there is nothing to publish yet.'; return; }
      if (!snap.world.startRoom) { pubMsg.textContent = 'The build needs a locked start room. Lock it, or pick another start room on the World map.'; return; }
      if (!text) { pubMsg.textContent = "Write what's new first. Players see it on the title screen."; return; }
      var ok = await GS.confirm({ title: 'Publish build ' + next + '?', body: plural(inRooms.length, 'room') + ' go in. Claude puts it online, usually the same day, and you get a link to share.', ok: 'Publish', cancel: 'Not yet' });
      if (!ok) return;
      var s = buildSnapshot(true, next, text), json = JSON.stringify(s), parts = W.chunk(json);
      parts.forEach(function (p, i) {
        api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'buildpart:' + next + ':' + i, status: 'locked', value: p });
      });
      api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'build:' + next, status: 'locked',
        value: JSON.stringify({ version: next, notes: text, status: 'requested', parts: parts.length }) });
      U.lsSet(NOTES_KEY, '');
      GS.rerender();
    }
    return { node: root };
  };

  // ======================= Test play =======================
  S.playGame = function (ctx, roomUid) {
    if (!D.unlocked('M2')) return locked('Test play');
    var root = U.page('play');
    root.appendChild(U.back('#/build', 'Back to Build & Play'));
    var snap = buildSnapshot(false, 'test', '');
    snap.test = true;
    var title = snap.settings.title;
    var err = '';
    if (!U.lsSet('gs-game-live', JSON.stringify(snap))) err = 'This iPad would not keep the game for test play (storage is full or private browsing).';
    if (roomUid && !snap.rooms[roomUid]) err = 'That room is not on the World map any more.';
    root.appendChild(U.head(roomUid && snap.rooms[roomUid] ? 'Test play: ' + snap.rooms[roomUid].name : 'Test play: ' + title,
      roomUid ? 'Starts in this room. Drafts are included.' : 'The whole game from the title screen. Drafts are included.'));
    if (err) { root.appendChild(el('p', { class: 'inline-msg err', role: 'alert', text: err })); return { node: root }; }
    var q = api.mock ? '?mock=1' : '';
    var src = 'game/index.html' + q + (q ? '&' : '?') + 'game=1&' + (roomUid ? 'room=' + encodeURIComponent(roomUid) + '&' : '') + 'v=' + (window.GS_BUILD || '');
    var frame = el('iframe', { class: 'game-frame', id: 'game-frame', src: src, title: 'The game', allow: 'gamepad; fullscreen', allowfullscreen: 'true' });
    frame.addEventListener('load', function () { try { frame.contentWindow.focus(); } catch (e) {} });
    root.appendChild(el('div', { class: 'frame-wrap' }, frame));
    root.appendChild(el('div', { class: 'row actions' },
      el('a', { class: 'btn seal-btn', href: '#/build', text: 'Done playing' }),
      el('a', { class: 'btn', id: 'full-link', href: src, text: 'Full screen' }),
      el('a', { class: 'btn', href: '#/world', text: 'World map' })));
    root.appendChild(el('p', { class: 'muted', text: 'Beds save this test game on this iPad. The pause button is at the top right.' }));
    return { node: root };
  };
})(window.GS);
