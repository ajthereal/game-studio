(function (GS) {
  var el = GS.el, D = GS.data, api = GS.api, I = GS.inputs;
  var S = GS.screens = {};

  var STATUS_LABEL = { none: 'Not started', draft: 'Draft', locked: 'Locked' };
  var REQ_STATUS = [
    ['new', 'New'], ['needs-info', 'Needs info'], ['planned', 'Planned'], ['built', 'Built'], ['not-now', 'Not now']
  ];
  var DOC_ORDER = ['Mood', 'Title', 'Hero', 'World', 'Names', 'Rules', 'Structure', 'Game feel', 'Tutorial', 'Enemies', 'Boss 1', 'Economy', 'Vine forest', 'Boss 2', 'Bosses', 'Playtesting', 'Launch', 'Story bits', 'Parked ideas'];

  function isDad() { return GS.who === 'dad'; }
  function back(href, text) {
    return el('a', { class: 'back', href: href }, GS.icon('back', 20), el('span', { text: text || 'Home' }));
  }
  function statusChip(state) {
    if (state === 'locked') return el('span', { class: 'chip locked' }, GS.seal('tiny'), el('span', { text: 'Locked' }));
    return el('span', { class: 'chip ' + state, text: STATUS_LABEL[state] });
  }
  function page(cls) { return el('div', { class: 'page ' + (cls || '') }); }
  function h1(text, sub) {
    return el('header', { class: 'page-head' }, el('h1', { text: text }), sub ? el('p', { class: 'lede', text: sub }) : null);
  }
  function msStatusLabel(id) { var m = D.milestones.filter(function (x) { return x.id === id; })[0]; return m ? m.id + ' ' + m.name : id; }

  // A line that shows saving / saved / error for the current screen.
  function statusLine() {
    var n = el('p', { class: 'save-line', role: 'status', 'aria-live': 'polite' });
    function paint(s) {
      n.className = 'save-line ' + s.state;
      n.textContent = s.state === 'saving' ? 'Saving...' : s.state === 'saved' ? 'Saved' : s.state === 'error' ? s.msg : '';
    }
    paint(api.status());
    var off = api.onStatus(paint);
    n._off = off;
    return n;
  }

  // ---------------- Home ----------------
  S.home = function () {
    var root = page('home');
    var done = D.doneSet();
    var cur = D.milestones.filter(function (m) { return !done.has(m.id); })[0];

    // Mission
    var card = el('section', { class: 'card mission', 'aria-labelledby': 'mission-h' });
    card.appendChild(el('p', { class: 'tab', text: "This week's mission" }));
    if (!cur) {
      card.appendChild(el('h2', { id: 'mission-h', text: 'Every milestone is done' }));
      card.appendChild(el('p', { class: 'goal', text: 'The game is ready to launch.' }));
    } else {
      card.appendChild(el('h2', { id: 'mission-h', text: cur.id + ' ' + cur.name }));
      card.appendChild(el('p', { class: 'goal', text: cur.goal }));
      var next = cur.questionIds.filter(function (id) { return D.state(id) !== 'locked' && D.qById[id]; })[0];
      var lc = D.lockedCount(cur.questionIds);
      if (cur.questionIds.length) {
        card.appendChild(el('p', { class: 'count', text: lc + ' of ' + cur.questionIds.length + ' questions locked' }));
      }
      if (next) {
        var q = D.qById[next];
        card.appendChild(el('div', { class: 'next' }, el('span', { class: 'next-label', text: D.state(next) === 'draft' ? 'Keep going on' : 'Next question' }), el('strong', { text: q.title })));
        card.appendChild(el('a', { class: 'btn seal-btn big', href: '#/q/' + next, text: 'Continue' }));
      } else if (cur.questionIds.length) {
        card.appendChild(el('p', { class: 'note', text: 'Every question here is locked. Dad marks the milestone done when it is ready.' }));
        if (cur.id === 'M1') card.appendChild(el('a', { class: 'btn seal-btn big', href: '#/tuning', text: 'Play and tune' }));
        if (cur.id === 'M2') card.appendChild(el('a', { class: 'btn seal-btn big', href: '#/levels', text: 'Build a level' }));
        if (cur.id === 'M3') card.appendChild(el('a', { class: 'btn seal-btn big', href: '#/bosses', text: 'Plan the bosses' }));
        if (cur.id === 'M4') card.appendChild(el('a', { class: 'btn seal-btn big', href: '#/economy', text: 'Balance the economy' }));
        card.appendChild(el('a', { class: 'btn big', href: '#/milestones', text: 'See milestones' }));
      } else {
        card.appendChild(el('p', { class: 'note', text: 'The questions for this milestone are not written yet.' }));
      }
    }
    root.appendChild(card);

    // Progress
    var prog = el('section', { class: 'progress', 'aria-label': 'Progress to launch' });
    var ruler = el('ol', { class: 'ruler' });
    D.milestones.forEach(function (m) {
      var st = done.has(m.id) ? 'done' : (cur && cur.id === m.id ? 'now' : 'todo');
      ruler.appendChild(el('li', { class: 'seg ' + st },
        el('span', { class: 'bar', 'aria-hidden': 'true' }),
        el('span', { class: 'seg-name', text: m.id }),
        el('span', { class: 'sr', text: m.name + (st === 'done' ? ', done' : st === 'now' ? ', current' : ', later') })));
    });
    prog.appendChild(el('h2', { class: 'small-h', text: 'Progress to launch' }));
    prog.appendChild(ruler);
    prog.appendChild(el('p', { class: 'muted', text: done.size + ' of ' + D.milestones.length + ' milestones done' }));
    root.appendChild(prog);

    // Tiles
    var lockedTotal = D.questions.filter(function (q) { return D.lockedRow(q.id); }).length;
    var sk = D.sketches().length;
    var open = D.requests().filter(function (r) { return r.status !== 'built' && r.status !== 'not-now'; }).length;
    var tiles = el('section', { class: 'tiles', 'aria-label': 'Tools' });
    function tile(href, icon, name, line, cls) {
      return el('a', { class: 'tile ' + (cls || ''), href: href }, GS.icon(icon, 32), el('strong', { text: name }), el('span', { class: 'tile-line', text: line }));
    }
    function lockedTile(name, ms) {
      var open = D.unlocked(ms);
      return el('div', { class: 'tile locked-tile', 'aria-disabled': 'true' }, GS.icon('lock', 28), el('strong', { text: name }), el('span', { class: 'tile-line', text: open ? 'Opens soon' : 'Unlocks at ' + ms }));
    }
    tiles.appendChild(tile('#/questions', 'questions', 'Design questions', lockedTotal + ' of ' + D.questions.length + ' locked', 'wide'));
    tiles.appendChild(tile('#/doc', 'doc', 'Game doc', 'Built from your locked answers'));
    tiles.appendChild(tile('#/sketchbook', 'sketch', 'Sketchbook', sk ? sk + (sk === 1 ? ' drawing' : ' drawings') : 'Nothing drawn yet'));
    tiles.appendChild(tile('#/requests', 'request', 'Dev requests', open ? open + ' open' : 'No open requests'));
    tiles.appendChild(tile('#/milestones', 'milestone', 'Milestones', done.size + ' of ' + D.milestones.length + ' done'));
    tiles.appendChild(tile('#/roadmap', 'roadmap', 'Roadmap', 'What is built, and what comes next'));
    tiles.appendChild(D.unlocked('M1') ? tile('#/tuning', 'tune', 'Tuning', 'Move the numbers, feel the change') : lockedTile('Tuning', 'M1'));
    tiles.appendChild(D.unlocked('M1') ? tile('#/play', 'play', 'Play', 'Test your guess in the test room') : lockedTile('Play', 'M1'));
    var lvN = D.unlocked('M2') ? D.levels().length : 0;
    tiles.appendChild(D.unlocked('M2') ? tile('#/levels', 'level', 'Level editor', lvN ? lvN + (lvN === 1 ? ' level' : ' levels') : 'Build your first level') : lockedTile('Level editor', 'M2'));
    var bN = D.unlocked('M3') ? D.bosses().length : 0;
    tiles.appendChild(D.unlocked('M3') ? tile('#/bosses', 'boss', 'Boss cards', bN ? bN + (bN === 1 ? ' boss' : ' bosses') : 'Plan your first boss') : lockedTile('Boss cards', 'M3'));
    tiles.appendChild(D.unlocked('M4') ? tile('#/economy', 'coins', 'Economy calculator', D.economy('current') ? 'Earn, spend, choose' : 'Start from your answers') : lockedTile('Economy calculator', 'M4'));
    root.appendChild(tiles);

    // Mini-engine: opens from M2 current onward
    var eng = el('section', { class: 'tiles engine-tiles', 'aria-label': 'Mini-engine' });
    var m2 = D.unlocked('M2');
    var placedN = 0;
    if (m2) { var wr = D.worldRow(); placedN = wr ? GS_WORLD.placed(wr.data, D.levelMap()).length : 0; }
    var bl = m2 ? D.builds() : [];
    eng.appendChild(m2 ? tile('#/world', 'map', 'World map', placedN ? placedN + (placedN === 1 ? ' room' : ' rooms') + ' on the map' : 'Join your rooms into one game') : lockedTile('World map', 'M2'));
    eng.appendChild(m2 ? tile('#/game-settings', 'tune', 'Game settings', 'Title, cover, opening') : lockedTile('Game settings', 'M2'));
    eng.appendChild(m2 ? tile('#/build', 'play', 'Build & Play', bl.length ? 'Last build ' + bl[bl.length - 1].version : 'Play the whole game') : lockedTile('Build & Play', 'M2'));
    root.appendChild(el('h2', { class: 'group-h engine-h', text: 'Mini-engine' }));
    root.appendChild(eng);

    // Badges
    var badges = el('section', { class: 'badges', 'aria-label': 'Skill badges' });
    badges.appendChild(el('h2', { class: 'small-h', text: 'Skill badges' }));
    var row = el('ul', { class: 'badge-row' });
    D.milestones.forEach(function (m) {
      var got = done.has(m.id);
      row.appendChild(el('li', { class: 'badge ' + (got ? 'earned' : 'unearned') },
        got ? GS.seal('big') : el('span', { class: 'empty-seal', 'aria-hidden': 'true' }),
        el('span', { class: 'badge-name', text: m.skill }),
        el('span', { class: 'sr', text: got ? 'Earned' : 'Not earned yet' })));
    });
    badges.appendChild(row);
    root.appendChild(badges);
    return { node: root };
  };

  // ---------------- Questions list ----------------
  S.questions = function () {
    var root = page();
    root.appendChild(back('#/'));
    root.appendChild(h1('Design questions', 'Answer them in your own words. Lock an answer when you are sure.'));
    D.milestones.forEach(function (m) {
      var sec = el('section', { class: 'q-group' });
      sec.appendChild(el('h2', { class: 'group-h' }, el('span', { text: m.id + ' ' + m.name })));
      if (!m.questionIds.length) {
        sec.appendChild(el('p', { class: 'muted locked-note' }, GS.icon('lock', 18), el('span', { text: 'Questions arrive when you reach ' + m.id + '.' })));
      } else {
        var ul = el('ul', { class: 'q-list' });
        m.questionIds.forEach(function (id) {
          var q = D.qById[id]; if (!q) return;
          ul.appendChild(el('li', null, el('a', { class: 'q-row', href: '#/q/' + id }, el('span', { class: 'q-title', text: q.title }), statusChip(D.state(id)))));
        });
        sec.appendChild(ul);
      }
      root.appendChild(sec);
    });
    return { node: root };
  };

  // ---------------- One question ----------------
  S.question = function (qid, ctx) {
    var q = D.qById[qid];
    var root = page('question');
    root.appendChild(back('#/questions', 'All questions'));
    if (!q) {
      root.appendChild(h1('That question is not here'));
      return { node: root };
    }
    var latest = D.latest(qid);
    var editing = !(latest && latest.status === 'locked');
    var value = I.normalize(q, latest ? D.parse(latest.value) : null);
    var dirty = false, timer = null;

    function saveDraft() {
      clearTimeout(timer); timer = null;
      if (!dirty) return;
      dirty = false;
      api.write('answers', { id: GS.uid(), who: GS.who, questionId: qid, value: JSON.stringify(value), status: 'draft' });
      ctx.refreshTitle();
    }
    function onChange(_v, now) {
      dirty = true;
      clearTimeout(timer);
      if (now) { saveDraft(); return; } // e.g. a drawing was just linked: do not wait
      timer = setTimeout(saveDraft, 800);
    }
    function onHide() { saveDraft(); }
    window.addEventListener('pagehide', onHide);

    var cardHead = el('div', { class: 'q-head' },
      el('h1', { text: q.title }),
      el('span', { class: 'sr', text: '' }));
    root.appendChild(cardHead);
    root.appendChild(el('div', { class: 'cols' },
      el('aside', { class: 'why' },
        el('h2', { class: 'small-h', text: 'Why this matters' }), el('p', { text: q.why }),
        el('h2', { class: 'small-h', text: 'Example' }), el('p', { class: 'ex', text: q.example }))));

    var form = el('section', { class: 'card answer' });
    root.appendChild(form);
    var notesBox = el('section', { class: 'notes' });
    var histBox = el('section', { class: 'history' });
    root.appendChild(notesBox);
    root.appendChild(histBox);

    var line = statusLine();

    function paintForm() {
      form.textContent = '';
      var locked = !editing;
      var lockedState = latest && latest.status === 'locked';
      var head = el('div', { class: 'ans-head' }, el('p', { class: 'prompt', text: q.prompt || '' }));
      if (lockedState && !editing) head.appendChild(el('span', { class: 'stamp-wrap' }, GS.seal('stamp-in'), el('span', { class: 'chip locked-label', text: 'Locked' })));
      form.appendChild(head);
      if (locked) {
        form.appendChild(I.view(q, value));
        form.appendChild(el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', text: 'Change my answer', onclick: function () { editing = true; paintForm(); } })));
      } else {
        form.appendChild(I.build(q, value, { onChange: onChange }));
        var msg = el('p', { class: 'inline-msg err', role: 'alert' });
        var lockBtn = el('button', { class: 'btn seal-btn', type: 'button', text: 'Lock it in', onclick: async function () {
          var miss = I.missing(q, value);
          if (miss) { msg.textContent = miss; return; }
          msg.textContent = '';
          var ok = await GS.confirm({ title: 'Lock this answer?', body: 'Locked answers go into the Game Doc. You can still change them later.', ok: 'Lock it in', cancel: 'Not yet' });
          if (!ok) return;
          saveDraftSilently();
          api.write('answers', { id: GS.uid(), who: GS.who, questionId: qid, value: JSON.stringify(value), status: 'locked' });
          latest = D.latest(qid); editing = false;
          ctx.refreshTitle();
          paintForm(); paintHistory();
          form.scrollIntoView({ block: 'nearest' });
        } });
        form.appendChild(el('div', { class: 'row actions' }, lockBtn, line));
        form.appendChild(msg);
        if (D.lockedRow(qid)) form.appendChild(el('p', { class: 'muted', text: 'The Game Doc keeps your last locked answer until you lock this one.' }));
      }
    }
    function saveDraftSilently() { clearTimeout(timer); dirty = false; }

    function paintNotes() {
      notesBox.textContent = '';
      var notes = D.notesFor(qid);
      notesBox.appendChild(el('h2', { class: 'small-h', text: 'Notes' }));
      if (!notes.length) notesBox.appendChild(el('p', { class: 'muted', text: 'No notes on this one yet.' }));
      notes.forEach(function (n) {
        notesBox.appendChild(el('div', { class: 'note-card ' + (n.who || '') },
          el('strong', { text: n.who === 'claude' ? 'Claude' : n.who === 'dad' ? 'Dad' : (n.who || 'Someone') }),
          el('span', { class: 'when', text: GS.fmtDate(n.ts) }),
          el('p', { text: n.text })));
      });
      if (isDad()) {
        var ta = el('textarea', { class: 'field', rows: 3, 'aria-label': 'Add a note', placeholder: 'Write a note for Jayden' });
        var m = el('p', { class: 'inline-msg err', role: 'alert' });
        var nl = statusLine();
        notesBox.appendChild(el('div', { class: 'note-form' }, ta,
          el('div', { class: 'row actions' }, el('button', { class: 'btn', type: 'button', text: 'Add a note', onclick: function () {
            var t = ta.value.trim();
            if (!t) { m.textContent = 'Write the note first.'; return; }
            api.write('notes', { id: GS.uid(), who: 'dad', targetId: qid, text: t });
            paintNotes();
          } }), nl), m));
      }
    }

    function paintHistory() {
      histBox.textContent = '';
      var rows = D.answersFor(qid).slice().reverse();
      var open = histBox._open;
      var btn = el('button', { class: 'btn ghost', type: 'button', 'aria-expanded': open ? 'true' : 'false', text: 'Previous answers' + (rows.length ? ' (' + rows.length + ')' : ''),
        onclick: function () { histBox._open = !histBox._open; paintHistory(); } });
      histBox.appendChild(btn);
      if (open) {
        if (!rows.length) histBox.appendChild(el('p', { class: 'muted', text: 'Nothing saved yet.' }));
        var ul = el('ul', { class: 'hist' });
        rows.forEach(function (r) {
          ul.appendChild(el('li', null,
            el('span', { class: 'when', text: GS.fmtDate(r.ts) }),
            el('span', { class: 'chip ' + (r.status === 'locked' ? 'locked' : 'draft'), text: r.status === 'locked' ? 'Locked' : 'Draft' }),
            el('span', { class: 'hist-text', text: I.summary(q, D.parse(r.value)) || 'Empty' })));
        });
        histBox.appendChild(ul);
      }
    }
    paintForm(); paintNotes(); paintHistory();
    return { node: root, destroy: function () { saveDraft(); window.removeEventListener('pagehide', onHide); if (line._off) line._off(); } };
  };

  // ---------------- Game doc ----------------
  S.doc = function () {
    var root = page('doc');
    root.appendChild(back('#/'));
    root.appendChild(h1(D.gameTitle(), 'The Game Doc. It writes itself from the answers you lock.'));
    var any = false;
    DOC_ORDER.forEach(function (sec) {
      // Tool sections (Phase 4): built from locked boss cards and the locked economy.
      if (sec === 'Bosses') { if (D.unlocked('M3')) root.appendChild(GS.bossDoc()); return; }
      var qs = D.questions.filter(function (q) { return q.docSection === sec; });
      if (!qs.length) return;
      var s = el('section', { class: 'doc-sec' }, el('h2', { text: sec }));
      qs.forEach(function (q) {
        var r = D.lockedRow(q.id);
        var item = el('div', { class: 'doc-item' });
        item.appendChild(el('h3', null, el('a', { href: '#/q/' + q.id, text: q.title })));
        if (r) { any = true; item.appendChild(I.view(q, D.parse(r.value))); }
        else item.appendChild(el('p', { class: 'undecided', text: 'Not decided yet' }));
        s.appendChild(item);
      });
      if (sec === 'Economy' && D.unlocked('M4')) s.appendChild(GS.econDoc());
      root.appendChild(s);
    });
    if (!any) root.appendChild(el('p', { class: 'muted', text: 'Nothing is locked yet. Lock an answer and it shows up here.' }));

    var g = D.gdd;
    var det = el('details', { class: 'v5' });
    det.appendChild(el('summary', { text: (g && g.title) || 'Starting draft (v5, written with Meta AI)' }));
    if (g) {
      if (g.note) det.appendChild(el('p', { class: 'muted', text: g.note }));
      (g.sections || []).forEach(function (s) {
        det.appendChild(el('h3', { text: s.heading }));
        (s.paragraphs || []).forEach(function (p) { det.appendChild(el('p', { text: p })); });
      });
    } else det.appendChild(el('p', { class: 'muted', text: 'The starting draft could not be loaded.' }));
    root.appendChild(det);
    return { node: root };
  };

  // ---------------- Sketchbook ----------------
  S.sketchbook = function () {
    var root = page('sketchbook');
    root.appendChild(back('#/'));
    root.appendChild(h1('Sketchbook', 'Drawings of heroes, enemies, places and ideas.'));
    var formBox = el('div', { class: 'form-slot' });
    var addBtn = el('button', { class: 'btn seal-btn', type: 'button', onclick: function () { formBox.hidden = !formBox.hidden; if (!formBox.hidden) { var f = formBox.querySelector('input[type=text]'); f && f.focus(); } } }, GS.icon('plus', 20), el('span', { text: 'Add a drawing' }));
    root.appendChild(el('div', { class: 'row' }, addBtn));

    // form
    var dataUrl = '', file = null;
    var prev = el('div', { class: 'sketch-prev' });
    var msg = el('p', { class: 'inline-msg err', role: 'alert' });
    var title = el('input', { class: 'field', type: 'text', id: 'sk-title', maxlength: 80, placeholder: 'Name your drawing' });
    var cap = el('textarea', { class: 'field', id: 'sk-cap', rows: 2, placeholder: 'What is it?' });
    var ms = el('select', { class: 'field', id: 'sk-ms' });
    D.milestones.forEach(function (m) { ms.appendChild(el('option', { value: m.id, text: m.id + ' ' + m.name })); });
    var pick = el('input', { type: 'file', accept: 'image/*', class: 'file-in', onchange: async function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      msg.textContent = 'Getting your drawing ready...';
      try {
        dataUrl = await GS.resizeImage(f, 1600);
        prev.textContent = ''; prev.appendChild(el('img', { src: dataUrl, alt: 'Preview of your drawing' }));
        msg.textContent = '';
      } catch (err) { dataUrl = ''; msg.textContent = err.message; }
    } });
    var saveLine = statusLine();
    var form = el('form', { class: 'card form' },
      el('label', { class: 'btn file-btn' }, GS.icon('image'), el('span', { text: 'Choose a drawing' }), pick), prev,
      el('label', { class: 'label', for: 'sk-title', text: 'Title' }), title,
      el('label', { class: 'label', for: 'sk-cap', text: 'Caption' }), cap,
      el('label', { class: 'label', for: 'sk-ms', text: 'Milestone' }), ms,
      el('div', { class: 'row actions' }, el('button', { class: 'btn seal-btn', type: 'submit', text: 'Save drawing' }), saveLine), msg);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!dataUrl) { msg.textContent = 'Choose a drawing first.'; return; }
      if (!title.value.trim()) { msg.textContent = 'Give the drawing a title.'; return; }
      msg.textContent = '';
      api.addSketch({ id: GS.uid(), who: GS.who, title: title.value.trim(), caption: cap.value.trim(), fileId: '', milestone: ms.value }, dataUrl);
      ctx2.rerender();
    });
    formBox.hidden = true;
    formBox.appendChild(form);
    root.appendChild(formBox);

    var ctx2 = { rerender: function () { GS.rerender(); } };
    var list = D.sketches();
    if (!list.length) root.appendChild(el('p', { class: 'empty-state' }, 'Your sketchbook is empty. Tap Add a drawing to put the first page in.'));
    var grid = el('ul', { class: 'sketch-grid' });
    list.forEach(function (s) {
      var src = api.imgUrl(s);
      var btn = el('button', { class: 'sketch-card', type: 'button', 'aria-label': 'Open ' + (s.title || 'drawing'), onclick: function () {
        var c = el('div', { class: 'viewer' }, el('img', { src: src, alt: s.title || 'Drawing' }), el('h2', { text: s.title || 'Untitled drawing' }),
          s.caption ? el('p', { text: s.caption }) : null,
          el('p', { class: 'muted', text: [s.milestone ? msStatusLabel(s.milestone) : '', s.who === 'dad' ? 'by Dad' : s.who === 'jayden' ? 'by Jayden' : '', GS.fmtDate(s.ts)].filter(Boolean).join(', ') }));
        GS.dialog(s.title || 'Drawing', c);
      } },
        src ? el('img', { src: src, alt: '', loading: 'lazy' }) : el('span', { class: 'noimg', text: 'No picture on this iPad yet' }),
        el('strong', { text: s.title || 'Untitled drawing' }),
        el('span', { class: 'muted', text: s.milestone || '' }),
        (!s.fileId && s._local) ? el('span', { class: 'chip waiting', text: 'Waiting to upload' }) : null);
      grid.appendChild(el('li', null, btn));
    });
    root.appendChild(grid);
    return { node: root, destroy: function () { if (saveLine._off) saveLine._off(); } };
  };

  // ---------------- Dev requests ----------------
  function reqChip(status) {
    var label = (REQ_STATUS.filter(function (s) { return s[0] === status; })[0] || [0, status || 'New'])[1];
    return el('span', { class: 'chip req-' + (status || 'new'), text: label });
  }

  S.requests = function () {
    var root = page('requests');
    root.appendChild(back('#/'));
    root.appendChild(h1('Dev requests', 'Ask for a change to the game. Say what should happen and why it is more fun.'));
    root.appendChild(el('div', { class: 'row' }, el('a', { class: 'btn seal-btn', href: '#/requests/new' }, GS.icon('plus', 20), el('span', { text: 'New request' }))));
    var list = D.requests();
    if (!list.length) root.appendChild(el('p', { class: 'empty-state', text: 'No requests yet. When you want something changed in the game, start one here.' }));
    var ul = el('ul', { class: 'req-list' });
    list.forEach(function (r) {
      ul.appendChild(el('li', null, el('a', { class: 'req-row', href: '#/requests/' + encodeURIComponent(r.id) },
        el('span', { class: 'req-title', text: r.title || 'Untitled request' }),
        r.milestone ? el('span', { class: 'muted', text: r.milestone }) : null,
        reqChip(r.status))));
    });
    root.appendChild(ul);
    return { node: root };
  };

  S.newRequest = function () {
    var root = page('requests');
    root.appendChild(back('#/requests', 'Dev requests'));
    root.appendChild(h1('New request'));
    var f = {};
    function field(key, label, tag, ph) {
      var inp = tag === 'input' ? el('input', { class: 'field', type: 'text', id: 'rq-' + key, maxlength: 120, placeholder: ph })
        : el('textarea', { class: 'field', id: 'rq-' + key, rows: 3, placeholder: ph });
      f[key] = inp;
      return [el('label', { class: 'label', for: 'rq-' + key, text: label }), inp];
    }
    var ms = el('select', { class: 'field', id: 'rq-ms' });
    D.milestones.forEach(function (m) { ms.appendChild(el('option', { value: m.id, text: m.id + ' ' + m.name })); });
    var msg = el('p', { class: 'inline-msg err', role: 'alert' });
    var line = statusLine();
    var form = el('form', { class: 'card form' },
      field('title', 'Title', 'input', 'A few words'),
      field('what', 'What should happen?', 'textarea', 'Describe it so someone could build it'),
      field('when', 'When does it happen?', 'textarea', 'What is the player doing at that moment?'),
      field('why', 'Why is it more fun?', 'textarea', 'What gets better for the player?'),
      el('label', { class: 'label', for: 'rq-ms', text: 'Milestone' }), ms,
      el('div', { class: 'row actions' }, el('button', { class: 'btn seal-btn', type: 'submit', text: 'Send request' }), line), msg);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!f.title.value.trim()) { msg.textContent = 'Give the request a title.'; return; }
      if (!f.what.value.trim()) { msg.textContent = 'Say what should happen.'; return; }
      var id = GS.uid();
      api.write('requests', { id: id, who: GS.who, title: f.title.value.trim(), what: f.what.value.trim(), when: f.when.value.trim(), why: f.why.value.trim(), milestone: ms.value, status: 'new', reply: '' });
      location.hash = '#/requests/' + id;
    });
    root.appendChild(form);
    return { node: root, destroy: function () { if (line._off) line._off(); } };
  };

  S.request = function (id) {
    var r = D.request(id);
    var root = page('requests');
    root.appendChild(back('#/requests', 'Dev requests'));
    if (!r) { root.appendChild(h1('That request is not here')); return { node: root }; }
    root.appendChild(el('header', { class: 'page-head' }, el('h1', { text: r.title || 'Untitled request' }), el('p', null, reqChip(r.status), r.milestone ? el('span', { class: 'muted pad', text: msStatusLabel(r.milestone) }) : null)));
    var card = el('section', { class: 'card req-detail' });
    [['What should happen?', r.what], ['When does it happen?', r.when], ['Why is it more fun?', r.why]].forEach(function (p) {
      card.appendChild(el('h2', { class: 'small-h', text: p[0] }));
      card.appendChild(el('p', { class: 'pre', text: p[1] || 'Not filled in.' }));
    });
    root.appendChild(card);
    var offs = [];
    if (r.reply) {
      root.appendChild(el('section', { class: 'card reply ' + (r.status === 'needs-info' ? 'ask' : '') },
        el('h2', { class: 'small-h', text: r.status === 'needs-info' ? 'Dad needs to know' : 'Reply' }),
        el('p', { class: 'pre', text: r.reply })));
    }
    function nextRow(o) { return Object.assign({ id: r.id, title: r.title, what: r.what, when: r.when, why: r.why, milestone: r.milestone, status: r.status, reply: r.reply }, o); }

    if (r.status === 'needs-info' && !isDad()) {
      var ta = el('textarea', { class: 'field', rows: 4, id: 'ans', placeholder: 'Write your answer' });
      var m = el('p', { class: 'inline-msg err', role: 'alert' }); var l = statusLine(); offs.push(l);
      root.appendChild(el('section', { class: 'card form' }, el('label', { class: 'label', for: 'ans', text: 'Your answer' }), ta,
        el('div', { class: 'row actions' }, el('button', { class: 'btn seal-btn', type: 'button', text: 'Send answer', onclick: function () {
          var t = ta.value.trim(); if (!t) { m.textContent = 'Write your answer first.'; return; }
          api.write('requests', { id: r.id, who: GS.who, title: r.title, what: (r.what || '') + '\n\nMore from Jayden: ' + t, when: r.when, why: r.why, milestone: r.milestone, status: 'new', reply: r.reply });
          GS.rerender();
        } }), l), m));
    }
    if (isDad()) {
      var chosen = r.status || 'new';
      var chips = el('div', { class: 'chip-pick', role: 'radiogroup', 'aria-label': 'Status' });
      function paintChips() {
        chips.textContent = '';
        REQ_STATUS.forEach(function (s) {
          chips.appendChild(el('button', { class: 'btn pick' + (chosen === s[0] ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': chosen === s[0] ? 'true' : 'false', text: s[1],
            onclick: function () { chosen = s[0]; paintChips(); } }));
        });
      }
      paintChips();
      var rep = el('textarea', { class: 'field', rows: 3, id: 'rep', placeholder: 'Write a reply or a question for Jayden' }, r.reply || '');
      var l2 = statusLine(); offs.push(l2);
      root.appendChild(el('section', { class: 'card form dad' }, el('h2', { class: 'small-h', text: 'Reply as Dad' }), chips,
        el('label', { class: 'label', for: 'rep', text: 'Reply' }), rep,
        el('div', { class: 'row actions' }, el('button', { class: 'btn seal-btn', type: 'button', text: 'Save reply', onclick: function () {
          api.write('requests', nextRow({ who: 'dad', status: chosen, reply: rep.value.trim() }));
          GS.rerender();
        } }), l2)));
    }
    return { node: root, destroy: function () { offs.forEach(function (l) { l._off && l._off(); }); } };
  };

  // ---------------- Milestones ----------------
  S.milestones = function () {
    var root = page('milestones');
    root.appendChild(back('#/'));
    root.appendChild(h1('Milestones', 'Eight steps from idea to launch. Each one teaches a design skill.'));
    var done = D.doneSet();
    var offs = [];
    D.milestones.forEach(function (m) {
      var isDone = done.has(m.id);
      var card = el('section', { class: 'card ms' + (isDone ? ' is-done' : '') });
      card.appendChild(el('div', { class: 'ms-head' },
        el('h2', { text: m.id + ' ' + m.name }),
        isDone ? el('span', { class: 'chip locked' }, GS.seal('tiny'), el('span', { text: 'Done' })) : null));
      card.appendChild(el('p', { class: 'goal', text: m.goal }));
      card.appendChild(el('dl', { class: 'facts' },
        el('dt', { text: 'Design skill' }), el('dd', { text: m.skill }),
        el('dt', { text: 'Time' }), el('dd', { text: m.weeks }),
        el('dt', { text: 'Tools unlocked' }), el('dd', { text: m.tools.join(', ') })));
      if (m.questionIds.length) {
        var lc = D.lockedCount(m.questionIds);
        card.appendChild(el('p', { class: 'count', text: lc + ' of ' + m.questionIds.length + ' questions locked' }));
        var ul = el('ul', { class: 'check' });
        m.questionIds.forEach(function (id) {
          var q = D.qById[id]; if (!q) return;
          var st = D.state(id);
          ul.appendChild(el('li', { class: st }, el('span', { class: 'box' + (st === 'locked' ? ' on' : ''), 'aria-hidden': 'true' }, st === 'locked' ? GS.icon('check', 16) : null),
            el('a', { href: '#/q/' + id, text: q.title }), el('span', { class: 'sr', text: STATUS_LABEL[st] })));
        });
        card.appendChild(ul);
      } else card.appendChild(el('p', { class: 'muted', text: 'Questions for this milestone come later.' }));
      if (isDad() && !isDone) {
        var l = statusLine(); offs.push(l);
        card.appendChild(el('div', { class: 'row actions' }, el('button', { class: 'btn seal-btn', type: 'button', text: 'Mark done', onclick: async function () {
          var ok = await GS.confirm({ title: 'Mark ' + m.id + ' done?', body: 'Jayden earns the ' + m.skill + ' badge.', ok: 'Mark done', cancel: 'Not yet' });
          if (!ok) return;
          api.write('milestones', { id: m.id, who: 'dad', status: 'done' });
          GS.rerender();
        } }), l));
      }
      root.appendChild(card);
    });
    return { node: root, destroy: function () { offs.forEach(function (l) { l._off && l._off(); }); } };
  };
})(window.GS);
