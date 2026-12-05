// Grey-box test room. Plain Phaser 3 + Arcade physics. All feel numbers come from the Studio tuning.
(function () {
  var W = 960, H = 540, FLOOR = 480, TILE = GS_TUNING.TILE;
  var PAPER = 0xE8E1CC, INK = 0x1B1D2A, SEAL = 0xCF3A22, WHITE = 0xFFFFFF;
  var BASE_G = 1800;          // gravity at floatiness 1.0 (px/s^2)
  // Game mode (E1): ?game=1 (test play) or the public player (/play/). The rooms come from a build snapshot.
  var IS_GAME = !!window.GS_PLAYER || new URLSearchParams(location.search).get('game') === '1';
  var GAME = null;            // set in boot() from window.GSGame
  var LANE_PAD = window.GSLevel || IS_GAME ? 0 : 20, LANE_CLAMP = window.GSLevel || IS_GAME ? 0 : 25; // level ants never step off their ground
  var COYOTE = 0.1, BUFFER = 0.1, JUMP_CUT = 0.4;
  var FONT = 'Atkinson Hyperlegible, system-ui, sans-serif';

  // ---- level mode (Phase 3): ?level=1 builds the world from the Studio's level instead of the test room ----
  // In game mode LVL is the room the hero is in; it changes when he walks through a linked door.
  var LT = 32;                      // level tile size in px
  var LVL = null, JT = TILE, WW = W, WH = H;
  function setRoom(lv) {
    LVL = lv || null;
    JT = LVL ? LT : TILE;           // jump and pogo heights count in these tiles
    WW = LVL ? LVL.w * LT : W; WH = LVL ? LVL.h * LT : H;
  }
  setRoom(window.GSLevel && !window.GSLevel.error ? window.GSLevel : null);
  function lvAt(c, r) {
    if (!LVL || c < 0 || c >= LVL.w) return '#';
    if (r < 0) return '.';
    if (r >= LVL.h) return '';
    return LVL.rows[r].charAt(c);
  }
  function lvSupport(ch) { return ch === '#' || ch === '='; }

  // ---- tuning ----
  function readTuning() {
    var raw = null, live = null;
    try { raw = localStorage.getItem('gs-tuning-live'); } catch (e) {}
    if (raw) { try { live = JSON.parse(raw); } catch (e) { live = null; } }
    var t = GS_TUNING.clean(live && (live.values || live), 0);
    return { values: t, hypothesis: (live && live.hypothesis) || '' };
  }
  var loaded = readTuning();
  var TU = loaded.values;
  window.__gsTuning = TU;

  // ---- the room ----
  var SOLIDS = [
    { x: 0, y: FLOOR, w: 560, h: 60, floor: true },
    { x: 660, y: FLOOR, w: 300, h: 60, floor: true },
    { x: 150, y: 415, w: 100, h: 16 },
    { x: 290, y: 355, w: 110, h: 16 },
    { x: 700, y: 400, w: 130, h: 16 }
  ];
  var BED = { x: 52, y: FLOOR };
  var ANT_SPOTS = [{ x: 420, minX: 270, maxX: 530 }, { x: 830, minX: 700, maxX: 930 }];

  function el(id) { return document.getElementById(id); }
  function showError(msg) {
    el('err-msg').textContent = 'Something broke in the game: ' + msg + (window.GS_PLAYER ? '. Reload the page to try again.' : '. Go back to the Studio and tell Dad.');
    el('err').hidden = false;
  }
  window.addEventListener('error', function (e) { showError(e.message || 'unknown error'); });
  window.addEventListener('unhandledrejection', function (e) { showError((e.reason && e.reason.message) || String(e.reason)); });

  // ---- leaving the game ----
  function leave(hash) {
    var q = new URLSearchParams(location.search).get('mock') === '1' ? '?mock=1' : '';
    try {
      if (window.parent && window.parent !== window) { window.parent.location.hash = hash; return; }
    } catch (e) {}
    location.href = '../' + q + hash;
  }
  var lvUid = window.GSLevel && window.GSLevel.uid ? window.GSLevel.uid : '';
  var BACK_HASH = window.GSLevel ? (lvUid ? '#/levels/' + lvUid : '#/levels') : '#/play';
  var DONE_HASH = window.GSLevel ? (lvUid ? '#/afterplay/level/' + lvUid : '#/levels') : '#/afterplay';
  function on(id, fn) { var n = el(id); if (n) n.addEventListener('click', fn); }
  if (IS_GAME) BACK_HASH = '#/build';
  on('btn-back', function () { leave(BACK_HASH); });
  on('btn-done', function () { leave(DONE_HASH); });
  if (window.GSLevel || IS_GAME) on('lv-err-back', function () { leave(BACK_HASH); });
  if (window.GSLevel) on('lv-finish', function () { leave(DONE_HASH); });
  var soundBtn = el('btn-sound');
  function paintSound() { var m = GSAudio.isMuted(); soundBtn.textContent = m ? 'Sound off' : 'Sound on'; soundBtn.setAttribute('aria-pressed', m ? 'true' : 'false'); }
  soundBtn.addEventListener('click', function () { GSAudio.setMuted(!GSAudio.isMuted()); GSAudio.unlock(); paintSound(); });
  paintSound();

  // ---- game mode: title screen, pause menu, toast, switching rooms ----
  var SCENE = null, INIT_DATA = null, paused = false, gameStats = { room: '', doors: 0 };
  function readSave() {
    try {
      var s = JSON.parse(localStorage.getItem(GAME.saveKey));
      return s && s.room && s.bed && isFinite(s.bed.x) && isFinite(s.bed.y) ? s : null;
    } catch (e) { return null; }
  }
  var toastTimer = null;
  function toast(text) {
    var t = el('toast');
    if (!t) return;
    t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function goRoom(uid, data) {
    setRoom(GAME.rooms[uid]);
    SCENE.scene.restart(data);
  }
  function showTitle() {
    paused = false;
    if (SCENE) SCENE.running = false;
    el('pause').hidden = true; el('btn-pause').hidden = true;
    el('title-confirm').hidden = true; el('title-btns').hidden = false;
    el('title-continue').hidden = !readSave();
    el('title').hidden = false;
  }
  function beginPlay(uid, data) {
    GSAudio.unlock();
    el('title').hidden = true; el('btn-pause').hidden = false;
    paused = false;
    try { window.focus(); } catch (e) {}
    goRoom(uid, data);
  }
  function newGame() {
    try { localStorage.removeItem(GAME.saveKey); } catch (e) {}
    beginPlay(GAME.startUid, { start: true, run: true, lie: GAME.lie, fade: true });
  }
  function setupGameUI() {
    el('btn-back').hidden = true; el('btn-done').hidden = true;
    el('title-name').textContent = GAME.title;
    el('title-test').hidden = !GAME.test;
    var img = el('title-cover');
    if (GAME.coverUrl) {
      img.addEventListener('error', function () { img.hidden = true; });
      img.src = GAME.coverUrl; img.hidden = false;
    }
    var wn = el('title-whatsnew');
    if (GAME.notes && !GAME.test) { wn.textContent = "What's new in " + GAME.version + ': ' + GAME.notes; wn.hidden = false; }
    on('title-new', function () { if (readSave()) { el('title-btns').hidden = true; el('title-confirm').hidden = false; } else newGame(); });
    on('title-new-yes', newGame);
    on('title-new-no', function () { el('title-confirm').hidden = true; el('title-btns').hidden = false; });
    on('title-continue', function () {
      var s = readSave();
      if (!s || !GAME.rooms[s.room]) { toast('That save is from rooms that are not in this game. Start a new game.'); el('title-continue').hidden = true; return; }
      beginPlay(s.room, { bed: s.bed, run: true, fade: true });
    });
    on('btn-pause', function () {
      if (!SCENE || !el('title').hidden) return;
      paused = true; SCENE.running = false;
      el('p-studio').hidden = !GAME.test || !!window.GS_PLAYER;
      el('pause').hidden = false;
    });
    on('p-resume', function () { el('pause').hidden = true; paused = false; if (SCENE) SCENE.running = true; });
    on('p-restart', function () { el('pause').hidden = true; paused = false; if (SCENE) { SCENE.running = true; SCENE.restartFromBed(); } });
    on('p-title', function () { el('pause').hidden = true; showTitle(); });
    on('p-studio', function () { leave('#/build'); });
    on('start-btn', function () {
      // "Play from a room": no title screen, just tap to start (needed for iOS audio)
      GSAudio.unlock(); el('start').hidden = true; el('btn-pause').hidden = false;
      if (SCENE) SCENE.running = true;
      try { window.focus(); } catch (e) {}
    });
  }

  // ======================================================
  function Main() { Phaser.Scene.call(this, { key: 'main' }); }
  Main.prototype = Object.create(Phaser.Scene.prototype);
  Main.prototype.constructor = Main;

  Main.prototype.create = function (data) {
    var self = this;
    data = data && Object.keys(data).length ? data : (INIT_DATA || {});
    INIT_DATA = null;
    // the scene object lives on across restarts (game mode changes rooms that way): clear per-room state
    this.spawn = null; this.spikeLock = false; this.complete = false; this.transit = false;
    this.ignoreExit = null; this.lyingUntil = 0; this.wasLying = false;
    this.t = 0;
    this.running = false;
    this.freeze = 0;
    this.prev = {};
    this.stats = { hitsLanded: 0, antsKilled: 0, timesHurt: 0, falls: 0, deaths: 0, heals: 0, jumps: 0, slashes: 0, healCancels: 0, pogos: 0, rests: 0 };
    this.maxHp = TU.startHealth;
    this.hp = this.maxHp;
    this.silk = 0;
    this.dead = false;

    this.physics.world.setBounds(0, -400, WW, WH + 1200);
    this.physics.world.setBoundsCollision(true, true, false, false);
    this.physics.world.pause();

    if (!this.textures.exists('hero')) this.makeTextures();
    if (LVL) this.buildLevel(); else this.buildRoom();
    this.buildHero();
    this.buildAnts();
    this.buildHud();
    this.exposeTestHooks();

    this.cameras.main.setBackgroundColor('#E8E1CC');
    this.hintText = this.add.text(W / 2, 90, '', { fontFamily: FONT, fontSize: '18px', color: '#1B1D2A', fontStyle: 'bold' }).setOrigin(0.5).setDepth(120).setAlpha(0).setScrollFactor(0);
    if (LVL) {
      var cam = this.cameras.main;
      cam.setBounds(0, 0, WW, WH);
      cam.startFollow(this.hero, false, 0.12, 0.12);
      cam.setDeadzone(180, 120);
      this.levelT0 = 0; this.levelDeaths = 0; this.complete = false;
      if (GAME) { this.setupGame(data); return; }
      document.title = LVL.name;
      document.querySelector('#start h1').textContent = LVL.name;
      el('lv-again').addEventListener('click', function () { self.restartLevel(); });
    }

    // Start gate: needed for iOS audio.
    var start = el('start');
    el('start-hyp').textContent = loaded.hypothesis ? 'Your guess: I think this will make the game feel ' + loaded.hypothesis : 'Playing with the starting numbers.';
    start.hidden = false;
    el('start-btn').addEventListener('click', function () {
      GSAudio.unlock();
      start.hidden = true;
      self.running = true;
      try { window.focus(); } catch (e) {}
    });
  };

  Main.prototype.makeTextures = function () {
    var g = this.make.graphics({ x: 0, y: 0, add: false });
    // hero 36x56: ink body, ink head, straw-hat triangle with a paper stripe, paper eye
    g.clear();
    g.fillStyle(INK, 1); g.fillRoundedRect(9, 24, 18, 32, 4);
    g.fillCircle(18, 22, 8);
    g.fillTriangle(1, 18, 35, 18, 18, 2);
    g.lineStyle(2, PAPER, 1); g.lineBetween(7, 15, 29, 15);
    g.fillStyle(PAPER, 1); g.fillCircle(22, 23, 2);
    g.generateTexture('hero', 36, 56);
    // ant 38x24
    g.clear();
    g.fillStyle(INK, 1);
    g.fillEllipse(8, 15, 14, 12); g.fillEllipse(19, 14, 12, 10); g.fillEllipse(30, 15, 14, 12);
    g.lineStyle(2, INK, 1);
    g.lineBetween(6, 18, 3, 24); g.lineBetween(18, 18, 18, 24); g.lineBetween(30, 18, 34, 24);
    g.lineBetween(35, 10, 37, 4);
    g.fillStyle(PAPER, 1); g.fillCircle(33, 13, 1.8);
    g.generateTexture('ant', 38, 24);
    g.destroy();
  };

  Main.prototype.buildRoom = function () {
    var gfx = this.add.graphics().setDepth(0);
    // faint dots like the Studio paper
    gfx.fillStyle(INK, 0.1);
    for (var x = 14; x < W; x += 28) for (var y = 14; y < H; y += 28) gfx.fillCircle(x, y, 1.2);
    // tile ruler on the left: 1 tile = 40 px, so jump height can be seen
    gfx.lineStyle(2, INK, 0.35);
    for (var i = 1; i <= 6; i++) {
      var yy = FLOOR - i * TILE;
      gfx.lineBetween(0, yy, 120, yy);
      this.add.text(124, yy - 8, String(i), { fontFamily: FONT, fontSize: '12px', color: '#4B4D5A' }).setDepth(1);
    }
    this.add.text(124, FLOOR - 6 * TILE - 26, 'tiles', { fontFamily: FONT, fontSize: '12px', color: '#4B4D5A' }).setDepth(1);
    // pit hatch
    gfx.lineStyle(2, INK, 0.3);
    for (var hx = 560; hx < 660; hx += 12) gfx.lineBetween(hx, H, hx + 24, FLOOR + 30);
    gfx.lineStyle(3, SEAL, 1);
    gfx.lineBetween(560, FLOOR, 560, H); gfx.lineBetween(660, FLOOR, 660, H);
    this.add.text(610, FLOOR + 6, 'PIT', { fontFamily: FONT, fontSize: '14px', color: '#CF3A22', fontStyle: 'bold' }).setOrigin(0.5, 0).setDepth(1);

    this.solidGroup = this.physics.add.staticGroup();
    SOLIDS.forEach(function (s) {
      var r = this.add.rectangle(s.x + s.w / 2, s.y + s.h / 2, s.w, s.h, INK).setDepth(2);
      if (!s.floor) {
        // thin one-way platform: paper stripe on top says "you can jump up through me"
        this.add.rectangle(s.x + s.w / 2, s.y + 3, s.w - 8, 2, PAPER).setDepth(3);
      }
      this.physics.add.existing(r, true);
      if (!s.floor) { r.body.checkCollision.down = false; r.body.checkCollision.left = false; r.body.checkCollision.right = false; }
      this.solidGroup.add(r);
    }, this);

    // bed (save point)
    var bg = this.add.graphics().setDepth(2);
    bg.fillStyle(INK, 1); bg.fillRect(BED.x - 26, BED.y - 14, 52, 14);
    bg.fillRect(BED.x - 28, BED.y - 26, 5, 26); bg.fillRect(BED.x + 23, BED.y - 20, 5, 20);
    bg.fillStyle(SEAL, 1); bg.fillRect(BED.x - 20, BED.y - 22, 30, 8);
    bg.fillStyle(PAPER, 1); bg.fillRect(BED.x + 12, BED.y - 22, 8, 8);
    this.add.text(BED.x, BED.y - 38, 'bed', { fontFamily: FONT, fontSize: '12px', color: '#4B4D5A' }).setOrigin(0.5).setDepth(2);
  };

  // Bed drawing, same shape as the test room bed. (x, y) = middle of the bed's feet line.
  Main.prototype.drawBed = function (gfx, x, y) {
    gfx.fillStyle(INK, 1); gfx.fillRect(x - 26, y - 14, 52, 14);
    gfx.fillRect(x - 28, y - 26, 5, 26); gfx.fillRect(x + 23, y - 20, 5, 20);
    gfx.fillStyle(SEAL, 1); gfx.fillRect(x - 20, y - 22, 30, 8);
    gfx.fillStyle(PAPER, 1); gfx.fillRect(x + 12, y - 22, 8, 8);
    this.add.text(x, y - 38, 'bed', { fontFamily: FONT, fontSize: '12px', color: '#4B4D5A' }).setOrigin(0.5).setDepth(2);
  };

  Main.prototype.buildLevel = function () {
    var rows = LVL.rows, w = LVL.w, h = LVL.h;
    var gfx = this.add.graphics().setDepth(0);
    gfx.fillStyle(INK, 0.1);
    for (var x = 14; x < WW; x += 28) for (var y = 14; y < WH; y += 28) gfx.fillCircle(x, y, 1.2);
    this.solidGroup = this.physics.add.staticGroup();
    var self = this;
    function solid(x0, y0, ww, hh, oneWay) {
      var r = self.add.rectangle(x0 + ww / 2, y0 + hh / 2, ww, hh, INK).setDepth(2);
      if (oneWay) self.add.rectangle(x0 + ww / 2, y0 + 3, ww - 8, 2, PAPER).setDepth(3);
      self.physics.add.existing(r, true);
      if (oneWay) { r.body.checkCollision.down = false; r.body.checkCollision.left = false; r.body.checkCollision.right = false; }
      self.solidGroup.add(r);
    }
    // ground: merge tiles into as few boxes as we can (rows first, then equal runs downwards)
    var used = rows.map(function () { return []; });
    for (var r = 0; r < h; r++) for (var c = 0; c < w; c++) {
      if (rows[r].charAt(c) !== '#' || used[r][c]) continue;
      var cw = 1; while (c + cw < w && rows[r].charAt(c + cw) === '#' && !used[r][c + cw]) cw++;
      var ch = 1;
      for (;;) {
        var rr = r + ch; if (rr >= h) break;
        var ok = true;
        for (var k = c; k < c + cw; k++) if (rows[rr].charAt(k) !== '#' || used[rr][k]) { ok = false; break; }
        if (!ok) break; ch++;
      }
      for (var a = r; a < r + ch; a++) for (var b = c; b < c + cw; b++) used[a][b] = true;
      solid(c * LT, r * LT, cw * LT, ch * LT, false);
    }
    // platforms (one-way), spikes, beds, exits, start
    this.spikeRects = []; this.exitRects = []; this.beds = []; this.antSpots = [];
    var sg = this.add.graphics().setDepth(4);
    for (r = 0; r < h; r++) {
      for (c = 0; c < w; c++) {
        var t = rows[r].charAt(c), px = c * LT, py = r * LT;
        if (t === '=') {
          var pw = 1; while (c + pw < w && rows[r].charAt(c + pw) === '=') pw++;
          solid(px, py, pw * LT, 12, true);
          c += pw - 1;
        } else if (t === '^') {
          sg.fillStyle(SEAL, 1); sg.lineStyle(2, INK, 1);
          for (var i = 0; i < 2; i++) {
            var pts = [{ x: px + i * 16 + 1, y: py + LT }, { x: px + i * 16 + 8, y: py + 12 }, { x: px + i * 16 + 15, y: py + LT }];
            sg.fillPoints(pts, true); sg.strokePoints(pts, true);
          }
          this.spikeRects.push(new Phaser.Geom.Rectangle(px + 3, py + 14, LT - 6, LT - 14));
        } else if (t === 'B') {
          var bx = px + LT / 2, by = py + LT;
          this.drawBed(this.add.graphics().setDepth(2), bx, by);
          this.beds.push({ x: bx, y: by });
        } else if (t === 'E') {
          var dg = this.add.graphics().setDepth(2);
          dg.fillStyle(SEAL, 1); dg.lineStyle(3, INK, 1);
          dg.fillRect(px + 3, py - LT + 10, LT - 6, 2 * LT - 10); dg.strokeRect(px + 3, py - LT + 10, LT - 6, 2 * LT - 10);
          dg.fillStyle(INK, 1); dg.fillCircle(px + LT - 10, py + 10, 2.5);
          this.add.text(px + LT / 2, py - LT, 'EXIT', { fontFamily: FONT, fontSize: '12px', color: '#CF3A22', fontStyle: 'bold' }).setOrigin(0.5, 1).setDepth(2);
          var er = new Phaser.Geom.Rectangle(px + 4, py - LT + 10, LT - 8, 2 * LT - 10);
          er.key = c + ',' + r; // "col,row", as the World map stores links
          this.exitRects.push(er);
        } else if (t === 'S' && !this.spawn) {
          this.spawn = { x: px + LT / 2, y: py + LT - 22 };
        } else if (t === 'a') {
          // the ant drops to the first thing it can stand on; no floor below = no ant
          var land = -1;
          for (var yy = r; yy < h; yy++) { var at = rows[yy].charAt(c); if (at === '#' || at === '^') break; if (lvSupport(lvAt(c, yy + 1))) { land = yy; break; } }
          if (land < 0) continue;
          var okCell = function (cc) { var ct = lvAt(cc, land); return ct !== '#' && ct !== '^' && lvSupport(lvAt(cc, land + 1)); };
          var cl = c, cr = c;
          while (okCell(cl - 1)) cl--;
          while (okCell(cr + 1)) cr++;
          this.antSpots.push({ x: px + LT / 2, y: (land + 1) * LT, minX: cl * LT + LT / 2, maxX: cr * LT + LT / 2 });
        }
      }
    }
    if (!this.spawn) {
      // game mode rooms may have no Start: stand at the first bed, else just inside the first exit
      var b0 = this.beds[0], e0 = this.exitRects[0];
      if (b0) this.spawn = { x: b0.x, y: b0.y - 22 };
      else if (e0) { var ec = parseInt(e0.key, 10), er0 = parseInt(e0.key.split(',')[1], 10), dir = ec < w / 2 ? 1 : -1; this.spawn = { x: (ec + dir) * LT + LT / 2, y: er0 * LT + LT - 22 }; }
      else this.spawn = { x: LT * 1.5, y: LT };
    }
    this.respawn = { x: this.spawn.x, y: this.spawn.y };
  };

  Main.prototype.buildHero = function () {
    if (!LVL) { this.spawn = { x: BED.x + 50, y: FLOOR - 24 }; this.beds = [BED]; this.respawn = this.spawn; }
    var z = this.add.zone(this.spawn.x, this.spawn.y, 22, 44);
    this.physics.add.existing(z);
    var b = z.body;
    b.setMaxVelocity(1600, 1600);
    b.setCollideWorldBounds(true);
    this.hero = z;
    this.heroVis = this.add.sprite(z.x, z.y + 22, 'hero').setOrigin(0.5, 1).setDepth(10);
    this.slashGfx = [];
    this.physics.add.collider(z, this.solidGroup);
    this.facing = 1;
    this.lastGround = 0; this.bufferT = -9; this.jumping = false; this.cut = false;
    this.attackReady = 0; this.attackStart = -9; this.attackDir = 'fwd'; this.swingHit = null;
    this.stunUntil = 0; this.invUntil = 0;
    this.healing = false; this.healStart = 0; this.healAir = false;
    this.resting = false; this.restUntil = 0; this.restPending = -1; this.lastHurtAt = -9;
    this.lastSafe = { x: z.x, y: z.y };
    this.healRing = this.add.graphics().setDepth(11);
    this.zz = this.add.text(0, 0, 'Zz', { fontFamily: FONT, fontSize: '20px', color: '#4B4D5A', fontStyle: 'bold' }).setDepth(12).setVisible(false);
    this.restPrompt = this.add.text(this.beds.length ? this.beds[0].x : 0, this.beds.length ? this.beds[0].y - 58 : 0, 'Up: Rest', { fontFamily: FONT, fontSize: '14px', color: '#1B1D2A', fontStyle: 'bold', backgroundColor: '#F4EFDF', padding: { x: 6, y: 3 } }).setOrigin(0.5).setDepth(12).setVisible(false);
    this.wasGround = true;
  };

  Main.prototype.buildAnts = function () {
    this.ants = [];
    (LVL ? this.antSpots : ANT_SPOTS).forEach(function (s, i) {
      if (s.y == null) s.y = FLOOR;
      var z = this.add.zone(s.x, s.y - 10, 30, 20);
      this.physics.add.existing(z);
      z.body.setMaxVelocity(1000, 1000);
      z.body.setGravityY(BASE_G);
      this.physics.add.collider(z, this.solidGroup);
      var vis = this.add.sprite(z.x, z.y + 10, 'ant').setOrigin(0.5, 1).setDepth(9);
      var mark = this.add.text(z.x, z.y - 26, '!', { fontFamily: FONT, fontSize: '30px', color: '#CF3A22', fontStyle: 'bold' }).setOrigin(0.5, 1).setDepth(12).setVisible(false);
      this.ants.push({ id: i, zone: z, vis: vis, mark: mark, spot: s, hp: TU.antHP, alive: true, state: 'patrol', dir: i === 0 ? -1 : 1,
        stateEnd: 0, nextTell: 0, respawnAt: 0, flashUntil: 0 });
    }, this);
  };

  Main.prototype.buildHud = function () {
    this.hpGfx = [];
    for (var i = 0; i < this.maxHp; i++) this.hpGfx.push(this.add.graphics().setDepth(100).setScrollFactor(0));
    this.barGfx = this.add.graphics().setDepth(100).setScrollFactor(0);
    this.barLabel = this.add.text(W - 20, 60, 'Aoe meter', { fontFamily: FONT, fontSize: '14px', color: '#1B1D2A', fontStyle: 'bold' }).setOrigin(1, 0).setDepth(100).setScrollFactor(0);
    this.barCount = this.add.text(W - 20, 346, '', { fontFamily: FONT, fontSize: '13px', color: '#4B4D5A' }).setOrigin(1, 0).setDepth(100).setScrollFactor(0);
    this.paintHud();
  };

  Main.prototype.paintHud = function () {
    for (var i = 0; i < this.hpGfx.length; i++) {
      var g = this.hpGfx[i], full = i < this.hp, cx = 28 + i * 30, cy = 28;
      g.clear();
      g.fillStyle(full ? SEAL : PAPER, 1);
      g.lineStyle(3, INK, 1);
      var pts = [{ x: cx, y: cy - 12 }, { x: cx + 12, y: cy }, { x: cx, y: cy + 12 }, { x: cx - 12, y: cy }];
      g.fillPoints(pts, true); g.strokePoints(pts, true);
    }
    var bx = W - 44, by = 84, bw = 24, bh = 256;
    var frac = Math.min(1, this.silk / TU.hitsToFill), full2 = this.silk >= TU.hitsToFill;
    this.barGfx.clear();
    this.barGfx.fillStyle(PAPER, 1); this.barGfx.fillRect(bx, by, bw, bh);
    this.barGfx.fillStyle(full2 ? SEAL : INK, 1); this.barGfx.fillRect(bx, by + bh * (1 - frac), bw, bh * frac);
    this.barGfx.lineStyle(3, INK, 1); this.barGfx.strokeRect(bx, by, bw, bh);
    // notches, one per hit
    this.barGfx.lineStyle(1, INK, 0.5);
    for (var n = 1; n < TU.hitsToFill; n++) { var ny = by + bh * (1 - n / TU.hitsToFill); this.barGfx.lineBetween(bx, ny, bx + 8, ny); }
    this.barCount.setText(full2 ? 'Full. Hold Heal' : Math.min(this.silk, TU.hitsToFill) + ' / ' + TU.hitsToFill);
  };

  Main.prototype.hint = function (txt) {
    this.hintText.setText(txt).setAlpha(1);
    this.tweens.killTweensOf(this.hintText);
    this.tweens.add({ targets: this.hintText, alpha: 0, delay: 900, duration: 400 });
  };

  // ---------- juice ----------
  Main.prototype.burst = function (x, y, n, color, speed) {
    for (var i = 0; i < n; i++) {
      var r = this.add.rectangle(x, y, 5, 5, color).setDepth(30);
      var a = Math.random() * Math.PI * 2, d = (0.4 + Math.random() * 0.6) * speed;
      this.tweens.add({ targets: r, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d - 10, alpha: 0, angle: 200, duration: 320 + Math.random() * 160, onComplete: function () { r.destroy(); } });
    }
  };
  Main.prototype.flashSprite = function (spr, ms) {
    spr.setTintFill(WHITE);
    this.time.delayedCall(ms, function () { if (spr.active) spr.clearTint(); });
  };
  Main.prototype.shake = function (mult) {
    if (TU.screenShake > 0) this.cameras.main.shake(130, TU.screenShake * 0.0012 * (mult || 1));
  };
  Main.prototype.hitPause = function (mult) {
    var s = TU.hitPause * (mult || 1) / 1000;
    if (s > 0) { this.freeze = s; this.physics.world.pause(); }
  };

  // ---------- hero actions ----------
  Main.prototype.heroDamage = function (fromX, amount) {
    var t = this.t;
    this.hp = Math.max(0, this.hp - amount);
    this.stats.timesHurt++;
    this.invUntil = t + TU.invincibility;
    var b = this.hero.body;
    var wasHealing = this.healing;
    this.lastHurtAt = t; this.restPending = -1;
    if (this.resting) { this.resting = false; this.zz.setVisible(false); }
    if (wasHealing && TU.healInterruptible) { this.healing = false; this.healAir = false; this.stats.healCancels++; this.healRing.clear(); }
    if (!(wasHealing && !TU.healInterruptible)) {
      this.stunUntil = t + 0.28;
      var dir = this.hero.x < fromX ? -1 : 1;
      if (TU.heroKnockback > 0) { b.setVelocity(dir * TU.heroKnockback * 70, -(150 + TU.heroKnockback * 12)); }
      else b.setVelocityX(0);
    }
    this.flashSprite(this.heroVis, 90);
    this.cameras.main.flash(110, 207, 58, 34);
    this.shake(1.3);
    this.hitPause(0.8);
    this.burst(this.hero.x, this.hero.y - 6, 8, SEAL, 70);
    GSAudio.play('hurt');
    this.paintHud();
    if (this.hp <= 0) this.die();
  };

  Main.prototype.die = function () {
    if (this.dead) return;
    this.dead = true;
    this.stats.deaths++;
    if (LVL) this.levelDeaths++;
    this.healing = false; this.healAir = false; this.healRing.clear();
    this.resting = false; this.zz.setVisible(false);
    var self = this;
    this.hero.body.setVelocity(0, 0);
    this.hero.body.enable = false;
    this.cameras.main.fadeEffect.reset();
    this.cameras.main.fadeOut(380, 27, 29, 42);
    this.time.delayedCall(520, function () {
      self.hp = self.maxHp;
      if (GAME && self.respawnElsewhere()) return; // the saved bed is in another room
      if (GAME) self.respawn = self.gameRespawnPoint();
      self.placeHero(self.respawn.x, self.respawn.y);
      self.ants.forEach(function (a) { self.resetAnt(a); });
      self.invUntil = self.t + 1;
      self.dead = false;
      self.hero.body.enable = true;
      self.cameras.main.fadeEffect.reset();
      self.cameras.main.fadeIn(320, 27, 29, 42);
      self.paintHud();
    });
  };

  Main.prototype.placeHero = function (x, y) {
    this.hero.setPosition(x, y);
    this.hero.body.reset(x, y);
    this.hero.body.setVelocity(0, 0);
    this.lastSafe = { x: x, y: y };
    this.jumping = false; this.healing = false; this.healAir = false; this.resting = false; this.restPending = -1;
    if (this.zz) this.zz.setVisible(false);
  };

  Main.prototype.fellInPit = function () {
    this.stats.falls++;
    GSAudio.play('pit');
    this.hp = Math.max(0, this.hp - 1);
    this.paintHud();
    this.cameras.main.flash(120, 207, 58, 34);
    if (this.hp <= 0) { this.die(); return; }
    this.placeHero(this.lastSafe.x, this.lastSafe.y);
    this.invUntil = this.t + 1;
    this.stunUntil = this.t + 0.2;
  };

  Main.prototype.slash = function (dir) {
    var h = this.hero, f = this.facing, g = this.add.graphics().setDepth(20);
    var cx = h.x + (dir === 'fwd' ? f * 10 : 0), cy = h.y - (dir === 'up' ? 12 : dir === 'down' ? -12 : 6);
    var a0, a1;
    if (dir === 'up') { a0 = 200; a1 = 340; }
    else if (dir === 'down') { a0 = 20; a1 = 160; }
    else if (f === 1) { a0 = -65; a1 = 65; }
    else { a0 = 115; a1 = 245; }
    g.lineStyle(8, INK, 0.95); g.beginPath(); g.arc(cx, cy, 44, Phaser.Math.DegToRad(a0), Phaser.Math.DegToRad(a1)); g.strokePath();
    g.lineStyle(3, PAPER, 1); g.beginPath(); g.arc(cx, cy, 44, Phaser.Math.DegToRad(a0 + 6), Phaser.Math.DegToRad(a1 - 6)); g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 150, onComplete: function () { g.destroy(); } });
  };

  Main.prototype.slashBox = function () {
    var h = this.hero, f = this.facing;
    if (this.attackDir === 'up') return new Phaser.Geom.Rectangle(h.x - 22, h.y - 22 - 56, 44, 60);
    if (this.attackDir === 'down') return new Phaser.Geom.Rectangle(h.x - 22, h.y + 14, 44, 60);
    var x0 = f === 1 ? h.x + 4 : h.x - 4 - 56;
    return new Phaser.Geom.Rectangle(x0, h.y - 26, 56, 40);
  };

  Main.prototype.antRect = function (a) {
    return new Phaser.Geom.Rectangle(a.zone.x - 15, a.zone.y - 10, 30, 20);
  };

  Main.prototype.hitAnt = function (a) {
    var t = this.t;
    a.hp--;
    this.stats.hitsLanded++;
    this.silk = Math.min(TU.hitsToFill, this.silk + 1);
    var dir = a.zone.x >= this.hero.x ? 1 : -1;
    if (this.attackDir === 'up' || this.attackDir === 'down') dir = 0;
    a.zone.body.setVelocityX(dir * TU.enemyKnockback * 70);
    if (TU.enemyKnockback > 0) a.zone.body.setVelocityY(-60 - TU.enemyKnockback * 8);
    if (a.state === 'tell') { a.mark.setVisible(false); }
    a.state = 'knock'; a.stateEnd = t + 0.25;
    this.flashSprite(a.vis, 90);
    this.hitPause(1); this.shake(1);
    this.burst(a.zone.x, a.zone.y - 4, 7, INK, 60);
    if (a.hp <= 0) {
      a.alive = false; a.respawnAt = t + 5;
      this.stats.antsKilled++;
      a.zone.body.enable = false;
      a.vis.setVisible(false); a.mark.setVisible(false);
      this.burst(a.zone.x, a.zone.y - 4, 16, INK, 110);
      GSAudio.play('kill');
    } else GSAudio.play('hit');
    this.paintHud();
    // pogo: a down-slash that connects bounces the hero up (once per slash) and frees the next down-slash
    if (this.attackDir === 'down' && !this.swingPogo) {
      this.swingPogo = true;
      this.hero.body.setVelocityY(-Math.sqrt(2 * BASE_G * TU.floatiness * TU.pogoBounce * JT));
      this.jumping = false; this.cut = true;
      this.attackReady = Math.min(this.attackReady, t + 0.08);
      this.stats.pogos = (this.stats.pogos || 0) + 1;
    }
  };

  Main.prototype.resetAnt = function (a) {
    a.hp = TU.antHP; a.alive = true; a.state = 'patrol'; a.nextTell = this.t + 0.5;
    a.zone.body.enable = true;
    a.zone.setPosition(a.spot.x, a.spot.y - 10);
    a.zone.body.reset(a.spot.x, a.spot.y - 10);
    a.vis.setVisible(true).setScale(1, 1).clearTint();
    a.mark.setVisible(false);
  };

  // ---------- level mode helpers ----------
  // Remember where the hero stood safely: both feet on ground or platform, no spikes next to him.
  Main.prototype.levelSafe = function () {
    var h = this.hero, fr = Math.round((h.y + 22) / LT);
    if (Math.abs((h.y + 22) - fr * LT) > 6) return;
    var cL = Math.floor((h.x - 11) / LT), cR = Math.floor((h.x + 11) / LT), cc = Math.floor(h.x / LT);
    if (!lvSupport(lvAt(cL, fr)) || !lvSupport(lvAt(cR, fr))) return;
    for (var k = cc - 1; k <= cc + 1; k++) if (lvAt(k, fr - 1) === '^') return;
    this.lastSafe = { x: h.x, y: h.y };
  };

  Main.prototype.levelTouches = function () {
    var h = this.hero, hr = new Phaser.Geom.Rectangle(h.x - 11, h.y - 22, 22, 44);
    if (!this.spikeLock) {
      for (var i = 0; i < this.spikeRects.length; i++) {
        if (Phaser.Geom.Intersects.RectangleToRectangle(hr, this.spikeRects[i])) { this.hitSpikes(this.spikeRects[i].centerX); return; }
      }
    }
    var touched = null;
    for (var j = 0; j < this.exitRects.length; j++) {
      if (Phaser.Geom.Intersects.RectangleToRectangle(hr, this.exitRects[j])) { touched = this.exitRects[j].key; break; }
    }
    if (!GAME) { if (touched) this.levelComplete(); return; }
    // game mode: the door he arrived through (or an unlinked one) is ignored until he steps off it
    if (this.ignoreExit && touched !== this.ignoreExit) this.ignoreExit = null;
    if (touched && touched !== this.ignoreExit) this.gameDoor(touched);
  };

  // Spikes: lose 1 health, a short knockback, then back to the last safe ground.
  Main.prototype.hitSpikes = function (fromX) {
    var self = this;
    this.stats.spikes = (this.stats.spikes || 0) + 1;
    this.hp = Math.max(0, this.hp - 1);
    this.healing = false; this.healAir = false; this.healRing.clear();
    this.resting = false; this.restPending = -1; this.zz.setVisible(false);
    this.lastHurtAt = this.t;
    this.paintHud();
    this.cameras.main.flash(120, 207, 58, 34);
    this.shake(1.3);
    this.flashSprite(this.heroVis, 90);
    GSAudio.play('hurt');
    if (this.hp <= 0) { this.die(); return; }
    this.spikeLock = true;
    this.stunUntil = this.t + 0.3;
    this.hero.body.setVelocity(this.hero.x < fromX ? -160 : 160, -260);
    var token = this.spikeToken = (this.spikeToken || 0) + 1;
    this.time.delayedCall(260, function () {
      if (self.spikeToken !== token) return;
      self.spikeLock = false;
      if (self.dead || self.complete) return;
      self.placeHero(self.lastSafe.x, self.lastSafe.y);
      self.invUntil = self.t + 1;
      self.stunUntil = self.t + 0.2;
    });
  };

  Main.prototype.levelComplete = function () {
    if (this.complete) return;
    this.complete = true;
    this.running = false;
    this.hero.body.setVelocity(0, 0);
    this.physics.world.pause();
    GSAudio.play('heal');
    var secs = Math.max(0, this.t - this.levelT0), m = Math.floor(secs / 60), sec = Math.floor(secs % 60);
    var d = this.levelDeaths;
    el('lv-done-stats').textContent = 'Time: ' + m + ':' + (sec < 10 ? '0' : '') + sec + '. Deaths: ' + d + '.';
    el('lv-done').hidden = false;
  };

  Main.prototype.restartLevel = function () {
    var self = this;
    el('lv-done').hidden = true;
    this.spikeToken = (this.spikeToken || 0) + 1; this.spikeLock = false;
    this.hp = this.maxHp; this.silk = 0;
    this.respawn = { x: this.spawn.x, y: this.spawn.y };
    this.placeHero(this.spawn.x, this.spawn.y);
    this.ants.forEach(function (a) { self.resetAnt(a); });
    this.levelT0 = this.t; this.levelDeaths = 0;
    this.invUntil = this.t + 0.5;
    this.complete = false;
    this.paintHud();
    this.cameras.main.centerOn(this.spawn.x, this.spawn.y);
    this.running = true;
  };

  // ---------- game mode (E1): rooms, doors, beds that save ----------
  // data: {start:true} at the Start tile, {exit:key} one tile inside that door, {bed:{x,y}} at a bed;
  // plus run (play at once), lie (seconds lying down), hp/silk (carried from the last room), fade.
  Main.prototype.setupGame = function (data) {
    var h, x = this.spawn.x, y = this.spawn.y, face = 1;
    SCENE = this;
    document.title = GAME.title;
    if (data.exit) {
      var inn = GS_WORLD.inward(LVL, data.exit);
      if (inn) { x = inn.c * LT + LT / 2; y = inn.r * LT + LT - 22; face = inn.dir; }
      this.ignoreExit = data.exit;
    } else if (data.bed) { x = data.bed.x; y = data.bed.y - 22; }
    this.placeHero(x, y);
    this.facing = face;
    this.respawn = this.gameRespawnPoint();
    if (data.hp != null) this.hp = Math.max(1, Math.min(this.maxHp, data.hp));
    if (data.silk != null) this.silk = data.silk;
    if (data.lie > 0) this.lyingUntil = data.lie;
    this.paintHud();
    h = this.hero;
    this.cameras.main.centerOn(h.x, h.y);
    this.syncVisuals();
    if (data.fade) this.cameras.main.fadeIn(260, 27, 29, 42);
    this.running = !!data.run && !paused;
    gameStats.room = LVL.uid;
  };

  Main.prototype.gameDoor = function (key) {
    var to = null;
    for (var i = 0; i < GAME.links.length; i++) {
      var l = GAME.links[i];
      if (!l || !l.a || !l.b) continue;
      if (l.a.room === LVL.uid && l.a.exit === key) to = l.b;
      else if (l.b.room === LVL.uid && l.b.exit === key) to = l.a;
      if (to) break;
    }
    if (!to || !GAME.rooms[to.room]) { this.ignoreExit = key; toast("This door doesn't lead anywhere yet"); return; }
    if (this.transit) return;
    this.transit = true;
    var self = this, carry = { exit: to.exit, hp: this.hp, silk: this.silk, run: true, fade: true };
    this.hero.body.setVelocity(0, 0);
    this.running = false;
    this.cameras.main.fadeOut(220, 27, 29, 42);
    this.time.delayedCall(240, function () { gameStats.doors++; goRoom(to.room, carry); });
  };

  // Bed saves: {room, bed} on this device. Only writes when the place changes.
  Main.prototype.saveAt = function (bed) {
    var s = readSave();
    if (s && s.room === LVL.uid && Math.abs(s.bed.x - bed.x) < 1 && Math.abs(s.bed.y - bed.y) < 1) return;
    try {
      localStorage.setItem(GAME.saveKey, JSON.stringify({ room: LVL.uid, bed: { x: bed.x, y: bed.y }, ts: new Date().toISOString() }));
      this.hint('Game saved');
    } catch (e) { toast("This device won't keep the save (storage is full or private browsing)."); }
  };

  // Where death sends him in this room: the saved bed if it is here, else the room's own start spot.
  Main.prototype.gameRespawnPoint = function () {
    var s = readSave();
    if (s && s.room === LVL.uid) return { x: s.bed.x, y: s.bed.y - 22 };
    return { x: this.spawn.x, y: this.spawn.y };
  };

  // Death or "Restart from last bed": the saved bed, else the start room. Returns true when that means another room.
  Main.prototype.respawnElsewhere = function (extra) {
    var s = readSave(), data = Object.assign({ run: true, fade: true }, extra || {});
    if (s && GAME.rooms[s.room]) {
      if (s.room === LVL.uid) return false;
      goRoom(s.room, Object.assign(data, { bed: s.bed }));
      return true;
    }
    if (GAME.homeUid === LVL.uid) return false;
    goRoom(GAME.homeUid, Object.assign(data, { start: true }));
    return true;
  };

  Main.prototype.restartFromBed = function () {
    this.hp = this.maxHp; this.dead = false; this.hero.body.enable = true;
    if (this.respawnElsewhere()) return;
    this.respawn = this.gameRespawnPoint();
    this.placeHero(this.respawn.x, this.respawn.y);
    var self = this;
    this.ants.forEach(function (a) { self.resetAnt(a); });
    this.invUntil = this.t + 1;
    this.paintHud();
    this.cameras.main.centerOn(this.hero.x, this.hero.y);
  };

  // ---------- update ----------
  Main.prototype.update = function (time, delta) {
    try { this.step(Math.min(delta, 50) / 1000, delta / 1000); }
    catch (e) { console.error(e); showError(e.message); this.running = false; this.physics.world.pause(); }
  };

  Main.prototype.step = function (dt, rawDt) {
    var portrait = window.matchMedia('(orientation: portrait)').matches;
    if (!this.running || portrait) { this.physics.world.pause(); this.syncVisuals(); return; }
    if (this.freeze > 0) {
      this.freeze -= rawDt;
      if (this.freeze <= 0) { this.freeze = 0; this.physics.world.resume(); }
      this.syncVisuals();
      return;
    }
    this.physics.world.resume();
    this.t += dt;
    var t = this.t, c = GSControls.poll(), p = this.prev;
    var pressed = function (k) { return c[k] && !p[k]; };
    var h = this.hero, b = h.body;

    if (!this.dead) {
      var onGround = b.blocked.down || b.touching.down;
      if (onGround && b.velocity.y >= 0) {
        if (!this.wasGround && b.velocity.y >= 0) GSAudio.play('land');
        this.lastGround = t; this.jumping = false;
        if (LVL) this.levelSafe();
        else for (var si = 0; si < SOLIDS.length; si++) {
          var s = SOLIDS[si];
          if (h.x > s.x + 24 && h.x < s.x + s.w - 24 && Math.abs((h.y + 22) - s.y) < 6) { this.lastSafe = { x: h.x, y: h.y }; break; }
        }
      }
      this.wasGround = onGround;
      var lying = t < this.lyingUntil;
      var control = t >= this.stunUntil && !this.healing && !this.resting && !lying;
      var floaty = TU.floatiness;

      // gravity: a little heavier on the way down so landings feel snappy
      b.setGravityY(BASE_G * floaty * (b.velocity.y > 0 ? 1.4 : 1));
      if (this.healing && this.healAir) { b.setGravityY(0); b.setVelocityY(0); }
      if (b.velocity.y > 900) b.setVelocityY(900);

      // horizontal
      var dir = (c.right ? 1 : 0) - (c.left ? 1 : 0);
      if (this.healing || this.resting || lying) { b.setVelocityX(0); }
      else if (t < this.stunUntil) { if (onGround) b.setVelocityX(b.velocity.x * (1 - Math.min(1, 6 * dt))); }
      else {
        var air = onGround ? 1 : TU.airControl / 100;
        var vx = b.velocity.x;
        if (dir !== 0 && !lying) {
          var target = dir * TU.runSpeed, acc = 4200 * air * dt;
          vx = vx < target ? Math.min(target, vx + acc) : Math.max(target, vx - acc);
          this.facing = dir;
        } else {
          var fr = 3600 * air * dt;
          vx = vx > 0 ? Math.max(0, vx - fr) : Math.min(0, vx + fr);
        }
        b.setVelocityX(vx);
      }

      // jump: buffer + coyote + variable height
      if (pressed('jump')) this.bufferT = t;
      var justJumped = false;
      if (control && t - this.bufferT <= BUFFER && t - this.lastGround <= COYOTE) {
        var v = Math.sqrt(2 * BASE_G * floaty * TU.jumpHeight * JT);
        b.setVelocityY(-v);
        this.jumping = true; this.cut = false; this.jumpStartY = h.y; this.lastJumpRise = 0; this.lastGround = -9; this.bufferT = -9; justJumped = true;
        this.stats.jumps++;
        GSAudio.play('jump');
      }
      if (this.jumping && !this.cut && !c.jump && b.velocity.y < 0 && !justJumped) {
        b.setVelocityY(b.velocity.y * JUMP_CUT); this.cut = true;
      }

      if (this.jumping && this.jumpStartY != null) this.lastJumpRise = Math.max(this.lastJumpRise || 0, this.jumpStartY - h.y);

      // attack
      if (pressed('attack') && control && t >= this.attackReady) {
        this.attackReady = t + TU.attackCooldown;
        this.attackStart = t;
        this.attackDir = c.up ? 'up' : (c.down && !onGround ? 'down' : 'fwd');
        this.swingHit = {}; this.swingPogo = false;
        this.stats.slashes++;
        this.slash(this.attackDir);
        GSAudio.play('slash');
      }
      if (t - this.attackStart < 0.13 && this.swingHit) {
        var box = this.slashBox();
        for (var ai = 0; ai < this.ants.length; ai++) {
          var a = this.ants[ai];
          if (!a.alive || this.swingHit[a.id]) continue;
          if (Phaser.Geom.Intersects.RectangleToRectangle(box, this.antRect(a))) { this.swingHit[a.id] = true; this.hitAnt(a); }
        }
      }

      // heal
      if (this.healing) {
        if (!c.heal || (!onGround && !this.healAir)) { this.healing = false; this.healAir = false; this.healRing.clear(); }
        else {
          var prog = TU.healTime <= 0 ? 1 : (t - this.healStart) / TU.healTime;
          this.healRing.clear();
          this.healRing.lineStyle(5, SEAL, 1); this.healRing.beginPath();
          this.healRing.arc(h.x, h.y - 62, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, prog)); this.healRing.strokePath();
          if (prog >= 1) {
            this.healing = false; this.healAir = false; this.healRing.clear();
            this.hp = Math.min(this.maxHp, this.hp + TU.healAmount);
            this.silk = 0; this.stats.heals++;
            this.burst(h.x, h.y - 10, 14, SEAL, 80);
            GSAudio.play('heal');
            this.paintHud();
          }
        }
      } else if (pressed('heal') && control) {
        if (this.silk < TU.hitsToFill) this.hint('Fill the Aoe meter first');
        else if (this.hp >= this.maxHp) this.hint('Health is already full');
        else if (!onGround && !TU.healInAir) this.hint('Heal on the ground');
        else { this.healing = true; this.healAir = !onGround; this.healStart = t; GSAudio.play('healStart'); b.setVelocityX(0); if (this.healAir) b.setVelocityY(0); }
      }
      if (this.healing && TU.healTime <= 0) { /* instant: handled next frame via prog>=1 */ }

      // bed rest (Up at the bed, no attack). Waits a moment so Up + Attack still up-slashes.
      var bed = null;
      for (var bi = 0; bi < this.beds.length; bi++) {
        var bd = this.beds[bi];
        if (Math.abs(h.x - bd.x) <= 34 && (!LVL || Math.abs((h.y + 22) - bd.y) < 8)) { bed = bd; break; }
      }
      if (LVL && bed && onGround) this.respawn = { x: bed.x, y: bed.y - 22 }; // touching a bed sets the respawn point
      if (GAME && bed && onGround) this.saveAt(bed);
      var atBed = onGround && !this.healing && !!bed;
      if (bed && LVL) this.restPrompt.setPosition(bed.x, bed.y - 58);
      var canRest = atBed && !this.resting && t - this.lastHurtAt >= 1;
      this.restPrompt.setVisible(canRest);
      if (this.resting) {
        this.zz.setPosition(h.x + 14, h.y - 34 - 4 * Math.sin(t * 5)).setVisible(true);
        if (t >= this.restUntil) {
          this.resting = false; this.zz.setVisible(false);
          this.hp = this.maxHp;
          this.burst(h.x, h.y - 10, 10, SEAL, 60);
          GSAudio.play('heal');
          this.paintHud();
        }
      } else if (this.restPending >= 0) {
        if (!canRest || c.attack || pressed('attack')) this.restPending = -1;
        else if (t - this.restPending >= 0.1) {
          this.restPending = -1; this.resting = true; this.restUntil = t + 1;
          this.stats.rests++; b.setVelocityX(0); GSAudio.play('healStart');
        }
      } else if (pressed('up') && canRest && !c.attack && control) this.restPending = t;

      // pit
      if (h.y - 22 > WH + 40) this.fellInPit();
      if (LVL && !this.dead) this.levelTouches();
    }

    this.updateAnts(dt);

    // contact damage
    if (!this.dead && t >= this.invUntil) {
      var hr = new Phaser.Geom.Rectangle(h.x - 11, h.y - 22, 22, 44);
      for (var k = 0; k < this.ants.length; k++) {
        var an = this.ants[k];
        if (an.alive && Phaser.Geom.Intersects.RectangleToRectangle(hr, this.antRect(an))) { this.heroDamage(an.zone.x, 1); break; }
      }
    }

    this.prev = c;
    this.syncVisuals();
  };

  Main.prototype.updateAnts = function (dt) {
    var t = this.t, h = this.hero;
    for (var i = 0; i < this.ants.length; i++) {
      var a = this.ants[i], z = a.zone, b = z.body;
      if (!a.alive) { if (t >= a.respawnAt) this.resetAnt(a); continue; }
      var dx = h.x - z.x, dy = h.y - z.y;
      if (a.state === 'patrol') {
        b.setVelocityX(a.dir * TU.antSpeed);
        if (z.x <= a.spot.minX) a.dir = 1;
        if (z.x >= a.spot.maxX) a.dir = -1;
        if (!this.dead && t >= a.nextTell && Math.abs(dx) < 170 && Math.abs(dy) < 70) {
          a.state = 'tell'; a.stateEnd = t + TU.antTell; a.dir = dx >= 0 ? 1 : -1;
          b.setVelocityX(0); a.mark.setVisible(true);
          GSAudio.play('tell');
        }
      } else if (a.state === 'tell') {
        b.setVelocityX(0);
        if (t >= a.stateEnd) {
          a.state = 'lunge'; a.stateEnd = t + 0.35; a.dir = dx >= 0 ? 1 : -1;
          a.mark.setVisible(false);
          b.setVelocityX(a.dir * Math.max(300, TU.antSpeed * 3.5));
        }
      } else if (a.state === 'lunge') {
        if (z.x <= a.spot.minX - LANE_PAD || z.x >= a.spot.maxX + LANE_PAD) b.setVelocityX(0);
        if (t >= a.stateEnd) { a.state = 'recover'; a.stateEnd = t + 0.7; b.setVelocityX(0); }
      } else if (a.state === 'recover') {
        b.setVelocityX(b.velocity.x * 0.8);
        if (t >= a.stateEnd) { a.state = 'patrol'; a.nextTell = t + 0.5; }
      } else if (a.state === 'knock') {
        b.setVelocityX(b.velocity.x * (1 - Math.min(1, 5 * dt)));
        if (t >= a.stateEnd) { a.state = 'patrol'; a.nextTell = t + 0.6; }
      }
      // stay inside the patrol lane so ants never walk into the pit
      if (z.x < 20) { z.x = 20; b.setVelocityX(0); }
      var maxLane = a.spot.maxX + LANE_CLAMP;
      if (z.x > maxLane && (LVL || a.state !== 'patrol')) { b.reset(maxLane, z.y); b.setVelocityX(0); }
      if (z.x < a.spot.minX - LANE_CLAMP && (LVL || a.state !== 'patrol')) { b.reset(a.spot.minX - LANE_CLAMP, z.y); b.setVelocityX(0); }
    }
  };

  Main.prototype.syncVisuals = function () {
    var h = this.hero, t = this.t;
    this.heroVis.setPosition(h.x, h.y + 22);
    this.heroVis.setFlipX(this.facing < 0);
    // squash when landing / stretch when rising
    var vy = h.body.velocity.y;
    this.heroVis.setScale(this.healing ? 1.06 : 1 - Math.min(0.12, Math.abs(vy) / 9000), this.healing ? 0.92 : 1 + Math.min(0.12, Math.abs(vy) / 9000));
    // blink while safe after a hit
    var inv = t < this.invUntil;
    this.heroVis.setAlpha(this.resting ? 0.55 : inv ? (Math.floor(t * 12) % 2 ? 0.35 : 1) : 1);
    // opening: the hero lies on the ground, then stands up
    var lying = t < this.lyingUntil;
    if (lying) {
      this.heroVis.setAngle(this.facing < 0 ? 90 : -90).setScale(1, 1).setPosition(h.x, h.y + 22 - 18);
      this.zz.setPosition(h.x + 16, h.y - 10 - 4 * Math.sin(t * 4)).setVisible(true);
    } else if (this.wasLying) {
      this.heroVis.setAngle(0); this.zz.setVisible(false);
    }
    this.wasLying = lying;
    if (this.healing) this.healRing.setPosition(0, 0);
    for (var i = 0; i < this.ants.length; i++) {
      var a = this.ants[i];
      if (!a.alive) continue;
      var z = a.zone;
      a.vis.setPosition(z.x, z.y + 10);
      a.vis.setFlipX(a.dir < 0);
      if (a.state === 'tell') {
        // crouch and flash: the readable warning
        a.vis.setScale(1.18, 0.62);
        var on = Math.floor(t * 14) % 2 === 0;
        if (on) a.vis.setTintFill(SEAL); else a.vis.clearTint();
        a.mark.setPosition(z.x, z.y - 22).setVisible(true).setScale(1 + 0.15 * Math.sin(t * 30));
      } else if (a.vis.scaleY !== 1) { a.vis.setScale(1, 1); a.vis.clearTint(); }
    }
  };

  Main.prototype.exposeTestHooks = function () {
    var self = this;
    window.__gs = {
      scene: this,
      tuning: TU,
      state: function () {
        var h = self.hero;
        return {
          started: self.running, health: self.hp, maxHealth: self.maxHp, healthShapes: self.hpGfx.length,
          silk: self.silk, silkFull: self.silk >= TU.hitsToFill, silkMax: TU.hitsToFill,
          x: h.x, y: h.y, vx: h.body.velocity.x, vy: h.body.velocity.y, onGround: !!(h.body.blocked.down || h.body.touching.down),
          healing: self.healing, healAir: self.healAir, resting: self.resting, restPrompt: self.restPrompt.visible, dead: self.dead, stats: Object.assign({}, self.stats),
          touchVisible: GSControls.touchVisible(), source: GSControls.source(),
          ants: self.ants.map(function (a) { return { hp: a.hp, alive: a.alive, state: a.state, x: a.zone.x }; }),
          platforms: LVL ? [] : SOLIDS.filter(function (s) { return !s.floor; }),
          level: LVL ? { name: LVL.name, uid: LVL.uid, w: LVL.w, h: LVL.h, complete: !!self.complete, deaths: self.levelDeaths, time: self.t - self.levelT0, beds: self.beds.length, ants: self.ants.length, respawn: self.respawn, camX: self.cameras.main.scrollX } : null,
          game: GAME ? { room: LVL ? LVL.uid : '', roomName: LVL ? LVL.name : '', lying: self.t < self.lyingUntil, facing: self.facing,
            title: !el('title').hidden, paused: paused, save: readSave(), toast: el('toast').hidden ? '' : el('toast').textContent,
            doors: gameStats.doors, transit: !!self.transit, ignoreExit: self.ignoreExit, test: GAME.test, version: GAME.version } : null,
          hurtBlink: self.t < self.invUntil, lastJumpRise: self.lastJumpRise || 0, t: self.t, fps: window.__gsGame ? window.__gsGame.loop.actualFps : 0
        };
      },
      // test helpers only: put the hero somewhere, or ask an ant to come to the hero
      teleport: function (x, y) { self.placeHero(x, y); },
      setSilk: function (n) { self.silk = n; self.paintHud(); },
      setHealth: function (n) { self.hp = n; self.paintHud(); },
      moveAnt: function (i, x) { var a = self.ants[i]; a.zone.setPosition(x, a.spot.y - 10); a.zone.body.reset(x, a.spot.y - 10); }
    };
  };

  // ---------- boot ----------
  function boot() {
  if (window.GSLevel && window.GSLevel.error) {
    el('lv-err-msg').textContent = window.GSLevel.error;
    el('lv-err').hidden = false;
    return;
  }
  if (IS_GAME) {
    GAME = window.GSGame;
    if (!GAME || GAME.error) {
      el('lv-err-title').textContent = "The game can't open";
      el('lv-err-msg').textContent = GAME ? GAME.error : 'There is no game to play.';
      var bb = el('lv-err-back');
      if (bb) { bb.textContent = 'Back to Build & Play'; bb.hidden = !GAME || !GAME.test || !!window.GS_PLAYER; }
      el('btn-back').hidden = true; el('btn-done').hidden = true;
      el('lv-err').hidden = false;
      return;
    }
    TU = GS_TUNING.clean(GAME.tuning, 0);
    window.__gsTuning = TU;
    setupGameUI();
    if (GAME.roomParam) {
      setRoom(GAME.rooms[GAME.roomParam]);
      INIT_DATA = { start: true };
      el('start').querySelector('h1').textContent = GAME.rooms[GAME.roomParam].name;
      el('start-hyp').textContent = 'Test play from this room.';
      el('start').hidden = false;
    } else {
      setRoom(GAME.rooms[GAME.startUid]);
      INIT_DATA = { start: true };
      showTitle();
    }
  }
  try {
    var game = new Phaser.Game({
      type: new URLSearchParams(location.search).get('renderer') === 'canvas' ? Phaser.CANVAS : Phaser.AUTO, parent: 'stage', width: W, height: H, backgroundColor: '#E8E1CC',
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      physics: { default: 'arcade', arcade: { gravity: { y: 0 }, debug: false } },
      input: { keyboard: false, mouse: false, touch: false, gamepad: false },
      render: { antialias: true, roundPixels: false },
      scene: [Main]
    });
    window.__gsGame = game;
  } catch (e) { showError(e.message); }
  }
  // The public player fetches its build first, then calls GSStartGame().
  if (window.GS_PLAYER) window.GSStartGame = boot; else boot();
})();
