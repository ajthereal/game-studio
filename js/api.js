// Backend access: real Apps Script or a localStorage mock, plus a write queue.
(function (GS) {
  var TABS = ['answers', 'notes', 'requests', 'sketches', 'milestones'];
  var UNIQUE = { answers: 1, notes: 1, sketches: 1 };
  var MOCK = new URLSearchParams(location.search).get('mock') === '1';
  var conn = null;
  var status = { state: 'idle', msg: '', pending: 0 };
  var statusSubs = [], dataSubs = [];
  var flushing = null;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function emptyData() { var d = {}; TABS.forEach(function (t) { d[t] = []; }); return d; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function fail(kind, msg) { var e = new Error(msg || kind); e.kind = kind; return e; }

  function setStatus(state, msg) {
    status = { state: state, msg: msg || '', pending: getQueue().length };
    statusSubs.forEach(function (f) { f(status); });
  }
  function emitData() { dataSubs.forEach(function (f) { f(); }); }

  function errText(e) {
    if (e && e.kind === 'token') return "The Studio doesn't accept this link any more. Ask Dad to send a new secret link. Your answer is kept on this iPad.";
    if (e && e.kind === 'server') return 'The Studio sheet had a problem: ' + e.message + '. Your answer is kept on this iPad and will retry.';
    return "Can't reach the Studio sheet. Check Wi-Fi. Your answer is kept on this iPad and will retry.";
  }

  // ---- queue ----
  function getQueue() {
    try { return JSON.parse(lsGet('gs-queue') || '[]') || []; } catch (e) { return []; }
  }
  var memFallback = null;
  function saveQueue(q) {
    if (!lsSet('gs-queue', JSON.stringify(q))) {
      memFallback = q;
      return false;
    }
    memFallback = null;
    return true;
  }

  // ---- mock backend ----
  var MK = 'gs-mock-data';
  function mockRead() {
    try { var d = JSON.parse(lsGet(MK)); if (d) { TABS.forEach(function (t) { d[t] = d[t] || []; }); return d; } } catch (e) {}
    return emptyData();
  }
  async function mockCall(method, body) {
    await sleep(120);
    if (lsGet('gs-mock-fail') === '1') throw fail('network');
    var d = mockRead();
    if (method === 'GET') return { ok: true, data: d };
    if (body.action === 'append') {
      var row = Object.assign({}, body.row, { ts: new Date().toISOString() });
      delete row._local;
      if (UNIQUE[body.tab] && row.id && d[body.tab].some(function (r) { return r.id === row.id; })) return { ok: true, row: row, duplicate: true };
      d[body.tab].push(row);
      if (!lsSet(MK, JSON.stringify(d))) throw fail('server', 'the test storage is full');
      return { ok: true, row: row };
    }
    if (body.action === 'upload') {
      var id = 'mock-' + GS.uid();
      if (!lsSet('gs-mockfile-' + id, body.dataUrl)) throw fail('server', 'the test storage is full');
      return { ok: true, fileId: id };
    }
    throw fail('server', 'unknown action');
  }

  // ---- real backend ----
  async function realCall(method, body) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    var res;
    try {
      if (method === 'GET') {
        var sep = conn.u.indexOf('?') >= 0 ? '&' : '?';
        res = await fetch(conn.u + sep + 'k=' + encodeURIComponent(conn.k) + '&action=all', { signal: ctrl.signal });
      } else {
        res = await fetch(conn.u, {
          method: 'POST', signal: ctrl.signal, redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(Object.assign({ k: conn.k }, body))
        });
      }
    } catch (e) { throw fail('network'); } finally { clearTimeout(timer); }
    if (!res.ok) throw fail('network');
    var j;
    try { j = await res.json(); } catch (e) { throw fail('server', 'it sent back something unexpected. Ask Dad to check the Apps Script deployment'); }
    if (!j.ok) {
      if (j.error === 'bad-token') throw fail('token');
      throw fail('server', j.error || 'unknown error');
    }
    return j;
  }
  function call(method, body) { return MOCK ? mockCall(method, body) : realCall(method, body); }

  // ---- data ----
  function normalizeData(d) {
    var out = emptyData();
    TABS.forEach(function (t) { out[t] = Array.isArray(d && d[t]) ? d[t].filter(function (r) { return r && typeof r === 'object'; }) : []; });
    return out;
  }
  function overlayQueue(d) {
    getQueue().forEach(function (it) {
      var rows = d[it.tab];
      if (UNIQUE[it.tab] && it.row.id && rows.some(function (r) { return r.id === it.row.id; })) return;
      var r = Object.assign({}, it.row);
      if (it.dataUrl) r._local = it.dataUrl;
      if (it.fileId) r.fileId = it.fileId;
      rows.push(r);
    });
    return d;
  }

  // Accepts a full link or just the part after #. Returns {k,u} or null.
  function parseLink(text) {
    text = String(text || '').trim();
    var i = text.indexOf('#');
    var p = new URLSearchParams(i >= 0 ? text.slice(i + 1) : text.replace(/^#/, ''));
    var k = p.get('k'), u = p.get('u');
    if (!k || !u || u.indexOf('https://script.google.com/') !== 0) return null;
    return { k: k, u: u };
  }

  var api = GS.api = {
    // Saves a pasted link. Returns true on success, false if it is not a Studio link.
    connectWith: function (text) {
      var c = parseLink(text);
      if (!c) return false;
      if (!lsSet('gs-conn', JSON.stringify(c))) throw new Error('This iPad would not save the link (private browsing or full storage).');
      conn = c;
      return true;
    },
    // Rebuilds the full link from the stored connection, or '' if none.
    getLink: function () {
      if (!conn || !conn.k || !conn.u) return '';
      return location.origin + location.pathname + '#k=' + encodeURIComponent(conn.k) + '&u=' + encodeURIComponent(conn.u);
    },
    mock: MOCK,
    data: emptyData(),
    loadError: '',
    onStatus: function (f) { statusSubs.push(f); return function () { statusSubs = statusSubs.filter(function (x) { return x !== f; }); }; },
    onData: function (f) { dataSubs.push(f); },
    status: function () { return status; },
    calm: function () { if (status.state === 'saved') setStatus('idle'); },

    init: function () {
      if (MOCK) return 'ok';
      var c = parseLink(location.hash);
      if (c) {
        lsSet('gs-conn', JSON.stringify(c));
        history.replaceState(null, '', location.pathname + location.search + '#/');
      }
      try { conn = JSON.parse(lsGet('gs-conn')); } catch (e) { conn = null; }
      return conn && conn.k && conn.u ? 'ok' : 'no-conn';
    },

    load: async function () {
      try {
        var j = await call('GET');
        var d = normalizeData(j.data);
        lsSet('gs-cache', JSON.stringify(d));
        api.data = overlayQueue(d);
        api.loadError = '';
      } catch (e) {
        var c = null;
        try { c = JSON.parse(lsGet('gs-cache')); } catch (x) {}
        api.data = overlayQueue(normalizeData(c));
        api.loadError = e.kind === 'token' ? errText(e).replace(' Your answer is kept on this iPad.', '') :
          "Can't reach the Studio sheet. Showing what this iPad saw last. New answers are kept here and will send when it is back.";
      }
      emitData();
      return !api.loadError;
    },

    // Add a row now (shows at once) and send it in the background.
    write: function (tab, row, dataUrl) {
      row = Object.assign({}, row, { ts: new Date().toISOString() });
      var local = Object.assign({}, row);
      if (dataUrl) local._local = dataUrl;
      api.data[tab].push(local);
      var q = memFallback || getQueue();
      q.push({ qid: GS.uid(), tab: tab, row: row, dataUrl: dataUrl || null, kind: dataUrl ? 'sketch' : 'append' });
      if (!saveQueue(q)) {
        setStatus('saving');
      } else setStatus('saving');
      emitData();
      return api.flush();
    },

    // Works on the live queue, never a stale copy: rows written while an upload is in flight must survive.
    flush: function () {
      if (flushing) return flushing;
      var q0 = memFallback || getQueue();
      if (!q0.length) return Promise.resolve(true);
      flushing = (async function () {
        try {
          setStatus('saving');
          for (;;) {
            var q = memFallback || getQueue();
            if (!q.length) break;
            var it = q[0];
            if (!it.qid) { it.qid = GS.uid(); saveQueue(q); } // items saved by an older version
            var qid = it.qid;
            try {
              if (it.kind === 'sketch' && !it.fileId) {
                var up = await call('POST', { action: 'upload', name: it.row.id + '.jpg', dataUrl: it.dataUrl });
                it.fileId = up.fileId;
                var q1 = memFallback || getQueue();
                var mine = q1.filter(function (x) { return x.qid === qid; })[0];
                if (mine) { mine.fileId = it.fileId; saveQueue(q1); }
                var s = api.data.sketches.filter(function (r) { return r.id === it.row.id; })[0];
                if (s) s.fileId = it.fileId;
              }
              var row = Object.assign({}, it.row);
              if (it.kind === 'sketch') row.fileId = it.fileId;
              await call('POST', { action: 'append', tab: it.tab, row: row });
            } catch (e) {
              setStatus('error', errText(e));
              return false;
            }
            var q2 = memFallback || getQueue();
            saveQueue(q2.filter(function (x) { return x.qid !== qid; }));
          }
          setStatus('saved');
          return true;
        } finally { flushing = null; }
      })();
      return flushing;
    },

    addSketch: function (row, dataUrl) { return api.write('sketches', row, dataUrl); },

    imgUrl: function (s) {
      if (!s) return '';
      if (s._local) return s._local;
      var id = s.fileId;
      if (!id) return '';
      if (String(id).indexOf('mock-') === 0) return lsGet('gs-mockfile-' + id) || '';
      return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1200';
    },

    resetMock: function () {
      Object.keys(localStorage).filter(function (k) { return k.indexOf('gs-mock') === 0 || k === 'gs-queue' || k === 'gs-cache'; })
        .forEach(function (k) { localStorage.removeItem(k); });
    },

    start: function () {
      setInterval(function () { api.flush(); }, 30000);
      window.addEventListener('online', function () { api.flush(); });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') { api.flush().then(function () { if (!getQueue().length) api.load(); }); }
      });
      setInterval(function () { if (!getQueue().length && !flushing) api.load(); }, 60000);
      api.flush();
    }
  };
})(window.GS);
