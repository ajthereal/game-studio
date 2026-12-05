// Shared pieces for the Phase 4 tools (Boss cards, Economy calculator): stepper, autosave, checker panel, notes.
(function (GS) {
  var el = GS.el, api = GS.api;
  var U = GS.toolUI = {};

  U.lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  U.lsSet = function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  U.back = function (href, text) { return el('a', { class: 'back', href: href }, GS.icon('back', 20), el('span', { text: text || 'Home' })); };
  U.page = function (cls) { return el('div', { class: 'page ' + (cls || '') }); };
  U.head = function (text, sub) { return el('header', { class: 'page-head' }, el('h1', { text: text }), sub ? el('p', { class: 'lede', text: sub }) : null); };
  U.chip = function (status) {
    if (status === 'locked') return el('span', { class: 'chip locked' }, GS.seal('tiny'), el('span', { text: 'Locked' }));
    return el('span', { class: 'chip draft', text: 'Draft' });
  };
  U.statusLine = function () {
    var n = el('p', { class: 'save-line', role: 'status', 'aria-live': 'polite' });
    function paint(s) { n.className = 'save-line ' + s.state; n.textContent = s.state === 'saving' ? 'Saving...' : s.state === 'saved' ? 'Saved' : s.state === 'error' ? s.msg : ''; }
    paint(api.status());
    n._off = api.onStatus(paint);
    return n;
  };
  U.locked = function (title, ms, prev, msName) {
    var root = U.page();
    root.appendChild(U.back('#/'));
    root.appendChild(U.head(title));
    root.appendChild(el('p', { class: 'empty-state', text: 'This tool opens when you reach ' + ms + ' ' + msName + '. Dad marks ' + prev + ' done to open it.' }));
    return { node: root };
  };

  // Number field with − and + buttons. o: {id, label, value, min, max, step, unit, onChange(v)}; min/max may be functions.
  U.stepper = function (o) {
    var dec = String(o.step).indexOf('.') >= 0 ? String(o.step).split('.')[1].length : 0;
    function lo() { return typeof o.min === 'function' ? o.min() : o.min; }
    function hi() { return typeof o.max === 'function' ? o.max() : o.max; }
    function fix(v) { return Number(Math.min(hi(), Math.max(lo(), v)).toFixed(dec)); }
    var val = o.value;
    var inp = el('input', { class: 'field step-in', id: o.id, type: 'text', inputmode: dec ? 'decimal' : 'numeric', autocomplete: 'off', value: String(val), 'aria-label': o.label });
    var minus = el('button', { class: 'btn step-btn', type: 'button', 'aria-label': 'Less ' + o.label.toLowerCase(), 'data-step': 'minus' }, GS.icon('minus', 20));
    var plus = el('button', { class: 'btn step-btn', type: 'button', 'aria-label': 'More ' + o.label.toLowerCase(), 'data-step': 'plus' }, GS.icon('plus', 20));
    var wrap = el('div', { class: 'stepper' }, minus, el('span', { class: 'step-box' }, inp, o.unit ? el('span', { class: 'step-unit', text: o.unit }) : null), plus);
    function paint() { inp.value = String(val); minus.disabled = val <= lo(); plus.disabled = val >= hi(); }
    function set(v) { v = fix(v); if (v === val) { paint(); return; } val = v; paint(); o.onChange(val); }
    minus.addEventListener('click', function () { set(val - o.step); });
    plus.addEventListener('click', function () { set(val + o.step); });
    inp.addEventListener('change', function () {
      var v = parseFloat(String(inp.value).replace(',', '.'));
      if (v !== v) { wrap.classList.add('bad'); setTimeout(function () { wrap.classList.remove('bad'); }, 600); paint(); return; }
      set(v);
    });
    inp.addEventListener('focus', function () { inp.select(); });
    paint();
    wrap.set = function (v) { val = fix(v); paint(); };
    wrap.repaint = paint;
    wrap.input = inp;
    return wrap;
  };

  // A labelled stepper: "Tell time" over the stepper.
  U.numField = function (o) {
    var s = U.stepper(o);
    return el('div', { class: 'num-field' }, el('label', { class: 'num-label', for: o.id, text: o.label }), s);
  };

  // Debounced draft saving. write(status) does the api.write. Returns {changed, flush, hint, line}.
  U.saver = function (write, delay) {
    var dirty = false, timer = null;
    var hint = el('span', { class: 'lv-pending', 'aria-live': 'polite' });
    var line = U.statusLine();
    function flush() {
      clearTimeout(timer); timer = null;
      if (!dirty) return;
      dirty = false; hint.textContent = ''; line.hidden = false;
      write('draft');
    }
    return {
      hint: hint, line: line,
      changed: function () { dirty = true; hint.textContent = 'Saves in a moment'; line.hidden = true; clearTimeout(timer); timer = setTimeout(flush, delay || 3000); },
      flush: flush,
      drop: function () { clearTimeout(timer); timer = null; dirty = false; hint.textContent = ''; line.hidden = false; },
      isDirty: function () { return dirty; }
    };
  };

  // Paints checker rules into box. openWhy is kept by the caller so it survives repaints.
  U.rules = function (box, title, rules, openWhy) {
    box.textContent = '';
    var bad = rules.filter(function (r) { return !r.ok; }).length;
    box.appendChild(el('div', { class: 'lv-rules-head' }, el('h2', { text: title }), el('span', { class: 'muted', text: bad ? bad + ' to look at' : 'All good' })));
    var ul = el('ul', { class: 'rule-list' });
    rules.forEach(function (r) {
      var open = !!openWhy[r.id];
      var mark = r.reminder && r.ok ? '“' : r.ok ? '✓' : '!';
      ul.appendChild(el('li', { class: 'rule ' + (r.ok ? 'ok' : 'warn') + (r.reminder ? ' reminder' : ''), 'data-rule': r.id },
        el('span', { class: 'rule-mark', 'aria-hidden': 'true', text: mark }),
        el('div', { class: 'rule-body' },
          el('p', { class: 'rule-text' }, el('span', { class: 'sr', text: r.reminder ? 'Reminder: ' : r.ok ? 'Good: ' : 'Look at this: ' }), r.text),
          r.link ? el('a', { class: 'rule-link', href: r.link, text: r.linkText || 'Open' }) : null),
        el('button', { class: 'btn ghost why-btn', type: 'button', 'aria-expanded': open ? 'true' : 'false', text: open ? 'Hide' : 'Why?',
          onclick: function () { openWhy[r.id] = !openWhy[r.id]; U.rules(box, title, rules, openWhy); } }),
        open ? el('p', { class: 'rule-why', text: r.why }) : null));
    });
    box.appendChild(ul);
    box.appendChild(el('p', { class: 'muted rule-foot', text: 'The checker never stops you saving. It only points at things.' }));
  };

  // "Checker: 2 to look at" in the sticky bar; tap scrolls to the checker.
  U.summary = function (btn, rules, box) {
    var bad = rules.filter(function (r) { return !r.ok; }).length;
    btn.textContent = '';
    btn.appendChild(el('span', { class: 'sum-mark' + (bad ? ' warn' : ''), 'aria-hidden': 'true', text: bad ? '!' : '✓' }));
    btn.appendChild(el('span', { text: bad ? 'Checker: ' + bad + ' to look at' : 'Checker: all good' }));
    btn.onclick = function () { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  };

  // Notes for a target id. Dad can add one.
  U.notes = function (box, targetId, emptyText) {
    function paint() {
      box.textContent = '';
      var notes = GS.data.notesFor(targetId);
      box.appendChild(el('h2', { class: 'small-h', text: 'Notes' }));
      if (!notes.length) box.appendChild(el('p', { class: 'muted', text: emptyText }));
      notes.forEach(function (n) {
        box.appendChild(el('div', { class: 'note-card ' + (n.who || '') },
          el('strong', { text: n.who === 'claude' ? 'Claude' : n.who === 'dad' ? 'Dad' : (n.who || 'Someone') }),
          el('span', { class: 'when', text: GS.fmtDate(n.ts) }), el('p', { text: n.text })));
      });
      if (GS.who === 'dad') {
        var ta = el('textarea', { class: 'field', rows: 3, 'aria-label': 'Add a note', placeholder: 'Write a note for Jayden' });
        var m = el('p', { class: 'inline-msg err', role: 'alert' });
        box.appendChild(el('div', { class: 'note-form' }, ta, el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', text: 'Add a note', onclick: function () {
          var t = ta.value.trim(); if (!t) { m.textContent = 'Write the note first.'; return; }
          api.write('notes', { id: GS.uid(), who: 'dad', targetId: targetId, text: t });
          paint();
        } })), m));
      }
    }
    paint();
  };

  // SVG helpers
  var NS = 'http://www.w3.org/2000/svg';
  U.svg = function (tag, attrs, kids) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (k) { if (k == null) return; n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return n;
  };
  // Cut text to fit a width (rough: 0.56 em per character).
  U.fit = function (text, width, size) {
    var max = Math.floor(width / (size * 0.56));
    if (max < 2) return '';
    return text.length <= max ? text : text.slice(0, Math.max(1, max - 1)) + '…';
  };
})(window.GS);
