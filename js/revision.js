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
   - branches + tests → js/data.js (made in "Examens et moyennes" and "Agenda")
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
    const title = normalize(test.title);
    const mine = sheets.filter((s) => BM.sheetIsFor(s, branch.name));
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
    sheets
      .filter((s) => BM.sheetIsFor(s, branch.name) && !linked.includes(s))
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
    const branch = data.branches.find((b) => BM.sheetIsFor(s, b.name)) || null;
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
    // (+ Liam's dated sheets when she has not put the test in her Agenda)
    const list = data.branches.flatMap(itemsOf)
      .filter((i) => itemDate(i) && itemDate(i) >= today)
      .sort((a, b) => itemDate(a).localeCompare(itemDate(b)))
      .slice(0, 10);
    $('[data-upcoming]').hidden = !list.length;
    $('[data-upcoming-row]').innerHTML = list.map((item) => {
      const b = item.branch;
      const date = D.parseDay(itemDate(item));
      const rel = D.relativeDay(date);
      const ready = !!item.sheet;
      return `
        <li>
          <button class="up-card ${rel.state === 'soon' ? 'is-soon' : ''}" type="button" style="--hue: ${b.hue}" data-open="${item.kind}-${escapeHtml(item.id)}">
            <span class="up-card__top">
              <span class="up-card__date"><b>${date.getDate()}</b>${date.toLocaleDateString('fr-CH', { month: 'short' }).replace('.', '')}</span>
              <span class="up-card__when">${rel.text}</span>
            </span>
            <span class="up-card__branch">${escapeHtml(b.name)}</span>
            <span class="up-card__title">${escapeHtml(itemTitle(item))}</span>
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
      showGoals(null);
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
    showGoals(item.test || null);

    const date = D.parseDay(itemDate(item));
    $('[data-item-date]').innerHTML = date
      ? `${formatDate(date, true)} <span class="pill pill--${D.relativeDay(date).state}">${D.relativeDay(date).text}</span>`
      : '<span class="faint">Pas de date</span>';
    $('[data-item-liam]').innerHTML = item.sheet
      ? `<span class="pill pill--ready">${icon('check')}Prête</span>`
      : '<span class="faint">En préparation</span>';

    renderLiam(item);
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
    if (BM.vocab) BM.vocab.close();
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

  // A list of blocks → its HTML + the "Sommaire" (buttons that scroll to each part)
  function drawBlocks(blocks) {
    let n = 0;
    const headings = [];
    const html = (blocks || []).map((block) => {
      if (block.type === 'heading') {
        n += 1;
        headings.push(block.text);
      }
      return blockHtml(block, n);
    }).join('');
    const toc = headings.map((h, i) =>
      `<li><button class="toc__link" type="button" data-part="${i + 1}"><span class="toc__num">${i + 1}</span>${rich(h)}</button></li>`
    ).join('');
    return { html, toc, parts: headings.length };
  }

  function renderLiam(item) {
    const sheet = item.sheet;
    // A vocabulary sheet: the trainer (js/vocab.js) takes the whole place
    const vocab = !!(sheet && sheet.vocab && BM.vocab && BM.vocab.has(sheet.vocab));
    $('[data-liam-locked]').hidden = !!sheet;
    $('[data-liam-content]').hidden = !sheet || vocab;
    $('[data-voc]').hidden = !vocab;
    const drawn = drawBlocks(vocab ? [] : sheet && sheet.blocks);
    $('[data-blocks]').innerHTML = drawn.html || '<p class="empty">Cette révision est encore vide.</p>';
    $('[data-toc]').hidden = drawn.parts < 2;
    $('[data-toc-list]').innerHTML = drawn.toc;
    if (vocab) {
      const tips = drawBlocks(sheet.tips);
      BM.vocab.open($('[data-voc]'), {
        id: sheet.vocab,
        units: sheet.units,
        date: itemDate(item),
        tips: `<nav class="toc" aria-label="Sommaire"><h2 class="toc__title">${icon('list')}Sommaire</h2><ol class="toc__list">${tips.toc}</ol></nav><div class="blocks">${tips.html}</div>`
      });
    }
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

  // (Same message as now: nothing to change. It is called after every line she
  //  draws; rewriting it each time made the page measure itself again at the next pen touch.)
  let shownState = null;
  function showState(text, state) {
    const key = `${state || ''}|${text || ''}`;
    if (key === shownState) return;
    shownState = key;
    stateEl.innerHTML = text ? `${state === 'ok' ? icon('check') : ''}${text}` : '';
    stateEl.dataset.state = state || '';
  }

  function setMode(mode) {
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
    document.querySelectorAll('[data-mode-pane]').forEach((p) => { p.hidden = p.dataset.modePane !== mode; });
    if (mode === 'hand' && board) board.resize();
    if (mode !== 'type' && drawingOn()) setDrawing(false);
    if (mode === 'type') { nbRefresh(); placeInkSoon(); }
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
    if (assetsKey && assetsKey !== key) releaseAssets();   // another note was open: free its photos
    editKey = key;
    assetsKey = key;
    notes = null;
    loadFailed = false;
    if (ink) { setDrawing(false); ink.load(null); }         // the drawings of the old note go away (part 6c)
    nbReset();                                              // empty page, no writing while loading (part 6b)
    showState('Chargement…', 'wait');
    NDB.getNotes(key).then((saved) => {
      if (editKey !== key) return;                          // she already left
      notes = saved || Object.assign({ text: '', board: null }, base || {});
      if (!notes.mode) notes.mode = startMode();
      nbShow(notes);                                        // her text + colors (part 6b); other fields stay in "notes"
      nbRefresh(true);
      if (board) board.load(notes.board);
      if (board && board.setNoteKey) board.setNoteKey(key);   // where the board's photos are kept
      if (ink) { ink.load(notes.ink || null); placeInkSoon(); }   // her drawings on the typed notes (part 6c)
      setMode(notes.mode || 'type');
      showState(saved ? 'Enregistré' : '', 'ok');
    }).catch(() => {
      if (editKey !== key) return;                          // she already left
      // Do NOT make a blank note here: it could be saved over (or deleted instead of) her real note.
      loadFailed = true;
      notes = null;
      setEditable(false);
      setMode('type');
      showState('Ce navigateur ne peut pas enregistrer les notes.', 'error');
    });
  }

  /* Photos inside the notes (Écrire: js/note-page-images.js, À la main: the board).
     Leaving a note: files no picture uses any more are deleted, the photos
     are taken off the page and their memory is freed (BM.noteImages).
     Must run while "notes" is still the note she leaves. */
  let assetsKey = null;        // the note whose photos are in memory
  function releaseAssets() {
    if (!assetsKey) return;
    assetsKey = null;
    if (BM.notePics) BM.notePics.release();
    if (board && board.release) board.release();
    if (BM.noteImages) BM.noteImages.release();
  }

  function scheduleSave() {
    if (!editKey || !notes) return;
    saveKey = editKey;
    if (editKey.startsWith('note:')) libTouch(editKey, notes);   // "Mes notes" shows it at once
    showState('Enregistrement…', 'wait');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveWhenIdle, 700);
  }

  // Never save in the middle of a line: saving a big drawing takes a moment, and
  // doing it while the pen moves made the writing stop for a second. Wait for the lift.
  function saveWhenIdle() {
    if (window.__bmBoardBusy) { saveTimer = setTimeout(saveWhenIdle, 400); return; }
    flushSave();
  }

  // Save now (also called when she leaves the test or the page).
  // The whole record is saved: a note of "Mes notes" also keeps its name and its place.
  // It returns a Promise: true = saved (or nothing to save), false = the save failed.
  // (js/note-page-images.js waits for it before deleting unused photo files.)
  let lastSave = Promise.resolve(true);
  function flushSave() {
    clearTimeout(saveTimer);
    if (!saveKey || !notes) return lastSave;
    const key = saveKey;
    saveKey = null;
    const record = Object.assign({}, notes);
    delete record.key;
    delete record.updatedAt;
    lastSave = NDB.saveNotes(key, record)
      .then(() => {
        if (editKey === key) showState('Enregistré', 'ok');
        summary[key] = Object.assign({}, summary[key], { notes: true });
        return true;
      })
      .catch(() => {
        showState('Pas enregistré : la mémoire du navigateur est pleine ?', 'error');
        return false;
      });
    return lastSave;
  }

  // (Typing in "Écrire" updates notes.text / notes.marks: see part 6b-7.)


  /* ---------- 6b. THE NOTEBOOK ("Écrire"): comfort for typing + colors ----------
     The page is a CONTENTEDITABLE box (not a <textarea> any more), so the
     text can have COLORS and, later, pictures inside the text.
       - SMART LISTS: "- " → "• ", "1. " → numbers, "[] " → "☐ " (a box to tick).
         Enter continues the list (next number, new empty box); Enter on an
         empty item ends the list. Tab / Shift+Tab = more / less indented.
       - Tap a ☐ to tick it (☑), tap again to untick.
       - "->" becomes "→", "=>" becomes "⇒".
       - Buttons (big, for the tablet): lists, titre, Couleur, Stabilo,
         retrait, →, date, text size (saved on THIS device), "Agrandir".
       - The page grows with the text (no little scroll box), word count below.

     HOW IT WORKS (model → page → model)
       The MODEL is what is saved (backward compatible with old notes):
         notes.text  = plain text, exactly like before. The character U+FFFC
                       is reserved: one picture anchor (1 character).
         notes.marks = [[start, end, kind, value], ...]  (offsets in notes.text)
                       kind 'c' = text color  (red orange green blue purple pink)
                       kind 'h' = Stabilo     (yellow green pink blue orange purple)
                       kind 'i' = picture anchor (start, start + 1, picture id)
                       Never two marks of the same kind on the same letter.
       The PAGE (the DOM) only SHOWS the model: paint() builds it with
       <span class="mk-c-red">, <span class="mk-h-yellow"> and anchors.
       While she types, the browser changes the page by itself (fast, spell
       check, iPad keyboard OK); the "input" event reads the page back into the
       model (readDom). Our own changes (lists, colors, Enter...) change the
       MODEL, then paint() again and put the cursor back.
       The browser's own undo does not know about paint(), so there is our own
       undo / redo (Ctrl+Z, Ctrl+Y, shake / 3 fingers on the iPad).

     BM.notebook (for js/note-page-images.js, the pictures inside the text):
       el, pageEl              the editable box / the .notebook__page around it
       getModel()              → { text, marks } (copies)
       setModel(text, marks)   replace everything (undo step before + after)
       getSel() / setSel(s, e) the selection in MODEL offsets (an anchor = 1)
       replaceRange(s, e, txt) change the text (colors follow), undo step
       mark(s, e, kind, value) color / highlight a range (value null = remove)
       insertAnchor(picId, pos?, opts?) put a picture anchor at the cursor (or pos)
                               → its offset, undo step
       anchorPos(picId)        → offset of that picture's anchor, or -1
       removeAnchor(picId, opts?) remove that anchor (undo step)
                               (opts = { focus: false }: the text does not take the
                               focus, so the tablet keyboard stays closed; same for setModel)
       flushSave()             save the note now → Promise (true = saved)
       snapshot()              add an undo step NOW (after a picture change)
       undo() / redo()         same as Ctrl+Z / Ctrl+Y (a picture is selected: no text cursor)
       onChange(fn)            fn({ text, marks, reason }) after every change
                               (reason: 'load' | 'input' | 'edit' | 'undo')
       record() / key()        the whole notes record (notes.pics is yours) / its key
       contentChanged()        "something not in the text changed": save it
       openPhoto(url, name)    show one photo in big (the lightbox, part 7)
       Hooks to fill in (null = not used):
       makeAnchor(picId)       → the element shown for a picture (may be the
                                 same element every time: it is moved, not copied)
       afterRender()           called after every paint()
       onPasteImages(files)    return true = "I took them" (no text pasted)
       onDropImages(files, e)  same for files dropped on the page
       getExtra() / setExtra(x)  extra state kept in each undo step (e.g. the
                                 pictures' sizes); x must be plain JSON data
     The module may load BEFORE this file: hooks already in BM.notebook are
     kept, and the event "bm:notebook-ready" is sent on document. */
  const notebook = $('[data-notebook]');
  const nbBar = notebook.querySelector('.notebook__bar');
  const pageEl = notebook.querySelector('.notebook__page');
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
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));


  // --- 6b-1. THE MODEL: pure functions (no page needed, tested with node) ---
  const OBJ = '\uFFFC';                       // a picture anchor in the text
  const MARK_VALUES = {
    c: ['red', 'orange', 'green', 'blue', 'purple', 'pink'],
    h: ['yellow', 'green', 'pink', 'blue', 'orange', 'purple']
  };
  const MAX_MARKS = 3000;                     // more = broken data (from sync): the rest is ignored

  /* Cleans a list of marks: right numbers, right colors, inside the text,
     sorted, touching pieces of the same color joined, no overlap.
     When two marks of the same kind overlap, the LATER one in the list wins.
     textLen = length of the text (Infinity = do not cut). */
  function normalizeMarks(marks, textLen) {
    const len = Number.isFinite(Number(textLen)) ? Math.max(0, Math.floor(Number(textLen))) : Infinity;
    const byKind = { c: [], h: [], i: [] };
    if (!Array.isArray(marks)) return [];
    for (let k = 0; k < marks.length && k < MAX_MARKS; k += 1) {
      const m = marks[k];
      if (!Array.isArray(m)) continue;
      const kind = m[2];
      let value = m[3];
      if (kind === 'c' || kind === 'h') {
        if (!MARK_VALUES[kind].includes(value)) continue;
      } else if (kind === 'i') {
        if (typeof value !== 'string' && typeof value !== 'number') continue;
        value = String(value).slice(0, 100);
        if (!value) continue;
      } else continue;
      let s = Math.floor(Number(m[0]));
      let e = Math.floor(Number(m[1]));
      if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
      s = clamp(s, 0, len);
      e = kind === 'i' ? s + 1 : clamp(e, 0, len);
      if (e <= s || e > len) continue;
      byKind[kind].push([s, e, kind, value]);
    }
    const out = flatten(byKind.c).concat(flatten(byKind.h));
    // Pictures: one per character (the first one wins)
    byKind.i.sort((a, b) => a[0] - b[0]);
    byKind.i.forEach((m, n) => { if (!n || byKind.i[n - 1][0] !== m[0]) out.push(m); });
    return out.sort((a, b) => a[0] - b[0] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0));
  }

  // One kind: cut the text at every mark edge; each piece takes the color of
  // the LAST mark covering it; equal touching pieces are joined again.
  function flatten(list) {
    if (!list.length) return [];
    const cuts = Array.from(new Set(list.reduce((a, m) => a.concat(m[0], m[1]), []))).sort((a, b) => a - b);
    const out = [];
    for (let j = 0; j < cuts.length - 1; j += 1) {
      const a = cuts[j];
      const b = cuts[j + 1];
      let value = null;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i][0] <= a && list[i][1] >= b) { value = list[i][3]; break; }
      }
      if (value === null) continue;
      const prev = out[out.length - 1];
      if (prev && prev[1] === a && prev[3] === value) prev[1] = b;
      else out.push([a, b, list[0][2], value]);
    }
    return out;
  }

  // normalizeMarks + a picture mark only where the text really has U+FFFC
  function cleanMarks(marks, text) {
    return normalizeMarks(marks, text.length).filter((m) => m[2] !== 'i' || text[m[0]] === OBJ);
  }

  /* Color (kind 'c') or highlight (kind 'h') [s, e) with "value";
     value null = remove that kind there. Returns a NEW list. */
  function applyMark(marks, s, e, kind, value) {
    const list = [];
    (Array.isArray(marks) ? marks : []).forEach((m) => {
      if (!Array.isArray(m)) return;
      if (m[2] !== kind || m[1] <= s || m[0] >= e) { list.push(m.slice()); return; }
      if (m[0] < s) list.push([m[0], s, m[2], m[3]]);   // the part before stays
      if (m[1] > e) list.push([e, m[1], m[2], m[3]]);   // the part after stays
    });
    if (value && e > s && (kind === 'c' || kind === 'h')) list.push([s, e, kind, value]);
    return normalizeMarks(list, Infinity);
  }

  /* Replace text [s, e) with "ins". The colors follow the text:
     - only the part that REALLY changes counts (same start / end are kept),
     - same length (e.g. Titre = capitals) = the colors do not move,
     - text typed INSIDE a colored range joins it; at its edge it does not.
     Returns { text, marks }. */
  function replaceIn(text, marks, s, e, ins) {
    s = clamp(s, 0, text.length);
    e = clamp(e, s, text.length);
    const old = text.slice(s, e);
    let p = 0;
    while (p < old.length && p < ins.length && old[p] === ins[p]) p += 1;
    if (p > 0 && /[\uD800-\uDBFF]/.test(old[p - 1])) p -= 1;     // never cut an emoji in two
    let q = 0;
    while (q < old.length - p && q < ins.length - p && old[old.length - 1 - q] === ins[ins.length - 1 - q]) q += 1;
    if (q > 0 && /[\uDC00-\uDFFF]/.test(old[old.length - q])) q -= 1;
    const S = s + p;
    const E = e - q;
    const L = ins.length - p - q;
    const newText = text.slice(0, s) + ins + text.slice(e);
    if (E - S === L) return { text: newText, marks: cleanMarks(marks, newText) };
    const d = L - (E - S);
    const moved = [];
    (Array.isArray(marks) ? marks : []).forEach((m) => {
      const a = m[0] < S ? m[0] : m[0] >= E ? m[0] + d : S + L;
      const b = m[1] <= S ? m[1] : m[1] >= E ? m[1] + d : S;
      if (b > a) moved.push([a, b, m[2], m[3]]);
    });
    return { text: newText, marks: cleanMarks(moved, newText) };
  }


  // --- 6b-2. THE PAGE: draw the model, read it back, the cursor ---
  // (textEl = the editable box, part 6.)
  // "plaintext-only" = the browser itself never adds bold, <div>... (not in every browser)
  const EDIT_MODE = (() => {
    try {
      const d = document.createElement('div');
      d.contentEditable = 'plaintext-only';
      return d.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true';
    } catch (e) { return 'true'; }
  })();
  const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|TABLE|TR|SECTION|ARTICLE|HEADER|FOOTER)$/;
  let model = { text: '', marks: [] };
  let nbOn = false;            // she can write (false while loading)
  let composing = false;       // the keyboard is building a word (IME, Android): never redraw then
  let lastSel = null;          // last cursor seen inside the page { start, end }
  const changeFns = [];

  function setEditable(on) {
    nbOn = on;
    textEl.contentEditable = on ? EDIT_MODE : 'false';
    textEl.classList.toggle('is-disabled', !on);
    textEl.setAttribute('aria-disabled', String(!on));
  }

  function emitChange(reason) {
    const info = { text: model.text, marks: model.marks.map((m) => m.slice()), reason };
    changeFns.forEach((fn) => { try { fn(info); } catch (e) { /* a broken listener must not stop typing */ } });
  }

  // Draws the model in the page (text nodes, color spans, picture anchors)
  function paint() {
    const text = model.text;
    const marks = model.marks;
    const cuts = new Set([0, text.length]);
    marks.forEach((m) => { if (m[2] !== 'i') { cuts.add(m[0]); cuts.add(m[1]); } });
    for (let i = text.indexOf(OBJ); i >= 0; i = text.indexOf(OBJ, i + 1)) { cuts.add(i); cuts.add(i + 1); }
    const pts = Array.from(cuts).sort((a, b) => a - b);
    // The value of a mark kind at a place. The pieces come in growing order, so each
    // kind keeps a pointer that only moves forward (fast, even with thousands of marks).
    const byKind = { c: [], h: [], i: [] };
    marks.forEach((x) => { if (byKind[x[2]]) byKind[x[2]].push(x); });
    Object.keys(byKind).forEach((k) => byKind[k].sort((a, b) => a[0] - b[0]));
    const pointer = { c: 0, h: 0, i: 0 };
    const valueAt = (kind, at) => {
      const list = byKind[kind];
      let k = pointer[kind];
      while (k < list.length && list[k][1] <= at) k += 1;        // marks that ended before this place
      pointer[kind] = k;
      return k < list.length && list[k][0] <= at ? list[k][3] : null;
    };
    const frag = document.createDocumentFragment();
    let hSpan = null;
    let hVal = null;
    for (let j = 0; j < pts.length - 1; j += 1) {
      const a = pts[j];
      const b = pts[j + 1];
      if (b <= a) continue;
      if (text[a] === OBJ) {                     // a picture: never inside a color span
        hSpan = null;
        hVal = null;
        frag.appendChild(anchorEl(valueAt('i', a)));
        continue;
      }
      const h = valueAt('h', a);
      const c = valueAt('c', a);
      if (h !== hVal) {
        hVal = h;
        hSpan = h ? document.createElement('span') : null;
        if (hSpan) { hSpan.className = `mk-h-${h}`; frag.appendChild(hSpan); }
      }
      const node = document.createTextNode(text.slice(a, b));   // a text node: her text is never read as HTML
      let piece = node;
      if (c) {
        piece = document.createElement('span');
        piece.className = `mk-c-${c}`;
        piece.appendChild(node);
      }
      (hSpan || frag).appendChild(piece);
    }
    // A last empty line ("…\n" at the end) is only visible with a <br> after it
    if (text.endsWith('\n')) frag.appendChild(document.createElement('br'));
    textEl.replaceChildren(frag);
    if (api.afterRender) { try { api.afterRender(); } catch (e) { /* ignore */ } }
  }

  function anchorEl(picId) {
    let a = null;
    if (api.makeAnchor) { try { a = api.makeAnchor(picId || ''); } catch (e) { a = null; } }
    if (!a || a.nodeType !== 1) a = document.createElement('span');
    a.classList.add('nb-anchor');
    a.contentEditable = 'false';
    if (picId) a.setAttribute('data-pic', picId);
    return a;
  }

  // A <br> with nothing after it in its block only ends the line: it adds no "\n"
  function isLastInBlock(node) {
    for (let n = node; n && n !== textEl; n = n.parentNode) {
      if (n !== node && BLOCK.test(n.nodeName)) return true;
      for (let s = n.nextSibling; s; s = s.nextSibling) {
        if (s.nodeType === 3 && s.data) return false;
        if (s.nodeType === 1 && (s.nodeName === 'BR' || s.textContent || s.matches('.nb-anchor') || s.querySelector('br, .nb-anchor'))) return false;
      }
    }
    return true;
  }

  /* Reads the page back: { text, marks, dirty, leaves, pos }.
     dirty = the page has things we did not draw (pasted <div>, <b>, style...):
     it is drawn again from the model. leaves / pos = where every piece of the
     page is in the text (for the cursor). */
  function readDom() {
    let text = '';
    let dirty = false;
    const marks = [];
    const leaves = [];
    const pos = new Map();
    function walk(parent, c, h) {
      for (let n = parent.firstChild; n; n = n.nextSibling) {
        const start = text.length;
        if (n.nodeType === 3) {
          let d = n.data;
          if (/[\uFFFC\r]/.test(d)) { dirty = true; d = d.replace(/\r\n?/g, '\n').split(OBJ).join(''); }
          text += d;
          if (d && c) marks.push([start, text.length, 'c', c]);
          if (d && h) marks.push([start, text.length, 'h', h]);
          leaves.push({ n, kind: 'text', start, end: text.length });
        } else if (n.nodeType === 1) {
          const tag = n.nodeName;
          if (tag === 'BR') {
            const last = isLastInBlock(n);
            if (!last) text += '\n';
            leaves.push({ n, kind: last ? 'end' : 'br', start, end: text.length });
          } else if (n.classList.contains('nb-anchor')) {
            text += OBJ;
            const id = n.getAttribute('data-pic');
            if (id) marks.push([start, start + 1, 'i', id]);
            leaves.push({ n, kind: 'anchor', start, end: start + 1 });
          } else if (BLOCK.test(tag)) {
            dirty = true;                                  // old browsers: Enter / paste made a <div>
            if (text && !text.endsWith('\n')) text += '\n';
            const inner = text.length;
            walk(n, c, h);
            if (text.length === inner && n.querySelector('br')) text += '\n';
            else if (text.length > inner && !text.endsWith('\n') && n.nextSibling) text += '\n';
          } else {
            let c2 = c;
            let h2 = h;
            let known = tag === 'SPAN' && !n.hasAttribute('style') && n.classList.length > 0;
            n.classList.forEach((cls) => {
              const m = /^mk-([ch])-([a-z]+)$/.exec(cls);
              if (m && MARK_VALUES[m[1]].includes(m[2])) { if (m[1] === 'c') c2 = m[2]; else h2 = m[2]; } else known = false;
            });
            if (!known) dirty = true;
            if (!/^(SCRIPT|STYLE|TEMPLATE)$/.test(tag)) walk(n, c2, h2);
          }
        } else dirty = true;                               // a comment...
        pos.set(n, [start, text.length]);
      }
    }
    walk(textEl, null, null);
    return { text, marks, dirty, leaves, pos };
  }

  // A point of the page (node + offset) → an offset in the text
  function pointToPos(r, node, off) {
    if (node !== textEl && !r.pos.has(node)) {
      // Inside a picture (or something not read): the start of what holds it
      let a = node;
      while (a && a !== textEl && !r.pos.has(a)) a = a.parentNode;
      return a && a !== textEl ? r.pos.get(a)[0] : 0;
    }
    if (node.nodeType === 3) {
      const p = r.pos.get(node);
      return Math.min(p[0] + off, p[1]);
    }
    const kids = node.childNodes;
    if (off < kids.length && r.pos.has(kids[off])) return r.pos.get(kids[off])[0];
    return node === textEl ? r.text.length : r.pos.get(node)[1];
  }

  const selInPage = () => {
    const s = window.getSelection();
    return !!(s && s.rangeCount && textEl.contains(s.anchorNode));
  };

  // The selection as text offsets { start, end } (an anchor counts 1)
  function getSel(r) {
    if (!selInPage()) {
      const n = model.text.length;
      return lastSel ? { start: clamp(lastSel.start, 0, n), end: clamp(lastSel.end, 0, n) } : { start: n, end: n };
    }
    r = r || readDom();
    const rg = window.getSelection().getRangeAt(0);
    const a = pointToPos(r, rg.startContainer, rg.startOffset);
    const b = pointToPos(r, rg.endContainer, rg.endOffset);
    return { start: Math.min(a, b), end: Math.max(a, b) };
  }

  const pointAt = (n, after) => ({ node: n.parentNode, off: Array.prototype.indexOf.call(n.parentNode.childNodes, n) + after });

  // A text offset → a point of the page. At the edge of a color, the cursor
  // stays in the text BEFORE (typing then continues that color, like Word).
  function locate(r, p) {
    const L = r.leaves;
    const last = L[L.length - 1];
    if (p >= r.text.length && last && last.kind === 'end' && r.text.endsWith('\n')) return pointAt(last.n, 0);
    for (const l of L) if (l.kind === 'text' && p > l.start && p <= l.end) return { node: l.n, off: p - l.start };
    for (const l of L) {
      if (l.start === p && l.kind !== 'end') return l.kind === 'text' ? { node: l.n, off: 0 } : pointAt(l.n, 0);
    }
    for (let i = L.length - 1; i >= 0; i -= 1) {
      if (L[i].end === p && L[i].kind !== 'end') return pointAt(L[i].n, 1);
    }
    return { node: textEl, off: p <= 0 ? 0 : textEl.childNodes.length };
  }

  function setSel(s, e, r) {
    r = r || readDom();
    const n = r.text.length;
    s = clamp(Number(s) || 0, 0, n);
    e = e === undefined ? s : clamp(Number(e) || 0, s, n);
    const a = locate(r, s);
    const b = e === s ? a : locate(r, e);
    const rg = document.createRange();
    try {
      rg.setStart(a.node, a.off);
      rg.setEnd(b.node, b.off);
    } catch (err) { return; }
    const ws = window.getSelection();
    ws.removeAllRanges();
    ws.addRange(rg);
    lastSel = { start: s, end: e };
  }

  // The cursor went below the screen (Enter at the bottom, paste): scroll a bit
  function revealCaret() {
    if (!selInPage()) return;
    const rg = window.getSelection().getRangeAt(0);
    let rect = rg.getClientRects()[0];
    if (!rect) {
      const n = rg.startContainer.nodeType === 1 ? rg.startContainer.childNodes[rg.startOffset] : null;
      if (n && n.nodeType === 1) rect = n.getBoundingClientRect();
    }
    if (!rect || (!rect.top && !rect.bottom && !rect.left)) return;
    const line = Math.round(NB_SIZES[nbSize] * 1.75);
    if (nbIsFocus()) {
      const box = textEl.getBoundingClientRect();
      if (rect.bottom > box.bottom - line) textEl.scrollTop += rect.bottom - box.bottom + line * 2;
      else if (rect.top < box.top) textEl.scrollTop -= box.top - rect.top + line;
      return;
    }
    const vv = window.visualViewport;
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const top = nbBar.getBoundingClientRect().bottom;
    if (rect.bottom > bottom - line) window.scrollBy({ top: rect.bottom - bottom + line * 2, behavior: 'instant' });
    else if (rect.top < top) window.scrollBy({ top: rect.top - top - line, behavior: 'instant' });
  }

  // The model changed: keep "notes" (what is saved) the same
  function commit(text, marks) {
    model = { text, marks };
    if (notes) {
      notes.text = text;
      notes.marks = marks;
    }
    nbRefreshSoon();
  }

  // Our own change: model → page → cursor → save
  // opts.focus === false: do not give the focus to the page (pictures: no tablet keyboard popping up)
  function setModelSel(text, marks, s, e, opts) {
    commit(text, cleanMarks(marks, text));
    paint();
    if (!(opts && opts.focus === false) && document.activeElement !== textEl) textEl.focus({ preventScroll: true });
    setSel(s, e === undefined ? s : e);
    if (notes) scheduleSave();
    emitChange('edit');
  }

  // Replace [s, e) with "ins"; the cursor goes after it (or selS / selE)
  function replaceRange(s, e, ins, selS, selE, opts) {
    const r = replaceIn(model.text, model.marks, s, e, ins);
    const caret = clamp(Math.min(s, e), 0, model.text.length) + ins.length;
    setModelSel(r.text, r.marks, selS === undefined ? caret : selS, selE === undefined ? (selS === undefined ? caret : selS) : selE, opts);
  }

  // Several changes at once (one per line), then one redraw
  function replaceMany(edits, selS, selE) {
    let t = model.text;
    let m = model.marks;
    edits.slice().sort((a, b) => b.s - a.s).forEach((x) => {
      const r = replaceIn(t, m, x.s, x.e, x.text);
      t = r.text;
      m = r.marks;
    });
    setModelSel(t, m, selS, selE);
  }


  // --- 6b-3. OUR OWN UNDO / REDO ---
  // A "step" = { text, marks, s, e, x } (x = extra state of the pictures module)
  const HIST_MAX = 200;
  let hist = [];
  let hi = -1;
  let typingTimer = 0;

  function extraNow() {
    if (!api.getExtra) return undefined;
    try { return JSON.parse(JSON.stringify(api.getExtra())); } catch (e) { return undefined; }
  }

  function pushSnap() {
    clearTimeout(typingTimer);
    typingTimer = 0;
    if (!notes) return;
    const x = extraNow();
    const top = hist[hi];
    if (top && top.text === model.text && JSON.stringify(top.marks) === JSON.stringify(model.marks) &&
        JSON.stringify(top.x) === JSON.stringify(x)) return;   // nothing new
    const sel = getSel();
    hist = hist.slice(0, hi + 1);
    hist.push({ text: model.text, marks: model.marks.map((m) => m.slice()), s: sel.start, e: sel.end, x });
    if (hist.length > HIST_MAX) hist.shift();
    hi = hist.length - 1;
  }

  function resetHistory() {
    clearTimeout(typingTimer);
    typingTimer = 0;
    hist = [];
    hi = -1;
    pushSnap();
  }

  // Typing: one undo step after a short pause (not one per letter)
  function typingSoon() {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(pushSnap, 500);
  }

  // Our own change, with an undo step just before and just after
  function edit(fn) {
    if (!nbOn || !notes) return false;
    pushSnap();
    fn();
    pushSnap();
    return true;
  }

  function restoreSnap(sn) {
    pending = null;
    commit(sn.text, sn.marks.map((m) => m.slice()));
    paint();
    if (document.activeElement !== textEl) textEl.focus({ preventScroll: true });
    setSel(sn.s, sn.e);
    revealCaret();
    if (api.setExtra && sn.x !== undefined) { try { api.setExtra(JSON.parse(JSON.stringify(sn.x))); } catch (e) { /* ignore */ } }
    scheduleSave();
    updateCurColor();
    emitChange('undo');
  }

  function undo() {
    if (!nbOn || !notes) return;
    if (typingTimer) pushSnap();             // the words typed just now = the last step
    if (hi <= 0) return;
    hi -= 1;
    restoreSnap(hist[hi]);
  }

  function redo() {
    if (!nbOn || !notes) return;
    if (typingTimer) pushSnap();
    if (hi >= hist.length - 1) return;
    hi += 1;
    restoreSnap(hist[hi]);
  }


  // --- 6b-4. LOADING A NOTE (called by loadEditor, part 6) ---
  function nbReset() {
    setEditable(false);
    pending = null;
    lastSel = null;
    stabiloOff();
    closePop();
    model = { text: '', marks: [] };
    paint();
    hist = [];
    hi = -1;
  }

  /* A note that comes from the device or from sync is not trusted:
     - the text is cut at NB_MAX_TEXT characters,
     - a picture anchor (U+FFFC) stays only if it has its 'i' mark, 100 anchors at most
       (a crafted note with thousands of U+FFFC would make the page crawl). */
  const NB_MAX_TEXT = 300000;
  const NB_MAX_ANCHORS = 100;
  function sanitizeLoaded(rawText, rawMarks) {
    let text = typeof rawText === 'string' ? rawText : '';
    if (text.length > NB_MAX_TEXT) {
      text = text.slice(0, NB_MAX_TEXT);
      if (/[\uD800-\uDBFF]/.test(text[text.length - 1])) text = text.slice(0, -1);   // not half an emoji
    }
    const marks = cleanMarks(rawMarks, text);
    if (text.indexOf(OBJ) < 0) return { text, marks };
    // The anchors we keep (they come sorted by place)
    const keep = new Set();
    marks.forEach((m) => { if (m[2] === 'i' && keep.size < NB_MAX_ANCHORS) keep.add(m[0]); });
    // map[i] = where the old place i is after the extra anchors are taken out
    const map = new Int32Array(text.length + 1);
    let out = '';
    let from = 0;
    let w = 0;
    for (let i = 0; i < text.length; i += 1) {
      map[i] = w;
      if (text.charCodeAt(i) === 0xFFFC && !keep.has(i)) { out += text.slice(from, i); from = i + 1; } else w += 1;
    }
    map[text.length] = w;
    out += text.slice(from);
    const moved = [];
    marks.forEach((m) => {
      const a = map[m[0]];
      const b = map[m[1]];
      if (b > a) moved.push([a, b, m[2], m[3]]);
    });
    return { text: out, marks: cleanMarks(moved, out) };
  }

  function nbShow(rec) {
    model = sanitizeLoaded(rec.text, rec.marks);
    paint();
    setEditable(true);
    resetHistory();
    updateCurColor();
    emitChange('load');
  }


  // --- 6b-5. LISTS, TITRE, RETRAIT, DATE (they work on the model) ---

  // The selected lines (or the line of the cursor): { start, end, lines, sel }
  function selectedLines() {
    const v = model.text;
    const sel = getSel();
    const start = lineStartAt(v, sel.start);
    const end = lineEndAt(v, Math.max(sel.start, sel.end - (sel.end > sel.start ? 1 : 0)));
    return { start, end, lines: v.slice(start, end).split('\n'), sel };
  }

  // Lists: bullet / number / todo. All lines already that kind = remove it.
  // Only the beginning of each line changes (its colors stay where they are).
  function toggleList(kind) {
    const sl = selectedLines();
    const isKind = (l) => {
      const m = l.match(LIST);
      if (!m) return false;
      return kind === 'number' ? !!m[3] : kind === 'todo' ? (m[2] === '☐ ' || m[2] === '☑ ') : m[2] === '• ';
    };
    // (an empty line alone gets the sign: "Liste" on a new line starts a list)
    const filled = sl.lines.filter((l) => l.trim());
    const all = filled.length > 0 && filled.every(isKind);
    const edits = [];
    let n = 0;
    let at = sl.start;
    let total = 0;                                         // how much the text grew
    let old0 = 0;
    let head0 = 0;
    sl.lines.forEach((l, i) => {
      const m = l.match(LIST);
      const indentStr = m ? m[1] : l.match(/^[ \t]*/)[0];
      const oldHead = m ? m[0] : indentStr;
      let head = oldHead;
      if (all) head = indentStr;
      else if (l.trim() || sl.lines.length === 1) {        // empty line in a block: stays empty
        n += 1;
        head = indentStr + (kind === 'number' ? `${n}. ` : kind === 'todo' ? '☐ ' : '• ');
      }
      if (head !== oldHead) edits.push({ s: at, e: at + oldHead.length, text: head });
      if (i === 0) { old0 = oldHead.length; head0 = head.length; }
      total += head.length - oldHead.length;
      at += l.length + 1;
    });
    if (!edits.length) return;
    if (sl.lines.length > 1) { replaceMany(edits, sl.start, sl.end + total); return; }
    // One line: the cursor stays on the same letter (after the new sign if it was in the old one)
    const move = (x) => (x <= sl.start + old0 ? sl.start + head0 : x + total);
    replaceMany(edits, move(sl.sel.start), move(sl.sel.end));
  }

  // More / less indented (4 spaces)
  function indent(more) {
    const sl = selectedLines();
    const edits = [];
    let at = sl.start;
    let total = 0;
    sl.lines.forEach((l) => {
      if (more) { edits.push({ s: at, e: at, text: '    ' }); total += 4; }
      else {
        const m = l.match(/^( {1,4}|\t)/);
        if (m) { edits.push({ s: at, e: at + m[0].length, text: '' }); total -= m[0].length; }
      }
      at += l.length + 1;
    });
    if (!edits.length) return;
    if (sl.lines.length > 1) replaceMany(edits, sl.start, sl.end + total);
    else replaceMany(edits, Math.max(sl.start, sl.sel.start + total));
  }

  // Titre: the line in CAPITALS (again = back to normal). Same length = colors stay.
  function toggleTitle() {
    const sl = selectedLines();
    const text = sl.lines.join('\n');
    const upper = text.toLocaleUpperCase('fr');
    const out = text === upper
      ? text.toLocaleLowerCase('fr').replace(/(^|\n)([ \t]*)(\S)/g, (m, a, b, c) => a + b + c.toLocaleUpperCase('fr'))
      : upper;
    if (out === text) return;
    // Line by line, so a line that changes length does not move the colors of the others
    const outLines = out.split('\n');
    const edits = [];
    let at = sl.start;
    let grow = 0;                                          // how much the text grows (only the lines we change)
    sl.lines.forEach((l, i) => {
      const o = outLines[i];
      // A line with a picture (U+FFFC) that would change length is left as it is:
      // the picture's mark would be lost. Same length = the marks stay, so it is fine.
      const keepsPicture = !l.includes(OBJ) || (o !== undefined && o.length === l.length);
      if (o !== undefined && o !== l && keepsPicture) {
        edits.push({ s: at, e: at + l.length, text: o });
        grow += o.length - l.length;
      }
      at += l.length + 1;
    });
    if (!edits.length) return;
    replaceMany(edits, sl.sel.start, sl.sel.end + grow);
  }

  function insertDate() {
    const d = new Date().toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' });
    const s = getSel();
    replaceRange(s.start, s.end, `— ${d} —`);
  }

  // Enter: always ours (the browser would add <div> / <br>).
  // Inside a list: next item. On an empty item: end of the list.
  function enter() {
    const v = model.text;
    const sel = getSel();
    if (sel.start !== sel.end) { replaceRange(sel.start, sel.end, '\n'); revealCaret(); return; }
    const pos = sel.start;
    const ls = lineStartAt(v, pos);
    const m = v.slice(ls, pos).match(LIST);
    if (!m) { replaceRange(pos, pos, '\n'); revealCaret(); return; }
    const rest = v.slice(ls + m[0].length, lineEndAt(v, pos));
    if (!rest.trim() && pos >= ls + m[0].length) {
      // Empty item: indented → one step back; else the list ends
      if (m[1]) {
        const less = m[1].replace(/^( {1,4}|\t)/, '');
        replaceRange(ls, ls + m[1].length, less, lineEndAt(v, pos) - m[1].length + less.length);
      } else replaceRange(ls, ls + m[0].length, '');
      return;
    }
    const next = m[3] ? `${Number(m[3]) + 1}${m[2].trim().slice(-1)} ` : m[2] === '☑ ' ? '☐ ' : m[2];
    replaceRange(pos, pos, `\n${m[1]}${next}`);
    revealCaret();
  }

  // Shortcuts while typing: "- " → "• ", "[] " → "☐ ", "->" → "→", "=>" → "⇒"
  function smartKeys(ch, pos) {
    const v = model.text;
    if (ch === ' ') {
      const ls = lineStartAt(v, pos);
      const before = v.slice(ls, pos);
      let m = before.match(/^([ \t]*)[-*] $/);
      if (m) { edit(() => replaceRange(ls + m[1].length, pos, '• ')); return; }
      m = before.match(/^([ \t]*)\[ ?\] $/);
      if (m) { edit(() => replaceRange(ls + m[1].length, pos, '☐ ')); return; }
      m = before.match(/^([ \t]*)\[[xX]\] $/);
      if (m) edit(() => replaceRange(ls + m[1].length, pos, '☑ '));
    } else if (ch === '>' && pos >= 2) {
      const two = v.slice(pos - 2, pos);
      if (two === '->') edit(() => replaceRange(pos - 2, pos, '→'));
      else if (two === '=>') edit(() => replaceRange(pos - 2, pos, '⇒'));
    }
  }


  // --- 6b-6. COLORS: "Couleur" (text color) and "Stabilo" (highlighter) ---
  const curBar = nbBar.querySelector('[data-nb-curbar]');
  const hlBtn = nbBar.querySelector('[data-nb="stabilo"]');
  const hlDot = nbBar.querySelector('[data-nb-hldot]');
  const clearBtn = nbBar.querySelector('[data-nb="uncolor"]');
  const NB_TIP = 'bm-nb-tip';
  let pending = null;          // color chosen with only a cursor: { c, at, text } → the next letters typed
  let stabilo = null;          // Stabilo mode: a highlight color, or 'erase' (Gomme); null = off
  let stTimer = 0;
  let pointerDown = false;
  let popOpen = null;          // the open color window: 'colors' | 'stabilo' | null

  // The small bar under the "A" shows the color she is writing with
  function updateCurColor() {
    const s = lastSel || { start: model.text.length, end: model.text.length };
    let c = null;
    if (pending) c = pending.c;
    else {
      const at = s.end > s.start ? s.start : s.start - 1;
      const m = model.marks.find((x) => x[2] === 'c' && x[0] <= at && x[1] > at);
      c = m ? m[3] : null;
    }
    curBar.style.background = c ? `var(--nb-c-${c})` : '';
  }

  // Couleur: the selection gets the color; with only a cursor, the next letters do
  function setTextColor(c) {
    const s = getSel();
    if (s.end > s.start) {
      edit(() => setModelSel(model.text, applyMark(model.marks, s.start, s.end, 'c', c), s.start, s.end));
    } else {
      if (document.activeElement !== textEl) { textEl.focus({ preventScroll: true }); setSel(s.start); }
      pending = { c, at: s.start, text: model.text };
    }
    updateCurColor();
  }

  function clearColors() {
    const s = getSel();
    if (s.end <= s.start) return;
    edit(() => {
      const m = applyMark(applyMark(model.marks, s.start, s.end, 'c', null), s.start, s.end, 'h', null);
      setModelSel(model.text, m, s.start, s.end);
    });
    updateCurColor();
  }

  function stabiloOn(v) {
    stabilo = v;
    notebook.dataset.stabilo = v;
    hlBtn.setAttribute('aria-pressed', 'true');
    hlBtn.title = 'Stabilo actif : touche ici (ou Échap) pour arrêter';
    hlDot.style.background = v === 'erase' ? '' : `var(--nb-h-${v})`;
    hlDot.classList.toggle('is-erase', v === 'erase');
    try {
      if (!localStorage.getItem(NB_TIP)) {
        localStorage.setItem(NB_TIP, '1');
        if (BM.toast) BM.toast('Stabilo : sélectionne du texte pour le surligner.');
      }
    } catch (e) { /* ignore */ }
    stabiloApply();                                      // text already selected: at once
  }

  function stabiloOff() {
    stabilo = null;
    clearTimeout(stTimer);
    delete notebook.dataset.stabilo;
    hlBtn.setAttribute('aria-pressed', 'false');
    hlBtn.title = 'Stabilo (surligneur)';
    hlDot.style.background = '';
    hlDot.classList.remove('is-erase');
  }

  // Stabilo mode: the selection she just made gets the highlight, the cursor goes to its end
  function stabiloApply() {
    clearTimeout(stTimer);
    if (!stabilo || !nbOn || composing || !selInPage()) return;
    const s = getSel();
    if (s.end <= s.start) return;
    const value = stabilo === 'erase' ? null : stabilo;
    edit(() => setModelSel(model.text, applyMark(model.marks, s.start, s.end, 'h', value), s.end, s.end));
  }

  function openPop(name) {
    if (popOpen === name) { closePop(); return; }
    closePop();
    const pop = nbBar.querySelector(`[data-nb-pop="${name}"]`);
    const btn = nbBar.querySelector(`[data-nb="${name}"]`);
    if (name === 'colors') {
      const s = getSel();
      clearBtn.disabled = !(s.end > s.start);
    }
    pop.style.setProperty('--pop-x', '6px');             // measured at the left: its full width
    pop.hidden = false;
    // Under its button, but never out of the toolbar on the right
    const max = nbBar.clientWidth - pop.offsetWidth - 6;
    pop.style.setProperty('--pop-x', `${Math.max(6, Math.min(btn.offsetLeft, max))}px`);
    pop.style.setProperty('--pop-y', `${btn.offsetTop + btn.offsetHeight + 8}px`);
    btn.setAttribute('aria-expanded', 'true');
    popOpen = name;
  }

  function closePop() {
    if (!popOpen) return;
    nbBar.querySelector(`[data-nb-pop="${popOpen}"]`).hidden = true;
    nbBar.querySelector(`[data-nb="${popOpen}"]`).setAttribute('aria-expanded', 'false');
    popOpen = null;
  }

  // Escape (part 10): first the color window, then the Stabilo mode
  function nbEscape() {
    if (popOpen) { closePop(); return true; }
    if (stabilo) { stabiloOff(); return true; }
    return false;
  }

  // A tap outside the color window closes it
  document.addEventListener('pointerdown', (e) => {
    if (!popOpen) return;
    const pop = nbBar.querySelector(`[data-nb-pop="${popOpen}"]`);
    const btn = nbBar.querySelector(`[data-nb="${popOpen}"]`);
    if (pop.contains(e.target) || btn.contains(e.target)) return;
    closePop();
  }, true);


  // --- 6b-7. TYPING: the browser types, we read it back ---
  // After typing (not while a word is being built): clean the page, color, shortcuts
  function afterTyping(r, inputEvent) {
    const sel = getSel(r);
    // (all text deleted: the browser leaves a <br>; an empty box shows the help text again)
    if (r.dirty || (!model.text && textEl.firstChild)) { paint(); setSel(sel.start, sel.end); }
    if (pending) {
      // Letters typed where she chose the color: they get it
      const t = model.text;
      const added = t.length - pending.text.length;
      const s0 = sel.start - added;
      if (added > 0 && sel.start === sel.end && s0 === pending.at &&
          t.slice(0, s0) === pending.text.slice(0, s0) && t.slice(sel.start) === pending.text.slice(s0)) {
        commit(t, applyMark(model.marks, s0, sel.start, 'c', pending.c));
        paint();
        setSel(sel.start);
      }
      pending = null;
      updateCurColor();
    }
    if (inputEvent && inputEvent.inputType === 'insertText' && inputEvent.data && sel.start === sel.end) {
      smartKeys(inputEvent.data, sel.start);
    }
  }

  textEl.addEventListener('input', (e) => {
    if (!notes || !nbOn) return;
    const r = readDom();
    commit(r.text, cleanMarks(r.marks, r.text));
    scheduleSave();
    typingSoon();
    if (!composing && !e.isComposing) afterTyping(r, e);
    emitChange('input');
  });

  textEl.addEventListener('compositionstart', () => { composing = true; });
  textEl.addEventListener('compositionend', () => {
    composing = false;
    // The word is finished: now the page may be cleaned / colored
    setTimeout(() => {
      if (!notes || !nbOn || composing) return;
      const r = readDom();
      commit(r.text, cleanMarks(r.marks, r.text));
      afterTyping(r, null);
    }, 0);
  });

  textEl.addEventListener('beforeinput', (e) => {
    const t = e.inputType || '';
    if (t === 'historyUndo' || t === 'historyRedo') {      // iPad: shake / 3 fingers, menu Édition
      e.preventDefault();
      if (t === 'historyUndo') undo(); else redo();
    } else if (t.startsWith('format')) {
      e.preventDefault();                                  // no bold / italic from the browser
    } else if ((t === 'insertParagraph' || t === 'insertLineBreak') && !e.isComposing && !composing) {
      e.preventDefault();
      edit(enter);
    }
  });

  textEl.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = (e.key || '').toLowerCase();
    if (mod && !e.altKey && (k === 'z' || k === 'y')) {
      // Our undo (and not the "Annuler" of a message, js/common.js)
      e.preventDefault();
      e.stopPropagation();
      if (k === 'y' || e.shiftKey) redo(); else undo();
      return;
    }
    if (mod && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); return; }
    if (e.key === 'Enter' && !e.isComposing && !composing && e.keyCode !== 229) {
      e.preventDefault();
      edit(enter);
      return;
    }
    // Tab / Shift+Tab: indent (only on list lines or several lines, so Tab still leaves the field elsewhere)
    if (e.key !== 'Tab' || mod || e.altKey || !nbOn) return;
    const v = model.text;
    const sel = getSel();
    const several = v.slice(sel.start, sel.end).includes('\n');
    if (!several && !LIST.test(v.slice(lineStartAt(v, sel.start)))) return;
    e.preventDefault();
    edit(() => indent(!e.shiftKey));
  });

  // Paste: plain text only (pictures go to the pictures module, if there is one)
  const imageFiles = (dt) => {
    if (!dt) return [];
    let files = Array.from(dt.files || []);
    if (!files.length && dt.items) files = Array.from(dt.items).filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean);
    return files.filter((f) => /^image\//.test(f.type || ''));
  };

  textEl.addEventListener('paste', (e) => {
    if (!nbOn || !notes) return;
    const cd = e.clipboardData;
    if (!cd) return;
    const files = imageFiles(cd);
    if (files.length && api.onPasteImages) {
      let took = false;
      try { took = api.onPasteImages(files) === true; } catch (err) { took = false; }
      if (took) { e.preventDefault(); return; }
    }
    e.preventDefault();
    const text = (cd.getData('text/plain') || '').replace(/\r\n?/g, '\n').split(OBJ).join('');
    if (!text) return;
    const s = getSel();
    edit(() => replaceRange(s.start, s.end, text));
    revealCaret();
  });

  // Files dragged on the page: never opened or put in the text as they are
  const hasFiles = (dt) => !!dt && Array.from(dt.types || []).includes('Files');
  textEl.addEventListener('dragover', (e) => { if (hasFiles(e.dataTransfer)) e.preventDefault(); });
  textEl.addEventListener('drop', (e) => {
    if (!hasFiles(e.dataTransfer)) {
      // Dragged text: the browser must NEVER insert it (it could carry HTML).
      // We insert only its plain text, the same way as a paste.
      e.preventDefault();
      if (!nbOn || !notes) return;
      const plain = ((e.dataTransfer && e.dataTransfer.getData('text/plain')) || '').replace(/\r\n?/g, '\n').split(OBJ).join('');
      if (!plain) return;
      // The place under the pointer (else where the cursor is)
      let at = null;
      try {
        let node = null;
        let off = 0;
        if (document.caretPositionFromPoint) {
          const c = document.caretPositionFromPoint(e.clientX, e.clientY);
          if (c) { node = c.offsetNode; off = c.offset; }
        } else if (document.caretRangeFromPoint) {
          const c = document.caretRangeFromPoint(e.clientX, e.clientY);
          if (c) { node = c.startContainer; off = c.startOffset; }
        }
        if (node && textEl.contains(node)) at = pointToPos(readDom(), node, off);
      } catch (err) { at = null; }
      if (at === null) at = getSel().end;
      at = clamp(at, 0, model.text.length);
      // Text dragged from this very page (its own selection) = moved, not copied
      const sel = selInPage() ? getSel() : null;
      const same = !!sel && sel.end > sel.start && plain === model.text.slice(sel.start, sel.end);
      if (same && at >= sel.start && at <= sel.end) return;     // dropped on itself: nothing to do
      if (same) {
        const caret = at > sel.end ? at : at + plain.length;
        edit(() => replaceMany([{ s: at, e: at, text: plain }, { s: sel.start, e: sel.end, text: '' }], caret, caret));
      } else {
        edit(() => replaceRange(at, at, plain));
      }
      return;
    }
    e.preventDefault();
    const files = imageFiles(e.dataTransfer);
    if (files.length && api.onDropImages && nbOn) { try { api.onDropImages(files, e); } catch (err) { /* ignore */ } }
  });

  // The cursor moved: remember it, the "A" color, Stabilo after a selection
  let selFrame = 0;
  document.addEventListener('selectionchange', () => {
    if (!nbOn || selFrame || !selInPage()) return;
    selFrame = requestAnimationFrame(() => {
      selFrame = 0;
      if (!nbOn || !selInPage()) return;
      lastSel = getSel();
      if (pending && !composing && model.text === pending.text && (lastSel.start !== pending.at || lastSel.end !== pending.at)) pending = null;
      updateCurColor();
      if (stabilo) {
        clearTimeout(stTimer);
        // Tablet: the selection handles give no "finger up" → wait until she stops
        if (lastSel.end > lastSel.start && !pointerDown) stTimer = setTimeout(stabiloApply, 700);
      }
    });
  });

  textEl.addEventListener('pointerdown', () => { pointerDown = true; clearTimeout(stTimer); });
  const pointerEnd = () => {
    if (!pointerDown) return;
    pointerDown = false;
    if (stabilo) setTimeout(stabiloApply, 30);           // mouse: the selection is finished now
  };
  document.addEventListener('pointerup', pointerEnd);
  document.addEventListener('pointercancel', () => { pointerDown = false; });

  // Tap on ☐ / ☑ (at the start of a line) = tick / untick
  textEl.addEventListener('click', () => {
    if (!nbOn || !selInPage()) return;
    const sel = getSel();
    if (sel.start !== sel.end) return;
    const v = model.text;
    const pos = sel.start;
    const ls = lineStartAt(v, pos);
    const m = v.slice(ls).match(/^([ \t]*)(☐|☑) /);
    if (!m) return;
    const box = ls + m[1].length;
    if (pos < box || pos > box + 2) return;            // not on the box
    const end = lineEndAt(v, box);
    edit(() => replaceRange(box, box + 1, m[2] === '☐' ? '☑' : '☐', end));   // cursor at the end of that line
  });

  nbBar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nb]');
    if (!b) return;
    const k = b.dataset.nb;
    if (k === 'smaller' || k === 'bigger') {
      nbSize = Math.max(0, Math.min(NB_SIZES.length - 1, nbSize + (k === 'bigger' ? 1 : -1)));
      try { localStorage.setItem(NB_KEY, JSON.stringify({ size: nbSize })); } catch (err) { /* ignore */ }
      applySize();
      nbRefresh();
      return;
    }
    if (k === 'focus') { nbSetFocus(!nbIsFocus()); return; }
    if (k === 'draw') { setDrawing(!drawingOn()); return; }   // part 6c
    if (!nbOn || !notes) return;
    if (k === 'bullet' || k === 'number' || k === 'todo') edit(() => toggleList(k));
    else if (k === 'title') edit(toggleTitle);
    else if (k === 'indent') edit(() => indent(true));
    else if (k === 'outdent') edit(() => indent(false));
    else if (k === 'arrow') { const s = getSel(); edit(() => replaceRange(s.start, s.end, '→ ')); }
    else if (k === 'date') edit(insertDate);
    else if (k === 'colors') openPop('colors');
    else if (k === 'stabilo') {
      if (stabilo) { stabiloOff(); closePop(); } else openPop('stabilo');
    } else if (k === 'color') { closePop(); setTextColor(b.dataset.v || null); }
    else if (k === 'uncolor') { closePop(); clearColors(); }
    else if (k === 'hl') { closePop(); stabiloOn(b.dataset.v); }
  });
  // The toolbar buttons must not take the focus away from the text (keyboard stays open on the tablet)
  nbBar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-nb]') && e.target.closest('[data-nb]').dataset.nb !== 'focus') e.preventDefault();
  });

  // Word count + ticked boxes
  function count() {
    const v = model.text.split(OBJ).join(' ');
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
    nbFrame = requestAnimationFrame(() => { nbFrame = 0; count(); });
  }
  // (The page grows by itself with its text: only the count to update)
  function nbRefresh(top) {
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
    closePop();
    if (on && nbOn && !drawingOn()) textEl.focus({ preventScroll: true });
    placeInkSoon();                                   // the drawings follow the new size (part 6c)
  }

  // --- 6b-8. BM.notebook: the door for the pictures module (see the top of 6b) ---
  const api = {
    el: textEl,
    pageEl,
    getModel: () => ({ text: model.text, marks: model.marks.map((m) => m.slice()) }),
    setModel: (text, marks, opts) => {
      text = String(text || '');
      const sel = getSel();
      return edit(() => setModelSel(text, marks || [], Math.min(sel.start, text.length), Math.min(sel.end, text.length), opts));
    },
    getSel: () => getSel(),
    setSel: (s, e) => { if (nbOn) setSel(s, e); },
    replaceRange: (s, e, text) => edit(() => replaceRange(s, e, String(text || ''))),
    mark: (s, e, kind, value) => edit(() => {
      const sel = getSel();
      setModelSel(model.text, applyMark(model.marks, s, e, kind, value || null), sel.start, sel.end);
    }),
    insertAnchor: (picId, pos, opts) => {
      if (!picId) return -1;
      const at = pos === undefined || pos === null ? getSel().start : clamp(Number(pos) || 0, 0, model.text.length);
      const ok = edit(() => {
        const r = replaceIn(model.text, model.marks, at, at, OBJ);
        setModelSel(r.text, r.marks.concat([[at, at + 1, 'i', String(picId)]]), at + 1, undefined, opts);
      });
      return ok ? at : -1;
    },
    anchorPos: (picId) => {
      const m = model.marks.find((x) => x[2] === 'i' && x[3] === String(picId));
      return m ? m[0] : -1;
    },
    removeAnchor: (picId, opts) => {
      const at = api.anchorPos(picId);
      if (at < 0) return false;
      return edit(() => replaceRange(at, at + 1, '', undefined, undefined, opts));
    },
    snapshot: () => pushSnap(),
    undo: () => undo(),
    redo: () => redo(),
    onChange: (fn) => { if (typeof fn === 'function') changeFns.push(fn); },
    record: () => notes,
    key: () => editKey,
    // Save the note NOW → a Promise (true = saved). Used before deleting unused photo files.
    flushSave: () => flushSave(),
    contentChanged: () => { if (notes) { scheduleSave(); nbRefreshSoon(); } },
    makeAnchor: null,
    afterRender: null,
    onPasteImages: null,
    onDropImages: null,
    getExtra: null,
    setExtra: null
  };
  // Hooks the pictures module set before this file ran are kept
  const early = BM.notebook || {};
  ['makeAnchor', 'afterRender', 'onPasteImages', 'onDropImages', 'getExtra', 'setExtra'].forEach((h) => {
    if (typeof early[h] === 'function') api[h] = early[h];
  });
  BM.notebook = api;

  setEditable(false);
  applySize();
  window.addEventListener('resize', nbRefreshSoon);
  document.dispatchEvent(new CustomEvent('bm:notebook-ready', { detail: api }));

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // Leaving the page or hiding the app: save right away
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });


  /* ---------- 6c. "DESSINER" IN ÉCRIRE: a drawing layer ON the typed notes ----------
     (owner asked: "a button in Écrire to draw with every À la main feature,
      a version that combines both")
     The colored "Dessiner" button of the notebook bar turns it on:
       - the board's tools (stylo, surligneur, gomme, 7 colors, 3 sizes, ↶ ↷,
         Touches multiples, trait droit, 2-finger tap = undo, palm rejection,
         eraser end of the stylus) appear under the notebook bar
       - the pen draws over the text and its pictures; 2 fingers scroll the notes
       - on again "Dessiner" (now "Taper") = back to typing; the drawings stay
     It is a second BM.createBoard in "overlay" mode (js/board.js): transparent,
     one page exactly as big as the text, no zoom / photos / pages.
     Saved in the note record as notes.ink = { pages: [{ strokes }] } (synced
     like the rest of the note). The x / y of the drawings are on a board 1200
     wide, like À la main: they follow the width of the page.
     The page grows so the lowest drawing is always on it (--nb-ink-bottom). */
  const inkHost = document.createElement('div');
  pageEl.appendChild(inkHost);
  const inkBarHost = document.createElement('div');
  inkBarHost.className = 'notebook__inkbar';
  nbBar.after(inkBarHost);
  const ink = BM.createBoard ? BM.createBoard(inkHost, {
    overlay: true,
    barHost: inkBarHost,
    onChange: (d) => {
      if (!notes) return;
      notes.ink = d.pages.some((p) => p.strokes.length) ? d : null;
      scheduleSave();
      placeInkSoon();
    },
    // 2 fingers on the drawing layer: the notes scroll
    scroll: (dy) => {
      if (nbIsFocus()) textEl.scrollTop += dy;
      else window.scrollBy(0, dy);
    }
  }) : null;

  function drawingOn() {
    return !!ink && ink.isActive();
  }

  function setDrawing(on) {
    if (!ink) return;
    on = !!on && !!notes && !loadFailed;
    ink.setActive(on);
    notebook.classList.toggle('is-drawing', on);
    const b = notebook.querySelector('[data-nb="draw"]');
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Revenir au clavier (les dessins restent)' : 'Dessiner sur tes notes (stylo, surligneur, gomme…)';
    notebook.querySelector('[data-nb-draw-label]').textContent = on ? 'Taper' : 'Dessiner';
    if (on) {
      closePop();
      try { textEl.blur(); } catch (e) { /* ignore */ }   // the tablet keyboard closes
      placeInk();
    }
  }

  // The layer sits exactly on the text (and scrolls with it in "Agrandir")
  function placeInk() {
    if (!ink) return;
    const w = textEl.clientWidth;
    if (!w) return;                                         // hidden (À la main, another tab)
    const bottom = Math.ceil(ink.inkBottom() * (w / 1200));
    textEl.classList.toggle('has-ink', bottom > 0);
    textEl.style.setProperty('--nb-ink-bottom', `${bottom}px`);
    // (the room set just above may have changed the text height: measure after it)
    inkHost.style.left = `${textEl.offsetLeft}px`;
    inkHost.style.top = `${textEl.offsetTop}px`;
    inkHost.style.width = `${w}px`;
    inkHost.style.height = `${Math.max(textEl.scrollHeight, 1)}px`;
    const y = nbIsFocus() ? textEl.scrollTop : 0;
    inkHost.style.transform = y ? `translateY(${-y}px)` : '';
    ink.ensureFresh();
  }
  let inkFrame = 0;
  function placeInkSoon() {
    if (inkFrame || !ink) return;
    inkFrame = requestAnimationFrame(() => { inkFrame = 0; placeInk(); });
  }
  if (ink) {
    if (window.ResizeObserver) new ResizeObserver(placeInkSoon).observe(textEl);
    window.addEventListener('resize', placeInkSoon);
    textEl.addEventListener('scroll', () => {
      if (!nbIsFocus()) return;
      const y = textEl.scrollTop;
      inkHost.style.transform = y ? `translateY(${-y}px)` : '';
    }, { passive: true });
    api.onChange(() => placeInkSoon());                     // the text grew / shrank
    // "Agrandir": a side scroll tab (like the iPad) — slide it to travel through long notes
    if (BM.scrollTab) {
      const nbTab = BM.scrollTab(pageEl, {
        get: () => ({ top: textEl.scrollTop, max: Math.max(0, textEl.scrollHeight - textEl.clientHeight), view: textEl.clientHeight }),
        set: (top) => { textEl.scrollTop = top; }
      });
      nbTab.el.classList.add('scrolltab--notes');
      textEl.addEventListener('scroll', () => { if (nbIsFocus()) nbTab.update(true); }, { passive: true });
      if (window.ResizeObserver) new ResizeObserver(() => nbTab.update(false)).observe(textEl);
      api.onChange(() => requestAnimationFrame(() => nbTab.update(false)));
    }
    // The ink toolbar sticks just under the notebook bar
    const barH = () => notebook.style.setProperty('--nb-bar-h', `${nbBar.offsetHeight}px`);
    if (window.ResizeObserver) new ResizeObserver(barH).observe(nbBar);
    barH();
  }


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
  // Board pages with something on them (a line or a photo)
  const strokesOf = (n) => (n.board && Array.isArray(n.board.pages)
    ? n.board.pages.filter((p) => p && ((p.strokes && p.strokes.length) || (Array.isArray(p.images) && p.images.length))).length : 0);

  // (a picture in the text = the character U+FFFC: it counts as "something written")
  function noteIsEmpty(n) {
    return !n || (!String(n.title || '').trim() && !String(n.text || '').trim() && !strokesOf(n) &&
      !(Array.isArray(n.pics) && n.pics.length) &&
      // drawings made with "Dessiner" on the typed notes (part 6c) count too
      !(n.ink && Array.isArray(n.ink.pages) && n.ink.pages.some((p) => p && Array.isArray(p.strokes) && p.strokes.length)));
  }

  // Text without the picture anchors (U+FFFC), for titles, previews and search
  const plainText = (text) => String(text || '').split('\uFFFC').join('');

  // First written line, without the list sign ("• ", "1. ", "☐ ")
  function firstLine(text) {
    const line = plainText(text).split('\n').map((l) => l.replace(/^[ \t]*(• |☐ |☑ |\d+[.)] )?/, '').trim()).find(Boolean);
    return line ? (line.length > 60 ? `${line.slice(0, 58)}…` : line) : '';
  }

  // The name shown: her name for it, else the first line, else "Dessin" / "Note sans titre"
  function noteTitle(n) {
    return String(n.title || '').trim() || firstLine(n.text) || (strokesOf(n) ? 'Dessin sans titre'
      : Array.isArray(n.pics) && n.pics.length ? 'Image sans titre' : 'Note sans titre');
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
    ['title', 'text', 'marks', 'pics', 'board', 'ink', 'mode', 'branchId', 'testId', 'createdAt'].forEach((k) => { rec[k] = n[k]; });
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
    releaseAssets();                                        // photos of this note: files cleaned, memory freed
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
    let lines = plainText(n.text).split('\n').map((l) => l.trim()).filter(Boolean);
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


  /* ---------- 6z. THE TEST'S OBJECTIFS (written in the Agenda, js/objectifs.js) ----------
     Text + photos of the objectifs sheet, under the description of the test. */
  const goalsBox = $('[data-item-goals]');
  let goalsShown = [];
  let goalsFor = null;

  function showGoals(test) {
    if (!goalsBox) return;
    goalsFor = test ? test.id : null;
    goalsShown = [];
    if (BM.objectifs) BM.objectifs.release();
    const text = test ? String(test.objectives || '') : '';
    $('[data-item-goals-text]').textContent = text;
    $('[data-item-goals-text]').hidden = !text;
    $('[data-item-goals-thumbs]').innerHTML = '';
    goalsBox.hidden = !text;
    if (!test || !BM.objectifs) return;
    const id = test.id;
    BM.objectifs.list(id).then((list) => {
      if (goalsFor !== id) return;
      goalsShown = list;
      $('[data-item-goals-thumbs]').innerHTML = BM.objectifs.thumbsHtml(list, {});
      goalsBox.hidden = !text && !list.length;
    });
  }

  if (goalsBox) goalsBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-goal-view]');
    if (b && BM.objectifs) BM.objectifs.view(goalsShown, Number(b.dataset.goalView));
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
      // Everything that comes from a saved file record (maybe synced) is escaped
      const type = String(d.type || '');
      const isImage = type.startsWith('image/');
      const name = escapeHtml(d.name);
      const id = escapeHtml(d.id);
      const url = escapeHtml(d.url);
      let preview;
      if (isImage) {
        preview = `<button class="doc__thumb" type="button" data-doc-view="${id}" aria-label="Agrandir ${name}"><img src="${url}" alt="" loading="lazy"></button>`;
      } else if (type === 'application/pdf') {
        // Only a real PDF gets a link
        preview = `<a class="doc__thumb doc__thumb--file" href="${url}" target="_blank" rel="noopener noreferrer">${icon('file')}<span>PDF</span></a>`;
      } else {
        // Any other type: a plain label, nothing to click
        preview = `<span class="doc__thumb doc__thumb--file">${icon('file')}<span>Fichier</span></span>`;
      }
      return `
        <li class="doc" data-doc-id="${id}">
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
    const id = escapeHtml(d.id);
    return confirmDocId === d.id
      ? `<div class="doc__confirm"><span>Supprimer ?</span>
           <button class="btn btn--ghost btn--sm" type="button" data-doc-cancel>Non</button>
           <button class="btn btn--danger btn--sm" type="button" data-doc-delete="${id}">Oui</button></div>`
      : `<button class="icon-btn doc__del" type="button" data-doc-ask="${id}" aria-label="Supprimer ${name}">${icon('trash')}</button>`;
  }

  // The temporary address of a saved file. A PDF always gets the type application/pdf
  // (so the browser never opens it as something else, like a web page).
  function docObjectUrl(rec) {
    const blob = rec.type === 'application/pdf' ? new Blob([rec.blob], { type: 'application/pdf' }) : rec.blob;
    return URL.createObjectURL(blob);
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
        const url = docObjectUrl(f);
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
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';                                // JPEG has no transparency: white, not black
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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
    const chosen = Array.from(docInput.files || []);
    docInput.value = '';
    // A file over 25 Mo is refused (the others are kept)
    const files = chosen.filter((f) => f.size <= 25 * 1024 * 1024);
    const refused = chosen.length - files.length;
    if (refused) BM.toast(refused > 1 ? `${refused} fichiers refusés : 25 Mo au maximum.` : 'Fichier refusé : 25 Mo au maximum.');
    if (!files.length || !currentItem) return;
    const key = currentItem.key;
    if (!refused) BM.toast(files.length > 1 ? `Ajout de ${files.length} documents…` : 'Ajout du document…');
    files.reduce((chain, file) => chain
      .then(() => shrinkImage(file))
      .then((small) => NDB.addFile(key, small))
      .then((record) => {
        if (!currentItem || currentItem.key !== key) return;
        const url = docObjectUrl(record);
        docUrls.push(url);
        docs.push(Object.assign({}, record, { url }));
        renderDocs();
      }), Promise.resolve())
      .then(() => {
        const done = files.length > 1 ? 'Documents ajoutés !' : 'Document ajouté !';
        BM.toast(refused ? `${done} (${refused} refusé${refused > 1 ? 's' : ''} : plus de 25 Mo)` : done);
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
            removed.url = docObjectUrl(removed);   // the old address was freed when she left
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
  let lightOne = null;         // one photo of the notebook (double tap), instead of the documents

  function images() {
    return lightOne ? [lightOne] : docs.filter((d) => d.type.startsWith('image/'));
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
    lightOne = null;
    // (the big notes / big board stay open: they need this class too)
    if (!nbIsFocus() && !(board && board.isFocus())) document.body.classList.remove('board-open');
  }

  // A photo of the notebook in big (js/note-page-images.js, double tap)
  api.openPhoto = (url, name) => {
    if (!url) return;
    lightOne = { id: '', url, name: String(name || 'Image') };
    openLightbox('');
  };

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
    if (document.querySelector('dialog[open]')) return;        // a window is open: it closes by itself
    if (nbEscape()) return;                                    // color window / Stabilo mode (part 6b)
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
