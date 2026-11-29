/* =========================================================
   draw.js : the handwriting board ("À la main")
   ---------------------------------------------------------
   Write or draw with a finger, a stylus (Apple Pencil...) or a mouse.

   How it works, in short:
   - Every line you draw is saved as a list of points (a "stroke"),
     not as a picture. That is small to save, sharp on every screen,
     and lets us undo / redo.
   - The page has a fixed "logical" size (1000 x 640 units). Points are
     stored in these units, so the drawing fits any screen size.
   - Two canvases on top of each other:
       ink  = all finished lines
       live = the highlighter line you are drawing right now

   A stroke looks like:
   { t: "pen" | "hl" | "er", c: "#color", w: width, p: [x, y, pressure, x, y, pressure, ...] }
   (pen = stylo, hl = surligneur, er = gomme)

   Use from fiche.js:  Board.init(pages, onChange)  and  Board.refresh()
   ========================================================= */
const Board = (function () {
  'use strict';

  const W = 1000, H = 640; // logical page size

  // Ink colors: dark inks for white paper, light "chalk" inks for the board
  const PALETTES = {
    paper: ['#1b1d2e', '#2563eb', '#e11d48', '#16a34a', '#9333ea', '#f59e0b'],
    board: ['#ffffff', '#fde047', '#67e8f9', '#f9a8d4', '#86efac', '#fdba74'],
    hl: ['#ffe600', '#7dd3fc', '#f9a8d4', '#86efac', '#d8b4fe', '#fdba74'] // bright highlighter colors
  };

  const $ = (id) => document.getElementById(id);
  const shell = $('drawShell'), area = $('boardArea'), boardEl = $('board');
  const ink = $('inkCanvas'), live = $('liveCanvas');
  const inkCtx = ink.getContext('2d'), liveCtx = live.getContext('2d');
  const colorsEl = $('inkColors'), paperSelect = $('paperSelect');
  const undoBtn = $('undoBtn'), redoBtn = $('redoBtn'), fingerBtn = $('fingerBtn'), fullBtn = $('fullBtn');
  const pageLabel = $('pageLabel');

  // ---------- State ----------
  let pages = [];          // [{ bg: "lines", strokes: [...] }, ...]
  let pageIndex = 0;
  let redoStacks = [];     // strokes you undid, one list per page (not saved)
  let onChange = () => {};
  let scale = 1;           // canvas pixels per logical unit

  // Tool choices are remembered on this device
  const prefs = Object.assign({ tool: 'pen', color: 0, size: 4, finger: true }, Store.get('bml.drawPrefs', {}));
  let penSeen = false;     // becomes true the first time a stylus touches the board

  // The stroke being drawn right now
  let current = null, activePointer = null, rect = null, rafPending = false;

  const page = () => pages[pageIndex];
  const isBoard = () => page() && page().bg === 'board';
  const palette = () => PALETTES[prefs.tool === 'hl' ? 'hl' : isBoard() ? 'board' : 'paper'];
  const savePrefs = () => Store.set('bml.drawPrefs', prefs);


  /* ---------- Sizing ----------
     Makes the canvas as wide as the space, keeps the page shape,
     and uses the screen's pixel density so lines stay sharp. */
  function resize() {
    const box = area.getBoundingClientRect();
    if (!box.width) return; // hidden: nothing to do
    // Normal mode: the page must fit in the screen height. Full screen: fit in the free space.
    const maxH = shell.classList.contains('is-full') ? box.height : Math.max(300, window.innerHeight - 190);
    const cssW = Math.min(box.width, maxH * W / H);
    const cssH = cssW * H / W;
    boardEl.style.width = cssW + 'px';
    boardEl.style.height = cssH + 'px';
    boardEl.style.setProperty('--u', (cssW / W) + 'px'); // used by the paper lines in CSS

    const dpr = Math.min(window.devicePixelRatio || 1, 2); // max 2 to save memory
    [ink, live].forEach((c) => {
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(cssH * dpr);
    });
    scale = ink.width / W;
    redraw();
  }


  /* ---------- Drawing helpers ---------- */
  function pt(s, i) { return { x: s.p[i * 3], y: s.p[i * 3 + 1], pr: s.p[i * 3 + 2] }; }
  function count(s) { return s.p.length / 3; }
  function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

  // Line width: the stylus pressure makes the line thinner or thicker
  function widthAt(s, p) { return s.t === 'pen' ? s.w * (0.35 + p.pr * 1.3) : s.w; }

  function setup(ctx, s) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0); // draw in logical units
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = s.t === 'er' ? 'destination-out' : 'source-over'; // eraser removes ink
    ctx.globalAlpha = s.t === 'hl' ? 0.35 : 1;
    ctx.strokeStyle = ctx.fillStyle = s.t === 'er' ? '#000' : s.c;
  }

  // Draws the small piece of a pen/eraser stroke that ends at point i.
  // Smooth curves: we go from the middle of one segment to the middle of the next.
  function drawSegment(ctx, s, i) {
    setup(ctx, s);
    if (i === 0) { // a single tap = a dot
      const p = pt(s, 0);
      ctx.beginPath();
      ctx.arc(p.x, p.y, widthAt(s, p) / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const p0 = pt(s, Math.max(i - 2, 0)), p1 = pt(s, i - 1), p2 = pt(s, i);
    const a = i < 2 ? p0 : mid(p0, p1), b = mid(p1, p2);
    ctx.lineWidth = widthAt(s, p1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(p1.x, p1.y, b.x, b.y);
    ctx.stroke();
  }

  // Last little piece, from the last middle point to the real end
  function drawTail(ctx, s) {
    const n = count(s);
    if (n < 2) return;
    const p1 = pt(s, n - 2), p2 = pt(s, n - 1), a = mid(p1, p2);
    setup(ctx, s);
    ctx.lineWidth = widthAt(s, p2);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  // The highlighter is drawn as ONE path, so its see-through color stays even
  function drawWholePath(ctx, s) {
    setup(ctx, s);
    const n = count(s);
    ctx.lineWidth = s.w;
    ctx.beginPath();
    let p = pt(s, 0);
    ctx.moveTo(p.x, p.y);
    if (n === 1) ctx.lineTo(p.x + 0.1, p.y);
    for (let i = 1; i < n - 1; i++) {
      const a = pt(s, i), b = mid(a, pt(s, i + 1));
      ctx.quadraticCurveTo(a.x, a.y, b.x, b.y);
    }
    if (n > 1) { p = pt(s, n - 1); ctx.lineTo(p.x, p.y); }
    ctx.stroke();
  }

  function drawStroke(ctx, s) {
    if (s.t === 'hl') return drawWholePath(ctx, s);
    for (let i = 0; i < count(s); i++) drawSegment(ctx, s, i);
    drawTail(ctx, s);
  }

  function clear(ctx, c) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, c.width, c.height);
  }

  // Redraws the whole page from the saved strokes
  function redraw() {
    clear(inkCtx, ink);
    clear(liveCtx, live);
    if (page()) page().strokes.forEach((s) => drawStroke(inkCtx, s));
  }


  /* ---------- Finger / stylus / mouse input (Pointer Events) ---------- */
  function addPoint(e) {
    const x = (e.clientX - rect.left) / rect.width * W;
    const y = (e.clientY - rect.top) / rect.height * H;
    // Pressure only means something for a stylus; finger and mouse get 0.5
    const pr = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    const p = current.p, n = p.length;
    // Skip points that are almost on top of the last one (smaller save)
    if (n && Math.hypot(x - p[n - 3], y - p[n - 2]) < 0.8) return false;
    p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100);
    return true;
  }

  function onDown(e) {
    if (activePointer !== null || e.button > 0) return; // already drawing, or right click

    if (e.pointerType === 'pen' && !penSeen) {
      penSeen = true;
      // First time a stylus is used: stop finger drawing so the hand can rest on the screen
      if (prefs.finger) {
        setFinger(false);
        toast('Stylet détecté : le doigt ne dessine plus. Touche ✋ pour changer.');
      }
    }
    if (e.pointerType === 'touch' && !prefs.finger) return;

    e.preventDefault();
    activePointer = e.pointerId;
    ink.setPointerCapture(e.pointerId);
    rect = ink.getBoundingClientRect();

    const color = palette()[prefs.color] || palette()[0];
    const width = prefs.tool === 'pen' ? prefs.size : prefs.size * 5; // highlighter and eraser are wider
    current = { t: prefs.tool, c: color, w: width, p: [] };
    addPoint(e);
    if (current.t === 'hl') scheduleLive();
    else drawSegment(inkCtx, current, 0);
  }

  function onMove(e) {
    if (e.pointerId !== activePointer || !current) return;
    e.preventDefault();
    // "Coalesced events" = extra points between two frames (smoother lines with a stylus)
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (events.length ? events : [e]).forEach((ev) => {
      if (addPoint(ev) && current.t !== 'hl') drawSegment(inkCtx, current, count(current) - 1);
    });
    if (current.t === 'hl') scheduleLive();
  }

  function onUp(e) {
    if (e.pointerId !== activePointer || !current) return;
    activePointer = null;
    const s = current;
    current = null;
    if (s.t === 'hl') { clear(liveCtx, live); drawWholePath(inkCtx, s); }
    else drawTail(inkCtx, s);
    page().strokes.push(s);
    redoStacks[pageIndex] = []; // a new line clears the "redo" list
    updateButtons();
    onChange();
  }

  // The highlighter preview is redrawn at most once per frame (60 fps)
  function scheduleLive() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      clear(liveCtx, live);
      if (current && current.t === 'hl') drawWholePath(liveCtx, current);
    });
  }


  /* ---------- Toolbar ---------- */
  function renderColors() {
    colorsEl.innerHTML = palette().map((c, i) =>
      '<button type="button" class="ink-dot" data-color="' + i + '" style="--c:' + c + '" aria-pressed="' +
      (i === prefs.color) + '" aria-label="Couleur ' + (i + 1) + '"></button>'
    ).join('');
  }

  function setPressed(selector, attr, value) {
    document.querySelectorAll(selector).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value))));
  }

  function setFinger(on) {
    prefs.finger = on;
    savePrefs();
    fingerBtn.setAttribute('aria-pressed', String(on));
    fingerBtn.title = on ? 'Le doigt écrit (touche pour désactiver)' : 'Le doigt n\'écrit pas (touche pour activer)';
  }

  function updateButtons() {
    undoBtn.disabled = !page() || !page().strokes.length;
    redoBtn.disabled = !redoStacks[pageIndex] || !redoStacks[pageIndex].length;
    pageLabel.textContent = 'Page ' + (pageIndex + 1) + ' / ' + pages.length;
    $('pagePrev').disabled = pageIndex === 0;
    $('pageNext').disabled = pageIndex === pages.length - 1;
  }

  function showPage(i) {
    pageIndex = Math.max(0, Math.min(i, pages.length - 1));
    const bg = page().bg;
    boardEl.className = 'board paper-' + bg;
    paperSelect.value = bg;
    renderColors();
    redraw();
    updateButtons();
  }

  function undo() {
    const s = page().strokes.pop();
    if (!s) return;
    (redoStacks[pageIndex] = redoStacks[pageIndex] || []).push(s);
    redraw(); updateButtons(); onChange();
  }

  function redo() {
    const stack = redoStacks[pageIndex];
    if (!stack || !stack.length) return;
    page().strokes.push(stack.pop());
    redraw(); updateButtons(); onChange();
  }

  function toggleFull(force) {
    const on = typeof force === 'boolean' ? force : !shell.classList.contains('is-full');
    shell.classList.toggle('is-full', on);
    document.body.classList.toggle('no-scroll', on);
    fullBtn.setAttribute('aria-pressed', String(on));
    resize();
  }

  function bindEvents() {
    ink.addEventListener('pointerdown', onDown);
    ink.addEventListener('pointermove', onMove);
    ink.addEventListener('pointerup', onUp);
    ink.addEventListener('pointercancel', onUp);
    // Stops the long-press menu on tablets
    ink.addEventListener('contextmenu', (e) => e.preventDefault());

    document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
      prefs.tool = b.dataset.tool; savePrefs(); setPressed('[data-tool]', 'tool', prefs.tool);
      renderColors(); // the highlighter has its own bright colors
    }));
    document.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => {
      prefs.size = Number(b.dataset.size); savePrefs(); setPressed('[data-size]', 'size', prefs.size);
    }));
    colorsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-color]');
      if (!b) return;
      prefs.color = Number(b.dataset.color);
      if (prefs.tool === 'er') { prefs.tool = 'pen'; setPressed('[data-tool]', 'tool', 'pen'); } // picking a color = back to the pen
      savePrefs(); renderColors();
    });

    undoBtn.addEventListener('click', undo);
    redoBtn.addEventListener('click', redo);
    fingerBtn.addEventListener('click', () => setFinger(!prefs.finger));
    fullBtn.addEventListener('click', () => toggleFull());

    paperSelect.addEventListener('change', () => {
      page().bg = paperSelect.value;
      showPage(pageIndex);
      onChange();
    });

    $('pagePrev').addEventListener('click', () => showPage(pageIndex - 1));
    $('pageNext').addEventListener('click', () => showPage(pageIndex + 1));
    $('pageAdd').addEventListener('click', () => {
      pages.splice(pageIndex + 1, 0, { bg: page().bg, strokes: [] }); // new page after this one, same paper
      redoStacks.splice(pageIndex + 1, 0, []);
      showPage(pageIndex + 1);
      onChange();
      toast('Nouvelle page');
    });
    $('pageClear').addEventListener('click', () => {
      if (!page().strokes.length) {
        // Page already empty: remove it (but always keep at least one page)
        if (pages.length > 1 && confirm('Supprimer cette page vide ?')) {
          pages.splice(pageIndex, 1);
          redoStacks.splice(pageIndex, 1);
          showPage(pageIndex);
          onChange();
        }
        return;
      }
      if (!confirm('Effacer tout ce qui est écrit sur cette page ?')) return;
      page().strokes = [];
      redoStacks[pageIndex] = [];
      redraw(); updateButtons(); onChange();
    });

    // Keyboard: Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y), Escape leaves full screen
    document.addEventListener('keydown', (e) => {
      if (!area.offsetParent && !shell.classList.contains('is-full')) return; // board not visible
      if (e.key === 'Escape' && shell.classList.contains('is-full')) return toggleFull(false);
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
    });

    // Redraw when the window or the space changes size (rotation of the tablet...)
    if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(area);
    window.addEventListener('resize', resize); // also when only the height changes
  }


  /* ---------- Public functions ---------- */
  let bound = false;
  return {
    // pages: saved pages (or nothing for a new sheet). changeCallback: called after every change.
    init(savedPages, changeCallback) {
      pages = Array.isArray(savedPages) && savedPages.length ? savedPages : [{ bg: 'lines', strokes: [] }];
      redoStacks = pages.map(() => []);
      onChange = changeCallback || onChange;
      setPressed('[data-tool]', 'tool', prefs.tool);
      setPressed('[data-size]', 'size', prefs.size);
      setFinger(prefs.finger);
      if (!bound) { bindEvents(); bound = true; }
      showPage(0);
      resize();
    },
    getPages: () => pages,
    refresh: resize // call when the board becomes visible
  };
})();
