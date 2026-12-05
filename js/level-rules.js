// Level tiles and the Rule checker (Phase 3). Pure functions, no DOM. Used by the Level editor.
(function (root) {
  var MAX_REACH = 5; // a jump crosses a gap about 4 tiles wide: from the edge tile to 5 tiles over (rough)

  var TILES = [
    { ch: '#', key: 'ground', name: 'Ground' },
    { ch: '=', key: 'platform', name: 'Platform' },
    { ch: '^', key: 'spikes', name: 'Spikes' },
    { ch: 'B', key: 'bed', name: 'Bed' },
    { ch: 'a', key: 'ant', name: 'Varr ant' },
    { ch: 'E', key: 'exit', name: 'Exit' },
    { ch: 'S', key: 'start', name: 'Start' },
    { ch: '.', key: 'eraser', name: 'Eraser' }
  ];
  var VALID = '.#=^BaSE';

  function blankRows(w, h) {
    var rows = [];
    for (var r = 0; r < h; r++) rows.push(new Array(w + 1).join(r === h - 1 ? '#' : '.'));
    return rows;
  }

  // Makes any stored level safe to use: right size, only known tiles.
  function clean(v) {
    v = v || {};
    var w = Math.max(1, Math.min(150, parseInt(v.w, 10) || 60));
    var h = Math.max(1, Math.min(34, parseInt(v.h, 10) || 17));
    var rows = Array.isArray(v.rows) ? v.rows : [];
    var out = [];
    for (var r = 0; r < h; r++) {
      var s = String(rows[r] || '');
      var line = '';
      for (var c = 0; c < w; c++) { var ch = s.charAt(c); line += VALID.indexOf(ch) >= 0 && ch ? ch : '.'; }
      out.push(line);
    }
    if (!rows.length) out = blankRows(w, h);
    return { name: String(v.name || 'Untitled level'), w: w, h: h, rows: out, sketchId: v.sketchId || '' };
  }

  // Resize keeps tiles: columns are added or cut at the right, rows at the top.
  function resize(level, w, h) {
    var rows = level.rows.slice();
    if (h > level.h) { for (var i = level.h; i < h; i++) rows.unshift(new Array(level.w + 1).join('.')); }
    else rows = rows.slice(level.h - h);
    rows = rows.map(function (s) { return s.length >= w ? s.slice(0, w) : s + new Array(w - s.length + 1).join('.'); });
    return Object.assign({}, level, { w: w, h: h, rows: rows });
  }

  function find(level, ch) {
    var out = [];
    level.rows.forEach(function (s, r) { for (var c = 0; c < s.length; c++) if (s.charAt(c) === ch) out.push({ c: c, r: r }); });
    return out;
  }

  // Where can the hero get to? Rough model: hero is 2 tiles tall, rises up to J tiles,
  // reaches about 4 tiles sideways, falls any height, jumps up through platforms, never touches spikes.
  function reach(level, J) {
    var w = level.w, h = level.h, rows = level.rows;
    function at(c, r) {
      if (c < 0 || c >= w) return '#';
      if (r < 0) return '.';
      if (r >= h) return null;
      return rows[r].charAt(c);
    }
    function solid(ch) { return ch === '#'; }
    function support(ch) { return ch === '#' || ch === '='; }
    function open(c, r) { var a = at(c, r), b = at(c, r - 1); return a !== null && !solid(a) && a !== '^' && !solid(b) && b !== '^'; }
    var touched = {}, stand = {}, queue = [];
    function key(c, r) { return c + ',' + r; }
    function touch(c, r, d) { var k = key(c, r); if (touched[k] === undefined || touched[k] > d) touched[k] = d; }
    // fall straight down from (c,r); returns the row it lands in, or null (spikes or out of the bottom)
    function fall(c, r, d) {
      for (var y = r; y < h; y++) {
        var ch = at(c, y);
        if (solid(ch)) return null;
        if (ch === '^') return null;
        touch(c, y, d);
        if (support(at(c, y + 1))) return y;
      }
      return null;
    }
    function add(c, r, d) {
      var k = key(c, r);
      if (stand[k] !== undefined) return;
      stand[k] = d; touch(c, r, d); touch(c, r - 1, d);
      queue.push({ c: c, r: r, d: d });
    }
    var starts = find(level, 'S');
    var first = null;
    if (starts.length) {
      var s = starts[0];
      touch(s.c, s.r, 0);
      var land = at(s.c, s.r) === '#' ? null : fall(s.c, s.r, 0);
      if (land !== null) { first = { c: s.c, r: land }; add(s.c, land, 0); }
    }
    while (queue.length) {
      var p = queue.shift(), d = p.d + 1;
      // walk
      [-1, 1].forEach(function (dir) {
        var x = p.c + dir;
        if (!open(x, p.r)) return;
        var l = fall(x, p.r, d);
        if (l !== null) add(x, l, d);
      });
      // jump: rise up to J tiles, then move sideways up to 4 tiles, then fall
      for (var k = 0; k <= J; k++) {
        var y = p.r - k;
        if (k > 0 && !open(p.c, y)) break;
        touch(p.c, y, d); touch(p.c, y - 1, d);
        if (k > 0) { var l0 = fall(p.c, y, d); if (l0 !== null) add(p.c, l0, d); }
        [-1, 1].forEach(function (dir) {
          for (var i = 1; i <= MAX_REACH; i++) {
            var x = p.c + dir * i;
            if (!open(x, y)) break;
            touch(x, y, d); touch(x, y - 1, d);
            var l = fall(x, y, d);
            if (l !== null) add(x, l, d);
          }
        });
      }
    }
    return { touched: touched, stand: stand, first: first, at: at, support: support };
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function col(c) { return c + 1; } // columns are shown counting from 1

  // opts: {jumpHeight, beds: {choice, own} | null, firstAnt: '' }
  function check(level, opts) {
    opts = opts || {};
    var J = Math.max(1, Math.floor(opts.jumpHeight || 3.5));
    var starts = find(level, 'S'), exits = find(level, 'E'), beds = find(level, 'B'), ants = find(level, 'a'), spikes = find(level, '^');
    var R = starts.length === 1 || starts.length > 1 ? reach(level, J) : null;
    var out = [], marks = { column: -1, cells: [] };
    function line(id, ok, text, why, extra) { out.push(Object.assign({ id: id, ok: ok, text: text, why: why }, extra || {})); }
    function reached(p) { return R && R.touched[p.c + ',' + p.r] !== undefined; }
    function antDist(p) {
      if (!R) return Infinity;
      var best = Infinity;
      [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (o) {
        var v = R.touched[(p.c + o[0]) + ',' + (p.r + o[1])];
        if (v !== undefined && v < best) best = v;
      });
      return best;
    }

    // 1. one Start
    line('start', starts.length === 1,
      starts.length === 1 ? 'One Start.' : starts.length === 0 ? 'There is no Start. Place one so the hero has a place to begin.' : 'There are ' + starts.length + ' Starts. Keep only one.',
      'The Start is where every player begins. One clear beginning means everyone starts the same adventure.');

    // 2. at least one Exit
    line('exit', exits.length > 0,
      exits.length ? (exits.length === 1 ? 'There is an Exit.' : 'There are ' + exits.length + ' Exits.') : 'There is no Exit. Place one so the level has a goal.',
      'An Exit gives the level a goal. Players move with a purpose when they know there is a way out.');

    // 3. Exit reachable
    var why3 = 'If the Exit can\'t be reached, nobody can finish the level. The check uses your own jump height (' + J + ' tiles up, a gap about 4 tiles wide).';
    if (!starts.length || !exits.length) line('reach', false, 'Place a Start and an Exit, then this gets checked.', why3);
    else {
      var okExit = exits.some(reached);
      if (okExit) line('reach', true, 'The player can reach the Exit from the Start.', why3);
      else {
        var s0 = starts[0], cols = Object.keys(R.stand).map(function (k) { return parseInt(k, 10); });
        var far = s0.c;
        if (cols.length) far = exits[0].c >= s0.c ? Math.max.apply(null, cols) : Math.min.apply(null, cols);
        marks.column = far;
        line('reach', false, R.first ? 'The player can\'t reach the Exit from the Start. Look near column ' + col(far) + '.' :
          'The hero falls away from the Start and never lands safely. Look near column ' + col(s0.c) + '.', why3, { column: far });
      }
    }

    // 4. beds vs plan
    var why4 = 'Beds decide how much a mistake costs. Matching your plan keeps the level true to your idea.';
    var b = opts.beds, n = beds.length, has = 'this level has ' + (n === 0 ? 'none' : n) + '.';
    if (!b || !b.choice) line('beds', false, 'You haven\'t decided how many beds the tutorial has yet. This level has ' + plural(n, 'bed', 'beds') + '.', why4, { link: '#/q/tut-beds', linkText: 'Answer the bed question' });
    else if (b.choice === '0') line('beds', n === 0, n === 0 ? 'You planned no beds, and this level has none.' : 'You planned no beds, ' + has, why4);
    else if (b.choice === '1') line('beds', n === 1, n === 1 ? 'You planned 1 bed, and this level has 1.' : 'You planned 1 bed, ' + has, why4);
    else if (b.choice === '2plus') line('beds', n >= 2, n >= 2 ? 'You planned two or more beds, and this level has ' + n + '.' : 'You planned two or more beds, ' + has, why4);
    else {
      var m = String(b.own || '').match(/\d+/);
      if (m) { var want = parseInt(m[0], 10); line('beds', n === want, n === want ? 'You planned ' + plural(want, 'bed', 'beds') + ', and this level has ' + n + '.' : 'You planned ' + plural(want, 'bed', 'beds') + ', ' + has, why4); }
      else line('beds', true, 'Your own bed plan: "' + String(b.own || '').trim() + '". This level has ' + plural(n, 'bed', 'beds') + '.', why4);
    }

    // 5. first ant has room
    var why5 = 'The first enemy is a lesson, not a fight. Flat open ground lets the player watch it and learn how to hit it.' +
      (opts.firstAnt ? ' You wrote: "' + opts.firstAnt + '"' : '');
    if (!ants.length) line('first-ant', true, 'No Varr ants yet, so nothing to check.', why5);
    else if (!starts.length) line('first-ant', false, 'Place a Start, then the first Varr ant gets checked.', why5);
    else {
      var s1 = starts[0];
      var sorted = ants.slice().sort(function (a, b2) {
        var da = antDist(a), db = antDist(b2);
        if (da !== db) return da - db;
        return (Math.abs(a.c - s1.c) + Math.abs(a.r - s1.r)) - (Math.abs(b2.c - s1.c) + Math.abs(b2.r - s1.r));
      });
      var fa = sorted[0];
      function free(dir) {
        var n2 = 0;
        for (var i = 1; i <= 3; i++) {
          var ch = R.at(fa.c + dir * i, fa.r);
          if (ch === null || ch === '#' || ch === '^' || ch === '=' || !R.support(R.at(fa.c + dir * i, fa.r + 1))) break;
          n2++;
        }
        return n2;
      }
      var onGround = R.support(R.at(fa.c, fa.r + 1));
      var L = onGround ? free(-1) : 0, Rr = onGround ? free(1) : 0;
      var ok5 = onGround && L >= 3 && Rr >= 3;
      line('first-ant', ok5, ok5 ? 'The first Varr ant has flat ground and 3 free tiles on each side.' :
        'The first Varr ant (column ' + col(fa.c) + ') needs flat ground with 3 free tiles on each side. It has ' + L + ' on the left and ' + Rr + ' on the right.', why5,
        ok5 ? null : { cells: [fa] });
      if (!ok5) marks.cells.push(fa);
    }

    // 6. no spikes near the Start
    var why6 = 'The player should learn to move before anything can hurt them.';
    if (!starts.length) line('spikes', true, 'No Start yet, so nothing to check.', why6);
    else {
      var s2 = starts[0];
      var near = spikes.filter(function (p) { return Math.max(Math.abs(p.c - s2.c), Math.abs(p.r - s2.r)) <= 3; });
      if (!near.length) line('spikes', true, 'No spikes near the Start.', why6);
      else {
        var cl = near.sort(function (a, b3) { return Math.abs(a.c - s2.c) - Math.abs(b3.c - s2.c); })[0];
        var dist = Math.max(Math.abs(cl.c - s2.c), Math.abs(cl.r - s2.r));
        line('spikes', false, 'Spikes at column ' + col(cl.c) + ' are only ' + plural(dist, 'tile', 'tiles') + ' from the Start. Keep them at least 4 away.', why6);
        near.forEach(function (p) { marks.cells.push(p); });
      }
    }

    // 7. ants stand on something
    var why7 = 'A Varr ant in the air just falls. Ants need ground or a platform to walk on.';
    var floating = ants.filter(function (p) { var below = p.r + 1 < level.h ? level.rows[p.r + 1].charAt(p.c) : ''; return below !== '#' && below !== '='; });
    if (!ants.length) line('ant-ground', true, 'No Varr ants yet, so nothing to check.', why7);
    else if (!floating.length) line('ant-ground', true, ants.length === 1 ? 'The Varr ant stands on ground or a platform.' : 'Every Varr ant stands on ground or a platform.', why7);
    else {
      line('ant-ground', false, (floating.length === 1 ? 'The Varr ant at column ' + col(floating[0].c) + ' is floating.' :
        'Varr ants at columns ' + floating.map(function (p) { return col(p.c); }).join(', ') + ' are floating.') + ' Put ground or a platform under them.', why7);
      floating.forEach(function (p) { marks.cells.push(p); });
    }

    // 8. nothing important unreachable
    var why8 = 'Anything the player can never reach is wasted work, and it confuses players who can see it but never get there.';
    if (!starts.length) line('unreachable', !beds.length && !ants.length, beds.length || ants.length ? 'Place a Start, then beds and Varr ants get checked.' : 'No beds or Varr ants yet, so nothing to check.', why8);
    else {
      var lost = [];
      beds.forEach(function (p) { if (!reached(p)) lost.push({ p: p, t: 'bed at column ' + col(p.c) }); });
      ants.forEach(function (p) { if (antDist(p) === Infinity) lost.push({ p: p, t: 'Varr ant at column ' + col(p.c) }); });
      if (!lost.length) line('unreachable', true, beds.length || ants.length ? 'The player can reach every bed and Varr ant.' : 'No beds or Varr ants yet, so nothing to check.', why8);
      else {
        line('unreachable', false, 'The player can never reach: ' + lost.map(function (x) { return x.t; }).join(', ') + '.', why8);
        lost.forEach(function (x) { marks.cells.push(x.p); });
      }
    }
    return { rules: out, marks: marks };
  }

  root.GS_LEVELS = { TILES: TILES, blankRows: blankRows, clean: clean, resize: resize, find: find, reach: reach, check: check };
})(window);
