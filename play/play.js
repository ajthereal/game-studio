// The public player: /play/?v=0.1 plays builds/0.1.json; /play/ with no v plays the newest build in builds/index.json.
// Only builds listed in index.json are fetched, so a missing build shows a plain message (no failed request).
(function () {
  var v = new URLSearchParams(location.search).get('v') || '';
  function el(id) { return document.getElementById(id); }
  function fail(msg) {
    el('loading').hidden = true;
    el('lv-err-title').textContent = "This game can't open";
    el('lv-err-msg').textContent = msg;
    el('lv-err').hidden = false;
  }
  function getJson(path) {
    return fetch(path + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) { var e = new Error('missing'); e.missing = true; throw e; }
      return r.json();
    });
  }
  getJson('../builds/index.json').then(function (list) {
    list = Array.isArray(list) ? list.filter(function (b) { return b && b.version; }) : [];
    if (!list.length) { fail('No build is online yet.'); return; }
    var pick = v ? list.filter(function (b) { return String(b.version) === v; })[0]
      : list.slice().sort(function (a, b) { return parseFloat(b.version) - parseFloat(a.version); })[0];
    if (!pick) { fail("This build isn't online yet."); return; }
    return getJson('../builds/' + encodeURIComponent(pick.version) + '.json').then(function (snap) {
      window.GSGame = window.GSGameFrom(snap, { test: false });
      el('loading').hidden = true;
      window.GSStartGame();
    }, function (e) { fail(e && e.missing ? "This build isn't online yet." : 'This build is broken, so the game cannot read it.'); });
  }, function (e) { fail(e && e.missing ? 'No build is online yet.' : "Can't load the game. Check the internet connection and reload."); });
})();
