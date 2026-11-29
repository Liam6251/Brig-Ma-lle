/* =============================================================
   BRIG MAËLLE · "Révision" page script
   1. Setup (data, helpers)
   2. Matching sheets to branches
   3. Dates ("jeu. 10 déc." + "dans 3 jours")
   4. View 1: branches + the panel with the sheets
   5. View 2: one sheet, block by block
   6. Navigation (the address #branche-ID / #fiche-ID)
   The branches come from js/data.js (made in "Mes branches").
   The sheets come from js/revisions.js (written by Liam).
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const D = BM.data;
  if (!D) return;

  /* ---------- 1. SETUP ---------- */
  let data = D.load();
  let lastBranchId = null;   // the last branch she opened (for the "back" button)
  const sheets = Array.isArray(BM.revisions) ? BM.revisions : [];
  const example = BM.revisionExample || null;
  const showExample = !!(example && BM.revisionSettings && BM.revisionSettings.showExample);

  const $ = (selector) => document.querySelector(selector);
  const hubView = $('[data-view="hub"]');
  const ficheView = $('[data-view="fiche"]');
  const panel = $('[data-panel]');
  const branchesEl = $('[data-branches]');
  const fichesEl = $('[data-fiches]');
  const blocksEl = $('[data-blocks]');

  // Smooth scrolling, except if the system asks for less motion
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollMode = reduceMotion ? 'auto' : 'smooth';

  // User text must never be read as HTML: "<" becomes "&lt;" etc.
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Text of a sheet: escape it, then **bold** and ==highlight==
  function rich(text) {
    return escapeHtml(text || '')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/==(.+?)==/g, '<mark>$1</mark>');
  }

  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;


  /* ---------- 2. MATCHING SHEETS TO BRANCHES ----------
     "Français", "francais" and " FRANÇAIS " all become "francais". */
  function normalize(name) {
    return String(name || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  // The sheets of one branch: soonest date first, sheets without a date at the end
  function sheetsOf(branch) {
    const key = normalize(branch.name);
    return sheets
      .filter((s) => normalize(s.branch) === key)
      .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  }

  function findSheet(id) {
    if (showExample && example && id === example.id) return example;
    return sheets.find((s) => s.id === id) || null;
  }

  // The branch (of Maëlle) that a sheet belongs to, or null
  function branchOfSheet(sheet) {
    const key = normalize(sheet.branch);
    return data.branches.find((b) => normalize(b.name) === key) || null;
  }

  /* The test of a sheet.
     For now it's the "test" written in js/revisions.js.
     LATER (Agenda): when she adds a test in the Agenda, look it up here
     and return its name + date, so the sheet shows it automatically. */
  function testOf(sheet) {
    return sheet.test || null;
  }


  /* ---------- 3. DATES ---------- */
  // "2026-12-10" → a Date at midnight (local time), or null
  function parseDate(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }

  function formatDate(date, long) {
    return date.toLocaleDateString('fr-CH', long
      ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
      : { weekday: 'short', day: 'numeric', month: 'short' });
  }

  // How far the date is: "aujourd’hui", "demain", "dans 5 jours", "passé"
  function relative(date) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((date - today) / 86400000);
    if (days < 0) return { text: 'passé', state: 'past' };
    if (days === 0) return { text: 'aujourd’hui', state: 'soon' };
    if (days === 1) return { text: 'demain', state: 'soon' };
    return { text: `dans ${days} jours`, state: days <= 7 ? 'soon' : 'later' };
  }

  // Small date pill used on the sheet cards
  function datePill(sheet) {
    const date = parseDate(sheet.date);
    if (!date) return '';
    const rel = relative(date);
    return `<span class="pill pill--${rel.state}">${icon('calendar')}${formatDate(date, false)} · ${rel.text}</span>`;
  }


  /* ---------- 4. VIEW 1: BRANCHES + PANEL ---------- */
  function renderBranches(activeId) {
    const total = data.branches.length;
    $('[data-count]').textContent = total ? `(${total})` : '';
    $('[data-branches-empty]').hidden = total > 0;

    branchesEl.innerHTML = data.branches.map((b) => {
      const count = sheetsOf(b).length;
      const active = b.id === activeId;
      return `
        <li>
          <button class="rev-branch ${active ? 'is-active' : ''}" type="button" style="--hue: ${b.hue}"
                  data-branch="${escapeHtml(b.id)}" aria-pressed="${active}" aria-controls="panel-title">
            ${markSvg}
            <span class="rev-branch__text">
              <span class="rev-branch__name">${escapeHtml(b.name)}</span>
              <span class="rev-branch__count">${count ? `${count} fiche${count > 1 ? 's' : ''}` : 'Aucune fiche'}</span>
            </span>
            ${icon('chev-right')}
          </button>
        </li>`;
    }).join('');
  }

  function sheetCard(sheet) {
    const test = testOf(sheet);
    const parts = (sheet.blocks || []).filter((b) => b.type === 'heading').length;
    return `
      <li>
        <button class="fiche-card" type="button" data-sheet="${escapeHtml(sheet.id)}">
          <span class="fiche-card__icon">${icon('file')}</span>
          <span class="fiche-card__body">
            <span class="fiche-card__title">${escapeHtml(sheet.title)}</span>
            ${sheet.description ? `<span class="fiche-card__desc">${escapeHtml(sheet.description)}</span>` : ''}
            <span class="fiche-card__meta">
              ${datePill(sheet)}
              ${test ? `<span class="pill">${icon('flag')}${escapeHtml(test)}</span>` : ''}
              ${parts ? `<span class="pill pill--plain">${parts} partie${parts > 1 ? 's' : ''}</span>` : ''}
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
    const list = sheetsOf(branch);
    panel.hidden = false;
    panel.style.setProperty('--hue', branch.hue);
    $('[data-panel-title]').textContent = branch.name;
    fichesEl.innerHTML = list.map(sheetCard).join('');
    $('[data-fiches-empty]').hidden = list.length > 0;
    $('[data-open-example]').hidden = !showExample;
  }

  function showHub(branchId) {
    const branch = data.branches.find((b) => b.id === branchId) || null;
    if (branch) lastBranchId = branch.id;
    ficheView.hidden = true;
    hubView.hidden = false;
    renderBranches(branch ? branch.id : null);
    renderPanel(branch);
    document.title = (branch ? `${branch.name} · ` : '') + 'Révision · Brig Maëlle';
  }


  /* ---------- 5. VIEW 2: ONE SHEET ----------
     Each block type has its own little drawing function. */

  // Boxes ("encadrés"): label, icon and color of each kind
  const BOXES = {
    definition: { label: 'Définition', icon: 'info', hue: 215 },
    remember:   { label: 'À retenir', icon: 'star', hue: 340 },
    example:    { label: 'Exemple', icon: 'pencil', hue: 150 },
    warning:    { label: 'Attention', icon: 'alert', hue: 25 },
    tip:        { label: 'Astuce', icon: 'bulb', hue: 45 },
    vocab:      { label: 'Vocabulaire', icon: 'lang', hue: 190 },
    question:   { label: 'Teste-toi', icon: 'help', hue: 268 }
  };

  // Text or a list of items (used by most boxes)
  function textOrItems(block) {
    if (Array.isArray(block.items) && block.items.length) {
      return `<ul class="b-list">${block.items.map((i) => `<li>${rich(i)}</li>`).join('')}</ul>`;
    }
    return paragraphs(block.text);
  }

  // A line break in the text (\n) starts a new paragraph
  function paragraphs(text) {
    return String(text || '').split('\n').filter((t) => t.trim()).map((t) => `<p>${rich(t)}</p>`).join('');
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

  function showSheet(sheet) {
    const branch = sheet.branch ? branchOfSheet(sheet) : null;
    hubView.hidden = true;
    ficheView.hidden = false;
    ficheView.style.setProperty('--hue', branch ? branch.hue : 334);

    // Back button: to the branch of the sheet, else the last branch opened, else the hub
    const backTo = branch || data.branches.find((b) => b.id === lastBranchId) || null;
    $('[data-back]').dataset.backBranch = backTo ? backTo.id : '';
    $('[data-back-label]').textContent = backTo ? backTo.name : 'Révision';

    // Header
    $('[data-fiche-branch]').innerHTML = branch
      ? `${markSvg}<span>${escapeHtml(branch.name)}</span>`
      : `${icon('file')}<span>Exemple</span>`;
    $('[data-fiche-title]').textContent = sheet.title;
    const desc = $('[data-fiche-desc]');
    desc.textContent = sheet.description || '';
    desc.hidden = !sheet.description;

    const date = parseDate(sheet.date);
    $('[data-fiche-date]').innerHTML = date
      ? `${formatDate(date, true)} <span class="pill pill--${relative(date).state}">${relative(date).text}</span>`
      : '<span class="faint">Pas de date</span>';

    const test = testOf(sheet);
    $('[data-fiche-test]').innerHTML = test
      ? escapeHtml(test)
      : '<span class="faint">Pas encore lié à un test</span>';

    // Blocks (headings are numbered 1, 2, 3...)
    let n = 0;
    const headings = [];
    blocksEl.innerHTML = (sheet.blocks || []).map((block) => {
      if (block.type === 'heading') {
        n += 1;
        headings.push(block.text);
      }
      return blockHtml(block, n);
    }).join('') || '<p class="empty">Cette fiche est encore vide.</p>';

    // Sommaire: buttons that scroll to each part
    const toc = $('[data-toc]');
    toc.hidden = headings.length < 2;
    $('[data-toc-list]').innerHTML = headings.map((h, i) =>
      `<li><button class="toc__link" type="button" data-part="${i + 1}"><span class="toc__num">${i + 1}</span>${rich(h)}</button></li>`
    ).join('');

    // Previous / next sheet of the same branch
    const nav = $('[data-fiche-nav]');
    const list = branch ? sheetsOf(branch) : [];
    const index = list.findIndex((s) => s.id === sheet.id);
    const prev = index > 0 ? list[index - 1] : null;
    const next = index >= 0 && index < list.length - 1 ? list[index + 1] : null;
    nav.innerHTML =
      (prev ? `<button class="fiche-nav__btn" type="button" data-sheet="${escapeHtml(prev.id)}">${icon('chev-left')}<span><small>Fiche précédente</small>${escapeHtml(prev.title)}</span></button>` : '<span></span>') +
      (next ? `<button class="fiche-nav__btn fiche-nav__btn--next" type="button" data-sheet="${escapeHtml(next.id)}"><span><small>Fiche suivante</small>${escapeHtml(next.title)}</span>${icon('chev-right')}</button>` : '');
    nav.hidden = !prev && !next;

    document.title = `${sheet.title} · Révision · Brig Maëlle`;
  }


  /* ---------- 6. NAVIGATION ----------
     The address remembers where she is:
       revision.html#branche-ID  → the panel of a branch is open
       revision.html#fiche-ID    → one sheet is open
     So the browser's back button and page reloads work. */
  function go(hash) {
    if (location.hash !== hash) {
      try {
        // Change the address without reloading (no "hashchange" here)
        history.pushState(null, '', location.pathname + location.search + hash);
      } catch (e) {
        location.hash = hash;   // fallback: fires "hashchange" → route()
        return;
      }
    }
    route();   // draw the page right away
  }

  function route() {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash.startsWith('fiche-')) {
      const sheet = findSheet(hash.slice(6));
      if (sheet) {
        showSheet(sheet);
        window.scrollTo({ top: 0, behavior: 'auto' });
        $('[data-fiche-title]').focus({ preventScroll: true });
        return;
      }
    }
    const branchId = hash.startsWith('branche-') ? hash.slice(8) : null;
    showHub(branchId);
  }

  // Clicks: branch buttons, sheet cards, close, back, sommaire, example
  document.addEventListener('click', (event) => {
    const branchBtn = event.target.closest('[data-branch]');
    const sheetBtn = event.target.closest('[data-sheet]');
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
    } else if (sheetBtn) {
      go(`#fiche-${sheetBtn.dataset.sheet}`);
    } else if (event.target.closest('[data-close-panel]')) {
      go('');
    } else if (event.target.closest('[data-back]')) {
      const id = $('[data-back]').dataset.backBranch;
      go(id ? `#branche-${id}` : '');
    } else if (event.target.closest('[data-open-example]')) {
      go(`#fiche-${example.id}`);
    } else if (partBtn) {
      const target = document.getElementById(`part-${partBtn.dataset.part}`);
      if (target) target.scrollIntoView({ behavior: scrollMode, block: 'start' });
    }
  });

  // Escape = go back one level (sheet → branch → nothing open)
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!ficheView.hidden) $('[data-back]').click();
    else if (!panel.hidden) go('');
  });

  // Browser back / forward buttons
  window.addEventListener('popstate', route);
  window.addEventListener('hashchange', route);

  // Another tab changed the branches (for example "Mes branches"): refresh
  window.addEventListener('storage', (event) => {
    if (event.key !== 'bm-data') return;
    data = D.load();
    route();
  });

  // Titles that get the focus must accept it
  $('[data-panel-title]').setAttribute('tabindex', '-1');
  $('[data-fiche-title]').setAttribute('tabindex', '-1');

  route();
})();
