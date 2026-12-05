// Grey-box test room. Plain Phaser 3 + Arcade physics. All feel numbers come from the Studio tuning.
(function () {
  var W = 960, H = 540, FLOOR = 480, TILE = GS_TUNING.TILE;
  var PAPER = 0xE8E1CC, INK = 0x1B1D2A, SEAL = 0xCF3A22, WHITE = 0xFFFFFF;
  var BASE_G = 1800;          // gravity at floatiness 1.0 (px/s^2)
  var LANE_PAD = window.GSLevel ? 0 : 20, LANE_CLAMP = window.GSLevel ? 0 : 25; // level ants never step off their ground
  var COYOTE = 0.1, BUFFER = 0.1, JUMP_CUT = 0.4;
  var FONT = 'Atkinson Hyperlegible, system-ui, sans-serif';

  // ---- level mode (Phase 3): ?level=1 builds the world from the Studio's level instead of the test room ----
  var LVL = window.GSLevel && !window.GSLevel.error ? window.GSLevel : null;
  var LT = 32;                      // level tile size in px
  var JT = LVL ? LT : TILE;         // jump and pogo heights count in these tiles
  var WW = LVL ? LVL.w * LT : W, WH = LVL ? LVL.h * LT : H;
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
    el('err-msg').textContent = 'Something broke in the game: ' + msg + '. Go back to the Studio and tell Dad.';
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
  el('btn-back').addEventListener('click', function () { leave(BACK_HASH); });
  el('btn-done').addEventListener('click', function () { leave(DONE_HASH); });
  if (window.GSLevel) {
    el('lv-err-back').addEventListener('click', function () { leave(BACK_HASH); });
    el('lv-finish').addEventListener('click', function () { leave(DONE_HASH); });
  }
  var soundBtn = el('btn-sound');
  function paintSound() { var m = GSAudio.isMuted(); soundBtn.textContent = m ? 'Sound off' : 'Sound on'; soundBtn.setAttribute('aria-pressed', m ? 'true' : 'false'); }
  soundBtn.addEventListener('click', function () { GSAudio.setMuted(!GSAudio.isMuted()); GSAudio.unlock(); paintSound(); });
  paintSound();

  // ======================================================
  function Main() { Phaser.Scene.call(this, { key: 'main' }); }
  Main.prototype = Object.create(Phaser.Scene.prototype);
  Main.prototype.constructor = Main;

  Main.prototype.create = function () {
    var self = this;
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

    this.makeTextures();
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
          this.exitRects.push(new Phaser.Geom.Rectangle(px + 4, py - LT + 10, LT - 8, 2 * LT - 10));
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
    for (var j = 0; j < this.exitRects.length; j++) {
      if (Phaser.Geom.Intersects.RectangleToRectangle(hr, this.exitRects[j])) { this.levelComplete(); return; }
    }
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
      var control = t >= this.stunUntil && !this.healing && !this.resting;
      var floaty = TU.floatiness;

      // gravity: a little heavier on the way down so landings feel snappy
      b.setGravityY(BASE_G * floaty * (b.velocity.y > 0 ? 1.4 : 1));
      if (this.healing && this.healAir) { b.setGravityY(0); b.setVelocityY(0); }
      if (b.velocity.y > 900) b.setVelocityY(900);

      // horizontal
      var dir = (c.right ? 1 : 0) - (c.left ? 1 : 0);
      if (this.healing || this.resting) { b.setVelocityX(0); }
      else if (t < this.stunUntil) { if (onGround) b.setVelocityX(b.velocity.x * (1 - Math.min(1, 6 * dt))); }
      else {
        var air = onGround ? 1 : TU.airControl / 100;
        var vx = b.velocity.x;
        if (dir !== 0) {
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
  if (window.GSLevel && window.GSLevel.error) {
    el('lv-err-msg').textContent = window.GSLevel.error;
    el('lv-err').hidden = false;
    return;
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
})();
