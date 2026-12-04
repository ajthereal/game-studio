// Content (from repo JSON) and read helpers over the sheet rows. Latest row per id wins.
(function (GS) {
  var D = GS.data = {
    milestones: [], questions: [], qById: {}, gdd: null,

    loadContent: async function () {
      async function j(p) { var r = await fetch(p); if (!r.ok) throw new Error(p); return r.json(); }
      var res = await Promise.all([j('content/milestones.json'), j('content/questions.json'), j('content/gdd-v5.json')]);
      D.milestones = res[0]; D.questions = res[1]; D.gdd = res[2];
      D.qById = {};
      D.questions.forEach(function (q) { D.qById[q.id] = q; });
    },

    rows: function (tab) { return GS.api.data[tab] || []; },

    parse: function (v) {
      if (v && typeof v === 'object') return v;
      try { var o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
    },

    answersFor: function (qid) { return D.rows('answers').filter(function (r) { return r.questionId === qid; }); },
    latest: function (qid) { var a = D.answersFor(qid); return a.length ? a[a.length - 1] : null; },
    lockedRow: function (qid) {
      var a = D.answersFor(qid).filter(function (r) { return r.status === 'locked'; });
      return a.length ? a[a.length - 1] : null;
    },
    // 'locked' | 'draft' | 'none'. A draft after a lock counts as draft (the old lock stays in the Game Doc).
    state: function (qid) {
      var l = D.latest(qid);
      if (!l) return 'none';
      return l.status === 'locked' ? 'locked' : 'draft';
    },
    lockedCount: function (ids) { return ids.filter(function (id) { return D.lockedRow(id); }).length; },

    gameTitle: function () {
      var r = D.lockedRow('title') || D.latest('title');
      var t = r ? String(D.parse(r.value).text || '').trim() : '';
      return t || 'Untitled game';
    },

    doneSet: function () {
      var latest = {};
      D.rows('milestones').forEach(function (r) { latest[r.id] = r.status; });
      var s = new Set();
      Object.keys(latest).forEach(function (id) { if (latest[id] === 'done') s.add(id); });
      return s;
    },

    notesFor: function (id) { return D.rows('notes').filter(function (r) { return r.targetId === id; }); },

    requests: function () {
      var byId = {}, order = [];
      D.rows('requests').forEach(function (r, i) {
        if (!r.id) return;
        if (!byId[r.id]) order.push(r.id);
        byId[r.id] = Object.assign({}, r, { _i: i });
      });
      return order.map(function (id) { return byId[id]; }).sort(function (a, b) { return b._i - a._i; });
    },
    request: function (id) { return D.requests().filter(function (r) { return r.id === id; })[0] || null; },

    sketches: function () { return D.rows('sketches').filter(function (r) { return r.id; }).slice().reverse(); },
    sketch: function (id) { return D.rows('sketches').filter(function (r) { return r.id === id; })[0] || null; }
  };
})(window.GS);
