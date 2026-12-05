// Economy calculator (Phase 4, M4): inputs, live results, balance chart (inline SVG), first shop visit, Real-choice checker.
(function (GS) {
  var el = GS.el, D = GS.data, api = GS.api, E = window.GS_ECON, U = GS.toolUI;
  var S = GS.screens;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function writeEcon(slot, data, status, extra) {
    api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'economy:' + slot, status: status, value: JSON.stringify(Object.assign(E.clean(data), extra || {})) });
  }
  function fmtN(n) { return String(E.round(n)); }

  // ---------------- The balance chart ----------------
  // x = minutes, y = Nults carried. Areas as bands, shop visits as dashed lines, purchases labelled.
  GS.econChart = function (e, sim, onRead, width) {
    var sv = U.svg, W = Math.round(Math.max(640, Math.min(1200, width || 1000))), H = 340, L = 64, R = 24, T = 52, Bm = 46;
    var pw = W - L - R, ph = H - T - Bm;
    var maxN = Math.max(10, Math.max.apply(null, sim.points.map(function (p) { return p.n; })));
    var stepY = niceStep(maxN / 4), top = Math.ceil(maxN / stepY) * stepY;
    var maxT = Math.max(1, sim.minutes);
    function X(t) { return L + t / maxT * pw; }
    function Y(n) { return T + ph - n / top * ph; }
    var svg = sv('svg', { class: 'econ-chart', id: 'econ-chart', viewBox: '0 0 ' + W + ' ' + H, role: 'img', preserveAspectRatio: 'xMidYMid meet',
      'aria-label': 'Nults carried over ' + Math.round(maxT) + ' minutes. ' + (sim.first ? 'First shop visit at minute ' + Math.round(sim.first.t) + ' with about ' + fmtN(sim.first.arrive) + ' Nults.' : 'No shop visit.') });
    // bands
    sim.bands.forEach(function (b, i) {
      svg.appendChild(sv('rect', { x: X(b.from), y: T, width: X(b.to) - X(b.from), height: ph, class: 'band' + (i % 2 ? ' odd' : '') }));
      var w = X(b.to) - X(b.from);
      var small = U.fit(b.name, w - 10, 20) !== b.name;
      var lab = U.fit(b.name, w - 8, small ? 15 : 20);
      if (lab) svg.appendChild(sv('text', { x: X(b.from) + 6, y: T - 12, class: 'band-name' + (small ? ' small' : '') }, [lab]));
      if (i) svg.appendChild(sv('line', { x1: X(b.from), y1: T - 4, x2: X(b.from), y2: T + ph, class: 'band-edge' }));
    });
    // y grid + labels
    for (var v = 0; v <= top + 1e-9; v += stepY) {
      svg.appendChild(sv('line', { x1: L, y1: Y(v), x2: W - R, y2: Y(v), class: v ? 'grid' : 'axis' }));
      svg.appendChild(sv('text', { x: L - 8, y: Y(v) + 6, class: 'tick', 'text-anchor': 'end' }, [String(v)]));
    }
    // x ticks every 5 minutes (10 if long)
    var xs = maxT > 60 ? 10 : 5;
    for (var t = 0; t <= maxT + 1e-9; t += xs) svg.appendChild(sv('text', { x: X(t), y: H - Bm + 26, class: 'tick', 'text-anchor': 'middle' }, [String(t)]));
    svg.appendChild(sv('text', { x: W - R, y: H - 4, class: 'tick', 'text-anchor': 'end' }, ['minutes of play']));
    svg.appendChild(sv('text', { x: 4, y: T - 32, class: 'tick' }, ['Nults']));
    // shop visits
    var visits = sim.events.filter(function (x) { return x.kind === 'shop'; }), firstBox = null, deathBoxes = [];
    visits.forEach(function (s, i) {
      svg.appendChild(sv('line', { x1: X(s.t), y1: T, x2: X(s.t), y2: T + ph, class: 'shop-line' + (i ? ' later' : '') }));
      if (!i) svg.appendChild(sv('text', { x: X(s.t) - 6, y: T + 20, class: 'shop-label', 'text-anchor': 'end' }, ['First shop']));
      if (!i) firstBox = { x1: X(s.t) - 120, x2: X(s.t), y1: T, y2: T + 26 };
    });
    // the line
    var d = sim.points.map(function (p, i) { return (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.n).toFixed(1); }).join(' ');
    svg.appendChild(sv('path', { d: d, class: 'bal-line' }));
    // deaths: small mark under each drop
    sim.deaths.forEach(function (dd) {
      if (dd.loss < 0.5) return;
      var after = sim.points.filter(function (p) { return Math.abs(p.t - dd.t) < 1e-9; });
      var pt = after[after.length - 1];
      deathBoxes.push({ x1: X(dd.t) - 10, x2: X(dd.t) + 10, y1: Y(pt.n) + 6, y2: Y(pt.n) + 20 });
      svg.appendChild(sv('path', { d: 'M' + (X(dd.t) - 5) + ' ' + (Y(pt.n) + 8) + ' l10 10 m0 -10 l-10 10', class: 'death-mark' }));
    });
    // purchases: dot after each drop, name beside it. Labels are moved down (then up) until they don't overlap.
    var seen = {}, boxes = (firstBox ? [firstBox] : []).concat(deathBoxes), LH = 22;
    function lineHits(b) {
      for (var xx = b.x1; xx <= b.x2; xx += 4) {
        var yy = Y(valueAt(sim.points, (xx - L) / pw * maxT));
        if (yy >= b.y1 - 3 && yy <= b.y2 + 3) return true;
      }
      // vertical drops at shop visits and deaths
      return sim.points.some(function (p, i) { var q = sim.points[i + 1]; return q && Math.abs(q.t - p.t) < 1e-9 && X(p.t) >= b.x1 - 3 && X(p.t) <= b.x2 + 3 && Math.min(Y(p.n), Y(q.n)) <= b.y2 && Math.max(Y(p.n), Y(q.n)) >= b.y1; });
    }
    function hits(b) { return boxes.some(function (o) { return b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1; }); }
    sim.bought.forEach(function (bp) {
      var after = sim.points.filter(function (p) { return Math.abs(p.t - bp.t) < 1e-9; });
      var key = bp.t.toFixed(3);
      seen[key] = (seen[key] || 0) + 1;
      var pt = after[seen[key]] || after[after.length - 1];
      var y = Y(pt.n);
      svg.appendChild(sv('circle', { cx: X(bp.t), cy: y, r: 6, class: 'buy-dot' }));
      var text = U.fit(bp.name || 'Item', 200, 18) + ' −' + bp.price, tw = text.length * 18 * 0.6;
      var tries = [0];
      for (var k = 1; k < 16; k++) { tries.push(k * LH); tries.push(-k * LH); }
      // try left of the drop, then right; move up/down until clear of other labels, death marks and the line
      var best = null;
      for (var j = 0; j < tries.length && !best; j++) {
        [false, true].forEach(function (rt) {
          if (best) return;
          var bx = rt ? X(bp.t) + 12 : X(bp.t) - 12 - tw, cy = y + 6 + tries[j];
          if (bx < L + 2 || bx + tw > W - 2 || cy - 16 < T || cy > T + ph - 4) return;
          var bb = { x1: bx, x2: bx + tw, y1: cy - 16, y2: cy + 4 };
          if (!hits(bb) && !lineHits(bb)) best = { right: rt, x1: bx, ly: cy };
        });
      }
      if (!best) { var rr = X(bp.t) + 12 + tw < W - 4; best = { right: rr, x1: rr ? X(bp.t) + 12 : X(bp.t) - 12 - tw, ly: y + 6 }; }
      var right = best.right, x1 = best.x1, ly = best.ly;
      boxes.push({ x1: x1, x2: x1 + tw, y1: ly - 16, y2: ly + 4 });
      if (Math.abs(ly - y - 6) > 4) svg.appendChild(sv('line', { x1: X(bp.t) + (right ? 7 : -7), y1: y, x2: right ? x1 - 2 : x1 + tw + 2, y2: ly - 6, class: 'buy-leader' }));
      svg.appendChild(sv('text', { x: right ? x1 : x1 + tw, y: ly, class: 'buy-label', 'text-anchor': right ? 'start' : 'end' }, [text]));
    });
    // read-out: tap or move over the chart
    var cross = sv('line', { x1: 0, y1: T, x2: 0, y2: T + ph, class: 'cross', visibility: 'hidden' });
    var dot = sv('circle', { r: 7, class: 'cross-dot', visibility: 'hidden' });
    svg.appendChild(cross); svg.appendChild(dot);
    var hit = sv('rect', { x: L, y: T, width: pw, height: ph, class: 'hit' });
    svg.appendChild(hit);
    function read(ev) {
      var r = svg.getBoundingClientRect();
      var px = (ev.clientX - r.left) / r.width * W;
      var tt = Math.max(0, Math.min(maxT, (px - L) / pw * maxT));
      var n = valueAt(sim.points, tt);
      cross.setAttribute('x1', X(tt)); cross.setAttribute('x2', X(tt)); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', X(tt)); dot.setAttribute('cy', Y(n)); dot.setAttribute('visibility', 'visible');
      var area = sim.bands.filter(function (b) { return tt >= b.from - 1e-9 && tt <= b.to + 1e-9; })[0];
      onRead('Minute ' + (Math.round(tt * 10) / 10) + (area ? ' (' + area.name + ')' : '') + ': about ' + fmtN(n) + ' Nults carried.');
    }
    hit.addEventListener('pointerdown', read);
    hit.addEventListener('pointermove', read);
    return svg;
  };
  function niceStep(x) {
    var p = Math.pow(10, Math.floor(Math.log10(Math.max(1, x)))), m = x / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  function valueAt(pts, t) {
    var v = 0;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].t <= t + 1e-9) { v = pts[i].n; continue; }
      var a = pts[i - 1], b = pts[i];
      return a.n + (b.n - a.n) * (t - a.t) / (b.t - a.t);
    }
    return v;
  }

  // ---------------- Screen ----------------
  S.economy = function () {
    if (!D.unlocked('M4')) return U.locked('Economy calculator', 'M4', 'M3', 'Economy');
    var cur = D.economy('current');
    if (!cur) { writeEcon('current', E.fromAnswers(D.economyAnswers()), 'draft'); cur = D.economy('current'); }
    var e = clone(cur.data), status = cur.status === 'locked' ? 'locked' : 'draft';
    var openWhy = {}, offs = [];
    var plan = D.healthPlanMinutes();

    var root = U.page('economy');
    root.appendChild(U.back('#/'));
    var saver = U.saver(function (st) { status = st; writeEcon('current', e, st); paintHead(); });
    offs.push(saver.line);
    function onHide() { saver.flush(); }
    window.addEventListener('pagehide', onHide);
    var lastW = window.innerWidth;
    function onResize() { if (window.innerWidth !== lastW) { lastW = window.innerWidth; recalc(); } } // redraw the chart for the new width
    window.addEventListener('resize', onResize);
    function changed() { saver.changed(); if (status !== 'draft') { status = 'draft'; paintHead(); } recalc(); }

    var chipBox = el('span');
    var lockNote = el('p', { class: 'muted bc-lock-note' });
    function paintHead() {
      chipBox.textContent = ''; chipBox.appendChild(U.chip(status));
      lockNote.textContent = D.lockedRow('economy:current') && status !== 'locked' ? 'The Game Doc keeps your last locked numbers until you lock again.' : '';
    }
    root.appendChild(el('header', { class: 'lv-head' }, el('div', { class: 'lv-title' }, el('h1', { class: 'lv-name', text: 'Economy calculator' }), chipBox),
      el('div', { class: 'lv-save' }, saver.line, saver.hint)));
    root.appendChild(el('p', { class: 'lede muted ec-lede', text: 'Change what Nults come from and what things cost. The chart shows what a player carries as they play.' }));

    // ---- results ----
    var stats = el('section', { class: 'ec-stats', 'aria-label': 'Results' });
    var chartCard = el('section', { class: 'card ec-chart-card', 'aria-label': 'Nults over time' });
    var firstCard = el('section', { class: 'card ec-first', id: 'ec-first', 'aria-label': 'First shop visit' });
    var rulesBox = el('aside', { class: 'card lv-rules ec-rules', 'aria-label': 'Real-choice checker' });
    var inputs = el('div', { class: 'ec-inputs' });
    root.appendChild(stats);
    root.appendChild(chartCard);
    root.appendChild(el('div', { class: 'ec-main' }, inputs, el('div', { class: 'ec-side' }, firstCard, rulesBox)));

    var sumBtn = el('button', { class: 'btn ghost sum-btn', type: 'button', id: 'ec-sum' });
    var rq = false;
    function recalc() { if (!rq) { rq = true; requestAnimationFrame(paintResults); } }
    function paintResults() {
      rq = false;
      var c, sim, rules;
      try { c = E.clean(e); sim = E.simulate(c); rules = E.check(c, { healthPlanMinutes: plan }, sim); }
      catch (x) { console.error(x); stats.textContent = ''; stats.appendChild(el('p', { class: 'inline-msg err', text: 'The calculator broke on these numbers: ' + x.message + '. Tell Dad.' })); return; }
      // stats
      stats.textContent = '';
      var h = E.healthItem(c);
      function stat(id, big, unit, line) { return el('div', { class: 'stat', id: id }, el('span', { class: 'stat-big' }, el('b', { text: big }), el('span', { text: ' ' + unit })), el('span', { class: 'stat-line', text: line })); }
      stats.appendChild(stat('st-rate', String(Math.round(sim.rate * 10) / 10), 'Nults a minute', 'From ' + c.sources.length + (c.sources.length === 1 ? ' source' : ' sources') + '.'));
      stats.appendChild(stat('st-health', h && sim.rate > 0 ? E.mins(h.price / sim.rate) : '–', 'minutes', h ? 'to earn a Health upgrade.' + (plan ? ' You planned about ' + E.mins(plan) + '.' : '') : 'No Health upgrade in the shop.'));
      stats.appendChild(stat('st-first', sim.first ? fmtN(sim.first.arrive) : '–', 'Nults', sim.first ? 'at the first shop, after ' + sim.first.areaName + '.' : 'No shop visit.'));
      // chart
      chartCard.textContent = '';
      var readout = el('p', { class: 'chart-read', id: 'chart-read', 'aria-live': 'polite', text: 'Tap the chart to read a minute.' });
      chartCard.appendChild(el('div', { class: 'ec-chart-head' }, el('h2', { text: 'Nults carried' }),
        el('p', { class: 'chart-key', 'aria-hidden': 'true' }, el('span', { class: 'k-line' }), 'Nults', el('span', { class: 'k-shop' }), 'Shop visit', el('span', { class: 'k-buy' }), 'Buy', el('span', { class: 'k-death', text: '×' }), 'Death')));
      chartCard.appendChild(GS.econChart(c, sim, function (t) { readout.textContent = t; }, chartCard.clientWidth - 52));
      chartCard.appendChild(readout);
      var det = el('details', { class: 'ec-table' }, el('summary', { text: 'Show the numbers as a list' }));
      var ul = el('ul', { class: 'plain' });
      sim.events.forEach(function (ev) {
        var at = 'Minute ' + Math.round(ev.t * 10) / 10 + ': ';
        if (ev.kind === 'death') ul.appendChild(el('li', { text: at + 'a death in ' + c.areas[ev.area].name + ' loses about ' + fmtN(ev.loss) + ' Nults.' }));
        if (ev.kind === 'shop') ul.appendChild(el('li', { text: at + 'shop visit with about ' + fmtN(ev.arrive) + ' Nults.' + (ev.bought.length ? ' Buys ' + ev.bought.map(function (x) { return x.name; }).join(', ') + '.' : ' Buys nothing.') }));
      });
      ul.appendChild(el('li', { text: 'End of ' + c.areas[c.areas.length - 1].name + ': about ' + fmtN(sim.end) + ' Nults left.' }));
      det.appendChild(ul);
      chartCard.appendChild(det);
      // first shop visit
      firstCard.textContent = '';
      firstCard.appendChild(el('h2', { text: 'First shop visit' }));
      if (!sim.first) firstCard.appendChild(el('p', { text: 'There is no shop visit. Pick when the shop comes.' }));
      else {
        var f = sim.first;
        function names(xs) { return xs.length ? xs.map(function (x) { return (x.name || 'Item') + ' (' + x.price + ')'; }).join(', ') : 'nothing'; }
        firstCard.appendChild(el('p', { class: 'first-arrive' }, 'After ' + f.areaName + ', minute ' + Math.round(f.t) + '. You arrive with about ', el('b', { text: fmtN(f.arrive) + ' Nults' }), '.'));
        firstCard.appendChild(el('p', { class: 'first-can' }, el('b', { text: 'You can buy: ' }), names(f.canBuy) + '.'));
        firstCard.appendChild(el('p', { class: 'first-cant' }, el('b', { text: "You can't buy yet: " }), names(f.cantBuy) + '.'));
      }
      U.rules(rulesBox, 'Real-choice checker', rules, openWhy);
      U.summary(sumBtn, rules, rulesBox);
      // live "minutes of play" next to each price, "Nults a minute" next to each source
      inputs.querySelectorAll('[data-item-min]').forEach(function (n) {
        var it = e.items[+n.getAttribute('data-item-min')];
        n.textContent = it && sim.rate > 0 ? '≈ ' + E.mins(it.price / sim.rate) + ' min of play' : '';
      });
      inputs.querySelectorAll('[data-src-rate]').forEach(function (n) {
        var s = e.sources[+n.getAttribute('data-src-rate')];
        n.textContent = s ? '= ' + Math.round(s.nults * s.perMinute * 10) / 10 + ' Nults a minute' : '';
      });
    }

    // ---- inputs ----
    function textIn(id, val, label, ph, onIn) {
      var i = el('input', { class: 'field', id: id, type: 'text', maxlength: 60, value: val, autocomplete: 'off', placeholder: ph, 'aria-label': label });
      i.addEventListener('input', function () { onIn(i.value); });
      return i;
    }
    function iconBtn(icon, label, fn, dis, extra) { return el('button', Object.assign({ class: 'btn icon-btn', type: 'button', 'aria-label': label, disabled: !!dis, onclick: fn }, extra || {}), GS.icon(icon, 20)); }
    function confirmRemove(what, fn) {
      return async function () { var ok = await GS.confirm({ title: 'Remove ' + what + '?', body: 'The old version stays in the sheet.', ok: 'Remove it', cancel: 'Keep it' }); if (ok) fn(); };
    }
    function paintInputs() {
      inputs.textContent = '';
      // sources
      var src = el('section', { class: 'card ec-card', id: 'ec-sources' }, el('h2', { text: 'Where Nults come from' }));
      var sl = el('ul', { class: 'ec-rows' });
      e.sources.forEach(function (s, i) {
        sl.appendChild(el('li', { class: 'ec-row', 'data-i': i },
          el('div', { class: 'ec-row-head' }, textIn('src-name-' + i, s.name, 'Source name', 'Where they come from', function (v) { s.name = v; changed(); }),
            iconBtn('trash', 'Remove ' + (s.name || 'this source'), confirmRemove('"' + (s.name || 'this source') + '"', function () { e.sources.splice(i, 1); paintInputs(); changed(); }))),
          el('div', { class: 'ec-nums' },
            U.numField({ id: 'src-nults-' + i, label: 'Nults each time', value: s.nults, min: 0, max: 10000, step: 1, onChange: function (v) { s.nults = v; changed(); } }),
            U.numField({ id: 'src-pm-' + i, label: 'Times a minute', value: s.perMinute, min: 0, max: 60, step: 0.1, onChange: function (v) { s.perMinute = v; changed(); } }),
            el('span', { class: 'ec-calc', 'data-src-rate': i }))));
      });
      src.appendChild(sl);
      src.appendChild(el('button', { class: 'btn', type: 'button', id: 'add-source', onclick: function () { e.sources.push({ name: '', nults: 10, perMinute: 1 }); paintInputs(); changed(); } }, GS.icon('plus', 20), el('span', { text: 'Add a source' })));
      inputs.appendChild(src);

      // areas and shop
      var ar = el('section', { class: 'card ec-card', id: 'ec-areas' }, el('h2', { text: 'Areas and the shop' }));
      var al = el('ul', { class: 'ec-rows' });
      var shopPick = el('div', { class: 'chip-pick', role: 'radiogroup', 'aria-label': 'First shop visit after' });
      function paintShop() {
        shopPick.textContent = '';
        e.areas.forEach(function (a, i) {
          var on = e.shopAfter === i;
          shopPick.appendChild(el('button', { class: 'btn pick' + (on ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-shop': i,
            text: 'After ' + (a.name || 'area ' + (i + 1)), onclick: function () { e.shopAfter = i; paintShop(); changed(); } }));
        });
      }
      e.areas.forEach(function (a, i) {
        al.appendChild(el('li', { class: 'ec-row ec-row-inline', 'data-i': i },
          textIn('area-name-' + i, a.name, 'Area name', 'Area name', function (v) { a.name = v; paintShop(); changed(); }),
          U.numField({ id: 'area-min-' + i, label: 'Minutes', value: a.minutes, min: 1, max: 120, step: 1, unit: 'min', onChange: function (v) { a.minutes = v; changed(); } }),
          iconBtn('trash', 'Remove ' + (a.name || 'this area'), confirmRemove('"' + (a.name || 'this area') + '"', function () {
            e.areas.splice(i, 1); if (e.shopAfter >= e.areas.length) e.shopAfter = e.areas.length - 1; else if (e.shopAfter > i) e.shopAfter--;
            paintInputs(); changed();
          }), e.areas.length < 2)));
      });
      ar.appendChild(al);
      ar.appendChild(el('button', { class: 'btn', type: 'button', id: 'add-area', onclick: function () { e.areas.push({ name: 'Area ' + e.areas.length, minutes: 10 }); paintInputs(); changed(); } }, GS.icon('plus', 20), el('span', { text: 'Add an area' })));
      ar.appendChild(el('h3', { class: 'small-h ec-sub', text: 'First shop visit' }));
      ar.appendChild(shopPick);
      ar.appendChild(el('p', { class: 'muted ec-help', text: 'After the first visit, the player shops again at the end of every later area.' }));
      paintShop();
      inputs.appendChild(ar);

      // items
      var its = el('section', { class: 'card ec-card', id: 'ec-items' }, el('h2', { text: 'Shop items, in buy order' }));
      var il = el('ol', { class: 'ec-rows' });
      e.items.forEach(function (it, i) {
        function move(d) {
          var j = i + d; e.items.splice(j, 0, e.items.splice(i, 1)[0]);
          e.items.forEach(function (x, k) { x.buyOrder = k + 1; });
          paintInputs(); changed();
          var b = inputs.querySelector('#ec-items .ec-row[data-i="' + j + '"] [data-move="' + (d < 0 ? 'up' : 'down') + '"]');
          if (b && !b.disabled) b.focus();
        }
        il.appendChild(el('li', { class: 'ec-row', 'data-i': i },
          el('div', { class: 'ec-row-head' }, el('span', { class: 'atk-num', text: String(i + 1), 'aria-hidden': 'true' }),
            textIn('item-name-' + i, it.name, 'Item name', 'Item name', function (v) { it.name = v; changed(); }),
            el('span', { class: 'atk-moves' },
              iconBtn('up', 'Buy ' + (it.name || 'this item') + ' earlier', function () { move(-1); }, i === 0, { 'data-move': 'up' }),
              iconBtn('down', 'Buy ' + (it.name || 'this item') + ' later', function () { move(1); }, i === e.items.length - 1, { 'data-move': 'down' }),
              iconBtn('trash', 'Remove ' + (it.name || 'this item'), confirmRemove('"' + (it.name || 'this item') + '"', function () { e.items.splice(i, 1); e.items.forEach(function (x, k) { x.buyOrder = k + 1; }); paintInputs(); changed(); })))),
          el('div', { class: 'ec-nums' },
            U.numField({ id: 'item-price-' + i, label: 'Price', value: it.price, min: 0, max: 100000, step: 10, unit: 'Nults', onChange: function (v) { it.price = v; changed(); } }),
            el('span', { class: 'ec-calc', 'data-item-min': i }))));
      });
      its.appendChild(il);
      its.appendChild(el('button', { class: 'btn', type: 'button', id: 'add-item', onclick: function () { e.items.push({ name: '', price: 100, buyOrder: e.items.length + 1 }); paintInputs(); changed(); } }, GS.icon('plus', 20), el('span', { text: 'Add an item' })));
      its.appendChild(el('p', { class: 'muted ec-help', text: 'At a shop the player buys the first item they can afford, then the next, in this order. If they can\'t afford the next one, they save for it.' }));
      inputs.appendChild(its);

      // deaths
      var dc = el('section', { class: 'card ec-card', id: 'ec-deaths' }, el('h2', { text: 'Dying' }));
      var rcVal = el('output', { class: 'tune-val', for: 'ec-recover' });
      var rcMean = el('p', { class: 'tune-meaning' });
      var rc = el('input', { class: 'slider', id: 'ec-recover', type: 'range', min: 0, max: 100, step: 5, value: e.recoverChance, 'aria-label': 'Nults won back after a death' });
      function paintRc() {
        rcVal.textContent = e.recoverChance + '%';
        rcMean.textContent = e.recoverChance === 0 ? 'A death loses everything the player carries.' : e.recoverChance === 100 ? 'The player always gets everything back.' :
          'The player wins back about ' + e.recoverChance + '% of what they drop. The rest is lost.';
      }
      rc.addEventListener('input', function () { e.recoverChance = Number(rc.value); paintRc(); changed(); });
      paintRc();
      dc.appendChild(el('div', { class: 'ec-nums' }, U.numField({ id: 'ec-deaths-n', label: 'Deaths in each area', value: e.deathsPerArea, min: 0, max: 5, step: 1, onChange: function (v) { e.deathsPerArea = v; changed(); } })));
      dc.appendChild(el('div', { class: 'tune-row' }, el('div', { class: 'tune-top' }, el('label', { class: 'tune-label', for: 'ec-recover', text: 'Nults won back' }), rcVal),
        el('div', { class: 'slider-wrap' }, el('span', { class: 'tick', text: '0%' }), rc, el('span', { class: 'tick', text: '100%' })), rcMean));
      var dr = D.ans('death-revisit');
      if (dr.choice) dc.appendChild(el('p', { class: 'muted ec-help', text: 'Your rule: ' + (dr.choice === 'own' ? dr.own : D.choiceLabel('death-revisit')) + '.' }));
      inputs.appendChild(dc);

      // presets
      inputs.appendChild(presets());
      recalc();
    }

    // ---- presets ----
    var info = el('p', { class: 'muted preset-info', 'aria-live': 'polite' });
    var presetMsg = el('p', { class: 'inline-msg', role: 'status' });
    function presets() {
      var a = D.economy('A'), b = D.economy('B');
      info.textContent = 'Preset A: ' + (a ? 'saved ' + GS.fmtDate(a.ts) : 'empty') + '. Preset B: ' + (b ? 'saved ' + GS.fmtDate(b.ts) : 'empty') + '.';
      function save(slot) { writeEcon(slot, e, 'locked', { label: slot }); presetMsg.textContent = 'Saved as ' + slot + '.'; paintInputsKeepScroll(); }
      function load(slot) {
        var p = D.economy(slot); if (!p) return;
        e = clone(p.data); presetMsg.textContent = 'Loaded ' + slot + '.'; paintInputsKeepScroll(); changed();
      }
      return el('section', { class: 'card ec-card tune-bar', id: 'ec-presets' }, el('h2', { text: 'Presets' }),
        el('div', { class: 'row' },
          el('button', { class: 'btn', type: 'button', id: 'ec-save-a', text: 'Save as A', onclick: function () { save('A'); } }),
          el('button', { class: 'btn', type: 'button', id: 'ec-save-b', text: 'Save as B', onclick: function () { save('B'); } }),
          el('button', { class: 'btn', type: 'button', id: 'ec-load-a', text: 'Load A', disabled: !a, onclick: function () { load('A'); } }),
          el('button', { class: 'btn', type: 'button', id: 'ec-load-b', text: 'Load B', disabled: !b, onclick: function () { load('B'); } })),
        info,
        el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', id: 'ec-reset', text: 'Reset to my answers', onclick: async function () {
          var ok = await GS.confirm({ title: 'Reset to your answers?', body: 'The numbers go back to what your M4 answers say. Save a preset first if you want to keep these.', ok: 'Reset', cancel: 'Not yet' });
          if (!ok) return;
          e = clone(E.fromAnswers(D.economyAnswers())); presetMsg.textContent = 'Back to your answers.'; paintInputsKeepScroll(); changed();
        } })),
        presetMsg);
    }
    function paintInputsKeepScroll() { var y = window.scrollY; paintInputs(); window.scrollTo(0, y); }

    // ---- lock ----
    var lockBtn = el('button', { class: 'btn seal-btn', type: 'button', id: 'ec-lock', onclick: async function () {
      var ok = await GS.confirm({ title: 'Lock these numbers?', body: 'Locked numbers go into the Game Doc. You can still change them later.', ok: 'Lock it in', cancel: 'Not yet' });
      if (!ok) return;
      saver.drop(); status = 'locked'; writeEcon('current', e, 'locked'); paintHead();
    } }, GS.seal('tiny'), el('span', { text: 'Lock it in' }));
    root.appendChild(el('div', { class: 'row actions sticky-actions' }, lockBtn, sumBtn, lockNote));

    var notesBox = el('section', { class: 'notes' });
    root.appendChild(notesBox);
    U.notes(notesBox, 'economy:current', 'No notes on the economy yet.');

    paintHead(); paintInputs();
    return { node: root, destroy: function () {
      saver.flush();
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('resize', onResize);
      offs.forEach(function (l) { l._off && l._off(); });
    } };
  };

  // Game Doc block from the locked economy.
  GS.econDoc = function () {
    var c = D.lockedEconomy();
    var item = el('div', { class: 'doc-item', id: 'doc-economy' }, el('h3', null, el('a', { href: '#/economy', text: 'Economy calculator' })));
    if (!c) { item.appendChild(el('p', { class: 'undecided', text: 'Not decided yet' })); return item; }
    var sim = E.simulate(c), h = E.healthItem(c);
    item.appendChild(el('p', { text: 'The player earns about ' + Math.round(sim.rate * 10) / 10 + ' Nults a minute from ' + c.sources.map(function (s) { return s.name || 'a source'; }).join(', ') + '.' +
      (h && sim.rate > 0 ? ' A Health upgrade (' + h.price + ') takes about ' + E.mins(h.price / sim.rate) + ' minutes.' : '') }));
    item.appendChild(el('p', { text: 'Areas: ' + c.areas.map(function (a) { return a.name + ' ' + a.minutes + ' min'; }).join(', ') + '. First shop after ' + c.areas[c.shopAfter].name +
      (sim.first ? ', arriving with about ' + fmtN(sim.first.arrive) + ' Nults' : '') + '.' }));
    item.appendChild(el('p', { text: 'Shop, in buy order: ' + c.items.map(function (x) { return (x.name || 'Item') + ' ' + x.price; }).join(', ') + '.' }));
    item.appendChild(el('p', { text: c.deathsPerArea + (c.deathsPerArea === 1 ? ' death' : ' deaths') + ' per area, ' + c.recoverChance + '% of dropped Nults won back.' }));
    return item;
  };
})(window.GS);
