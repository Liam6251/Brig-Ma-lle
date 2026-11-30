/* =============================================================
   BRIG MAËLLE · the handwriting board ("tableau")
   -------------------------------------------------------------
   She writes and draws with her finger or a stylus (tablet).
     - Tools: stylo (pen), surligneur (highlighter), gomme (eraser)
     - 6 colors, 3 sizes, undo / redo, several pages
     - Background: blank, lines or squares (carreaux)
     - "Agrandir": the board takes the whole screen
     - With a stylus, the hand resting on the screen is ignored
     - "Touches multiples" button: OFF = only ONE finger writes, so she
       can rest her hand / palm on the screen. ON = every finger writes.
     - ZOOM (when "Touches multiples" is OFF): pinch with 2 fingers to zoom
       in (up to 400 %) and slide with 2 fingers to move. On a computer:
       Ctrl + mouse wheel (or pinch on the trackpad). The "150 %" button
       in the corner of the board goes back to 100 %.
     - Comfort (QoL):
         · the pen and the highlighter each REMEMBER their own color and
           size (highlighter = yellow and thick by default)
         · highlighter strokes are drawn UNDER the ink (text stays sharp)
         · TRAIT DROIT: keep the finger / stylus still for a moment at the
           end of a line → it becomes straight (almost flat = perfectly flat)
         · tap with 2 FINGERS = undo (one touch mode)
         · the eraser shows a circle; the eraser end of a stylus erases
         · computer keys: P = stylo, S = surligneur, G = gomme

   HOW IT WORKS
   A drawing is saved as a list of "strokes" (one stroke = the finger
   touching, moving, then leaving). Each stroke keeps its points:
     { tool: 'pen', color: 'ink', size: 1, pts: [[x, y, pressure], ...] }
   x and y are on a fixed board of 1200 × 900, so the drawing looks
   the same on any screen size. To show it, we draw every stroke
   again on a <canvas> (a drawing surface).

   USE (in js/revision.js):
     const board = BM.createBoard(element, { onChange: (data) => save(data) });
     board.load({ bg: 'grid', pages: [{ strokes: [] }] });
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});

  const W = 1200;                        // board width (in board units)
  const H = 900;                         // board height (4:3, like a tablet)
  const PEN = [0, 3, 6, 11];             // pen thickness for size 1, 2, 3
  const HIGHLIGHT = [0, 18, 30, 44];     // highlighter thickness
  const ERASER = [0, 14, 28, 48];        // eraser radius
  const ZOOM_MAX = 4;                    // zoom up to 400 %

  const COLORS = [
    { key: 'ink', name: 'Encre' },
    { key: 'red', name: 'Rouge' },
    { key: 'blue', name: 'Bleu' },
    { key: 'green', name: 'Vert' },
    { key: 'orange', name: 'Orange' },
    { key: 'purple', name: 'Violet' },
    { key: 'yellow', name: 'Jaune' }
  ];
  const HOLD_MS = 550;                   // still this long at the end of a line = straight line
  const HOLD_MOVE = 5;                   // moving less than this (board units) = "still"
  const TAP_MS = 320;                    // 2 fingers down + up within this time = a tap (undo)
  const TAP_MOVE = 12;                   // px: a tap barely moves
  const BACKGROUNDS = [
    { key: 'grid', name: 'Carreaux' },
    { key: 'lines', name: 'Lignes' },
    { key: 'blank', name: 'Vide' }
  ];
  const TOOLS_KEY = 'bm-board-tools';    // her last tool / color / size

  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  BM.createBoard = function (root, options) {
    const onChange = (options && options.onChange) || function () {};

    /* ---------- 1. STATE ---------- */
    let data = { bg: 'grid', pages: [{ strokes: [] }] };
    let pageIndex = 0;
    let undoStack = [];                  // older versions of the page (for ↶)
    let redoStack = [];                  // versions removed by ↶ (for ↷)
    // multi: false = one touch only (she can rest her palm), saved with the tools.
    // color / size = what the CURRENT tool uses. pen / hl / eraser = what each tool
    // remembers (switching tool brings back its own color and size).
    let tools = {
      tool: 'pen', color: 'ink', size: 1, multi: false,
      pen: { color: 'ink', size: 1 }, hl: { color: 'yellow', size: 2 }, eraser: { size: 2 }
    };
    try {
      const saved = JSON.parse(localStorage.getItem(TOOLS_KEY));
      if (saved && typeof saved === 'object') {
        Object.assign(tools, saved);
        // Saved by an older version (no memory per tool yet): the pen keeps her color / size
        if (!saved.pen) tools.pen = { color: saved.color || 'ink', size: saved.size || 1 };
        if (!saved.hl) tools.hl = { color: 'yellow', size: 2 };
        if (!saved.eraser) tools.eraser = { size: 2 };
      }
    } catch (e) { /* ignore */ }
    const okColor = (c) => COLORS.some((x) => x.key === c);
    const okSize = (n) => n === 1 || n === 2 || n === 3;
    if (!['pen', 'hl', 'eraser'].includes(tools.tool)) tools.tool = 'pen';
    ['pen', 'hl'].forEach((t) => {
      if (!okColor(tools[t].color)) tools[t].color = t === 'hl' ? 'yellow' : 'ink';
      if (!okSize(tools[t].size)) tools[t].size = t === 'hl' ? 2 : 1;
    });
    if (!okSize(tools.eraser.size)) tools.eraser.size = 2;

    // Change tool: it brings back its own color and size
    function useTool(t) {
      tools.tool = t;
      const mem = tools[t];
      if (mem.color) tools.color = mem.color;
      tools.size = mem.size;
      if (t !== 'eraser') tools.lastDraw = t;   // a color picked while erasing goes back to this tool
    }
    useTool(tools.tool);

    // Fingers / stylus touching the board right now (see part 7)
    const drawing = new Map();           // pointer id → { stroke, path, touch }
    const blocked = new Set();           // pointers ignored until they lift (her palm)
    let eraserId = null;                 // the pointer that erases (only one)
    let eraserPath = 0;                  // how far the eraser moved
    let penSeen = false;                 // a stylus was used → ignore every touch
    // Zoom: z = how big (1 = 100 %), x / y = shift of the board on screen (CSS px)
    let view = { z: 1, x: 0, y: 0 };
    let pending = null;                  // 2 touches: pinch, or palm + finger? (not sure yet)
    let gesture = null;                  // 2 fingers zooming / moving the board
    let viewFrame = 0;
    let rect = null;                     // position of the board on screen
    let palette = {};                    // color key → real color (depends on the theme)
    let erasedAny = false;
    let lastErase = null;
    let frame = 0;
    let deleteArmed = 0;                 // "delete page" needs 2 clicks
    let cursorPt = null;                 // where the eraser circle is shown (board units)
    let tapWait = null;                  // 2-finger tap: waiting for the 2nd finger to lift

    /* ---------- 2. HTML ---------- */
    const toolBtn = (key, label, ic) =>
      `<button class="tool" type="button" data-tool="${key}" aria-pressed="false" title="${label}">${icon(ic)}<span class="tool__label">${label}</span></button>`;

    root.classList.add('board');
    root.innerHTML = `
      <div class="board__bar" role="toolbar" aria-label="Outils du tableau">
        <div class="board__group">
          ${toolBtn('pen', 'Stylo', 'pen')}
          ${toolBtn('hl', 'Surligneur', 'marker')}
          ${toolBtn('eraser', 'Gomme', 'eraser')}
        </div>
        <div class="board__group board__colors" role="radiogroup" aria-label="Couleur">
          ${COLORS.map((c) => `<button class="ink-dot ink-dot--${c.key}" type="button" role="radio" data-color="${c.key}" aria-checked="false" aria-label="${c.name}" title="${c.name}"></button>`).join('')}
        </div>
        <div class="board__group" role="radiogroup" aria-label="Épaisseur">
          ${[1, 2, 3].map((n) => `<button class="size-dot" type="button" role="radio" data-size="${n}" aria-checked="false" aria-label="Épaisseur ${n}" title="Épaisseur ${n}"><span style="--d: ${4 + n * 4}px"></span></button>`).join('')}
        </div>
        <div class="board__group">
          <button class="tool tool--icon" type="button" data-undo title="Annuler (Ctrl+Z)" aria-label="Annuler">${icon('undo')}</button>
          <button class="tool tool--icon" type="button" data-redo title="Refaire (Ctrl+Y)" aria-label="Refaire">${icon('redo')}</button>
        </div>
        <div class="board__group">
          <button class="tool tool--multi" type="button" data-multi aria-pressed="false">
            ${icon('palm')}<span class="tool__label">Touches multiples</span><span class="tool__short" aria-hidden="true">Multi</span><span class="tool__state" data-multi-state>Non</span>
          </button>
        </div>
        <div class="board__group board__group--end">
          <label class="sr-only" for="board-bg">Fond du tableau</label>
          <select class="board__select" id="board-bg" data-bg>
            ${BACKGROUNDS.map((b) => `<option value="${b.key}">${b.name}</option>`).join('')}
          </select>
          <button class="tool tool--icon" type="button" data-clear title="Effacer la page" aria-label="Effacer la page">${icon('trash')}</button>
          <button class="tool tool--icon" type="button" data-focus title="Agrandir" aria-label="Agrandir le tableau" aria-pressed="false">${icon('expand')}</button>
        </div>
      </div>

      <!-- Full screen only: a small arrow that hides / shows the tools -->
      <button class="board__toggle" type="button" data-bar-toggle aria-expanded="true" aria-label="Cacher les outils" title="Cacher les outils">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
      </button>

      <div class="board__paper" data-paper>
        <canvas class="board__canvas" data-main aria-hidden="true"></canvas>
        <canvas class="board__canvas board__canvas--live" data-live role="img" aria-label="Tableau pour écrire à la main"></canvas>
        <!-- Shows when zoomed: "150 %", a tap goes back to 100 % -->
        <button class="board__zoom" type="button" data-zoom-reset hidden aria-label="Revenir à 100 %">
          <span data-zoom-text>100 %</span>${icon('shrink')}
        </button>
      </div>

      <div class="board__pages">
        <button class="tool tool--icon" type="button" data-page-prev aria-label="Page précédente">${icon('chev-left')}</button>
        <span class="board__page-num" data-page-num aria-live="polite">Page 1 / 1</span>
        <button class="tool tool--icon" type="button" data-page-next aria-label="Page suivante">${icon('chev-right')}</button>
        <button class="tool" type="button" data-page-add>${icon('plus')}<span class="tool__label">Page</span></button>
        <button class="tool tool--danger" type="button" data-page-delete hidden>${icon('trash')}<span class="tool__label" data-page-delete-label>Supprimer la page</span></button>
      </div>`;

    const $ = (sel) => root.querySelector(sel);
    const paper = $('[data-paper]');
    const main = $('[data-main]');
    const live = $('[data-live]');
    const mainCtx = main.getContext('2d');
    const liveCtx = live.getContext('2d');

    const page = () => data.pages[pageIndex];


    /* ---------- 3. COLORS (they follow the dark / light theme) ---------- */
    function readPalette() {
      const css = getComputedStyle(paper);
      COLORS.forEach((c) => { palette[c.key] = css.getPropertyValue(`--ink-${c.key}`).trim() || '#888'; });
    }


    /* ---------- 4. SIZE ----------
       The canvas has as many pixels as the screen shows (sharp on
       retina screens). setTransform lets us draw in board units.

       ONE scale for x and y (s = screen px per board unit, from the width),
       so a drawing is NEVER stretched, whatever the shape of the screen.
       A page is 1200 wide and pageH() high (900 at first). In full screen on
       a tablet held upright, the paper is taller than the page: she can write
       below, and the page grows (page.h) so nothing is ever cut off later. */
    let s = 1;
    const pageH = () => page().h || H;
    const CELL = 45;                       // size of a square / line gap (board units)

    // Outside full screen, the paper has the shape of the page
    function setPaperShape() {
      paper.style.setProperty('--ratio', `${W} / ${pageH()}`);
    }

    function resize() {
      rect = paper.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      [main, live].forEach((c) => {
        c.width = Math.round(rect.width * dpr);
        c.height = Math.round(rect.height * dpr);
      });
      applyView();
      redraw();
    }

    /* ZOOM: the canvases draw the board bigger (z) and shifted (x, y).
       The board never leaves an empty border at the top / left, and it can
       be moved only as far as there is page to see.
       The squares / lines of the background follow (CSS variables). */
    function applyView() {
      const w = rect.width;
      const h = rect.height;
      s = w / W;
      view.z = Math.min(ZOOM_MAX, Math.max(1, view.z));
      const k = s * view.z;                // screen px per board unit, with the zoom
      view.x = Math.min(0, Math.max(Math.min(0, w - W * k), view.x));
      view.y = Math.min(0, Math.max(Math.min(0, h - pageH() * k), view.y));
      [main, live].forEach((c) => {
        const dpr = c.width / w;           // canvas pixels per CSS px
        c.getContext('2d').setTransform(dpr * k, 0, 0, dpr * k, view.x * dpr, view.y * dpr);
      });
      paper.style.setProperty('--z', view.z.toFixed(3));
      paper.style.setProperty('--cell', `${(CELL * k).toFixed(2)}px`);
      paper.style.setProperty('--px', `${view.x.toFixed(1)}px`);
      paper.style.setProperty('--py', `${view.y.toFixed(1)}px`);
      const zoomed = view.z > 1.01;
      $('[data-zoom-reset]').hidden = !zoomed;
      $('[data-zoom-text]').textContent = `${Math.round(view.z * 100)} %`;
    }

    // Zoom to "z", keeping the point under (cx, cy) in the same place
    function zoomAt(cx, cy, z) {
      const ax = (cx - rect.left - view.x) / view.z;   // that point, on the board at 100 %
      const ay = (cy - rect.top - view.y) / view.z;
      view.z = Math.min(ZOOM_MAX, Math.max(1, z));
      view.x = cx - rect.left - ax * view.z;
      view.y = cy - rect.top - ay * view.z;
      showView();
    }

    // Redraw with the new zoom, at most once per frame (60 fps)
    function showView() {
      if (viewFrame) return;
      viewFrame = requestAnimationFrame(() => {
        viewFrame = 0;
        applyView();
        redraw();
        drawLiveNow();
      });
    }

    function resetView() {
      view = { z: 1, x: 0, y: 0 };
      if (rect && rect.width) { applyView(); redraw(); }
    }


    /* ---------- 5. DRAWING THE STROKES ---------- */
    function drawStroke(ctx, s) {
      const pts = s.pts;
      if (!pts || !pts.length) return;
      const color = palette[s.color] || palette.ink;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;

      // Highlighter: one wide see-through line
      if (s.tool === 'hl') {
        ctx.globalAlpha = 0.32;
        ctx.lineWidth = HIGHLIGHT[s.size] || HIGHLIGHT[2];
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Pen: small curved pieces; pressing harder with a stylus = thicker
      const base = PEN[s.size] || PEN[1];
      const width = (p) => base * (0.4 + 1.2 * p);
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], width(pts[0][2]) / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let start = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const end = i < pts.length - 1 ? mid(pts[i], pts[i + 1]) : pts[i];
        ctx.lineWidth = width((pts[i - 1][2] + pts[i][2]) / 2);
        ctx.beginPath();
        ctx.moveTo(start[0], start[1]);
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], end[0], end[1]);
        ctx.stroke();
        start = end;
      }
      ctx.restore();
    }

    function clear(ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }

    // Draw the whole page again (after undo, eraser, new page, theme...)
    // The highlighter goes first (UNDER the ink), so written text stays sharp.
    function redraw() {
      clear(mainCtx);
      clear(liveCtx);
      const strokes = page().strokes;
      strokes.forEach((s) => { if (s.tool === 'hl') drawStroke(mainCtx, s); });
      strokes.forEach((s) => { if (s.tool !== 'hl') drawStroke(mainCtx, s); });
      drawCursor();
    }

    // While drawing: only the "live" layer is redrawn, once per frame (60 fps)
    function scheduleLive() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        drawLiveNow();
      });
    }

    // The "live" layer = every line being drawn right now (one per finger)
    function drawLiveNow() {
      clear(liveCtx);
      drawing.forEach((d) => drawStroke(liveCtx, d.stroke));
      drawCursor();
    }

    // Eraser: a thin circle shows what will be erased (mouse / stylus hover, or while erasing)
    function drawCursor() {
      if (!cursorPt || tools.tool !== 'eraser' || !rect || !rect.width) return;
      const r = ERASER[tools.size] || ERASER[2];
      const px = 1 / (s * view.z);                    // 1 screen pixel, in board units
      liveCtx.save();
      liveCtx.beginPath();
      liveCtx.arc(cursorPt[0], cursorPt[1], r, 0, Math.PI * 2);
      liveCtx.fillStyle = palette.ink;
      liveCtx.globalAlpha = 0.08;
      liveCtx.fill();
      liveCtx.globalAlpha = 0.6;
      liveCtx.lineWidth = 1.5 * px;
      liveCtx.strokeStyle = palette.ink;
      liveCtx.stroke();
      liveCtx.restore();
    }

    function setCursor(pt) {
      cursorPt = pt;
      scheduleLive();
    }

    /* TRAIT DROIT: she keeps the finger / stylus still at the end of a line
       → the line becomes straight. Moving afterwards moves its end (like a ruler).
       Almost flat (or almost vertical) = perfectly flat (or vertical). */
    function armHold(id, d, pt) {
      clearTimeout(d.hold);
      d.holdAt = pt;
      if (d.straight || d.path < 30) return;          // too short: a dot or a small letter
      d.hold = setTimeout(() => {
        if (drawing.get(id) !== d) return;
        d.straight = true;
        const pts = d.stroke.pts;
        // Same thickness all along: the average pressure of the line
        const p = Math.round((pts.reduce((sum, q) => sum + q[2], 0) / pts.length) * 100) / 100;
        d.stroke.pts = [[pts[0][0], pts[0][1], p], [pts[pts.length - 1][0], pts[pts.length - 1][1], p]];
        snapStraight(d);
        if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { /* ignore */ } }
        scheduleLive();
      }, HOLD_MS);
    }

    // Almost horizontal / vertical (≤ 6°) → exactly horizontal / vertical
    function snapStraight(d) {
      const [a, b] = d.stroke.pts;
      const angle = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI);
      if (angle < 6 || angle > 174) b[1] = a[1];
      else if (Math.abs(angle - 90) < 6) b[0] = a[0];
    }


    /* ---------- 6. UNDO / REDO ----------
       Before each change we keep a copy of the list of strokes. */
    function remember() {
      undoStack.push(page().strokes.slice());
      if (undoStack.length > 60) undoStack.shift();
      redoStack = [];
    }

    function undo() {
      if (!undoStack.length) return;
      redoStack.push(page().strokes);
      page().strokes = undoStack.pop();
      redraw();
      changed();
    }

    function redo() {
      if (!redoStack.length) return;
      undoStack.push(page().strokes);
      page().strokes = redoStack.pop();
      redraw();
      changed();
    }

    function changed() {
      updateBar();
      onChange(getData());
    }


    /* ---------- 7. FINGER / STYLUS ---------- */
    function pointFrom(e) {
      // Screen position → board position (the zoom is taken into account)
      const x = (e.clientX - rect.left - view.x) / (s * view.z);
      const y = (e.clientY - rect.top - view.y) / (s * view.z);
      // A stylus gives the pressure (0 to 1). A finger or mouse = 0.5.
      const p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(p * 100) / 100];
    }

    // Eraser: remove every stroke that passes near the eraser
    function eraseAt(pt) {
      const r = ERASER[tools.size] || ERASER[2];
      // If the finger moved fast, also check the points in between
      const steps = lastErase ? Math.max(1, Math.ceil(Math.hypot(pt[0] - lastErase[0], pt[1] - lastErase[1]) / (r / 2))) : 1;
      const spots = [];
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        spots.push(lastErase ? [lastErase[0] + (pt[0] - lastErase[0]) * t, lastErase[1] + (pt[1] - lastErase[1]) * t] : pt);
      }
      lastErase = pt;
      const before = page().strokes.length;
      page().strokes = page().strokes.filter((s) => {
        const reach = r + (s.tool === 'hl' ? HIGHLIGHT[s.size] : PEN[s.size]) / 2;
        return !s.pts.some((p) => spots.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < reach));
      });
      if (page().strokes.length !== before) {
        erasedAny = true;
        redraw();
      }
    }

    /* Two modes (button "Touches multiples" in the toolbar, saved):
       - OFF (default) = ONE touch writes. She can rest her hand on the screen:
           · a very big touch (a palm) is ignored, when the screen tells its size
           · a touch that lands WHILE she writes is ignored (her hand)
           · 2 touches that land before she really writes: we WAIT a few pixels
             to see which ones move (see "pending" below; nothing is lost, the
             points are kept and drawn once we know):
               both move        → 2-finger ZOOM / move the board
               only one moves   → that one writes, the other is her palm
       - ON = every finger draws its own line at the same time (no zoom).
       With a stylus, touches are always ignored (the stylus is the pen). */
    const PALM_SIZE = 42;      // a touch at least this big (px) = a palm, not a finger
    const SMALL_PATH = 20;     // moved less than this (board units) = "barely moved"
    const BOTH = 5;            // px: both touches moved at least this much = a ZOOM
    const DECIDE = 24;         // px: one moved this much and the other did not = WRITING
                               // (the moves of the 2 fingers arrive one after the other,
                               //  so we give the second finger a little time to move too)

    const isPalm = (e) => e.pointerType === 'touch' && ((e.width || 0) >= PALM_SIZE || (e.height || 0) >= PALM_SIZE);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const newStroke = (pts) => ({ tool: tools.tool, color: tools.color, size: tools.size, pts });

    // Forget a line that was in fact the hand, and ignore that touch until it lifts
    function dropPointer(id) {
      const d = drawing.get(id);
      if (d) clearTimeout(d.hold);
      drawing.delete(id);
      blocked.add(id);
      try { live.releasePointerCapture(id); } catch (err) { /* ignore */ }
    }

    // "pending" is over: this touch writes, the other one is ignored (palm)
    function chooseWriter(win, lose) {
      pending = null;
      blocked.add(lose.id);
      drawing.set(win.id, { stroke: newStroke(win.pts), path: SMALL_PATH, touch: true });
      scheduleLive();
    }

    // The eraser end of a stylus (or its eraser button) erases, whatever the tool
    const penEraser = (e) => e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) === 32);

    live.addEventListener('pointerdown', (e) => {
      if (e.button > 0 && !penEraser(e)) return;          // right click
      e.preventDefault();
      const id = e.pointerId;
      const touch = e.pointerType === 'touch';
      const now = performance.now();

      // A stylus: from now on touches are the hand. Lines started by a touch are dropped.
      if (e.pointerType === 'pen') {
        penSeen = true;
        pending = null;
        gesture = null;
        drawing.forEach((d, pid) => { if (d.touch) dropPointer(pid); });
      }
      if (touch && penSeen) { blocked.add(id); return; }  // palm rejection (stylus)
      if (!tools.multi && isPalm(e)) { blocked.add(id); return; }
      if (pending || gesture) { blocked.add(id); return; } // a 3rd touch: ignored
      rect = paper.getBoundingClientRect();

      // Something is already touching the board
      const busy = drawing.size > 0 || eraserId !== null;
      if (busy && (!tools.multi || tools.tool === 'eraser')) {
        const [firstId, first] = [...drawing.entries()][0] || [];
        // ONE touch mode, a finger is down but has not really written yet:
        // wait and see (zoom, or palm + finger?)
        if (!tools.multi && touch && eraserId === null && drawing.size === 1 && first.touch && first.path < SMALL_PATH) {
          try { live.setPointerCapture(id); } catch (err) { /* ignore */ }
          clearTimeout(first.hold);
          drawing.delete(firstId);
          drawLiveNow();
          pending = {
            a: { id: firstId, pts: first.stroke.pts, start: first.screen, now: first.screen, t0: first.t0 },
            b: { id, pts: [pointFrom(e)], start: [e.clientX, e.clientY], now: [e.clientX, e.clientY], t0: now }
          };
          return;
        }
        // The eraser was the palm (it barely moved and erased nothing): this finger takes over
        const palmFirst = touch && eraserId !== null && eraserPath < SMALL_PATH && !erasedAny;
        if (!palmFirst) { blocked.add(id); return; }       // the new touch is the hand
        blocked.add(eraserId);
        eraserId = null;
        undoStack.pop();
      }

      try { live.setPointerCapture(id); } catch (err) { /* ignore */ }
      const pt = pointFrom(e);

      if (tools.tool === 'eraser' || penEraser(e)) {
        eraserId = id;
        eraserPath = 0;
        remember();
        erasedAny = false;
        lastErase = null;
        eraseAt(pt);
        if (tools.tool === 'eraser') setCursor(pt);
      } else {
        const d = { stroke: newStroke([pt]), path: 0, touch, screen: [e.clientX, e.clientY], t0: now };
        drawing.set(id, d);
        armHold(id, d, pt);
        scheduleLive();
      }
    });

    // Mouse / stylus hovering with the eraser: show the circle. Leaving: hide it.
    live.addEventListener('pointerleave', () => { if (cursorPt) setCursor(null); });

    live.addEventListener('pointermove', (e) => {
      const id = e.pointerId;
      if (blocked.has(id)) return;

      // 2 touches, not sure yet: zoom, or palm + finger?
      if (pending && (id === pending.a.id || id === pending.b.id)) {
        e.preventDefault();
        const t = id === pending.a.id ? pending.a : pending.b;
        t.now = [e.clientX, e.clientY];
        t.pts.push(pointFrom(e));
        const ma = dist(pending.a.start, pending.a.now);
        const mb = dist(pending.b.start, pending.b.now);
        if (ma >= BOTH && mb >= BOTH) {
          // Both move: ZOOM. We remember the board point under the middle of the fingers.
          const mid = [(pending.a.start[0] + pending.b.start[0]) / 2, (pending.a.start[1] + pending.b.start[1]) / 2];
          gesture = {
            a: pending.a, b: pending.b,
            startDist: Math.max(20, dist(pending.a.start, pending.b.start)),
            startZ: view.z,
            anchor: [(mid[0] - rect.left - view.x) / view.z, (mid[1] - rect.top - view.y) / view.z]
          };
          pending = null;
        } else if (Math.max(ma, mb) < DECIDE) {
          return;                                       // too early to know
        } else if (mb > ma) {
          chooseWriter(pending.b, pending.a);           // the new finger writes
          return;
        } else {
          chooseWriter(pending.a, pending.b);           // the first finger writes
          return;
        }
      }

      // 2 fingers: zoom (distance between them) + move (middle point)
      if (gesture && (id === gesture.a.id || id === gesture.b.id)) {
        e.preventDefault();
        (id === gesture.a.id ? gesture.a : gesture.b).now = [e.clientX, e.clientY];
        const A = gesture.a.now;
        const B = gesture.b.now;
        view.z = Math.min(ZOOM_MAX, Math.max(1, gesture.startZ * (dist(A, B) / gesture.startDist)));
        view.x = (A[0] + B[0]) / 2 - rect.left - gesture.anchor[0] * view.z;
        view.y = (A[1] + B[1]) / 2 - rect.top - gesture.anchor[1] * view.z;
        showView();
        return;
      }

      const d = drawing.get(id);
      if (!d && id !== eraserId) {
        // Hovering (mouse, or stylus above the screen) with the eraser: move the circle
        if (tools.tool === 'eraser' && e.pointerType !== 'touch') {
          rect = rect || paper.getBoundingClientRect();
          setCursor(pointFrom(e));
        }
        return;
      }
      e.preventDefault();
      // getCoalescedEvents = all the small moves between two frames (smoother lines)
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      (events.length ? events : [e]).forEach((ev) => {
        const pt = pointFrom(ev);
        if (id === eraserId) {
          if (lastErase) eraserPath += Math.hypot(pt[0] - lastErase[0], pt[1] - lastErase[1]);
          eraseAt(pt);
          if (tools.tool === 'eraser') cursorPt = pt;
          return;
        }
        // Straight line: the end follows the finger
        if (d.straight) {
          const end = d.stroke.pts[1];
          end[0] = pt[0];
          end[1] = pt[1];
          snapStraight(d);
          return;
        }
        const last = d.stroke.pts[d.stroke.pts.length - 1];
        const step = Math.hypot(pt[0] - last[0], pt[1] - last[1]);
        if (step >= 1.2) { d.stroke.pts.push(pt); d.path += step; }
        // Moved since the timer started: start it again (she is not still)
        if (!d.holdAt || dist(pt, d.holdAt) > HOLD_MOVE) armHold(id, d, pt);
      });
      scheduleLive();
    });

    // 2-finger tap = undo (like in note apps). A small message says it.
    function tapUndo() {
      if (!undoStack.length) return;
      undo();
      if (BM.toast) BM.toast('Annulé. (↷ dans la barre pour refaire)', { duration: 1800 });
    }

    function endStroke(e) {
      const id = e.pointerId;
      const now = performance.now();
      // The 2nd finger of a 2-finger tap lifts quickly too → undo
      if (tapWait && id === tapWait.id) {
        blocked.delete(id);
        const quick = now < tapWait.until;
        tapWait = null;
        if (quick) tapUndo();
        return;
      }
      if (blocked.delete(id)) return;                     // a palm lifted: nothing to do
      // Still not sure and one lifts
      if (pending && (id === pending.a.id || id === pending.b.id)) {
        const win = id === pending.a.id ? pending.a : pending.b;
        const other = win === pending.a ? pending.b : pending.a;
        // 2 fingers landed together, barely moved and lift fast = a 2-FINGER TAP (undo).
        // (A palm lands long before the finger, so writing a dot with the hand down stays a dot.)
        const together = Math.abs(pending.b.t0 - pending.a.t0) < 180;
        const fast = now - Math.min(pending.a.t0, pending.b.t0) < TAP_MS;
        const still = dist(pending.a.start, pending.a.now) < TAP_MOVE && dist(pending.b.start, pending.b.now) < TAP_MOVE;
        if (together && fast && still) {
          pending = null;
          blocked.add(other.id);
          tapWait = { id: other.id, until: now + 250 };
          drawLiveNow();
          return;
        }
        // Otherwise it was a quick tap (a dot) by this finger
        chooseWriter(win, other);
      }
      // End of the zoom: the other finger must not start writing
      if (gesture && (id === gesture.a.id || id === gesture.b.id)) {
        blocked.add(id === gesture.a.id ? gesture.b.id : gesture.a.id);
        gesture = null;
        return;
      }
      if (id === eraserId) {
        eraserId = null;
        if (e.pointerType === 'touch') cursorPt = null;  // a finger: the circle goes with it
        drawLiveNow();
        if (erasedAny) changed(); else undoStack.pop();   // nothing erased: forget the copy
        return;
      }
      const d = drawing.get(id);
      if (!d) return;
      clearTimeout(d.hold);
      drawing.delete(id);
      remember();
      page().strokes.push(d.stroke);
      growPage(d.stroke);
      // A highlight goes UNDER the ink: draw the page again. Ink: just add it on top.
      if (d.stroke.tool === 'hl') redraw(); else drawStroke(mainCtx, d.stroke);
      drawLiveNow();
      changed();
      showTipOnce();
    }

    /* She wrote below the end of the page (full screen, tablet upright):
       the page becomes as tall as the paper she sees (in whole squares),
       so the next time, outside full screen, the whole page is shown. */
    function growPage(stroke) {
      const bottom = Math.max(...stroke.pts.map((p) => p[1]));
      if (bottom <= pageH() - 4) return;
      const seen = (rect.height - view.y) / (s * view.z);   // board units down to the screen bottom
      const h = Math.min(H * 4, Math.ceil(Math.max(bottom + CELL, seen) / CELL) * CELL);
      if (h <= pageH()) return;
      page().h = h;
      setPaperShape();
    }

    // After her very first line (once per device): the 2 gestures she cannot guess
    function showTipOnce() {
      try {
        if (localStorage.getItem('bm-board-tip')) return;
        localStorage.setItem('bm-board-tip', '1');
      } catch (err) { return; }
      if (BM.toast) {
        BM.toast('Astuce : reste immobile à la fin d’un trait = ligne droite. Tape à 2 doigts = annuler.', { duration: 9000 });
      }
    }

    // Computer: Ctrl + wheel (= pinch on a trackpad) zooms. When zoomed, the wheel moves the board.
    live.addEventListener('wheel', (e) => {
      rect = paper.getBoundingClientRect();
      // More page than paper (zoomed, or a wide screen in full screen): the wheel moves the board
      const more = view.z > 1.01 || pageH() * s > rect.height + 1;
      if (!e.ctrlKey && !more) return;                   // else the page scrolls as usual
      e.preventDefault();
      if (e.ctrlKey) {
        zoomAt(e.clientX, e.clientY, view.z * Math.exp(-e.deltaY * 0.01));
      } else {
        view.x -= e.deltaX;
        view.y -= e.deltaY;
        showView();
      }
    }, { passive: false });

    live.addEventListener('pointerup', endStroke);
    live.addEventListener('pointercancel', endStroke);
    // No right-click menu / magnifier on the board
    live.addEventListener('contextmenu', (e) => e.preventDefault());


    /* ---------- 8. TOOLBAR ---------- */
    function saveTools() {
      try { localStorage.setItem(TOOLS_KEY, JSON.stringify(tools)); } catch (e) { /* ignore */ }
    }

    function updateBar() {
      root.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tools.tool)));
      root.querySelectorAll('[data-color]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.color === tools.color)));
      root.querySelectorAll('[data-size]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.size) === tools.size)));
      $('[data-undo]').disabled = !undoStack.length;
      $('[data-redo]').disabled = !redoStack.length;
      $('[data-bg]').value = data.bg;
      paper.dataset.bg = data.bg;
      paper.dataset.activeTool = tools.tool;
      $('[data-page-num]').textContent = `Page ${pageIndex + 1} / ${data.pages.length}`;
      $('[data-page-prev]').disabled = pageIndex === 0;
      $('[data-page-next]').disabled = pageIndex === data.pages.length - 1;
      $('[data-page-delete]').hidden = data.pages.length < 2;
      // "Touches multiples": Oui / Non
      $('[data-multi]').setAttribute('aria-pressed', String(!!tools.multi));
      $('[data-multi]').title = tools.multi
        ? 'Touches multiples : chaque doigt écrit'
        : 'Une seule touche : tu peux poser ta main sur l’écran';
      $('[data-multi-state]').textContent = tools.multi ? 'Oui' : 'Non';
    }

    function goToPage(index) {
      pageIndex = Math.max(0, Math.min(index, data.pages.length - 1));
      undoStack = [];
      redoStack = [];
      disarmDelete();
      setPaperShape();
      view.y = 0;                                         // a new page starts at its top
      if (rect && rect.width) applyView();
      redraw();
      updateBar();
    }

    function disarmDelete() {
      clearTimeout(deleteArmed);
      deleteArmed = 0;
      $('[data-page-delete-label]').textContent = 'Supprimer la page';
    }

    /* FULL SCREEN ("Agrandir"): the paper fills the WHOLE screen. The tools float
       on top; the small arrow hides them (only the paper and the arrow stay)
       and shows them again. Hidden or not is remembered (tools.barHidden). */
    function setFocus(on) {
      root.classList.toggle('is-focus', on);
      document.body.classList.toggle('board-open', on);
      const btn = $('[data-focus]');
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Réduire le tableau' : 'Agrandir le tableau');
      btn.title = on ? 'Réduire' : 'Agrandir';
      btn.innerHTML = icon(on ? 'shrink' : 'expand');
      view = { z: 1, x: 0, y: 0 };                         // the new size starts at 100 %, top of the page
      setBarHidden(on && !!tools.barHidden);
    }

    function setBarHidden(hidden) {
      root.classList.toggle('tools-hidden', hidden);
      const t = $('[data-bar-toggle]');
      t.setAttribute('aria-expanded', String(!hidden));
      t.setAttribute('aria-label', hidden ? 'Montrer les outils' : 'Cacher les outils');
      t.title = hidden ? 'Montrer les outils' : 'Cacher les outils';
      placeToggle();
    }

    // The arrow sits just under the floating toolbar (or at the top when it is hidden)
    function placeToggle() {
      const bar = $('.board__bar');
      root.style.setProperty('--bar-h', `${bar.offsetHeight}px`);
    }
    if (window.ResizeObserver) new ResizeObserver(placeToggle).observe($('.board__bar'));

    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      if (b.dataset.tool) {
        useTool(b.dataset.tool);
        if (tools.tool !== 'eraser' && cursorPt) setCursor(null);
      } else if (b.dataset.color) {
        // Picking a color while erasing = back to the last pen / highlighter
        if (tools.tool === 'eraser') useTool(tools.lastDraw || 'pen');
        tools.color = b.dataset.color;
        tools[tools.tool].color = tools.color;            // this tool remembers it
      } else if (b.dataset.size) {
        tools.size = Number(b.dataset.size);
        tools[tools.tool].size = tools.size;
      } else if (b.hasAttribute('data-zoom-reset')) {
        resetView();
        return;
      } else if (b.hasAttribute('data-multi')) {
        tools.multi = !tools.multi;
        if (BM.toast) {
          BM.toast(tools.multi
            ? 'Touches multiples : chaque doigt écrit.'
            : 'Une seule touche : pose ta main sans souci. Pince à 2 doigts pour zoomer.');
        }
      } else if (b.hasAttribute('data-undo')) {
        undo();
      } else if (b.hasAttribute('data-redo')) {
        redo();
      } else if (b.hasAttribute('data-clear')) {
        if (!page().strokes.length) return;
        remember();
        const clearedPage = page();
        const before = clearedPage.strokes;
        clearedPage.strokes = [];
        redraw();
        changed();
        // "Annuler" gives back exactly the erased strokes (undo() could undo a newer stroke instead)
        if (BM.toast) {
          BM.toast('Page effacée.', {
            action: 'Annuler',
            onAction: () => {
              if (!data.pages.includes(clearedPage)) return;   // the page is gone
              clearedPage.strokes = before;
              if (page() === clearedPage) redraw();
              changed();
            }
          });
        }
      } else if (b.hasAttribute('data-focus')) {
        setFocus(!root.classList.contains('is-focus'));
      } else if (b.hasAttribute('data-bar-toggle')) {
        tools.barHidden = !root.classList.contains('tools-hidden');
        setBarHidden(tools.barHidden);
      } else if (b.hasAttribute('data-page-prev')) {
        goToPage(pageIndex - 1);
      } else if (b.hasAttribute('data-page-next')) {
        goToPage(pageIndex + 1);
      } else if (b.hasAttribute('data-page-add')) {
        data.pages.splice(pageIndex + 1, 0, { strokes: [] });
        goToPage(pageIndex + 1);
        changed();
      } else if (b.hasAttribute('data-page-delete')) {
        if (!deleteArmed) {
          // First click: ask. Second click (within 3 s): delete.
          $('[data-page-delete-label]').textContent = 'Confirmer ?';
          deleteArmed = setTimeout(disarmDelete, 3000);
          return;
        }
        disarmDelete();
        const removedAt = pageIndex;
        const removedPage = data.pages.splice(pageIndex, 1)[0];
        goToPage(pageIndex);
        changed();
        if (BM.toast) {
          BM.toast('Page supprimée.', {
            action: 'Annuler',
            onAction: () => {
              data.pages.splice(removedAt, 0, removedPage);   // back at the same place
              goToPage(removedAt);
              changed();
            }
          });
        }
      }
      saveTools();
      updateBar();
    });

    $('[data-bg]').addEventListener('change', (e) => {
      data.bg = e.target.value;
      changed();
    });

    // Ctrl+Z / Ctrl+Y (keyboard), only when the board is on screen
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;   // already handled (Ctrl+Z on an "Annuler" message: do not undo twice)
      if (!root.offsetParent && !root.classList.contains('is-focus')) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      if (tag === 'select' || document.querySelector('dialog[open]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = (e.key || '').toLowerCase();
      if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      // P = stylo, S = surligneur, G = gomme (keyboard of a tablet or a computer)
      else if (!mod && !e.altKey && ({ p: 'pen', s: 'hl', g: 'eraser' })[k]) {
        e.preventDefault();
        useTool(({ p: 'pen', s: 'hl', g: 'eraser' })[k]);
        if (tools.tool !== 'eraser' && cursorPt) setCursor(null);
        saveTools();
        updateBar();
      }
    });

    // Redraw when the size changes (rotation, window, "Agrandir")
    if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(paper);
    else window.addEventListener('resize', resize);

    // Redraw with the new colors when the theme changes
    new MutationObserver(() => { readPalette(); redraw(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });


    /* ---------- 9. LOAD / READ ---------- */
    function load(saved) {
      const pages = saved && Array.isArray(saved.pages) && saved.pages.length ? saved.pages : [{ strokes: [] }];
      data = {
        bg: saved && saved.bg ? saved.bg : 'grid',
        pages: pages.map((p) => {
          const page = { strokes: Array.isArray(p.strokes) ? p.strokes : [] };
          // A taller page (written in full screen, tablet upright) keeps its height
          if (Number(p.h) > H && Number(p.h) <= H * 4) page.h = Number(p.h);
          return page;
        })
      };
      readPalette();
      view = { z: 1, x: 0, y: 0 };                         // a new test opens at 100 %
      goToPage(0);
      resize();
    }

    function getData() {
      return data;
    }

    function isEmpty() {
      return data.pages.every((p) => !p.strokes.length);
    }

    updateBar();

    return {
      load,
      getData,
      isEmpty,
      resize,
      isFocus: () => root.classList.contains('is-focus'),
      exitFocus: () => setFocus(false)
    };
  };
})();
