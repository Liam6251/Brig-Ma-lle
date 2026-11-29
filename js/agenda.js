/* =========================================================
   agenda.js : everything on the Agenda page
   ---------------------------------------------------------
   1. Page elements and state
   2. Drawing the calendar (month view and week view)
   3. Side panel ("Jour choisi" and "À venir")
   4. Test pop-up (create, edit, delete, "Mettre dans révision")
   5. Branches pop-up
   6. Clicks and keyboard shortcuts
   Needs js/common.js loaded first.
   ========================================================= */
(function () {
  'use strict';

  /* ---------- 1. Page elements and state ---------- */
  const $ = (id) => document.getElementById(id);
  const el = {
    grid: $('calGrid'), weekdays: $('calWeekdays'), calTitle: $('calTitle'), headCount: $('headCount'),
    dayTitle: $('dayTitle'), dayList: $('dayList'), upcoming: $('upcoming'),
    viewBtns: document.querySelectorAll('[data-view]'),
    // Test pop-up
    dialog: $('testDialog'), form: $('testForm'), formTitle: $('testDialogTitle'),
    date: $('fDate'), branch: $('fBranch'), branchAdd: $('fBranchAdd'),
    newBranch: $('fNewBranch'), newBranchName: $('fNewBranchName'), swatches: $('fSwatches'), newBranchSave: $('fNewBranchSave'),
    title: $('fTitle'), desc: $('fDesc'), rev: $('fRev'), revLabel: $('fRevLabel'), error: $('fError'), del: $('fDelete'),
    // Branches pop-up
    bDialog: $('branchDialog'), bList: $('branchList'), bForm: $('branchForm'), bName: $('bName'), bSwatches: $('bSwatches'), bError: $('bError')
  };

  const TODAY = toKey(new Date());
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let view = Store.get(KEYS.view, 'month'); // "month" or "week" (remembered)
  let cursor = fromKey(TODAY);              // the date the calendar is "looking at"
  let selected = TODAY;                     // the day chosen by the user
  let editingId = null;                     // id of the test being edited (null = new test)
  let revOn = false;                        // state of the "Mettre dans révision" switch in the form


  /* ---------- Helpers ---------- */

  // Groups tests by date: { "2026-12-03": [test, test], ... }
  function testsByDate() {
    const groups = {};
    Data.tests().forEach((t) => { (groups[t.date] = groups[t.date] || []).push(t); });
    return groups;
  }

  function colorOf(test, branches) {
    const b = branches[test.branchId];
    return b ? b.color : '#8a8fb0'; // grey if the branch was deleted
  }

  // Monday of the week containing "date"
  function mondayOf(date) {
    const offset = (date.getDay() + 6) % 7; // getDay(): 0 = Sunday, so we shift to make Monday = 0
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
  }

  function addDays(date, n) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
  }

  function countdown(key) {
    const n = daysBetween(TODAY, key);
    if (n === 0) return "Aujourd'hui";
    if (n === 1) return 'Demain';
    return 'J-' + n;
  }


  /* ---------- 2. Drawing the calendar ---------- */
  function renderCalendar() {
    const isWeek = view === 'week';
    const byDate = testsByDate();
    const branches = Data.branchMap();

    // Which days to draw?
    // Month: 6 rows x 7 days, starting on the Monday before the 1st.
    // Week: the 7 days of the week containing "cursor".
    let start, count;
    if (isWeek) {
      start = mondayOf(cursor);
      count = 7;
      const end = addDays(start, 6);
      el.calTitle.textContent = FMT.short.format(start) + ' – ' + FMT.short.format(end) + ' ' + end.getFullYear();
    } else {
      const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
      start = mondayOf(first);
      count = 42;
      el.calTitle.textContent = capitalize(FMT.month.format(first));
    }

    let html = '';
    for (let i = 0; i < count; i++) {
      const d = addDays(start, i);
      const key = toKey(d);
      const list = (byDate[key] || []).slice().sort((a, b) => a.createdAt - b.createdAt);

      // CSS classes describe the day (today, weekend, other month...)
      const cls = ['cell'];
      if (key === TODAY) cls.push('is-today');
      if (key === selected) cls.push('is-selected');
      if (key < TODAY) cls.push('is-past');
      if (d.getDay() === 0 || d.getDay() === 6) cls.push('is-weekend');
      if (!isWeek && d.getMonth() !== cursor.getMonth()) cls.push('is-other');

      // Month view: max 3 tests shown, then "+2". Week view: everything, with details.
      const shown = isWeek ? list : list.slice(0, 3);
      const chips = shown.map((t) => {
        const color = escapeHTML(colorOf(t, branches));
        const branchName = branches[t.branchId] ? branches[t.branchId].name : 'Sans branche';
        const inner = isWeek
          ? '<span class="chip-branch">' + escapeHTML(branchName) + '</span>' + escapeHTML(t.title) +
            (t.description ? '<span class="chip-desc">' + escapeHTML(t.description) + '</span>' : '') +
            (t.inRevision ? '<span class="chip-rev">' + ICONS.book + ' Dans révision</span>' : '')
          : escapeHTML(t.title);
        return '<button type="button" class="chip' + (t.inRevision ? ' in-rev' : '') + '" data-id="' + t.id +
          '" style="--c:' + color + '" title="' + escapeHTML(branchName + ' · ' + t.title) + '">' + inner + '</button>';
      }).join('');
      const more = list.length > shown.length ? '<span class="more">+' + (list.length - shown.length) + '</span>' : '';

      const label = capitalize(FMT.day.format(d)) + (list.length ? ', ' + list.length + ' test' + (list.length > 1 ? 's' : '') : '');
      html +=
        '<div class="' + cls.join(' ') + '" data-date="' + key + '">' +
          '<button type="button" class="day-num" aria-label="' + escapeHTML(label) + '" aria-pressed="' + (key === selected) + '">' +
            '<span class="wk-label">' + escapeHTML(FMT.weekday.format(d)) + '</span>' + d.getDate() +
          '</button>' +
          '<div class="chips">' + chips + more + '</div>' +
        '</div>';
    }

    el.grid.innerHTML = html;
    el.grid.classList.toggle('is-week', isWeek);
    el.grid.classList.toggle('is-month', !isWeek);
    el.weekdays.classList.toggle('is-week', isWeek);
    el.viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  }

  // Small slide animation when going to the previous / next month or week
  function slide(direction) {
    if (reduceMotion || !el.grid.animate) return;
    el.grid.animate(
      [{ opacity: 0, transform: 'translateX(' + (direction * 24) + 'px)' }, { opacity: 1, transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' }
    );
  }


  /* ---------- 3. Side panel ---------- */
  function renderDay() {
    el.dayTitle.textContent = capitalize(FMT.day.format(fromKey(selected)));
    const branches = Data.branchMap();
    const list = Data.tests().filter((t) => t.date === selected);

    if (!list.length) {
      el.dayList.innerHTML = '<li class="empty">Aucun test ce jour.</li>';
      return;
    }

    el.dayList.innerHTML = list.map((t, i) => {
      const b = branches[t.branchId];
      return (
        '<li class="test-item" style="--c:' + escapeHTML(colorOf(t, branches)) + ';animation-delay:' + (i * 50) + 'ms">' +
          '<button type="button" class="test-main" data-edit="' + t.id + '" aria-label="Modifier ' + escapeHTML(t.title) + '">' +
            '<span class="tag">' + escapeHTML(b ? b.name : 'Sans branche') + '</span>' +
            '<strong>' + escapeHTML(t.title) + '</strong>' +
            (t.description ? '<p>' + escapeHTML(t.description) + '</p>' : '') +
          '</button>' +
          '<button type="button" class="rev-btn" data-rev="' + t.id + '" aria-pressed="' + !!t.inRevision + '">' +
            (t.inRevision ? ICONS.check + ' Dans révision' : ICONS.book + ' Mettre dans révision') +
          '</button>' +
        '</li>'
      );
    }).join('');
  }

  function renderUpcoming() {
    const branches = Data.branchMap();
    const list = Data.tests()
      .filter((t) => t.date >= TODAY)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .slice(0, 6);

    if (!list.length) {
      el.upcoming.innerHTML = '<li class="empty">Rien de prévu. Clique sur <strong>Test</strong> pour en ajouter un.</li>';
      return;
    }

    el.upcoming.innerHTML = list.map((t, i) => {
      const b = branches[t.branchId];
      const soon = daysBetween(TODAY, t.date) <= 3; // 3 days or less = pink "urgent" badge
      return (
        '<li><button type="button" class="up-item" data-edit="' + t.id + '" style="--c:' + escapeHTML(colorOf(t, branches)) + ';animation-delay:' + (i * 50) + 'ms">' +
          '<span class="up-bar"></span>' +
          '<span class="up-text"><strong>' + escapeHTML(t.title) + '</strong>' +
          '<span>' + escapeHTML(b ? b.name : 'Sans branche') + ' · ' + FMT.short.format(fromKey(t.date)) + '</span></span>' +
          '<span class="badge' + (soon ? ' is-soon' : '') + '">' + countdown(t.date) + '</span>' +
        '</button></li>'
      );
    }).join('');
  }

  function renderHead() {
    const tests = Data.tests();
    const upcoming = tests.filter((t) => t.date >= TODAY).length;
    const inRev = tests.filter((t) => t.inRevision).length;
    el.headCount.textContent =
      upcoming + ' test' + (upcoming > 1 ? 's' : '') + ' à venir · ' + inRev + ' dans révision';
  }

  function renderAll() {
    renderCalendar();
    renderDay();
    renderUpcoming();
    renderHead();
  }

  // Selects a day and moves the calendar to show it
  function goTo(key) {
    selected = key;
    cursor = fromKey(key);
    renderAll();
  }


  /* ---------- 4. Test pop-up ---------- */

  // Builds the colored circles to choose a branch color
  function buildSwatches(container, groupName) {
    const used = Data.branches().map((b) => b.color);
    const firstFree = BRANCH_COLORS.find((c) => !used.includes(c)) || BRANCH_COLORS[0];
    container.innerHTML = BRANCH_COLORS.map((c) =>
      '<label style="--c:' + c + '" title="Couleur"><input type="radio" name="' + groupName + '" value="' + c + '"' +
      (c === firstFree ? ' checked' : '') + ' aria-label="Couleur ' + c + '"><span></span></label>'
    ).join('');
  }

  function checkedColor(container) {
    const input = container.querySelector('input:checked');
    return input ? input.value : BRANCH_COLORS[0];
  }

  function fillBranchSelect(selectedId) {
    const branches = Data.branches();
    if (!branches.length) {
      el.branch.innerHTML = '<option value="">Aucune branche, crée-en une avec +</option>';
      el.branch.disabled = true;
      el.branch.style.removeProperty('--c');
      return;
    }
    el.branch.disabled = false;
    el.branch.innerHTML =
      '<option value="" disabled>Choisis une branche</option>' +
      branches.map((b) => '<option value="' + b.id + '">' + escapeHTML(b.name) + '</option>').join('');
    el.branch.value = branches.some((b) => b.id === selectedId) ? selectedId : '';
    updateSelectColor();
  }

  // The left border of the select takes the color of the chosen branch
  function updateSelectColor() {
    const b = Data.branchMap()[el.branch.value];
    if (b) el.branch.style.setProperty('--c', b.color);
    else el.branch.style.removeProperty('--c');
  }

  function showNewBranch(show) {
    el.newBranch.hidden = !show;
    el.branchAdd.setAttribute('aria-expanded', String(show));
    if (show) {
      buildSwatches(el.swatches, 'fColor');
      el.newBranchName.value = '';
    }
  }

  function setRev(on) {
    revOn = on;
    el.rev.setAttribute('aria-pressed', String(on));
    el.rev.querySelector('.t-icon').innerHTML = on ? ICONS.check : ICONS.book;
    el.revLabel.textContent = on ? 'Dans révision' : 'Mettre dans révision';
  }

  function showError(message, field) {
    el.error.textContent = message;
    if (field) field.focus();
  }

  // Opens the pop-up. openForm() = new test, openForm({ id }) = edit, openForm({ date }) = new test on that day
  function openForm(opts) {
    opts = opts || {};
    const test = opts.id ? Data.tests().find((t) => t.id === opts.id) : null;
    editingId = test ? test.id : null;

    el.formTitle.textContent = test ? 'Modifier le test' : 'Nouveau test';
    el.date.value = test ? test.date : (opts.date || selected);
    el.title.value = test ? test.title : '';
    el.desc.value = test ? test.description : '';
    fillBranchSelect(test ? test.branchId : Store.get(KEYS.lastBranch, ''));
    setRev(test ? !!test.inRevision : false);
    el.del.hidden = !test;
    showError('');

    const noBranch = Data.branches().length === 0;
    showNewBranch(noBranch); // no branch yet: open the "new branch" box directly

    el.dialog.showModal();
    (noBranch ? el.newBranchName : el.title).focus();
  }

  function addBranchFromForm() {
    const branch = Data.createBranch(el.newBranchName.value, checkedColor(el.swatches));
    if (!branch) return showError('Donne un nom à la branche.', el.newBranchName);
    showError('');
    fillBranchSelect(branch.id);
    showNewBranch(false);
    el.title.focus();
    return branch;
  }

  function saveForm(event) {
    event.preventDefault(); // stop the browser from reloading the page

    // If a new branch name is typed but not added yet, add it now
    if (!el.branch.value && !el.newBranch.hidden && el.newBranchName.value.trim()) addBranchFromForm();

    const date = el.date.value;
    const branchId = el.branch.value;
    const title = el.title.value.trim();
    const description = el.desc.value.trim();

    if (!date) return showError('Choisis une date.', el.date);
    if (!branchId) return showError('Choisis une branche (ou crée-en une avec +).', el.branch.disabled ? el.branchAdd : el.branch);
    if (!title) return showError('Écris un titre.', el.title);

    const tests = Data.tests();
    const wasEditing = !!editingId;
    if (wasEditing) {
      const t = tests.find((x) => x.id === editingId);
      if (t) Object.assign(t, { date, branchId, title, description, inRevision: revOn });
    } else {
      tests.push({ id: uid(), date, branchId, title, description, inRevision: revOn, createdAt: Date.now() });
    }
    Data.saveTests(tests);
    Store.set(KEYS.lastBranch, branchId);

    el.dialog.close();
    goTo(date);
    if (revOn) toast(wasEditing ? 'Test modifié' : 'Test ajouté + mis dans révision', 'revision.html', 'Voir');
    else toast(wasEditing ? 'Test modifié' : 'Test ajouté');
  }

  function deleteTest() {
    if (!editingId || !confirm('Supprimer ce test ?')) return;
    Data.saveTests(Data.tests().filter((t) => t.id !== editingId));
    el.dialog.close();
    renderAll();
    toast('Test supprimé');
  }

  // Button "Mettre dans révision" in the side panel: switches on/off
  function toggleRevision(id) {
    const tests = Data.tests();
    const t = tests.find((x) => x.id === id);
    if (!t) return;
    t.inRevision = !t.inRevision;
    Data.saveTests(tests);
    renderAll();
    if (t.inRevision) toast('Mis dans révision', 'revision.html', 'Voir');
    else toast('Retiré de révision');
  }


  /* ---------- 5. Branches pop-up ---------- */
  function renderBranchList() {
    const branches = Data.branches();
    const tests = Data.tests();
    if (!branches.length) {
      el.bList.innerHTML = '<li class="empty" style="background:none">Aucune branche pour le moment.</li>';
      return;
    }
    el.bList.innerHTML = branches.map((b, i) => {
      const n = tests.filter((t) => t.branchId === b.id).length;
      return (
        '<li style="--c:' + escapeHTML(b.color) + ';animation-delay:' + (i * 40) + 'ms">' +
          '<span class="dot"></span><span class="name">' + escapeHTML(b.name) + '</span>' +
          '<span class="count">' + n + ' test' + (n > 1 ? 's' : '') + '</span>' +
          '<button type="button" class="icon-btn" data-del-branch="' + b.id + '" aria-label="Supprimer ' + escapeHTML(b.name) + '">' + ICONS.trash + '</button>' +
        '</li>'
      );
    }).join('');
  }

  function openBranches() {
    renderBranchList();
    buildSwatches(el.bSwatches, 'bColor');
    el.bName.value = '';
    el.bError.textContent = '';
    el.bDialog.showModal();
    el.bName.focus();
  }

  function deleteBranch(id) {
    const branch = Data.branchMap()[id];
    if (!branch) return;
    const tests = Data.tests();
    const n = tests.filter((t) => t.branchId === id).length;
    const msg = n
      ? 'Supprimer « ' + branch.name + ' » ? Ses ' + n + ' test(s) restent dans l\'agenda, mais sans branche.'
      : 'Supprimer « ' + branch.name + ' » ?';
    if (!confirm(msg)) return;
    // Tests are kept: they just lose their branch
    tests.forEach((t) => { if (t.branchId === id) t.branchId = null; });
    Data.saveTests(tests);
    Data.saveBranches(Data.branches().filter((b) => b.id !== id));
    renderBranchList();
    buildSwatches(el.bSwatches, 'bColor');
    renderAll();
  }


  /* ---------- 6. Clicks and keyboard ---------- */

  // Calendar: one listener for all squares ("event delegation")
  el.grid.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) return openForm({ id: chip.dataset.id });
    const cell = e.target.closest('.cell');
    if (!cell) return;
    selected = cell.dataset.date;
    // In month view, clicking a grey day of another month jumps to that month
    if (view === 'month' && fromKey(selected).getMonth() !== cursor.getMonth()) cursor = fromKey(selected);
    renderAll();
  });
  // Double-click on a day = new test on that day
  el.grid.addEventListener('dblclick', (e) => {
    const cell = e.target.closest('.cell');
    if (cell && !e.target.closest('.chip')) openForm({ date: cell.dataset.date });
  });

  function move(direction) {
    if (view === 'week') cursor = addDays(cursor, 7 * direction);
    else cursor = new Date(cursor.getFullYear(), cursor.getMonth() + direction, 1);
    renderCalendar();
    slide(direction);
  }

  $('prevBtn').addEventListener('click', () => move(-1));
  $('nextBtn').addEventListener('click', () => move(1));
  $('todayBtn').addEventListener('click', () => goTo(TODAY));
  $('btnTest').addEventListener('click', () => openForm());
  $('addOnDay').addEventListener('click', () => openForm({ date: selected }));
  $('branchesBtn').addEventListener('click', openBranches);

  // Month / Week switch
  el.viewBtns.forEach((btn) => btn.addEventListener('click', () => {
    view = btn.dataset.view;
    Store.set(KEYS.view, view);
    cursor = fromKey(selected); // show the period that contains the chosen day
    renderCalendar();
  }));

  // Side panel buttons
  document.querySelector('.side').addEventListener('click', (e) => {
    const rev = e.target.closest('[data-rev]');
    if (rev) return toggleRevision(rev.dataset.rev);
    const edit = e.target.closest('[data-edit]');
    if (edit) openForm({ id: edit.dataset.edit });
  });

  // Test pop-up
  el.form.addEventListener('submit', saveForm);
  el.del.addEventListener('click', deleteTest);
  el.rev.addEventListener('click', () => setRev(!revOn));
  el.branch.addEventListener('change', updateSelectColor);
  el.branchAdd.addEventListener('click', () => {
    const show = el.newBranch.hidden;
    showNewBranch(show);
    if (show) el.newBranchName.focus();
  });
  el.newBranchSave.addEventListener('click', addBranchFromForm);
  el.newBranchName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addBranchFromForm(); } // Enter adds the branch, it does not save the test
  });

  // Branches pop-up
  el.bForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const branch = Data.createBranch(el.bName.value, checkedColor(el.bSwatches));
    if (!branch) { el.bError.textContent = 'Donne un nom à la branche.'; el.bName.focus(); return; }
    el.bError.textContent = '';
    el.bName.value = '';
    renderBranchList();
    buildSwatches(el.bSwatches, 'bColor');
    renderAll();
    el.bName.focus();
  });
  el.bList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del-branch]');
    if (btn) deleteBranch(btn.dataset.delBranch);
  });

  // All pop-ups: "×" / "Annuler" buttons, and click outside the window to close
  document.querySelectorAll('dialog').forEach((dialog) => {
    let downOnBackdrop = false;
    dialog.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dialog; });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog && downOnBackdrop) dialog.close();
    });
    dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
  });

  // Keyboard shortcuts: T = new test, ← → = previous / next, M / S = month / week
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]')) return;              // a pop-up is open
    if (e.target.closest('input, textarea, select, [contenteditable]')) return; // user is typing
    const key = e.key.toLowerCase();
    if (key === 't') { e.preventDefault(); openForm(); }
    else if (e.key === 'ArrowLeft') move(-1);
    else if (e.key === 'ArrowRight') move(1);
    else if (key === 'm' || key === 's') {
      document.querySelector('[data-view="' + (key === 'm' ? 'month' : 'week') + '"]').click();
    }
  });

  // First drawing of the page
  renderAll();
})();
