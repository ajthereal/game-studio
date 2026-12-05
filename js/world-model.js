// Mini-engine E1: the world map model, the map checker and the build snapshot. Pure functions, no DOM.
// Used by the Studio (World map, Game settings, Build & Play). Rooms are levels (level:<uid>).
(function (root) {
  var DEFAULT_AREAS = [
    { id: 'tutorial', name: 'Tutorial' },
    { id: 'varr-camp', name: 'Varr camp' },
    { id: 'vine-forest', name: 'Vine forest' },
    { id: 'vines-rest', name: 'Vines rest' }
  ];
  var GRID = 20;          // cards snap to this grid on the map
  var PART = 40000;       // a build part holds at most this many characters (a Sheets cell holds 50,000)

  function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }
  function snap(v) { return Math.round(v / GRID) * GRID; }

  // A safe world: known keys only, links between two different exits, no duplicates.
  function clean(v) {
    v = v && typeof v === 'object' ? v : {};
    var areas = Array.isArray(v.areas) ? v.areas.filter(function (a) { return a && a.id && String(a.name || '').trim(); })
      .map(function (a) { return { id: String(a.id), name: String(a.name).trim().slice(0, 40) }; }) : DEFAULT_AREAS.map(function (a) { return { id: a.id, name: a.name }; });
    var ids = {}; areas.forEach(function (a) { ids[a.id] = true; });
    var rooms = {};
    Object.keys(v.rooms && typeof v.rooms === 'object' ? v.rooms : {}).forEach(function (uid) {
      var r = v.rooms[uid] || {};
      rooms[uid] = { area: ids[r.area] ? String(r.area) : '', x: snap(num(r.x, 0)), y: snap(num(r.y, 0)) };
    });
    var seen = {}, links = [];
    (Array.isArray(v.links) ? v.links : []).forEach(function (l) {
      if (!l || !l.a || !l.b || !l.a.room || !l.b.room || !l.a.exit || !l.b.exit) return;
      var a = { room: String(l.a.room), exit: String(l.a.exit) }, b = { room: String(l.b.room), exit: String(l.b.exit) };
      var ka = a.room + '|' + a.exit, kb = b.room + '|' + b.exit;
      if (ka === kb || seen[ka] || seen[kb]) return;   // one link per exit
      seen[ka] = seen[kb] = true;
      links.push({ a: a, b: b });
    });
    return { rooms: rooms, areas: areas, links: links, startRoom: String(v.startRoom || '') };
  }

  function copy(w) { return JSON.parse(JSON.stringify(w)); }

  function find(level, ch) {
    var out = [];
    (level.rows || []).forEach(function (s, r) { for (var c = 0; c < s.length; c++) if (s.charAt(c) === ch) out.push({ c: c, r: r }); });
    return out;
  }

  // Exits of a room, named by where they are. key = "col,row" (0-based), as stored in links.
  function exits(level) {
    var list = find(level, 'E').map(function (p) {
      var side = p.c <= 3 ? 'left' : p.c >= level.w - 4 ? 'right' : p.r <= 1 ? 'top' : p.r >= level.h - 1 ? 'bottom' : '';
      return { key: p.c + ',' + p.r, c: p.c, r: p.r, side: side, name: side ? side.charAt(0).toUpperCase() + side.slice(1) + ' exit' : '' };
    });
    var count = {};
    list.forEach(function (e) { count[e.name] = (count[e.name] || 0) + 1; });
    list.forEach(function (e) { if (!e.name || count[e.name] > 1) e.name = 'Exit at column ' + (e.c + 1); });
    count = {};
    list.forEach(function (e) { count[e.name] = (count[e.name] || 0) + 1; });
    list.forEach(function (e) { if (count[e.name] > 1) e.name += ', row ' + (e.r + 1); });
    return list;
  }

  function counts(level) {
    return { beds: find(level, 'B').length, ants: find(level, 'a').length, exits: find(level, 'E').length, start: find(level, 'S').length > 0 };
  }

  // Where the hero walks into the room: the side tells which way is "inward".
  function inward(level, key) {
    var e = exits(level).filter(function (x) { return x.key === key; })[0];
    if (!e) return null;
    var dir = e.side === 'left' ? 1 : e.side === 'right' ? -1 : (e.c < level.w / 2 ? 1 : -1);
    return { c: Math.max(0, Math.min(level.w - 1, e.c + dir)), r: e.r, dir: dir };
  }

  function linkOf(world, room, exit) {
    for (var i = 0; i < world.links.length; i++) {
      var l = world.links[i];
      if (l.a.room === room && l.a.exit === exit) return l.b;
      if (l.b.room === room && l.b.exit === exit) return l.a;
    }
    return null;
  }

  function dropLinksOf(world, room, exit) {
    world.links = world.links.filter(function (l) {
      return !((l.a.room === room && (exit == null || l.a.exit === exit)) || (l.b.room === room && (exit == null || l.b.exit === exit)));
    });
  }

  // Link two exits (both ways). Any old link on either exit is removed. to = null unlinks.
  function setLink(world, from, to) {
    var w = copy(world);
    dropLinksOf(w, from.room, from.exit);
    if (to) { dropLinksOf(w, to.room, to.exit); w.links.push({ a: { room: from.room, exit: from.exit }, b: { room: to.room, exit: to.exit } }); }
    return w;
  }

  function removeRoom(world, uid) {
    var w = copy(world);
    delete w.rooms[uid];
    dropLinksOf(w, uid, null);
    if (w.startRoom === uid) w.startRoom = '';
    return w;
  }

  // The best exit to link to in `level`: on the opposite side of mySide, not linked yet.
  function pickExit(world, uid, level, mySide) {
    var list = exits(level);
    if (!list.length) return null;
    var want = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[mySide] || '';
    var free = list.filter(function (e) { return !linkOf(world, uid, e.key); });
    var pool = free.length ? free : list;
    return (pool.filter(function (e) { return e.side === want; })[0] || pool[0]).key;
  }

  // Rooms placed on the map whose level still exists, in a steady order (by y, then x).
  function placed(world, levels) {
    return Object.keys(world.rooms).filter(function (u) { return levels[u]; })
      .sort(function (a, b) { var ra = world.rooms[a], rb = world.rooms[b]; return ra.y - rb.y || ra.x - rb.x || (a < b ? -1 : 1); });
  }

  // Rooms reachable from the start through links (only placed rooms count).
  function reachable(world, levels) {
    var on = {}; placed(world, levels).forEach(function (u) { on[u] = true; });
    var seen = {};
    if (!on[world.startRoom]) return seen;
    var q = [world.startRoom]; seen[world.startRoom] = true;
    while (q.length) {
      var u = q.shift();
      world.links.forEach(function (l) {
        var n = l.a.room === u ? l.b.room : l.b.room === u ? l.a.room : null;
        if (n && on[n] && !seen[n]) { seen[n] = true; q.push(n); }
      });
    }
    return seen;
  }

  // Exits in placed rooms that lead nowhere (no link, or a link to a room that is not on the map).
  function deadExits(world, levels) {
    var out = [];
    placed(world, levels).forEach(function (u) {
      exits(levels[u].data).forEach(function (e) {
        var to = linkOf(world, u, e.key);
        if (!to || !world.rooms[to.room] || !levels[to.room]) out.push({ room: u, exit: e.key, text: levels[u].data.name + ': ' + e.name });
      });
    });
    return out;
  }

  function list(names) {
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  // Map checker. levels: {uid: {status, data:{name,w,h,rows}}}. Never blocks anything.
  function check(world, levels) {
    var rules = [], on = placed(world, levels);
    var st = world.startRoom && world.rooms[world.startRoom] && levels[world.startRoom] ? levels[world.startRoom] : null;
    rules.push({ id: 'start', ok: !!(st && counts(st.data).start),
      text: !st ? 'Pick a start room: open a room and tap Make this the start.' : counts(st.data).start ? 'The game starts in ' + st.data.name + '.' : st.data.name + ' is the start room, but it has no Start tile.',
      why: 'The player needs one place where the whole game begins, and a Start tile to stand on.' });
    var seen = reachable(world, levels);
    var lost = on.filter(function (u) { return !seen[u]; }).map(function (u) { return levels[u].data.name; });
    rules.push({ id: 'reach', ok: !!st && !lost.length,
      text: !on.length ? 'No rooms on the map yet. Drag one from Not placed yet.' : !st ? 'Can\'t check which rooms the player reaches until there is a start room.' : lost.length ? 'The player can\'t get to ' + list(lost) + ' from the start.' : 'Every room on the map can be reached from the start.',
      why: 'A room nobody can walk into is a room nobody plays. Link one of its doors to a room the player can reach.' });
    var dead = deadExits(world, levels);
    rules.push({ id: 'exits', ok: !dead.length,
      text: dead.length ? 'Doors that lead nowhere: ' + dead.map(function (d) { return d.text; }).join('; ') + '. The game shows "This door doesn\'t lead anywhere yet".' : 'Every door leads somewhere.',
      why: 'A door that does nothing feels like a bug to players. Link it, or take the Exit out of the room.' });
    var drafts = on.filter(function (u) { return levels[u].status !== 'locked'; }).map(function (u) { return levels[u].data.name; });
    rules.push({ id: 'drafts', ok: !drafts.length,
      text: drafts.length ? 'Drafts on the map: ' + list(drafts) + '. Lock it to put it in a published build.' : 'Every room on the map is locked.',
      why: 'Test play uses drafts too, but only locked rooms go into a build other people play.' });
    var ends = on.filter(function (u) { return !counts(levels[u].data).exits; }).map(function (u) { return levels[u].data.name; });
    rules.push({ id: 'dead-ends', ok: true, note: ends.length > 0,
      text: ends.length ? 'Dead ends (no Exit): ' + list(ends) + '. Fine for a boss room.' : 'No dead ends.',
      why: 'A room with no Exit is a dead end. That is fine for a boss room, but anywhere else the player gets stuck.' });
    return rules;
  }

  // What a build contains. levels: {uid: {status, data}}. onlyLocked = a published build.
  function snapshot(o) {
    var w = clean(o.world), rooms = {}, keep = {};
    placed(w, o.levels).forEach(function (u) {
      var lv = o.levels[u];
      if (o.onlyLocked && lv.status !== 'locked') return;
      keep[u] = true;
      rooms[u] = { name: lv.data.name, w: lv.data.w, h: lv.data.h, rows: lv.data.rows.slice() };
    });
    var world = {
      rooms: {}, areas: w.areas,
      links: w.links.filter(function (l) { return keep[l.a.room] && keep[l.b.room]; }),
      startRoom: keep[w.startRoom] ? w.startRoom : ''
    };
    Object.keys(keep).forEach(function (u) { world.rooms[u] = w.rooms[u]; });
    return {
      format: 1, version: String(o.version || 'test'), notes: String(o.notes || ''), createdTs: o.createdTs || new Date().toISOString(),
      settings: { title: o.settings.title, coverSketchId: o.settings.coverSketchId || '', openingLieSeconds: o.settings.openingLieSeconds },
      world: world, rooms: rooms, tuning: o.tuning || {}, cover: { fileId: o.coverFileId || '' }
    };
  }

  function chunk(str, n) {
    n = n || PART;
    var out = [];
    for (var i = 0; i < str.length; i += n) out.push(str.slice(i, i + n));
    return out.length ? out : [''];
  }

  // Version numbers go 0.1, 0.2, ... (next = highest + 0.1).
  function nextVersion(versions) {
    var max = 0;
    (versions || []).forEach(function (v) { var n = parseFloat(v); if (n > max) max = n; });
    return ((Math.round(max * 10) + 1) / 10).toFixed(1);
  }

  var api = { DEFAULT_AREAS: DEFAULT_AREAS, GRID: GRID, PART: PART, clean: clean, exits: exits, counts: counts, inward: inward,
    linkOf: linkOf, setLink: setLink, removeRoom: removeRoom, pickExit: pickExit, placed: placed, reachable: reachable,
    deadExits: deadExits, check: check, snapshot: snapshot, chunk: chunk, nextVersion: nextVersion, snap: snap };
  root.GS_WORLD = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
