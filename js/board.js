/* =============================================================
   BRIG MAËLLE · the handwriting board ("tableau")
   -------------------------------------------------------------
   She writes and draws with her finger or a stylus (tablet).
     - Tools: stylo (pen), surligneur (highlighter), gomme (eraser)
     - 6 colors, 3 sizes, undo / redo, several pages
     - Background: blank, lines or squares (carreaux)
     - "Agrandir": the board takes the whole screen
     - With a stylus, the hand resting on the screen is ignored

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

  const COLORS = [
    { key: 'ink', name: 'Encre' },
    { key: 'red', name: 'Rouge' },
    { key: 'blue', name: 'Bleu' },
    { key: 'green', name: 'Vert' },
    { key: 'orange', name: 'Orange' },
    { key: 'purple', name: 'Violet' }
  ];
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
    let tools = { tool: 'pen', color: 'ink', size: 1 };
    try { Object.assign(tools, JSON.parse(localStorage.getItem(TOOLS_KEY)) || {}); } catch (e) { /* ignore */ }

    let current = null;                  // the stroke being drawn
    let activePointer = null;            // the finger / stylus that draws
    let penSeen = false;                 // a stylus was used → ignore the palm
    let rect = null;                     // position of the board on screen
    let palette = {};                    // color key → real color (depends on the theme)
    let erasedAny = false;
    let lastErase = null;
    let frame = 0;
    let deleteArmed = 0;                 // "delete page" needs 2 clicks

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
        <div class="board__group board__group--end">
          <label class="sr-only" for="board-bg">Fond du tableau</label>
          <select class="board__select" id="board-bg" data-bg>
            ${BACKGROUNDS.map((b) => `<option value="${b.key}">${b.name}</option>`).join('')}
          </select>
          <button class="tool tool--icon" type="button" data-clear title="Effacer la page" aria-label="Effacer la page">${icon('trash')}</button>
          <button class="tool tool--icon" type="button" data-focus title="Agrandir" aria-label="Agrandir le tableau" aria-pressed="false">${icon('expand')}</button>
        </div>
      </div>

      <div class="board__paper" data-paper>
        <canvas class="board__canvas" data-main aria-hidden="true"></canvas>
        <canvas class="board__canvas board__canvas--live" data-live role="img" aria-label="Tableau pour écrire à la main"></canvas>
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
       retina screens). setTransform lets us draw in board units. */
    function resize() {
      rect = paper.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      [main, live].forEach((c) => {
        c.width = Math.round(rect.width * dpr);
        c.height = Math.round(rect.height * dpr);
        c.getContext('2d').setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
      });
      redraw();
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
    function redraw() {
      clear(mainCtx);
      clear(liveCtx);
      page().strokes.forEach((s) => drawStroke(mainCtx, s));
    }

    // While drawing: only the "live" layer is redrawn, once per frame (60 fps)
    function scheduleLive() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        clear(liveCtx);
        if (current) drawStroke(liveCtx, current);
      });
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
      const x = ((e.clientX - rect.left) / rect.width) * W;
      const y = ((e.clientY - rect.top) / rect.height) * H;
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

    live.addEventListener('pointerdown', (e) => {
      if (activePointer !== null) return;                 // one finger at a time
      if (e.pointerType === 'pen') penSeen = true;
      if (e.pointerType === 'touch' && penSeen) return;   // palm rejection
      if (e.button > 0) return;                           // right click
      e.preventDefault();
      activePointer = e.pointerId;
      try { live.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      rect = paper.getBoundingClientRect();
      const pt = pointFrom(e);

      if (tools.tool === 'eraser') {
        remember();
        erasedAny = false;
        lastErase = null;
        eraseAt(pt);
      } else {
        current = { tool: tools.tool, color: tools.color, size: tools.size, pts: [pt] };
        scheduleLive();
      }
    });

    live.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointer) return;
      e.preventDefault();
      // getCoalescedEvents = all the small moves between two frames (smoother lines)
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      (events.length ? events : [e]).forEach((ev) => {
        const pt = pointFrom(ev);
        if (tools.tool === 'eraser') { eraseAt(pt); return; }
        const last = current.pts[current.pts.length - 1];
        if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 1.2) current.pts.push(pt);
      });
      if (current) scheduleLive();
    });

    function endStroke(e) {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      if (tools.tool === 'eraser') {
        if (erasedAny) changed(); else undoStack.pop();   // nothing erased: forget the copy
        return;
      }
      if (!current) return;
      remember();
      page().strokes.push(current);
      drawStroke(mainCtx, current);
      current = null;
      clear(liveCtx);
      changed();
    }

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
    }

    function goToPage(index) {
      pageIndex = Math.max(0, Math.min(index, data.pages.length - 1));
      undoStack = [];
      redoStack = [];
      disarmDelete();
      redraw();
      updateBar();
    }

    function disarmDelete() {
      clearTimeout(deleteArmed);
      deleteArmed = 0;
      $('[data-page-delete-label]').textContent = 'Supprimer la page';
    }

    function setFocus(on) {
      root.classList.toggle('is-focus', on);
      document.body.classList.toggle('board-open', on);
      const btn = $('[data-focus]');
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Réduire le tableau' : 'Agrandir le tableau');
      btn.title = on ? 'Réduire' : 'Agrandir';
      btn.innerHTML = icon(on ? 'shrink' : 'expand');
    }

    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      if (b.dataset.tool) {
        tools.tool = b.dataset.tool;
      } else if (b.dataset.color) {
        tools.color = b.dataset.color;
        if (tools.tool === 'eraser') tools.tool = 'pen';   // picking a color = back to the pen
      } else if (b.dataset.size) {
        tools.size = Number(b.dataset.size);
      } else if (b.hasAttribute('data-undo')) {
        undo();
      } else if (b.hasAttribute('data-redo')) {
        redo();
      } else if (b.hasAttribute('data-clear')) {
        if (!page().strokes.length) return;
        remember();
        page().strokes = [];
        redraw();
        changed();
        if (BM.toast) BM.toast('Page effacée. Appuie sur ↶ pour annuler.');
      } else if (b.hasAttribute('data-focus')) {
        setFocus(!root.classList.contains('is-focus'));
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
        data.pages.splice(pageIndex, 1);
        goToPage(pageIndex);
        changed();
        if (BM.toast) BM.toast('Page supprimée.');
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
      if (!root.offsetParent && !root.classList.contains('is-focus')) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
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
        pages: pages.map((p) => ({ strokes: Array.isArray(p.strokes) ? p.strokes : [] }))
      };
      readPalette();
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
