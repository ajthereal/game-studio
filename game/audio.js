// Tiny WebAudio synth. Needs one tap to wake up on iOS.
window.GSAudio = (function () {
  var ctx = null, muted = false;
  try { muted = localStorage.getItem('gs-mute') === '1'; } catch (e) {}

  function unlock() {
    try {
      if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
      if (ctx && ctx.state === 'suspended') ctx.resume();
    } catch (e) { ctx = null; }
  }
  function blip(o) {
    if (!ctx || muted) return;
    var t = ctx.currentTime + (o.delay || 0);
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    g.gain.setValueAtTime(o.vol || 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t); osc.stop(t + o.dur + 0.02);
  }
  var SFX = {
    jump: function () { blip({ type: 'square', f0: 280, f1: 560, dur: 0.09, vol: 0.05 }); },
    slash: function () { blip({ type: 'sawtooth', f0: 520, f1: 140, dur: 0.07, vol: 0.05 }); },
    hit: function () { blip({ type: 'square', f0: 200, f1: 60, dur: 0.12, vol: 0.09 }); blip({ type: 'sawtooth', f0: 900, f1: 200, dur: 0.05, vol: 0.05 }); },
    kill: function () { blip({ type: 'square', f0: 260, f1: 40, dur: 0.25, vol: 0.09 }); },
    hurt: function () { blip({ type: 'sawtooth', f0: 240, f1: 60, dur: 0.22, vol: 0.09 }); },
    tell: function () { blip({ type: 'triangle', f0: 700, f1: 700, dur: 0.1, vol: 0.06 }); },
    heal: function () { [440, 554, 659, 880].forEach(function (f, i) { blip({ type: 'sine', f0: f, dur: 0.16, vol: 0.08, delay: i * 0.07 }); }); },
    healStart: function () { blip({ type: 'sine', f0: 330, f1: 440, dur: 0.12, vol: 0.05 }); },
    pit: function () { blip({ type: 'sine', f0: 360, f1: 60, dur: 0.4, vol: 0.08 }); },
    land: function () { blip({ type: 'triangle', f0: 120, f1: 70, dur: 0.06, vol: 0.05 }); }
  };
  return {
    unlock: unlock,
    play: function (n) { try { if (SFX[n]) SFX[n](); } catch (e) {} },
    isMuted: function () { return muted; },
    setMuted: function (m) { muted = !!m; try { localStorage.setItem('gs-mute', muted ? '1' : '0'); } catch (e) {} }
  };
})();
