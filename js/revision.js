/* =============================================================
   BRIG MAËLLE · "Révision" page script
   1. Setup (data, helpers)
   2. The "items" of a branch: her tests (from the Agenda) + Liam's sheets
   3. View 1: branches + the panel with the cards
   4. View 2: one test, with 3 tabs
   5. Tab 1: Liam's revision (block by block)
   6. Tab 2: her notes (typed or handwritten), saved automatically
   7. Tab 3: documents and photos
   8. Navigation (the address #branche-ID / #test-ID / #fiche-ID)

   Where things come from:
   - branches + tests → js/data.js (made in "Notes et moyennes" and "Agenda")
   - Liam's sheets    → js/revisions.js
   - notes + photos   → js/notes-db.js (IndexedDB, on her device)
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const D = BM.data;
  const NDB = BM.notesDB;
  if (!D || !NDB) return;

  /* ---------- 1. SETUP ---------- */
  let data = D.load();
  let lastBranchId = null;     // last branch opened (for the "back" button)
  let currentItem = null;      // the test / sheet on screen
  let summary = {};            // which tests have notes / files (for the cards)
  const sheets = Array.isArray(BM.revisions) ? BM.revisions : [];

  const $ = (selector) => document.querySelector(selector);
  const hubView = $('[data-view="hub"]');
  const itemView = $('[data-view="item"]');
  const panel = $('[data-panel]');
  const escapeHtml = D.escapeHtml;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollMode = reduceMotion ? 'auto' : 'smooth';

  // Text of a sheet: escape it, then **bold** and ==highlight==
  function rich(text) {
    return escapeHtml(text || '')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/==(.+?)==/g, '<mark>$1</mark>');
  }

  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  function formatDate(date, long) {
    return date.toLocaleDateString('fr-CH', long
      ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
      : { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function datePill(text) {
    const date = D.parseDay(text);
    if (!date) return '';
    const rel = D.relativeDay(date);
    return `<span class="pill pill--${rel.state}">${icon('calendar')}${formatDate(date, false)} · ${rel.text}</span>`;
  }


  /* ---------- 2. ITEMS OF A BRANCH ----------
     "Français", "francais" and " FRANÇAIS " all become "francais". */
  function normalize(name) {
    return String(name || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  const findBranch = (id) => data.branches.find((b) => b.id === id) || null;

  /* Liam's sheet for one of her tests.
     Same branch (by name) AND one of these is the same:
       - sheet "test"  = test title   (best: write the title of her test)
       - sheet "title" = test title
       - sheet "date"  = test date */
  function sheetForTest(test) {
    const branch = findBranch(test.branchId);
    if (!branch) return null;
    const key = normalize(branch.name);
    const title = normalize(test.title);
    const mine = sheets.filter((s) => normalize(s.branch) === key);
    return mine.find((s) => normalize(s.test) === title)
      || mine.find((s) => normalize(s.title) === title)
      || mine.find((s) => s.date && s.date === test.date)
      || null;
  }

  /* Everything to revise in one branch, soonest first:
     - her tests marked "Mettre dans Révision"
     - Liam's sheets that are not linked to one of her tests */
  function itemsOf(branch) {
    const tests = data.tests.filter((t) => t.branchId === branch.id && t.inRevision !== false);
    const items = tests.map((t) => ({ kind: 'test', key: `test:${t.id}`, id: t.id, test: t, sheet: sheetForTest(t), branch }));
    const linked = items.map((i) => i.sheet).filter(Boolean);
    const branchKey = normalize(branch.name);
    sheets
      .filter((s) => normalize(s.branch) === branchKey && !linked.includes(s))
      .forEach((s) => items.push({ kind: 'fiche', key: `fiche:${s.id}`, id: s.id, test: null, sheet: s, branch }));
    const dateOf = (i) => (i.test ? i.test.date : i.sheet.date) || '9999';
    return items.sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
  }

  function findItem(kind, id) {
    if (kind === 'test') {
      const t = data.tests.find((x) => x.id === id);
      if (!t) return null;
      return { kind, key: `test:${t.id}`, id, test: t, sheet: sheetForTest(t), branch: findBranch(t.branchId) };
    }
    const s = sheets.find((x) => x.id === id);
    if (!s) return null;
    const branch = data.branches.find((b) => normalize(b.name) === normalize(s.branch)) || null;
    return { kind, key: `fiche:${s.id}`, id, test: null, sheet: s, branch };
  }

  const itemTitle = (item) => (item.test ? item.test.title : item.sheet.title);
  const itemDate = (item) => (item.test ? item.test.date : item.sheet.date);
  const itemDesc = (item) => (item.test ? item.test.description : item.sheet.description);


  /* ---------- 3. VIEW 1: BRANCHES + PANEL ---------- */
  /* Branch cards: a colored square with the first letter + the name.
     Only branches that have tests show more: a number bubble and
     "Test dans 4 jours". Empty branches stay quiet. */
  function renderBranches(activeId) {
    const total = data.branches.length;
    $('[data-count]').textContent = total ? `(${total})` : '';
    $('[data-branches-empty]').hidden = total > 0;
    const today = D.dayKey(new Date());

    $('[data-branches]').innerHTML = data.branches.map((b) => {
      const items = itemsOf(b);
      const active = b.id === activeId;
      // The next dated item (today or later) of this branch
      const next = items.map(itemDate).filter((d) => d && d >= today).sort()[0];
      const info = next
        ? `Test ${D.relativeDay(D.parseDay(next)).text}`
        : items.length ? `${items.length} test${items.length > 1 ? 's' : ''}` : '';
      const letter = escapeHtml(b.name.trim().charAt(0).toUpperCase());
      return `
        <li>
          <button class="rev-branch ${active ? 'is-active' : ''} ${items.length ? 'has-items' : ''}" type="button" style="--hue: ${b.hue}"
                  data-branch="${escapeHtml(b.id)}" aria-pressed="${active}" aria-controls="panel-title"
                  aria-label="${escapeHtml(b.name)}${items.length ? `, ${items.length} test${items.length > 1 ? 's' : ''}` : ''}">
            <span class="rev-branch__tile" aria-hidden="true">${letter}</span>
            <span class="rev-branch__text">
              <span class="rev-branch__name">${escapeHtml(b.name)}</span>
              ${info ? `<span class="rev-branch__info">${info}</span>` : ''}
            </span>
            ${items.length ? `<span class="rev-branch__badge" aria-hidden="true">${items.length}</span>` : ''}
          </button>
        </li>`;
    }).join('');
  }

  function itemCard(item) {
    const ready = !!item.sheet;
    const sum = summary[item.key] || {};
    const desc = itemDesc(item);
    return `
      <li>
        <button class="fiche-card" type="button" data-open="${item.kind}-${escapeHtml(item.id)}">
          <span class="fiche-card__icon">${icon(item.kind === 'test' ? 'flag' : 'file')}</span>
          <span class="fiche-card__body">
            <span class="fiche-card__title">${escapeHtml(itemTitle(item))}</span>
            ${desc ? `<span class="fiche-card__desc">${escapeHtml(desc)}</span>` : ''}
            <span class="fiche-card__meta">
              ${datePill(itemDate(item))}
              ${ready
                ? `<span class="pill pill--ready">${icon('check')}Révision de Liam</span>`
                : `<span class="pill pill--wait">${icon('lock')}Liam prépare…</span>`}
              ${sum.notes ? `<span class="pill pill--plain">${icon('pen')}Notes</span>` : ''}
              ${sum.files ? `<span class="pill pill--plain">${icon('clip')}${sum.files}</span>` : ''}
            </span>
          </span>
          ${icon('chev-right')}
        </button>
      </li>`;
  }

  // Open (or close, with null) the panel on top
  function renderPanel(branch) {
    if (!branch) {
      panel.hidden = true;
      return;
    }
    const list = itemsOf(branch);
    panel.hidden = false;
    panel.style.setProperty('--hue', branch.hue);
    $('[data-panel-title]').textContent = branch.name;
    $('[data-panel-tile]').textContent = branch.name.trim().charAt(0).toUpperCase();
    $('[data-fiches]').innerHTML = list.map(itemCard).join('');
    $('[data-fiches-empty]').hidden = list.length > 0;
    // "Add a test" opens the Agenda form with this branch already chosen
    $('[data-add-test]').href = `agenda.html#nouveau-${branch.id}`;
  }

  /* "Prochains tests": every coming test (in Révision) of every branch,
     soonest first, as big cards in a row she can swipe. */
  function renderUpcoming() {
    const today = D.dayKey(new Date());
    const list = data.tests
      .filter((t) => t.inRevision !== false && t.date >= today && findBranch(t.branchId))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 10);
    $('[data-upcoming]').hidden = !list.length;
    $('[data-upcoming-row]').innerHTML = list.map((t) => {
      const b = findBranch(t.branchId);
      const date = D.parseDay(t.date);
      const rel = D.relativeDay(date);
      const ready = !!sheetForTest(t);
      return `
        <li>
          <button class="up-card ${rel.state === 'soon' ? 'is-soon' : ''}" type="button" style="--hue: ${b.hue}" data-open="test-${escapeHtml(t.id)}">
            <span class="up-card__top">
              <span class="up-card__date"><b>${date.getDate()}</b>${date.toLocaleDateString('fr-CH', { month: 'short' }).replace('.', '')}</span>
              <span class="up-card__when">${rel.text}</span>
            </span>
            <span class="up-card__branch">${escapeHtml(b.name)}</span>
            <span class="up-card__title">${escapeHtml(t.title)}</span>
            <span class="up-card__foot">${ready ? `${icon('check')}Révision de Liam prête` : `${icon('lock')}Liam prépare…`}</span>
          </button>
        </li>`;
    }).join('');
  }

  function showHub(branchId) {
    const branch = findBranch(branchId);
    if (branch) lastBranchId = branch.id;
    leaveItem();
    itemView.hidden = true;
    hubView.hidden = false;
    renderUpcoming();
    renderBranches(branch ? branch.id : null);
    renderPanel(branch);
    document.title = (branch ? `${branch.name} · ` : '') + 'Révision · Brig Maëlle';

    // Then, quietly, add the "Notes" / "📎" badges on the cards
    NDB.summary().then((s) => {
      summary = s;
      if (!panel.hidden && hubView.hidden === false) renderPanel(findBranch(branchId));
    });
  }


  /* ---------- 4. VIEW 2: ONE TEST, 3 TABS ---------- */
  const TABS = ['liam', 'notes', 'docs'];

  function selectTab(name, focus) {
    TABS.forEach((t) => {
      const tab = $(`[data-tab="${t}"]`);
      const on = t === name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      $(`[data-pane="${t}"]`).hidden = !on;
    });
    if (focus) $(`[data-tab="${name}"]`).focus();
    if (name === 'notes' && board) board.resize();   // the board needs its size
    try { sessionStorage.setItem('bm-rev-tab', name); } catch (e) { /* ignore */ }
  }

  function showItem(item) {
    leaveItem();
    currentItem = item;
    const branch = item.branch;
    hubView.hidden = true;
    itemView.hidden = false;
    itemView.style.setProperty('--hue', branch ? branch.hue : 334);

    // Back button: to the branch, else the last branch opened, else the hub
    const backTo = branch || findBranch(lastBranchId);
    $('[data-back]').dataset.backBranch = backTo ? backTo.id : '';
    $('[data-back-label]').textContent = backTo ? backTo.name : 'Révision';

    // Link to this test in the Agenda (only for her tests)
    const edit = $('[data-edit-agenda]');
    edit.hidden = item.kind !== 'test';
    if (item.kind === 'test') edit.href = `agenda.html#test-${item.id}`;

    // Header
    $('[data-item-branch]').innerHTML = branch
      ? `${markSvg}<span>${escapeHtml(branch.name)}</span>`
      : `${icon('file')}<span>Fiche</span>`;
    $('[data-item-title]').textContent = itemTitle(item);
    const desc = $('[data-item-desc]');
    desc.textContent = itemDesc(item) || '';
    desc.hidden = !itemDesc(item);

    const date = D.parseDay(itemDate(item));
    $('[data-item-date]').innerHTML = date
      ? `${formatDate(date, true)} <span class="pill pill--${D.relativeDay(date).state}">${D.relativeDay(date).text}</span>`
      : '<span class="faint">Pas de date</span>';
    $('[data-item-liam]').innerHTML = item.sheet
      ? `<span class="pill pill--ready">${icon('check')}Prête</span>`
      : '<span class="faint">En préparation</span>';

    renderLiam(item.sheet);
    loadNotes(item);
    loadDocs(item);

    // First tab: Liam's revision if it's ready, else her notes
    let tab = item.sheet ? 'liam' : 'notes';
    try {
      const saved = sessionStorage.getItem('bm-rev-tab');
      if (saved && TABS.includes(saved) && (saved !== 'liam' || item.sheet)) tab = saved;
    } catch (e) { /* ignore */ }
    selectTab(tab, false);

    document.title = `${itemTitle(item)} · Révision · Brig Maëlle`;
  }

  // Leaving a test: save what's waiting, free the photos from memory
  function leaveItem() {
    if (!currentItem) return;
    flushSave();
    if (board && board.isFocus()) board.exitFocus();
    if (nbIsFocus()) nbSetFocus(false);
    docUrls.forEach((u) => URL.revokeObjectURL(u));
    docUrls = [];
    currentItem = null;
  }

  // Tabs: click + arrow keys (← →)
  document.querySelector('.tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const now = TABS.findIndex((t) => $(`[data-tab="${t}"]`).getAttribute('aria-selected') === 'true');
    const next = (now + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
    selectTab(TABS[next], true);
  });


  /* ---------- 5. TAB 1: LIAM'S REVISION ---------- */
  const BOXES = {
    definition: { label: 'Définition', icon: 'info', hue: 215 },
    remember:   { label: 'À retenir', icon: 'star', hue: 340 },
    example:    { label: 'Exemple', icon: 'pencil', hue: 150 },
    warning:    { label: 'Attention', icon: 'alert', hue: 25 },
    tip:        { label: 'Astuce', icon: 'bulb', hue: 45 },
    vocab:      { label: 'Vocabulaire', icon: 'lang', hue: 190 },
    question:   { label: 'Teste-toi', icon: 'help', hue: 268 }
  };

  // A line break in the text (\n) starts a new paragraph
  function paragraphs(text) {
    return String(text || '').split('\n').filter((t) => t.trim()).map((t) => `<p>${rich(t)}</p>`).join('');
  }

  function textOrItems(block) {
    if (Array.isArray(block.items) && block.items.length) {
      return `<ul class="b-list">${block.items.map((i) => `<li>${rich(i)}</li>`).join('')}</ul>`;
    }
    return paragraphs(block.text);
  }

  function box(type, inner) {
    const b = BOXES[type];
    return `
      <section class="box box--${type}" style="--box-hue: ${b.hue}">
        <h3 class="box__label">${icon(b.icon)}${b.label}</h3>
        <div class="box__body">${inner}</div>
      </section>`;
  }

  // Draws one block. "n" = number of the part, for headings.
  function blockHtml(block, n) {
    switch (block.type) {
      case 'heading':
        return `<h2 class="b-heading" id="part-${n}"><span class="b-heading__num">${n}</span>${rich(block.text)}</h2>`;
      case 'text':
        return `<div class="b-text">${paragraphs(block.text)}</div>`;
      case 'list':
        return `<ul class="b-list b-list--solo">${(block.items || []).map((i) => `<li>${rich(i)}</li>`).join('')}</ul>`;
      case 'steps':
        return `<ol class="b-steps">${(block.items || []).map((i) => `<li>${rich(i)}</li>`).join('')}</ol>`;
      case 'definition':
        return box('definition', `<p class="box__term">${rich(block.term)}</p>${paragraphs(block.text)}`);
      case 'remember':
      case 'example':
      case 'warning':
      case 'tip':
        return box(block.type, textOrItems(block));
      case 'vocab': {
        const cols = Array.isArray(block.columns) ? block.columns : [];
        const head = cols.length ? `<thead><tr>${cols.map((c) => `<th scope="col">${rich(c)}</th>`).join('')}</tr></thead>` : '';
        const rows = (block.rows || []).map((r) => `<tr>${r.map((cell) => `<td>${rich(cell)}</td>`).join('')}</tr>`).join('');
        return box('vocab', `<div class="table-wrap"><table class="b-table">${head}<tbody>${rows}</tbody></table></div>`);
      }
      case 'question':
        // <details> = a box that opens on click, no JavaScript needed
        return box('question', `
          <p class="box__question">${rich(block.question)}</p>
          <details class="answer">
            <summary><span class="answer__show">Voir la réponse</span><span class="answer__hide">Cacher la réponse</span></summary>
            <div class="answer__text">${paragraphs(block.answer)}</div>
          </details>`);
      default:
        return '';   // unknown type: skip it rather than break the page
    }
  }

  function renderLiam(sheet) {
    $('[data-liam-locked]').hidden = !!sheet;
    $('[data-liam-content]').hidden = !sheet;
    if (!sheet) return;

    let n = 0;
    const headings = [];
    $('[data-blocks]').innerHTML = (sheet.blocks || []).map((block) => {
      if (block.type === 'heading') {
        n += 1;
        headings.push(block.text);
      }
      return blockHtml(block, n);
    }).join('') || '<p class="empty">Cette révision est encore vide.</p>';

    // Sommaire: buttons that scroll to each part
    $('[data-toc]').hidden = headings.length < 2;
    $('[data-toc-list]').innerHTML = headings.map((h, i) =>
      `<li><button class="toc__link" type="button" data-part="${i + 1}"><span class="toc__num">${i + 1}</span>${rich(h)}</button></li>`
    ).join('');
  }


  /* ---------- 6. TAB 2: HER NOTES ----------
     Two ways: "Écrire" (keyboard) or "À la main" (finger / stylus).
     Everything is saved by itself, a moment after she stops. */
  const textEl = $('[data-note-text]');
  const stateEl = $('[data-save-state]');
  let notes = null;            // the notes of the test on screen
  let saveTimer = 0;
  let saveKey = null;          // which test the waiting save belongs to

  // The board is created once, then reused for every test
  const board = BM.createBoard ? BM.createBoard($('[data-board]'), {
    onChange: (boardData) => {
      if (!notes) return;
      notes.board = boardData;
      scheduleSave();
    }
  }) : null;

  function showState(text, state) {
    stateEl.innerHTML = text ? `${state === 'ok' ? icon('check') : ''}${text}` : '';
    stateEl.dataset.state = state || '';
  }

  function setMode(mode) {
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
    document.querySelectorAll('[data-mode-pane]').forEach((p) => { p.hidden = p.dataset.modePane !== mode; });
    if (mode === 'hand' && board) board.resize();
    if (mode === 'type') nbRefresh();
    if (mode !== 'type' && nbIsFocus()) nbSetFocus(false);
    if (notes && notes.mode !== mode) {
      notes.mode = mode;
      scheduleSave();
    }
  }

  function loadNotes(item) {
    notes = null;
    textEl.value = '';
    textEl.disabled = true;
    showState('Chargement…', 'wait');
    const key = item.key;
    NDB.getNotes(key).then((saved) => {
      if (!currentItem || currentItem.key !== key) return;   // she already left
      // Tablet (touch screen) → start "À la main"; computer → "Écrire"
      const touch = window.matchMedia('(pointer: coarse)').matches;
      // Réglages → Révision: "auto" (tablet = by hand), "type" or "hand"
      const pref = BM.settings ? BM.settings.get('notesMode') : 'auto';
      const startMode = pref === 'type' || pref === 'hand' ? pref : (touch ? 'hand' : 'type');
      notes = saved || { text: '', board: null, mode: startMode };
      textEl.value = notes.text || '';
      textEl.disabled = false;
      nbRefresh(true);
      if (board) board.load(notes.board);
      setMode(notes.mode || 'type');
      showState(saved ? 'Enregistré' : '', 'ok');
    }).catch(() => {
      notes = { text: '', board: null, mode: 'type' };
      textEl.disabled = false;
      if (board) board.load(null);
      setMode('type');
      showState('Ce navigateur ne peut pas enregistrer les notes.', 'error');
    });
  }

  function scheduleSave() {
    if (!currentItem) return;
    saveKey = currentItem.key;
    showState('Enregistrement…', 'wait');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 700);
  }

  // Save now (also called when she leaves the test or the page)
  function flushSave() {
    clearTimeout(saveTimer);
    if (!saveKey || !notes) return;
    const key = saveKey;
    saveKey = null;
    NDB.saveNotes(key, { text: notes.text, board: notes.board, mode: notes.mode })
      .then(() => {
        if (currentItem && currentItem.key === key) showState('Enregistré', 'ok');
        summary[key] = Object.assign({}, summary[key], { notes: true });
      })
      .catch(() => showState('Pas enregistré : la mémoire du navigateur est pleine ?', 'error'));
  }

  textEl.addEventListener('input', () => {
    if (!notes) return;
    notes.text = textEl.value;
    scheduleSave();
  });


  /* ---------- 6b. THE NOTEBOOK ("Écrire"): comfort for typing ----------
     Still plain text (saved and synced like before), with helpers:
       - SMART LISTS: "- " → "• ", "1. " → numbers, "[] " → "☐ " (a box to tick).
         Enter continues the list (next number, new empty box); Enter on an
         empty item ends the list. Tab / Shift+Tab = more / less indented.
       - Tap a ☐ to tick it (☑), tap again to untick.
       - "->" becomes "→", "=>" becomes "⇒".
       - Buttons (big, for the tablet): lists, titre, retrait, →, date,
         text size (saved on THIS device), "Agrandir" (full screen).
       - The page grows with the text (no little scroll box), word count below.
     Every change goes through document.execCommand('insertText'): the
     browser's own undo (Ctrl+Z, shake / 3-finger swipe on iPad) still works. */
  const notebook = $('[data-notebook]');
  const countEl = $('[data-nb-count]');
  const NB_KEY = 'bm-notes-type';            // text size, on this device only
  const NB_SIZES = [15, 17, 19, 22, 26];     // px
  const LIST = /^([ \t]*)(• |☐ |☑ |(\d+)[.)] )/;
  let nbSize = window.matchMedia('(pointer: coarse)').matches ? 2 : 1;   // tablet: a bit bigger
  try {
    const s = JSON.parse(localStorage.getItem(NB_KEY));
    if (s && NB_SIZES[s.size] !== undefined) nbSize = s.size;
  } catch (e) { /* ignore */ }

  function applySize() {
    const px = NB_SIZES[nbSize];
    notebook.style.setProperty('--nb-size', `${px}px`);
    notebook.style.setProperty('--nb-line', `${Math.round(px * 1.75)}px`);
    notebook.querySelector('[data-nb="smaller"]').disabled = nbSize === 0;
    notebook.querySelector('[data-nb="bigger"]').disabled = nbSize === NB_SIZES.length - 1;
  }

  // Line helpers: where the line around "pos" starts / ends
  const lineStartAt = (v, pos) => v.lastIndexOf('\n', pos - 1) + 1;
  const lineEndAt = (v, pos) => { const i = v.indexOf('\n', pos); return i < 0 ? v.length : i; };

  // Replace [start, end) with "text", the way typing does (so undo works)
  function replaceRange(start, end, text) {
    textEl.focus();
    textEl.setSelectionRange(start, end);
    let ok = false;
    try { ok = document.execCommand(text ? 'insertText' : 'delete', false, text); } catch (e) { /* old browser */ }
    if (!ok) {
      textEl.setRangeText(text, start, end, 'end');
      textEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // The selected lines (or the line of the cursor): { start, end, lines }
  function selectedLines() {
    const v = textEl.value;
    const start = lineStartAt(v, textEl.selectionStart);
    const end = lineEndAt(v, Math.max(textEl.selectionStart, textEl.selectionEnd - (textEl.selectionEnd > textEl.selectionStart ? 1 : 0)));
    return { start, end, lines: v.slice(start, end).split('\n') };
  }

  // Lists: bullet / number / todo. All lines already that kind = remove it.
  function toggleList(kind) {
    const sel = selectedLines();
    const isKind = (l) => {
      const m = l.match(LIST);
      if (!m) return false;
      return kind === 'number' ? !!m[3] : kind === 'todo' ? (m[2] === '☐ ' || m[2] === '☑ ') : m[2] === '• ';
    };
    const all = sel.lines.every((l) => !l.trim() || isKind(l));
    let n = 0;
    const out = sel.lines.map((l) => {
      const m = l.match(LIST);
      const indent = (m ? m[1] : l.match(/^[ \t]*/)[0]);
      const text = m ? l.slice(m[0].length) : l.slice(indent.length);
      if (all) return indent + text;
      if (!l.trim() && sel.lines.length > 1) return l;   // empty line in a block: stays empty
      n += 1;
      return indent + (kind === 'number' ? `${n}. ` : kind === 'todo' ? '☐ ' : '• ') + text;
    }).join('\n');
    replaceRange(sel.start, sel.end, out);
    if (sel.lines.length > 1) textEl.setSelectionRange(sel.start, sel.start + out.length);
  }

  // More / less indented (4 spaces)
  function indent(more) {
    const sel = selectedLines();
    const out = sel.lines.map((l) => (more ? `    ${l}` : l.replace(/^( {1,4}|\t)/, ''))).join('\n');
    if (out === sel.lines.join('\n')) return;
    const caret = textEl.selectionStart;
    replaceRange(sel.start, sel.end, out);
    if (sel.lines.length > 1) textEl.setSelectionRange(sel.start, sel.start + out.length);
    else {
      const moved = out.length - sel.lines[0].length;
      const p = Math.max(sel.start, caret + moved);
      textEl.setSelectionRange(p, p);
    }
  }

  // Titre: the line in CAPITALS (again = back to normal)
  function toggleTitle() {
    const sel = selectedLines();
    const text = sel.lines.join('\n');
    const upper = text.toLocaleUpperCase('fr');
    const out = text === upper
      ? text.toLocaleLowerCase('fr').replace(/(^|\n)([ \t]*)(\S)/g, (m, a, b, c) => a + b + c.toLocaleUpperCase('fr'))
      : upper;
    replaceRange(sel.start, sel.end, out);
  }

  function insertDate() {
    const d = new Date().toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' });
    replaceRange(textEl.selectionStart, textEl.selectionEnd, `— ${d} —`);
  }

  // Enter inside a list: next item. Enter on an empty item: end of the list.
  textEl.addEventListener('beforeinput', (e) => {
    if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return;
    if (textEl.selectionStart !== textEl.selectionEnd) return;
    const v = textEl.value;
    const pos = textEl.selectionStart;
    const ls = lineStartAt(v, pos);
    const m = v.slice(ls, pos).match(LIST);
    if (!m) return;
    e.preventDefault();
    const rest = v.slice(ls + m[0].length, lineEndAt(v, pos));
    if (!rest.trim() && pos >= ls + m[0].length) {
      // Empty item: indented → one step back; else the list ends
      if (m[1]) replaceRange(ls, ls + m[1].length, m[1].replace(/^( {1,4}|\t)/, ''));
      else replaceRange(ls, ls + m[0].length, '');
      return;
    }
    const next = m[3] ? `${Number(m[3]) + 1}${m[2].trim().slice(-1)} ` : m[2] === '☑ ' ? '☐ ' : m[2];
    replaceRange(pos, pos, `\n${m[1]}${next}`);
  });

  // Shortcuts while typing: "- " → "• ", "[] " → "☐ ", "->" → "→", "=>" → "⇒"
  textEl.addEventListener('input', (e) => {
    nbRefreshSoon();
    if (e.inputType !== 'insertText' || !e.data) return;
    const v = textEl.value;
    const pos = textEl.selectionStart;
    if (pos !== textEl.selectionEnd) return;
    if (e.data === ' ') {
      const ls = lineStartAt(v, pos);
      const before = v.slice(ls, pos);
      let m = before.match(/^([ \t]*)[-*] $/);
      if (m) { replaceRange(ls + m[1].length, pos, '• '); return; }
      m = before.match(/^([ \t]*)\[ ?\] $/);
      if (m) { replaceRange(ls + m[1].length, pos, '☐ '); return; }
      m = before.match(/^([ \t]*)\[[xX]\] $/);
      if (m) { replaceRange(ls + m[1].length, pos, '☑ '); }
    } else if (e.data === '>' && pos >= 2) {
      const two = v.slice(pos - 2, pos);
      if (two === '->') replaceRange(pos - 2, pos, '→');
      else if (two === '=>') replaceRange(pos - 2, pos, '⇒');
    }
  });

  // Tab / Shift+Tab: indent (only on list lines or several lines, so Tab still leaves the field elsewhere)
  textEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    const v = textEl.value;
    const several = v.slice(textEl.selectionStart, textEl.selectionEnd).includes('\n');
    if (!several && !LIST.test(v.slice(lineStartAt(v, textEl.selectionStart)))) return;
    e.preventDefault();
    indent(!e.shiftKey);
  });

  // Tap on ☐ / ☑ (at the start of a line) = tick / untick
  textEl.addEventListener('click', () => {
    if (textEl.selectionStart !== textEl.selectionEnd) return;
    const v = textEl.value;
    const pos = textEl.selectionStart;
    const ls = lineStartAt(v, pos);
    const m = v.slice(ls).match(/^([ \t]*)(☐|☑) /);
    if (!m) return;
    const box = ls + m[1].length;
    if (pos < box || pos > box + 2) return;            // not on the box
    replaceRange(box, box + 1, m[2] === '☐' ? '☑' : '☐');
    const end = lineEndAt(textEl.value, box);
    textEl.setSelectionRange(end, end);                 // cursor at the end of that line
  });

  notebook.querySelector('.notebook__bar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nb]');
    if (!b || textEl.disabled) return;
    const k = b.dataset.nb;
    if (k === 'bullet' || k === 'number' || k === 'todo') toggleList(k);
    else if (k === 'title') toggleTitle();
    else if (k === 'indent') indent(true);
    else if (k === 'outdent') indent(false);
    else if (k === 'arrow') replaceRange(textEl.selectionStart, textEl.selectionEnd, '→ ');
    else if (k === 'date') insertDate();
    else if (k === 'smaller' || k === 'bigger') {
      nbSize = Math.max(0, Math.min(NB_SIZES.length - 1, nbSize + (k === 'bigger' ? 1 : -1)));
      try { localStorage.setItem(NB_KEY, JSON.stringify({ size: nbSize })); } catch (err) { /* ignore */ }
      applySize();
      nbRefresh();
    } else if (k === 'focus') nbSetFocus(!nbIsFocus());
  });
  // The toolbar buttons must not take the focus away from the text (keyboard stays open on the tablet)
  notebook.querySelector('.notebook__bar').addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-nb]') && e.target.closest('[data-nb]').dataset.nb !== 'focus') e.preventDefault();
  });

  // The page grows with the text. Full screen: the text box fills the screen instead.
  function grow() {
    if (nbIsFocus() || !textEl.offsetParent) { textEl.style.height = ''; return; }
    const y = window.scrollY;
    textEl.style.height = 'auto';
    textEl.style.height = `${textEl.scrollHeight + 2}px`;
    if (window.scrollY !== y) window.scrollTo({ top: y, behavior: 'instant' });
  }

  // Word count + ticked boxes
  function count() {
    const v = textEl.value;
    const words = (v.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
    const done = (v.match(/^[ \t]*☑ /gm) || []).length;
    const boxes = done + (v.match(/^[ \t]*☐ /gm) || []).length;
    let t = words ? `${words} mot${words > 1 ? 's' : ''}` : '';
    if (boxes) t += `${t ? ' · ' : ''}${done} / ${boxes} coché${boxes > 1 ? 's' : ''}`;
    countEl.textContent = t;
  }

  let nbFrame = 0;
  function nbRefreshSoon() {
    if (nbFrame) return;
    nbFrame = requestAnimationFrame(() => { nbFrame = 0; grow(); count(); });
  }
  function nbRefresh(top) {
    grow();
    count();
    if (top) textEl.scrollTop = 0;
  }

  function nbIsFocus() {
    return notebook.classList.contains('is-focus');
  }
  function nbSetFocus(on) {
    notebook.classList.toggle('is-focus', on);
    document.body.classList.toggle('board-open', on);
    const b = notebook.querySelector('[data-nb="focus"]');
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Réduire les notes' : 'Agrandir les notes');
    b.title = on ? 'Réduire' : 'Agrandir';
    b.innerHTML = icon(on ? 'shrink' : 'expand');
    grow();
    if (on) textEl.focus({ preventScroll: true });
  }

  applySize();
  window.addEventListener('resize', nbRefreshSoon);

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // Leaving the page or hiding the app: save right away
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });


  /* ---------- 7. TAB 3: DOCUMENTS AND PHOTOS ---------- */
  const docsEl = $('[data-docs]');
  const docInput = $('[data-doc-input]');
  let docs = [];
  let docUrls = [];            // temporary addresses of the pictures (freed when leaving)
  let confirmDocId = null;     // the document waiting for "Supprimer ?"

  function sizeText(bytes) {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
    return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
  }

  function renderDocs() {
    const count = docs.length;
    $('[data-docs-count]').textContent = count ? count : '';
    $('[data-docs-empty]').hidden = count > 0;
    docsEl.innerHTML = docs.map((d) => {
      const isImage = d.type.startsWith('image/');
      const name = escapeHtml(d.name);
      const preview = isImage
        ? `<button class="doc__thumb" type="button" data-doc-view="${d.id}" aria-label="Agrandir ${name}"><img src="${d.url}" alt="" loading="lazy"></button>`
        : `<a class="doc__thumb doc__thumb--file" href="${d.url}" target="_blank" rel="noopener">${icon('file')}<span>PDF</span></a>`;
      const asking = confirmDocId === d.id;
      return `
        <li class="doc">
          ${preview}
          <div class="doc__info">
            <span class="doc__name" title="${name}">${name}</span>
            <span class="doc__meta">${sizeText(d.size)}</span>
          </div>
          ${asking
            ? `<div class="doc__confirm"><span>Supprimer ?</span>
                 <button class="btn btn--ghost btn--sm" type="button" data-doc-cancel>Non</button>
                 <button class="btn btn--danger btn--sm" type="button" data-doc-delete="${d.id}">Oui</button></div>`
            : `<button class="icon-btn doc__del" type="button" data-doc-ask="${d.id}" aria-label="Supprimer ${name}">${icon('trash')}</button>`}
        </li>`;
    }).join('');
  }

  function loadDocs(item) {
    docs = [];
    confirmDocId = null;
    renderDocs();
    const key = item.key;
    NDB.listFiles(key).then((files) => {
      if (!currentItem || currentItem.key !== key) return;
      docs = files.map((f) => {
        const url = URL.createObjectURL(f.blob);
        docUrls.push(url);
        return Object.assign({}, f, { url });
      });
      renderDocs();
    }).catch(() => {});
  }

  /* Big photos (tablet camera: 4000 px!) are made smaller before saving:
     max 2000 px, JPEG. It saves a lot of space and stays readable. */
  function shrinkImage(file) {
    if (!file.type.startsWith('image/') || file.type === 'image/gif' || !window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file).then((img) => {
      const max = 2000;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      return new Promise((resolve) => canvas.toBlob((blob) => {
        if (!blob) { resolve(file); return; }
        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        resolve(new File([blob], name, { type: 'image/jpeg' }));
      }, 'image/jpeg', 0.85));
    }).catch(() => file);
  }

  $('[data-add-doc]').addEventListener('click', () => docInput.click());

  docInput.addEventListener('change', () => {
    const files = Array.from(docInput.files || []);
    docInput.value = '';
    if (!files.length || !currentItem) return;
    const key = currentItem.key;
    BM.toast(files.length > 1 ? `Ajout de ${files.length} documents…` : 'Ajout du document…');
    files.reduce((chain, file) => chain
      .then(() => shrinkImage(file))
      .then((small) => NDB.addFile(key, small))
      .then((record) => {
        if (!currentItem || currentItem.key !== key) return;
        const url = URL.createObjectURL(record.blob);
        docUrls.push(url);
        docs.push(Object.assign({}, record, { url }));
        renderDocs();
      }), Promise.resolve())
      .then(() => {
        BM.toast(files.length > 1 ? 'Documents ajoutés !' : 'Document ajouté !');
        summary[key] = Object.assign({ notes: false }, summary[key], { files: docs.length });
      })
      .catch(() => BM.toast('Impossible d’ajouter : la mémoire du navigateur est pleine ?'));
  });

  docsEl.addEventListener('click', (e) => {
    const ask = e.target.closest('[data-doc-ask]');
    const del = e.target.closest('[data-doc-delete]');
    const view = e.target.closest('[data-doc-view]');
    if (ask) {
      confirmDocId = ask.dataset.docAsk;
      renderDocs();
      docsEl.querySelector('[data-doc-cancel]').focus();
    } else if (e.target.closest('[data-doc-cancel]')) {
      confirmDocId = null;
      renderDocs();
    } else if (del) {
      // It disappears now, but is really deleted only when the message is gone
      // (so "Annuler" can bring it back)
      const id = del.dataset.docDelete;
      const at = docs.findIndex((d) => d.id === id);
      const removed = docs[at];
      const shownFor = currentItem ? currentItem.key : null;
      docs = docs.filter((d) => d.id !== id);
      confirmDocId = null;
      renderDocs();
      BM.toast('Document supprimé.', {
        action: 'Annuler',
        onAction: () => {
          if (removed && currentItem && currentItem.key === shownFor) {   // still on the same test: show it again
            docs.splice(Math.max(0, at), 0, removed);
            renderDocs();
          }
        },
        onClose: (undone) => { if (!undone) NDB.deleteFile(id); }
      });
    } else if (view) {
      openLightbox(view.dataset.docView);
    }
  });

  // Lightbox: a photo in big, with ← → to see the others
  const lightbox = $('[data-lightbox]');
  let lightIndex = 0;

  function images() {
    return docs.filter((d) => d.type.startsWith('image/'));
  }

  function showLight() {
    const list = images();
    const d = list[lightIndex];
    if (!d) return;
    $('[data-lightbox-img]').src = d.url;
    $('[data-lightbox-img]').alt = d.name;
    $('[data-lightbox-caption]').textContent = `${d.name} · ${lightIndex + 1} / ${list.length}`;
    $('[data-lightbox-prev]').hidden = list.length < 2;
    $('[data-lightbox-next]').hidden = list.length < 2;
  }

  function openLightbox(id) {
    lightIndex = Math.max(0, images().findIndex((d) => d.id === id));
    lightbox.hidden = false;
    document.body.classList.add('board-open');
    showLight();
    $('[data-lightbox-close]').focus();
  }

  function closeLightbox() {
    lightbox.hidden = true;
    document.body.classList.remove('board-open');
  }

  function stepLight(delta) {
    const n = images().length;
    lightIndex = (lightIndex + delta + n) % n;
    showLight();
  }

  $('[data-lightbox-close]').addEventListener('click', closeLightbox);
  $('[data-lightbox-prev]').addEventListener('click', () => stepLight(-1));
  $('[data-lightbox-next]').addEventListener('click', () => stepLight(1));
  lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });


  /* ---------- 8. NAVIGATION ----------
     revision.html#branche-ID → the panel of a branch is open
     revision.html#test-ID    → one of her tests is open
     revision.html#fiche-ID   → one of Liam's sheets (without test) is open */
  function go(hash) {
    if (location.hash !== hash) {
      try {
        history.pushState(null, '', location.pathname + location.search + hash);
      } catch (e) {
        location.hash = hash;   // fallback: fires "hashchange" → route()
        return;
      }
    }
    route();
  }

  function route() {
    const hash = decodeURIComponent(location.hash.slice(1));
    const m = /^(test|fiche)-(.+)$/.exec(hash);
    if (m) {
      const item = findItem(m[1], m[2]);
      if (item) {
        showItem(item);
        window.scrollTo({ top: 0, behavior: 'auto' });
        $('[data-item-title]').focus({ preventScroll: true });
        return;
      }
    }
    showHub(hash.startsWith('branche-') ? hash.slice(8) : null);
  }

  document.addEventListener('click', (event) => {
    // Buttons that redraw the page change smoothly (View Transition, js/common.js)
    const smooth = BM.vt && event.target.closest('[data-branch], [data-open], [data-tab], [data-goto-tab], [data-close-panel], [data-back]') ? BM.vt : (fn) => fn();
    smooth(() => {
    const branchBtn = event.target.closest('[data-branch]');
    const openBtn = event.target.closest('[data-open]');
    const tabBtn = event.target.closest('[data-tab]');
    const gotoTab = event.target.closest('[data-goto-tab]');
    const partBtn = event.target.closest('[data-part]');

    if (branchBtn) {
      // Click on the open branch again = close it
      const id = branchBtn.dataset.branch;
      const isOpen = location.hash === `#branche-${id}`;
      go(isOpen ? '' : `#branche-${id}`);
      if (!isOpen) {
        window.scrollTo({ top: 0, behavior: scrollMode });   // the panel is on top
        $('[data-panel-title]').focus({ preventScroll: true });
      }
    } else if (openBtn) {
      go(`#${openBtn.dataset.open}`);
    } else if (tabBtn) {
      selectTab(tabBtn.dataset.tab, false);
    } else if (gotoTab) {
      selectTab(gotoTab.dataset.gotoTab, true);
    } else if (event.target.closest('[data-close-panel]')) {
      go('');
    } else if (event.target.closest('[data-back]')) {
      const id = $('[data-back]').dataset.backBranch;
      go(id ? `#branche-${id}` : '');
    } else if (partBtn) {
      const target = document.getElementById(`part-${partBtn.dataset.part}`);
      if (target) target.scrollIntoView({ behavior: scrollMode, block: 'start' });
    }
    });
  });

  // Escape = close the photo / the big board, else go back one level
  document.addEventListener('keydown', (event) => {
    if (!lightbox.hidden) {
      if (event.key === 'Escape') closeLightbox();
      else if (event.key === 'ArrowRight') stepLight(1);
      else if (event.key === 'ArrowLeft') stepLight(-1);
      return;
    }
    if (event.key !== 'Escape') return;
    if (nbIsFocus()) { nbSetFocus(false); return; }            // big notes → back to normal
    if (event.target === textEl) return;                       // typing: keep the text
    if (board && board.isFocus()) { board.exitFocus(); return; }
    if (!itemView.hidden) $('[data-back]').click();
    else if (!panel.hidden) go('');
  });

  window.addEventListener('popstate', () => BM.vt(route));
  window.addEventListener('hashchange', () => BM.vt(route));

  // Another tab changed the branches or tests: refresh (not while she writes)
  window.addEventListener('storage', (event) => {
    if (event.key !== 'bm-data') return;
    data = D.load();
    if (itemView.hidden) route();
  });

  $('[data-panel-title]').setAttribute('tabindex', '-1');
  $('[data-item-title]').setAttribute('tabindex', '-1');

  route();
})();
