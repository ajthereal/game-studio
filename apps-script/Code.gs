// Game Studio backend. Standalone Apps Script, deploy as web app:
// Execute as: Me. Who has access: Anyone.
// Fill in the three constants below. Never commit the filled copy.
const TOKEN = 'PASTE_TOKEN';
const SHEET_ID = 'PASTE_SHEET_ID';
const FOLDER_ID = 'PASTE_FOLDER_ID';

const TABS = {
  answers:    ['id', 'ts', 'who', 'questionId', 'value', 'status'],
  notes:      ['id', 'ts', 'who', 'targetId', 'text'],
  requests:   ['id', 'ts', 'who', 'title', 'what', 'when', 'why', 'milestone', 'status', 'reply'],
  sketches:   ['id', 'ts', 'who', 'title', 'caption', 'fileId', 'milestone'],
  milestones: ['id', 'ts', 'who', 'status']
};
// Tabs where every row has its own unique id (safe to skip a repeated send).
const UNIQUE_ID_TABS = { answers: true, notes: true, sketches: true };

function doGet(e) {
  return run_(function () {
    const p = (e && e.parameter) || {};
    if (p.k !== TOKEN) return { ok: false, error: 'bad-token' };
    if (p.action !== 'all') return { ok: false, error: 'unknown-action' };
    const data = {};
    Object.keys(TABS).forEach(function (tab) { data[tab] = readTab_(tab); });
    return { ok: true, data: data };
  });
}

function doPost(e) {
  return run_(function () {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.k !== TOKEN) return { ok: false, error: 'bad-token' };
    if (body.action === 'append') return append_(body.tab, body.row);
    if (body.action === 'upload') return upload_(body.name, body.dataUrl);
    return { ok: false, error: 'unknown-action' };
  });
}

function run_(fn) {
  let out;
  try { out = fn(); } catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(tab) {
  if (!TABS[tab]) throw new Error('unknown tab: ' + tab);
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(tab);
  if (!sh) {
    sh = ss.insertSheet(tab);
    sh.getRange(1, 1, 1, TABS[tab].length).setValues([TABS[tab]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readTab_(tab) {
  const sh = sheet_(tab);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const cols = TABS[tab];
  const vals = sh.getRange(2, 1, last - 1, cols.length).getValues();
  return vals.map(function (r) {
    const o = {};
    cols.forEach(function (c, i) {
      const v = r[i];
      o[c] = v instanceof Date ? v.toISOString() : (v === null || v === undefined ? '' : String(v));
    });
    return o;
  });
}

function append_(tab, row) {
  if (!TABS[tab]) return { ok: false, error: 'unknown tab: ' + tab };
  if (!row || typeof row !== 'object') return { ok: false, error: 'missing row' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(tab);
    const cols = TABS[tab];
    if (UNIQUE_ID_TABS[tab] && row.id) {
      const last = sh.getLastRow();
      if (last > 1) {
        const ids = sh.getRange(2, 1, last - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]) === String(row.id)) return { ok: true, row: row, duplicate: true };
        }
      }
    }
    const out = {};
    cols.forEach(function (c) {
      let v = row[c] === undefined || row[c] === null ? '' : String(row[c]);
      if (v.length > 45000) v = v.slice(0, 45000);
      out[c] = v;
    });
    out.ts = new Date().toISOString();
    const rng = sh.getRange(sh.getLastRow() + 1, 1, 1, cols.length);
    rng.setNumberFormat('@'); // plain text, so nothing is read as a formula
    rng.setValues([cols.map(function (c) { return out[c]; })]);
    return { ok: true, row: out };
  } finally {
    lock.releaseLock();
  }
}

function upload_(name, dataUrl) {
  const m = /^data:(image\/[a-zA-Z+.-]+);base64,(.+)$/.exec(dataUrl || '');
  if (!m) return { ok: false, error: 'not an image' };
  const bytes = Utilities.base64Decode(m[2]);
  const safeName = String(name || 'sketch').replace(/[^\w.\-]/g, '_').slice(0, 80);
  const blob = Utilities.newBlob(bytes, m[1], safeName);
  const file = DriveApp.getFolderById(FOLDER_ID).createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, fileId: file.getId() };
}
