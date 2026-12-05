// Small helpers. All text goes in through textContent / text nodes, never innerHTML.
window.GS = window.GS || {};
(function (GS) {
  function append(parent, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(parent, k); }); return; }
    parent.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }

  GS.el = function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'value') n.value = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(n, arguments[i]);
    return n;
  };

  GS.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  GS.fmtDate = function (ts) {
    var d = new Date(ts);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' +
      d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };

  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    questions: 'M9.2 9a3 3 0 1 1 4.3 2.7c-.9.5-1.5 1.2-1.5 2.3 M12 17.6v.01 M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 0 0-17 0',
    doc: 'M6 3h9l4 4v14H6z M15 3v4h4 M9 12h7 M9 16h7',
    sketch: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z M13.5 7l3.5 3.5',
    request: 'M4 5h16v11H10l-5 4v-4H4z M8 9h8 M8 12h5',
    milestone: 'M6 21V4 M6 5h11l-2.2 4L17 13H6',
    lock: 'M6 11h12v9H6z M9 11V8a3 3 0 0 1 6 0v3',
    back: 'M15 5l-7 7 7 7',
    check: 'M5 12.5l4.5 4.5L19 7',
    plus: 'M12 5v14 M5 12h14',
    x: 'M6 6l12 12 M18 6L6 18',
    menu: 'M4 7h16 M4 12h16 M4 17h16',
    tune: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M13 4v6 M7 14v6',
    play: 'M7 4.5l13 7.5-13 7.5z',
    image: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9.5v.01',
    level: 'M3 20h18 M3 20v-5h5v5 M11 20v-9h4 M17 20v-3h4 M14 7h4 M5 9l2-3 2 3',
    undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
    redo: 'M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3',
    minus: 'M5 12h14',
    trash: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3',
    pen: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
    move: 'M12 3v18 M3 12h18 M9 6l3-3 3 3 M9 18l3 3 3-3 M6 9l-3 3 3 3 M18 9l3 3-3 3',
    resize: 'M4 9V4h5 M20 15v5h-5 M4 4l7 7 M20 20l-7-7',
    up: 'M6 15l6-6 6 6',
    down: 'M6 9l6 6 6-6',
    boss: 'M4 9l3 3 5-7 5 7 3-3-2 10H6z M9 16h6',
    roadmap: 'M4 20.5c1-4.5 4-5 7-6.5s4-3 4-6 M15 2.5v6 M15 2.5h5.5l-1.6 1.8 1.6 1.8H15 M3 20.5h3',
    map: 'M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z M9 4v13.5 M15 6.5V20',
    flag: 'M6 21V4 M6 4.5h11l-2 3.5 2 3.5H6',
    copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
    coins:'M4 7c0-1.7 3-3 6.5-3S17 5.3 17 7s-3 3-6.5 3S4 8.7 4 7z M4 7v4c0 1.7 3 3 6.5 3 M17 7v2 M8 15c0-1.7 3-3 6-3s6 1.3 6 3-3 3-6 3-6-1.3-6-3z M8 15v3c0 1.7 3 3 6 3s6-1.3 6-3v-3'
  };
  GS.icon = function icon(name, size) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size || 24);
    s.setAttribute('height', size || 24);
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONS[name] || '');
    s.appendChild(p);
    return s;
  };

  // The hanko seal: vermilion square with a check cut into it.
  GS.seal = function seal(cls) {
    var wrap = GS.el('span', { class: 'seal ' + (cls || ''), 'aria-hidden': 'true' });
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M6 12.8l4 4.2 8-9.6');
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '3.2');
    p.setAttribute('stroke-linecap', 'square');
    s.appendChild(p);
    wrap.appendChild(s);
    return wrap;
  };

  // Native <dialog> helpers.
  GS.confirm = function (o) {
    return new Promise(function (resolve) {
      if (!window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal) {
        resolve(window.confirm(o.title + '\n' + (o.body || ''))); return;
      }
      var dlg = GS.el('dialog', { class: 'dlg', 'aria-label': o.title });
      var result = false;
      dlg.appendChild(GS.el('h2', { text: o.title }));
      if (o.body) dlg.appendChild(GS.el('p', { text: o.body }));
      dlg.appendChild(GS.el('div', { class: 'row end' },
        GS.el('button', { class: 'btn ghost', type: 'button', text: o.cancel || 'Not yet', onclick: function () { dlg.close(); } }),
        GS.el('button', { class: 'btn seal-btn', type: 'button', text: o.ok || 'OK', onclick: function () { result = true; dlg.close(); } })));
      dlg.addEventListener('close', function () { dlg.remove(); resolve(result); });
      document.body.appendChild(dlg);
      dlg.showModal();
    });
  };

  GS.dialog = function (title, content) {
    var dlg = GS.el('dialog', { class: 'dlg wide', 'aria-label': title });
    dlg.appendChild(GS.el('button', { class: 'btn ghost close', type: 'button', 'aria-label': 'Close', onclick: function () { dlg.close(); } }, GS.icon('x')));
    dlg.appendChild(content);
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    return dlg;
  };

  // Resize a picked image to max 1600px on the long side, as JPEG.
  GS.resizeImage = function (file, max) {
    max = max || 1600;
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k));
        c.height = Math.max(1, Math.round(h * k));
        var g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("That picture can't be opened. Try a photo or a screenshot instead."));
      };
      img.src = url;
    });
  };
})(window.GS);
