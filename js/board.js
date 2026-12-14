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
         · TRAIT DROIT + FORMES: keep the finger / stylus still for a moment at
           the end of a line → it becomes straight (almost flat = perfectly flat);
           a closed drawing becomes a perfect circle / ellipse / rectangle /
           triangle (like Notes on the iPad). Keep moving = bigger / smaller.
         · SMOOTH INK: every move of the pen is used (up to 240 Hz), soft
           pressure, a guessed piece ahead of the pen (the ink sticks to it),
           clean round edges, only the new bit painted at each frame
         · GOMME PRÉCISE (default): erases only where it passes, or
           "Trait entier" (the whole line), button next to the sizes
         · tap with 2 FINGERS = undo (one touch mode)
         · the eraser shows a circle; the eraser end of a stylus erases
         · computer keys: P = stylo, S = surligneur, G = gomme, M = déplacer
     - PHOTOS on a page (part 10): button "Image" (or paste / drop a
       picture). Tool "Déplacer": touch a photo to select it, drag to move,
       corners = bigger / smaller, round handle on top = turn it, small bar
       = premier plan / arrière-plan / dupliquer / supprimer (with "Annuler").
       Double tap = as wide as the page. Keys: Suppr = delete the selected
       photo, Échap = no more selection. The ink is drawn ABOVE the photos.
       The photo FILES are kept by js/note-images.js (BM.noteImages); the
       board only keeps where they sit:
         page.images = [{ id, f, x, y, w, h, r }]   (board units, r = degrees,
         f = the file id, the last one of the list is in front)

   HOW IT WORKS
   A drawing is saved as a list of "strokes" (one stroke = the finger
   touching, moving, then leaving). Each stroke keeps its points:
     { tool: 'pen', color: 'ink', size: 1, pts: [[x, y, pressure], ...] }
   x and y are on a fixed board of 1200 × 900, so the drawing looks
   the same on any screen size. To show it, we draw every stroke
   again on a <canvas> (a drawing surface).

   USE (in js/revision.js):
     const board = BM.createBoard(element, { onChange: (data) => save(data) });
     board.load({ bg: 'grid', pages: [{ strokes: [], images: [] }] });
     board.setNoteKey('test:ab12');   // where the photos are kept (BM.noteImages)
     board.addImages(files);          // File[] → photos on the current page
     board.release();                 // leaving the note: no selection, no <img> left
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
  const RULER_P = 0.5;                   // ruler: one even thickness all along the line
  const HOLD_MS = 550;                  // still this long at the end of a line = straight line
  const HOLD_MOVE = 5;                   // moving less than this (board units) = "still"
  const TAP_MS = 320;                    // 2 fingers down + up within this time = a tap (undo)
  const TAP_MOVE = 12;                   // px: a tap barely moves
  /* SMOOTH INK (owner asked 2026-12-03: "smoother, high Hz, like Notes on the iPad")
     - every small move between two frames is used (getCoalescedEvents, up to 240 Hz with a stylus)
     - the stylus pressure is softened (no wobbly thickness), a finger / mouse gets a
       "speed pressure" (slow = a bit thicker, fast = a bit thinner), like a real pen
     - a finger trembles a little: a soft smoothing at slow speed (never with a stylus)
     - PREDICTION: the line is drawn a few milliseconds AHEAD of the last point
       (where the pen is going), so the ink sticks to the pen tip. That piece is
       only shown, never saved, and it disappears as soon as the pen stops.
     SMOOTHER STILL (2026-12-03, "no delay, smooth, like Apple Notes"):
     - a pen line is ONE filled shape with smooth edges and a thickness that
       changes smoothly (part 5: sampleLine + addRibbons), not many short pieces
     - while she writes, only the NEW bit near the pen is painted, in a small
       rectangle (part 5b): the work per frame stays tiny, even for a long line
       on a big high-resolution iPad canvas
     - every line's shape is built once and remembered (geoOf): long pages
       scroll and zoom without redrawing everything from scratch
     - no jump when she lifts the pen: the line keeps exactly the shape she saw */
  const PREDICT_MS = 14;                 // how far ahead the line is guessed (ms)
  const PREDICT_MAX = 12;                // never more than this ahead (board units): a wrong guess stays tiny
  const FINGER_P_SLOW = 0.56;            // "pressure" of a slow finger / mouse (0.5 = before)
  const FINGER_P_FAST = 0.42;            // … of a fast one
  const FAST_SPEED = 1.8;                // board units per ms = "fast"
  const ERASE_STEP = 2;                  // precise eraser: the line is checked every 2 board units
  const HIRES = 1.5;                     // "Haute résolution": the canvases get 1.5× more pixels per side
  const TAPER = 18;                      // "Bouts fins": the line gets thin over its first / last 18 units
  const LIFT_MIN = 0.3;                  // the lift point is added to the line if it is this far from the last point

  /* "RÉGLAGES DU TABLEAU" (owner asked 2026-12-03: "a small settings area where she can
     toggle a lot of the features on and off"): the gear in the toolbar opens a small
     window with one switch per feature. Saved in bm-board-tools.opts (her account
     syncs it). special = not in opts but somewhere else of "tools" (older buttons). */
  const OPTS = [
    { group: 'Écriture', key: 'predict', on: true, label: 'Encre en avance', hint: 'Le trait colle à la pointe : il devine où va le stylo' },
    { group: 'Écriture', key: 'instant', on: true, label: 'Réaction immédiate', hint: 'Dessine dès que le stylo bouge, sans attendre l’image suivante' },
    { group: 'Écriture', key: 'hires', on: true, label: 'Haute résolution', hint: 'Traits plus nets et plus lisses (plus de pixels)' },
    { group: 'Écriture', key: 'pressure', on: true, label: 'Pression du stylet', hint: 'Appuyer plus fort = trait plus épais' },
    { group: 'Écriture', key: 'speedWidth', on: true, label: 'Épaisseur selon la vitesse', hint: 'Doigt ou souris : lent = un peu plus épais, rapide = plus fin' },
    { group: 'Écriture', key: 'smooth', on: true, label: 'Lissage du doigt', hint: 'Adoucit les petits tremblements du doigt' },
    { group: 'Écriture', key: 'taper', on: false, label: 'Bouts fins (plume)', hint: 'Les traits s’affinent au début et à la fin' },
    { group: 'Gestes', key: 'straight', on: true, label: 'Ligne droite', hint: 'Reste immobile à la fin d’un trait = ligne bien droite' },
    { group: 'Gestes', key: 'shapes', on: true, label: 'Formes parfaites', hint: 'Reste immobile après un cercle, un rectangle, un triangle' },
    { group: 'Gestes', key: 'tapUndo', on: true, label: 'Taper à 2 doigts = annuler', hint: 'Une petite tape avec 2 doigts annule le dernier trait' },
    { group: 'Gestes', key: 'pinch', on: true, label: 'Zoom à 2 doigts', hint: 'Pincer pour zoomer (sinon 2 doigts font seulement défiler)' },
    { group: 'Gestes', key: 'multi', special: true, label: 'Touches multiples', hint: 'Chaque doigt écrit (sinon tu peux poser ta main)' },
    { group: 'Gomme', key: 'precise', special: true, label: 'Gomme précise', hint: 'Efface seulement là où tu passes (sinon le trait entier)' },
    { group: 'Gomme', key: 'eraserBack', on: false, label: 'Gomme temporaire', hint: 'Après avoir gommé, retour tout seul au stylo' },
    { group: 'Gomme', key: 'penButton', on: true, label: 'Gomme du stylet', hint: 'Le bout gomme (ou le bouton) du stylet efface' },
    { group: 'Gomme', key: 'cursor', on: true, label: 'Cercle de la gomme', hint: 'Montre ce que la gomme va effacer' },
    { group: 'Confort', key: 'hideBar', on: false, label: 'Cacher les outils en écrivant', hint: 'Plein écran : la barre s’efface pendant que tu écris' },
    { group: 'Confort', key: 'wake', on: true, label: 'Écran toujours allumé', hint: 'Plein écran : l’écran ne s’éteint pas tout seul' },
    { group: 'Confort', key: 'scrollTab', on: true, label: 'Barre de défilement', hint: 'La petite barre à droite pour descendre vite' },
    { group: 'Confort', key: 'vibrate', on: true, label: 'Vibration', hint: 'Petite vibration quand un trait devient droit ou une forme' }
  ];
  // Pattern of the paper ("Fond" button). "Uni" = no squares, no lines.
  const BACKGROUNDS = [
    { key: 'grid', name: 'Carreaux' },
    { key: 'lines', name: 'Lignes' },
    { key: 'dots', name: 'Points' },
    { key: 'blank', name: 'Uni' }
  ];
  /* Color of the paper ("Fond" button). tone = dark or light paper: the ink
     colors follow it (white ink on black paper, dark ink on white paper).
     "auto" = the color of the theme (dark / light), like before. */
  const PAPERS = [
    { key: 'auto', name: 'Comme le thème', tone: null },
    { key: 'black', name: 'Noir', tone: 'dark' },
    { key: 'night', name: 'Bleu nuit', tone: 'dark' },
    { key: 'chalk', name: 'Tableau vert', tone: 'dark' },
    { key: 'white', name: 'Blanc', tone: 'light' },
    { key: 'cream', name: 'Crème', tone: 'light' },
    { key: 'sky', name: 'Bleu ciel', tone: 'light' },
    { key: 'rose', name: 'Rose pâle', tone: 'light' }
  ];
  const MAX_CANVAS_PX = 12e6;            // pixels per canvas at most (iPad refuses bigger ones)
  const TOOLS_KEY = 'bm-board-tools';    // her last tool / color / size
  // Photos (part 10), in board units
  const IMG_MIN = 60;                    // smallest photo width
  const IMG_START = W * 0.45;            // a new photo is at most this wide
  const IMG_MAX_PER_PAGE = 60;           // more than this in a save = broken data
  const ROT_SNAP = 4;                    // degrees: near 0 / 90 / 180 / 270 = exactly that
  const DOUBLE_TAP_MS = 350;             // 2 taps on a photo within this time = double tap

  // Small drawings (inline SVG) for the new buttons, same style as the sprite
  const svg = (paths) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICON_FRONT = svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>');
  const ICON_BACK = svg('<rect x="4" y="4" width="12" height="12" rx="2"/><path d="M20 8v10a2 2 0 0 1-2 2H8"/>');
  const ICON_DUP = svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/><path d="M14 11v6M11 14h6"/>');
  const ICON_ROTATE = svg('<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>');
  // The ruler (toolbar button "Règle"): a slanted ruler with its tick marks
  const ICON_RULER = svg('<path d="m14.5 3.5 6 6L9 21l-6-6z"/><path d="m7.5 12.5 2 2M10.5 9.5l2 2M13.5 6.5l2 2"/>');

  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  /* ---------- THE SIDE SCROLL TAB (like on the iPad) ----------
     A thin bar on the right edge that shows where she is on a long page.
     It grows while she scrolls, then fades. She can grab it and slide it
     (fast trip through a long page), or tap above / below it (one screen).
       BM.scrollTab(parent, { get, set })
         get() → { top, max, view }  px scrolled, px that can be scrolled, px visible
         set(top)                    scroll to "top" px
       returns { update(active), el }   update after every scroll */
  BM.scrollTab = function (parent, opts) {
    const el = document.createElement('div');
    el.className = 'scrolltab';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<span class="scrolltab__thumb"></span>';
    parent.appendChild(el);
    const thumb = el.firstChild;
    let fade = 0;
    let drag = null;
    let geo = { th: 44, track: 1 };

    function update(active) {
      const m = opts.get();
      const on = m.max > 1 && m.view > 0;
      el.classList.toggle('is-off', !on);
      if (!on) return;
      const track = el.clientHeight || 1;
      const th = Math.min(track, Math.max(44, track * (m.view / (m.view + m.max))));
      const y = (track - th) * Math.min(1, Math.max(0, m.top / m.max));
      geo = { th, track };
      thumb.style.height = `${th.toFixed(1)}px`;
      thumb.style.transform = `translateY(${y.toFixed(1)}px)`;
      if (active !== false && (active || drag)) {
        el.classList.add('is-active');
        clearTimeout(fade);
        fade = setTimeout(() => { if (!drag) el.classList.remove('is-active'); }, 1400);
      }
    }

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const m = opts.get();
      if (!(m.max > 1)) return;
      const r = el.getBoundingClientRect();
      const ty = parseFloat((thumb.style.transform.match(/translateY\(([-\d.]+)px\)/) || [0, 0])[1]) || 0;
      const y = e.clientY - r.top;
      if (y < ty || y > ty + geo.th) {
        // tap above / below the thumb: one screen up / down
        opts.set(Math.min(m.max, Math.max(0, m.top + (y < ty ? -1 : 1) * m.view * 0.9)));
        update(true);
        return;
      }
      drag = { id: e.pointerId, y0: e.clientY, top0: m.top, per: m.max / Math.max(1, geo.track - geo.th) };
      el.classList.add('is-dragging', 'is-active');
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault();
      const m = opts.get();
      opts.set(Math.min(m.max, Math.max(0, drag.top0 + (e.clientY - drag.y0) * drag.per)));
      update(true);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      el.classList.remove('is-dragging');
      update(true);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    // No iPad selection / magnifier on it
    el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(() => update(false)).observe(el);
    return { update, el };
  };

  /* options:
       onChange(data)  called after every change (save it)
       overlay: true   INK LAYER on top of something else ("Dessiner" in Écrire):
                       transparent, one page that is as tall as the paper, no zoom,
                       no photos, no pages; 2 fingers scroll the page (scroll(dy)).
       barHost         element where the toolbar goes (overlay: the notebook)
       scroll(dy)      overlay: move the page up / down by dy px */
  BM.createBoard = function (root, options) {
    options = options || {};
    const onChange = options.onChange || function () {};
    const OVERLAY = !!options.overlay;
    const scrollPage = typeof options.scroll === 'function' ? options.scroll : null;

    /* ---------- 1. STATE ---------- */
    let data = { bg: 'grid', paper: 'auto', pages: [{ strokes: [], images: [] }] };
    let pageIndex = 0;
    let undoStack = [];                  // older versions of the page (for ↶)
    let redoStack = [];                  // versions removed by ↶ (for ↷)
    // multi: false = one touch only (she can rest her palm), saved with the tools.
    // color / size = what the CURRENT tool uses. pen / hl / eraser = what each tool
    // remembers (switching tool brings back its own color and size).
    let tools = {
      tool: 'pen', color: 'ink', size: 1, multi: false,
      pen: { color: 'ink', size: 1 }, hl: { color: 'yellow', size: 2 }, eraser: { size: 2, mode: 'part' }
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
    // "Déplacer" is not kept for next time: the board always opens ready to write
    if (!['pen', 'hl'].includes(tools.lastDraw)) tools.lastDraw = 'pen';
    if (tools.tool === 'move') tools.tool = tools.lastDraw;
    if (!['pen', 'hl', 'eraser'].includes(tools.tool)) tools.tool = 'pen';
    ['pen', 'hl'].forEach((t) => {
      if (!okColor(tools[t].color)) tools[t].color = t === 'hl' ? 'yellow' : 'ink';
      if (!okSize(tools[t].size)) tools[t].size = t === 'hl' ? 2 : 1;
    });
    if (!okSize(tools.eraser.size)) tools.eraser.size = 2;
    // Eraser: 'part' = PRECISE (erases only where it passes, like Notes on the iPad),
    // 'stroke' = the whole line it touches (how it worked before)
    if (tools.eraser.mode !== 'stroke') tools.eraser.mode = 'part';
    // Ruler on = the pen / highlighter draw perfectly straight lines (saved with the tools)
    tools.ruler = tools.ruler === true;
    // Her choices of the "Réglages du tableau" window (gear in the toolbar)
    const readOpts = (saved) => {
      const o = {};
      OPTS.forEach((x) => { if (!x.special) o[x.key] = saved && typeof saved[x.key] === 'boolean' ? saved[x.key] : x.on; });
      return o;
    };
    tools.opts = readOpts(tools.opts);
    const opt = (k) => tools.opts[k] !== false;
    // The last "Fond" she chose: new notes start with it
    const okBg = (b) => BACKGROUNDS.some((x) => x.key === b);
    const okPaper = (p) => PAPERS.some((x) => x.key === p);
    if (!okBg(tools.lastBg)) tools.lastBg = 'grid';
    if (!okPaper(tools.lastPaper)) tools.lastPaper = 'auto';
    // The ink layer of "Écrire" never moves photos (the text has its own pictures)
    if (OVERLAY && tools.tool === 'move') tools.tool = 'pen';

    // Photos (part 10)
    let noteKey = null;                  // the note the photos belong to ("test:ID"...)
    let selId = null;                    // id of the selected photo (null = none)
    let imgDrag = null;                  // a photo being moved / resized / turned
    let imgFrame = 0;                    // one screen update per frame while dragging
    let lastTap = null;                  // { id, t }: to see a double tap on a photo
    const added = new Set();             // files added during this visit (see sweepAdded)
    const limboPages = new Set();        // deleted pages whose "Annuler" is still possible
    const limboImgs = new Set();         // deleted photos whose "Annuler" is still possible

    // Change tool: it brings back its own color and size.
    // "move" (Déplacer, for photos) has no color / size: it keeps the last ones.
    function useTool(t) {
      tools.tool = t;
      if (t !== 'move') deselectImage();          // the photo frame only lives in "Déplacer"
      const mem = tools[t];
      if (!mem) return;
      if (mem.color) tools.color = mem.color;
      tools.size = mem.size;
      if (t === 'pen' || t === 'hl') tools.lastDraw = t;   // a color picked while erasing goes back to this tool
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
    let tab = null;                      // the side scroll tab (BM.scrollTab, endless pages)
    let tabY = 0;                        // where the page was the last time the tab was drawn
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
          ${toolBtn('move', 'Déplacer', 'hand')}
          <!-- RÈGLE: on = every line of the pen / highlighter is perfectly straight (key R) -->
          <button class="tool tool--ruler" type="button" data-ruler aria-pressed="false" title="Règle : tes traits sont tout droits (R)">${ICON_RULER}<span class="tool__label">Règle</span></button>
          <button class="tool" type="button" data-img-add title="Ajouter une image" aria-label="Ajouter une image">${icon('image')}<span class="tool__label">Image</span></button>
        </div>
        <div class="board__group board__colors" role="radiogroup" aria-label="Couleur">
          ${COLORS.map((c) => `<button class="ink-dot ink-dot--${c.key}" type="button" role="radio" data-color="${c.key}" aria-checked="false" aria-label="${c.name}" title="${c.name}"></button>`).join('')}
        </div>
        <div class="board__group" role="radiogroup" aria-label="Épaisseur">
          ${[1, 2, 3].map((n) => `<button class="size-dot" type="button" role="radio" data-size="${n}" aria-checked="false" aria-label="Épaisseur ${n}" title="Épaisseur ${n}"><span style="--d: ${4 + n * 4}px"></span></button>`).join('')}
        </div>
        <!-- The 2 kinds of eraser, always there: "Zone" erases only where she passes,
             "Trait entier" erases the whole line she touches. Picking one chooses the eraser too. -->
        <div class="board__group board__erase" data-erase-group role="radiogroup" aria-label="Type de gomme">
          <button class="erase-opt" type="button" role="radio" data-erase-mode="part" aria-checked="false" title="Gomme précise : efface seulement là où tu passes">Zone</button>
          <button class="erase-opt" type="button" role="radio" data-erase-mode="stroke" aria-checked="false" title="Gomme trait entier : efface tout le trait que tu touches">Trait entier</button>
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
          <!-- "Réglages du tableau": one switch per feature (OPTS at the top) -->
          <div class="board__paperpick" data-opts-group>
            <button class="tool tool--icon" type="button" data-opts-btn aria-haspopup="true" aria-expanded="false" title="Réglages du tableau" aria-label="Réglages du tableau">${icon('gear')}</button>
            <div class="board__pop board__pop--opts" data-opts-pop role="group" aria-label="Réglages du tableau" hidden>
              ${[...new Set(OPTS.map((o) => o.group))].map((g) => `
                <p class="board__pop-title">${g}</p>
                <div class="board__opts">
                  ${OPTS.filter((o) => o.group === g).map((o) => `
                    <label class="board__opt">
                      <span class="board__opt-text"><strong>${o.label}</strong><small>${o.hint}</small></span>
                      <span class="switch"><input type="checkbox" data-opt="${o.key}"><span class="switch__ui" aria-hidden="true"></span></span>
                    </label>`).join('')}
                </div>`).join('')}
              <button class="board__opt-reset" type="button" data-opts-reset>Remettre par défaut</button>
            </div>
          </div>
          <!-- "Fond": pattern (carreaux, lignes, points, uni) + color of the paper -->
          <div class="board__paperpick" data-paper-group>
            <button class="tool" type="button" data-paper-btn aria-haspopup="true" aria-expanded="false" title="Fond de la page (couleur, carreaux…)">
              <span class="paper-chip" data-paper-chip aria-hidden="true"></span><span class="tool__label">Fond</span>
            </button>
            <div class="board__pop" data-paper-pop role="group" aria-label="Fond de la page" hidden>
              <p class="board__pop-title">Motif</p>
              <div class="board__pop-row" role="radiogroup" aria-label="Motif">
                ${BACKGROUNDS.map((b) => `<button class="bg-opt" type="button" role="radio" aria-checked="false" data-bg-v="${b.key}"><span class="bg-opt__look bg-opt__look--${b.key}" aria-hidden="true"></span>${b.name}</button>`).join('')}
              </div>
              <p class="board__pop-title">Couleur</p>
              <div class="board__pop-row" role="radiogroup" aria-label="Couleur du fond">
                ${PAPERS.map((p) => `<button class="paper-sw paper-sw--${p.key}" type="button" role="radio" aria-checked="false" data-paper-v="${p.key}" title="${p.name}" aria-label="${p.name}"></button>`).join('')}
              </div>
            </div>
          </div>
          <button class="tool tool--icon" type="button" data-clear title="Effacer la page" aria-label="Effacer la page">${icon('trash')}</button>
          <button class="tool tool--icon" type="button" data-focus title="Agrandir" aria-label="Agrandir le tableau" aria-pressed="false">${icon('expand')}</button>
        </div>
      </div>

      <!-- Full screen only: a small arrow that hides / shows the tools -->
      <button class="board__toggle" type="button" data-bar-toggle aria-expanded="true" aria-label="Cacher les outils" title="Cacher les outils">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
      </button>

      <div class="board__paper" data-paper>
        <!-- Photos: UNDER the two canvases, so the ink is drawn above them -->
        <div class="board__imgs" data-imgs aria-hidden="true"></div>
        <canvas class="board__canvas" data-main aria-hidden="true"></canvas>
        <canvas class="board__canvas board__canvas--live" data-live role="img" aria-label="Tableau pour écrire à la main"></canvas>
        <!-- Frame around the selected photo (tool "Déplacer"): corners, turn handle, small bar -->
        <div class="board__sel" data-sel hidden>
          <div class="board__sel-box" data-sel-box>
            <span class="board__handle board__handle--nw" data-h="nw" aria-hidden="true"></span>
            <span class="board__handle board__handle--ne" data-h="ne" aria-hidden="true"></span>
            <span class="board__handle board__handle--se" data-h="se" aria-hidden="true"></span>
            <span class="board__handle board__handle--sw" data-h="sw" aria-hidden="true"></span>
            <span class="board__handle board__handle--rot" data-h="rot" aria-hidden="true" title="Tourner">${ICON_ROTATE}</span>
          </div>
          <div class="board__sel-menu" data-sel-menu role="toolbar" aria-label="Image sélectionnée">
            <button class="board__sel-btn" type="button" data-img-act="front" aria-label="Au premier plan" title="Au premier plan">${ICON_FRONT}</button>
            <button class="board__sel-btn" type="button" data-img-act="back" aria-label="À l’arrière-plan" title="À l’arrière-plan">${ICON_BACK}</button>
            <button class="board__sel-btn" type="button" data-img-act="dup" aria-label="Dupliquer l’image" title="Dupliquer">${ICON_DUP}</button>
            <button class="board__sel-btn board__sel-btn--danger" type="button" data-img-act="del" aria-label="Supprimer l’image" title="Supprimer (Suppr)">${icon('trash')}</button>
          </div>
        </div>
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

    // The toolbar can live somewhere else (overlay: in the notebook): look in both places
    const barEl = root.querySelector('.board__bar');
    if (OVERLAY) {
      root.classList.add('board--overlay');
      barEl.classList.add('board__bar--ink');
      barEl.setAttribute('aria-label', 'Outils pour dessiner sur tes notes');
      barEl.querySelector('[data-clear]').title = 'Effacer tous les dessins';
      barEl.querySelector('[data-clear]').setAttribute('aria-label', 'Effacer tous les dessins');
    }
    if (options.barHost) options.barHost.appendChild(barEl);
    const $ = (sel) => root.querySelector(sel) || barEl.querySelector(sel);
    const $$ = (sel) => Array.from(root.querySelectorAll(sel)).concat(barEl.parentNode === root ? [] : Array.from(barEl.querySelectorAll(sel)));
    const paper = $('[data-paper]');
    // The side scroll tab of the endless page (not on the ink layer of "Écrire": the notes scroll)
    if (!OVERLAY) {
      tab = BM.scrollTab(paper, {
        get: () => {
          if (!rect || !rect.width) return { top: 0, max: 0, view: 0 };
          const k = s * view.z;
          return { top: -view.y, max: Math.max(0, scrollH() * k - rect.height), view: rect.height };
        },
        set: (top) => { view.y = -top; showView(); }
      });
    }
    const main = $('[data-main]');
    const live = $('[data-live]');
    const mainCtx = main.getContext('2d');
    /* The "live" layer (the line being drawn) asks for LOW LATENCY: on Chrome
       (Android, Windows, Chromebook) it goes to the screen without waiting for
       the rest of the page = the ink follows the pen more closely. Other
       browsers ignore the wish (nothing changes there). */
    let liveCtx = null;
    try { liveCtx = live.getContext('2d', { desynchronized: true }); } catch (e) { /* older browser */ }
    if (!liveCtx) liveCtx = live.getContext('2d');
    const imgLayer = $('[data-imgs]');
    const selEl = $('[data-sel]');
    const selBox = $('[data-sel-box]');
    const selMenu = $('[data-sel-menu]');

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
    /* ENDLESS PAGES (owner asked 2026-12-02: "infinite pages, scroll with 2 fingers,
       a scroll tab on the side, like Notes on the iPad"):
       the paper is a WINDOW on the page; the page scrolls inside it.
         page().h  = how far down she has written (grows by itself, saved)
         scrollH() = how far she can scroll = that + one more empty screen.
       Writing in that empty screen makes the page grow again: it never ends.
       (Pages still exist too: the arrows at the bottom.) */
    const MAX_H = H * 60;                  // a page up to 60 screens long (54 000 units)
    // Overlay: the page is exactly as tall as the paper it covers (the notes)
    const pageH = () => (OVERLAY ? (rect && rect.width ? rect.height / s : H) : page().h || H);
    function scrollH() {
      if (OVERLAY) return pageH();
      const screen = rect && rect.width ? rect.height / s : H;    // one screen, in board units (at 100 %)
      return Math.min(MAX_H + screen, Math.max(pageH(), H) + screen);
    }
    const CELL = 45;                       // size of a square / line gap (board units)

    // Outside full screen, the paper is a 4:3 window (the page scrolls inside it)
    function setPaperShape() {
      if (OVERLAY) return;                 // its size comes from what it covers
      paper.style.setProperty('--ratio', `${W} / ${H}`);
    }

    /* WHERE IS THE BOARD? (the ink must land exactly under the finger / stylus)
       - We measure the CANVAS itself, not the paper (the paper has a 1 px border).
       - While the board opens it is animated (zoom-in, pane-in...): measured at
         that moment it looks smaller. Before, that small size was kept for good:
         the ink slid away from the pen (more and more towards the right / bottom).
         Now, at every touch (ensureFresh) and when an animation ends, the size is
         checked again and the canvases are rebuilt if it changed.
       - The position is read again at every touch and every move, so a page
         that scrolled, or a bar that appeared, never moves the ink. */
    let built = { w: 0, h: 0 };            // the size the canvases were made for
    function measure() {
      const r = live.getBoundingClientRect();
      // fit = CSS px of the layout per screen px. Not 1 when "Taille du texte" is
      // bigger (CSS zoom on .content): the photo layer and the photo frame need it.
      const cssW = parseFloat(getComputedStyle(live).width) || 0;
      rect = { left: r.left, top: r.top, width: r.width, height: r.height, fit: cssW > 0 && r.width > 0 ? cssW / r.width : 1 };
      return rect;
    }
    // Light version for every move: only the position (the size cannot change while she writes)
    function syncPos() {
      if (!rect) return measure();
      const r = live.getBoundingClientRect();
      rect.left = r.left;
      rect.top = r.top;
      return rect;
    }
    // The canvases must match the layout size; if not (a missed resize), build them again
    function ensureFresh() {
      measure();
      if (rect.width && (Math.abs(rect.width - built.w) > 0.5 || Math.abs(rect.height - built.h) > 0.5)) resize();
    }

    function resize() {
      measure();
      if (!rect.width) return;
      built = { w: rect.width, h: rect.height };
      s = rect.width / W;
      // Sharp on retina screens, but never more pixels than the iPad accepts
      // (a long page drawn at full sharpness could make the canvas blank)
      // "Haute résolution": more pixels than the screen (smoother edges, like a
      // drawing app). Not on the ink layer of "Écrire" (it can be very tall).
      const want = (window.devicePixelRatio || 1) * (opt('hires') && !OVERLAY ? HIRES : 1);
      const dpr = Math.max(0.5, Math.min(want, 4, Math.sqrt(MAX_CANVAS_PX / (rect.width * rect.height))));
      [main, live].forEach((c) => {
        c.width = Math.round(rect.width * dpr);
        c.height = Math.round(rect.height * dpr);
      });
      menuSize = null;                     // the photo bar may have a new size (part 10)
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
      view.y = Math.min(0, Math.max(Math.min(0, h - scrollH() * k), view.y));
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
      placeLayer();                        // the photos follow the zoom (part 10)
      placeSel();
      // The side scroll tab follows (and lights up while the page moves)
      if (tab) { tab.update(Math.abs(view.y - tabY) > 0.5); tabY = view.y; }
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
        redraw();                          // (both layers: the main one and the live one)
      });
    }

    function resetView() {
      view = { z: 1, x: 0, y: 0 };
      if (rect && rect.width) { applyView(); redraw(); }
    }


    /* ---------- 5. DRAWING THE STROKES ----------
       HOW A PEN LINE IS DRAWN (smooth, like Notes on the iPad; 2026-12-03):
       1. Its MIDDLE is a soft curve: it bends through the middles of her points
          (quadratic curves), so there are never corners, even with few points.
       2. Its THICKNESS changes smoothly along the line (stylus pressure,
          "Bouts fins"): no little steps from one piece to the next.
       3. The whole line is ONE filled shape (its outline, a "ribbon"), not many
          short pieces laid side by side. Before, the round ends of those pieces
          overlapped and made tiny bumps on the edges; now the edges are clean,
          and the browser paints a line in one single step (fast on long pages).
       The shape of each line is built ONCE and remembered (geoOf): scrolling,
       zooming, undo and the eraser only paint it again. */

    // Half the thickness of a pen line (board units) for pressure p
    const penHalf = (st, p) => (PEN[st.size] || PEN[1]) * (0.4 + 1.2 * (p >= 0 && p <= 1 ? p : 0.5)) / 2;

    // Small boxes (board units) to know what is where: x0 y0 = top left, x1 y1 = bottom right
    const newBox = () => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const isBox = (b) => !!b && b.x1 >= b.x0 && b.y1 >= b.y0;
    function addToBox(b, x, y, r) {
      if (x - r < b.x0) b.x0 = x - r;
      if (x + r > b.x1) b.x1 = x + r;
      if (y - r < b.y0) b.y0 = y - r;
      if (y + r > b.y1) b.y1 = y + r;
    }
    function joinBox(a, b) {
      if (!isBox(b)) return a;
      if (!isBox(a)) return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
      return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
    }
    const boxesMeet = (a, b) => isBox(a) && isBox(b) && a.x1 >= b.x0 && a.x0 <= b.x1 && a.y1 >= b.y0 && a.y0 <= b.y1;

    // "Bouts fins" (Réglages du tableau): how thick the line is at point i (0.45 … 1),
    // thinner over its first / last TAPER units. null = off (or a line too short).
    function taperOf(pts, cum) {
      if (!opt('taper') || pts.length <= 2) return null;
      if (!cum) {
        cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
      }
      const total = cum[pts.length - 1];
      const T = Math.min(TAPER, total / 3);
      if (!(T > 1)) return null;
      return (i) => 0.45 + 0.55 * Math.min(1, Math.min(cum[i], total - cum[i]) / T);
    }

    /* THE MIDDLE OF THE LINE, cut in tiny straight bits.
       Piece i (1 … last) goes from the middle of points i−1 and i to the middle
       of points i and i+1, bending towards point i (the first piece starts ON
       the first point, the last piece ends ON the last point).
       Each piece is cut in just enough straight bits to stay within FLAT of the
       true curve (a straight piece = 1 bit, a tight bend = more).
       Adds x, y, half thickness (3 numbers per bit, one flat list: faster) to
       "out" for the pieces a … b. */
    const FLAT = 0.1;                    // board units: far below one screen pixel
    function sampleLine(st, pts, a, b, tf, out) {
      const last = pts.length - 1;
      const half = (i) => penHalf(st, pts[i][2]) * (tf ? tf(i) : 1);
      for (let i = a; i <= b; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const x0 = i === 1 ? p0[0] : (p0[0] + p1[0]) / 2;
        const y0 = i === 1 ? p0[1] : (p0[1] + p1[1]) / 2;
        const r0 = i === 1 ? half(0) : (half(i - 1) + half(i)) / 2;
        const rc = half(i);
        let x1 = p1[0];
        let y1 = p1[1];
        let r1 = rc;
        if (i < last) {
          const p2 = pts[i + 1];
          x1 = (p1[0] + p2[0]) / 2;
          y1 = (p1[1] + p2[1]) / 2;
          r1 = (rc + half(i + 1)) / 2;
        }
        if (!out.length) out.push(x0, y0, r0);
        // How much the piece bends (0 = straight) → how many bits it needs
        // (a curve stays within bend / (4 · m²) of its m straight bits)
        const bend = i < last ? Math.hypot(x0 - 2 * p1[0] + x1, y0 - 2 * p1[1] + y1) : 0;
        const m = Math.min(10, Math.max(1, Math.ceil(Math.sqrt(bend / (4 * FLAT)))));
        for (let j = 1; j <= m; j++) {
          const t = j / m;
          const u = 1 - t;
          out.push(
            u * u * x0 + 2 * u * t * p1[0] + t * t * x1,
            u * u * y0 + 2 * u * t * p1[1] + t * t * y1,
            u * u * r0 + 2 * u * t * rc + t * t * r1
          );
        }
      }
      return out;
    }

    // Work lists reused by addRibbons (no new memory for every line: smoother)
    let scratch = null;
    function scratchFor(n) {
      if (!scratch || scratch.n < n) {
        const m = Math.max(n, 256) * 2;
        scratch = { n: m, q: new Float64Array(m * 3), dx: new Float64Array(m), dy: new Float64Array(m), len: new Float64Array(m), nx: new Float64Array(m), ny: new Float64Array(m), reach: new Float64Array(m), cut: new Uint8Array(m) };
      }
      return scratch;
    }

    /* THE RIBBON: the tiny bits → filled shapes added to the path P.
       A ribbon = its left edge going forward, a round end, its right edge coming
       back, a round start. Where the line turns very sharply compared with its
       thickness (the top of an "n", the point of a "v"), the inside edge would
       fold over itself: there the ribbon stops with a round end and a new one
       starts (= a perfectly round corner). All ribbons go round the same way,
       so where they overlap the browser fills both: never a gap, never a seam.
       box (optional) grows to hold everything that was added. */
    function addRibbons(P, S, box) {
      const w = scratchFor(S.length / 3 + 1);
      const q = w.q;                                              // the bits: x, y, r, x, y, r…
      // Bits too small to have a direction are merged with the one before
      let n = 0;
      for (let i = 0; i < S.length; i += 3) {
        const r = S[i + 2] > 0.05 ? S[i + 2] : 0.05;              // (never a zero / broken thickness)
        if (n && Math.abs(S[i] - q[n * 3 - 3]) + Math.abs(S[i + 1] - q[n * 3 - 2]) <= 0.02) {
          if (r > q[n * 3 - 1]) q[n * 3 - 1] = r;
          continue;
        }
        q[n * 3] = S[i];
        q[n * 3 + 1] = S[i + 1];
        q[n * 3 + 2] = r;
        if (box) addToBox(box, S[i], S[i + 1], r);
        n++;
      }
      if (!n) return;
      if (n === 1) {                                              // a dot
        P.moveTo(q[0] + q[2], q[1]);
        P.arc(q[0], q[1], q[2], 0, -2 * Math.PI, true);
        P.closePath();
        return;
      }
      // Direction and length of every bit
      const { dx, dy, len, reach, cut } = w;
      for (let k = 0; k < n - 1; k++) {
        const x = q[k * 3 + 3] - q[k * 3];
        const y = q[k * 3 + 4] - q[k * 3 + 1];
        const l = Math.hypot(x, y);
        dx[k] = x / l;
        dy[k] = y / l;
        len[k] = l;
      }
      // At each corner, how far the inside edge reaches back: r · sin(turn / 2).
      // Two corners that reach further than the bit between them = it would fold.
      cut.fill(0, 0, n);
      reach[0] = 0;
      reach[n - 1] = 0;
      for (let i = 1; i < n - 1; i++) {
        const c = dx[i - 1] * dx[i] + dy[i - 1] * dy[i];         // cos of the turn
        reach[i] = q[i * 3 + 2] * Math.sqrt(Math.max(0, (1 - c) / 2));
        if (c < 0.75) cut[i] = 1;                                 // a sharp turn (> 41°): round corner
      }
      for (let k = 0; k < n - 1; k++) {
        const ra = cut[k] || k === 0 ? 0 : reach[k];
        const rb = cut[k + 1] || k + 1 === n - 1 ? 0 : reach[k + 1];
        if (ra + rb > 0.9 * len[k]) cut[ra >= rb ? k : k + 1] = 1;
      }
      let from = 0;
      for (let i = 1; i < n; i++) {
        if (cut[i] || i === n - 1) {
          ribbon(P, w, from, i);
          from = i;
        }
      }
    }

    // One ribbon over the points s … e (see addRibbons)
    function ribbon(P, w, s, e) {
      const { q, dx, dy, nx, ny } = w;
      // The direction "to the left" at each point: at the 2 ends the bit's own,
      // inside the average of the 2 bits around it
      for (let i = s; i <= e; i++) {
        if (i === s) { nx[i] = -dy[i]; ny[i] = dx[i]; } else if (i === e) { nx[i] = -dy[i - 1]; ny[i] = dx[i - 1]; } else {
          const x = -(dy[i - 1] + dy[i]);
          const y = dx[i - 1] + dx[i];
          const l = Math.hypot(x, y) || 1;
          nx[i] = x / l;
          ny[i] = y / l;
        }
      }
      // Left edge forward…
      P.moveTo(q[s * 3] + nx[s] * q[s * 3 + 2], q[s * 3 + 1] + ny[s] * q[s * 3 + 2]);
      for (let i = s + 1; i <= e; i++) P.lineTo(q[i * 3] + nx[i] * q[i * 3 + 2], q[i * 3 + 1] + ny[i] * q[i * 3 + 2]);
      // …round end (around the front)…
      const aEnd = Math.atan2(ny[e], nx[e]);
      P.arc(q[e * 3], q[e * 3 + 1], q[e * 3 + 2], aEnd, aEnd - Math.PI, true);
      // …right edge back…
      for (let i = e - 1; i >= s; i--) P.lineTo(q[i * 3] - nx[i] * q[i * 3 + 2], q[i * 3 + 1] - ny[i] * q[i * 3 + 2]);
      // …round start (around the back)
      const aStart = Math.atan2(ny[s], nx[s]);
      P.arc(q[s * 3], q[s * 3 + 1], q[s * 3 + 2], aStart + Math.PI, aStart, true);
      P.closePath();
    }

    /* The shape of a whole line, ready to paint:
         { path, fill: true }        a pen line (filled ribbon)
         { path, fill: false, width } a highlighter line or a perfect shape (one
                                     even line drawn along the path)
       size = how many small bits it holds (to keep the memory in check). */
    function buildGeo(st, pts) {
      const P = new Path2D();
      const n = pts.length;
      if (!n) return { path: P, fill: true, size: 0 };
      /* A PERFECT SHAPE (k: 'poly', made by holding the pen still: rectangle,
         triangle, circle…): straight pieces from point to point, the corners
         kept, one thickness all along. */
      if (st.k === 'poly' && n > 1) {
        P.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < n; i++) P.lineTo(pts[i][0], pts[i][1]);
        const width = st.tool === 'hl' ? HIGHLIGHT[st.size] || HIGHLIGHT[2] : penHalf(st, pts[0][2]) * 2;
        return { path: P, fill: false, width, size: n };
      }
      // Highlighter: one wide see-through line along the same soft curve as the pen
      if (st.tool === 'hl') {
        P.moveTo(pts[0][0], pts[0][1]);
        if (n === 1) P.lineTo(pts[0][0] + 0.1, pts[0][1]);
        for (let i = 1; i < n; i++) {
          const end = i < n - 1 ? [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2] : pts[i];
          P.quadraticCurveTo(pts[i][0], pts[i][1], end[0], end[1]);
        }
        return { path: P, fill: false, width: HIGHLIGHT[st.size] || HIGHLIGHT[2], size: n };
      }
      // Pen: the filled ribbon (a single point = a dot)
      const S = n === 1 ? [pts[0][0], pts[0][1], penHalf(st, pts[0][2])] : sampleLine(st, pts, 1, n - 1, taperOf(pts), []);
      addRibbons(P, S, null);
      return { path: P, fill: true, size: S.length / 3 };
    }

    /* Every line's shape is remembered (WeakMap: forgotten by itself when the
       line is gone). It is built again only when the line's points change, or
       when "Bouts fins" is switched (geoVersion). If too many are remembered
       (a very long note), the memory starts again from zero: the lines that
       are painted next are simply built again. */
    let geoCache = new WeakMap();
    let geoCount = 0;
    let geoVersion = 0;
    const GEO_MAX = 600000;              // small bits remembered at most (a few MB)
    function keepGeo(st, g) {
      if (geoCount > GEO_MAX) { geoCache = new WeakMap(); geoCount = 0; }
      g.pts = st.pts;
      g.n = st.pts.length;
      g.v = geoVersion;
      geoCount += g.size;
      geoCache.set(st, g);
      return g;
    }
    function geoOf(st) {
      const g = geoCache.get(st);
      if (g && g.pts === st.pts && g.n === st.pts.length && g.v === geoVersion) return g;
      return keepGeo(st, buildGeo(st, st.pts));
    }

    // Paint one line (g = its shape, if it is already known)
    function drawStroke(ctx, st, g) {
      if (!st.pts || !st.pts.length) return;
      g = g || geoOf(st);
      const color = palette[st.color] || palette.ink;
      if (g.fill) {
        ctx.fillStyle = color;
        ctx.fill(g.path);
        return;
      }
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = color;
      ctx.lineWidth = g.width;
      if (st.tool === 'hl') ctx.globalAlpha = 0.32;
      ctx.stroke(g.path);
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
    // Only the strokes that can be SEEN are drawn (a long page scrolls smoothly).
    // Each stroke's box is measured once and remembered.
    const boxes = new WeakMap();
    function boxOf(st) {
      let b = boxes.get(st);
      if (b && b.n === st.pts.length) return b;
      b = { n: st.pts.length, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      st.pts.forEach((q) => {
        if (q[0] < b.x0) b.x0 = q[0];
        if (q[0] > b.x1) b.x1 = q[0];
        if (q[1] < b.y0) b.y0 = q[1];
        if (q[1] > b.y1) b.y1 = q[1];
      });
      boxes.set(st, b);
      return b;
    }
    function redraw() {
      clear(mainCtx);
      const strokes = page().strokes;
      let seen = () => true;
      if (rect && rect.width) {
        const k = s * view.z;
        const pad = 40;                                   // thick lines reach a bit outside their points
        const x0 = -view.x / k - pad;
        const x1 = (rect.width - view.x) / k + pad;
        const y0 = -view.y / k - pad;
        const y1 = (rect.height - view.y) / k + pad;
        seen = (st) => { const b = boxOf(st); return b.x1 >= x0 && b.x0 <= x1 && b.y1 >= y0 && b.y0 <= y1; };
      }
      strokes.forEach((st) => { if (st.tool === 'hl' && seen(st)) drawStroke(mainCtx, st); });
      strokes.forEach((st) => { if (st.tool !== 'hl' && seen(st)) drawStroke(mainCtx, st); });
      // (the zoom / scroll may have changed: the live layer is painted again too)
      liveAll = true;
      drawLiveNow();
    }

    // While drawing: only the "live" layer is redrawn, once per frame (60 fps)
    function scheduleLive() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        drawLiveNow();
      });
    }

    // The whole page again, but at most once per frame (the eraser changes it at every move)
    let mainFrame = 0;
    function redrawSoon() {
      if (mainFrame) return;
      mainFrame = requestAnimationFrame(() => {
        mainFrame = 0;
        redraw();
      });
    }

    /* ---------- 5b. THE LIVE LAYER: only what changed, at every frame ----------
       The "live" canvas shows the lines being drawn right now (one per finger).
       Before, at EVERY frame the whole canvas was wiped and every line in
       progress was painted again from its first point: a long line, or a big
       high-resolution canvas (iPad), took longer and longer → late ink, skipped
       frames. Now (2026-12-03), like a drawing app:
         - DRY part: the pieces of the line that can no longer change are painted
           ONCE and stay (kept in "chunks" of 48 pieces, see growDry).
         - WET part: only the last piece + the exact pen tip + the small guess
           ahead of the pen (they change at every move) are painted again.
         - Only a small rectangle around what changed is wiped and painted
           (liveWet = what may change at the next frame).
       Highlighter, straight lines and perfect shapes are small: painted whole.
       The whole live layer is painted again only after a zoom / scroll / redraw. */
    let liveAll = true;                  // true = wipe and paint everything at the next frame
    let liveWet = null;                  // box (board units) of what may change at the next frame
    let liveShown = [];                  // the lines on the live layer at the last frame
    const settling = new Set();          // lines that just ended, kept a moment (see endStrokeInner)

    // The plain pen lines grow piece by piece; the others are painted whole
    const growing = (d) => !d.done && d.stroke.tool === 'pen' && !d.straight && !d.stroke.k;

    /* The new DRY pieces of a pen line (pieces that can no longer change) are
       added to its chunks. A piece needs the next point to know where it ends,
       so pieces 1 … n−2 are dry. "Bouts fins": the last TAPER units still get
       thinner as the line goes on, so they stay wet. Returns the box of what was added. */
    function growDry(d) {
      const st = d.stroke;
      const pts = st.pts;
      const n = pts.length;
      const g = d.ink;
      for (let i = g.cum.length; i < n; i++) g.cum.push(g.cum[i - 1] + dist(pts[i], pts[i - 1]));
      let upTo = n - 2;
      let tf = null;
      if (opt('taper')) {
        const total = g.cum[n - 1];
        if (total < 3 * TAPER) upTo = 0;                 // (short line: its thin ends still move)
        else while (upTo >= 1 && total - g.cum[upTo + 1] < TAPER) upTo--;
        // far enough from the end: only the thin START counts (it never changes again)
        tf = (i) => 0.45 + 0.55 * Math.min(1, g.cum[i] / TAPER);
      }
      if (upTo <= g.done) return null;
      let c = g.chunks[g.chunks.length - 1];
      if (!c || c.pieces >= 48) {
        c = { path: new Path2D(), box: newBox(), pieces: 0 };
        g.chunks.push(c);
      }
      const box = newBox();
      addRibbons(c.path, sampleLine(st, pts, g.done + 1, upTo, tf, []), box);
      c.box = joinBox(c.box, box);
      c.pieces += upTo - g.done;
      g.done = upTo;
      return box;
    }

    // The WET end of a pen line: its last piece(s) + the exact pen tip + the guess ahead
    function wetOf(d, extra) {
      const st = d.stroke;
      const pts = extra.length ? d.stroke.pts.concat(extra) : d.stroke.pts;
      let tf = null;
      if (opt('taper')) {
        const cum = d.ink.cum.slice(0, d.stroke.pts.length);
        for (let i = cum.length; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
        tf = taperOf(pts, cum);
      }
      const S = pts.length === 1 ? [pts[0][0], pts[0][1], penHalf(st, pts[0][2])] : sampleLine(st, pts, d.ink.done + 1, pts.length - 1, tf, []);
      const box = newBox();
      const path = new Path2D();
      addRibbons(path, S, box);
      return { path, fill: true, box };
    }

    // A line painted whole (highlighter, straight line, perfect shape, a line that just ended)
    function wholeOf(d, extra) {
      if (d.done) return { g: d.doneGeo, box: d.doneBox };
      const pts = extra.length ? d.stroke.pts.concat(extra) : d.stroke.pts;
      const g = buildGeo(d.stroke, pts);
      const box = newBox();
      const r = g.fill ? 0 : g.width / 2;
      pts.forEach((q) => addToBox(box, q[0], q[1], g.fill ? penHalf(d.stroke, q[2]) + 1 : r));
      return { g, box };
    }

    // The eraser circle (board units)
    function cursorBox() {
      if (!cursorPt || tools.tool !== 'eraser' || !rect || !rect.width || !opt('cursor')) return null;
      const r = ERASER[tools.size] || ERASER[2];
      const b = newBox();
      addToBox(b, cursorPt[0], cursorPt[1], r + 3 / (s * view.z));
      return b;
    }

    // Paint the live layer now (see 5b above)
    function drawLiveNow() {
      if (!rect || !rect.width || !live.width) { clear(liveCtx); liveAll = true; return; }
      const items = [];
      drawing.forEach((d) => { if (d.stroke.tool !== 'move') items.push(d); });   // "Déplacer" never draws
      settling.forEach((d) => items.push(d));
      let dirty = liveAll ? null : joinBox(newBox(), liveWet);   // null = the whole layer
      const touch = (b) => { if (dirty) dirty = joinBox(dirty, b); };
      // A line that went away (lifted, or it was the palm): its place is cleaned
      liveShown.forEach((d) => { if (!items.includes(d)) touch(d.ext); });
      const now = performance.now();
      let wetBox = null;
      const jobs = items.map((d) => {
        const mode = d.done ? 'done' : growing(d) ? 'grow' : 'whole';
        // It changed kind (became a straight line, ended…) or its points were replaced: start again
        if (d.mode !== mode || (mode === 'grow' && (!d.ink || d.ink.pts !== d.stroke.pts))) {
          touch(d.ext);
          d.ext = null;
          d.mode = mode;
          d.ink = mode === 'grow' ? { pts: d.stroke.pts, done: 0, chunks: [], cum: [0] } : null;
        }
        // The guess ahead of the pen, made NOW (when it is painted), see predictTail
        if (mode !== 'done') d.predict = d.predOn && !d.straight ? predictTail(d, now) : null;
        const extra = mode === 'done' || d.straight ? [] : (d.tail ? [d.tail] : []).concat(d.predict || []);
        const job = { d, mode };
        if (mode === 'grow') {
          const added = growDry(d);
          job.wet = wetOf(d, extra);
          touch(added);
          touch(job.wet.box);
          wetBox = joinBox(wetBox, job.wet.box);
          d.ext = joinBox(joinBox(d.ext, added), job.wet.box);
        } else {
          job.whole = wholeOf(d, extra);
          if (mode !== 'done') {
            touch(job.whole.box);
            wetBox = joinBox(wetBox, job.whole.box);      // painted whole again next time
          }
          d.ext = joinBox(d.ext, job.whole.box);
        }
        return job;
      });
      const cur = cursorBox();
      touch(cur);

      liveCtx.save();
      if (!dirty) {
        clear(liveCtx);
      } else {
        // Only the small rectangle that changed (in canvas pixels, a little wider for the soft edges)
        const k = s * view.z;
        const dpr = live.width / rect.width;
        const x0 = Math.max(0, Math.floor((dirty.x0 * k + view.x) * dpr) - 2);
        const y0 = Math.max(0, Math.floor((dirty.y0 * k + view.y) * dpr) - 2);
        const x1 = Math.min(live.width, Math.ceil((dirty.x1 * k + view.x) * dpr) + 2);
        const y1 = Math.min(live.height, Math.ceil((dirty.y1 * k + view.y) * dpr) + 2);
        if (isBox(dirty) && x1 > x0 && y1 > y0) {
          liveCtx.setTransform(1, 0, 0, 1, 0, 0);
          liveCtx.clearRect(x0, y0, x1 - x0, y1 - y0);
          liveCtx.beginPath();
          liveCtx.rect(x0, y0, x1 - x0, y1 - y0);
          liveCtx.clip();                                  // nothing is painted outside it
          liveCtx.setTransform(dpr * k, 0, 0, dpr * k, view.x * dpr, view.y * dpr);
        } else {
          dirty = 'none';                                  // nothing to paint (all off screen)
        }
      }
      if (dirty !== 'none') {
        jobs.forEach((job) => {
          const st = job.d.stroke;
          if (job.mode === 'grow') {
            liveCtx.fillStyle = palette[st.color] || palette.ink;
            job.d.ink.chunks.forEach((c) => { if (!dirty || boxesMeet(c.box, dirty)) liveCtx.fill(c.path); });
            liveCtx.fill(job.wet.path);
          } else if (!dirty || boxesMeet(job.whole.box, dirty)) {
            drawStroke(liveCtx, st, job.whole.g);
          }
        });
        drawCursor();
      }
      liveCtx.restore();
      liveWet = joinBox(wetBox, cur);
      liveShown = items;
      liveAll = false;
    }

    // Eraser: a thin circle shows what will be erased (mouse / stylus hover, or while erasing)
    function drawCursor() {
      if (!cursorPt || tools.tool !== 'eraser' || !rect || !rect.width || !opt('cursor')) return;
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

    /* TRAIT DROIT + PERFECT SHAPES (like Notes on the iPad): she keeps the finger /
       stylus still at the end of a drawing →
         - an (almost) straight line becomes perfectly straight; moving afterwards
           moves its end (like a ruler), almost flat / vertical = exactly that
         - a closed drawing becomes a perfect CIRCLE, ELLIPSE, RECTANGLE (or
           square-cornered box), TRIANGLE or 4-sided shape; moving afterwards
           makes it bigger / smaller (around its middle)
         - anything else (a word, a curve…) stays exactly as she drew it. */
    function armHold(id, d, pt) {
      clearTimeout(d.hold);
      d.holdAt = pt;
      if (d.straight || d.path < 30) return;          // too short: a dot or a small letter
      if (d.stroke.tool === 'move') return;           // "Déplacer" draws nothing
      if (!opt('straight') && !opt('shapes')) return; // both switched off (Réglages du tableau)
      const due = performance.now() + HOLD_MS;
      d.hold = setTimeout(() => {
        if (drawing.get(id) !== d) return;
        // The browser was busy (or moves are waiting to be read): she may NOT be
        // still. Never turn her writing into a straight line because of a stall.
        const late = performance.now() - due > 120;
        const waiting = navigator.scheduling && navigator.scheduling.isInputPending && navigator.scheduling.isInputPending();
        if (late || waiting) { armHold(id, d, d.holdAt || pt); return; }
        const shape = recognize(d.stroke.pts);
        if (!shape) return;                           // not a line, not a shape: it stays as drawn
        d.straight = true;
        d.predict = null;
        d.stroke.pts = shape.pts;
        if (shape.c) {
          d.stroke.k = 'poly';
          d.shape = { c: shape.c, base: shape.pts.map((q) => q.slice()), ref: Math.max(12, dist(d.holdAt || pt, shape.c)) };
        } else {
          snapStraight(d);
        }
        if (opt('vibrate') && navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { /* ignore */ } }
        scheduleLive();
      }, HOLD_MS);
    }

    // After the snap, the pen keeps moving: the line's end follows it,
    // a shape grows / shrinks (distance from its middle)
    function reshape(d, pt) {
      if (d.shape) {
        const sh = d.shape;
        const f = Math.min(6, Math.max(0.2, dist(pt, sh.c) / sh.ref));
        d.stroke.pts = sh.base.map((q) => [round1(sh.c[0] + (q[0] - sh.c[0]) * f), round1(sh.c[1] + (q[1] - sh.c[1]) * f), q[2]]);
        return;
      }
      const end = d.stroke.pts[1];
      end[0] = pt[0];
      end[1] = pt[1];
      snapStraight(d);
      if (d.ruler) d.path = dist(d.stroke.pts[0], end);   // (how far the ruler line went: palm / zoom checks)
    }

    /* WHAT DID SHE DRAW? pts = the points of the line (board units).
       Returns { pts } for a straight line, { pts, c } for a closed shape
       (c = its middle), or null (leave the drawing alone). */
    function recognize(pts) {
      if (!pts || pts.length < 3) return null;
      const n = pts.length;
      const p = Math.round((pts.reduce((sum, q) => sum + q[2], 0) / n) * 100) / 100;   // one thickness all along
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0;
      pts.forEach((q, i) => {
        x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]);
        y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
        if (i) len += dist(q, pts[i - 1]);
      });
      const w = x1 - x0;
      const h = y1 - y0;
      const diag = Math.hypot(w, h);
      const a = pts[0];
      const b = pts[n - 1];
      const gap = dist(a, b);
      const pt = (x, y) => [round1(x), round1(y), p];

      // OPEN drawing: a straight line? (every point close to the line start → end)
      if (gap > 0.28 * diag || diag < 40) {
        if (gap < 20 || !opt('straight')) return null;
        let dev = 0;
        pts.forEach((q) => { dev = Math.max(dev, segDist(q, a, b)); });
        if (dev > Math.max(9, 0.12 * gap) || len > gap * 1.3) return null;
        return { pts: [pt(a[0], a[1]), pt(b[0], b[1])] };
      }

      // CLOSED drawing. 1) How well does an ellipse fit? (0 = perfectly)
      if (!opt('shapes')) return null;
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const rx = Math.max(w / 2, 1);
      const ry = Math.max(h / 2, 1);
      let ell = 0;
      pts.forEach((q) => { ell += Math.abs(Math.hypot((q[0] - cx) / rx, (q[1] - cy) / ry) - 1); });
      const ellErr = (ell / n) * ((rx + ry) / 2) / diag;        // ≈ how far off, compared with its size

      // 2) Its corners: keep only the points where the line really turns
      let v = simplify(pts.map((q) => [q[0], q[1], 0]), Math.max(6, 0.06 * diag)).slice(0, -1);
      for (let again = true; again && v.length > 3;) {
        again = false;
        for (let i = 0; i < v.length; i++) {
          const prev = v[(i - 1 + v.length) % v.length];
          const next = v[(i + 1) % v.length];
          const ang = angleAt(prev, v[i], next);
          if (ang > 150 || dist(v[i], next) < 0.12 * diag) { v.splice(i, 1); again = true; break; }
        }
      }
      let polyErr = Infinity;
      if (v.length === 3 || v.length === 4) {
        let sum = 0;
        pts.forEach((q) => {
          let m = Infinity;
          v.forEach((c, i) => { m = Math.min(m, segDist(q, c, v[(i + 1) % v.length])); });
          sum += m;
        });
        polyErr = sum / n / diag;
      }

      if (polyErr < 0.035 && polyErr <= ellErr) {
        let corners = v.map((q) => [q[0], q[1]]);
        // 4 corners, all about square → a real rectangle (straightened if nearly level)
        if (corners.length === 4 && corners.every((q, i) => Math.abs(angleAt(corners[(i + 3) % 4], q, corners[(i + 1) % 4]) - 90) < 22)) {
          corners = squareUp(corners);
        }
        const mx = corners.reduce((s1, q) => s1 + q[0], 0) / corners.length;
        const my = corners.reduce((s1, q) => s1 + q[1], 0) / corners.length;
        const out = corners.map((q) => pt(q[0], q[1]));
        out.push(out[0].slice());                     // closed
        return { pts: out, c: [mx, my] };
      }
      if (ellErr < 0.04) {
        // Nearly round = a perfect circle
        let ex = rx;
        let ey = ry;
        if (Math.abs(rx - ry) / Math.max(rx, ry) < 0.18) ex = ey = (rx + ry) / 2;
        // It starts where she started, and turns the same way she did
        const start = Math.atan2((a[1] - cy) / ey, (a[0] - cx) / ex);
        let turn = 0;
        pts.forEach((q, i) => { if (i) turn += (pts[i - 1][0] - cx) * (q[1] - cy) - (pts[i - 1][1] - cy) * (q[0] - cx); });
        const dir = turn >= 0 ? 1 : -1;
        const out = [];
        for (let i = 0; i <= 72; i++) {
          const t = start + dir * (i / 72) * Math.PI * 2;
          out.push(pt(cx + ex * Math.cos(t), cy + ey * Math.sin(t)));
        }
        return { pts: out, c: [cx, cy] };
      }
      return null;
    }

    // Angle (degrees, 0–180) at point b, between b→a and b→c
    function angleAt(a, b, c) {
      const u = Math.atan2(a[1] - b[1], a[0] - b[0]);
      const w = Math.atan2(c[1] - b[1], c[0] - b[0]);
      let d = Math.abs(u - w) * 180 / Math.PI;
      if (d > 180) d = 360 - d;
      return d;
    }

    // 4 corners → a true rectangle with the same middle, turn and size.
    // Nearly level (≤ 10°) → perfectly level.
    function squareUp(c) {
      // The turn of the box: average direction of its 4 sides (folded into −45°…45°)
      let sx = 0;
      let sy = 0;
      c.forEach((q, i) => {
        const r = c[(i + 1) % 4];
        const ang = Math.atan2(r[1] - q[1], r[0] - q[0]) * 4;   // ×4: sides 90° apart count the same
        const l = dist(q, r);
        sx += Math.cos(ang) * l;
        sy += Math.sin(ang) * l;
      });
      let th = Math.atan2(sy, sx) / 4;
      if (Math.abs(th) < 10 * Math.PI / 180) th = 0;
      const mx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4;
      const my = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;
      const cos = Math.cos(th);
      const sin = Math.sin(th);
      // Turn the corners back to level, take the box around them, turn it again
      const flat = c.map((q) => [(q[0] - mx) * cos + (q[1] - my) * sin, -(q[0] - mx) * sin + (q[1] - my) * cos]);
      const hw = (Math.max(...flat.map((q) => q[0])) - Math.min(...flat.map((q) => q[0]))) / 2;
      const hh = (Math.max(...flat.map((q) => q[1])) - Math.min(...flat.map((q) => q[1]))) / 2;
      // Same order as she drew (starting corner and direction): follow the first corner's quarter
      const quarter = (q) => (q[0] >= 0 ? (q[1] >= 0 ? 1 : 0) : (q[1] >= 0 ? 2 : 3));
      const box = [[hw, -hh], [hw, hh], [-hw, hh], [-hw, -hh]];   // quarters 0, 1, 2, 3
      const first = quarter(flat[0]);
      const dir = quarter(flat[1]) === (first + 1) % 4 ? 1 : -1;
      const out = [];
      for (let i = 0; i < 4; i++) {
        const q = box[(first + dir * i + 8) % 4];
        out.push([mx + q[0] * cos - q[1] * sin, my + q[0] * sin + q[1] * cos]);
      }
      return out;
    }

    // Almost horizontal / vertical (≤ 6°) → exactly horizontal / vertical
    function snapStraight(d) {
      const [a, b] = d.stroke.pts;
      const angle = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI);
      if (angle < 6 || angle > 174) b[1] = a[1];
      else if (Math.abs(angle - 90) < 6) b[0] = a[0];
      else if (d.ruler) {
        // With the ruler, a diagonal close to 45° becomes exactly 45°
        if (Math.min(Math.abs(angle - 45), Math.abs(angle - 135)) < 3) {
          const k = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.SQRT2;
          b[0] = round1(a[0] + Math.sign(b[0] - a[0]) * k);
          b[1] = round1(a[1] + Math.sign(b[1] - a[1]) * k);
        }
      }
    }


    /* ---------- 6. UNDO / REDO ----------
       Before each change we keep a copy of the page: its list of strokes
       AND its photos ({ strokes, images }). The photos are COPIED one by
       one, because moving a photo changes its x / y in place. */
    const copyImages = (list) => (list || []).map((im) => Object.assign({}, im));
    const snapshot = () => ({ strokes: page().strokes.slice(), images: copyImages(page().images) });

    function remember() {
      undoStack.push(snapshot());
      if (undoStack.length > 60) undoStack.shift();
      redoStack = [];
    }

    // Put a snapshot back on the page (undo / redo)
    function restore(snap) {
      page().strokes = snap.strokes;
      page().images = snap.images || [];
      settling.clear();                    // a line that just ended may be the one taken back
      redraw();
      renderImages();
      // The selected photo may not exist in this snapshot: no stale selection
      // (it would swallow Backspace / Escape)
      if (selId && !selectedImage()) deselectImage();
      changed();
    }

    function undo() {
      if (!undoStack.length || imgDrag) return;      // not while a photo is being dragged
      redoStack.push({ strokes: page().strokes, images: page().images });
      restore(undoStack.pop());
    }

    function redo() {
      if (!redoStack.length || imgDrag) return;
      undoStack.push({ strokes: page().strokes, images: page().images });
      restore(redoStack.pop());
    }

    function changed() {
      growForImages();                     // a photo placed low: the page grows under it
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

    /* ERASER, 2 kinds (button next to the sizes when the eraser is chosen):
         - "Précise" (default, like Notes on the iPad): erases ONLY where it passes.
           A line it crosses is cut in two; the pieces stay.
         - "Trait entier": the whole line it touches goes away (as before).
       The line itself is checked, not only its saved points: a long straight
       line (2 points) is erased in its middle too. */
    function eraseAt(pt) {
      const r = ERASER[tools.size] || ERASER[2];
      // If the finger moved fast, also check the points in between
      const steps = lastErase ? Math.max(1, Math.ceil(Math.hypot(pt[0] - lastErase[0], pt[1] - lastErase[1]) / (r / 3))) : 1;
      const spots = [];
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        spots.push(lastErase ? [lastErase[0] + (pt[0] - lastErase[0]) * t, lastErase[1] + (pt[1] - lastErase[1]) * t] : pt);
      }
      lastErase = pt;
      const precise = tools.eraser.mode !== 'stroke';
      let hit = false;
      const out = [];
      page().strokes.forEach((st) => {
        const reach = r + inkHalf(st, 1);
        const b = boxOf(st);
        // Far from the eraser: nothing to check (fast on long pages)
        if (!spots.some((q) => q[0] >= b.x0 - reach && q[0] <= b.x1 + reach && q[1] >= b.y0 - reach && q[1] <= b.y1 + reach)) { out.push(st); return; }
        if (!precise) {
          if (touches(st, spots, r + inkHalf(st, 0.5))) { hit = true; return; }
          out.push(st);
          return;
        }
        const pieces = cutStroke(st, spots, r);
        if (!pieces) { out.push(st); return; }
        hit = true;
        pieces.forEach((x) => out.push(x));
      });
      if (hit) {
        page().strokes = out;
        erasedAny = true;
        redrawSoon();
      }
    }

    // Half the thickness of a line (board units), for pressure p
    function inkHalf(st, p) {
      if (st.tool === 'hl') return (HIGHLIGHT[st.size] || HIGHLIGHT[2]) / 2;
      return (PEN[st.size] || PEN[1]) * (0.4 + 1.2 * p) / 2;
    }

    // Distance from point p to the piece of line a → b
    function segDist(p, a, b) {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
    }

    // "Trait entier": does the eraser touch this line anywhere?
    function touches(st, spots, reach) {
      const pts = st.pts;
      if (pts.length === 1) return spots.some((q) => dist(q, pts[0]) < reach);
      for (let i = 1; i < pts.length; i++) {
        for (let j = 0; j < spots.length; j++) {
          if (segDist(spots[j], pts[i - 1], pts[i]) < reach) return true;
        }
      }
      return false;
    }

    /* Points every "step" units along the line, exactly where it is DRAWN
       (the pen and the highlighter draw small curves between the middles of their points). */
    function densify(st, step) {
      const pts = st.pts;
      if (pts.length < 2) return pts.slice();
      const out = [pts[0]];
      if (st.k === 'poly') {                               // a perfect shape: straight pieces
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const m = Math.max(1, Math.ceil(dist(a, b) / step));
          for (let j = 1; j <= m; j++) {
            const t = j / m;
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
          }
        }
        return out;
      }
      let start = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const c = pts[i];
        const end = i < pts.length - 1 ? [(c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2] : c;
        const p = (pts[i - 1][2] + c[2]) / 2;            // the thickness drawStroke uses for this piece
        const m = Math.max(1, Math.ceil((dist(start, c) + dist(c, end)) / step));
        for (let j = 1; j <= m; j++) {
          const t = j / m;
          const u = 1 - t;
          out.push([u * u * start[0] + 2 * u * t * c[0] + t * t * end[0], u * u * start[1] + 2 * u * t * c[1] + t * t * end[1], p]);
        }
        start = end;
      }
      return out;
    }

    // "Précise": the parts of the line outside the eraser (null = not touched)
    function cutStroke(st, spots, r) {
      const dense = densify(st, ERASE_STEP);
      const gone = dense.map((q) => spots.some((s0) => Math.hypot(q[0] - s0[0], q[1] - s0[1]) < r + inkHalf(st, q[2])));
      if (!gone.some(Boolean)) return null;
      const pieces = [];
      let run = [];
      const flush = () => {
        // A piece of 1 point would only be a crumb: dropped
        if (run.length >= 2) {
          const pts = simplify(run.map((q) => [round1(q[0]), round1(q[1]), Math.round(q[2] * 100) / 100]), 0.35);
          const piece = { tool: st.tool, color: st.color, size: st.size, pts };
          if (st.k) piece.k = st.k;
          pieces.push(piece);
        }
        run = [];
      };
      dense.forEach((q, i) => { if (gone[i]) flush(); else run.push(q); });
      flush();
      return pieces;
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
    const PALM_SIZE = 80;      // a touch at least this big (px) = a palm, not a finger.
                               // (A firm fingertip can report 40–60 px on a tablet: with 42 her own
                               //  finger was taken for a palm and some lines never appeared.)
    const SMALL_PATH = 20;     // moved less than this (board units) = "barely moved"
    const BOTH = 5;            // px: both touches moved at least this much (zoom needs more, see below)
    const PINCH_MIN = 8;       // px: the distance between the 2 fingers changed this much = a pinch
    const PAN_MIN = 16;        // px: both fingers travelled this far, about the same = a 2-finger move
    const ZOOM_LAND_MS = 300;  // the 2 fingers of a zoom land (nearly) together; a hand lands before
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

    // The kind of each pointer we follow (touch / pen / mouse), to clean up after a lost "lift"
    const kinds = new Map();

    // A new primary pointer of this kind landed: the old ones of that kind are over.
    // Lines they were drawing are KEPT (as if they had lifted); the rest is forgotten.
    function forgetStale(kind) {
      [...drawing.keys()].forEach((pid) => {
        if (kinds.get(pid) !== kind) return;
        endStroke({ pointerId: pid, pointerType: kind, stale: true });
      });
      [...blocked].forEach((pid) => { if (kinds.get(pid) === kind) { blocked.delete(pid); kinds.delete(pid); } });
      if (kind === 'touch') { pending = null; gesture = null; tapWait = null; scrollTouches.clear(); landed.clear(); }
      if (imgDrag && (imgDrag.touch === (kind === 'touch'))) endImageDrag();   // a photo drag that lost its "lift"
      if (eraserId !== null && kinds.get(eraserId) === kind) {
        const gone = eraserId;
        eraserId = null;
        kinds.delete(gone);
        cursorPt = null;
        if (erasedAny) changed(); else undoStack.pop();
        drawLiveNow();
      }
    }

    /* NOTHING ELSE ON THE PAGE MAY STEAL HER PEN (owner: "it stops writing after
       a few lines, something like Rechercher gets highlighted").
       On the iPad, two quick taps or a long press of the Pencil are "select a
       word" / "magnifier" / Scribble gestures: Safari selected some text of the
       page (the menu…) and from then on the Pencil moved that selection instead
       of writing. Pointer events cannot stop that; touch events can:
         - touchstart / touchmove / touchend on the canvas: preventDefault
         - any text selection on the page is removed when she touches the board,
           and no new one can start while she writes (selectstart)
         - a text field that had the focus lets it go (no keyboard, no Scribble) */
    let lastBoardTouch = 0;                // when the board was last touched (ms)
    function guardOutside() {
      lastBoardTouch = Date.now();
      try {
        const sel = window.getSelection ? window.getSelection() : null;
        if (sel && sel.rangeCount && !sel.isCollapsed) sel.removeAllRanges();
      } catch (err) { /* ignore */ }
      const a = document.activeElement;
      if (a && a !== document.body && !root.contains(a) && !barEl.contains(a) &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) {
        try { a.blur(); } catch (err) { /* ignore */ }
      }
    }
    ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach((type) => {
      live.addEventListener(type, (e) => {
        if (type === 'touchstart') guardOutside();
        if (e.cancelable) e.preventDefault();
      }, { passive: false });
    });
    live.addEventListener('dblclick', (e) => e.preventDefault());
    // iPad Safari: no page pinch-zoom started on the board (our own zoom is used)
    ['gesturestart', 'gesturechange'].forEach((type) => paper.addEventListener(type, (e) => e.preventDefault()));
    // While she writes (and a moment after), no text of the page can be selected
    document.addEventListener('selectstart', (e) => {
      const writing = drawing.size || eraserId !== null || pending || gesture || Date.now() - lastBoardTouch < 800;
      if (!writing) return;
      const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      // (a real text field she taps on afterwards keeps working: only during / right after writing)
      if (t && t.closest && t.closest('input, textarea')) return;
      e.preventDefault();
    }, true);

    // Overlay + stylus: fingers never write, but 2 fingers scroll the page
    const scrollTouches = new Map();       // touch id → [x, y]
    const landed = new Map();              // touch id → when it landed (ms)
    /* With a stylus, fingers never write. ONE finger = the hand (ignored).
       TWO fingers = scroll the page (and pinch = zoom), like Notes on the iPad.
       Not while the stylus is writing: the resting hand must never move the page. */
    function scrollWith(id, x, y) {
      const before = [...scrollTouches.values()];
      scrollTouches.set(id, [x, y]);
      if (scrollTouches.size < 2 || before.length < 2) return;
      if (drawing.size || eraserId !== null || imgDrag) return;
      // 2 fingers that land together (a hand resting long before + a finger = not a scroll)
      const ids = [...scrollTouches.keys()];
      if (Math.abs((landed.get(ids[0]) || 0) - (landed.get(ids[1]) || 0)) > 400) return;
      const after = [...scrollTouches.values()];
      const mid = (l) => [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2];
      const mb = mid(before);
      const ma = mid(after);
      if (OVERLAY) {
        if (scrollPage) scrollPage(mb[1] - ma[1]);
        return;
      }
      syncPos();
      // The board point under the fingers stays under the fingers (move + zoom together)
      const ax = (mb[0] - rect.left - view.x) / view.z;
      const ay = (mb[1] - rect.top - view.y) / view.z;
      const ratio = opt('pinch') ? dist(after[0], after[1]) / Math.max(20, dist(before[0], before[1])) : 1;
      view.z = Math.min(ZOOM_MAX, Math.max(1, view.z * ratio));
      view.x = ma[0] - rect.left - ax * view.z;
      view.y = ma[1] - rect.top - ay * view.z;
      showView();
    }

    // The eraser end of a stylus (or its eraser button) erases, whatever the tool
    const penEraser = (e) => opt('penButton') && e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) === 32);

    live.addEventListener('pointerdown', (e) => {
      if (e.button > 0 && !penEraser(e)) return;          // right click
      e.preventDefault();
      const id = e.pointerId;
      const touch = e.pointerType === 'touch';
      const now = performance.now();
      kinds.set(id, e.pointerType);
      guardOutside();

      // A PRIMARY pointer = the browser says nothing else of its kind is touching now.
      // Anything we still remember of that kind lost its "lift" (a system gesture,
      // a finger that slid off the screen...). Without this clean-up the board
      // thought a finger was still down and ignored the next lines.
      if (e.isPrimary) forgetStale(e.pointerType);
      blocked.delete(id);                                  // a new touch with this id: not ignored any more

      // A stylus: from now on touches are the hand. Lines started by a touch are dropped.
      if (e.pointerType === 'pen') {
        penSeen = true;
        pending = null;
        gesture = null;
        drawing.forEach((d, pid) => { if (d.touch) dropPointer(pid); });
        // A finger was moving a photo: that was the hand, put the photo back
        // (otherwise "a photo is being dragged" would block the stylus)
        if (imgDrag && imgDrag.touch) cancelImageDrag();
      }
      if (touch && penSeen) {                              // palm rejection (stylus)
        // …but 2 fingers scroll the page (a palm never does: too big)
        if (!isPalm(e)) { scrollTouches.set(id, [e.clientX, e.clientY]); landed.set(id, now); }
        blocked.add(id);
        return;
      }
      if (!tools.multi && isPalm(e)) { blocked.add(id); return; }
      if (pending || gesture) { blocked.add(id); return; } // a 3rd touch: ignored
      if (imgDrag) { blocked.add(id); return; }           // a photo is being dragged: only that finger
      ensureFresh();

      // "Déplacer": touching a photo selects it and starts moving it (part 10).
      // Touching the paper elsewhere: no more selection, and the code below
      // goes on as usual (2 fingers = zoom), but nothing is ever drawn.
      if (tools.tool === 'move' && !penEraser(e) && drawing.size === 0 && eraserId === null) {
        const hit = imageAt(pointFrom(e));
        if (hit) { startMove(e, hit); return; }
        deselectImage();
      }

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
        const d = { stroke: null, path: 0, touch, screen: [e.clientX, e.clientY], t0: now };
        d.stroke = newStroke([inkPoint(d, e)]);           // (its pressure: see inkPoint)
        // RÈGLE: the line has only 2 points (start, end) from the first touch. It is
        // "straight" like after a hold: the end follows the pen (see reshape).
        if (tools.ruler && (tools.tool === 'pen' || tools.tool === 'hl')) {
          const a = d.stroke.pts[0];
          a[2] = RULER_P;
          d.stroke.pts.push([a[0], a[1], RULER_P]);
          d.straight = true;
          d.ruler = true;
        }
        drawing.set(id, d);
        armHold(id, d, pt);
        scheduleLive();
      }
    });

    // Mouse / stylus hovering with the eraser: show the circle. Leaving: hide it.
    live.addEventListener('pointerleave', () => {
      if (cursorPt) setCursor(null);
      paper.classList.remove('is-over-img');
    });

    live.addEventListener('pointermove', (e) => {
      const id = e.pointerId;
      if (scrollTouches.has(id)) { scrollWith(id, e.clientX, e.clientY); return; }
      if (blocked.has(id)) return;

      // A photo is being moved by this finger (part 10)
      if (imgDrag && id === imgDrag.id) {
        e.preventDefault();
        dragImage(e);
        return;
      }

      // 2 touches, not sure yet: zoom, or palm + finger?
      if (pending && (id === pending.a.id || id === pending.b.id)) {
        e.preventDefault();
        const t = id === pending.a.id ? pending.a : pending.b;
        t.now = [e.clientX, e.clientY];
        t.pts.push(pointFrom(e));
        const ma = dist(pending.a.start, pending.a.now);
        const mb = dist(pending.b.start, pending.b.now);
        // A real zoom: two fingers that landed TOGETHER and either move apart / together
        // (pinch) or travel the same distance (2-finger move). A hand resting on the
        // screen drifts a little while she writes: that is NOT a zoom.
        const together = Math.abs(pending.b.t0 - pending.a.t0) < ZOOM_LAND_MS;
        const spread = Math.abs(dist(pending.a.now, pending.b.now) - dist(pending.a.start, pending.b.start));
        const pinch = ma >= BOTH && mb >= BOTH && spread >= PINCH_MIN;
        const travel = Math.min(ma, mb) >= PAN_MIN && Math.min(ma, mb) / Math.max(ma, mb) >= 0.5;
        if (together && (pinch || travel)) {
          // Both move: ZOOM. We remember the board point under the middle of the fingers.
          const mid = [(pending.a.start[0] + pending.b.start[0]) / 2, (pending.a.start[1] + pending.b.start[1]) / 2];
          gesture = {
            a: pending.a, b: pending.b,
            startDist: Math.max(20, dist(pending.a.start, pending.b.start)),
            startZ: view.z,
            anchor: [(mid[0] - rect.left - view.x) / view.z, (mid[1] - rect.top - view.y) / view.z],
            midY: (pending.a.now[1] + pending.b.now[1]) / 2      // overlay: 2 fingers scroll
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
        if (OVERLAY) {                                  // the ink layer: no zoom, the notes scroll
          const my = (A[1] + B[1]) / 2;
          if (scrollPage) scrollPage(gesture.midY - my);
          gesture.midY = my;
          return;
        }
        // ("Zoom à 2 doigts" off in Réglages du tableau: 2 fingers only move the page)
        if (opt('pinch')) view.z = Math.min(ZOOM_MAX, Math.max(1, gesture.startZ * (dist(A, B) / gesture.startDist)));
        view.x = (A[0] + B[0]) / 2 - rect.left - gesture.anchor[0] * view.z;
        view.y = (A[1] + B[1]) / 2 - rect.top - gesture.anchor[1] * view.z;
        showView();
        return;
      }

      const d = drawing.get(id);
      if (!d && id !== eraserId) {
        // Hovering (mouse, or stylus above the screen) with the eraser: move the circle
        if (tools.tool === 'eraser' && e.pointerType !== 'touch') {
          syncPos();
          setCursor(pointFrom(e));
        }
        // Hovering a photo with "Déplacer": the mouse shows it can be moved
        if (tools.tool === 'move' && e.pointerType !== 'touch') {
          syncPos();                                    // fresh: the page may have scrolled
          paper.classList.toggle('is-over-img', !!imageAt(pointFrom(e)));
        }
        return;
      }
      e.preventDefault();
      // "Déplacer" on an empty spot: one finger moves the board (when there is more to see)
      if (d && d.stroke.tool === 'move') {
        panWith(d, e);
        return;
      }
      // A line already fed by "Réaction immédiate" (pointerrawupdate below): its points are in
      if (d && d.rawFed && id !== eraserId) return;
      feed(id, d, e);
      scheduleLive();
    });

    /* RÉACTION IMMÉDIATE (Réglages du tableau, Chrome / Edge / Android):
       "pointerrawupdate" arrives as soon as the pen moves (up to 240 times a
       second or more), not once per screen image like pointermove. With the
       low-latency live canvas the line is drawn right away = no delay.
       Only plain lines go this way; zoom / palm / photos still use pointermove. */
    let lastInstant = 0;
    const lowLatency = (() => { try { return !!(liveCtx.getContextAttributes && liveCtx.getContextAttributes().desynchronized); } catch (e) { return false; } })();
    if ('onpointerrawupdate' in live) {
      live.addEventListener('pointerrawupdate', (e) => {
        if (!opt('instant')) return;
        const id = e.pointerId;
        const d = drawing.get(id);
        if (!d || blocked.has(id) || d.stroke.tool === 'move' || id === eraserId) return;
        d.rawFed = true;
        feed(id, d, e);
        // Draw now (at most every 4 ms: a 1000 Hz mouse must not redraw 1000 times)
        const now = performance.now();
        if (lowLatency && now - lastInstant >= 4) { lastInstant = now; drawLiveNow(); } else scheduleLive();
      });
    }

    // The moves of one pointer (all the small ones in between too) → the line / the eraser
    function feed(id, d, e) {
      syncPos();                                          // the board may have moved on screen (scroll, bar)
      // getCoalescedEvents = ALL the small moves between two frames (a stylus gives
      // up to 240 per second): every one of them is part of the line
      let events = [e];
      try { if (e.getCoalescedEvents) { const c = e.getCoalescedEvents(); if (c && c.length) events = c; } } catch (err) { /* ignore */ }
      // HIGH RESOLUTION: zoomed in, points closer together are kept (same detail on screen)
      const minStep = 1.2 / Math.max(1, view.z);
      let lastPt = null;
      events.forEach((ev) => {
        if (id === eraserId) {
          const pt = pointFrom(ev);
          if (lastErase) eraserPath += Math.hypot(pt[0] - lastErase[0], pt[1] - lastErase[1]);
          eraseAt(pt);
          if (tools.tool === 'eraser') cursorPt = pt;
          return;
        }
        const pt = inkPoint(d, ev);
        lastPt = pt;
        // Straight line / perfect shape: it follows the pen (end of the line, size of the shape)
        if (d.straight) { reshape(d, pt); return; }
        const last = d.stroke.pts[d.stroke.pts.length - 1];
        const step = Math.hypot(pt[0] - last[0], pt[1] - last[1]);
        if (step >= minStep) { d.stroke.pts.push(pt); d.path += step; d.tail = null; }
        // A tiny move is not saved as a point, but the line on screen still reaches
        // the pen tip exactly (no little "steps" when she writes slowly)
        else d.tail = pt;
      });
      if (d && lastPt) {
        // Moved since the timer started: start it again (she is not still)
        if (!d.straight && (!d.holdAt || dist(lastPt, d.holdAt) > HOLD_MOVE)) armHold(id, d, lastPt);
        // The small guessed piece ahead of the pen (only drawn, never saved): it is made
        // when the frame is painted (drawLiveNow → predictTail). The browser may already
        // know where the pen goes (getPredictedEvents, Chrome): kept for then.
        d.predOn = opt('predict');
        d.guess = null;
        if (d.predOn) {
          try {
            const pe = e.getPredictedEvents ? e.getPredictedEvents() : null;
            if (pe && pe.length) d.guess = pointFrom(pe[Math.min(pe.length - 1, 1)]);
          } catch (err) { /* ignore */ }
        }
        clearTimeout(d.predStop);
        if (d.predOn) {
          // She stops moving = no more moves arrive: the guess must not stay on screen
          d.predStop = setTimeout(() => {
            if (drawing.get(id) === d && d.predOn) { d.predOn = false; scheduleLive(); }
          }, 45);
        }
      }
    }

    /* PRESSURE + SMOOTHING of one point of the line (see SMOOTH INK at the top).
       d = the line being drawn: it keeps what we need between two points
       (d.raw = last real position + time, d.v = speed, d.p = soft pressure,
        d.sm = last smoothed position, d.hist = the last 40 ms, for the guess). */
    function inkPoint(d, ev) {
      const pt = pointFrom(ev);
      const t = ev.timeStamp || performance.now();
      const raw = [pt[0], pt[1], t];
      // ("Pression du stylet" off = the stylus is treated like a finger: even line)
      const stylus = ev.pointerType === 'pen' && ev.pressure > 0 && opt('pressure');
      const last = d.raw;
      // Speed (board units per ms), softened (moves 2 ms apart or more only)
      if (last && t - last[2] >= 2) {
        const v = Math.hypot(raw[0] - last[0], raw[1] - last[1]) / (t - last[2]);
        d.v = d.v == null ? v : d.v + (v - d.v) * 0.3;
      }
      if (!last || t - last[2] >= 2) d.raw = raw;
      // The last 40 ms of real positions (to guess where the pen goes)
      const hist = d.hist || (d.hist = []);
      hist.push(raw);
      while (hist.length > 2 && t - hist[0][2] > 40) hist.shift();
      // Pressure: the stylus' own, softened (its raw value jumps a little);
      // finger / mouse: from the speed (slow = a bit thicker, fast = thinner)
      const target = stylus
        ? ev.pressure
        : opt('speedWidth') ? FINGER_P_SLOW - (FINGER_P_SLOW - FINGER_P_FAST) * Math.min(1, (d.v || 0) / FAST_SPEED) : 0.5;
      d.p = d.p == null ? target : d.p + (target - d.p) * (stylus ? 0.45 : 0.25);
      pt[2] = Math.round(Math.min(1, Math.max(0.05, d.p)) * 100) / 100;
      // A finger trembles a little: soft smoothing when slow, none when fast
      if (ev.pointerType === 'touch' && opt('smooth')) {
        if (d.sm) {
          const k = 0.5 + 0.5 * Math.min(1, (d.v || 0) / 0.6);
          pt[0] = Math.round((d.sm[0] + (pt[0] - d.sm[0]) * k) * 10) / 10;
          pt[1] = Math.round((d.sm[1] + (pt[1] - d.sm[1]) * k) * 10) / 10;
        }
        d.sm = [pt[0], pt[1]];
      }
      return pt;
    }

    /* PREDICTION: where will the pen be in a few ms? The browser may know
       (getPredictedEvents, Chrome); if not (iPad Safari), we follow the speed of
       the last 40 ms. It is guessed when the frame is PAINTED: if the last move
       came a few ms earlier, the guess goes that much further (the pen did not
       wait), at most 8 ms more. Short and capped: a wrong guess is a tiny piece
       that vanishes. */
    function predictTail(d, now) {
      if (d.straight || d.stroke.tool === 'move') return null;
      const pts = d.stroke.pts;
      const last = d.tail || pts[pts.length - 1];       // the guess starts at the pen tip
      let tip = d.guess || null;
      const h = d.hist || [];
      if (!tip && h.length >= 2) {
        const a = h[0];
        const b = h[h.length - 1];
        const dt = b[2] - a[2];
        // (event times and "now" are on the same clock in today's browsers; if not, no extra)
        let late = now - b[2];
        if (!(late >= 0 && late < 50)) late = 0;
        const ahead = PREDICT_MS + Math.min(8, late);
        if (dt >= 4) tip = [b[0] + (b[0] - a[0]) / dt * ahead, b[1] + (b[1] - a[1]) / dt * ahead];
      }
      if (!tip) return null;
      let dx = tip[0] - last[0];
      let dy = tip[1] - last[1];
      const l = Math.hypot(dx, dy);
      if (l < 1.2) return null;
      if (l > PREDICT_MAX) { dx *= PREDICT_MAX / l; dy *= PREDICT_MAX / l; }
      return [[last[0] + dx, last[1] + dy, last[2]]];
    }

    // 2-finger tap = undo (like in note apps). A small message says it.
    function tapUndo() {
      if (!undoStack.length) return;
      undo();
      if (BM.toast) BM.toast('Annulé. (↷ dans la barre pour refaire)', { duration: 1800 });
    }

    function endStroke(e) {
      try {
        endStrokeInner(e);
      } finally {
        kinds.delete(e.pointerId);
      }
    }

    function endStrokeInner(e) {
      const id = e.pointerId;
      const now = performance.now();
      landed.delete(id);
      if (scrollTouches.delete(id)) { blocked.delete(id); return; }   // a finger that scrolled the page
      // The finger that moved a photo lifts (part 10)
      if (imgDrag && id === imgDrag.id) {
        endImageDrag();
        return;
      }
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
        if (opt('tapUndo') && together && fast && still) {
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
        // "Gomme temporaire" (Réglages du tableau): back to the pen / highlighter by itself
        if (opt('eraserBack') && tools.tool === 'eraser' && !e.stale) {
          useTool(tools.lastDraw || 'pen');
          cursorPt = null;
          drawLiveNow();
          saveTools();
          updateBar();
        }
        return;
      }
      const d = drawing.get(id);
      if (!d) return;
      clearTimeout(d.hold);
      clearTimeout(d.predStop);
      d.predOn = false;
      d.predict = null;
      drawing.delete(id);
      if (d.stroke.tool === 'move') { drawLiveNow(); return; }   // "Déplacer": nothing to keep
      // The place where she LIFTED is part of the line (a fast flick may have no move at all,
      // or the last move may be a few pixels before the end). A cancelled / lost pointer has
      // none: then the last tiny move (d.tail) is kept, so the line never gets shorter.
      let endPt = null;
      if (e.type === 'pointerup' && rect && isFinite(e.clientX) && isFinite(e.clientY)) {
        syncPos();
        endPt = pointFrom(e);
      } else if (d.tail) {
        endPt = d.tail;
      }
      // RÈGLE: the end of the ruler line is the place where she lifted; a tap with no
      // movement is a simple dot (not a line of zero length)
      if (d.ruler) {
        if (endPt) reshape(d, endPt);
        if (dist(d.stroke.pts[0], d.stroke.pts[1]) < 1.5) d.stroke.pts = [d.stroke.pts[0]];
      }
      if (endPt && !d.straight) {
        const last = d.stroke.pts[d.stroke.pts.length - 1];
        if (Math.hypot(endPt[0] - last[0], endPt[1] - last[1]) >= LIFT_MIN) d.stroke.pts.push([endPt[0], endPt[1], last[2]]);
      }
      /* NO JUMP AT THE LIFT: the shape is built from ALL her points = exactly the
         line she saw while writing. Then the points are thinned out for saving
         (fewer points, same look: the note stays small, fast to save and sync),
         but this page keeps painting the exact shape (keepGeo) until it is opened again. */
      const g = buildGeo(d.stroke, d.stroke.pts);
      if (!d.straight && d.stroke.pts.length > 3) d.stroke.pts = simplify(d.stroke.pts, 0.35 / Math.max(1, view.z));
      keepGeo(d.stroke, g);
      remember();
      page().strokes.push(d.stroke);
      growPage(d.stroke);
      // A highlight goes UNDER the ink: draw the page again. Ink: just add it on top.
      if (d.stroke.tool === 'hl') {
        redraw();
      } else {
        drawStroke(mainCtx, d.stroke, g);
        /* Chrome's low-latency live layer shows its changes AT ONCE, the main layer
           at the next screen image: wiping the line from the live layer right now
           made it blink away for a frame. It stays there 60 ms more (same place,
           same shape: invisible), then goes. */
        if (lowLatency) {
          d.done = true;
          d.doneGeo = g;
          d.doneBox = newBox();
          d.stroke.pts.forEach((q) => addToBox(d.doneBox, q[0], q[1], penHalf(d.stroke, q[2]) + 2));
          if (d.ext) d.doneBox = joinBox(d.doneBox, d.ext);
          settling.add(d);
          setTimeout(() => { settling.delete(d); scheduleLive(); }, 60);
        }
        drawLiveNow();
      }
      changed();
      showTipOnce();
    }

    /* ENDLESS PAGE: she wrote near the end of the page → the page grows (whole
       squares), so there is always one more empty screen to scroll to below. */
    function growTo(bottom) {
      if (OVERLAY || !(bottom > pageH() - CELL)) return;  // (overlay: its height follows the notes)
      const h = Math.min(MAX_H, Math.ceil((bottom + CELL) / CELL) * CELL);
      if (h <= pageH()) return;
      page().h = h;
      if (tab) tab.update();
    }
    function growPage(stroke) {
      growTo(boxOf(stroke).y1);
    }
    // Photos too (moved or added low on the page)
    function growForImages() {
      let b = 0;
      (page().images || []).forEach((im) => { b = Math.max(b, im.y + im.h); });
      growTo(b);
    }

    /* Douglas–Peucker: keeps only the points that change the shape (more than
       "tol" board units away from the straight line between the kept ones).
       0.35 unit ≈ a quarter of a screen pixel: invisible, but often 2–3× fewer points. */
    function simplify(pts, tol) {
      const keep = new Uint8Array(pts.length);
      keep[0] = 1;
      keep[pts.length - 1] = 1;
      const stack = [[0, pts.length - 1]];
      while (stack.length) {
        const [a, b] = stack.pop();
        const [ax, ay] = pts[a];
        const dx = pts[b][0] - ax;
        const dy = pts[b][1] - ay;
        const len = Math.hypot(dx, dy) || 1;
        let far = -1;
        let farD = tol;
        for (let i = a + 1; i < b; i++) {
          const dd = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len;
          // a big change of pressure is kept too (the thickness of the line)
          const dp = Math.abs(pts[i][2] - pts[a][2]) > 0.12 ? tol * 2 : 0;
          if (dd + dp > farD) { farD = dd + dp; far = i; }
        }
        if (far > 0) {
          keep[far] = 1;
          stack.push([a, far], [far, b]);
        }
      }
      return pts.filter((p, i) => keep[i]);
    }

    // After her very first line (once per device): the 2 gestures she cannot guess
    function showTipOnce() {
      try {
        if (localStorage.getItem('bm-board-tip3')) return;     // (tip3: the new tip about perfect shapes)
        localStorage.setItem('bm-board-tip3', '1');
      } catch (err) { return; }
      if (BM.toast) {
        BM.toast('Astuce : reste immobile à la fin d’un trait = ligne droite, ou forme parfaite (cercle, rectangle, triangle). Glisse 2 doigts pour descendre. Tape à 2 doigts = annuler.', { duration: 10000 });
      }
    }

    // Computer: the wheel (or 2 fingers on a trackpad) scrolls the endless page,
    // Ctrl + wheel (= pinch on a trackpad) zooms. At the very top (or the end) the
    // web page itself scrolls on, so she is never stuck.
    live.addEventListener('wheel', (e) => {
      if (OVERLAY) return;                               // the notes scroll as usual (no zoom there)
      ensureFresh();
      if (e.ctrlKey) {
        e.preventDefault();
        zoomAt(e.clientX, e.clientY, view.z * Math.exp(-e.deltaY * 0.01));
        return;
      }
      const k = s * view.z;
      const minY = Math.min(0, rect.height - scrollH() * k);
      const minX = Math.min(0, rect.width - W * k);
      const canY = (e.deltaY < 0 && view.y < -0.5) || (e.deltaY > 0 && view.y > minY + 0.5);
      const canX = (e.deltaX < 0 && view.x < -0.5) || (e.deltaX > 0 && view.x > minX + 0.5);
      if (!canY && !canX && !root.classList.contains('is-focus')) return;   // the web page scrolls
      e.preventDefault();
      view.x -= e.deltaX;
      view.y -= e.deltaY;
      showView();
    }, { passive: false });

    live.addEventListener('pointerup', endStroke);
    live.addEventListener('pointercancel', endStroke);
    /* "Is the board being touched?" for js/cloud.js: a soft reload (new data
       from another device) must NOT happen while she writes or moves a photo.
       These listeners are added AFTER the ones above, so they run after them. */
    let inkingOff = 0;
    let quietOff = 0;
    function updateBusy() {
      /* Still "busy" for a short moment after she lifts the pen: between two letters
         the pen is up for only ~0.1–0.3 s. A save of a big note (or a send to her
         account) in that moment made the start of the next letter late. */
      const busy = !!(drawing.size || imgDrag || eraserId !== null || pending || gesture);
      clearTimeout(quietOff);
      if (busy) window.__bmBoardBusy = true;
      else quietOff = setTimeout(() => { window.__bmBoardBusy = false; }, 350);
      // "Cacher les outils en écrivant" (full screen): the bar fades while she writes,
      // and comes back a moment after she lifts the pen
      const inking = drawing.size > 0 || eraserId !== null;
      clearTimeout(inkingOff);
      if (inking) root.classList.add('is-inking');
      else inkingOff = setTimeout(() => root.classList.remove('is-inking'), 700);
    }
    ['pointerdown', 'pointerup', 'pointercancel'].forEach((type) => live.addEventListener(type, updateBusy));
    // No right-click menu / magnifier on the board
    live.addEventListener('contextmenu', (e) => e.preventDefault());


    /* ---------- 8. TOOLBAR ---------- */
    function saveTools() {
      try { localStorage.setItem(TOOLS_KEY, JSON.stringify(tools)); } catch (e) { /* ignore */ }
    }

    function updateBar() {
      $$('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tools.tool)));
      $$('[data-color]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.color === tools.color)));
      $$('[data-size]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.size) === tools.size)));
      $('[data-undo]').disabled = !undoStack.length;
      $('[data-redo]').disabled = !redoStack.length;
      applyPaper();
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
      // Eraser: "Précise" / "Trait entier" (only shown with the eraser)
      const precise = tools.eraser.mode !== 'stroke';
      // The 2 eraser kinds are always shown; they look "off" while another tool is chosen
      $('[data-erase-group]').classList.toggle('is-idle', tools.tool !== 'eraser');
      $$('[data-erase-mode]').forEach((b) => b.setAttribute('aria-checked', String((b.dataset.eraseMode === 'part') === precise)));
      // Règle (only for the pen / highlighter)
      const rb = $('[data-ruler]');
      rb.setAttribute('aria-pressed', String(!!tools.ruler));
      rb.classList.toggle('is-idle', tools.tool === 'eraser' || tools.tool === 'move');
      paper.dataset.ruler = tools.ruler ? 'on' : 'off';
      // Réglages du tableau: every switch shows her choice
      $$('[data-opt]').forEach((inp) => {
        const k = inp.dataset.opt;
        inp.checked = k === 'multi' ? !!tools.multi : k === 'precise' ? precise : opt(k);
      });
      root.classList.toggle('opt-hidebar', opt('hideBar'));
      root.classList.toggle('no-scrolltab', !opt('scrollTab'));
    }

    /* "Fond": the pattern (data-bg on the paper) and the color of the paper
       (data-paper + data-tone on the board: the ink colors follow the tone). */
    let shownPaper = null;
    function applyPaper() {
      if (!okBg(data.bg)) data.bg = 'grid';
      if (!okPaper(data.paper)) data.paper = 'auto';
      paper.dataset.bg = OVERLAY ? 'blank' : data.bg;
      $$('[data-bg-v]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.bgV === data.bg)));
      $$('[data-paper-v]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.paperV === data.paper)));
      const chip = $('[data-paper-chip]');
      if (chip) chip.dataset.look = data.bg;            // (not data-paper / data-bg: those name the real paper)
      if (OVERLAY) return;
      const p = PAPERS.find((x) => x.key === data.paper);
      root.dataset.paper = data.paper;
      if (p && p.tone) root.dataset.tone = p.tone; else delete root.dataset.tone;
      // A new paper color = new ink colors (white ink on black paper…): draw again
      if (shownPaper !== data.paper) {
        shownPaper = data.paper;
        readPalette();
        if (rect && rect.width) redraw();
      }
    }

    function setPopOpen(open) {
      if (open) setOptsOpen(false);
      const pop = $('[data-paper-pop]');
      const btn = $('[data-paper-btn]');
      if (!pop || !btn) return;
      pop.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    }
    // The "Réglages du tableau" window (gear)
    function setOptsOpen(open) {
      const pop = $('[data-opts-pop]');
      const btn = $('[data-opts-btn]');
      if (!pop || !btn) return;
      if (open) setPopOpen(false);
      pop.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    }
    document.addEventListener('pointerdown', (e) => {
      const pop = $('[data-opts-pop]');
      if (!pop || pop.hidden) return;
      if (e.target.closest && e.target.closest('[data-opts-group]')) return;
      setOptsOpen(false);
    }, true);

    // A switch changed: save it, apply it at once
    function onOptChange(e) {
      const inp = e.target.closest && e.target.closest('[data-opt]');
      if (!inp || !(root.contains(inp) || barEl.contains(inp))) return;
      const k = inp.dataset.opt;
      if (k === 'multi') tools.multi = inp.checked;
      else if (k === 'precise') tools.eraser.mode = inp.checked ? 'part' : 'stroke';
      else tools.opts[k] = inp.checked;
      optsChanged(k);
    }
    root.addEventListener('change', onOptChange);
    if (barEl.parentNode !== root) barEl.addEventListener('change', onOptChange);

    function optsChanged(k) {
      saveTools();
      if (!k || k === 'hires') resize();                    // more / fewer pixels
      if (!k || k === 'taper') { geoVersion++; redraw(); }  // the lines look different: build their shapes again
      if (!k || k === 'wake') keepAwake(root.classList.contains('is-focus'));
      if (!k || k === 'cursor') drawLiveNow();
      updateBar();
      // The other board of the page ("Dessiner" in Écrire) follows
      try { window.dispatchEvent(new CustomEvent('bm-board-opts', { detail: { from: root } })); } catch (err) { /* ignore */ }
    }
    window.addEventListener('bm-board-opts', (e) => {
      if (e.detail && e.detail.from === root) return;
      try {
        const saved = JSON.parse(localStorage.getItem(TOOLS_KEY)) || {};
        tools.opts = readOpts(saved.opts);
        if (typeof saved.multi === 'boolean') tools.multi = saved.multi;
        if (saved.eraser && saved.eraser.mode) tools.eraser.mode = saved.eraser.mode === 'stroke' ? 'stroke' : 'part';
        tools.ruler = saved.ruler === true;
      } catch (err) { return; }
      geoVersion++;                                        // ("Bouts fins" may have changed)
      if (rect && rect.width) resize();
      updateBar();
    });

    /* "Écran toujours allumé": in full screen the screen does not go dark by itself
       (Wake Lock, Safari 16.4+ / Chrome). Given back when she leaves full screen. */
    let wakeLock = null;
    function keepAwake(on) {
      on = on && opt('wake') && !!(navigator.wakeLock && navigator.wakeLock.request);
      if (!on) {
        if (wakeLock) { try { wakeLock.release(); } catch (err) { /* ignore */ } wakeLock = null; }
        return;
      }
      if (wakeLock || document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then((l) => {
        wakeLock = l;
        l.addEventListener('release', () => { if (wakeLock === l) wakeLock = null; });
      }).catch(() => { /* not allowed (battery saver…): never mind */ });
    }
    // Coming back to the tab: the system gave the lock back, ask again
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && root.classList.contains('is-focus')) keepAwake(true);
    });

    // A tap anywhere else closes the "Fond" window
    document.addEventListener('pointerdown', (e) => {
      const pop = $('[data-paper-pop]');
      if (!pop || pop.hidden) return;
      if (e.target.closest && e.target.closest('[data-paper-group]')) return;
      setPopOpen(false);
    }, true);

    function goToPage(index) {
      pageIndex = Math.max(0, Math.min(index, data.pages.length - 1));
      undoStack = [];
      redoStack = [];
      settling.clear();                                   // (a line of the old page must not stay on the live layer)
      sweepAdded();                                       // photos only kept by ↶ / ↷ are gone now
      deselectImage();
      disarmDelete();
      setPaperShape();
      view.y = 0;                                         // a new page starts at its top
      renderImages();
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
      keepAwake(on);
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
      const bar = barEl;
      root.style.setProperty('--bar-h', `${bar.offsetHeight}px`);
    }
    if (window.ResizeObserver) new ResizeObserver(placeToggle).observe(barEl);

    function onBarClick(e) {
      const b = e.target.closest('button');
      if (!b || !(root.contains(b) || barEl.contains(b))) return;
      if (b.hasAttribute('data-opts-btn')) {
        setOptsOpen($('[data-opts-pop]').hidden);
        return;
      } else if (b.hasAttribute('data-opts-reset')) {
        tools.opts = readOpts(null);
        tools.multi = false;
        tools.ruler = false;
        tools.eraser.mode = 'part';
        optsChanged();
        if (BM.toast) BM.toast('Réglages du tableau remis par défaut.', { duration: 2200 });
        return;
      } else if (b.hasAttribute('data-paper-btn')) {
        setPopOpen($('[data-paper-pop]').hidden);
        return;
      } else if (b.dataset.bgV || b.dataset.paperV) {
        // "Fond": this note gets it, and new notes start with it
        if (b.dataset.bgV) { data.bg = b.dataset.bgV; tools.lastBg = data.bg; }
        if (b.dataset.paperV) { data.paper = b.dataset.paperV; tools.lastPaper = data.paper; }
        applyPaper();
        saveTools();
        changed();
        return;
      }
      if (b.dataset.tool) {
        useTool(b.dataset.tool);
        if (tools.tool !== 'eraser' && cursorPt) setCursor(null);
      } else if (b.dataset.imgAct) {
        // A palm / touch rejected on pointerdown (see part 10) must not act
        if (barBlocked) { barBlocked = false; return; }
        imageAction(b.dataset.imgAct);                    // small bar of the selected photo
        return;
      } else if (b.hasAttribute('data-img-add')) {
        // The file window must open during the click itself (browser rule)
        if (!BM.noteImages) return;
        if (!noteKey) { if (BM.toast) BM.toast('Ouvre une note pour ajouter une image.'); return; }
        BM.noteImages.pick(true).then(addImages);
        return;
      } else if (b.dataset.color) {
        // Picking a color while erasing / moving = back to the last pen / highlighter
        if (tools.tool === 'eraser' || tools.tool === 'move') useTool(tools.lastDraw || 'pen');
        tools.color = b.dataset.color;
        tools[tools.tool].color = tools.color;            // this tool remembers it
      } else if (b.dataset.size) {
        if (tools.tool === 'move') useTool(tools.lastDraw || 'pen');
        tools.size = Number(b.dataset.size);
        tools[tools.tool].size = tools.size;
      } else if (b.hasAttribute('data-erase-mode')) {
        // Zone (precise) or Trait entier; picking one also chooses the eraser
        tools.eraser.mode = b.dataset.eraseMode === 'stroke' ? 'stroke' : 'part';
        if (tools.tool !== 'eraser') useTool('eraser');
        optsChanged('precise');                            // saves, redraws the bar, tells the other board
        return;
      } else if (b.hasAttribute('data-ruler')) {
        // Règle on / off: lines of the pen and highlighter are straight
        tools.ruler = !tools.ruler;
        if (tools.ruler && (tools.tool === 'eraser' || tools.tool === 'move')) useTool(tools.lastDraw || 'pen');
        if (BM.toast) {
          BM.toast(tools.ruler
            ? 'Règle : glisse pour tracer un trait tout droit.'
            : 'Règle éteinte : tu écris à main levée.', { duration: 2000 });
        }
        if (cursorPt) setCursor(null);
        optsChanged('ruler');
        return;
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
        data.pages.splice(pageIndex + 1, 0, { strokes: [], images: [] });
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
        const removedData = data;
        limboPages.add(removedPage);                      // its photos wait for the message to close
        goToPage(pageIndex);
        changed();
        if (BM.toast) {
          BM.toast('Page supprimée.', {
            action: 'Annuler',
            onAction: () => {
              if (data !== removedData) return;           // another note was opened since
              data.pages.splice(removedAt, 0, removedPage);   // back at the same place
              goToPage(removedAt);
              changed();
            },
            // Message closed: not brought back → its photo files are deleted for good
            onClose: (undone) => {
              limboPages.delete(removedPage);
              // (page hidden / closing: the note may not be saved yet, an orphan file is harmless)
              if (!undone && document.visibilityState !== 'hidden') dropFiles(removedPage.images);
            }
          });
        } else {
          limboPages.delete(removedPage);
        }
      }
      saveTools();
      updateBar();
    }
    root.addEventListener('click', onBarClick);
    if (barEl.parentNode !== root) barEl.addEventListener('click', onBarClick);

    // Ctrl+Z / Ctrl+Y (keyboard), only when the board is on screen
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;   // already handled (Ctrl+Z on an "Annuler" message: do not undo twice)
      if (e.key === 'Escape' && !$('[data-paper-pop]').hidden) { setPopOpen(false); return; }
      if (e.key === 'Escape' && !$('[data-opts-pop]').hidden) { setOptsOpen(false); return; }
      if (!root.offsetParent && !root.classList.contains('is-focus')) return;
      if (OVERLAY && !root.classList.contains('is-drawing')) return;   // "Dessiner" is off: the keys are for the text
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      if (e.target.isContentEditable) return;           // typing in the notes: P, S, G… are letters
      if (tag === 'select' || document.querySelector('dialog[open]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = (e.key || '').toLowerCase();
      const keyTools = OVERLAY ? { p: 'pen', s: 'hl', g: 'eraser' } : { p: 'pen', s: 'hl', g: 'eraser', m: 'move' };
      if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      // A photo is selected: Suppr / ⌫ = delete it, Échap = no more selection
      else if (selId && !mod && (k === 'delete' || k === 'backspace')) { e.preventDefault(); imageAction('del'); }
      else if (selId && k === 'escape') {
        e.preventDefault();
        e.stopImmediatePropagation();       // Échap only removes the frame (does not close the board)
        deselectImage();
      }
      // R = règle (straight lines) on / off
      else if (!mod && !e.altKey && k === 'r') {
        e.preventDefault();
        const rb = $('[data-ruler]');
        if (rb) rb.click();
      }
      // P = stylo, S = surligneur, G = gomme, M = déplacer (keyboard of a tablet or a computer)
      else if (!mod && !e.altKey && keyTools[k]) {
        e.preventDefault();
        useTool(keyTools[k]);
        if (tools.tool !== 'eraser' && cursorPt) setCursor(null);
        saveTools();
        updateBar();
      }
    });

    // Redraw when the size changes (rotation, window, "Agrandir")
    if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(paper);
    else window.addEventListener('resize', resize);
    // An opening animation (zoom-in, pane-in...) just ended: the board now has
    // its real size, check that the canvases match it (see part 4)
    ['animationend', 'transitionend'].forEach((type) => document.addEventListener(type, (e) => {
      if (!e.target || !e.target.contains || !e.target.contains(paper)) return;
      if (drawing.size || eraserId !== null || pending || gesture || imgDrag) return;   // never while she writes
      if (live.offsetParent || root.classList.contains('is-focus')) ensureFresh();
    }, true));

    // Redraw with the new colors when the theme changes
    new MutationObserver(() => { readPalette(); redraw(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });


    /* ---------- 10. PHOTOS ON THE PAGE ----------
       Each page has a list of photos: page.images = [{ id, f, x, y, w, h, r }]
         id = this photo on the page, f = its FILE (kept by BM.noteImages),
         x / y = top-left corner, w / h = size (board units, like the ink),
         r = how much it is turned (degrees). Last of the list = in front.
       The photos are real <img> in a layer UNDER the canvases: the ink is
       always drawn above them. That layer gets the same zoom / shift as the
       canvases (one CSS transform), so ink and photos never slide apart.
       The selected photo gets a frame ABOVE the canvases (corners, turn
       handle, small bar). Only transform is changed while dragging (60 fps). */
    const imgEls = new Map();            // photo id → its <img> (or "loading" box)
    const askedFor = new Set();          // files we already tried to load again
    let menuSize = null;                 // size of the small bar (measured once when shown)

    const imgs = () => page().images || (page().images = []);
    const isNum = (v) => typeof v === 'number' && isFinite(v);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const round1 = (v) => Math.round(v * 10) / 10;
    const normAngle = (a) => round1(((a % 360) + 360) % 360);
    const newImgId = () => 'im' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const selectedImage = () => (selId ? imgs().find((im) => im.id === selId) || null : null);
    // Layout px per screen px (1, or less with a bigger "Taille du texte"), measured in part 4
    const fit = () => (rect && rect.fit) || 1;
    const boardVisible = () => !!root.offsetParent || root.classList.contains('is-focus');

    // Saved data can be old or broken (it also comes from her account): keep only good photos
    function cleanImages(list) {
      if (!Array.isArray(list)) return [];
      const out = [];
      const seen = new Set();
      list.slice(0, IMG_MAX_PER_PAGE).forEach((im) => {
        if (!im || typeof im !== 'object') return;
        if (typeof im.f !== 'string' || !im.f || im.f.length > 200) return;
        if (![im.x, im.y, im.w, im.h].every(isNum)) return;
        if (im.w < 1 || im.h < 1 || im.w > W * 4 || im.h > H * 16) return;
        let id = typeof im.id === 'string' && im.id && im.id.length <= 60 ? im.id : newImgId();
        if (seen.has(id)) id = newImgId();            // two photos must never share an id
        seen.add(id);
        out.push({
          id, f: im.f,
          x: round1(clamp(im.x, -W, W * 2)), y: round1(clamp(im.y, -H * 4, MAX_H)),
          w: round1(im.w), h: round1(im.h),
          r: isNum(im.r) ? normAngle(im.r) : 0
        });
      });
      return out;
    }

    /* -- Showing the photos -- */

    // The layer gets the zoom / shift of the canvases (called by applyView)
    function placeLayer() {
      if (!rect || !rect.width) return;
      const f = fit();
      const k = s * view.z * f;
      const h = `${scrollH()}px`;
      if (imgLayer.style.height !== h) imgLayer.style.height = h;
      imgLayer.style.transform = `translate(${(view.x * f).toFixed(2)}px, ${(view.y * f).toFixed(2)}px) scale(${k.toFixed(5)})`;
    }

    // One photo: size + place + angle (translate then rotate around its middle)
    function placeImgEl(el, im) {
      el.style.width = `${im.w}px`;
      el.style.height = `${im.h}px`;
      el.style.transform = `translate(${im.x}px, ${im.y}px) rotate(${im.r || 0}deg)`;
    }

    // Build the photos of the current page again (page change, add, delete, undo...)
    function renderImages() {
      imgLayer.textContent = '';
      imgEls.clear();
      let missing = false;
      imgs().forEach((im) => {
        const url = BM.noteImages ? BM.noteImages.url(im.f) : null;
        let el;
        if (url) {
          el = document.createElement('img');
          el.className = 'board__img';
          el.alt = '';
          el.draggable = false;
          el.decoding = 'async';
          el.src = url;
        } else {
          // File not here yet (still downloading from her account): a soft box
          el = document.createElement('div');
          el.className = 'board__img board__img--wait';
          el.textContent = 'Image en cours de chargement…';
          missing = true;
        }
        placeImgEl(el, im);
        imgLayer.appendChild(el);
        imgEls.set(im.id, el);
      });
      if (missing) loadMissing();
      placeLayer();
      placeSel();
    }

    // Some files were not ready: ask BM.noteImages once more, then show them
    function loadMissing() {
      if (!noteKey || !BM.noteImages) return;
      const todo = imgs().filter((im) => !BM.noteImages.url(im.f) && !askedFor.has(im.f));
      if (!todo.length) return;
      todo.forEach((im) => askedFor.add(im.f));
      const key = noteKey;
      BM.noteImages.load(key).then(() => {
        if (key === noteKey && todo.some((im) => BM.noteImages.url(im.f))) renderImages();
      });
    }

    /* -- Selection frame -- */

    function selectImage(id) {
      selId = id;
      placeSel();
    }

    function deselectImage() {
      if (!selId) return;            // (also called before the HTML exists: stop here)
      selId = null;
      lastTap = null;
      selEl.hidden = true;
    }

    // Put the frame on the selected photo (screen px, inside the paper)
    function placeSel() {
      const im = selectedImage();
      if (!im || tools.tool !== 'move' || !rect || !rect.width) {
        if (!selEl.hidden) selEl.hidden = true;
        return;
      }
      if (selEl.hidden) {
        selEl.hidden = false;
        menuSize = null;             // measure the small bar again now that it shows
      }
      const f = fit();
      const k = s * view.z * f;      // screen px per board unit
      const w = im.w * k;
      const h = im.h * k;
      const cx = view.x * f + (im.x + im.w / 2) * k;
      const cy = view.y * f + (im.y + im.h / 2) * k;
      selBox.style.width = `${w.toFixed(1)}px`;
      selBox.style.height = `${h.toFixed(1)}px`;
      selBox.style.transform = `translate(${(cx - w / 2).toFixed(1)}px, ${(cy - h / 2).toFixed(1)}px) rotate(${im.r || 0}deg)`;
      placeMenu(im, cx, cy, w, h);
    }

    // The small bar goes under the photo (or above it), always inside the paper
    function placeMenu(im, cx, cy, w, h) {
      if (!menuSize) menuSize = { w: selMenu.offsetWidth, h: selMenu.offsetHeight };
      const pw = paper.clientWidth;
      const ph = paper.clientHeight;
      const rad = (im.r || 0) * Math.PI / 180;
      // half height of the turned photo (its box on screen)
      const ey = Math.abs(w / 2 * Math.sin(rad)) + Math.abs(h / 2 * Math.cos(rad));
      const GAP = 14;
      let top = cy + ey + GAP;
      if (top + menuSize.h > ph - 8) top = cy - ey - GAP - 44 - menuSize.h;   // above (room for the turn handle)
      top = clamp(top, 8, Math.max(8, ph - menuSize.h - 8));
      const left = clamp(cx - menuSize.w / 2, 8, Math.max(8, pw - menuSize.w - 8));
      selMenu.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    }

    /* -- Which photo is under the finger? --
       The point is turned back by the photo's angle (around its middle),
       then it is a simple "inside the rectangle?" test. Front photos first. */
    function hitImage(im, pt) {
      const rad = (im.r || 0) * Math.PI / 180;
      const dx = pt[0] - (im.x + im.w / 2);
      const dy = pt[1] - (im.y + im.h / 2);
      const lx = dx * Math.cos(rad) + dy * Math.sin(rad);
      const ly = -dx * Math.sin(rad) + dy * Math.cos(rad);
      return Math.abs(lx) <= im.w / 2 && Math.abs(ly) <= im.h / 2;
    }

    function imageAt(pt) {
      const list = imgs();
      for (let i = list.length - 1; i >= 0; i--) if (hitImage(list[i], pt)) return list[i];
      return null;
    }

    /* -- Dragging: move (finger on the photo), resize (corner), turn (top handle) -- */

    function beginDrag(e, im, mode) {
      imgDrag = {
        id: e.pointerId, mode, im,
        touch: e.pointerType === 'touch',
        pt0: pointFrom(e),
        screen0: [e.clientX, e.clientY],
        start: { x: im.x, y: im.y, w: im.w, h: im.h, r: im.r || 0 },
        moved: false
      };
    }

    // Finger down on a photo with "Déplacer"
    function startMove(e, im) {
      const now = performance.now();
      try { live.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const double = lastTap && lastTap.id === im.id && now - lastTap.t < DOUBLE_TAP_MS;
      selectImage(im.id);
      if (double) {                  // double tap: as wide as the page
        lastTap = null;
        fitPageWidth(im);
        return;
      }
      lastTap = { id: im.id, t: now };
      beginDrag(e, im, 'move');
    }

    function dragImage(e) {
      const d = imgDrag;
      if (!d.moved) {
        // A tiny shake is not a move (a tap only selects)
        if (dist(d.screen0, [e.clientX, e.clientY]) < 3) return;
        d.moved = true;
        remember();                  // ↶ will bring back the photo as it was
        selEl.classList.add('is-dragging');
      }
      const pt = pointFrom(e);
      if (d.mode === 'move') moveImage(d, pt);
      else if (d.mode === 'resize') resizeImage(d, pt);
      else rotateImage(d, pt);
      scheduleImg();
    }

    // Move: the photo follows the finger; its middle stays on the page
    function moveImage(d, pt) {
      const im = d.im;
      const cx = clamp(d.start.x + im.w / 2 + pt[0] - d.pt0[0], 0, W);
      const cy = clamp(d.start.y + im.h / 2 + pt[1] - d.pt0[1], 0, scrollH());
      im.x = round1(cx - im.w / 2);
      im.y = round1(cy - im.h / 2);
    }

    /* Resize from a corner, keeping the shape (no stretching).
       The OPPOSITE corner (A) does not move. Everything is computed in the
       photo's own turned frame, so it works when the photo is turned too:
         1. A = opposite corner, turned like the photo, on the board
         2. finger − A, turned back → how far along the diagonal it is (t)
         3. new size = old size × t, new middle = A + half the new diagonal */
    function resizeImage(d, pt) {
      const st = d.start;
      const im = d.im;
      const rad = st.r * Math.PI / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const turn = (lx, ly) => [lx * cos - ly * sin, lx * sin + ly * cos];   // photo frame → board
      const c = [st.x + st.w / 2, st.y + st.h / 2];
      const oa = turn(-d.sx * st.w / 2, -d.sy * st.h / 2);
      const A = [c[0] + oa[0], c[1] + oa[1]];
      const dx = pt[0] - A[0];
      const dy = pt[1] - A[1];
      const ux = dx * cos + dy * sin;                                        // board → photo frame
      const uy = -dx * sin + dy * cos;
      const t = (ux * d.sx * st.w + uy * d.sy * st.h) / (st.w * st.w + st.h * st.h);
      const w = clamp(st.w * t, IMG_MIN, W);
      const h = w * st.h / st.w;
      const half = turn(d.sx * w / 2, d.sy * h / 2);
      im.w = round1(w);
      im.h = round1(h);
      im.x = round1(A[0] + half[0] - w / 2);
      im.y = round1(A[1] + half[1] - h / 2);
    }

    // Turn: the angle between the middle of the photo and the finger.
    // Close to 0 / 90 / 180 / 270° = exactly that (small vibration).
    function rotateImage(d, pt) {
      const im = d.im;
      const c = [im.x + im.w / 2, im.y + im.h / 2];
      const ang = Math.atan2(pt[1] - c[1], pt[0] - c[0]) * 180 / Math.PI;
      let r = normAngle(d.start.r + ang - d.ang0);
      let snapped = false;
      [0, 90, 180, 270, 360].forEach((m) => {
        if (!snapped && Math.abs(r - m) <= ROT_SNAP) { r = m % 360; snapped = true; }
      });
      if (snapped && !d.snapped && navigator.vibrate) { try { navigator.vibrate(8); } catch (err) { /* ignore */ } }
      d.snapped = snapped;
      im.r = r;
    }

    // While dragging: update the screen at most once per frame (60 fps)
    function scheduleImg() {
      if (imgFrame) return;
      imgFrame = requestAnimationFrame(() => {
        imgFrame = 0;
        if (!imgDrag) return;
        const el = imgEls.get(imgDrag.im.id);
        if (el) placeImgEl(el, imgDrag.im);
        placeSel();
      });
    }

    function endImageDrag() {
      const d = imgDrag;
      imgDrag = null;
      if (imgFrame) { cancelAnimationFrame(imgFrame); imgFrame = 0; }
      selEl.classList.remove('is-dragging');
      const el = imgEls.get(d.im.id);
      if (el) placeImgEl(el, d.im);
      placeSel();
      if (d.moved) changed();        // saved once, at the end
    }

    // A stylus came while a finger was moving a photo: the finger was her hand.
    // The photo goes back where it was and the ↶ copy made when it started is forgotten.
    function cancelImageDrag() {
      const d = imgDrag;
      if (!d) return;
      if (d.moved) {
        Object.assign(d.im, { x: d.start.x, y: d.start.y, w: d.start.w, h: d.start.h, r: d.start.r });
        undoStack.pop();
        d.moved = false;             // nothing changed: nothing to save
      }
      if (d.mode === 'move') blocked.add(d.id);   // that finger is ignored until it lifts
      endImageDrag();
    }

    // Double tap: the photo takes the whole width of the page (straight again)
    function fitPageWidth(im) {
      remember();
      const cy = im.y + im.h / 2;
      im.h = round1(im.h * W / im.w);
      im.w = W;
      im.x = 0;
      im.r = 0;
      im.y = round1(Math.max(0, cy - im.h / 2));
      renderImages();
      changed();
    }

    // Palm rejection for the frame (same rules as the canvas, see part 7):
    // a touch is ignored when a stylus was seen, when it is a big touch (palm)
    // in one-touch mode, or when 2 fingers are already deciding / zooming.
    let barBlocked = false;                  // the last press on the small bar was a rejected touch
    const touchRejected = (e) => e.pointerType === 'touch'
      && (penSeen || (!tools.multi && isPalm(e)) || !!pending || !!gesture);

    // Corner / turn handles of the frame
    selEl.addEventListener('pointerdown', (e) => {
      // The small bar: remember if this press must be ignored (its click is checked in part 8)
      if (e.target.closest('[data-sel-menu]')) {
        barBlocked = touchRejected(e);
        if (barBlocked) e.preventDefault();
        return;
      }
      const handle = e.target.closest('[data-h]');
      const im = selectedImage();
      if (!handle || !im || imgDrag) return;
      e.preventDefault();
      if (touchRejected(e)) { e.stopPropagation(); return; }
      e.stopPropagation();
      ensureFresh();
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const corner = { nw: [-1, -1], ne: [1, -1], se: [1, 1], sw: [-1, 1] }[handle.dataset.h];
      beginDrag(e, im, corner ? 'resize' : 'rotate');
      if (corner) {
        imgDrag.sx = corner[0];
        imgDrag.sy = corner[1];
      } else {
        const p = imgDrag.pt0;
        imgDrag.ang0 = Math.atan2(p[1] - (im.y + im.h / 2), p[0] - (im.x + im.w / 2)) * 180 / Math.PI;
      }
    });
    selEl.addEventListener('pointermove', (e) => {
      if (!imgDrag || e.pointerId !== imgDrag.id) return;
      e.preventDefault();
      dragImage(e);
    });
    ['pointerup', 'pointercancel'].forEach((type) => selEl.addEventListener(type, (e) => {
      if (imgDrag && e.pointerId === imgDrag.id) endImageDrag();
    }));
    // (for js/cloud.js: the board is "busy" while a handle is being dragged)
    ['pointerdown', 'pointerup', 'pointercancel'].forEach((type) => selEl.addEventListener(type, updateBusy));

    /* -- Small bar: premier plan, arrière-plan, dupliquer, supprimer -- */
    function imageAction(act) {
      const im = selectedImage();
      if (!im || imgDrag) return;
      const list = imgs();
      const i = list.indexOf(im);
      if (act === 'del') { deleteImage(im); return; }
      if (act === 'front' || act === 'back') {
        if ((act === 'front' && i === list.length - 1) || (act === 'back' && i === 0)) return;   // already there
        remember();
        list.splice(i, 1);
        if (act === 'front') list.push(im); else list.unshift(im);
      } else if (act === 'dup') {
        if (list.length >= IMG_MAX_PER_PAGE) {
          if (BM.toast) BM.toast('Trop d’images sur cette page.');
          return;
        }
        remember();
        const copy = Object.assign({}, im, { id: newImgId() });
        copy.x = round1(clamp(im.x + 30, -im.w / 2, W - im.w / 2));
        copy.y = round1(clamp(im.y + 30, -im.h / 2, scrollH() - im.h / 2));
        list.push(copy);
        selId = copy.id;
      } else {
        return;
      }
      renderImages();
      changed();
    }

    /* Delete a photo. Its FILE stays until the message closes without
       "Annuler" (then also gone from ↶ / ↷, and deleted if no other copy
       of the photo uses it). */
    function deleteImage(im) {
      const p = page();
      const list = imgs();
      const idx = list.indexOf(im);
      if (idx < 0) return;
      const owner = data;
      remember();
      list.splice(idx, 1);
      deselectImage();
      renderImages();
      changed();
      limboImgs.add(im);
      if (!BM.toast) { limboImgs.delete(im); forgetImage(im); return; }
      BM.toast('Image supprimée.', {
        action: 'Annuler',
        onAction: () => {
          if (data !== owner || !data.pages.includes(p)) return;      // another note / page gone
          const l = p.images || (p.images = []);
          if (l.some((x) => x.id === im.id)) return;                 // already back (with ↶)
          l.splice(Math.min(idx, l.length), 0, im);                   // back at the same place
          if (page() === p) {
            renderImages();
            if (tools.tool === 'move') selectImage(im.id);
          }
          changed();
        },
        onClose: (undone) => {
          limboImgs.delete(im);
          // (page closing / hidden: the note may not be saved yet, an orphan file is harmless)
          if (!undone && document.visibilityState !== 'hidden') forgetImage(im);
        }
      });
    }

    // Gone for good: out of ↶ / ↷, then its file if nothing else uses it
    function forgetImage(im) {
      // A copy of this photo (same id or same file) is still on a page, or on a
      // page waiting for "Annuler": it is NOT gone, keep ↶ / ↷ and the file.
      const holds = (list) => (list || []).some((x) => x.id === im.id || x.f === im.f);
      if (data.pages.some((p) => holds(p.images)) || [...limboPages].some((p) => holds(p.images))) return;
      [undoStack, redoStack].forEach((stack) => stack.forEach((snap) => {
        if (snap.images) snap.images = snap.images.filter((x) => x.id !== im.id);
      }));
      dropFiles([im]);
    }

    // Is this file still used (a page, ↶ / ↷, or something "Annuler" can bring back)?
    function fileInUse(f) {
      const uses = (list) => (list || []).some((x) => x.f === f);
      return data.pages.some((p) => uses(p.images))
        || undoStack.some((snap) => uses(snap.images))
        || redoStack.some((snap) => uses(snap.images))
        || [...limboPages].some((p) => uses(p.images))
        || [...limboImgs].some((x) => x.f === f);
    }

    // Delete the files of these photos, when nothing uses them any more
    function dropFiles(list) {
      if (!BM.noteImages) return;
      const files = new Set((list || []).map((im) => im.f));
      files.forEach((f) => {
        if (fileInUse(f)) return;
        added.delete(f);
        BM.noteImages.remove(f);
      });
    }

    /* Photos added during this visit, then removed with ↶ (and ↶ / ↷ were
       forgotten: page change, other note): nothing uses their file, delete it.
       Only files the board added itself are checked (never the photos of "Écrire"). */
    function sweepAdded() {
      if (!BM.noteImages) return;
      [...added].forEach((f) => {
        if (fileInUse(f)) return;
        added.delete(f);
        BM.noteImages.remove(f);
      });
    }

    /* -- Adding photos -- */

    // The part of the page she sees right now (board units)
    function visibleArea() {
      if (!rect || !rect.width) return { x0: 0, y0: 0, x1: W, y1: Math.min(pageH(), H) };
      const k = s * view.z;
      const x0 = clamp(-view.x / k, 0, W);
      const y0 = clamp(-view.y / k, 0, scrollH());
      const x1 = clamp((rect.width - view.x) / k, x0 + 1, W);
      const y1 = clamp((rect.height - view.y) / k, y0 + 1, scrollH());
      return { x0, y0, x1, y1 };
    }

    // A new photo in the middle of what she sees (n = how many before it: small steps)
    function placeNewImage(target, res, n) {
      // The page may have filled up while the photos were being saved: skip and delete the file
      if ((target.images || []).length >= IMG_MAX_PER_PAGE) {
        BM.noteImages.remove(res.id);
        if (BM.toast) BM.toast('Trop d’images sur cette page.');
        return false;
      }
      const v = visibleArea();
      const ratio = res.h > 0 && res.w > 0 ? res.h / res.w : 1;
      let w = Math.min(IMG_START, res.w || IMG_START);   // 1 photo pixel = 1 board unit, at most 45 %
      let h = w * ratio;
      const maxH = (v.y1 - v.y0) * 0.8;                  // fits in what she sees
      if (h > maxH) { h = maxH; w = h / ratio; }
      if (w < IMG_MIN) { w = IMG_MIN; h = w * ratio; }
      const cx = (v.x0 + v.x1) / 2 + n * 30;
      const cy = (v.y0 + v.y1) / 2 + n * 30;
      const im = { id: newImgId(), f: res.id, x: round1(cx - w / 2), y: round1(cy - h / 2), w: round1(w), h: round1(h), r: 0 };
      const here = target === page();
      if (here) remember();
      if (!target.images) target.images = [];
      target.images.push(im);
      added.add(res.id);
      if (here) {
        if (tools.tool !== 'move') { useTool('move'); saveTools(); }
        renderImages();
        selectImage(im.id);
      }
      changed();
      return true;
    }

    // File[] → photos on the current page (saved one after the other)
    function addImages(files) {
      const list = Array.from(files || []);
      if (!list.length || !BM.noteImages) return Promise.resolve();
      if (!noteKey) {
        if (BM.toast) BM.toast('Ouvre une note pour ajouter une image.');
        return Promise.resolve();
      }
      const key = noteKey;
      let target = page();
      const room = IMG_MAX_PER_PAGE - imgs().length;
      if (list.length > room && BM.toast) BM.toast('Trop d’images sur cette page.');
      let n = 0;
      return list.slice(0, Math.max(0, room)).reduce((chain, file) => chain.then(() =>
        BM.noteImages.add(key, file).then((res) => {
          // She left this note meanwhile: the file is not used, delete it
          if (key !== noteKey) { BM.noteImages.remove(res.id); return; }
          if (!data.pages.includes(target)) target = page();   // the page was deleted / reloaded
          if (placeNewImage(target, res, n)) n++;
        }).catch(() => { /* BM.noteImages already showed a message */ })
      ), Promise.resolve());
    }

    // Paste a picture (Ctrl+V / long press → Coller) while the board is on screen
    document.addEventListener('paste', (e) => {
      if (!boardVisible() || !noteKey || !BM.noteImages) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      if (document.querySelector('dialog[open]')) return;
      const files = BM.noteImages.fromTransfer(e.clipboardData);
      if (!files.length) return;
      e.preventDefault();
      addImages(files);
    });

    // Drag a picture from the computer onto the board
    const hasFiles = (dt) => !!dt && Array.from(dt.types || []).includes('Files');
    root.addEventListener('dragover', (e) => {
      if (OVERLAY || !hasFiles(e.dataTransfer)) return;   // (the ink layer has no photos: the text takes them)
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      root.classList.add('is-dropping');
    });
    root.addEventListener('dragleave', (e) => {
      if (!root.contains(e.relatedTarget)) root.classList.remove('is-dropping');
    });
    root.addEventListener('drop', (e) => {
      root.classList.remove('is-dropping');
      if (OVERLAY || !hasFiles(e.dataTransfer)) return;
      e.preventDefault();                // never let the browser open the file instead
      const files = BM.noteImages ? BM.noteImages.fromTransfer(e.dataTransfer) : [];
      if (files.length) addImages(files);
      else if (BM.toast) BM.toast('Seules les images (photo, capture) peuvent aller sur le tableau.');
    });

    /* -- For js/revision.js -- */

    // The note the photos belong to ("test:ID", "fiche:ID", "note:ID")
    function setNoteKey(key) {
      noteKey = key || null;
      askedFor.clear();
      if (!noteKey || !BM.noteImages) { renderImages(); return Promise.resolve(); }
      const k = noteKey;
      return BM.noteImages.load(k).then(() => { if (k === noteKey) renderImages(); });
    }

    // Leaving the note: no selection, no <img> left, ↶ / ↷ forgotten
    // (photos only kept by ↶ / ↷ have their file deleted).
    // The URLs themselves are freed by BM.noteImages.release() (js/revision.js).
    function release() {
      if (imgDrag) endImageDrag();
      deselectImage();
      undoStack = [];
      redoStack = [];
      sweepAdded();
      imgLayer.textContent = '';
      imgEls.clear();
      askedFor.clear();
      noteKey = null;
      updateBar();
    }

    // One finger on an empty spot with "Déplacer": move the board (zoomed / tall page)
    function panWith(d, e) {
      if (!d.pan) d.pan = { cx: e.clientX, cy: e.clientY, x: view.x, y: view.y };
      view.x = d.pan.x + (e.clientX - d.pan.cx);
      view.y = d.pan.y + (e.clientY - d.pan.cy);
      showView();
    }


    /* ---------- 9. LOAD / READ ---------- */
    function load(saved) {
      const pages = saved && Array.isArray(saved.pages) && saved.pages.length ? saved.pages : [{ strokes: [] }];
      // Another note (or a newer copy from her account): forget the old one first.
      // (sweepAdded runs BEFORE data changes: files still in the old note are kept)
      undoStack = [];
      redoStack = [];
      sweepAdded();
      added.clear();
      selId = null;
      data = {
        // A new note starts with the last "Fond" she chose; a saved one keeps its own
        bg: saved && okBg(saved.bg) ? saved.bg : (saved ? 'grid' : tools.lastBg),
        paper: saved && okPaper(saved.paper) ? saved.paper : (saved ? 'auto' : tools.lastPaper),
        pages: (OVERLAY ? pages.slice(0, 1) : pages).map((p) => {
          p = p && typeof p === 'object' ? p : {};
          const page = { strokes: Array.isArray(p.strokes) ? p.strokes : [], images: cleanImages(p.images) };
          // A taller page (written in full screen, tablet upright) keeps its height
          if (Number(p.h) > H && Number(p.h) <= MAX_H) page.h = Number(p.h);
          return page;
        })
      };
      shownPaper = null;                                   // read the ink colors of this paper again
      view = { z: 1, x: 0, y: 0 };                         // a new test opens at 100 %
      goToPage(0);
      readPalette();
      resize();
    }

    /* Overlay ("Dessiner" in Écrire): on = the pen draws on the notes,
       off = the drawings stay visible but every touch goes to the text. */
    function setActive(on) {
      root.classList.toggle('is-drawing', !!on);
      barEl.hidden = !on;
      if (!on) {
        // whatever was being drawn is kept, nothing stays "half pressed"
        [...drawing.keys()].forEach((pid) => endStroke({ pointerId: pid, pointerType: kinds.get(pid) || 'pen', stale: true }));
        setPopOpen(false);
        if (cursorPt) setCursor(null);
      } else {
        ensureFresh();
      }
    }

    // The lowest point of the drawings (board units): the notes page grows to show it
    function inkBottom() {
      let b = 0;
      data.pages.forEach((p) => p.strokes.forEach((st) => st.pts.forEach((q) => { if (q[1] > b) b = q[1]; })));
      return b;
    }

    function getData() {
      return data;
    }

    function isEmpty() {
      return data.pages.every((p) => !p.strokes.length && !(p.images && p.images.length));
    }

    updateBar();
    if (OVERLAY) setActive(false);

    return {
      load,
      getData,
      isEmpty,
      resize,
      ensureFresh,
      setActive,
      isActive: () => root.classList.contains('is-drawing'),
      inkBottom,
      scale: () => s,
      setNoteKey,
      addImages,
      release,
      isFocus: () => root.classList.contains('is-focus'),
      exitFocus: () => setFocus(false)
    };
  };
})();
