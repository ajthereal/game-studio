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

    // Phase 4 helpers. ans(id) = parsed value of the locked answer, else the latest draft, else {}.
    ans: function (id) { var r = D.lockedRow(id) || D.latest(id); return r ? D.parse(r.value) : {}; },
    choiceLabel: function (id) {
      var v = D.ans(id), q = D.qById[id];
      if (v.choice === 'own') return String(v.own || '').trim();
      var op = q && q.options ? q.options.filter(function (o) { return o.id === v.choice; })[0] : null;
      return op ? op.label : '';
    },
    // Boss cards: latest row per boss:<uid>, deleted ones hidden. Oldest first, so the order stays put.
    bossRows: function () {
      var seen = {}, order = [];
      D.rows('answers').forEach(function (r) {
        var k = String(r.questionId);
        if (k.indexOf('boss:') !== 0) return;
        if (!seen[k]) order.push(k);
        seen[k] = r;
      });
      return order.map(function (k) {
        var r = seen[k], v = D.parse(r.value);
        return { id: k, uid: k.slice(5), status: r.status, ts: r.ts, deleted: !!v.deleted, data: GS_BOSS.clean(v) };
      });
    },
    bosses: function () { return D.bossRows().filter(function (b) { return !b.deleted; }); },
    boss: function (uid) { return D.bosses().filter(function (b) { return b.uid === uid; })[0] || null; },
    lockedBosses: function () {
      var seen = {}, order = [];
      D.rows('answers').forEach(function (r) {
        var k = String(r.questionId);
        if (k.indexOf('boss:') !== 0) return;
        if (!seen[k]) order.push(k);
        if (r.status === 'locked') seen[k] = r;
      });
      var deleted = {};
      D.bossRows().forEach(function (b) { if (b.deleted) deleted[b.id] = true; });
      return order.filter(function (k) { return seen[k] && !deleted[k]; }).map(function (k) { return GS_BOSS.clean(D.parse(seen[k].value)); });
    },
    bossAnswers: function () {
      var arena = D.ans('boss1-arena').sketchId || '';
      return {
        boss1Name: D.ans('boss1-name').text || '', boss1Phases: D.ans('boss1-phases'),
        boss1Arena: arena && D.sketch(arena) ? arena : '', boss1Reward: D.choiceLabel('boss1-reward'),
        boss2Attacks: D.ans('boss2-attacks').items || []
      };
    },
    bossRuleOpts: function () {
      var t = (D.tuningCurrent() || { values: D.defaultTuning() }).values;
      var aw = D.ans('ant-warning').parts || [];
      var antAns = parseFloat(String(aw[1] || '').replace(',', '.'));
      var fair = D.ans('boss1-fair').parts || [];
      return {
        startHealth: t.startHealth, attackCooldown: t.attackCooldown,
        antTell: antAns > 0 ? antAns : t.antTell,
        fair: String(fair[0] || '').trim(),
        attackRule: String((D.ans('boss1-attacks').items || [])[0] || '').trim()
      };
    },
    // Economy: {data, status, ts} of economy:current, or null
    economy: function (slot) {
      var r = D.latest('economy:' + (slot || 'current'));
      return r ? { data: GS_ECON.clean(D.parse(r.value)), status: r.status, ts: r.ts, label: D.parse(r.value).label || '' } : null;
    },
    lockedEconomy: function () { var r = D.lockedRow('economy:current'); return r ? GS_ECON.clean(D.parse(r.value)) : null; },
    economyAnswers: function () {
      var hub = D.ans('hub-revisit').choice || D.ans('hub-place').choice || '';
      return {
        sources: D.ans('nult-sources').items || [], tutLength: (function (v) { return v.choice === 'own' ? String(v.own || '').match(/[\d.]+/) || '' : v.choice || ''; })(D.ans('tut-length')), hub: hub,
        healthPrice: (D.ans('health-price').parts || [])[0] || '', shopItems: D.ans('shop-items').items || [],
        death: D.ans('death-revisit')
      };
    },
    healthPlanMinutes: function () { var n = parseFloat(String((D.ans('health-price').parts || [])[1] || '').replace(',', '.')); return n > 0 ? n : 0; },

    // Mini-engine E1. world:current (latest row), or null before the first save.
    worldRow: function () { var r = D.latest('world:current'); return r ? { data: GS_WORLD.clean(D.parse(r.value)), ts: r.ts } : null; },
    // Levels keyed by uid, as the world model wants them.
    levelMap: function () { var m = {}; D.levels().forEach(function (l) { m[l.uid] = l; }); return m; },
    // Defaults for Game settings, from his answers.
    settingsDefaults: function () {
      var t = String(D.ans('final-title').text || '').trim() || String(D.ans('title').text || '').trim() || 'Untitled game';
      var cover = D.ans('cover').sketchId || '';
      return { title: t, coverSketchId: cover && D.sketch(cover) ? cover : '', openingLieSeconds: 3 };
    },
    gameSettings: function () {
      var r = D.latest('game:settings');
      var d = D.settingsDefaults();
      if (!r) return { data: d, status: 'none', ts: '' };
      var v = D.parse(r.value), s = Number(v.openingLieSeconds);
      return { status: r.status, ts: r.ts, data: {
        title: String(v.title || '').trim() || d.title,
        coverSketchId: v.coverSketchId != null ? String(v.coverSketchId) : d.coverSketchId,
        openingLieSeconds: isFinite(s) ? Math.max(0, Math.min(6, Math.round(s * 2) / 2)) : 3 } };
    },
    // Builds: latest build:<v> row per version, oldest first.
    builds: function () {
      var seen = {};
      D.rows('answers').forEach(function (r) {
        var k = String(r.questionId);
        if (k.indexOf('build:') === 0) seen[k.slice(6)] = Object.assign({ ts: r.ts }, D.parse(r.value), { version: k.slice(6) });
      });
      return Object.keys(seen).sort(function (a, b) { return parseFloat(a) - parseFloat(b); }).map(function (v) { return seen[v]; });
    },
    buildParts: function (v) {
      var parts = {};
      D.rows('answers').forEach(function (r) {
        var k = String(r.questionId), pre = 'buildpart:' + v + ':';
        if (k.indexOf(pre) === 0) parts[k.slice(pre.length)] = String(r.value == null ? '' : r.value); // raw chunk, not JSON
      });
      return parts;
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
