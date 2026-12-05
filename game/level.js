// Level mode (Phase 3): /game/index.html?level=1 reads the level the Studio wrote to gs-level-live.
// window.GSLevel is null in the test room, {error} when the level can't be used, else the level.
window.GSLevel = (function () {
  if (new URLSearchParams(location.search).get('level') !== '1') return null;
  var again = ' Go back to the Level editor and tap Play this level again.';
  var raw = null, v = null;
  try { raw = localStorage.getItem('gs-level-live'); } catch (e) {}
  if (!raw) return { error: 'There is no level on this iPad to play yet. Go back to the Level editor and tap Play this level.' };
  try { v = JSON.parse(raw); } catch (e) { return { error: 'The level saved on this iPad is broken, so the game cannot read it.' + again }; }
  var w = parseInt(v && v.w, 10), h = parseInt(v && v.h, 10), rows = v && v.rows;
  if (!(w >= 1 && w <= 150 && h >= 1 && h <= 34) || !Array.isArray(rows) || rows.length !== h ||
      rows.some(function (r) { return typeof r !== 'string' || r.length !== w || /[^.#=^BaSE]/.test(r); })) {
    return { error: 'The level saved on this iPad is broken (its size or tiles do not add up).' + again, uid: v && v.uid };
  }
  var starts = 0;
  rows.forEach(function (r) { starts += (r.match(/S/g) || []).length; });
  if (!starts) return { error: 'This level has no Start, so the hero has nowhere to begin. Go back to the Level editor and place a Start.', uid: v.uid };
  return { uid: String(v.uid || ''), id: String(v.id || ''), name: String(v.name || 'My level'), w: w, h: h, rows: rows };
})();
