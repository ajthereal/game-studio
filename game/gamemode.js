// Game mode (E1): the whole game from a build snapshot. Used by test play (/game/index.html?game=1, reads gs-game-live)
// and by the public player (/play/, which fetches builds/<v>.json and calls GSGameFrom itself).
// window.GSGame = null outside game mode, {error} when the game can't be used, else the game.
window.GSGameFrom = function (snap, opts) {
  opts = opts || {};
  var back = opts.test ? ' Go back to Build & Play and tap Play whole game again.' : '';
  if (!snap || typeof snap !== 'object' || !snap.rooms || !snap.world) return { error: 'This game file is broken, so the game cannot read it.' + back, test: !!opts.test };
  var rooms = {};
  Object.keys(snap.rooms).forEach(function (uid) {
    var v = snap.rooms[uid], w = parseInt(v && v.w, 10), h = parseInt(v && v.h, 10), rows = v && v.rows;
    if (!(w >= 1 && w <= 150 && h >= 1 && h <= 34) || !Array.isArray(rows) || rows.length !== h ||
        rows.some(function (r) { return typeof r !== 'string' || r.length !== w || /[^.#=^BaSE]/.test(r); })) return; // a broken room is left out
    rooms[uid] = { uid: uid, id: 'level:' + uid, name: String(v.name || 'Room'), w: w, h: h, rows: rows };
  });
  var uids = Object.keys(rooms);
  var world = snap.world || {};
  var s = snap.settings || {};
  var lie = Number(s.openingLieSeconds);
  var out = {
    test: !!opts.test, version: String(snap.version || ''), notes: String(snap.notes || ''),
    title: String(s.title || 'Untitled game'), lie: isFinite(lie) ? Math.max(0, Math.min(6, lie)) : 3,
    rooms: rooms, links: Array.isArray(world.links) ? world.links : [], tuning: snap.tuning || {},
    startUid: rooms[world.startRoom] ? world.startRoom : '', roomParam: opts.room && rooms[opts.room] ? opts.room : '',
    saveKey: opts.test ? 'gs-save-test' : 'gs-save-' + String(snap.version || ''), coverUrl: ''
  };
  if (!uids.length) out.error = 'This game has no rooms yet.' + (opts.test ? ' Put rooms on the World map first.' : '');
  else if (opts.room && !out.roomParam) out.error = 'That room is not in this game.' + back;
  else if (!out.startUid && !out.roomParam) out.error = 'This game has no start room.' + (opts.test ? ' Pick one on the World map (Make this the start).' : '');
  out.homeUid = out.roomParam || out.startUid;
  var fid = snap.cover && snap.cover.fileId ? String(snap.cover.fileId) : '';
  if (fid.indexOf('mock-') === 0) { try { out.coverUrl = localStorage.getItem('gs-mockfile-' + fid) || ''; } catch (e) {} }
  else if (fid) out.coverUrl = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fid) + '&sz=w1200';
  return out;
};

window.GSGame = (function () {
  var q = new URLSearchParams(location.search);
  if (window.GS_PLAYER || q.get('game') !== '1') return null;
  var raw = null, snap = null;
  try { raw = localStorage.getItem('gs-game-live'); } catch (e) {}
  if (!raw) return { error: 'There is no game on this iPad to play yet. Go back to Build & Play and tap Play whole game.', test: true };
  try { snap = JSON.parse(raw); } catch (e) { return { error: 'The game saved on this iPad is broken. Go back to Build & Play and tap Play whole game again.', test: true }; }
  return window.GSGameFrom(snap, { test: true, room: q.get('room') || '' });
})();
