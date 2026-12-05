(function (GS) {
  var el = GS.el, D = GS.data, api = GS.api;
  var root = document.getElementById('app');
  var main, banner, titleEl, whoBtn, dot, dotLabel, current = null;

  GS.who = localStorage.getItem('gs-who') || '';

  function setWho(w) {
    GS.who = w; localStorage.setItem('gs-who', w);
    if (whoBtn) whoBtn.textContent = w === 'dad' ? 'Using as Dad' : 'Using as Jayden';
  }

  function whoScreen(done) {
    root.textContent = '';
    var pick = function (w) { return function () { setWho(w); done(); }; };
    root.appendChild(el('main', { class: 'center-screen', id: 'main' },
      el('div', { class: 'card who' },
        el('h1', { text: "Who's using this iPad?" }),
        el('p', { class: 'muted', text: 'You can change this later from the menu at the top.' }),
        el('div', { class: 'who-btns' },
          el('button', { class: 'btn seal-btn big', type: 'button', text: 'Jayden', onclick: pick('jayden') }),
          el('button', { class: 'btn big', type: 'button', text: 'Dad', onclick: pick('dad') })))));
  }

  function noConnScreen() {
    root.textContent = '';
    var input = el('input', { class: 'field', id: 'link-in', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    var msg = el('p', { class: 'inline-msg err', role: 'alert' });
    function go(e) {
      if (e) e.preventDefault();
      var ok;
      try { ok = api.connectWith(input.value); } catch (err) { msg.textContent = err.message; return; }
      if (!ok) { msg.textContent = "That doesn't look like the Studio link. Copy the whole link from Dad's message and try again."; return; }
      input.value = '';
      history.replaceState(null, '', location.pathname + location.search + '#/');
      boot();
    }
    root.appendChild(el('main', { class: 'center-screen', id: 'main' },
      el('div', { class: 'card who' },
        GS.icon('lock', 36),
        el('h1', { text: 'This Studio needs its secret link.' }),
        el('p', { class: 'muted', text: 'Copy the link Dad sent you, paste it below and tap Connect. You only do this once on this iPad.' }),
        el('form', { onsubmit: go },
          el('label', { class: 'label', for: 'link-in', text: 'Paste your secret link' }),
          input,
          msg,
          el('button', { class: 'btn seal-btn big', type: 'submit', text: 'Connect' })))));
  }

  function shell() {
    root.textContent = '';
    titleEl = el('a', { class: 'game-title', href: '#/', text: D.gameTitle() });
    whoBtn = el('button', { class: 'btn ghost who-btn', type: 'button', onclick: openMenu, 'aria-haspopup': 'dialog' });
    setWho(GS.who);
    dot = el('span', { class: 'dot', 'aria-hidden': 'true' });
    dotLabel = el('span', { class: 'dot-label', text: '' });
    var top = el('header', { class: 'topbar' },
      el('div', { class: 'brand' }, el('span', { class: 'brand-seal', 'aria-hidden': 'true' }), titleEl),
      el('div', { class: 'top-right' },
        el('span', { class: 'role', text: 'Game Designer: Jayden' }),
        api.mock ? el('span', { class: 'test-tag', text: 'Test mode' }) : null,
        whoBtn,
        el('span', { class: 'savestate', role: 'status', 'aria-live': 'polite' }, dot, dotLabel)));
    banner = el('div', { class: 'banner', role: 'alert', hidden: true });
    main = el('main', { id: 'main', tabindex: '-1' });
    root.appendChild(top); root.appendChild(banner); root.appendChild(main);
    api.onStatus(paintStatus);
    paintStatus(api.status());
    api.onData(function () {
      titleEl.textContent = D.gameTitle();
      paintBanner();
    });
  }

  function paintStatus(s) {
    var map = { idle: ['idle', ''], saving: ['saving', 'Saving...'], saved: ['saved', 'Saved'], error: ['error', 'Not saved'] };
    var m = map[s.state] || map.idle;
    dot.className = 'dot ' + m[0];
    dotLabel.textContent = m[1];
    paintBanner();
  }
  function paintBanner() {
    var s = api.status();
    var text = s.state === 'error' ? s.msg : api.loadError;
    banner.textContent = '';
    if (!text) { banner.hidden = true; return; }
    banner.hidden = false;
    banner.appendChild(el('span', { text: text }));
    banner.appendChild(el('button', { class: 'btn small', type: 'button', text: 'Try again', onclick: function () { api.flush().then(function () { return api.load(); }); } }));
  }

  function openMenu() {
    var c = el('div', { class: 'menu' }, el('h2', { text: 'Who is using this iPad?' }));
    var dlg;
    function choose(w) { return function () { setWho(w); dlg.close(); route(); }; }
    c.appendChild(el('div', { class: 'who-btns' },
      el('button', { class: 'btn big' + (GS.who === 'jayden' ? ' seal-btn' : ''), type: 'button', text: 'Jayden', onclick: choose('jayden') }),
      el('button', { class: 'btn big' + (GS.who === 'dad' ? ' seal-btn' : ''), type: 'button', text: 'Dad', onclick: choose('dad') })));
    if (!api.mock) {
      var copyMsg = el('p', { class: 'inline-msg', role: 'status' });
      c.appendChild(el('button', { class: 'btn', type: 'button', text: 'Copy Studio link', onclick: function () {
        var link = api.getLink();
        var fail = function () { copyMsg.className = 'inline-msg err'; copyMsg.textContent = "Couldn't copy. This iPad blocked the clipboard."; };
        if (!link || !navigator.clipboard || !navigator.clipboard.writeText) { fail(); return; }
        navigator.clipboard.writeText(link).then(function () { copyMsg.className = 'inline-msg'; copyMsg.textContent = 'Copied'; }, fail);
      } }));
      c.appendChild(copyMsg);
    }
    c.appendChild(el('a', { class: 'btn', href: '#/roadmap', text: 'Roadmap', onclick: function () { dlg.close(); } }));
    c.appendChild(el('button', { class: 'btn', type: 'button', text: 'Refresh from the sheet', onclick: function () { dlg.close(); api.flush().then(function () { return api.load(); }).then(route); } }));
    if (api.mock) c.appendChild(el('button', { class: 'btn ghost', type: 'button', text: 'Reset test data', onclick: function () { api.resetMock(); location.reload(); } }));
    dlg = GS.dialog('Menu', c);
  }

  GS.rerender = function () { route(); };

  function parse() {
    var h = (location.hash || '#/').replace(/^#\/?/, '');
    var parts = h.split('/').filter(Boolean).map(decodeURIComponent);
    return parts;
  }

  var ctx = { refreshTitle: function () { titleEl.textContent = D.gameTitle(); } };

  function route() {
    if (current && current.destroy) { try { current.destroy(); } catch (e) {} }
    api.calm();
    var p = parse(), S = GS.screens, r;
    try {
      if (!p.length) r = S.home(ctx);
      else if (p[0] === 'questions') r = S.questions(ctx);
      else if (p[0] === 'q' && p[1]) r = S.question(p[1], ctx);
      else if (p[0] === 'doc') r = S.doc(ctx);
      else if (p[0] === 'sketchbook') r = S.sketchbook(ctx);
      else if (p[0] === 'requests' && p[1] === 'new') r = S.newRequest(ctx);
      else if (p[0] === 'requests' && p[1]) r = S.request(p[1], ctx);
      else if (p[0] === 'requests') r = S.requests(ctx);
      else if (p[0] === 'tuning') r = S.tuning(ctx);
      else if (p[0] === 'play' && p[1] === 'game') r = S.playGame(ctx, p[2]);
      else if (p[0] === 'play' && p[1] === 'level' && p[2]) r = S.play(ctx, p[2]);
      else if (p[0] === 'play') r = S.play(ctx);
      else if (p[0] === 'afterplay' && p[1] === 'level' && p[2]) r = S.afterplay(ctx, p[2]);
      else if (p[0] === 'afterplay') r = S.afterplay(ctx);
      else if (p[0] === 'levels' && p[1]) r = S.levelEdit(p[1], ctx);
      else if (p[0] === 'levels') r = S.levels(ctx);
      else if (p[0] === 'bosses' && p[1]) r = S.boss(p[1], ctx);
      else if (p[0] === 'bosses') r = S.bosses(ctx);
      else if (p[0] === 'economy') r = S.economy(ctx);
      else if (p[0] === 'milestones') r = S.milestones(ctx);
      else if (p[0] === 'roadmap') r = S.roadmap(ctx);
      else if (p[0] === 'world') r = S.world(ctx);
      else if (p[0] === 'game-settings') r = S.gameSettings(ctx);
      else if (p[0] === 'build') r = S.build(ctx);
      else r = { node: el('div', { class: 'page' }, el('h1', { text: 'That page is not in the Studio' }), el('a', { class: 'btn', href: '#/', text: 'Back home' })) };
    } catch (e) {
      console.error(e);
      r = { node: el('div', { class: 'page' }, el('h1', { text: 'Something went wrong on this page' }), el('p', { text: 'Go back home and try again.' }), el('a', { class: 'btn', href: '#/', text: 'Back home' })) };
    }
    current = r;
    main.textContent = '';
    main.appendChild(r.node);
    window.scrollTo(0, 0);
  }

  var lastHash = location.hash;
  window.addEventListener('hashchange', function () { lastHash = location.hash; if (main) route(); }); // before the first load, boot routes

  // After background reloads, redraw read-only screens unless someone is typing.
  var redrawTimer = null;
  function softRedraw() {
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(function () {
      var a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (document.querySelector('dialog[open]')) return;
      var p = parse();
      if (p[0] === 'q' || p[0] === 'tuning' || p[0] === 'afterplay' || p[0] === 'play' || (p[0] === 'requests' && p[1]) || p[0] === 'sketchbook' || (p[0] === 'levels' && p[1]) || p[0] === 'bosses' || p[0] === 'economy' || p[0] === 'roadmap' || p[0] === 'world' || p[0] === 'game-settings') return;
      route();
    }, 300);
  }

  async function boot() {
    var conn = api.init();
    if (conn === 'no-conn') { noConnScreen(); return; }
    try { await D.loadContent(); } catch (e) {
      root.appendChild(el('main', { class: 'center-screen' }, el('div', { class: 'card who' },
        el('h1', { text: "The Studio can't load its pages" }),
        el('p', { text: 'Check Wi-Fi, then reload.' }))));
      return;
    }
    var start = async function () {
      shell();
      main.appendChild(el('p', { class: 'muted pad', text: 'Opening the sketchbook...' }));
      await api.load();
      route();
      api.onData(softRedraw);
      api.start();
    };
    if (!GS.who) whoScreen(start); else start();
  }
  boot();
})(window.GS);
