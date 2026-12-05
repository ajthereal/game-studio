// Roadmap: read-only view of content/roadmap.json (features and milestones for the Studio and the mini-engine).
(function (GS) {
  var el = GS.el, S = GS.screens;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var FILTERS = [['all', 'All'], ['todo', 'Not done yet'], ['done', 'Done']];
  // Remembered while the Studio is open, so going back and forth keeps the view.
  var filter = 'all';
  var openState = {};

  function day(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
    return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : '';
  }
  function feats(ms) { return Array.isArray(ms.features) ? ms.features : []; }
  function doneCount(list) { return list.filter(function (f) { return f.status === 'done'; }).length; }
  function trackFeats(t) { return (t.milestones || []).reduce(function (a, m) { return a.concat(feats(m)); }, []); }

  async function load() {
    var r = await fetch('content/roadmap.json?v=' + (window.GS_BUILD || ''), { cache: 'no-store' });
    if (!r.ok) throw new Error('roadmap ' + r.status);
    var d = await r.json();
    if (!d || !Array.isArray(d.tracks)) throw new Error('roadmap has no tracks');
    return d;
  }

  function summary(d) {
    var box = el('section', { class: 'rm-summary card', 'aria-label': 'Progress per track' });
    d.tracks.forEach(function (t) {
      var all = trackFeats(t), n = doneCount(all);
      var short = t.id === 'E' ? 'Mini-engine' : t.id === 'S' ? 'Game Designer tutorial' : t.name;
      var ruler = el('ol', { class: 'ruler rm-ruler', style: 'grid-template-columns: repeat(' + Math.max(1, (t.milestones || []).length) + ', minmax(0, 1fr))' });
      (t.milestones || []).forEach(function (m) {
        var st = m.status === 'done' ? 'done' : m.status === 'building' ? 'now' : m.status === 'later' ? 'todo later' : 'todo';
        ruler.appendChild(el('li', { class: 'seg ' + st },
          el('span', { class: 'bar', 'aria-hidden': 'true' }),
          el('span', { class: 'seg-name', text: m.id }),
          el('span', { class: 'sr', text: m.name + ', ' + ((d.statuses || {})[m.status] || m.status) })));
      });
      box.appendChild(el('div', { class: 'rm-track-prog', 'data-track': t.id },
        el('h2', { class: 'small-h', text: short }),
        ruler,
        el('p', { class: 'rm-count', text: short + ': ' + n + ' of ' + all.length + (all.length === 1 ? ' feature' : ' features') + ' done' })));
    });
    if (d.updated) box.appendChild(el('p', { class: 'muted rm-updated', text: 'Updated ' + (day(d.updated) || d.updated) }));
    return box;
  }

  function chip(d, status) {
    return el('span', { class: 'chip rm-' + (status || 'planned'), text: (d.statuses || {})[status] || status || 'Planned' });
  }

  function featureRow(d, f) {
    var st = f.status || 'planned';
    var mark;
    if (st === 'done') mark = el('span', { class: 'box on', 'aria-hidden': 'true' }, GS.icon('check', 16));
    else if (st === 'building') mark = el('span', { class: 'rm-dot', 'aria-hidden': 'true' });
    else mark = el('span', { class: 'box', 'aria-hidden': 'true' });
    return el('li', { class: 'rm-feat f-' + st, 'data-id': f.id },
      mark,
      el('span', { class: 'rm-feat-text' },
        el('span', { class: 'rm-fid', text: f.id }), ' ',
        el('span', { text: f.name })),
      st === 'done' && f.done ? el('span', { class: 'rm-fdate', text: day(f.done) }) : null,
      st !== 'done' && st !== 'planned' ? el('span', { class: 'rm-ftag', text: (d.statuses || {})[st] || st }) : null,
      el('span', { class: 'sr', text: ', ' + ((d.statuses || {})[st] || st) }));
  }

  function milestoneCard(d, m) {
    var list = feats(m), n = doneCount(list);
    var shown = list.filter(function (f) {
      if (filter === 'todo') return f.status !== 'done';
      if (filter === 'done') return f.status === 'done';
      return true;
    });
    if (filter === 'todo' && (m.status === 'done' || (list.length && n === list.length))) return null;
    if (filter === 'done' && !shown.length) return null;
    if (!(m.id in openState)) openState[m.id] = m.status === 'building' || m.status === 'next';
    var open = openState[m.id];
    var listId = 'rm-list-' + m.id;
    var ul = el('ul', { class: 'rm-feats', id: listId });
    shown.forEach(function (f) { ul.appendChild(featureRow(d, f)); });
    ul.hidden = !open;
    var toggle = el('button', { class: 'rm-toggle', type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': listId },
      el('span', { class: 'rm-title' }, el('span', { class: 'rm-id', text: m.id }), el('span', { class: 'rm-name', text: m.name })),
      el('span', { class: 'rm-chev', 'aria-hidden': 'true' }, GS.icon(open ? 'up' : 'down', 22)),
      el('span', { class: 'sr', text: open ? 'Hide features' : 'Show features' }));
    var card = el('section', { class: 'card rm-ms st-' + (m.status || 'planned') + (open ? ' is-open' : ''), 'data-ms': m.id });
    toggle.addEventListener('click', function () {
      openState[m.id] = !openState[m.id];
      var o = openState[m.id];
      ul.hidden = !o;
      card.classList.toggle('is-open', o);
      toggle.setAttribute('aria-expanded', o ? 'true' : 'false');
      toggle.querySelector('.rm-chev').replaceChildren(GS.icon(o ? 'up' : 'down', 22));
      toggle.querySelector('.sr').textContent = o ? 'Hide features' : 'Show features';
    });
    card.appendChild(toggle);
    card.appendChild(el('div', { class: 'rm-meta' },
      chip(d, m.status),
      el('span', { class: 'rm-ms-count', text: n + ' of ' + list.length + ' done' }),
      m.status === 'done' && m.done ? el('span', { class: 'rm-ms-date', text: 'Done ' + day(m.done) }) : null));
    if (m.goal) card.appendChild(el('p', { class: 'rm-goal', text: m.goal }));
    if (m.note) card.appendChild(el('p', { class: 'rm-note', text: m.note }));
    card.appendChild(ul);
    return card;
  }

  function tracks(d) {
    var box = el('div', { class: 'rm-tracks' });
    d.tracks.forEach(function (t) {
      var sec = el('section', { class: 'rm-track', 'data-track': t.id, 'aria-labelledby': 'rm-h-' + t.id });
      sec.appendChild(el('h2', { class: 'group-h', id: 'rm-h-' + t.id }, el('span', { class: 'rm-track-id', text: t.id }), ' ', t.name));
      if (t.goal) sec.appendChild(el('p', { class: 'rm-track-goal', text: t.goal }));
      var any = false;
      (t.milestones || []).forEach(function (m) { var c = milestoneCard(d, m); if (c) { any = true; sec.appendChild(c); } });
      if (!any) sec.appendChild(el('p', { class: 'muted rm-empty', text: filter === 'done' ? 'Nothing done here yet.' : 'Everything here is done.' }));
      box.appendChild(sec);
    });
    return box;
  }

  S.roadmap = function () {
    var root = el('div', { class: 'page roadmap' });
    root.appendChild(el('a', { class: 'back', href: '#/' }, GS.icon('back', 20), el('span', { text: 'Home' })));
    root.appendChild(el('header', { class: 'page-head' }, el('h1', { text: 'Roadmap' }),
      el('p', { class: 'lede', text: 'Every feature planned for the Studio and for the game engine, and what is done.' })));
    var body = el('div', { class: 'rm-body' }, el('p', { class: 'muted pad', text: 'Opening the roadmap...' }));
    root.appendChild(body);
    var alive = true;

    load().then(function (d) {
      if (!alive) return;
      body.textContent = '';
      body.appendChild(summary(d));
      var bar = el('div', { class: 'rm-filters', role: 'group', 'aria-label': 'Show' });
      var listBox = el('div');
      function paint() {
        bar.querySelectorAll('button').forEach(function (b) {
          var on = b.dataset.f === filter;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        listBox.replaceChildren(tracks(d));
      }
      FILTERS.forEach(function (f) {
        bar.appendChild(el('button', { class: 'btn pick', type: 'button', 'data-f': f[0], text: f[1], onclick: function () { filter = f[0]; paint(); } }));
      });
      body.appendChild(bar);
      body.appendChild(listBox);
      paint();
    }).catch(function (e) {
      console.warn('Roadmap load failed:', e);
      if (!alive) return;
      body.textContent = '';
      body.appendChild(el('div', { class: 'card rm-error', role: 'alert' },
        el('p', { class: 'inline-msg err', text: "Can't load the roadmap. Check Wi-Fi and reopen." }),
        el('button', { class: 'btn', type: 'button', text: 'Try again', onclick: function () { GS.rerender(); } })));
    });

    return { node: root, destroy: function () { alive = false; } };
  };
})(window.GS);
