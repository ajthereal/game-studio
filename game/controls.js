// One place for all inputs: keyboard, gamepad and on-screen touch buttons, all at once.
window.GSControls = (function () {
  var KEYS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'heal'];
  var KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    KeyZ: 'jump', KeyJ: 'jump', Space: 'jump', KeyX: 'attack', KeyK: 'attack', KeyC: 'heal', KeyL: 'heal'
  };
  var kb = {}, touch = {}, pad = {};
  var touchPointers = {}; // pointerId -> 'dpad' | key
  var touchEl = document.getElementById('touch');
  var lastSource = '';
  var touchCapable = (navigator.maxTouchPoints || 0) > 0 || window.matchMedia('(pointer: coarse)').matches;

  function showTouch(on) { if (touchEl) touchEl.hidden = !on; }
  function setSource(s) {
    if (s === lastSource) return;
    lastSource = s;
    showTouch(s === 'touch');
  }
  showTouch(touchCapable);
  if (touchCapable) lastSource = 'touch';

  // keyboard
  window.addEventListener('keydown', function (e) {
    var k = KEYMAP[e.code];
    if (!k) return;
    e.preventDefault();
    kb[k] = true;
    setSource('keyboard');
  });
  window.addEventListener('keyup', function (e) {
    var k = KEYMAP[e.code];
    if (!k) return;
    e.preventDefault();
    kb[k] = false;
  });
  window.addEventListener('blur', function () { kb = {}; touch = {}; touchPointers = {}; paintTouch(); });

  // touch buttons (pointer events, so every finger works on its own)
  var dpad = document.getElementById('dpad');
  function dpadDir(clientX) {
    var r = dpad.getBoundingClientRect();
    return clientX < r.left + r.width / 2 ? 'left' : 'right';
  }
  function recompute() {
    touch = {};
    Object.keys(touchPointers).forEach(function (id) {
      var v = touchPointers[id];
      if (v.k === 'dpad') touch[v.dir] = true; else touch[v.k] = true;
    });
    paintTouch();
  }
  function paintTouch() {
    Array.prototype.forEach.call(document.querySelectorAll('#touch .tb'), function (b) {
      b.classList.toggle('on', !!touch[b.getAttribute('data-k')]);
    });
  }
  function onDown(e) {
    var b = e.target.closest ? e.target.closest('.tb') : null;
    if (!b) return;
    e.preventDefault();
    setSource('touch');
    var k = b.getAttribute('data-k');
    touchPointers[e.pointerId] = (k === 'left' || k === 'right') ? { k: 'dpad', dir: dpadDir(e.clientX) } : { k: k };
    recompute();
  }
  function onMove(e) {
    var v = touchPointers[e.pointerId];
    if (v && v.k === 'dpad') { v.dir = dpadDir(e.clientX); recompute(); }
  }
  function onUp(e) {
    if (!touchPointers[e.pointerId]) return;
    delete touchPointers[e.pointerId];
    recompute();
  }
  if (touchEl) {
    touchEl.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    touchEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  // any real finger on the screen brings the buttons back
  window.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') setSource('touch'); }, true);

  // gamepad
  function pollPad() {
    pad = {};
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < pads.length; i++) {
      var p = pads[i];
      if (!p || !p.connected) continue;
      var b = function (n) { return p.buttons[n] && p.buttons[n].pressed; };
      var ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      if (ax < -0.35 || b(14)) pad.left = true;
      if (ax > 0.35 || b(15)) pad.right = true;
      if (ay < -0.5 || b(12)) pad.up = true;
      if (ay > 0.5 || b(13)) pad.down = true;
      if (b(0)) pad.jump = true;
      if (b(2)) pad.attack = true;
      if (b(3) || b(4)) pad.heal = true;
    }
    for (var j = 0; j < KEYS.length; j++) if (pad[KEYS[j]]) { setSource('gamepad'); break; }
  }

  return {
    poll: function () {
      pollPad();
      var s = {};
      KEYS.forEach(function (k) { s[k] = !!(kb[k] || touch[k] || pad[k]); });
      return s;
    },
    source: function () { return lastSource; },
    touchVisible: function () { return touchEl ? !touchEl.hidden : false; }
  };
})();
