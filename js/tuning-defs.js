// The tuning numbers: one list, used by the Studio sliders and by the game.
(function (root) {
  var TILE = 40; // game pixels per tile
  function r1(n) { return Math.round(n * 10) / 10; }
  var G = [
    { id: 'moving', name: 'Moving', items: [
      { key: 'runSpeed', label: 'Run speed', def: 220, min: 120, max: 340, step: 10, fmt: function (v) { return v + ''; },
        meaning: function (v) { return 'The hero crosses the whole room in about ' + r1(960 / v) + ' seconds.'; } }
    ] },
    { id: 'jumping', name: 'Jumping', items: [
      { key: 'jumpHeight', label: 'Jump height', def: 3.5, min: 2, max: 6, step: 0.5, fmt: function (v) { return v + ' tiles'; },
        meaning: function (v) { return 'Jump ' + v + ' tiles' + (v < 3 ? ' is about as tall as a table. Platforms feel far away.' : v <= 4 ? ' is a bit taller than a door.' : ' is a huge leap. Platforms feel easy to reach.'); } },
      { key: 'floatiness', label: 'Fall speed', def: 1.0, min: 0.6, max: 1.6, step: 0.1, fmt: function (v) { return v.toFixed(1); },
        meaning: function (v) { return v < 0.9 ? 'Floaty, like the moon. The hero hangs in the air.' : v <= 1.2 ? 'Normal weight.' : 'Heavy. The hero drops fast and lands hard.'; } },
      { key: 'airControl', label: 'Air control', def: 80, min: 0, max: 100, step: 5, fmt: function (v) { return v + '%'; },
        meaning: function (v) { return v === 0 ? 'Once you jump, you cannot steer at all.' : v < 50 ? 'You can only nudge the hero a little in the air.' : v < 100 ? 'You can steer well in the air.' : 'Full steering in the air, as on the ground.'; } }
    ] },
    { id: 'fighting', name: 'Fighting', items: [
      { key: 'attackCooldown', label: 'Slash cooldown', def: 0.3, min: 0.15, max: 0.6, step: 0.05, fmt: function (v) { return v.toFixed(2) + ' s'; },
        meaning: function (v) { return 'You can slash about ' + r1(1 / v) + ' times every second.'; } },
      { key: 'hitPause', label: 'Hit pause', def: 60, min: 0, max: 150, step: 10, fmt: function (v) { return v + ' ms'; },
        meaning: function (v) { return v === 0 ? 'No freeze. Hits feel light.' : v < 50 ? 'A tiny freeze when you hit.' : v <= 100 ? 'The game freezes for a blink when you hit. Hits feel solid.' : 'A long freeze. Hits feel heavy, but the fight slows down.'; } },
      { key: 'screenShake', label: 'Screen shake', def: 3, min: 0, max: 10, step: 1, fmt: function (v) { return v + ''; },
        meaning: function (v) { return v === 0 ? 'The screen stays still.' : v < 4 ? 'A small rumble on each hit.' : v < 8 ? 'A strong shake on each hit.' : 'The whole screen jumps. It could be too much.'; } },
      { key: 'enemyKnockback', label: 'Enemy knockback', def: 3, min: 0, max: 8, step: 1, fmt: function (v) { return v + ''; },
        meaning: function (v) { return v === 0 ? 'Enemies do not move when hit.' : v < 4 ? 'Enemies slide back a little.' : 'Enemies fly back when hit.'; } },
      { key: 'pogoBounce', label: 'Pogo bounce', def: 2.5, min: 1, max: 5, step: 0.5, fmt: function (v) { return v + ' tiles'; },
        meaning: function (v) { return 'Hitting an ant from above bounces you about ' + v + ' tiles up.'; } },
      { key: 'hitsToFill', label: 'Hits to fill the Aoe meter', def: 10, min: 5, max: 20, step: 1, fmt: function (v) { return v + ' hits'; },
        meaning: function (v, t) { var a = t && t.antHP ? t.antHP : 3; return v + ' hits is about ' + Math.max(1, Math.round(v / a)) + ' ants to fill the Aoe meter.'; } }
    ] },
    { id: 'hurt', name: 'Getting hurt', items: [
      { key: 'startHealth', label: 'Starting health', def: 5, min: 3, max: 7, step: 1, fmt: function (v) { return v + ''; },
        meaning: function (v) { return 'The hero can take ' + v + ' hits before falling.'; } },
      { key: 'heroKnockback', label: 'Hero knockback', def: 4, min: 0, max: 8, step: 1, fmt: function (v) { return v + ''; },
        meaning: function (v) { return v === 0 ? 'Getting hit does not push the hero.' : v < 4 ? 'A small push when the hero is hit.' : 'The hero is thrown back when hit.'; } },
      { key: 'invincibility', label: 'Safe time after a hit', def: 1.0, min: 0.3, max: 2, step: 0.1, fmt: function (v) { return v.toFixed(1) + ' s'; },
        meaning: function (v) { return 'After a hit, the hero cannot be hurt for ' + v.toFixed(1) + ' seconds' + (v < 0.6 ? '. Enemies can hit again very fast.' : v > 1.5 ? '. Very forgiving.' : '.'); } }
    ] },
    { id: 'healing', name: 'Healing', items: [
      { key: 'healTime', label: 'Heal time', def: 1.0, min: 0, max: 2.5, step: 0.25, fmt: function (v) { return v.toFixed(2) + ' s'; },
        meaning: function (v) { return v === 0 ? 'Healing is instant. It is never risky.' : 'The hero must stand still for ' + v.toFixed(2) + ' seconds to heal' + (v >= 1.5 ? '. Risky with enemies near.' : '.'); } },
      { key: 'healAmount', label: 'Health restored', def: 3, min: 1, max: 3, step: 1, fmt: function (v) { return v + ''; },
        meaning: function (v) { return 'One full Aoe meter gives back ' + v + (v === 1 ? ' health.' : ' health.'); } },
      { key: 'healInAir', label: 'Heal in the air', def: false, type: 'toggle',
        meaning: function (v) { return v ? 'Yes: you can heal in the air and float until the heal is done.' : 'No: you must stand on the ground to heal.'; } },
      { key: 'healInterruptible', label: 'A hit cancels the heal', def: true, type: 'toggle',
        meaning: function (v) { return v ? 'If an ant hits you while healing, the heal stops.' : 'Nothing can stop a heal once it starts.'; } }
    ] },
    { id: 'ant', name: 'Varr ant', items: [
      { key: 'antSpeed', label: 'Ant speed', def: 70, min: 30, max: 160, step: 10, fmt: function (v) { return v + ''; },
        meaning: function (v, t) { var rs = (t && t.runSpeed) || 220; return v < rs * 0.4 ? 'The ant walks slowly. The hero easily outruns it.' : v < rs * 0.7 ? 'The ant is slower than the hero.' : 'The ant is almost as fast as the hero.'; } },
      { key: 'antHP', label: 'Ant health', def: 3, min: 1, max: 6, step: 1, fmt: function (v) { return v + ' hits'; },
        meaning: function (v) { return 'It takes ' + v + (v === 1 ? ' hit' : ' hits') + ' to beat one ant.'; } },
      { key: 'antTell', label: 'Ant warning time', def: 0.6, min: 0.2, max: 1.5, step: 0.1, fmt: function (v) { return v.toFixed(1) + ' s'; },
        meaning: function (v) { return 'The ant crouches and flashes for ' + v.toFixed(1) + ' seconds before it lunges' + (v < 0.4 ? '. Hard to react.' : v > 1 ? '. Very easy to dodge.' : '.'); } }
    ] }
  ];
  var defs = {};
  G.forEach(function (g) { g.items.forEach(function (it) { defs[it.key] = it; }); });

  function defaults(startHealth) {
    var o = {};
    Object.keys(defs).forEach(function (k) { o[k] = defs[k].def; });
    if (startHealth >= 3 && startHealth <= 7) o.startHealth = startHealth;
    return o;
  }
  // Fill gaps with defaults and force every number into its safe range.
  function clean(values, startHealth) {
    var o = defaults(startHealth);
    values = values || {};
    Object.keys(defs).forEach(function (k) {
      var d = defs[k], v = values[k];
      if (d.type === 'toggle') { if (typeof v === 'boolean') o[k] = v; return; }
      v = Number(v);
      if (v !== v || values[k] === null || values[k] === '') return;
      o[k] = Math.min(d.max, Math.max(d.min, v));
    });
    return o;
  }
  root.GS_TUNING = { TILE: TILE, groups: G, defs: defs, defaults: defaults, clean: clean };
})(window);
