// Tuning, Play and After play screens (Phase 2).
(function (GS) {
  var el = GS.el, D = GS.data, api = GS.api, T = window.GS_TUNING;
  var S = GS.screens;
  var DRAFT = 'gs-tuning-draft', LIVE = 'gs-tuning-live';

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
  function locked(title) {
    var root = page();
    root.appendChild(back('#/'));
    root.appendChild(head(title));
    root.appendChild(el('p', { class: 'empty-state', text: 'This tool opens when you reach M1 Game Feel. Dad marks M0 done to open it.' }));
    return { node: root };
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function readDraft() {
    var raw = lsGet(DRAFT);
    if (!raw) return null;
    try { return T.clean(JSON.parse(raw), D.startHealthAnswer()); } catch (e) { return null; }
  }

  // Asks for the hypothesis, then writes tuning:current and the live copy, then opens Play.
  function applyFlow(values) {
    var msg = el('p', { class: 'inline-msg err', role: 'alert' });
    var inp = el('input', { class: 'field', id: 'hyp', type: 'text', maxlength: 160, autocomplete: 'off', placeholder: 'tighter, heavier, more fun...' });
    var dlg;
    var form = el('form', { class: 'apply-form', onsubmit: function (e) {
      e.preventDefault();
      var h = inp.value.trim();
      if (!h) { msg.textContent = 'Finish the sentence first. A guess is what makes this a test.'; inp.focus(); return; }
      var ts = new Date().toISOString();
      api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'tuning:current', value: JSON.stringify({ values: values, hypothesis: h }), status: 'locked' });
      var ok = lsSet(LIVE, JSON.stringify({ values: values, hypothesis: h, ts: ts }));
      lsSet(DRAFT, JSON.stringify(values));
      if (!ok) { msg.textContent = "This iPad would not keep the numbers for the game (storage is full or private browsing). The game will use the starting numbers."; return; }
      dlg.close();
      if (location.hash === '#/play') GS.rerender(); else location.hash = '#/play';
    } },
      el('h2', { text: 'Apply my changes' }),
      el('p', { class: 'muted', text: 'Make a guess before you play. After you play, you will check if you were right.' }),
      el('label', { class: 'label', for: 'hyp', text: 'I think this will make the game feel ___' }), inp, msg,
      el('div', { class: 'row end' },
        el('button', { class: 'btn ghost', type: 'button', text: 'Not yet', onclick: function () { dlg.close(); } }),
        el('button', { class: 'btn seal-btn', type: 'submit', text: 'Apply and play' })));
    dlg = GS.dialog('Apply my changes', form);
    setTimeout(function () { inp.focus(); }, 50);
  }

  // ---------------- Tuning ----------------
  S.tuning = function () {
    if (!D.unlocked('M1')) return locked('Tuning');
    var defaults = D.defaultTuning();
    var applied = D.tuningCurrent();
    var vals = readDraft() || (applied ? Object.assign({}, applied.values) : Object.assign({}, defaults));
    var root = page('tuning');
    root.appendChild(back('#/'));
    root.appendChild(head('Tuning', 'Move the numbers to change how the game feels. Then apply, play and see if your guess was right.'));
    var line = statusLine();
    var rows = {}; // key -> {valueEl, meaningEl, input}
    var info = el('p', { class: 'muted preset-info', 'aria-live': 'polite' });

    function persist() { lsSet(DRAFT, JSON.stringify(vals)); paintDirty(); }
    function paintOne(key) {
      var d = T.defs[key], r = rows[key];
      if (d.type === 'toggle') {
        r.yes.className = 'btn pick' + (vals[key] ? ' on' : ''); r.yes.setAttribute('aria-checked', vals[key] ? 'true' : 'false');
        r.no.className = 'btn pick' + (!vals[key] ? ' on' : ''); r.no.setAttribute('aria-checked', !vals[key] ? 'true' : 'false');
        r.valueEl.textContent = vals[key] ? 'Yes' : 'No';
      } else {
        r.input.value = vals[key];
        r.valueEl.textContent = d.fmt(vals[key]);
      }
      r.meaningEl.textContent = d.meaning(vals[key], vals);
    }
    function paintAll() { Object.keys(rows).forEach(paintOne); paintDirty(); paintPresets(); }
    function paintDirty() {
      var base = applied ? applied.values : defaults;
      dirtyEl.textContent = same(vals, base) ? (applied ? 'Same as the numbers you last applied.' : 'Same as the starting numbers.') : 'You changed some numbers. They are kept on this iPad until you apply or reset.';
    }
    var dirtyEl = el('p', { class: 'muted', role: 'status' });

    T.groups.forEach(function (g) {
      var sec = el('section', { class: 'card tune-group' }, el('h2', { text: g.name }));
      g.items.forEach(function (d) {
        var valueEl = el('output', { class: 'tune-val', for: 'tn-' + d.key });
        var meaningEl = el('p', { class: 'tune-meaning', 'aria-live': 'polite' });
        var row = { valueEl: valueEl, meaningEl: meaningEl };
        var ctl;
        if (d.type === 'toggle') {
          row.yes = el('button', { class: 'btn pick', type: 'button', role: 'radio', text: 'Yes', 'data-key': d.key, 'data-val': 'yes', onclick: function () { vals[d.key] = true; persist(); paintOne(d.key); } });
          row.no = el('button', { class: 'btn pick', type: 'button', role: 'radio', text: 'No', 'data-key': d.key, 'data-val': 'no', onclick: function () { vals[d.key] = false; persist(); paintOne(d.key); } });
          ctl = el('div', { class: 'chip-pick', role: 'radiogroup', 'aria-label': d.label }, row.yes, row.no);
        } else {
          row.input = el('input', { class: 'slider', id: 'tn-' + d.key, type: 'range', min: d.min, max: d.max, step: d.step, 'data-key': d.key, 'aria-label': d.label });
          row.input.addEventListener('input', function () { vals[d.key] = Number(row.input.value); persist(); paintOne(d.key); });
          ctl = el('div', { class: 'slider-wrap' }, el('span', { class: 'tick', text: d.fmt(d.min) }), row.input, el('span', { class: 'tick', text: d.fmt(d.max) }));
        }
        rows[d.key] = row;
        sec.appendChild(el('div', { class: 'tune-row' },
          el('div', { class: 'tune-top' }, el('label', { class: 'tune-label', for: 'tn-' + d.key, text: d.label }), valueEl),
          ctl, meaningEl));
      });
      root.appendChild(sec);
    });

    // presets
    function paintPresets() {
      var a = D.preset('A'), b = D.preset('B');
      info.textContent = 'Preset A: ' + (a ? 'saved ' + GS.fmtDate(a.ts) : 'empty') + '. Preset B: ' + (b ? 'saved ' + GS.fmtDate(b.ts) : 'empty') + '.';
      loadA.disabled = !a; loadB.disabled = !b;
      lastBtn.disabled = !applied;
    }
    function savePreset(slot) {
      api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'tuning:' + slot, value: JSON.stringify({ values: vals, label: slot }), status: 'locked' });
      paintPresets();
    }
    function loadPreset(slot) {
      var p = D.preset(slot); if (!p) return;
      vals = Object.assign({}, p.values); persist(); paintAll();
    }
    var loadA = el('button', { class: 'btn', type: 'button', id: 'load-a', text: 'Load A', onclick: function () { loadPreset('A'); } });
    var loadB = el('button', { class: 'btn', type: 'button', id: 'load-b', text: 'Load B', onclick: function () { loadPreset('B'); } });
    var lastBtn = el('button', { class: 'btn', type: 'button', id: 'reset-last', text: 'Reset to last applied', onclick: function () { if (applied) { vals = Object.assign({}, applied.values); persist(); paintAll(); } } });
    var bar = el('section', { class: 'card tune-bar' },
      el('h2', { text: 'Presets' }),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', id: 'save-a', text: 'Save as A', onclick: function () { savePreset('A'); } }),
        el('button', { class: 'btn', type: 'button', id: 'save-b', text: 'Save as B', onclick: function () { savePreset('B'); } }),
        loadA, loadB),
      info,
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', id: 'reset-default', text: 'Reset to default', onclick: function () { vals = Object.assign({}, defaults); persist(); paintAll(); } }),
        lastBtn),
      dirtyEl);
    root.appendChild(bar);
    root.appendChild(el('div', { class: 'row actions sticky-actions' },
      el('button', { class: 'btn seal-btn big', type: 'button', id: 'apply-btn', text: 'Apply my changes', onclick: function () { applyFlow(Object.assign({}, vals)); } }), line));
    paintAll();
    return { node: root, destroy: function () { if (line._off) line._off(); } };
  };

  // ---------------- Play ----------------
  // Writes the level the game will load. Returns '' or a plain error.
  GS.writeLevelLive = function (lv) {
    var ok = lsSet('gs-level-live', JSON.stringify({ id: 'level:' + lv.uid, uid: lv.uid, name: lv.data.name, w: lv.data.w, h: lv.data.h, rows: lv.data.rows }));
    return ok ? '' : 'This iPad would not keep the level for the game (storage is full or private browsing).';
  };

  S.play = function (ctx, levelUid) {
    if (!D.unlocked('M1')) return locked('Play');
    var applied = D.tuningCurrent();
    // The game reads this copy. Keep it in step with the sheet, or with the starting numbers.
    lsSet(LIVE, JSON.stringify({ values: applied ? applied.values : D.defaultTuning(), hypothesis: applied ? applied.hypothesis : '', ts: applied ? applied.ts : '' }));
    var lv = levelUid ? D.level(levelUid) : null;
    var root = page('play');
    if (levelUid) {
      root.appendChild(back('#/levels/' + levelUid, 'Back to the editor'));
      if (!lv) { root.appendChild(head('That level is not here')); root.appendChild(el('p', { class: 'empty-state', text: 'It may have been deleted. Open the Level editor to pick another one.' })); return { node: root }; }
      var live = null;
      try { live = JSON.parse(lsGet('gs-level-live')); } catch (e) {}
      if (!live || live.uid !== levelUid) {
        var err = GS.writeLevelLive(lv);
        if (err) root.appendChild(el('p', { class: 'inline-msg err', role: 'alert', text: err }));
      }
      root.appendChild(head('Play: ' + lv.data.name, 'Play your level with your own tuning.'));
    } else {
      root.appendChild(back('#/'));
      root.appendChild(head('Play', 'Test your guess in the test room.'));
    }
    var card = el('section', { class: 'card hyp-card' });
    if (applied) {
      card.appendChild(el('p', { class: 'small-h', text: 'Your guess' }));
      card.appendChild(el('p', { class: 'hyp', text: 'I think this will make the game feel ' + applied.hypothesis }));
    } else {
      card.appendChild(el('p', { class: 'hyp', text: 'You have not applied any changes yet. The game uses the starting numbers.' }));
    }
    root.appendChild(card);
    var q = api.mock ? '?mock=1' : '';
    var src = 'game/index.html' + q + (q ? '&' : '?') + (levelUid ? 'level=1&' : '') + 'v=' + (window.GS_BUILD || '');
    var frame = el('iframe', { class: 'game-frame', id: 'game-frame', src: src, title: 'The game', allow: 'gamepad; fullscreen', allowfullscreen: 'true' });
    frame.addEventListener('load', function () { try { frame.contentWindow.focus(); } catch (e) {} });
    root.appendChild(el('div', { class: 'frame-wrap' }, frame));
    var draft = readDraft();
    var base = applied ? applied.values : D.defaultTuning();
    var changed = draft && !same(draft, base);
    root.appendChild(el('div', { class: 'row actions' },
      el('a', { class: 'btn seal-btn', id: 'done-btn', href: levelUid ? '#/afterplay/level/' + levelUid : '#/afterplay', text: 'Done playing' }),
      el('a', { class: 'btn', id: 'full-link', href: src, text: 'Full screen' }),
      levelUid ? el('a', { class: 'btn', href: '#/levels/' + levelUid, text: 'Change the level' }) : null,
      el('a', { class: 'btn', href: '#/tuning', text: 'Change numbers' }),
      changed ? el('button', { class: 'btn', type: 'button', id: 'apply-play', text: 'Apply my changes', onclick: function () { applyFlow(draft); } }) : null));
    if (changed) root.appendChild(el('p', { class: 'muted', text: 'You have changes on the Tuning screen that the game is not using yet.' }));
    root.appendChild(el('p', { class: 'muted', text: 'Move: arrows or A and D. Jump: Z, J or Space. Attack: X or K (hold Up or W for an upward slash). Heal: hold C or L when the Aoe meter is full. On iPad use the buttons on screen.' }));
    return { node: root };
  };

  // ---------------- After play ----------------
  var RIGHT = [['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']];
  function rightLabel(v) { return (RIGHT.filter(function (r) { return r[0] === v; })[0] || [0, ''])[1]; }

  S.afterplay = function (ctx, levelUid) {
    if (!D.unlocked('M1')) return locked('After play');
    var applied = D.tuningCurrent();
    var lv = levelUid ? D.level(levelUid) : null;
    var root = page('afterplay');
    root.appendChild(back(levelUid ? '#/play/level/' + levelUid : '#/play', 'Play'));
    root.appendChild(head('After play', lv ? 'You played "' + lv.data.name + '". Was your guess right? Write it down while you remember.' : 'Was your guess right? Write it down while you remember.'));
    var line = statusLine();
    var f = { right: '', fun: 0 };
    var msg = el('p', { class: 'inline-msg err', role: 'alert' });
    var card = el('form', { class: 'card form afterplay-form' });
    if (applied) card.appendChild(el('p', null, el('span', { class: 'small-h', text: 'Your guess' }), el('br'), 'I think this will make the game feel ' + applied.hypothesis));
    else card.appendChild(el('p', { class: 'muted', text: 'You played with the starting numbers, so there is no guess to check.' }));

    var rightBtns = {};
    var rightGroup = el('div', { class: 'chip-pick', role: 'radiogroup', 'aria-label': 'Was I right?' });
    RIGHT.forEach(function (r) {
      var b = el('button', { class: 'btn pick', type: 'button', role: 'radio', 'aria-checked': 'false', 'data-val': r[0], text: r[1], onclick: function () {
        f.right = r[0]; Object.keys(rightBtns).forEach(function (k) { rightBtns[k].className = 'btn pick' + (k === f.right ? ' on' : ''); rightBtns[k].setAttribute('aria-checked', k === f.right ? 'true' : 'false'); });
      } });
      rightBtns[r[0]] = b; rightGroup.appendChild(b);
    });
    var why = el('textarea', { class: 'field', id: 'ap-why', rows: 3, placeholder: 'What did you notice that tells you?' });
    var funBtns = [];
    var funGroup = el('div', { class: 'fun-pick', role: 'radiogroup', 'aria-label': 'How fun was it, 1 to 5' });
    for (var i = 1; i <= 5; i++) (function (n) {
      var b = el('button', { class: 'btn pick fun', type: 'button', role: 'radio', 'aria-checked': 'false', 'data-val': n, text: String(n), onclick: function () {
        f.fun = n; funBtns.forEach(function (x, j) { x.className = 'btn pick fun' + (j + 1 === n ? ' on' : ''); x.setAttribute('aria-checked', j + 1 === n ? 'true' : 'false'); });
      } });
      funBtns.push(b); funGroup.appendChild(b);
    })(i);
    var hardest = el('textarea', { class: 'field', id: 'ap-hard', rows: 2, placeholder: 'The part that was hardest' });
    var change = el('textarea', { class: 'field', id: 'ap-change', rows: 2, placeholder: 'One thing you would try next' });
    card.appendChild(el('h2', { class: 'small-h', text: 'Was I right?' }));
    card.appendChild(rightGroup);
    card.appendChild(el('label', { class: 'label', for: 'ap-why', text: 'Why?' })); card.appendChild(why);
    card.appendChild(el('h2', { class: 'small-h pad-top', text: 'How fun was it? (1 is boring, 5 is great)' }));
    card.appendChild(funGroup);
    card.appendChild(el('label', { class: 'label', for: 'ap-hard', text: 'What was hardest?' })); card.appendChild(hardest);
    card.appendChild(el('label', { class: 'label', for: 'ap-change', text: 'What would you change?' })); card.appendChild(change);
    card.appendChild(el('div', { class: 'row actions' }, el('button', { class: 'btn seal-btn', type: 'submit', id: 'ap-save', text: 'Save this playtest' }), line));
    card.appendChild(msg);
    card.addEventListener('submit', function (e) {
      e.preventDefault();
      if (applied && !f.right) { msg.textContent = 'Pick Yes, Partly or No for "Was I right?".'; return; }
      if (!f.fun) { msg.textContent = 'Tap a number from 1 to 5 for how fun it was.'; return; }
      msg.textContent = '';
      var uid = GS.uid();
      api.write('answers', { id: GS.uid(), who: GS.who, questionId: 'playtest:' + uid, status: 'locked', value: JSON.stringify({
        tuningTs: applied ? applied.ts : '', fun: f.fun, hardest: hardest.value.trim(), change: change.value.trim(), wasRight: f.right || '', why: why.value.trim(),
        levelId: levelUid ? 'level:' + levelUid : undefined, levelName: lv ? lv.data.name : undefined }) });
      GS.rerender();
    });
    root.appendChild(card);

    // history
    var hist = el('section', { class: 'playtest-history' }, el('h2', { text: 'Past playtests' }));
    var list = D.playtests();
    if (!list.length) hist.appendChild(el('p', { class: 'empty-state', text: 'No playtests yet. Your first one will show up here.' }));
    var ul = el('ul', { class: 'pt-list' });
    list.forEach(function (r) {
      var d = r.data;
      var hyp = D.hypothesisAt(d.tuningTs);
      var li = el('li', { class: 'card pt-item', 'data-id': r.questionId },
        el('div', { class: 'pt-top' }, el('span', { class: 'when', text: GS.fmtDate(r.ts) }),
          d.wasRight ? el('span', { class: 'chip pt-' + d.wasRight, text: 'Right: ' + rightLabel(d.wasRight) }) : null,
          el('span', { class: 'chip', text: 'Fun ' + d.fun + ' of 5' }),
          d.levelId ? el('span', { class: 'chip draft', text: 'Level: ' + (d.levelName || 'a level') }) : null),
        el('p', { class: 'pt-hyp' }, el('strong', { text: 'Guess: ' }), hyp ? 'I think this will make the game feel ' + hyp : 'Starting numbers, no guess'),
        d.why ? el('p', null, el('strong', { text: 'Why: ' }), d.why) : null,
        d.hardest ? el('p', null, el('strong', { text: 'Hardest: ' }), d.hardest) : null,
        d.change ? el('p', null, el('strong', { text: 'Would change: ' }), d.change) : null);
      D.notesFor(r.questionId).forEach(function (n) {
        li.appendChild(el('div', { class: 'note-card ' + (n.who || '') }, el('strong', { text: n.who === 'claude' ? 'Claude' : 'Dad' }), el('span', { class: 'when', text: GS.fmtDate(n.ts) }), el('p', { text: n.text })));
      });
      if (isDad()) {
        var ta = el('textarea', { class: 'field', rows: 2, 'aria-label': 'Add a note', placeholder: 'Write a note for Jayden' });
        var m = el('p', { class: 'inline-msg err', role: 'alert' });
        li.appendChild(el('div', { class: 'note-form' }, ta, el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', text: 'Add a note', onclick: function () {
          var t = ta.value.trim(); if (!t) { m.textContent = 'Write the note first.'; return; }
          api.write('notes', { id: GS.uid(), who: 'dad', targetId: r.questionId, text: t }); GS.rerender();
        } })), m));
      }
      ul.appendChild(li);
    });
    hist.appendChild(ul);
    root.appendChild(hist);
    return { node: root, destroy: function () { if (line._off) line._off(); } };
  };
})(window.GS);
