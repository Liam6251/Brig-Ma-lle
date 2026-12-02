/* =============================================================
   BRIG MAËLLE · pictures in "Écrire" (Mes notes → the notebook)
   -------------------------------------------------------------
   Owner: "she can toggle an option so the picture takes space and the
   text wraps around it".

   A picture of the notebook = an entry of notes.pics (saved with the note):
     { id, f, mode, side, w, a, r, x, y, caption? }
       id    its own name ("p…")
       f     the FILE id (BM.noteImages, js/note-images.js)
       mode  'wrap' = "Le texte contourne l'image" ON: the picture sits IN the
                      text (one U+FFFC character = its anchor) and the text
                      flows around it (CSS float + shape-outside).
             'free' = switch OFF: the picture floats ABOVE the page at x / y,
                      the text does not move.
       side  'left' | 'right' | 'center' (wrap only; center = text above + below)
       w     width, part of the text width (0.15 … 1)
       a     shape: height ÷ width of the picture
       r     rotation in degrees (wrap: quarter turns only)
       x, y  free only: left edge (part of the page width), top (px)

   It talks to the notebook through BM.notebook (js/revision.js part 6b):
   makeAnchor (the element shown for an anchor), afterRender, paste / drop
   hooks, getExtra / setExtra (the pictures travel in every undo step).

   Files are deleted for good only when she LEAVES the note (release()):
   then every file this note used and no picture uses any more is removed.
   (Until then ↶ / "Annuler" can still bring a picture back.)

   API: BM.notePics = { release(), addFiles(files) }
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});
  const MIN_W = 0.15;
  const MAX_W = 1;
  const MAX_PICS = 100;
  const SVG = 'http://www.w3.org/2000/svg';

  let api = null;              // BM.notebook (once js/revision.js is ready)
  let layer = null;            // the layer above the page (free pictures + the small bar)
  let bar = null;              // the small toolbar of the selected picture
  let dropLine = null;         // the thin line "the picture goes here" while moving
  let curKey = null;           // the note these pictures belong to
  let selId = null;            // the selected picture
  let frozen = null;           // see change(): the "before" state for one undo step
  let gesture = null;          // a move / resize / rotation in progress
  let lastTap = { id: null, t: 0 };
  const els = new Map();       // picture id → its element (kept, so the photo never flickers)
  const seen = new Set();      // file ids this note used (to delete unused ones when leaving)
  let lastPos = new Map();     // picture id → last place of its anchor in the text
  const cleaned = new WeakSet();
  const m = { cw: 600, pw: 700, padL: 0, line: 30 };   // sizes of the page (px)

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const quarter = (r) => ((Math.round(num(r, 0) / 90) % 4) + 4) % 4;

  /* ---------- 1. THE DATA ---------- */

  // Data from the device / sync is checked: bad numbers fixed, odd entries dropped
  function cleanPics(list) {
    const out = [];
    const ids = new Set();
    (Array.isArray(list) ? list : []).slice(0, MAX_PICS).forEach((p) => {
      if (!p || typeof p !== 'object') return;
      const id = String(p.id || '');
      const f = String(p.f || '');
      if (!/^[\w-]{1,60}$/.test(id) || !f || f.length > 120 || ids.has(id)) return;
      ids.add(id);
      const pic = {
        id,
        f,
        mode: p.mode === 'free' ? 'free' : 'wrap',
        side: ['left', 'right', 'center'].includes(p.side) ? p.side : 'right',
        w: clamp(num(p.w, 0.5), MIN_W, MAX_W),
        a: clamp(num(p.a, 0.75), 0.05, 20),
        r: ((num(p.r, 0) % 360) + 360) % 360,
        x: clamp(num(p.x, 0), 0, 1),
        y: clamp(num(p.y, 0), 0, 200000)
      };
      if (typeof p.caption === 'string' && p.caption) pic.caption = p.caption.slice(0, 200);
      out.push(pic);
    });
    return out;
  }

  const rec = () => (api ? api.record() : null);

  // The pictures of the open note (checked once per note)
  function pics() {
    const r = rec();
    if (!r) return [];
    if (!cleaned.has(r) || !Array.isArray(r.pics)) {
      r.pics = cleanPics(r.pics);
      cleaned.add(r);
    }
    return r.pics;
  }

  const findPic = (id) => pics().find((p) => p.id === id) || null;
  const hasAnchor = (id) => api.anchorPos(id) >= 0;
  const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  // She can write in the notebook right now (a note is open and loaded)
  const ready = () => !!(api && rec() && api.key() && api.el.contentEditable !== 'false');

  // What goes in an undo step: only pictures that really are on the page
  function extra() {
    return { pics: pics().filter((p) => p.mode === 'free' || hasAnchor(p.id)).map((p) => Object.assign({}, p)) };
  }

  /* One change = ONE undo step.
     mutate() changes notes.pics; textOp() (optional) changes the text through
     BM.notebook (it makes its own undo step: "frozen" makes that step's
     "before" state the real one, from before mutate()). */
  function change(mutate, textOp) {
    if (!ready()) return false;
    api.snapshot();                         // what she typed just before = its own step
    const before = extra();
    mutate();
    if (textOp) {
      frozen = before;
      try { textOp(); } finally { frozen = null; }
    } else api.snapshot();
    renderAll();
    api.contentChanged();
    return true;
  }

  /* ---------- 2. SIZES OF THE PAGE ---------- */
  function measure() {
    const el = api.el;
    const cs = getComputedStyle(el);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    m.padL = padL;
    m.pw = Math.max(80, api.pageEl.clientWidth);
    m.cw = Math.max(50, el.clientWidth - padL - padR);
    m.line = parseFloat(cs.lineHeight) || 30;
  }

  /* ---------- 3. DRAWING ---------- */

  // The element of a picture (made once, then only updated)
  function elFor(id) {
    let el = els.get(id);
    if (!el) {
      el = document.createElement('span');
      el.className = 'nb-pic';
      el.setAttribute('data-pic', id);
      el.contentEditable = 'false';
      els.set(id, el);
    }
    return el;
  }

  // The photo inside (or a soft empty box while the file is not here yet)
  function fillImage(el, pic) {
    const url = BM.noteImages ? BM.noteImages.url(pic.f) : null;
    let img = el.querySelector(':scope > .nb-pic__img');
    let ph = el.querySelector(':scope > .nb-pic__ph');
    if (url) {
      if (ph) ph.remove();
      if (!img) {
        img = document.createElement('img');
        img.className = 'nb-pic__img';
        img.draggable = false;
        img.decoding = 'async';
        el.prepend(img);
      }
      if (img.getAttribute('src') !== url) img.setAttribute('src', url);
      img.alt = pic.caption || 'Image';
    } else {
      if (img) img.remove();
      if (!ph) {
        ph = document.createElement('span');
        ph.className = 'nb-pic__ph';
        ph.appendChild(iconSvg('image'));
        el.prepend(ph);
      }
    }
  }

  // Size, side, rotation of one picture
  function fill(el, pic) {
    el.classList.remove('nb-pic--ghost');
    fillImage(el, pic);
    el.classList.toggle('is-selected', pic.id === selId);
    if (pic.mode === 'wrap') {
      const odd = quarter(pic.r) % 2 === 1;
      // Turned a quarter: the box is the turned picture (the text goes around what she sees)
      const bw = Math.min(1, odd ? pic.w * pic.a : pic.w);
      const ar = odd ? pic.a : 1 / pic.a;                    // box width ÷ height
      el.classList.remove('nb-pic--free', 'nb-pic--left', 'nb-pic--right', 'nb-pic--center');
      el.classList.add(`nb-pic--${pic.side}`);
      el.style.width = '';
      el.style.height = '';
      el.style.transform = '';
      el.style.setProperty('--bw', String(bw));
      el.style.setProperty('--ar', String(ar));
      el.style.setProperty('--iw', odd ? `${100 / pic.a}%` : '100%');
      el.style.setProperty('--r', `${quarter(pic.r) * 90}deg`);
      // "Centre": the text under it starts on a line of the notebook again
      if (pic.side === 'center') {
        const h = (bw * m.cw) / ar + 12;
        el.style.setProperty('--pad', `${Math.max(0, Math.ceil(h / m.line) * m.line - h)}px`);
      } else el.style.setProperty('--pad', '0px');
    } else {
      const W = pic.w * m.cw;
      el.classList.remove('nb-pic--left', 'nb-pic--right', 'nb-pic--center');
      el.classList.add('nb-pic--free');
      el.style.width = `${W}px`;
      el.style.height = `${W * pic.a}px`;
      el.style.transform = `translate(${pic.x * m.pw}px, ${pic.y}px) rotate(${pic.r}deg)`;
      el.style.setProperty('--iw', '100%');
      el.style.setProperty('--r', '0deg');
    }
    handles(el, pic);
  }

  // The handles of the selected picture (corners, and the rotation knob for free ones)
  function handles(el, pic) {
    const want = pic.id !== selId ? [] : pic.mode === 'free' ? ['tl', 'tr', 'bl', 'br', 'rot'] : ['br'];
    const have = Array.from(el.querySelectorAll(':scope > .nb-pic__h'));
    if (have.map((h) => h.dataset.picH).join() === want.join()) return;
    have.forEach((h) => h.remove());
    want.forEach((k) => {
      const h = document.createElement('span');
      h.className = `nb-pic__h nb-pic__h--${k}`;
      h.dataset.picH = k;
      h.setAttribute('aria-hidden', 'true');
      el.appendChild(h);
    });
  }

  // The free pictures, in their order (last = in front)
  function renderFree() {
    const list = pics();
    const free = list.filter((p) => p.mode === 'free');
    const ids = new Set(free.map((p) => p.id));
    Array.from(layer.querySelectorAll(':scope > .nb-pic')).forEach((el) => {
      if (!ids.has(el.getAttribute('data-pic'))) el.remove();
    });
    let bottom = 0;
    free.forEach((p) => {
      const el = elFor(p.id);
      // ↶ / ↷ in progress: the text already has its anchor again (setExtra comes
      // just after): never pull the picture out of the text
      if (api.el.contains(el) && hasAnchor(p.id)) return;
      fill(el, p);
      layer.insertBefore(el, bar);                         // (moves it: the order = the list)
      // Lowest point of the picture, even turned
      const W = p.w * m.cw;
      const H = W * p.a;
      const t = (p.r * Math.PI) / 180;
      const half = (Math.abs(H * Math.cos(t)) + Math.abs(W * Math.sin(t))) / 2;
      bottom = Math.max(bottom, p.y + H / 2 + half);
    });
    // The page grows so the lowest picture is always on it
    api.el.classList.toggle('has-free-pics', bottom > 0);
    api.el.style.setProperty('--nb-pics-bottom', `${Math.ceil(bottom)}px`);
  }

  // Everything again (after a load, an undo, a resize of the page...)
  function renderAll() {
    if (!api || !layer) return;
    measure();
    pics().forEach((p) => {
      if (p.mode !== 'wrap') return;
      const el = els.get(p.id);
      if (el && el.isConnected) fill(el, p);
    });
    renderFree();
    syncScroll();
    placeBar();
  }

  // "Agrandir": the text scrolls inside its box → the layer follows it
  function syncScroll() {
    const y = api.el.scrollTop || 0;
    layer.style.transform = y ? `translateY(${-y}px)` : '';
  }

  /* ---------- 4. HOOKS FOR THE NOTEBOOK ---------- */

  function sync() {
    const k = api ? api.key() : null;
    if (k !== curKey) { resetState(); curKey = k; }
  }

  // The element shown for the anchor of picture "id" (always the same element)
  function makeAnchor(id) {
    sync();
    if (!id) {
      const empty = document.createElement('span');
      empty.className = 'nb-pic nb-pic--ghost';
      return empty;
    }
    const el = elFor(id);
    const p = findPic(id);
    if (p && p.mode === 'wrap') {
      measure();
      fill(el, p);
    } else el.classList.add('nb-pic--ghost');            // unknown picture: takes no room
    return el;
  }

  function afterRender() {
    if (!layer) return;
    sync();
    renderFree();
    if (selId) placeBar();
  }

  function getExtra() {
    if (frozen) { const x = frozen; frozen = null; return x; }
    return extra();
  }

  function setExtra(x) {
    const r = rec();
    if (!r) return;
    r.pics = cleanPics(x && x.pics);
    cleaned.add(r);
    if (selId && !findPic(selId)) deselect(false);
    renderAll();
  }

  function onChange(info) {
    sync();
    if (info.reason === 'load') { onLoad(); return; }
    if (info.reason === 'input' || info.reason === 'edit') lostAnchors();
    rememberPlaces();
    if (selId) placeBar();
  }

  function rememberPlaces() {
    const next = new Map();
    pics().forEach((p) => { if (p.mode === 'wrap') next.set(p.id, api.anchorPos(p.id)); });
    lastPos = next;
  }

  // A note is open: pictures ready, files loaded
  function onLoad() {
    const list = pics();
    measure();                                             // the page width (m.cw) is needed just below
    // A "wrap" picture without its anchor (broken data): it becomes free at the top, never lost
    let y = 8;
    list.forEach((p) => {
      seen.add(p.f);
      if (p.mode === 'wrap' && !hasAnchor(p.id)) {
        p.mode = 'free';
        p.x = 0.05;
        p.y = y;
        y += p.w * m.cw * p.a + 16;
      }
    });
    rememberPlaces();
    renderAll();
    const key = curKey;
    if (BM.noteImages && key) BM.noteImages.load(key).then(() => { if (curKey === key) renderAll(); });
  }

  /* She deleted the anchor character (selection + typing, cut...): the
     picture goes too, with "Annuler" (↶ also brings it back). */
  function lostAnchors() {
    const list = pics();
    const gone = list.filter((p) => p.mode === 'wrap' && !hasAnchor(p.id));
    if (!gone.length) return;
    const r = rec();
    r.pics = list.filter((p) => !gone.includes(p));
    if (gone.some((p) => p.id === selId)) deselect(false);
    renderFree();
    const key = curKey;
    const back = gone.map((p) => ({ pic: Object.assign({}, p), pos: lastPos.has(p.id) ? lastPos.get(p.id) : -1 }));
    if (BM.toast) {
      BM.toast(gone.length > 1 ? `${gone.length} images supprimées.` : 'Image supprimée.', {
        action: 'Annuler',
        onAction: () => back.forEach((b) => restorePic(b.pic, -1, b.pos, key))
      });
    }
  }

  /* ---------- 5. ADDING PICTURES ---------- */

  // Start of the line around "pos" in the text
  const lineStart = (t, pos) => t.lastIndexOf('\n', pos - 1) + 1;
  // Never cut a word: back to the start of the word
  function wordStart(t, pos) {
    let p = clamp(pos, 0, t.length);
    while (p > 0 && !/[\s￼]/.test(t[p - 1])) p -= 1;
    return p;
  }

  /* A good place for a new picture near "pos":
     - never inside an emoji (a surrogate pair),
     - never in FRONT of a list sign: on a line "• text" or "2. text" the picture goes
       after the sign (and after the pictures already there), so the list stays a list.
     Same list signs as the notebook (LIST in js/revision.js). */
  const LINE_HEAD = /^￼*[ \t]*(?:• |☐ |☑ |\d+[.)] )?￼*/;
  function placeFor(t, pos) {
    let p = clamp(Math.floor(num(pos, 0)), 0, t.length);
    if (p > 0 && p < t.length && /[\uD800-\uDBFF]/.test(t[p - 1]) && /[\uDC00-\uDFFF]/.test(t[p])) p -= 1;
    const ls = lineStart(t, p);
    const le = t.indexOf('\n', ls);
    const head = LINE_HEAD.exec(t.slice(ls, le < 0 ? t.length : le));
    const headEnd = ls + (head ? head[0].length : 0);
    return p <= headEnd ? headEnd : p;
  }

  /* files → pictures in the text, one after the other.
     at = place in the text (null = start of the line of the cursor),
     side = 'left' | 'right' | 'center' (null = by its shape). */
  function addFiles(files, at, side) {
    if (!ready() || !BM.noteImages || !files || !files.length) return;
    const key = curKey;
    // at = a given place (drop); otherwise the line of the cursor, looked up when the picture
    // is really added (the text may have changed while the file was being prepared)
    const explicit = at !== null && at !== undefined && at >= 0;
    let n = 0;
    let tooMany = false;
    let chain = Promise.resolve();
    Array.from(files).slice(0, 20).forEach((file) => {
      chain = chain
        .then(() => BM.noteImages.add(key, file))
        .then((res) => {
          if (curKey !== key || !ready()) { BM.noteImages.remove(res.id); return; }   // she left the note
          if (pics().length >= MAX_PICS) {                  // too many pictures: the file just saved goes again
            BM.noteImages.remove(res.id);
            if (!tooMany && BM.toast) BM.toast('Trop d’images dans cette note.');
            tooMany = true;
            return;
          }
          const a = clamp(num(res.h, 1) / Math.max(1, num(res.w, 1)), 0.05, 20);
          const portrait = a > 1;
          const pic = {
            id: newId(),
            f: res.id,
            mode: 'wrap',
            side: side || (portrait ? 'right' : 'center'),
            w: portrait ? 0.4 : 0.6,
            a,
            r: 0,
            x: 0,
            y: 0
          };
          seen.add(res.id);
          // The place is worked out NOW, from the text and the cursor as they are at this moment
          const t = api.getModel().text;
          const base = explicit ? at + n : lineStart(t, api.getSel().start);
          const where = placeFor(t, base);
          n += 1;
          change(() => pics().push(pic), () => api.insertAnchor(pic.id, where, { focus: false }));
          select(pic.id);
        })
        .catch(() => { /* BM.noteImages already showed a message */ });
    });
  }

  /* The browser's "what is under this point" must see the TEXT, not the
     layer above it (free pictures, the small bar): for that moment the
     layer lets the pointer through (.is-probing = pointer-events: none;
     nothing moves on the page). */
  function underLayer(fn) {
    layer.classList.add('is-probing');
    try { return fn(); } finally { layer.classList.remove('is-probing'); }
  }

  // A point of the screen → a place in the text (-1 = not on the text)
  function offsetAt(x, y) {
    return underLayer(() => offsetAtRaw(x, y));
  }

  function offsetAtRaw(x, y) {
    let node = null;
    let off = 0;
    try {
      if (document.caretPositionFromPoint) {
        const c = document.caretPositionFromPoint(x, y);
        if (c) { node = c.offsetNode; off = c.offset; }
      } else if (document.caretRangeFromPoint) {
        const r = document.caretRangeFromPoint(x, y);
        if (r) { node = r.startContainer; off = r.startOffset; }
      }
    } catch (e) { node = null; }
    if (!node || !api.el.contains(node)) return -1;
    // The notebook knows how to turn the browser's selection into a place: borrow it
    const ws = window.getSelection();
    const saved = ws.rangeCount ? ws.getRangeAt(0).cloneRange() : null;
    let at = -1;
    try {
      const rg = document.createRange();
      rg.setStart(node, off);
      rg.collapse(true);
      ws.removeAllRanges();
      ws.addRange(rg);
      at = api.getSel().start;
    } catch (e) { at = -1; }
    ws.removeAllRanges();
    if (saved) ws.addRange(saved);
    return at;
  }

  // Where is x on the text line: left third / middle / right third
  function sideAt(clientX, w) {
    const box = api.el.getBoundingClientRect();
    const rel = (clientX - box.left - m.padL) / m.cw;
    if (rel < 1 / 3) return 'left';
    if (rel > 2 / 3) return 'right';
    return w === undefined || w > 0.7 ? 'center' : null;
  }

  function onPasteImages(files) {
    if (!ready()) return false;
    addFiles(files, null, null);
    return true;
  }

  function onDropImages(files, e) {
    if (!ready()) return;
    measure();
    const t = api.getModel().text;
    let pos = offsetAt(e.clientX, e.clientY);
    pos = pos < 0 ? t.length : wordStart(t, pos);
    addFiles(files, pos, sideAt(e.clientX));
  }

  /* ---------- 6. SELECTING A PICTURE + ITS SMALL TOOLBAR ---------- */

  function select(id) {
    const p = findPic(id);
    if (!p) return;
    if (selId && selId !== id) deselect(false);
    selId = id;
    const el = elFor(id);
    fill(el, p);
    placeBar(true);
    const first = bar.querySelector('[data-pic-act="wrap"]');
    if (first) first.focus({ preventScroll: true });   // Suppr / Échap work, the text keeps its cursor
  }

  // back = put the cursor back in the text (Échap)
  function deselect(back) {
    if (!selId) return;
    const id = selId;
    selId = null;
    const el = els.get(id);
    const p = findPic(id);
    if (el) {
      el.classList.remove('is-selected');
      if (p) handles(el, p); else el.querySelectorAll('.nb-pic__h').forEach((h) => h.remove());
    }
    if (bar) bar.hidden = true;
    if (back && ready()) {
      const pos = api.anchorPos(id);
      api.el.focus({ preventScroll: true });
      if (pos >= 0) api.setSel(pos + 1);
      else { const s = api.getSel(); api.setSel(s.start, s.end); }
    }
  }

  // Small inline icons (fixed drawings, never her text)
  const ICONS = {
    left: ['M4 6h16', 'M14 10h6', 'M14 14h6', 'M4 18h16', 'M4 10h6v4H4z'],
    center: ['M4 5h16', 'M8 9h8v6H8z', 'M4 19h16'],
    right: ['M4 6h16', 'M4 10h6', 'M4 14h6', 'M4 18h16', 'M14 10h6v4h-6z'],
    minus: ['M5 12h14'],
    plus: ['M12 5v14', 'M5 12h14'],
    rotate: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
    front: ['M8 8h12v12H8z', 'M4 4h10v2', 'M4 4v10h2'],
    back: ['M4 4h12v12H4z', 'M18 8h2v12H8v-2'],
    copy: ['M8 8h12v12H8z', 'M16 8V4H4v12h4'],
    trash: ['M4 7h16', 'M9.5 7V4.5h5V7', 'M6 7l1 13h10l1-13'],
    image: ['M3 4h18v16H3z', 'M21 16l-5-5-9 9', 'M8 8.5h2v2H8z']
  };
  function iconSvg(name) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    (ICONS[name] || []).forEach((d) => {
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  function barBtn(act, label, iconName, text) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nb-pic-bar__btn';
    b.dataset.picAct = act;
    b.title = label;
    b.setAttribute('aria-label', label);
    if (iconName) b.appendChild(iconSvg(iconName));
    if (text) { const s = document.createElement('span'); s.textContent = text; b.appendChild(s); }
    return b;
  }

  function buildBar() {
    bar = document.createElement('div');
    bar.className = 'nb-pic-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Image');
    bar.hidden = true;

    // The switch first: "Le texte contourne l'image"
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'nb-pic-switch';
    sw.dataset.picAct = 'wrap';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', 'true');
    sw.title = 'Le texte contourne l’image';
    const track = document.createElement('span');
    track.className = 'nb-pic-switch__track';
    track.setAttribute('aria-hidden', 'true');
    track.appendChild(document.createElement('span')).className = 'nb-pic-switch__knob';
    const lab = document.createElement('span');
    lab.className = 'nb-pic-switch__label';
    lab.textContent = 'Texte autour';
    sw.append(track, lab);

    const group = (cls, list) => {
      const g = document.createElement('span');
      g.className = `nb-pic-bar__group ${cls || ''}`;
      list.forEach((b) => g.appendChild(b));
      return g;
    };
    bar.append(
      sw,
      group('nb-pic-bar__sides', [
        barBtn('left', 'Image à gauche', 'left'),
        barBtn('center', 'Image au centre', 'center'),
        barBtn('right', 'Image à droite', 'right')
      ]),
      group('', [barBtn('smaller', 'Plus petit', 'minus'), barBtn('bigger', 'Plus grand', 'plus'), barBtn('rotate', 'Pivoter', 'rotate')]),
      group('nb-pic-bar__order', [barBtn('front', 'Devant', 'front'), barBtn('back', 'Derrière', 'back')]),
      group('', [barBtn('dup', 'Dupliquer', 'copy'), barBtn('delete', 'Supprimer l’image', 'trash')])
    );
    bar.addEventListener('click', onBarClick);
    // A tap on the bar never moves the text cursor
    bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    return bar;
  }

  // The bar shows the right buttons, above (or under) the picture, inside the page
  function placeBar(appear) {
    if (!bar) return;
    const p = selId ? findPic(selId) : null;
    const el = selId ? els.get(selId) : null;
    if (!p || !el || !el.isConnected) { if (selId && !p) deselect(false); bar.hidden = true; return; }
    const wrap = p.mode === 'wrap';
    bar.querySelector('[data-pic-act="wrap"]').setAttribute('aria-checked', String(wrap));
    bar.querySelector('.nb-pic-bar__sides').hidden = !wrap;
    bar.querySelector('.nb-pic-bar__order').hidden = wrap;
    ['left', 'center', 'right'].forEach((s) => bar.querySelector(`[data-pic-act="${s}"]`).setAttribute('aria-pressed', String(wrap && p.side === s)));
    bar.querySelector('[data-pic-act="smaller"]').disabled = p.w <= MIN_W + 0.001;
    bar.querySelector('[data-pic-act="bigger"]').disabled = p.w >= MAX_W - 0.001;
    const wasHidden = bar.hidden;
    bar.hidden = false;
    if (appear || wasHidden) { bar.classList.remove('is-in'); void bar.offsetWidth; bar.classList.add('is-in'); }
    const lr = layer.getBoundingClientRect();
    const br = el.getBoundingClientRect();
    const bw = bar.offsetWidth;
    const bh = bar.offsetHeight;
    const gap = p.mode === 'free' ? 52 : 12;              // free: room for the rotation knob
    const left = clamp(br.left - lr.left + br.width / 2 - bw / 2, 8, Math.max(8, m.pw - bw - 8));
    let top = br.top - lr.top - bh - gap;
    if (top < 8) top = br.bottom - lr.top + 14;
    bar.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  function onBarClick(e) {
    const b = e.target.closest('[data-pic-act]');
    if (!b || !selId) return;
    const p = findPic(selId);
    if (!p) return;
    const act = b.dataset.picAct;
    const keepFocus = () => { const again = bar.querySelector(`[data-pic-act="${act}"]`); if (again && !bar.hidden) again.focus({ preventScroll: true }); };
    if (act === 'wrap') toggleWrap(p);
    else if (act === 'left' || act === 'center' || act === 'right') change(() => { p.side = act; });
    else if (act === 'smaller' || act === 'bigger') resizeBy(p, act === 'bigger' ? 0.1 : -0.1);
    else if (act === 'rotate') rotateBy(p);
    else if (act === 'front' || act === 'back') reorder(p, act === 'front');
    else if (act === 'dup') { duplicate(p); return; }
    else if (act === 'delete') { removePic(p.id); return; }
    keepFocus();
  }

  /* ---------- 7. ACTIONS ---------- */

  // The switch "Texte autour": wrap ↔ free, the picture stays where she sees it
  function toggleWrap(p) {
    const el = els.get(p.id);
    if (!el) return;
    measure();
    const lr = layer.getBoundingClientRect();
    const br = el.getBoundingClientRect();
    const cx = br.left + br.width / 2;
    const cy = br.top + br.height / 2;
    if (p.mode === 'wrap') {
      const W = p.w * m.cw;
      const H = W * p.a;
      const x = clamp((cx - lr.left - W / 2) / m.pw, 0, Math.max(0, (m.pw - W) / m.pw));
      const y = Math.max(0, cy - lr.top - H / 2);
      change(() => { p.mode = 'free'; p.x = x; p.y = y; }, () => api.removeAnchor(p.id, { focus: false }));
    } else {
      // The text place under the middle of the picture (the picture itself must not be "hit")
      let pos = offsetAt(cx, cy);
      const t = api.getModel().text;
      pos = pos < 0 ? t.length : wordStart(t, pos);
      const side = p.w > 0.7 ? 'center' : (cx - api.el.getBoundingClientRect().left - m.padL) / m.cw < 0.5 ? 'left' : 'right';
      change(() => { p.mode = 'wrap'; p.side = side; p.r = quarter(p.r) * 90; }, () => api.insertAnchor(p.id, placeFor(t, pos), { focus: false }));
    }
    placeBar();
  }

  // Plus petit / plus grand (free: the middle stays in place)
  function resizeBy(p, d) {
    const w = clamp(Math.round((p.w + d) * 100) / 100, MIN_W, MAX_W);
    if (w === p.w) return;
    change(() => {
      if (p.mode === 'free') {
        const W0 = p.w * m.cw;
        const W1 = w * m.cw;
        p.x = clamp(p.x + (W0 - W1) / 2 / m.pw, 0, Math.max(0, (m.pw - W1) / m.pw));
        p.y = Math.max(0, p.y + ((W0 - W1) * p.a) / 2);
      }
      p.w = w;
    });
  }

  function rotateBy(p) {
    change(() => { p.r = ((Math.round(p.r / 90) * 90 + 90) % 360 + 360) % 360; });
  }

  // Devant / derrière (free pictures): the order of the list
  function reorder(p, front) {
    change(() => {
      const list = pics();
      list.splice(list.indexOf(p), 1);
      if (front) list.push(p); else list.unshift(p);
    });
  }

  // A copy (same file: it is deleted only when no picture uses it any more)
  function duplicate(p) {
    const copy = Object.assign({}, p, { id: newId() });
    if (p.mode === 'free') {
      copy.x = clamp(p.x + 24 / m.pw, 0, Math.max(0, 1 - (p.w * m.cw) / m.pw));
      copy.y = p.y + 24;
      change(() => pics().push(copy));
    } else {
      const at = api.anchorPos(p.id);
      change(() => pics().push(copy), () => api.insertAnchor(copy.id, at < 0 ? undefined : at + 1, { focus: false }));
    }
    select(copy.id);
  }

  // Supprimer, with "Annuler"
  function removePic(id) {
    const p = findPic(id);
    if (!p) return;
    const list = pics();
    const idx = list.indexOf(p);
    const pos = api.anchorPos(id);
    const copy = Object.assign({}, p);
    const key = curKey;
    deselect(false);
    const drop = () => { const l = pics(); const i = l.findIndex((x) => x.id === id); if (i >= 0) l.splice(i, 1); };
    if (p.mode === 'wrap' && pos >= 0) change(drop, () => api.removeAnchor(id, { focus: false }));
    else change(drop);
    // (no focus() here: on a tablet it would open the keyboard; the cursor only goes back to where the picture was)
    if (ready() && pos >= 0) api.setSel(pos);
    if (BM.toast) BM.toast('Image supprimée.', { action: 'Annuler', onAction: () => restorePic(copy, idx, pos, key) });
  }

  // "Annuler": the picture comes back where it was
  function restorePic(pic, idx, pos, key) {
    if (curKey !== key || !ready()) {
      if (BM.toast) BM.toast('La note a été fermée : l’image ne peut plus revenir.');
      return;
    }
    if (findPic(pic.id)) return;                           // already back (↶)
    // The photo file must still exist (it may have been deleted since): no empty picture
    if (!BM.noteImages || !BM.noteImages.has(pic.f)) {
      if (BM.toast) BM.toast('Le fichier de l’image n’est plus là : elle ne peut plus revenir.');
      return;
    }
    const p = Object.assign({}, pic);
    const add = () => { const l = pics(); l.splice(idx < 0 ? l.length : Math.min(idx, l.length), 0, p); };
    if (p.mode === 'wrap') {
      const len = api.getModel().text.length;
      change(add, () => api.insertAnchor(p.id, pos < 0 ? len : clamp(pos, 0, len), { focus: false }));
    } else change(add);
    select(p.id);
  }

  // Big view (the lightbox of "Docs et photos")
  function openBig(p) {
    const url = BM.noteImages ? BM.noteImages.url(p.f) : null;
    if (url && api.openPhoto) api.openPhoto(url, p.caption || 'Image');
  }

  /* ---------- 8. FINGER / MOUSE: select, move, resize, turn ---------- */

  function onPointerDown(e) {
    if (!ready() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (bar && bar.contains(e.target)) return;
    const el = e.target.closest ? e.target.closest('.nb-pic') : null;
    const id = el && api.pageEl.contains(el) ? el.getAttribute('data-pic') : null;
    const p = id ? findPic(id) : null;
    if (!p || el.classList.contains('nb-pic--ghost')) { if (selId) deselect(false); return; }
    e.preventDefault();                                    // no text cursor, no text selection
    const handle = e.target.closest('[data-pic-h]');
    const wasSel = selId === id;
    if (!wasSel) select(id);
    // Touch on a picture not selected yet: this tap only selects it (the page can still scroll)
    if (!wasSel && e.pointerType === 'touch') { gesture = { id, tapOnly: true, x0: e.clientX, y0: e.clientY, pid: e.pointerId, moved: false }; listen(true); return; }
    measure();
    const br = el.getBoundingClientRect();
    gesture = {
      id,
      pid: e.pointerId,
      kind: handle ? (handle.dataset.picH === 'rot' ? 'rot' : 'size') : 'move',
      x0: e.clientX,
      y0: e.clientY,
      moved: false,
      start: Object.assign({}, p),
      cx: br.left + br.width / 2,
      cy: br.top + br.height / 2,
      bw: br.width,
      bh: br.height,
      frame: 0,
      last: null
    };
    listen(true);
  }

  function listen(on) {
    const f = on ? 'addEventListener' : 'removeEventListener';
    window[f]('pointermove', onMove);
    window[f]('pointerup', onUp);
    window[f]('pointercancel', onCancel);
  }

  function onMove(e) {
    const g = gesture;
    if (!g || e.pointerId !== g.pid) return;
    if (!g.moved && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5) return;
    if (g.tapOnly) { g.moved = true; return; }
    if (!g.moved) {
      g.moved = true;
      api.snapshot();                                       // the "before" undo step
      if (g.kind === 'move' && g.start.mode === 'wrap') {
        elFor(g.id).classList.add('is-moving');
        if (bar) bar.hidden = true;                        // never in the way of the drop
      }
    }
    e.preventDefault();
    g.last = { x: e.clientX, y: e.clientY };
    if (!g.frame) g.frame = requestAnimationFrame(() => { g.frame = 0; if (gesture === g && g.last) step(g); });
  }

  // One frame of the gesture
  function step(g) {
    const p = findPic(g.id);
    if (!p) return;
    const dx = g.last.x - g.x0;
    const dy = g.last.y - g.y0;
    const el = elFor(g.id);
    if (g.kind === 'move') {
      if (p.mode === 'free') {
        const W = p.w * m.cw;
        p.x = clamp(g.start.x + dx / m.pw, 0, Math.max(0, (m.pw - W) / m.pw));
        p.y = Math.max(0, g.start.y + dy);
        fill(el, p);
        if (bar) bar.hidden = true;
      } else showDropLine(g.last.x, g.last.y);
    } else if (g.kind === 'size') {
      let w;
      if (p.mode === 'free') {
        // Distance from the middle: the picture grows / shrinks around its middle
        const d0 = Math.hypot(g.x0 - g.cx, g.y0 - g.cy) || 1;
        const d1 = Math.hypot(g.last.x - g.cx, g.last.y - g.cy);
        w = clamp(g.start.w * (d1 / d0), MIN_W, MAX_W);
        const W0 = g.start.w * m.cw;
        const W1 = w * m.cw;
        p.x = g.start.x + (W0 - W1) / 2 / m.pw;
        p.y = g.start.y + ((W0 - W1) * p.a) / 2;
      } else {
        // The corner follows the finger (the box keeps its shape)
        const ar = g.bh / Math.max(1, g.bw);                // height ÷ width of the box
        const tx = g.bw + dx * (p.side === 'center' ? 2 : 1);
        const ty = g.bh + dy;
        const bw1 = Math.max(10, (tx + ty * ar) / (1 + ar * ar));
        w = clamp(g.start.w * (bw1 / Math.max(1, g.bw)), MIN_W, MAX_W);
      }
      p.w = w;
      fill(el, p);
      placeBar();
    } else if (g.kind === 'rot') {
      let deg = (Math.atan2(g.last.y - g.cy, g.last.x - g.cx) * 180) / Math.PI + 90;
      deg = ((deg % 360) + 360) % 360;
      const near = Math.round(deg / 90) * 90;
      if (Math.abs(deg - near) <= 4) deg = near % 360;      // straight is easy to find
      p.r = Math.round(deg * 10) / 10;
      fill(el, p);
      placeBar();
    }
  }

  function onUp(e) {
    const g = gesture;
    if (!g || e.pointerId !== g.pid) return;
    finish(g, true);
    if (!g.moved) {
      // Double tap = the picture in big
      const now = Date.now();
      if (lastTap.id === g.id && now - lastTap.t < 380) { lastTap = { id: null, t: 0 }; const p = findPic(g.id); if (p) openBig(p); }
      else lastTap = { id: g.id, t: now };
      return;
    }
    lastTap = { id: null, t: 0 };
    if (g.tapOnly) return;
    const p = findPic(g.id);
    if (!p) return;
    if (g.kind === 'move' && p.mode === 'wrap') { moveAnchor(p, e.clientX, e.clientY); return; }
    api.snapshot();                                         // the "after" undo step
    renderAll();
    api.contentChanged();
  }

  function onCancel(e) {
    const g = gesture;
    if (!g || e.pointerId !== g.pid) return;
    finish(g, false);
    if (g.moved && !g.tapOnly) {
      // Cancelled by the browser: back to the start
      const p = findPic(g.id);
      if (p) Object.assign(p, g.start);
      renderAll();
    }
  }

  function finish(g, ok) {
    listen(false);
    if (g.frame) cancelAnimationFrame(g.frame);
    if (ok && g.last && g.moved && !g.tapOnly && !(g.kind === 'move' && g.start.mode === 'wrap')) step(g);
    gesture = null;
    hideDropLine();
    const el = els.get(g.id);
    if (el) el.classList.remove('is-moving');
  }

  // Moving a picture of the text: the thin line shows where it will go
  function caretRect(x, y) {
    return underLayer(() => caretRectRaw(x, y));
  }

  function caretRectRaw(x, y) {
    try {
      let rg = null;
      if (document.caretPositionFromPoint) {
        const c = document.caretPositionFromPoint(x, y);
        if (c && api.el.contains(c.offsetNode)) { rg = document.createRange(); rg.setStart(c.offsetNode, c.offset); }
      } else if (document.caretRangeFromPoint) {
        const r = document.caretRangeFromPoint(x, y);
        if (r && api.el.contains(r.startContainer)) rg = r;
      }
      if (!rg) return null;
      rg.collapse(true);
      const rect = rg.getClientRects()[0] || rg.getBoundingClientRect();
      return rect && (rect.top || rect.left) ? rect : null;
    } catch (e) { return null; }
  }

  function showDropLine(x, y) {
    const rect = caretRect(x, y);
    if (!rect) { hideDropLine(); return; }
    const lr = layer.getBoundingClientRect();
    dropLine.hidden = false;
    dropLine.style.height = `${Math.max(rect.height, m.line * 0.8)}px`;
    dropLine.style.transform = `translate(${Math.round(rect.left - lr.left - 1)}px, ${Math.round(rect.top - lr.top)}px)`;
  }

  function hideDropLine() { if (dropLine) dropLine.hidden = true; }

  // Drop: the anchor moves to the new place (ONE undo step), side from where she dropped it
  function moveAnchor(p, x, y) {
    const el = elFor(p.id);
    el.classList.add('is-probing');                        // the picture itself is not "the text"
    const to0 = offsetAt(x, y);
    el.classList.remove('is-probing');
    const side = sideAt(x, p.w) || p.side;
    const from = api.anchorPos(p.id);
    const model = api.getModel();
    const t = model.text;
    if (to0 < 0 || from < 0) { renderAll(); return; }
    const to = wordStart(t, to0);
    if (to === from || to === from + 1) {
      if (side !== p.side) change(() => { p.side = side; });
      renderAll();
      placeBar(true);                                      // the toolbar was hidden while moving: it comes back
      return;
    }
    // Take the anchor out at "from"...
    const t1 = t.slice(0, from) + t.slice(from + 1);
    let marks = model.marks
      .filter((mk) => !(mk[2] === 'i' && mk[3] === p.id))
      .map((mk) => [mk[0] > from ? mk[0] - 1 : mk[0], mk[1] > from ? mk[1] - 1 : mk[1], mk[2], mk[3]])
      .filter((mk) => mk[1] > mk[0]);
    // ... and put it in at "to"
    const at = to > from ? to - 1 : to;
    const t2 = t1.slice(0, at) + '￼' + t1.slice(at);
    marks = marks.map((mk) => [mk[0] >= at ? mk[0] + 1 : mk[0], mk[1] > at ? mk[1] + 1 : mk[1], mk[2], mk[3]]);
    marks.push([at, at + 1, 'i', p.id]);
    change(() => { p.side = side; }, () => api.setModel(t2, marks, { focus: false }));
    select(p.id);
  }

  /* ---------- 9. LEAVING A NOTE ---------- */

  // Forget everything of the note on screen (no file deleted here)
  function resetState() {
    if (gesture) { listen(false); gesture = null; }
    selId = null;
    if (bar) bar.hidden = true;
    hideDropLine();
    els.forEach((el) => el.remove());
    els.clear();
    seen.clear();
    lastPos = new Map();
    if (api) {
      api.el.classList.remove('has-free-pics');
      api.el.style.removeProperty('--nb-pics-bottom');
    }
  }

  // Files this note used that no picture (and no board photo) uses any more (only a list: nothing is deleted here)
  function unusedFiles() {
    const r = rec();
    const out = [];
    if (!r || !curKey || !api || api.key() !== curKey || !BM.noteImages) return out;
    const used = new Set();
    (Array.isArray(r.pics) ? r.pics : []).forEach((p) => { if (p && p.f) used.add(String(p.f)); });
    const pages = r.board && Array.isArray(r.board.pages) ? r.board.pages : [];
    pages.forEach((pg) => (pg && Array.isArray(pg.images) ? pg.images : []).forEach((im) => { if (im && im.f) used.add(String(im.f)); }));
    seen.forEach((f) => { if (!used.has(f)) out.push(f); });
    return out;
  }

  /* She leaves the note (js/revision.js calls it BEFORE forgetting the note).
     The unused files are deleted only AFTER the note has been saved (BM.notebook.flushSave):
     if the save failed, or the page is just being hidden, they stay (an unused file
     is harmless; a deleted file that the saved note still uses would be lost for good). */
  function release() {
    const gone = unusedFiles();
    resetState();
    curKey = null;
    if (!gone.length || !BM.noteImages) return;
    const nb = BM.notebook;
    Promise.resolve(nb && nb.flushSave ? nb.flushSave() : false).then((saved) => {
      if (saved === false || document.visibilityState === 'hidden') return;
      gone.forEach((f) => BM.noteImages.remove(f));
    }).catch(() => { /* stays on the device: nothing lost */ });
  }

  /* ---------- 10. START ---------- */
  function init(nb) {
    if (api || !nb || !nb.el) return;
    api = nb;
    // Hooks (also set below on BM.notebook before it existed)
    Object.assign(api, { makeAnchor, afterRender, onPasteImages, onDropImages, getExtra, setExtra });

    layer = document.createElement('div');
    layer.className = 'nb-pics-free';
    dropLine = document.createElement('span');
    dropLine.className = 'nb-pic-drop';
    dropLine.hidden = true;
    layer.append(dropLine, buildBar());
    api.pageEl.appendChild(layer);

    api.onChange(onChange);
    api.pageEl.addEventListener('pointerdown', onPointerDown, true);
    // A tap on a picture must not tick a ☐ of the text (click handler of the notebook).
    // (Only the pictures: the small bar needs its clicks.)
    api.pageEl.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('.nb-pic')) e.stopPropagation();
    }, true);
    api.el.addEventListener('scroll', () => { syncScroll(); }, { passive: true });

    // The page changes size (window, "Agrandir", A− / A+): sizes again
    let rz = 0;
    const onResize = () => {
      if (rz) return;
      rz = requestAnimationFrame(() => {
        rz = 0;
        const before = `${m.cw}|${m.pw}|${m.line}`;
        measure();
        syncScroll();
        if (`${m.cw}|${m.pw}|${m.line}` !== before) renderAll();
      });
    };
    if (window.ResizeObserver) new ResizeObserver(onResize).observe(api.el);
    window.addEventListener('resize', onResize);

    // "Image" button of the toolbar: the file window opens DURING her click
    const btn = document.querySelector('[data-nb="image"]');
    if (btn) {
      btn.addEventListener('click', () => {
        if (!ready() || !BM.noteImages) return;
        // (the place is worked out in addFiles, when each picture is really added)
        BM.noteImages.pick(true).then((files) => addFiles(files, null, null)).catch(() => {});
      });
    }

    // Keys while a picture is selected: Suppr / ⌫ deletes it, Échap lets it go
    document.addEventListener('keydown', (e) => {
      if (!selId) return;
      const lb = document.querySelector('[data-lightbox]');
      if (lb && !lb.hidden) return;
      const a = document.activeElement;
      const inField = a && (a === api.el || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      const k = (e.key || '').toLowerCase();
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        deselect(true);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !inField) {
        e.preventDefault();
        e.stopPropagation();
        removePic(selId);
      } else if (mod && !e.altKey && (k === 'z' || k === 'y') && !inField && api.undo) {
        // Ctrl+Z / Ctrl+Y with a picture selected = the notebook's ↶ / ↷
        e.preventDefault();
        e.stopPropagation();
        const id = selId;
        if (k === 'y' || e.shiftKey) api.redo(); else api.undo();
        if (findPic(id) && els.get(id) && els.get(id).isConnected) select(id); else deselect(false);
      }
    }, true);

    /* In the text: ⌫ just after a picture (or Suppr just before it) first
       SELECTS it; pressed again = deleted (with "Annuler"). Like Word. */
    api.el.addEventListener('keydown', (e) => {
      if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.ctrlKey || e.metaKey || e.altKey || !ready()) return;
      const s = api.getSel();
      if (s.start !== s.end) return;
      const at = e.key === 'Backspace' ? s.start - 1 : s.start;
      const mk = api.getModel().marks.find((x) => x[2] === 'i' && x[0] === at);
      if (!mk || !findPic(mk[3])) return;
      e.preventDefault();
      e.stopPropagation();
      select(mk[3]);
    }, true);

    // (Closing or hiding the page deletes NOTHING: the page may come back (iPad), and the
    //  note may not be saved yet. Unused files are only deleted in release(), after a save.)
  }

  // This file runs BEFORE js/revision.js: leave the hooks, then wait for it
  BM.notebook = Object.assign(BM.notebook || {}, { makeAnchor, afterRender, onPasteImages, onDropImages, getExtra, setExtra });
  document.addEventListener('bm:notebook-ready', (e) => init(e.detail));
  if (BM.notebook && BM.notebook.el) init(BM.notebook);

  BM.notePics = { release, addFiles: (files) => addFiles(files, null, null) };
})();
