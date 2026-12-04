// One renderer per question type: build (editable), view (read-only), missing (what blocks locking).
(function (GS) {
  var el = GS.el;

  function frameParts(q) { return q.frame.split('___'); }

  var I = GS.inputs = {
    blank: function (q) {
      switch (q.type) {
        case 'words': return { words: Array(q.n).fill('') };
        case 'text': return q.frame ? { parts: Array(frameParts(q).length - 1).fill(''), text: '' } : { text: '' };
        case 'choice': return { choice: '', own: '', why: '' };
        case 'rename': return { rows: {} };
        case 'sketch': return { sketchId: '', caption: '' };
        case 'list': return { items: [] };
      }
      return {};
    },
    normalize: function (q, v) { return Object.assign(I.blank(q), v || {}); },

    missing: function (q, v) {
      v = I.normalize(q, v);
      var t = function (s) { return String(s || '').trim(); };
      switch (q.type) {
        case 'words':
          return v.words.filter(function (w) { return !t(w); }).length ? 'Fill in all ' + q.n + ' words.' : '';
        case 'text':
          if (q.frame) return v.parts.filter(function (p) { return !t(p); }).length ? 'Fill in every blank in the sentence.' : '';
          return t(v.text) ? '' : 'Write your answer first.';
        case 'choice':
          if (!v.choice) return 'Pick one option first.';
          if (v.choice === 'own' && !t(v.own)) return 'Write your own idea, or pick one of the others.';
          return t(v.why) ? '' : 'Tell us why you picked it.';
        case 'rename':
          var bad = q.rows.filter(function (r) {
            var x = v.rows[r.old] || {};
            return !t(x.name) || t(x.name).toLowerCase() === r.old.toLowerCase() || !x.ours;
          }).length;
          return bad ? bad + ' of ' + q.rows.length + ' still need a new name and a tick.' : '';
        case 'sketch':
          return v.sketchId ? '' : 'Add your drawing first.';
        case 'list':
          return v.items.length ? '' : 'Add at least one idea.';
      }
      return '';
    },

    build: function (q, v, o) {
      v = v || {};
      var base = I.blank(q);
      Object.keys(base).forEach(function (k) { if (v[k] === undefined) v[k] = base[k]; }); // fill in place so edits reach the caller
      var dis = !!o.disabled;
      function changed(now) { o.onChange(v, !!now); }
      var wrap = el('div', { class: 'input input-' + q.type });

      if (q.type === 'words') {
        var row = el('div', { class: 'words' });
        v.words.forEach(function (w, i) {
          row.appendChild(el('input', {
            class: 'field', type: 'text', maxlength: 30, value: w, 'aria-label': 'Word ' + (i + 1),
            placeholder: (q.placeholders || [])[i] || '', disabled: dis,
            oninput: function (e) { v.words[i] = e.target.value; changed(); }
          }));
        });
        wrap.appendChild(row);
      }

      else if (q.type === 'text' && q.frame) {
        var segs = frameParts(q);
        var p = el('p', { class: 'frame' });
        function recompose() { v.text = segs.map(function (s, i) { return s + (i < v.parts.length ? (v.parts[i].trim() || '___') : ''); }).join(''); }
        segs.forEach(function (s, i) {
          p.appendChild(document.createTextNode(s));
          if (i < v.parts.length) {
            p.appendChild(el('input', {
              class: 'blank', type: 'text', value: v.parts[i], 'aria-label': 'Blank ' + (i + 1),
              size: 12, disabled: dis,
              oninput: function (e) { v.parts[i] = e.target.value; recompose(); changed(); }
            }));
          }
        });
        wrap.appendChild(p);
      }

      else if (q.type === 'text') {
        wrap.appendChild(q.short
          ? el('input', { class: 'field big', type: 'text', maxlength: 80, value: v.text, placeholder: q.placeholder || '', 'aria-label': q.title, disabled: dis,
              oninput: function (e) { v.text = e.target.value; changed(); } })
          : el('textarea', { class: 'field', rows: 5, placeholder: q.placeholder || '', 'aria-label': q.title, disabled: dis,
              oninput: function (e) { v.text = e.target.value; changed(); } }, v.text));
      }

      else if (q.type === 'choice') {
        var group = el('div', { class: 'choices', role: 'radiogroup', 'aria-label': q.title });
        var opts = q.options.slice();
        if (q.allowOwn) opts.push({ id: 'own', label: 'My own idea', consequence: 'Write it below. Then think about what it does to the player.' });
        var ownInput = null;
        opts.forEach(function (op) {
          var radio = el('input', { type: 'radio', name: 'c-' + q.id, value: op.id, disabled: dis,
            onchange: function () { v.choice = op.id; changed(); } });
          if (v.choice === op.id) radio.checked = true;
          var body = el('span', { class: 'choice-body' },
            el('strong', { text: op.label }),
            el('span', { class: 'consequence', text: op.consequence }));
          if (op.id === 'own') {
            ownInput = el('input', { class: 'field', type: 'text', maxlength: 160, value: v.own, placeholder: 'Your idea', 'aria-label': 'Your own idea', disabled: dis,
              oninput: function (e) { v.own = e.target.value; v.choice = 'own'; radio.checked = true; changed(); } });
            body.appendChild(ownInput);
          }
          group.appendChild(el('label', { class: 'choice' }, radio, body));
        });
        wrap.appendChild(group);
        wrap.appendChild(el('label', { class: 'label', for: 'why-' + q.id, text: 'Why did you pick this?' }));
        wrap.appendChild(el('textarea', { class: 'field', id: 'why-' + q.id, rows: 3, disabled: dis, placeholder: 'Because...',
          oninput: function (e) { v.why = e.target.value; changed(); } }, v.why));
      }

      else if (q.type === 'rename') {
        var tb = el('tbody');
        q.rows.forEach(function (r) {
          var cur = v.rows[r.old] || (v.rows[r.old] = { name: '', ours: false });
          var oldCell = el('td', { class: 'old', 'data-label': 'Old name' }, el('span', { text: r.old }), r.hint ? el('small', { text: r.hint }) : null);
          var inp = el('input', { class: 'field', type: 'text', maxlength: 40, value: cur.name, 'aria-label': 'New name for ' + r.old, placeholder: 'New name', disabled: dis,
            oninput: function (e) { cur.name = e.target.value; changed(); } });
          var cb = el('input', { type: 'checkbox', 'aria-label': 'Is this ours, not from another game? ' + r.old, disabled: dis,
            onchange: function (e) { cur.ours = e.target.checked; changed(); } });
          if (cur.ours) cb.checked = true;
          tb.appendChild(el('tr', null, oldCell,
            el('td', { 'data-label': 'Your new name' }, inp),
            el('td', { class: 'tick', 'data-label': 'Ours?' }, el('label', { class: 'tickbox' }, cb, el('span', { text: 'Ours' })))));
        });
        wrap.appendChild(el('table', { class: 'rename' },
          el('thead', null, el('tr', null, el('th', { text: 'Old name' }), el('th', { text: 'Your new name' }), el('th', { text: 'Is this ours, not from another game?' }))),
          tb));
      }

      else if (q.type === 'sketch') {
        var msg = el('p', { class: 'inline-msg', role: 'status' });
        var prev = el('div', { class: 'sketch-prev' });
        function showPrev() {
          prev.textContent = '';
          var s = v.sketchId ? GS.data.sketch(v.sketchId) : null;
          if (s) {
            var src = GS.api.imgUrl(s);
            prev.appendChild(el('img', { src: src, alt: 'Your drawing: ' + (s.title || 'sketch') }));
            if (!s.fileId) prev.appendChild(el('span', { class: 'chip waiting', text: 'Waiting to upload' }));
          } else if (v.sketchId) {
            prev.appendChild(el('p', { class: 'muted', text: 'Your drawing is saved, but this iPad cannot show it yet.' }));
          }
        }
        var file = el('input', { type: 'file', accept: 'image/*', class: 'file-in', disabled: dis,
          onchange: async function (e) {
            var f = e.target.files && e.target.files[0];
            if (!f) return;
            msg.textContent = 'Getting your drawing ready...';
            try {
              var url = await GS.resizeImage(f, 1600);
              var id = GS.uid();
              GS.api.addSketch({ id: id, who: GS.who || 'jayden', title: q.sketchTitle || 'Hero sketch', caption: v.caption || '', fileId: '', milestone: q.milestone }, url);
              v.sketchId = id; msg.textContent = '';
              showPrev(); drawBook(); changed(true);
            } catch (err) { msg.textContent = err.message; }
            e.target.value = '';
          } });
        wrap.appendChild(el('label', { class: 'btn file-btn' + (dis ? ' off' : '') }, GS.icon('image'), el('span', { text: v.sketchId ? 'Choose a different drawing' : 'Choose a drawing' }), file));
        wrap.appendChild(msg);
        showPrev();
        wrap.appendChild(prev);
        var book = el('div', { class: 'book-pick' });
        function drawBook() {
          book.textContent = '';
          var all = GS.data.sketches();
          if (dis || !all.length) return;
          book.appendChild(el('p', { class: 'label', text: 'Or pick from my Sketchbook' }));
          var row = el('ul', { class: 'book-thumbs' });
          all.forEach(function (s) {
            var src = GS.api.imgUrl(s);
            var on = v.sketchId === s.id;
            row.appendChild(el('li', null, el('button', { class: 'book-thumb' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-label': 'Use ' + (s.title || 'drawing'),
              onclick: function () { v.sketchId = s.id; showPrev(); drawBook(); changed(true); } },
              src ? el('img', { src: src, alt: '' }) : el('span', { class: 'noimg', text: 'No preview' }),
              el('span', { class: 'cap', text: s.title || 'Drawing' }))));
          });
          book.appendChild(row);
        }
        drawBook();
        wrap.appendChild(book);
        wrap.appendChild(el('label', { class: 'label', for: 'cap-' + q.id, text: 'Caption' }));
        wrap.appendChild(el('textarea', { class: 'field', id: 'cap-' + q.id, rows: 2, disabled: dis, placeholder: 'What should people notice?',
          oninput: function (e) { v.caption = e.target.value; changed(); } }, v.caption));
      }

      else if (q.type === 'list') {
        var ul = el('ul', { class: 'list-items' });
        function draw() {
          ul.textContent = '';
          v.items.forEach(function (it, i) {
            ul.appendChild(el('li', null, el('span', { text: it }),
              dis ? null : el('button', { class: 'btn ghost small', type: 'button', 'aria-label': 'Remove ' + it, onclick: function () { v.items.splice(i, 1); draw(); changed(); } }, GS.icon('x', 18), el('span', { text: 'Remove' }))));
          });
          if (!v.items.length) ul.appendChild(el('li', { class: 'muted empty', text: 'Nothing parked yet.' }));
        }
        draw();
        var add = el('input', { class: 'field', type: 'text', maxlength: 160, placeholder: q.placeholder || 'Type an idea', 'aria-label': 'New idea', disabled: dis });
        function addIt() {
          var t = add.value.trim();
          if (!t) return;
          v.items.push(t); add.value = ''; draw(); changed(); add.focus();
        }
        add.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addIt(); } });
        wrap.appendChild(ul);
        if (!dis) wrap.appendChild(el('div', { class: 'add-row' }, add, el('button', { class: 'btn', type: 'button', onclick: addIt }, GS.icon('plus', 20), el('span', { text: q.addLabel || 'Add' }))));
      }
      return wrap;
    },

    view: function (q, v) {
      v = I.normalize(q, v);
      var n = el('div', { class: 'view view-' + q.type });
      if (q.type === 'words') {
        var r = el('p', { class: 'words-view' });
        v.words.forEach(function (w) { r.appendChild(el('span', { class: 'word', text: w })); });
        n.appendChild(r);
      } else if (q.type === 'text') {
        n.appendChild(el('p', { class: q.frame ? 'frame-view' : '', text: q.frame ? v.text : v.text }));
      } else if (q.type === 'choice') {
        var op = q.options.filter(function (o) { return o.id === v.choice; })[0];
        var label = v.choice === 'own' ? 'My own idea: ' + v.own : (op ? op.label : '');
        n.appendChild(el('p', null, el('strong', { text: label })));
        if (v.why) n.appendChild(el('p', { class: 'because', text: 'Because ' + v.why.replace(/^because\s+/i, '') }));
      } else if (q.type === 'rename') {
        var t = el('table', { class: 'rename-view' });
        q.rows.forEach(function (row) {
          var x = v.rows[row.old] || {};
          t.appendChild(el('tr', null, el('td', { class: 'old', text: row.old }), el('td', { text: x.name || 'Not decided yet' })));
        });
        n.appendChild(t);
      } else if (q.type === 'sketch') {
        var s = v.sketchId ? GS.data.sketch(v.sketchId) : null;
        if (s && GS.api.imgUrl(s)) n.appendChild(el('img', { class: 'doc-img', src: GS.api.imgUrl(s), alt: 'Drawing: ' + (s.title || 'hero') }));
        if (v.caption) n.appendChild(el('p', { class: 'because', text: v.caption }));
        if (!s) n.appendChild(el('p', { class: 'muted', text: 'The drawing is not available on this iPad yet.' }));
      } else if (q.type === 'list') {
        var ul = el('ul', { class: 'plain' });
        v.items.forEach(function (it) { ul.appendChild(el('li', { text: it })); });
        n.appendChild(ul);
      }
      return n;
    },

    // A short plain-text summary (for history lists).
    summary: function (q, v) {
      v = I.normalize(q, v);
      switch (q.type) {
        case 'words': return v.words.filter(Boolean).join(', ');
        case 'text': return q.frame ? v.text : v.text;
        case 'choice':
          var op = q.options.filter(function (o) { return o.id === v.choice; })[0];
          return (v.choice === 'own' ? 'Own idea: ' + v.own : (op ? op.label : '')) + (v.why ? ' (' + v.why + ')' : '');
        case 'rename': return q.rows.map(function (r) { return (v.rows[r.old] || {}).name; }).filter(Boolean).join(', ');
        case 'sketch': return v.sketchId ? 'Drawing' + (v.caption ? ': ' + v.caption : '') : '';
        case 'list': return v.items.join(', ');
      }
      return '';
    }
  };
})(window.GS);
