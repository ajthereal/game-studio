// Economy calculator (Phase 4): the data shape, the balance simulation and the Real-choice checker. Pure, no DOM.
(function (root) {
  var EPS = 1e-9;
  function num(v, d, lo, hi) { v = Number(v); if (v !== v || v === null) v = d; return Math.min(hi, Math.max(lo, v)); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function str(s) { return String(s == null ? '' : s); }

  function clean(v) {
    v = v || {};
    var sources = (Array.isArray(v.sources) ? v.sources : []).map(function (s) {
      s = s || {}; return { name: str(s.name), nults: r2(num(s.nults, 10, 0, 10000)), perMinute: r2(num(s.perMinute, 1, 0, 60)) };
    });
    var areas = (Array.isArray(v.areas) ? v.areas : []).map(function (a) {
      a = a || {}; return { name: str(a.name) || 'Area', minutes: r2(num(a.minutes, 10, 1, 120)) };
    });
    if (!areas.length) areas = [{ name: 'Area 1', minutes: 10 }];
    var items = (Array.isArray(v.items) ? v.items : []).map(function (it, i) {
      it = it || {}; return { name: str(it.name), price: Math.round(num(it.price, 100, 0, 100000)), buyOrder: num(it.buyOrder, i + 1, 0, 999), _i: i };
    }).sort(function (a, b) { return a.buyOrder - b.buyOrder || a._i - b._i; })
      .map(function (it, i) { return { name: it.name, price: it.price, buyOrder: i + 1 }; });
    return {
      sources: sources, areas: areas,
      shopAfter: Math.round(num(v.shopAfter, areas.length - 1, 0, areas.length - 1)),
      items: items,
      deathsPerArea: Math.round(num(v.deathsPerArea, 1, 0, 5)),
      recoverChance: Math.round(num(v.recoverChance, 0, 0, 100))
    };
  }

  // "Protection amulet 120 nults" -> {name:"Protection amulet", price:120}
  function parseItem(text) {
    var s = str(text).trim(), m = s.match(/\d+(?:[.,]\d+)?/g);
    var price = m ? Math.round(Number(m[m.length - 1].replace(',', '.'))) : 100;
    var name = s;
    if (m) { var at = s.lastIndexOf(m[m.length - 1]); name = s.slice(0, at) + s.slice(at + m[m.length - 1].length); }
    name = name.replace(/\bnults?\b/ig, '').replace(/\b(for|costs?|is)\s*$/i, '').replace(/[\s:=\-,.]+$/, '').replace(/\s+/g, ' ').trim();
    return { name: name || s || 'Item', price: price };
  }
  function sourceDefaults(text) {
    var t = str(text);
    if (/chest/i.test(t)) return { nults: 50, perMinute: 0.2 };
    if (/enem|defeat|kill|beat/i.test(t)) return { nults: 5, perMinute: 4 };
    return { nults: 10, perMinute: 1 };
  }
  function recoverFrom(death) {
    death = death || {};
    if (death.choice === 'all') return 0;
    if (death.choice === 'half') return 50;
    if (death.choice === 'keep') return 100;
    if (death.choice === 'drop') return 70;
    if (death.choice === 'own') return /back|pick|hit|drop|get/i.test(str(death.own)) ? 70 : 0;
    return 70;
  }
  // a: {sources:[text], tutLength:'5', hub:'after-2', healthPrice:'300', shopItems:[text], death:{choice, own}}
  function fromAnswers(a) {
    a = a || {};
    var tut = parseFloat(a.tutLength); if (!(tut > 0)) tut = 5;
    return clean({
      sources: (a.sources || []).map(function (s) { var d = sourceDefaults(s); return { name: str(s).trim(), nults: d.nults, perMinute: d.perMinute }; }),
      areas: [{ name: 'Tutorial', minutes: tut }, { name: 'Area 1', minutes: 10 }, { name: 'Area 2', minutes: 10 }, { name: 'Area 3', minutes: 10 }],
      shopAfter: a.hub === 'after-1' ? 1 : 2,
      items: [{ name: 'Health upgrade', price: parseFloat(a.healthPrice) > 0 ? Math.round(parseFloat(a.healthPrice)) : 300 }]
        .concat((a.shopItems || []).map(parseItem)).map(function (it, i) { return Object.assign(it, { buyOrder: i + 1 }); }),
      deathsPerArea: 1,
      recoverChance: recoverFrom(a.death)
    });
  }

  function rate(e) { return e.sources.reduce(function (s, x) { return s + x.nults * x.perMinute; }, 0); }

  // Walks through the areas minute by minute in pieces. Deaths are spread evenly inside each area;
  // each one loses the carried Nults except the recovered share. Shop visit at the end of area shopAfter
  // and every later area; items are bought in buy order, each as soon as it is affordable.
  function simulate(e) {
    var R = rate(e), keep = e.recoverChance / 100;
    var t = 0, bal = 0, pts = [{ t: 0, n: 0 }], events = [], bands = [], deaths = [];
    var queue = e.items.slice(), bought = [], first = null;
    e.areas.forEach(function (ar, i) {
      var t0 = t, d = e.deathsPerArea, prev = 0;
      for (var k = 1; k <= d; k++) {
        var tk = ar.minutes * k / (d + 1);
        bal += R * (tk - prev); prev = tk;
        pts.push({ t: t0 + tk, n: bal });
        var loss = bal * (1 - keep);
        bal -= loss;
        pts.push({ t: t0 + tk, n: bal });
        deaths.push({ t: t0 + tk, loss: loss, area: i });
        events.push({ kind: 'death', t: t0 + tk, loss: loss, area: i });
      }
      bal += R * (ar.minutes - prev);
      t = t0 + ar.minutes;
      pts.push({ t: t, n: bal });
      bands.push({ name: ar.name, from: t0, to: t });
      if (i >= e.shopAfter) {
        var arrive = bal;
        var buys = [];
        while (queue.length && queue[0].price <= bal + EPS) {
          var it = queue.shift();
          bal -= it.price;
          pts.push({ t: t, n: bal });
          var b = { kind: 'buy', t: t, name: it.name, price: it.price, area: i };
          bought.push(b); events.push(b); buys.push(it);
        }
        var visit = { kind: 'shop', t: t, area: i, arrive: arrive, bought: buys };
        events.push(visit);
        if (!first) {
          first = { t: t, area: i, areaName: ar.name, arrive: arrive,
            canBuy: e.items.filter(function (x) { return x.price <= arrive + EPS; }),
            cantBuy: e.items.filter(function (x) { return x.price > arrive + EPS; }) };
        }
      }
    });
    return { rate: R, points: pts, events: events, bands: bands, deaths: deaths, bought: bought, notBought: queue, first: first, end: bal, minutes: t };
  }

  function round(n) { return n >= 100 ? Math.round(n / 5) * 5 : Math.round(n); }
  function mins(n) { return n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10); }
  function listUp(xs) { return xs.length <= 2 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }
  function healthItem(e) { return e.items.filter(function (x) { return /health/i.test(x.name); })[0] || null; }

  // opts: {healthPlanMinutes}
  function check(e, opts, sim) {
    opts = opts || {};
    sim = sim || simulate(e);
    var R = sim.rate, out = [], f = sim.first;
    function line(id, ok, text, why, extra) { out.push(Object.assign({ id: id, ok: ok, text: text, why: why }, extra || {})); }
    function nm(x) { return x.name.trim() || 'an item with no name'; }

    var why1 = 'Walking into a shop with nothing you can afford feels bad. The first visit should let the player buy something.';
    if (!e.items.length) line('afford-one', false, 'The shop has nothing to sell yet. Add an item.', why1);
    else line('afford-one', !!(f && f.canBuy.length), f && f.canBuy.length ? 'At the first visit the player can buy ' + listUp(f.canBuy.map(nm)) + '.' :
      'At the first visit the player has about ' + round(f ? f.arrive : 0) + ' Nults and can\'t buy anything.', why1);

    var total = e.items.reduce(function (s, x) { return s + x.price; }, 0);
    var why2 = 'If you can buy it all, there is no choice. A real choice means picking one thing and saving for the rest.';
    if (!e.items.length) line('not-all', true, 'No items yet, so nothing to check.', why2);
    else {
      var all = f && f.arrive + EPS >= total;
      line('not-all', !all, all ? 'At the first visit the player can buy everything (all items cost ' + total + ', they have about ' + round(f.arrive) + '). There is no choice.' :
        'The player can\'t buy everything at the first visit (all items cost ' + total + ' Nults), so they have to choose.', why2);
    }

    var why3 = 'An item that costs less than a minute of play is too cheap to matter. Players buy it without thinking.';
    var cheap = R > 0 ? e.items.filter(function (x) { return x.price / R < 1 - EPS; }) : [];
    if (!e.items.length) line('not-cheap', true, 'No items yet, so nothing to check.', why3);
    else if (R <= 0) line('not-cheap', false, 'The player earns no Nults. Add a place Nults come from.', why3);
    else if (!cheap.length) line('not-cheap', true, 'Every item costs at least 1 minute of play.', why3);
    else line('not-cheap', false, listUp(cheap.map(function (x) { return nm(x) + ' (' + x.price + ')'; })) + (cheap.length === 1 ? ' costs' : ' cost') + ' less than 1 minute of play. Too cheap to matter.', why3);

    var last = e.areas[e.areas.length - 1].name;
    var why4 = 'Everything in the shop should be reachable in the game you are making. An item nobody can ever buy is a broken promise.';
    if (!sim.notBought.length) line('all-by-end', true, e.items.length ? 'By the end of ' + last + ' the player can buy every item.' : 'No items yet, so nothing to check.', why4);
    else line('all-by-end', false, 'By the end of ' + last + ' the player still can\'t buy ' + listUp(sim.notBought.map(nm)) + '.', why4);

    var why5 = 'You planned how long a Health upgrade should take to earn. The numbers should match your plan, give or take 30 %.';
    var h = healthItem(e), plan = opts.healthPlanMinutes;
    if (!h) line('health-time', false, 'There is no Health upgrade in the shop list.', why5);
    else if (R <= 0) line('health-time', false, 'The player earns no Nults, so a Health upgrade never comes.', why5);
    else {
      var hm = h.price / R;
      if (!(plan > 0)) line('health-time', false, 'A Health upgrade takes about ' + mins(hm) + ' minutes. You haven\'t planned a time yet.', why5, { link: '#/q/health-price', linkText: 'Answer the price question' });
      else {
        var ok5 = Math.abs(hm - plan) <= plan * 0.3 + EPS;
        line('health-time', ok5, 'A Health upgrade takes about ' + mins(hm) + ' minutes. You planned about ' + mins(plan) + '.' + (ok5 ? '' : hm > plan ? ' It takes too long.' : ' It comes too fast.'), why5);
      }
    }

    var why6 = 'Dying should sting, but losing too much makes players quit. More than 3 minutes of play lost per death is a lot.';
    if (!sim.deaths.length) line('death-cost', true, 'No deaths planned, so nothing is lost.', why6);
    else if (e.recoverChance >= 100) line('death-cost', true, 'The player gets all their Nults back, so a death costs nothing.', why6);
    else {
      var avg = sim.deaths.reduce(function (s, d) { return s + d.loss; }, 0) / sim.deaths.length;
      var worst = sim.deaths.reduce(function (a, b) { return b.loss > a.loss ? b : a; });
      var m6 = R > 0 ? avg / R : 0;
      var t6 = 'One death costs about ' + round(avg) + ' Nults, about ' + mins(m6) + ' min of play.' +
        (worst.loss > avg * 1.2 ? ' The worst is in ' + e.areas[worst.area].name + ': about ' + round(worst.loss) + ' Nults.' : '');
      line('death-cost', m6 <= 3 + EPS, m6 > 3 ? t6 + ' Players may quit.' : t6, why6, { avgLoss: avg, minutes: m6 });
    }
    return out;
  }

  root.GS_ECON = { clean: clean, parseItem: parseItem, fromAnswers: fromAnswers, rate: rate, simulate: simulate, check: check, healthItem: healthItem, round: round, mins: mins };
})(window);
