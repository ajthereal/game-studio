// Content (from repo JSON) and read helpers over the sheet rows. Latest row per id wins.
(function (GS) {
  var D = GS.data = {
    milestones: [], questions: [], qById: {}, gdd: null,

    loadContent: async function () {
      async function j(p) { var r = await fetch(p + '?v=' + (window.GS_BUILD || ''), { cache: 'no-store' }); if (!r.ok) throw new Error(p); return r.json(); }
      var res = await Promise.all([j('content/milestones.json'), j('content/questions.json'), j('content/gdd-v5.json')]);
      D.milestones = res[0]; // Ids with ':' are tool data (tuning, playtests), never questions.
      D.questions = res[1].filter(function (q) { return String(q.id).indexOf(':') < 0; }); D.gdd = res[2];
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

    isMeta: function (qid) { return String(qid).indexOf(':') >= 0; },

    // First milestone that is not done. null when all are done.
    currentMilestone: function () {
      var done = D.doneSet();
      return D.milestones.filter(function (m) { return !done.has(m.id); })[0] || null;
    },
    // Tools unlock when their milestone becomes current (the one before is done).
    unlocked: function (msId) {
      var cur = D.currentMilestone();
      if (!cur) return true;
      var idx = function (id) { return D.milestones.map(function (m) { return m.id; }).indexOf(id); };
      return idx(msId) <= idx(cur.id);
    },

    startHealthAnswer: function () {
      var r = D.lockedRow('health-start') || D.latest('health-start');
      var n = r ? parseInt(D.parse(r.value).choice, 10) : NaN;
      return n >= 3 && n <= 7 ? n : 0;
    },
    defaultTuning: function () { return GS_TUNING.defaults(D.startHealthAnswer()); },
    // {values, hypothesis, ts} of the last applied tuning, or null
    tuningCurrent: function () {
      var r = D.latest('tuning:current');
      if (!r) return null;
      var v = D.parse(r.value);
      return { values: GS_TUNING.clean(v.values, D.startHealthAnswer()), hypothesis: v.hypothesis || '', ts: r.ts };
    },
    preset: function (slot) {
      var r = D.latest('tuning:' + slot);
      if (!r) return null;
      var v = D.parse(r.value);
      return { values: GS_TUNING.clean(v.values, D.startHealthAnswer()), label: v.label || '', ts: r.ts };
    },
    playtests: function () {
      var seen = {}, out = [];
      D.rows('answers').forEach(function (r) {
        if (String(r.questionId).indexOf('playtest:') !== 0) return;
        seen[r.questionId] = r;
      });
      Object.keys(seen).forEach(function (k) { out.push(Object.assign({}, seen[k], { data: D.parse(seen[k].value) })); });
      return out.sort(function (a, b) { return String(b.ts).localeCompare(String(a.ts)); });
    },
    hypothesisAt: function (ts) {
      var best = null;
      D.rows('answers').forEach(function (r) { if (r.questionId === 'tuning:current' && r.ts === ts) best = r; });
      return best ? D.parse(best.value).hypothesis || '' : '';
    },

    // Levels (Phase 3): latest row per level:<uid>, deleted ones hidden. Newest edit first.
    levels: function () {
      var seen = {};
      D.rows('answers').forEach(function (r) {
        if (String(r.questionId).indexOf('level:') === 0) seen[r.questionId] = r;
      });
      return Object.keys(seen).map(function (k) {
        var r = seen[k], v = D.parse(r.value);
        return { id: k, uid: k.slice(6), status: r.status, ts: r.ts, deleted: !!v.deleted, data: GS_LEVELS.clean(v) };
      }).filter(function (l) { return !l.deleted; })
        .sort(function (a, b) { return String(b.ts).localeCompare(String(a.ts)); });
    },
    level: function (uid) { return D.levels().filter(function (l) { return l.uid === uid; })[0] || null; },
    // What the Rule checker needs from his answers and tuning.
    levelRuleOpts: function () {
      var cur = D.tuningCurrent();
      var beds = D.lockedRow('tut-beds') || D.latest('tut-beds');
      var fa = D.lockedRow('first-ant') || D.latest('first-ant');
      return {
        jumpHeight: (cur ? cur.values : D.defaultTuning()).jumpHeight,
        beds: beds ? D.parse(beds.value) : null,
        firstAnt: fa ? String(D.parse(fa.value).text || '').trim() : ''
      };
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
