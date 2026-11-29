/* =============================================================
   BRIG MAËLLE · "Agenda" page script
   1. Setup
   2. Dates (weeks start on Monday, like in Switzerland)
   3. Calendar: month view / week view
   4. The chosen day + "À venir"
   5. The form (add / change / delete a test)
   6. Clicks, keyboard, links from Révision
   Tests are saved in js/data.js (bm-data → tests).
   A test with "Mettre dans Révision" shows up in the Révision page.
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const D = BM.data;
  if (!D) return;

  /* ---------- 1. SETUP ---------- */
  const VIEW_KEY = 'bm-agenda-view';
  let data = D.load();
  let view = 'month';
  try { if (localStorage.getItem(VIEW_KEY) === 'week') view = 'week'; } catch (e) { /* ignore */ }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let cursor = new Date(today);     // the month / week on screen
  let selected = D.dayKey(today);   // the chosen day ("2026-12-03")
  let editingId = null;             // the test in the form (null = new test)

  const $ = (sel) => document.querySelector(sel);
  const gridEl = $('[data-grid]');
  const dialog = $('[data-dialog]');
  const form = $('[data-form]');
  const esc = D.escapeHtml;
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';

  function save() {
    if (!D.save(data)) BM.toast('Impossible d’enregistrer dans ce navigateur.');
  }

  const branchOf = (test) => data.branches.find((b) => b.id === test.branchId) || null;

  // Tests of one day, in the order they were added
  function testsOn(key) {
    return data.tests.filter((t) => t.date === key && branchOf(t));
  }

  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);


  /* ---------- 2. DATES ---------- */
  function addDays(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }

  // The Monday of the week of a date (getDay: Sunday = 0, Monday = 1...)
  function mondayOf(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return addDays(d, -((d.getDay() + 6) % 7));
  }

  const fr = (date, opts) => date.toLocaleDateString('fr-CH', opts);
  const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];


  /* ---------- 3. CALENDAR ---------- */
  function testChip(t) {
    const b = branchOf(t);
    const past = t.date < D.dayKey(today);
    return `<button class="chip-test ${past ? 'is-past' : ''}" type="button" style="--hue: ${b.hue}" data-test="${esc(t.id)}"
              title="${esc(b.name)} · ${esc(t.title)}">${markSvg}<span>${esc(t.title)}</span></button>`;
  }

  function renderMonth() {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = mondayOf(first);
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil((((first.getDay() + 6) % 7) + daysInMonth) / 7);
    $('[data-cal-title]').textContent = capital(fr(first, { month: 'long', year: 'numeric' }));

    let html = `<div class="month">${DAY_NAMES.map((n) => `<span class="month__dayname">${n}</span>`).join('')}`;
    for (let i = 0; i < weeks * 7; i++) {
      const day = addDays(start, i);
      const key = D.dayKey(day);
      const tests = testsOn(key);
      const classes = ['day'];
      if (day.getMonth() !== cursor.getMonth()) classes.push('is-other');
      if (key === D.dayKey(today)) classes.push('is-today');
      if (key === selected) classes.push('is-selected');
      if (i % 7 >= 5) classes.push('is-weekend');
      const shown = tests.slice(0, 2);
      html += `
        <div class="${classes.join(' ')}" data-day="${key}">
          <button class="day__num" type="button" data-pick="${key}"
                  aria-label="${capital(fr(day, { weekday: 'long', day: 'numeric', month: 'long' }))}${tests.length ? `, ${tests.length} test${tests.length > 1 ? 's' : ''}` : ''}"
                  aria-pressed="${key === selected}">${day.getDate()}</button>
          <div class="day__tests">${shown.map(testChip).join('')}${tests.length > 2 ? `<span class="day__more">+${tests.length - 2}</span>` : ''}</div>
          <div class="day__dots" aria-hidden="true">${tests.slice(0, 4).map((t) => `<span style="--hue: ${branchOf(t).hue}"></span>`).join('')}</div>
        </div>`;
    }
    gridEl.innerHTML = html + '</div>';
  }

  function renderWeek() {
    const start = mondayOf(cursor);
    const end = addDays(start, 6);
    const sameMonth = start.getMonth() === end.getMonth();
    $('[data-cal-title]').textContent = `Semaine du ${fr(start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} au ${fr(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;

    let html = '<div class="week">';
    for (let i = 0; i < 7; i++) {
      const day = addDays(start, i);
      const key = D.dayKey(day);
      const tests = testsOn(key);
      const classes = ['wday'];
      if (key === D.dayKey(today)) classes.push('is-today');
      if (key === selected) classes.push('is-selected');
      html += `
        <div class="${classes.join(' ')}" data-day="${key}">
          <button class="wday__head" type="button" data-pick="${key}" aria-pressed="${key === selected}">
            <span class="wday__name">${DAY_NAMES[i]}</span>
            <span class="wday__num">${day.getDate()}</span>
          </button>
          <div class="wday__tests">
            ${tests.map((t) => testCard(t, false)).join('')}
            <button class="wday__add" type="button" data-new-on="${key}" aria-label="Ajouter un test le ${fr(day, { weekday: 'long', day: 'numeric', month: 'long' })}">${icon('plus')}</button>
          </div>
        </div>`;
    }
    gridEl.innerHTML = html + '</div>';
  }

  function renderCalendar() {
    gridEl.dataset.view = view;
    document.querySelectorAll('[data-view-btn]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.viewBtn === view)));
    $('[data-prev]').setAttribute('aria-label', view === 'month' ? 'Mois précédent' : 'Semaine précédente');
    $('[data-next]').setAttribute('aria-label', view === 'month' ? 'Mois suivant' : 'Semaine suivante');
    if (view === 'month') renderMonth(); else renderWeek();
  }


  /* ---------- 4. CHOSEN DAY + "À VENIR" ---------- */
  // A test as a card (used in the lists and the week view)
  function testCard(t, withDate) {
    const b = branchOf(t);
    const date = D.parseDay(t.date);
    const rel = D.relativeDay(date);
    return `
      <button class="test-card" type="button" style="--hue: ${b.hue}" data-test="${esc(t.id)}">
        ${withDate ? `<span class="test-card__date"><b>${date.getDate()}</b>${fr(date, { month: 'short' }).replace('.', '')}</span>` : ''}
        <span class="test-card__body">
          <span class="test-card__branch">${markSvg}${esc(b.name)}</span>
          <span class="test-card__title">${esc(t.title)}</span>
          ${withDate ? `<span class="test-card__meta">
            <span class="pill pill--${rel.state}">${rel.text}</span>
            ${t.inRevision !== false ? `<span class="pill pill--plain">${icon('book')}Révision</span>` : ''}
          </span>` : ''}
        </span>
      </button>`;
  }

  function renderLists() {
    const day = D.parseDay(selected);
    $('[data-day-title]').textContent = capital(fr(day, { weekday: 'long', day: 'numeric', month: 'long' }));
    const dayTests = testsOn(selected);
    $('[data-day-list]').innerHTML = dayTests.map((t) => `<li>${testCard(t, false)}</li>`).join('');
    $('[data-day-empty]').hidden = dayTests.length > 0;

    const upcoming = data.tests
      .filter((t) => t.date >= D.dayKey(today) && branchOf(t))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 6);
    $('[data-next-list]').innerHTML = upcoming.map((t) => `<li>${testCard(t, true)}</li>`).join('');
    $('[data-next-empty]').hidden = upcoming.length > 0;
  }

  function renderAll() {
    renderCalendar();
    renderLists();
  }


  /* ---------- 5. THE FORM ---------- */
  const titleInput = $('#test-title');
  const descInput = $('#test-desc');
  const dateInput = $('#test-date');
  const revInput = $('#test-revision');
  const errorEl = $('[data-error]');

  function branchPickHtml(chosenId) {
    return data.branches.map((b) => `
      <label class="bpick" style="--hue: ${b.hue}">
        <input type="radio" name="branch" value="${esc(b.id)}" id="pick-${esc(b.id)}" ${b.id === chosenId ? 'checked' : ''}>
        <span class="bpick__ui">${markSvg}${esc(b.name)}</span>
      </label>`).join('');
  }

  function showConfirm(on) {
    $('[data-actions]').hidden = on;
    $('[data-confirm]').hidden = !on;
    if (on) $('[data-confirm-no]').focus();
  }

  // Open the form: test = null (new) or a test (change it)
  function openForm(test, options) {
    const opts = options || {};
    data = D.load();
    editingId = test ? test.id : null;
    $('[data-dialog-title]').textContent = test ? 'Modifier le test' : 'Nouveau test';
    const chosen = test ? test.branchId : (opts.branchId || lastBranch());
    $('[data-branch-pick]').innerHTML = branchPickHtml(chosen);
    $('[data-no-branch]').hidden = data.branches.length > 0;
    titleInput.value = test ? test.title : '';
    descInput.value = test ? test.description || '' : '';
    dateInput.value = test ? test.date : (opts.date || selected);
    revInput.checked = test ? test.inRevision !== false : true;
    errorEl.textContent = '';
    $('[data-delete]').hidden = !test;
    const openRev = $('[data-open-revision]');
    openRev.hidden = !(test && test.inRevision !== false);
    if (test) openRev.href = `revision.html#test-${test.id}`;
    showConfirm(false);

    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    // Focus: the branch if none chosen yet, else the title
    const firstRadio = form.querySelector('input[name="branch"]');
    if (!chosen && firstRadio) firstRadio.focus(); else titleInput.focus();
  }

  // The branch she used last time (or the only one): one click less
  function lastBranch() {
    if (data.branches.length === 1) return data.branches[0].id;
    let id = null;
    try { id = localStorage.getItem('bm-last-branch'); } catch (e) { /* ignore */ }
    return data.branches.some((b) => b.id === id) ? id : null;
  }

  function closeForm() {
    if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
    editingId = null;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const picked = form.querySelector('input[name="branch"]:checked');
    const title = titleInput.value.trim();
    const date = dateInput.value;
    let error = '';
    if (!data.branches.length) error = 'Ajoute d’abord une branche.';
    else if (!picked) error = 'Choisis la branche.';
    else if (!title) error = 'Écris le titre du test.';
    else if (!D.parseDay(date)) error = 'Choisis la date.';
    errorEl.textContent = error;
    if (error) {
      (!picked ? form.querySelector('input[name="branch"]') : !title ? titleInput : dateInput)?.focus();
      return;
    }

    const values = {
      branchId: picked.value,
      title,
      description: descInput.value.trim(),
      date,
      inRevision: revInput.checked
    };
    data = D.load();   // fresh copy (another page may have changed something)
    if (editingId) {
      Object.assign(data.tests.find((t) => t.id === editingId) || {}, values);
    } else {
      data.tests.push(Object.assign({ id: D.makeId(), createdAt: Date.now() }, values));
    }
    save();
    try { localStorage.setItem('bm-last-branch', values.branchId); } catch (err) { /* ignore */ }
    const wasNew = !editingId;
    closeForm();

    // Show the day of the test
    selected = date;
    cursor = D.parseDay(date);
    renderAll();
    BM.toast(wasNew
      ? (values.inRevision ? 'Test ajouté ! Il est aussi dans Révision.' : 'Test ajouté !')
      : 'Test modifié.');
  });

  $('[data-delete]').addEventListener('click', () => showConfirm(true));
  $('[data-confirm-no]').addEventListener('click', () => { showConfirm(false); $('[data-delete]').focus(); });
  $('[data-confirm-yes]').addEventListener('click', () => {
    const id = editingId;
    data = D.load();
    const removed = data.tests.find((t) => t.id === id);
    data.tests = data.tests.filter((t) => t.id !== id);
    save();
    closeForm();
    renderAll();
    BM.toast('Test supprimé.', {
      action: 'Annuler',
      onAction: () => {
        if (!removed) return;
        data = D.load();
        data.tests.push(removed);
        save();
        renderAll();
        BM.toast('Test remis.');
      },
      // Not undone: now her notes and photos of this test are really deleted
      onClose: (undone) => {
        if (!undone && BM.notesDB) BM.notesDB.deleteKey(`test:${id}`);
      }
    });
  });

  dialog.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeForm();
    else if (e.target === dialog) closeForm();   // click on the dark background
  });
  dialog.addEventListener('close', () => { editingId = null; });


  /* ---------- 6. CLICKS, KEYBOARD, LINKS ---------- */
  document.addEventListener('click', (e) => {
    // Buttons that redraw the page change smoothly (View Transition, js/common.js)
    const smooth = BM.vt && e.target.closest('[data-prev], [data-next], [data-today], [data-view-btn], [data-pick], [data-day]') && !e.target.closest('[data-test], [data-new-on]') ? BM.vt : (fn) => fn();
    smooth(() => {
    if (dialog.open) return;
    const testBtn = e.target.closest('[data-test]');
    const pick = e.target.closest('[data-pick]');
    const newOn = e.target.closest('[data-new-on]');
    const dayCell = e.target.closest('[data-day]');

    if (testBtn) {
      const t = data.tests.find((x) => x.id === testBtn.dataset.test);
      if (t) openForm(t);
    } else if (newOn) {
      selected = newOn.dataset.newOn;
      renderAll();
      openForm(null, { date: selected });
    } else if (pick || dayCell) {
      selected = (pick || dayCell).dataset.pick || dayCell.dataset.day;
      const day = D.parseDay(selected);
      // A grey day of the month before/after: go to that month
      if (view === 'month' && day.getMonth() !== cursor.getMonth()) cursor = day;
      renderAll();
      const again = gridEl.querySelector(`[data-pick="${selected}"]`);
      if (again && pick) again.focus();
    } else if (e.target.closest('[data-new-test]')) {
      openForm(null);
    } else if (e.target.closest('[data-new-test-day]')) {
      openForm(null, { date: selected });
    } else if (e.target.closest('[data-prev]') || e.target.closest('[data-next]')) {
      const step = e.target.closest('[data-prev]') ? -1 : 1;
      if (view === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + step, 1);
      else cursor = addDays(cursor, 7 * step);
      renderCalendar();
    } else if (e.target.closest('[data-today]')) {
      cursor = new Date(today);
      selected = D.dayKey(today);
      renderAll();
    } else if (e.target.closest('[data-view-btn]')) {
      view = e.target.closest('[data-view-btn]').dataset.viewBtn;
      cursor = D.parseDay(selected);
      try { localStorage.setItem(VIEW_KEY, view); } catch (err) { /* ignore */ }
      renderCalendar();
    }
    });
  });

  // Keyboard: ← → change month/week, N = new test
  document.addEventListener('keydown', (e) => {
    if (dialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'ArrowLeft') $('[data-prev]').click();
    else if (e.key === 'ArrowRight') $('[data-next]').click();
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openForm(null); }
  });

  // Another page changed the data: refresh
  window.addEventListener('storage', (e) => {
    if (e.key !== 'bm-data' || dialog.open) return;
    data = D.load();
    renderAll();
  });

  /* Links from the Révision page:
     agenda.html#test-ID       → show this test and open it
     agenda.html#nouveau-ID    → new test, branch already chosen */
  function fromHash() {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (!hash) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    if (hash.startsWith('test-')) {
      const t = data.tests.find((x) => x.id === hash.slice(5));
      if (!t) return;
      selected = t.date;
      cursor = D.parseDay(t.date);
      renderAll();
      openForm(t);
    } else if (hash.startsWith('nouveau-')) {
      openForm(null, { branchId: hash.slice(8) });
    }
  }

  renderAll();
  fromHash();
  // The search window can change the address while the page is open
  window.addEventListener('hashchange', fromHash);
})();
