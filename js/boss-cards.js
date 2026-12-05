// Boss cards (Phase 4, M3): list of cards, the card editor, pattern strip, Fair-fight checker.
(function (GS) {
  var el = GS.el, D = GS.data, api = GS.api, B = window.GS_BOSS, U = GS.toolUI;
  var S = GS.screens;

  function writeBoss(uid, data, status, extra) {
    api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'boss:' + uid, status: status,
      value: JSON.stringify(Object.assign({ name: data.name, arenaSketchId: data.arenaSketchId || '', hp: data.hp, reward: data.reward, phases: data.phases }, extra || {})) });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function attackCount(b) { return b.phases.reduce(function (s, p) { return s + p.attacks.length; }, 0); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // First open with no cards at all: make the two bosses from his answers.
  function ensureFirstCards() {
    if (D.bossRows().length) return false;
    B.fromAnswers(D.bossAnswers()).forEach(function (b) { writeBoss(GS.uid(), b, 'draft'); });
    return true;
  }

  function arenaThumb(id, cls) {
    var s = id ? D.sketch(id) : null, src = s ? api.imgUrl(s) : '';
    return src ? el('img', { class: cls, src: src, alt: '' }) : el('span', { class: cls + ' noimg', text: id ? 'Drawing not on this iPad yet' : 'No arena drawing' });
  }

  // ---------------- The pattern strip ----------------
  // One phase as a timeline: tell (hatched), strike (vermilion), punish (ink outline). Loops back to the start.
  GS.bossStrip = function (phase, idx) {
    var sv = U.svg, W = 820, LOOP = 50, FS = 21;
    var atks = phase.attacks;
    var total = atks.reduce(function (s, a) { return s + a.tellTime + B.ATTACK_TIME + a.punish; }, 0);
    var root = sv('svg', { class: 'strip', viewBox: '0 0 ' + W + ' 150', role: 'img', preserveAspectRatio: 'xMinYMin meet',
      'aria-label': 'Pattern for phase ' + (idx + 1) + ': ' + (atks.length ? atks.map(function (a, i) { return (a.name || 'attack ' + (i + 1)) + ', tell ' + a.tellTime + ' s, punish ' + a.punish + ' s'; }).join('; ') + '. Then it repeats.' : 'no attacks yet.') });
    var pid = 'hatch-' + idx + '-' + Math.random().toString(36).slice(2, 6);
    root.appendChild(sv('defs', {}, [
      sv('pattern', { id: pid, width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, [sv('line', { x1: 0, y1: 0, x2: 0, y2: 9, class: 'strip-hatch' })]),
      sv('marker', { id: pid + 'a', viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, [sv('path', { d: 'M0 0 L10 5 L0 10 z', class: 'strip-arrow' })])
    ]));
    if (!atks.length) {
      root.appendChild(sv('text', { x: 0, y: 70, class: 'strip-empty' }, ['No attacks in this phase yet.']));
      return root;
    }
    var k = (W - LOOP) / total, x = 0, Y = 34, H = 44;
    atks.forEach(function (a, i) {
      var wT = a.tellTime * k, wA = B.ATTACK_TIME * k, wP = a.punish * k, w = wT + wA + wP;
      var g = sv('g', { class: 'strip-atk', 'data-i': i });
      g.appendChild(sv('title', {}, [(a.name || 'Attack ' + (i + 1)) + ': tell ' + a.tellTime + ' s, strike 0.4 s, punish ' + a.punish + ' s']));
      if (wT > 0.5) g.appendChild(sv('rect', { x: x + 1, y: Y, width: Math.max(0, wT - 1), height: H, fill: 'url(#' + pid + ')', class: 'strip-tell' }));
      g.appendChild(sv('rect', { x: x + wT, y: Y, width: wA, height: H, class: 'strip-hit' }));
      if (wP > 0.5) g.appendChild(sv('rect', { x: x + wT + wA + 1.5, y: Y + 1.5, width: Math.max(0, wP - 4), height: H - 3, class: 'strip-punish' }));
      var name = U.fit(a.name.trim() || 'Attack ' + (i + 1), w - 6, FS);
      if (name) g.appendChild(sv('text', { x: x + 3, y: Y - 10, class: 'strip-name' }, [name]));
      var secs = U.fit((a.tellTime + B.ATTACK_TIME + a.punish).toFixed(1) + ' s', w - 6, FS - 3);
      if (secs) g.appendChild(sv('text', { x: x + 3, y: Y + H + 24, class: 'strip-secs' }, [secs]));
      root.appendChild(g);
      x += w;
      if (i < atks.length - 1) root.appendChild(sv('line', { x1: x, y1: Y - 4, x2: x, y2: Y + H + 4, class: 'strip-sep' }));
    });
    // loop: from the end, down and back to the start
    var yb = 128;
    root.appendChild(sv('path', { d: 'M' + (x + 4) + ' ' + (Y + H / 2) + ' H' + (x + LOOP - 18) + ' Q' + (x + LOOP - 6) + ' ' + (Y + H / 2) + ' ' + (x + LOOP - 6) + ' ' + (Y + H) +
      ' V' + (yb - 12) + ' Q' + (x + LOOP - 6) + ' ' + yb + ' ' + (x + LOOP - 18) + ' ' + yb + ' H14 Q4 ' + yb + ' 4 ' + (yb - 12) + ' V' + (Y + H + 32), class: 'strip-loop', 'marker-end': 'url(#' + pid + 'a)' }));
    root.appendChild(sv('text', { x: W / 2, y: yb - 6, class: 'strip-repeat', 'text-anchor': 'middle' }, ['repeats (' + total.toFixed(1) + ' s a loop)']));
    return root;
  };
  function stripLegend() {
    return el('p', { class: 'strip-legend', 'aria-hidden': 'true' },
      el('span', { class: 'key key-tell' }), 'Tell', el('span', { class: 'key key-hit' }), 'Strike 0.4 s', el('span', { class: 'key key-punish' }), 'Punish: hit back');
  }

  // ---------------- List ----------------
  S.bosses = function () {
    if (!D.unlocked('M3')) return U.locked('Boss cards', 'M3', 'M2', 'Enemies and Bosses');
    ensureFirstCards();
    var root = U.page('bosses');
    root.appendChild(U.back('#/'));
    root.appendChild(U.head('Boss cards', 'Plan every boss attack: the warning, the hit, the moment to hit back. The checker shows if the fight is fair.'));
    root.appendChild(el('div', { class: 'row' }, el('button', { class: 'btn seal-btn', type: 'button', id: 'new-boss', onclick: function () {
      var uid = GS.uid();
      writeBoss(uid, B.clean({ name: 'New boss', phases: [] }), 'draft');
      location.hash = '#/bosses/' + uid;
    } }, GS.icon('plus', 20), el('span', { text: 'New boss' }))));
    var list = D.bosses();
    if (!list.length) root.appendChild(el('p', { class: 'empty-state', text: 'No boss cards. Tap New boss to make one.' }));
    var ul = el('ul', { class: 'boss-grid' });
    var opts = D.bossRuleOpts();
    list.forEach(function (b) {
      var bad = B.check(b.data, opts).filter(function (r) { return !r.ok; }).length;
      ul.appendChild(el('li', null, el('a', { class: 'boss-tcard', href: '#/bosses/' + b.uid, 'data-uid': b.uid },
        el('span', { class: 'tc-name', text: b.data.name }),
        arenaThumb(b.data.arenaSketchId, 'tc-img'),
        el('span', { class: 'tc-stats' },
          el('span', null, el('b', { text: String(b.data.hp) }), ' health'),
          el('span', null, el('b', { text: String(b.data.phases.length) }), b.data.phases.length === 1 ? ' phase' : ' phases'),
          el('span', null, el('b', { text: String(attackCount(b.data)) }), attackCount(b.data) === 1 ? ' attack' : ' attacks')),
        el('span', { class: 'tc-foot' }, U.chip(b.status), el('span', { class: 'muted', text: bad ? bad + ' to look at' : 'Fair fight' })))));
    });
    root.appendChild(ul);
    return { node: root };
  };

  // ---------------- One card ----------------
  S.boss = function (uid) {
    if (!D.unlocked('M3')) return U.locked('Boss cards', 'M3', 'M2', 'Enemies and Bosses');
    var row = D.boss(uid);
    var root = U.page('boss-edit');
    root.appendChild(U.back('#/bosses', 'All bosses'));
    if (!row) {
      root.appendChild(U.head('That boss is not here'));
      root.appendChild(el('p', { class: 'empty-state', text: 'It may have been deleted. Go back to the list and pick another one.' }));
      return { node: root };
    }
    var b = clone(row.data), status = row.status === 'locked' ? 'locked' : 'draft';
    var pi = 0, openWhy = {}, offs = [];
    var opts = D.bossRuleOpts();

    var saver = U.saver(function (st) { status = st; writeBoss(uid, b, st); paintHead(); });
    offs.push(saver.line);
    function onHide() { saver.flush(); }
    window.addEventListener('pagehide', onHide);
    function changed() { saver.changed(); if (status !== 'draft') { status = 'draft'; paintHead(); } paintLock(); refresh(); }

    // header
    var title = el('h1', { class: 'lv-name' }), chipBox = el('span');
    function paintHead() { title.textContent = b.name.trim() || 'Unnamed boss'; chipBox.textContent = ''; chipBox.appendChild(U.chip(status)); }
    root.appendChild(el('header', { class: 'lv-head' }, el('div', { class: 'lv-title' }, title, chipBox), el('div', { class: 'lv-save' }, saver.line, saver.hint)));

    var edit = el('div', { class: 'bc-edit' });
    var rulesBox = el('aside', { class: 'card lv-rules bc-rules', 'aria-label': 'Fair-fight checker' });
    var cardSlot = el('div', { class: 'bc-card-slot' });
    root.appendChild(cardSlot);
    root.appendChild(el('div', { class: 'bc-main' }, edit, rulesBox));

    // ---- the trading card ----
    var card = el('section', { class: 'card boss-card', 'aria-label': 'Boss card' });
    var arenaBtn = el('button', { class: 'bc-arena', type: 'button', id: 'bc-arena', 'aria-label': 'Pick the arena drawing', onclick: pickArena });
    function paintArena() {
      arenaBtn.textContent = '';
      arenaBtn.appendChild(arenaThumb(b.arenaSketchId, 'bc-arena-img'));
      arenaBtn.appendChild(el('span', { class: 'bc-arena-cap' }, GS.icon('image', 18), el('span', { text: b.arenaSketchId ? 'Change arena' : 'Pick arena' })));
    }
    var nameIn = el('input', { class: 'field big', id: 'bc-name', type: 'text', maxlength: 60, value: b.name, autocomplete: 'off', 'aria-label': 'Boss name' });
    nameIn.addEventListener('input', function () { b.name = nameIn.value; paintHead(); changed(); });
    var hpStep = U.numField({ id: 'bc-hp', label: 'Health (hits to beat it)', value: b.hp, min: 1, max: 999, step: 5, onChange: function (v) { b.hp = v; changed(); } });
    var rewardIn = el('input', { class: 'field', id: 'bc-reward', type: 'text', maxlength: 120, value: b.reward, autocomplete: 'off', placeholder: 'What the player gets' });
    rewardIn.addEventListener('input', function () { b.reward = rewardIn.value; changed(); });
    card.appendChild(el('div', { class: 'bc-top' }, arenaBtn,
      el('div', { class: 'bc-fields' },
        el('label', { class: 'num-label', for: 'bc-name', text: 'Name' }), nameIn,
        el('div', { class: 'bc-row' }, hpStep,
          el('div', { class: 'num-field grow' }, el('label', { class: 'num-label', for: 'bc-reward', text: 'Reward' }), rewardIn)))));
    cardSlot.appendChild(card);

    // ---- phases ----
    var tabs = el('div', { class: 'phase-tabs', role: 'tablist', 'aria-label': 'Phases' });
    var panel = el('section', { class: 'card phase-panel', role: 'tabpanel', id: 'phase-panel' });
    edit.appendChild(tabs); edit.appendChild(panel);
    var stripBox = el('div', { class: 'strip-box' });
    var lockMsg = el('p', { class: 'muted bc-lock-note' });

    function paintTabs() {
      tabs.textContent = '';
      b.phases.forEach(function (p, i) {
        tabs.appendChild(el('button', { class: 'btn phase-tab' + (i === pi ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': i === pi ? 'true' : 'false', 'aria-controls': 'phase-panel', 'data-phase': i,
          onclick: function () { pi = i; paintTabs(); paintPanel(); } },
          el('span', { text: 'Phase ' + (i + 1) }), el('span', { class: 'tab-pct', text: p.startsAt + '%' })));
      });
      if (b.phases.length < 5) tabs.appendChild(el('button', { class: 'btn ghost add-phase', type: 'button', id: 'add-phase', onclick: addPhase }, GS.icon('plus', 18), el('span', { text: 'Add phase' })));
    }
    function addPhase() {
      var last = b.phases[b.phases.length - 1];
      var start = Math.max(1, Math.round(last.startsAt / 2));
      if (start >= last.startsAt) return;
      b.phases.push({ startsAt: start, note: '', attacks: clone(last.attacks) });
      pi = b.phases.length - 1;
      paintTabs(); paintPanel(); changed();
    }
    function paintStrip() {
      stripBox.textContent = '';
      stripBox.appendChild(GS.bossStrip(b.phases[pi], pi));
    }
    function paintPanel() {
      var p = b.phases[pi];
      panel.textContent = '';
      panel.setAttribute('aria-label', 'Phase ' + (pi + 1));
      var top = el('div', { class: 'phase-top' });
      if (pi === 0) top.appendChild(el('p', { class: 'phase-start', text: 'Phase 1 starts at full health (100%).' }));
      else {
        top.appendChild(U.numField({ id: 'ph-start', label: 'Starts when the boss has this much health left', value: p.startsAt, step: 1, unit: '%',
          min: function () { return pi + 1 < b.phases.length ? b.phases[pi + 1].startsAt + 1 : 1; },
          max: function () { return b.phases[pi - 1].startsAt - 1; },
          onChange: function (v) { p.startsAt = v; paintTabs(); changed(); } }));
      }
      var note = el('input', { class: 'field', id: 'ph-note', type: 'text', maxlength: 160, value: p.note, autocomplete: 'off', placeholder: pi ? 'What changes in this phase?' : 'How does the fight begin?' });
      note.addEventListener('input', function () { p.note = note.value; changed(); });
      top.appendChild(el('div', { class: 'num-field grow' }, el('label', { class: 'num-label', for: 'ph-note', text: 'Phase note' }), note));
      panel.appendChild(top);
      panel.appendChild(el('h2', { class: 'small-h', text: 'Pattern' }));
      panel.appendChild(stripBox);
      panel.appendChild(stripLegend());
      paintStrip();
      var ul = el('ol', { class: 'atk-list' });
      p.attacks.forEach(function (a, ai) { ul.appendChild(attackRow(p, a, ai)); });
      panel.appendChild(el('h2', { class: 'small-h', text: 'Attacks, in order' }));
      if (!p.attacks.length) panel.appendChild(el('p', { class: 'empty-state', text: 'No attacks in this phase. Add one.' }));
      panel.appendChild(ul);
      panel.appendChild(el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', id: 'add-attack', onclick: function () { p.attacks.push(B.attack({})); paintPanel(); changed(); focusLast(); } }, GS.icon('plus', 20), el('span', { text: 'Add attack' })),
        b.phases.length > 1 ? el('button', { class: 'btn ghost', type: 'button', id: 'remove-phase', onclick: removePhase }, GS.icon('trash', 20), el('span', { text: 'Remove phase ' + (pi + 1) })) : null));
    }
    function focusLast() { var f = panel.querySelectorAll('.atk-name'); if (f.length) f[f.length - 1].focus(); }
    async function removePhase() {
      var ok = await GS.confirm({ title: 'Remove phase ' + (pi + 1) + '?', body: 'Its attacks go with it. Undo is not possible, but the old version stays in the sheet.', ok: 'Remove it', cancel: 'Keep it' });
      if (!ok) return;
      b.phases.splice(pi, 1);
      b.phases[0].startsAt = 100;
      pi = Math.max(0, pi - 1);
      paintTabs(); paintPanel(); changed();
    }

    function attackRow(p, a, ai) {
      var pre = 'atk-' + ai + '-';
      function text(key, label, ph, max) {
        var inp = el('input', { class: 'field atk-' + key, id: pre + key, type: 'text', maxlength: max || 120, value: a[key], autocomplete: 'off', placeholder: ph, 'aria-label': label });
        inp.addEventListener('input', function () { a[key] = inp.value; changed(); });
        return inp;
      }
      function move(d) {
        var j = ai + d; if (j < 0 || j >= p.attacks.length) return;
        p.attacks.splice(j, 0, p.attacks.splice(ai, 1)[0]);
        paintPanel(); changed();
        var btn = panel.querySelector('.atk[data-i="' + j + '"] [data-move="' + (d < 0 ? 'up' : 'down') + '"]');
        if (btn && !btn.disabled) btn.focus();
      }
      var label = a.name.trim() || 'attack ' + (ai + 1);
      var up = el('button', { class: 'btn icon-btn', type: 'button', 'data-move': 'up', 'aria-label': 'Move ' + label + ' earlier', disabled: ai === 0, onclick: function () { move(-1); } }, GS.icon('up', 20));
      var down = el('button', { class: 'btn icon-btn', type: 'button', 'data-move': 'down', 'aria-label': 'Move ' + label + ' later', disabled: ai === p.attacks.length - 1, onclick: function () { move(1); } }, GS.icon('down', 20));
      var del = el('button', { class: 'btn icon-btn', type: 'button', 'data-act': 'remove', 'aria-label': 'Remove ' + label, onclick: async function () {
        var ok = await GS.confirm({ title: 'Remove ' + label + '?', body: 'It leaves this phase. The old version stays in the sheet.', ok: 'Remove it', cancel: 'Keep it' });
        if (!ok) return;
        p.attacks.splice(ai, 1); paintPanel(); changed();
      } }, GS.icon('trash', 20));
      return el('li', { class: 'atk', 'data-i': ai },
        el('div', { class: 'atk-head' }, el('span', { class: 'atk-num', text: String(ai + 1), 'aria-hidden': 'true' }), text('name', 'Attack name', 'Name the attack', 60), el('span', { class: 'atk-moves' }, up, down, del)),
        el('div', { class: 'atk-grid' },
          el('div', { class: 'num-field grow' }, el('label', { class: 'num-label', for: pre + 'tell', text: 'Tell: what the player sees or hears' }), text('tell', 'Tell', 'It raises its sword and shouts')),
          U.numField({ id: pre + 'tellTime', label: 'Tell time', value: a.tellTime, min: 0, max: 3, step: 0.1, unit: 's', onChange: function (v) { a.tellTime = v; changed(); } }),
          U.numField({ id: pre + 'damage', label: 'Damage', value: a.damage, min: 0, max: 7, step: 1, onChange: function (v) { a.damage = v; changed(); } }),
          U.numField({ id: pre + 'punish', label: 'Punish window', value: a.punish, min: 0, max: 5, step: 0.1, unit: 's', onChange: function (v) { a.punish = v; changed(); } }),
          el('div', { class: 'num-field grow wide' }, el('label', { class: 'num-label', for: pre + 'dodge', text: 'Dodge: how to avoid it' }), text('dodge', 'Dodge', 'Jump over it, then slash'))));
    }

    // ---- checker ----
    var rq = false;
    function refresh() { paintStrip(); if (!rq) { rq = true; requestAnimationFrame(runRules); } }
    function runRules() {
      rq = false;
      var rules;
      try { rules = B.check(b, opts); }
      catch (e) { console.error(e); rulesBox.textContent = ''; rulesBox.appendChild(el('p', { class: 'inline-msg err', text: 'The checker broke on this boss: ' + e.message + '. Tell Dad.' })); return; }
      U.rules(rulesBox, 'Fair-fight checker', rules, openWhy);
      U.summary(sumBtn, rules, rulesBox);
      rulesBox.appendChild(el('p', { class: 'muted rule-foot', text: 'Uses your tuning: ' + opts.startHealth + ' health, slash every ' + opts.attackCooldown + ' s.' }));
    }

    // ---- lock, delete ----
    var lockBtn = el('button', { class: 'btn seal-btn', type: 'button', id: 'bc-lock', onclick: async function () {
      var ok = await GS.confirm({ title: 'Lock this boss card?', body: 'Locked boss cards go into the Game Doc. You can still change them later.', ok: 'Lock it in', cancel: 'Not yet' });
      if (!ok) return;
      saver.drop();
      status = 'locked'; writeBoss(uid, b, 'locked'); paintHead(); paintLock();
    } }, GS.seal('tiny'), el('span', { text: 'Lock it in' }));
    var delBtn = el('button', { class: 'btn ghost', type: 'button', id: 'bc-delete', onclick: async function () {
      var ok = await GS.confirm({ title: 'Delete "' + (b.name || 'this boss') + '"?', body: 'It disappears from your boss cards. Dad can still find it in the sheet.', ok: 'Delete it', cancel: 'Keep it' });
      if (!ok) return;
      saver.drop();
      writeBoss(uid, b, status, { deleted: true });
      location.hash = '#/bosses';
    } }, GS.icon('trash', 20), el('span', { text: 'Delete boss' }));
    function paintLock() { lockMsg.textContent = D.lockedRow('boss:' + uid) && status !== 'locked' ? 'The Game Doc keeps your last locked card until you lock this one.' : ''; }
    var sumBtn = el('button', { class: 'btn ghost sum-btn', type: 'button', id: 'bc-sum' });
    root.appendChild(el('div', { class: 'row actions sticky-actions' }, lockBtn, sumBtn, delBtn, lockMsg));

    var notesBox = el('section', { class: 'notes' });
    root.appendChild(notesBox);
    U.notes(notesBox, 'boss:' + uid, 'No notes on this boss yet.');

    function pickArena() {
      var all = D.sketches();
      var dlg;
      var box = el('div', null, el('h2', { text: 'Pick the arena' }));
      if (!all.length) box.appendChild(el('p', null, 'Your sketchbook is empty. Add the boss room in the ', el('a', { href: '#/sketchbook', text: 'Sketchbook' }), ' first.'));
      else {
        var ul = el('ul', { class: 'book-thumbs' });
        all.forEach(function (s) {
          var src = api.imgUrl(s), on = b.arenaSketchId === s.id;
          ul.appendChild(el('li', null, el('button', { class: 'book-thumb' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-id': s.id,
            onclick: function () { b.arenaSketchId = s.id; dlg.close(); paintArena(); changed(); } },
            src ? el('img', { src: src, alt: '' }) : el('span', { class: 'noimg', text: 'Not here yet' }), el('span', { class: 'cap', text: s.title || 'Drawing' }))));
        });
        box.appendChild(ul);
        if (b.arenaSketchId) box.appendChild(el('button', { class: 'btn ghost', type: 'button', text: 'No arena drawing', onclick: function () { b.arenaSketchId = ''; dlg.close(); paintArena(); changed(); } }));
      }
      dlg = GS.dialog('Pick the arena', box);
    }

    paintHead(); paintArena(); paintTabs(); paintPanel(); runRules(); paintLock();
    return { node: root, destroy: function () {
      saver.flush();
      window.removeEventListener('pagehide', onHide);
      offs.forEach(function (l) { l._off && l._off(); });
    } };
  };

  // Game Doc section from locked boss cards.
  GS.bossDoc = function () {
    var list = D.lockedBosses();
    var s = el('section', { class: 'doc-sec', id: 'doc-bosses' }, el('h2', { text: 'Bosses' }));
    if (!list.length) { s.appendChild(el('p', { class: 'undecided', text: 'Not decided yet' })); return s; }
    list.forEach(function (b) {
      var item = el('div', { class: 'doc-item doc-boss' }, el('h3', { text: b.name }));
      item.appendChild(el('p', { text: b.hp + ' health. ' + plural(b.phases.length, 'phase', 'phases') + '.' + (b.reward ? ' Reward: ' + b.reward + '.' : '') }));
      b.phases.forEach(function (p, i) {
        var ul = el('ul', { class: 'plain' });
        p.attacks.forEach(function (a, ai) {
          ul.appendChild(el('li', { text: (a.name || 'Attack ' + (ai + 1)) + ': ' + (a.tell ? a.tell + ' (' + a.tellTime + ' s)' : 'tell ' + a.tellTime + ' s') +
            ', ' + plural(a.damage, 'damage', 'damage') + ', punish ' + a.punish + ' s' + (a.dodge ? '. Dodge: ' + a.dodge : '') }));
        });
        item.appendChild(el('p', { class: 'doc-phase', text: 'Phase ' + (i + 1) + ' (from ' + p.startsAt + '%)' + (p.note ? ': ' + p.note : '') }));
        item.appendChild(ul);
      });
      s.appendChild(item);
    });
    return s;
  };
})(window.GS);
