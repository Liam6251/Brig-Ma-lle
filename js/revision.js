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
    if (kind === 'note') {
      const n = findNote(`note:${id}`);
      if (!n) return null;
      const p = placeOf(n);
      return { kind, key: n.key, id, note: n, test: p.test, sheet: null, branch: p.branch };
    }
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

  // (kind "note" = a note of "Mes notes", see part 9)
  const itemTitle = (item) => (item.kind === 'note' ? noteTitle(item.note) : item.test ? item.test.title : item.sheet.title);
  const itemDate = (item) => (item.kind === 'note' ? null : item.test ? item.test.date : item.sheet.date);
  const itemDesc = (item) => (item.kind === 'note' ? '' : item.test ? item.test.description : item.sheet.description);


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
    // Notes of "Mes notes" filed in this test
    const filed = item.kind === 'test' ? lib.filter((n) => n.testId === item.id && !n.unsaved).length : 0;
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
              ${sum.notes || filed ? `<span class="pill pill--plain">${icon('pen')}${filed ? `${filed + (sum.notes ? 1 : 0)} notes` : 'Notes'}</span>` : ''}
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
    // + the notes of "Mes notes" filed in this branch (not in one test)
    const branchNotes = lib.filter((n) => n.branchId === branch.id && !n.testId && !n.unsaved);
    $('[data-fiches]').innerHTML = list.map(itemCard).join('') + branchNotes.map((n) => `
      <li>
        <button class="fiche-card fiche-card--note" type="button" data-open="note-${escapeHtml(noteId(n))}">
          <span class="fiche-card__icon">${icon('pen')}</span>
          <span class="fiche-card__body">
            <span class="fiche-card__title">${escapeHtml(noteTitle(n))}</span>
            <span class="fiche-card__meta"><span class="pill pill--plain">${icon('pen')}Note · ${ago(n.updatedAt)}</span></span>
          </span>
          ${icon('chev-right')}
        </button>
      </li>`).join('');
    $('[data-fiches-empty]').hidden = list.length + branchNotes.length > 0;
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
    setView('hub');
    renderUpcoming();
    renderBranches(branch ? branch.id : null);
    renderPanel(branch);
    document.title = (branch ? `${branch.name} · ` : '') + 'Révision · Brig Maëlle';

    // Then, quietly, add the "Notes" / "📎" badges on the cards
    hubBranchId = branchId;
    NDB.summary().then((s) => {
      if (hubBranchId !== branchId) return;                  // she already opened another branch
      const same = JSON.stringify(s) === JSON.stringify(summary);
      summary = s;
      // Nothing new = no redraw (a redraw restarts the cards' entrance: a small jump)
      if (!same && !panel.hidden && hubView.hidden === false) renderPanel(findBranch(branchId));
    });
  }
  let hubBranchId = null;   // the branch the hub is showing (to ignore a late answer for another one)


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
    if (name === 'notes') {
      if (board) board.resize();   // the board needs its size
      nbRefresh();                 // the typed note grows with its text (it could not while the pane was hidden)
    }
    // Remember the tab of her tests (not of a note of "Mes notes": it has only one)
    if (!currentItem || currentItem.kind !== 'note') {
      try { sessionStorage.setItem('bm-rev-tab', name); } catch (e) { /* ignore */ }
    }
  }

  function showItem(item) {
    leaveItem();
    currentItem = item;
    const branch = item.branch;
    const isNote = item.kind === 'note';
    setView('item');
    itemView.classList.toggle('is-note', isNote);
    itemView.style.setProperty('--hue', branch ? branch.hue : 334);

    // Back button: a note → "Mes notes"; else to the branch, the last branch opened, or the hub
    const backTo = branch || findBranch(lastBranchId);
    $('[data-back]').dataset.backBranch = backTo ? backTo.id : '';
    $('[data-back]').dataset.backNotes = isNote ? '1' : '';
    $('[data-back-label]').textContent = isNote ? 'Mes notes' : backTo ? backTo.name : 'Révision';

    if (isNote) {
      // (a brand new note opened from a test: leaving the test dropped it as "empty")
      if (!findNote(item.key)) lib.unshift(item.note);
      // A note of "Mes notes": its name, its place, "Fini"; only the notes tab
      $('[data-edit-agenda]').hidden = true;
      $('[data-note-head]').hidden = false;
      $('[data-item-branch]').innerHTML = branch ? `${markSvg}<span>${escapeHtml(branch.name)}</span>` : `${icon('pen')}<span>Brouillon</span>`;
      $('[data-item-title]').textContent = itemTitle(item);
      $('[data-item-desc]').hidden = true;
      fillNoteHead(item);
      loadNotes(item);
      renderChips();
      selectTab('notes', false);
      document.title = `${itemTitle(item)} · Mes notes · Brig Maëlle`;
      // A brand new note: ready to write at once (computer: the name first)
      if (item.note.unsaved && !window.matchMedia('(pointer: coarse)').matches) setTimeout(() => nameEl.focus(), 80);
      return;
    }
    $('[data-note-head]').hidden = true;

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
    renderChips();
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
    closeLightbox();   // (the big photo would keep a picture address that is freed just below)
    releaseEditor();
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
  let notes = null;            // the notes on screen (a test's own notes, or a note of "Mes notes")
  let editKey = null;          // their key: "test:ID", "fiche:ID" or "note:ID"
  let saveTimer = 0;
  let saveKey = null;          // which notes the waiting save belongs to
  let loadFailed = false;      // the notes could not be loaded: never save or delete them from here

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

  // Tablet (touch screen) → start "À la main"; computer → "Écrire"
  // (Réglages → Révision: "auto" = tablet by hand, or always "type" / "hand")
  function startMode() {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const pref = BM.settings ? BM.settings.get('notesMode') : 'auto';
    return pref === 'type' || pref === 'hand' ? pref : (touch ? 'hand' : 'type');
  }

  function loadNotes(item) {
    loadEditor(item.key, item.note || null);
  }

  /* Show the notes with this key in the editor. "base" = a new note of
     "Mes notes" that is not saved yet (it is saved at the first change). */
  function loadEditor(key, base) {
    flushSave();
    editKey = key;
    notes = null;
    loadFailed = false;
    textEl.value = '';
    textEl.disabled = true;
    showState('Chargement…', 'wait');
    NDB.getNotes(key).then((saved) => {
      if (editKey !== key) return;                          // she already left
      notes = saved || Object.assign({ text: '', board: null }, base || {});
      if (!notes.mode) notes.mode = startMode();
      textEl.value = notes.text || '';
      textEl.disabled = false;
      nbRefresh(true);
      if (board) board.load(notes.board);
      setMode(notes.mode || 'type');
      showState(saved ? 'Enregistré' : '', 'ok');
    }).catch(() => {
      if (editKey !== key) return;                          // she already left
      // Do NOT make a blank note here: it could be saved over (or deleted instead of) her real note.
      loadFailed = true;
      notes = null;
      textEl.disabled = true;
      setMode('type');
      showState('Ce navigateur ne peut pas enregistrer les notes.', 'error');
    });
  }

  function scheduleSave() {
    if (!editKey || !notes) return;
    saveKey = editKey;
    if (editKey.startsWith('note:')) libTouch(editKey, notes);   // "Mes notes" shows it at once
    showState('Enregistrement…', 'wait');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 700);
  }

  // Save now (also called when she leaves the test or the page).
  // The whole record is saved: a note of "Mes notes" also keeps its name and its place.
  function flushSave() {
    clearTimeout(saveTimer);
    if (!saveKey || !notes) return;
    const key = saveKey;
    saveKey = null;
    const record = Object.assign({}, notes);
    delete record.key;
    delete record.updatedAt;
    NDB.saveNotes(key, record)
      .then(() => {
        if (editKey === key) showState('Enregistré', 'ok');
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
  const NB_SIZES = [16, 17, 19, 22, 26];     // px (16 minimum: smaller makes iPad/iPhone zoom in on focus)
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


  /* ---------- 9. "MES NOTES": THE LIBRARY OF NOTES ----------
     (owner asked: "a place for draft notes, named or not, that she can
      later file in a branch or a test")
     - Every note is a record in IndexedDB with the key "note:ID":
         { title, text, board, mode, branchId, testId, createdAt, updatedAt }
       → it is synced with her account like every other note (js/cloud.js).
     - Not filed (no branch, no test) = a "brouillon" (draft).
     - Filed in a TEST: it appears in that test, "Mes notes" tab, as a chip
       next to the test's own notes. Filed in a BRANCH only: a card in the
       branch panel. It always stays in "Mes notes" too.
     - A new note is saved only when she writes something. "Fini" (or
       leaving) with nothing written = the empty note is thrown away.
     - Address: revision.html#notes (the library), #note-ID (one note),
       #nouvelle-note (opens a new note). */
  const libView = $('[data-view="library"]');
  const switchEl = $('[data-rev-switch]');
  const fab = $('[data-notes-fab]');
  let lib = [];                 // the notes of "Mes notes" (newest first)
  let libFilter = 'all';
  let libQuery = '';

  function loadLibrary() {
    return NDB.allNotes().then((list) => {
      lib = list.filter((n) => n && typeof n.key === 'string' && n.key.startsWith('note:'));
      sortLib();
      updateCounts();
    }).catch(() => { lib = []; });
  }

  const sortLib = () => lib.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  const noteId = (n) => n.key.slice(5);
  const findNote = (key) => lib.find((n) => n.key === key) || null;
  const isDraft = (n) => !n.branchId && !n.testId;
  const strokesOf = (n) => (n.board && Array.isArray(n.board.pages) ? n.board.pages.filter((p) => p.strokes && p.strokes.length).length : 0);

  function noteIsEmpty(n) {
    return !n || (!String(n.title || '').trim() && !String(n.text || '').trim() && !strokesOf(n));
  }

  // First written line, without the list sign ("• ", "1. ", "☐ ")
  function firstLine(text) {
    const line = String(text || '').split('\n').map((l) => l.replace(/^[ \t]*(• |☐ |☑ |\d+[.)] )?/, '').trim()).find(Boolean);
    return line ? (line.length > 60 ? `${line.slice(0, 58)}…` : line) : '';
  }

  // The name shown: her name for it, else the first line, else "Dessin" / "Note sans titre"
  function noteTitle(n) {
    return String(n.title || '').trim() || firstLine(n.text) || (strokesOf(n) ? 'Dessin sans titre' : 'Note sans titre');
  }

  // Where a note is filed: { branch, test } (each can be null)
  function placeOf(n) {
    const test = n.testId ? data.tests.find((t) => t.id === n.testId) || null : null;
    const branch = findBranch(test ? test.branchId : n.branchId);
    return { branch, test };
  }

  function placeText(n) {
    const p = placeOf(n);
    if (p.test) return `${p.branch ? `${p.branch.name} · ` : ''}${p.test.title}`;
    if (p.branch) return p.branch.name;
    return 'Brouillons';
  }

  // "à l'instant", "il y a 5 min", "il y a 2 h", "hier", "12 nov."
  function ago(time) {
    if (!time) return '';
    const s = (Date.now() - time) / 1000;
    if (s < 60) return 'à l’instant';
    if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
    const d = new Date(time);
    const today = D.dayKey(new Date());
    if (D.dayKey(d) === today) return `il y a ${Math.floor(s / 3600)} h`;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (D.dayKey(d) === D.dayKey(yesterday)) return 'hier';
    return d.toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' });
  }

  // A new note (not saved until she writes): optional place
  function newNote(place) {
    const now = Date.now();
    const rec = {
      key: `note:${D.makeId()}`,
      title: '',
      text: '',
      board: null,
      mode: startMode(),
      branchId: (place && place.branchId) || null,
      testId: (place && place.testId) || null,
      createdAt: now,
      updatedAt: now,
      unsaved: true
    };
    lib.unshift(rec);
    return rec;
  }

  // The editor changed a note: keep "Mes notes" up to date (no wait for IndexedDB)
  function libTouch(key, n) {
    const rec = findNote(key);
    if (!rec) return;
    ['title', 'text', 'board', 'mode', 'branchId', 'testId', 'createdAt'].forEach((k) => { rec[k] = n[k]; });
    rec.updatedAt = Date.now();
    delete rec.unsaved;
    delete n.unsaved;
    sortLib();
    updateCounts();
  }

  // An empty note is thrown away (deleted only if it was ever saved)
  function discardNote(key) {
    const rec = findNote(key);
    lib = lib.filter((n) => n.key !== key);
    if (rec && !rec.unsaved) NDB.deleteKey(key);
    updateCounts();
  }

  // Before the editor shows other notes: save, and drop an empty note of "Mes notes"
  function releaseEditor() {
    flushSave();
    if (!loadFailed && editKey && editKey.startsWith('note:') && noteIsEmpty(notes || findNote(editKey))) discardNote(editKey);
    loadFailed = false;
    editKey = null;
    notes = null;
  }

  // Numbers: in the switch, the filters, and the bubble of the "Notes" button (drafts)
  function updateCounts() {
    const drafts = lib.filter(isDraft).length;
    $('[data-switch-count]').textContent = lib.length ? String(lib.length) : '';
    $('[data-lib-count="all"]').textContent = lib.length ? String(lib.length) : '';
    $('[data-lib-count="draft"]').textContent = drafts ? String(drafts) : '';
    $('[data-lib-count="filed"]').textContent = lib.length - drafts ? String(lib.length - drafts) : '';
    const badge = $('[data-notes-fab-badge]');
    badge.textContent = String(drafts);
    badge.hidden = !drafts;
    fab.setAttribute('aria-label', drafts ? `Mes notes, ${drafts} brouillon${drafts > 1 ? 's' : ''}` : 'Mes notes');
  }

  function noteCard(n) {
    const p = placeOf(n);
    const title = noteTitle(n);
    // Preview: the text without the line already used as the title
    let lines = String(n.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
    if (!String(n.title || '').trim() && lines.length) lines = lines.slice(1);
    const preview = lines.slice(0, 3).join(' · ');
    const pages = strokesOf(n);
    const hue = p.branch ? `--hue: ${p.branch.hue}; --hs: 1` : '--hue: var(--h1); --hs: var(--sat, 1)';
    const place = p.test || p.branch
      ? `<span class="note-card__place">${markSvg}${escapeHtml(placeText(n))}</span>`
      : `<span class="note-card__place note-card__place--draft">${icon('pen')}Brouillon</span>`;
    return `
      <li>
        <button class="note-card ${p.branch ? 'is-filed' : ''}" type="button" style="${hue}" data-open="note-${escapeHtml(noteId(n))}">
          <span class="note-card__top">${place}<span class="note-card__when">${ago(n.updatedAt)}</span></span>
          <span class="note-card__title">${escapeHtml(title)}</span>
          ${preview ? `<span class="note-card__preview">${escapeHtml(preview)}</span>` : ''}
          ${pages ? `<span class="note-card__draw">${icon('hand')}Dessin · ${pages} page${pages > 1 ? 's' : ''}</span>` : ''}
        </button>
      </li>`;
  }

  function renderLibrary() {
    const q = normalize(libQuery);
    const list = lib.filter((n) => !n.unsaved)
      .filter((n) => libFilter === 'all' || (libFilter === 'draft' ? isDraft(n) : !isDraft(n)))
      .filter((n) => !q || normalize(`${n.title} ${n.text} ${placeText(n)}`).includes(q));
    $('[data-lib-list]').innerHTML = list.map(noteCard).join('');
    const empty = $('[data-lib-empty]');
    empty.hidden = list.length > 0;
    $('[data-lib-empty-text]').textContent = q
      ? 'Aucune note ne contient ce mot.'
      : libFilter === 'draft' ? 'Pas de brouillon : tout est classé. Bravo !'
        : libFilter === 'filed' ? 'Pas encore de note classée. Ouvre une note puis « Classée dans ».'
          : 'Pas encore de note. Appuie sur « Nouvelle note » : écris ou dessine, puis « Fini ».';
    document.querySelectorAll('[data-lib-filter]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.libFilter === libFilter)));
  }

  // Show one of the 3 views; the switch and the "Notes" button follow
  function setView(name) {
    hubView.hidden = name !== 'hub';
    libView.hidden = name !== 'library';
    itemView.hidden = name !== 'item';
    switchEl.hidden = name === 'item';
    document.querySelectorAll('[data-switch]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.switch === (name === 'library' ? 'notes' : 'hub'))));
    fab.hidden = name === 'library' || (name === 'item' && currentItem && currentItem.kind === 'note');
    document.body.classList.toggle('has-fab', !fab.hidden);
  }

  function showLibrary() {
    leaveItem();
    setView('library');
    renderLibrary();
    document.title = 'Mes notes · Révision · Brig Maëlle';
  }

  // Open a new note (from "Nouvelle note", the "Notes" button, #nouvelle-note)
  function openNewNote(place) {
    const rec = newNote(place);
    go(`#note-${noteId(rec)}`);
  }

  /* --- One note of "Mes notes" (in the item view, notes tab only) --- */
  const nameEl = $('[data-note-name]');

  function fillNoteHead(item) {
    nameEl.value = item.note.title || '';
    $('[data-note-place]').textContent = placeText(item.note);
    $('[data-note-when]').textContent = item.note.unsaved ? 'Nouvelle note' : `Modifiée ${ago(item.note.updatedAt)}`;
  }

  nameEl.addEventListener('input', () => {
    if (!notes || !editKey || !editKey.startsWith('note:')) return;
    notes.title = nameEl.value;
    scheduleSave();
    document.title = `${noteTitle(notes)} · Mes notes · Brig Maëlle`;
  });
  // Enter in the name = go write
  nameEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (notes && notes.mode === 'type') textEl.focus();
    else nameEl.blur();
  });

  // "Fini": save, back to "Mes notes"
  $('[data-note-done]').addEventListener('click', () => {
    if (!notes || !editKey) { go('#notes'); return; }
    flushSave();
    const empty = noteIsEmpty(notes);
    const where = isDraft(notes) ? 'dans tes brouillons' : `dans ${placeText(notes)}`;
    if (BM.toast) BM.toast(empty ? 'Note vide : rien n’a été gardé.' : `Note gardée ${where}.`);
    go('#notes');
  });

  // Delete a note (with "Annuler" for 8 s)
  $('[data-delete-note]').addEventListener('click', () => {
    if (!editKey || !editKey.startsWith('note:')) return;
    clearTimeout(saveTimer);
    saveKey = null;
    const key = editKey;
    const copy = Object.assign({}, notes || findNote(key), { key });
    const wasSaved = !(findNote(key) || {}).unsaved;
    lib = lib.filter((n) => n.key !== key);
    editKey = null;
    notes = null;
    updateCounts();
    go('#notes');
    if (noteIsEmpty(copy)) { if (wasSaved) NDB.deleteKey(key); return; }
    BM.toast('Note supprimée.', {
      action: 'Annuler',
      onAction: () => {
        delete copy.unsaved;
        lib.push(copy);
        sortLib();
        updateCounts();
        const record = Object.assign({}, copy);
        delete record.key;
        delete record.updatedAt;
        NDB.saveNotes(key, record).then(() => go(`#note-${key.slice(5)}`));
      },
      onClose: (undone) => { if (!undone && wasSaved) NDB.deleteKey(key); }
    });
  });

  /* --- "Classée dans": choose a branch, then (optional) a test --- */
  const fileDialog = $('[data-file-dialog]');
  let filePick = { branchId: '', testId: '' };

  function renderFileTests() {
    const field = $('[data-file-tests-field]');
    const b = findBranch(filePick.branchId);
    field.hidden = !b;
    if (!b) return;
    const today = D.dayKey(new Date());
    // Coming tests first (soonest first), then the past ones (newest first)
    const tests = data.tests.filter((t) => t.branchId === b.id);
    const coming = tests.filter((t) => t.date >= today).sort((x, y) => x.date.localeCompare(y.date));
    const past = tests.filter((t) => t.date < today).sort((x, y) => y.date.localeCompare(x.date));
    const row = (value, title, sub) => `
      <label class="file-test">
        <input type="radio" name="file-test" value="${escapeHtml(value)}" ${filePick.testId === value ? 'checked' : ''}>
        <span class="file-test__ui"><span class="file-test__title">${title}</span>${sub ? `<span class="file-test__sub">${sub}</span>` : ''}</span>
      </label>`;
    $('[data-file-tests]').innerHTML = row('', 'Toute la branche', 'Pas un test précis')
      + coming.concat(past).map((t) => {
        const d = D.parseDay(t.date);
        return row(t.id, escapeHtml(t.title), d ? `${formatDate(d, false)} · ${D.relativeDay(d).text}` : '');
      }).join('')
      + (tests.length ? '' : `<p class="hint">Pas encore de test dans cette branche. <a href="agenda.html#nouveau-${escapeHtml(b.id)}">Ajouter un test</a></p>`);
  }

  function openFileDialog() {
    if (!notes) return;
    const p = placeOf(notes);
    filePick = { branchId: p.branch ? p.branch.id : '', testId: p.test ? p.test.id : '' };
    const pill = (value, name, hue) => `
      <label class="bpick" style="--hue: ${hue}; --hs: ${value ? 1 : 'var(--sat, 1)'}">
        <input type="radio" name="file-branch" value="${escapeHtml(value)}" ${filePick.branchId === value ? 'checked' : ''}>
        <span class="bpick__ui">${value ? markSvg : icon('pen')}${escapeHtml(name)}</span>
      </label>`;
    $('[data-file-branches]').innerHTML = pill('', 'Brouillon (pas classée)', 'var(--h1)')
      + data.branches.map((b) => pill(b.id, b.name, b.hue)).join('');
    renderFileTests();
    if (typeof fileDialog.showModal === 'function') fileDialog.showModal(); else fileDialog.setAttribute('open', '');
  }

  fileDialog.addEventListener('change', (e) => {
    if (e.target.name === 'file-branch') {
      filePick = { branchId: e.target.value, testId: '' };
      renderFileTests();
    } else if (e.target.name === 'file-test') {
      filePick.testId = e.target.value;
    }
  });
  fileDialog.addEventListener('click', (e) => {
    if (e.target.closest('[data-file-close]') || e.target === fileDialog) fileDialog.close();
  });
  $('[data-file-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    fileDialog.close();
    if (!notes) return;
    notes.branchId = filePick.branchId || null;
    notes.testId = filePick.testId || null;
    scheduleSave();
    flushSave();
    $('[data-note-place]').textContent = placeText(notes);
    const p = placeOf(notes);
    $('[data-item-branch]').innerHTML = p.branch ? `${markSvg}<span>${escapeHtml(p.branch.name)}</span>` : `${icon('pen')}<span>Brouillon</span>`;
    itemView.style.setProperty('--hue', p.branch ? p.branch.hue : 334);
    if (BM.toast) {
      if (p.test) {
        const testId = p.test.id;
        BM.toast(`Classée dans ${placeText(notes)}.`, { action: 'Voir le test', onAction: () => go(`#test-${testId}`), duration: 5000 });
      } else BM.toast(p.branch ? `Classée dans ${p.branch.name}.` : 'Remise dans les brouillons.');
    }
  });
  $('[data-file-note]').addEventListener('click', openFileDialog);

  /* --- In a TEST: its own notes + the notes filed in it, as chips --- */
  function renderChips() {
    const el = $('[data-note-chips]');
    if (!currentItem || currentItem.kind !== 'test') { el.hidden = true; el.innerHTML = ''; return; }
    const filed = lib.filter((n) => n.testId === currentItem.id);
    const chip = (key, label, ic) => `
      <button class="note-chip" type="button" role="tab" data-chip="${escapeHtml(key)}" aria-selected="${key === editKey}">
        ${icon(ic)}<span>${escapeHtml(label)}</span>
      </button>`;
    const onNote = editKey && editKey.startsWith('note:');
    el.hidden = false;
    el.innerHTML = chip(currentItem.key, 'Notes du test', 'flag')
      + filed.map((n) => chip(n.key, noteTitle(n), 'pen')).join('')
      + `<button class="note-chip note-chip--add" type="button" data-chip-new>${icon('plus')}<span>Note</span></button>`
      + (onNote ? `<a class="note-chip-open" href="#note-${escapeHtml(editKey.slice(5))}">Renommer, classer…${icon('chev-right')}</a>` : '');
  }

  $('[data-note-chips]').addEventListener('click', (e) => {
    const chipBtn = e.target.closest('[data-chip]');
    if (chipBtn && chipBtn.dataset.chip !== editKey) {
      const key = chipBtn.dataset.chip;
      releaseEditor();
      loadEditor(key, findNote(key));
      renderChips();
    } else if (e.target.closest('[data-chip-new]') && currentItem) {
      releaseEditor();
      const rec = newNote({ testId: currentItem.id, branchId: currentItem.branch ? currentItem.branch.id : null });
      loadEditor(rec.key, rec);
      renderChips();
    }
  });

  /* --- Buttons of the library --- */
  libView.addEventListener('click', (e) => {
    if (e.target.closest('[data-new-note]')) openNewNote(null);
    const f = e.target.closest('[data-lib-filter]');
    if (f) { libFilter = f.dataset.libFilter; renderLibrary(); }
  });
  $('[data-lib-search]').addEventListener('input', (e) => { libQuery = e.target.value; renderLibrary(); });
  switchEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-switch]');
    if (!b) return;
    const to = b.dataset.switch === 'notes' ? '#notes' : (lastBranchId ? `#branche-${lastBranchId}` : '');
    if (BM.vt) BM.vt(() => go(to)); else go(to);
  });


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
      return `
        <li class="doc" data-doc-id="${d.id}">
          ${preview}
          <div class="doc__info">
            <span class="doc__name" title="${name}">${name}</span>
            <span class="doc__meta">${sizeText(d.size)}</span>
          </div>
          ${docAction(d)}
        </li>`;
    }).join('');
  }

  // The trash button, or "Supprimer ? Non / Oui" for the document waiting for an answer
  function docAction(d) {
    const name = escapeHtml(d.name);
    return confirmDocId === d.id
      ? `<div class="doc__confirm"><span>Supprimer ?</span>
           <button class="btn btn--ghost btn--sm" type="button" data-doc-cancel>Non</button>
           <button class="btn btn--danger btn--sm" type="button" data-doc-delete="${d.id}">Oui</button></div>`
      : `<button class="icon-btn doc__del" type="button" data-doc-ask="${d.id}" aria-label="Supprimer ${name}">${icon('trash')}</button>`;
  }

  // Ask / cancel: only the buttons of the cards change (the photos are not redrawn: no flash, no reload)
  function refreshDocActions() {
    docsEl.querySelectorAll('.doc').forEach((li) => {
      const d = docs.find((x) => x.id === li.dataset.docId);
      const old = li.querySelector('.doc__confirm, .doc__del');
      if (!d || !old) return;
      const wasAsking = old.classList.contains('doc__confirm');
      if (wasAsking === (confirmDocId === d.id)) return;   // this card did not change
      old.outerHTML = docAction(d);
    });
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
      if (scale === 1 && file.size < 1.5 * 1024 * 1024) { if (img.close) img.close(); return file; }
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      if (img.close) img.close();   // free the big decoded picture (12 MP ≈ 48 Mo)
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
      refreshDocActions();
      docsEl.querySelector('[data-doc-cancel]').focus();
    } else if (e.target.closest('[data-doc-cancel]')) {
      confirmDocId = null;
      refreshDocActions();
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
          if (removed && currentItem && currentItem.key === shownFor && !docs.some((d) => d.id === id)) {   // still on the same test: show it again
            // (if she left and came back, the list already has it again)
            removed.url = URL.createObjectURL(removed.blob);   // the old address was freed when she left
            docUrls.push(removed.url);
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
    let hash = '';
    try { hash = decodeURIComponent(location.hash.slice(1)); } catch (e) { hash = location.hash.slice(1); }   // "#%" is not valid
    if (hash === 'notes') { showLibrary(); window.scrollTo({ top: 0, behavior: 'auto' }); return; }
    if (hash === 'nouvelle-note') {
      // A new note, and this address is replaced by the note's own (#note-ID)
      const rec = newNote(null);
      try { history.replaceState(null, '', `${location.pathname}${location.search}#note-${noteId(rec)}`); } catch (e) { /* ignore */ }
      route();
      return;
    }
    const m = /^(test|fiche|note)-(.+)$/.exec(hash);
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
      go($('[data-back]').dataset.backNotes ? '#notes' : id ? `#branche-${id}` : '');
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
    if (fileDialog.open) return;                               // the window closes by itself
    if (nbIsFocus()) { nbSetFocus(false); return; }            // big notes → back to normal
    if (event.target === textEl || event.target === nameEl) return;   // typing: keep the text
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

  // "Mes notes" is read from IndexedDB first (fast), then the page is drawn
  loadLibrary().then(route);
})();
