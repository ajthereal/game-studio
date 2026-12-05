// Boss cards (Phase 4): the data shape and the Fair-fight checker. Pure functions, no DOM.
(function (root) {
  var DEF = { tellTime: 0.6, damage: 1, punish: 1.0, hp: 30 };
  var ATTACK_TIME = 0.4; // the strike itself, between tell and punish window
  var EPS = 1e-9;

  function num(v, d, lo, hi) { v = Number(v); if (v !== v || v === null) v = d; return Math.min(hi, Math.max(lo, v)); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function str(s) { return String(s == null ? '' : s); }

  function attack(a) {
    a = a || {};
    return { name: str(a.name), tell: str(a.tell), tellTime: r2(num(a.tellTime, DEF.tellTime, 0, 5)),
      damage: Math.round(num(a.damage, DEF.damage, 0, 10)), punish: r2(num(a.punish, DEF.punish, 0, 5)), dodge: str(a.dodge) };
  }
  // Makes any stored boss safe to use.
  function clean(v) {
    v = v || {};
    var phases = (Array.isArray(v.phases) ? v.phases : []).map(function (p, i) {
      p = p || {};
      return { startsAt: i === 0 ? 100 : Math.round(num(p.startsAt, 50, 1, 99)), note: str(p.note),
        attacks: (Array.isArray(p.attacks) ? p.attacks : []).map(attack) };
    });
    if (!phases.length) phases = [{ startsAt: 100, note: '', attacks: [attack({})] }];
    return { name: str(v.name) || 'Unnamed boss', arenaSketchId: str(v.arenaSketchId), hp: Math.round(num(v.hp, DEF.hp, 1, 999)),
      reward: str(v.reward), phases: phases, deleted: !!v.deleted };
  }

  function phaseStarts(choice, own) {
    if (choice === 'three') return [100, 66, 33];
    if (choice === 'half') return [100, 50];
    if (choice === 'one') return [100];
    var m = str(own).match(/\d+/), n = m ? Math.max(1, Math.min(5, parseInt(m[0], 10))) : 1;
    var out = [];
    for (var i = 0; i < n; i++) out.push(Math.round(100 - i * 100 / n));
    return out;
  }
  function splitAttacks(items) {
    var out = [];
    (items || []).forEach(function (s) {
      // "Fly swoop,web kunais,then back to swoop": "back to ..." means the pattern loops, it is not a new attack.
      str(s).split(',').forEach(function (p) {
        p = p.trim().replace(/^then\s+/i, '');
        if (p && !/^back\s+to\b/i.test(p)) out.push(p);
      });
    });
    return out;
  }

  // a: {boss1Name, boss1Phases:{choice,own}, boss1Arena, boss1Reward, boss2Attacks:[...]}
  // Only his own words. Numbers start at simple defaults.
  function fromAnswers(a) {
    a = a || {};
    var general = {
      name: str(a.boss1Name).trim() || 'Boss 1', arenaSketchId: a.boss1Arena || '', hp: DEF.hp, reward: str(a.boss1Reward),
      phases: phaseStarts((a.boss1Phases || {}).choice, (a.boss1Phases || {}).own).map(function (s) {
        return { startsAt: s, note: '', attacks: [attack({})] };
      })
    };
    var names = splitAttacks(a.boss2Attacks);
    var fly = {
      name: 'Forest fly', arenaSketchId: '', hp: DEF.hp, reward: '',
      phases: [{ startsAt: 100, note: '', attacks: (names.length ? names : ['']).map(function (n) { return attack({ name: n }); }) }]
    };
    return [clean(general), clean(fly)];
  }

  function attackLabel(a, i) { return a.name.trim() ? '"' + a.name.trim() + '"' : 'attack ' + (i + 1); }
  function where(pi, a, ai) { return attackLabel(a, ai) + ' in phase ' + (pi + 1); }
  function listUp(xs) { return xs.length <= 2 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }

  function hitsPerPunish(a, cooldown) { return Math.max(1, Math.floor(a.punish / cooldown + EPS)); }
  function cycle(attacks, cooldown) {
    var t = 0, hits = 0;
    attacks.forEach(function (a) { t += a.tellTime + ATTACK_TIME + a.punish; hits += hitsPerPunish(a, cooldown); });
    return { time: t, hits: hits };
  }
  // Seconds to beat the boss, phase by phase. Each phase covers the health from its startsAt to the next one.
  function fightLength(boss, cooldown) {
    var total = 0, parts = [];
    for (var i = 0; i < boss.phases.length; i++) {
      var p = boss.phases[i];
      var end = i + 1 < boss.phases.length ? boss.phases[i + 1].startsAt : 0;
      var share = Math.max(0, p.startsAt - end) / 100;
      if (!p.attacks.length) return { seconds: null, emptyPhase: i };
      var c = cycle(p.attacks, cooldown);
      var s = boss.hp * share / c.hits * c.time;
      parts.push(s); total += s;
    }
    return { seconds: total, parts: parts };
  }
  function fmtTime(sec) {
    var s = Math.round(sec);
    if (s < 60) return s + ' s';
    var m = Math.floor(s / 60), r = s % 60;
    return m + ' min' + (r ? ' ' + r + ' s' : '');
  }

  // opts: {startHealth, attackCooldown, antTell, antTellFrom:'answer'|'tuning', fair, attackRule}
  function check(boss, opts) {
    opts = opts || {};
    var H = opts.startHealth || 5, cd = opts.attackCooldown || 0.3;
    var out = [];
    function line(id, ok, text, why, extra) { out.push(Object.assign({ id: id, ok: ok, text: text, why: why }, extra || {})); }
    var all = [];
    boss.phases.forEach(function (p, pi) { p.attacks.forEach(function (a, ai) { all.push({ a: a, pi: pi, ai: ai }); }); });
    var empty = boss.phases.map(function (p, i) { return p.attacks.length ? -1 : i; }).filter(function (i) { return i >= 0; });

    // 1. every attack has a tell
    var noTell = all.filter(function (x) { return !x.a.tell.trim(); });
    var why1 = 'A tell is the warning before an attack: a sound, a flash, a pose. Without one, getting hit feels like bad luck, not a mistake.';
    if (!all.length) line('tell', false, 'This boss has no attacks yet. Add one.', why1);
    else line('tell', !noTell.length, !noTell.length ? 'Every attack has a tell.' :
      'No tell yet for ' + listUp(noTell.slice(0, 3).map(function (x) { return where(x.pi, x.a, x.ai); })) + (noTell.length > 3 ? ' and ' + (noTell.length - 3) + ' more' : '') + '. Write what the player sees or hears.', why1);

    // 2. tells at least 0.3 s
    var ant = opts.antTell ? ' Your Varr ant warns for about ' + opts.antTell + ' s.' : '';
    var fast = all.filter(function (x) { return x.a.tellTime < 0.3 - EPS; });
    var why2 = 'People need about 0.3 seconds to see something and react. A shorter tell is faster than people can react, so nobody can dodge it on purpose.' + ant;
    if (!all.length) line('tell-time', true, 'No attacks yet, so nothing to check.', why2);
    else if (!fast.length) line('tell-time', true, 'Every tell is at least 0.3 s.' + ant, why2);
    else { var f = fast[0]; line('tell-time', false, 'The tell for ' + where(f.pi, f.a, f.ai) + ' is only ' + f.a.tellTime + ' s. That is faster than people can react. Make it at least 0.3 s.' + ant, why2); }

    // 3. punish window
    var noPunish = all.filter(function (x) { return x.a.punish <= EPS; });
    var why3 = 'The punish window is the player\'s chance to hit back. It turns a dodge into a reward.' + (opts.attackRule ? ' Your own rule: "' + opts.attackRule + '".' : '');
    if (!all.length) line('punish', true, 'No attacks yet, so nothing to check.', why3);
    else if (!noPunish.length) line('punish', true, 'Every attack leaves a punish window.', why3);
    else { var n3 = noPunish[0]; line('punish', false, where(n3.pi, n3.a, n3.ai) + ' has no punish window (0 s). Give the player a moment to hit back.', why3); }

    // 4. hits to lose
    var why4 = 'If one hit takes half your health or more, a single mistake ends the fight. Players learn less and feel cheated. The player has ' + H + ' health (from your tuning).';
    var big = null, parts4 = [];
    boss.phases.forEach(function (p, pi) {
      if (!p.attacks.length) return;
      var maxD = Math.max.apply(null, p.attacks.map(function (a) { return a.damage; }));
      parts4.push({ n: maxD > 0 ? String(Math.floor(H / maxD)) : 'any number', pi: pi });
      p.attacks.forEach(function (a, ai) { if (!big && a.damage >= H / 2) big = { a: a, pi: pi, ai: ai }; });
    });
    if (!parts4.length) line('hits', true, 'No attacks yet, so nothing to check.', why4);
    else if (big) line('hits', false, where(big.pi, big.a, big.ai) + ' takes ' + big.a.damage + ' of ' + H + ' health in one hit. That is half or more.', why4);
    else if (parts4.length === 1) line('hits', true, 'The player can take ' + parts4[0].n + ' of its hardest hits before dying.', why4);
    else line('hits', true, 'Before dying, the player can take ' + listUp(parts4.map(function (x) { return x.n + ' hardest hits in phase ' + (x.pi + 1); })) + '.', why4);

    // 5. each phase changes something
    var why5 = 'A new phase should feel new: a new attack, a faster tell or more damage. Otherwise it is the same fight, just longer.';
    if (boss.phases.length < 2) line('phases', true, 'One phase, so nothing to compare.', why5);
    else {
      var same = null;
      for (var i = 1; i < boss.phases.length && !same; i++) {
        var prev = boss.phases[i - 1].attacks, cur = boss.phases[i].attacks;
        var changed = cur.some(function (a) {
          var key = a.name.trim().toLowerCase();
          var match = prev.filter(function (b) { return b.name.trim().toLowerCase() === key; });
          if (!match.length) return true;
          var minTell = Math.min.apply(null, match.map(function (b) { return b.tellTime; }));
          var maxDmg = Math.max.apply(null, match.map(function (b) { return b.damage; }));
          return a.tellTime < minTell - EPS || a.damage > maxDmg;
        });
        if (!changed) same = i;
      }
      if (same) line('phases', false, 'Phase ' + (same + 1) + ' plays the same as phase ' + same + '. Add a new attack, a shorter tell or more damage.', why5, { phase: same });
      else line('phases', true, 'Every phase after the first changes something.', why5);
    }

    // 6. fight length
    var why6 = 'Hits needed = boss health. In each punish window the player can slash about punish time ÷ slash cooldown (' + cd + ' s) times. One loop of the pattern = tell + 0.4 s strike + punish for every attack. A good boss fight lasts about 1 to 4 minutes.';
    var fl = fightLength(boss, cd);
    if (empty.length) line('length', false, 'Phase ' + (empty[0] + 1) + ' has no attacks, so the fight length can\'t be worked out.', why6);
    else {
      var sec = fl.seconds, t = 'The fight lasts about ' + fmtTime(sec) + ' if the player never misses a punish window.';
      if (sec < 60) line('length', false, t + ' It is over before the player learns it.', why6, { seconds: sec });
      else if (sec > 240) line('length', false, t + ' Players get tired.', why6, { seconds: sec });
      else line('length', true, t, why6, { seconds: sec });
    }

    // 7. his fairness goal, as a reminder
    var why7 = 'This is your own goal from the boss question. Read every attack and ask: would a losing player think this?';
    if (opts.fair) line('fair', true, 'When players lose, they should think: "' + opts.fair + '"', why7, { reminder: true });
    else line('fair', false, 'You haven\'t written what a player should think after losing.', why7, { reminder: true, link: '#/q/boss1-fair', linkText: 'Answer the question' });

    return out;
  }

  root.GS_BOSS = { DEF: DEF, ATTACK_TIME: ATTACK_TIME, attack: attack, clean: clean, fromAnswers: fromAnswers, splitAttacks: splitAttacks,
    hitsPerPunish: hitsPerPunish, fightLength: fightLength, fmtTime: fmtTime, check: check };
})(window);
