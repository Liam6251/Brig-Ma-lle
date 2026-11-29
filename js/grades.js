/* =============================================================
   BRIG MAËLLE · "Notes et moyennes" page script
   1. Setup
   2. Math: averages, bulletin (rounded to ½), trend, last grade
   3. Top: period + general average
   4. Filters + branch cards
   5. Window 1: the grades of one branch
   6. Window 2: add / change / delete a grade
   7. Clicks and keyboard

   A grade is saved in bm-data → grades (see js/data.js):
   { id, branchId, semester: 1|2, value: 1–6, weight: 0.5|1|2,
     date: "2026-11-05", title: "Le passé composé", testId: "t8q2" (Agenda) }
   weight: Petit test = ×½, Test = ×1, Examen = ×2
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const D = BM.data;
  if (!D) return;

  /* ---------- 1. SETUP ---------- */
  const PERIOD_KEY = 'bm-grades-period';
  let data = D.load();
  let period = currentSemester() === 1 ? 's1' : 's2';
  try { const p = localStorage.getItem(PERIOD_KEY); if (['s1', 's2', 'year'].includes(p)) period = p; } catch (e) { /* ignore */ }
  let filter = 'all';
  let openBranchId = null;      // branch shown in window 1
  let editingId = null;         // grade in window 2 (null = new)
  let form = { branchId: null, weight: 1, semester: 1, testId: null };

  const $ = (sel) => document.querySelector(sel);
  const esc = D.escapeHtml;
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';
  const branchDialog = $('[data-branch-dialog]');
  const gradeDialog = $('[data-grade-dialog]');

  const findBranch = (id) => data.branches.find((b) => b.id === id) || null;

  function save() {
    if (!D.save(data)) BM.toast('Impossible d’enregistrer dans ce navigateur.');
  }

  /* Swiss school year: semester 1 = August → January, semester 2 = February → July */
  function currentSemester(date) {
    const m = (date || new Date()).getMonth();   // 0 = January
    return m >= 7 || m === 0 ? 1 : 2;
  }

  // "5,5" or "5.5" → 5.5 (null if it's not a grade from 1 to 6)
  function parseGrade(text) {
    const n = Number(String(text).trim().replace(',', '.'));
    return Number.isFinite(n) && n >= 1 && n <= 6 ? Math.round(n * 100) / 100 : null;
  }

  // 5 → "5", 5.5 → "5,5", 4.75 → "4,75"
  const short = (n) => String(n).replace('.', ',');
  const dateText = (key) => {
    const d = D.parseDay(key);
    return d ? d.toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' }) : '';
  };


  /* ---------- 2. MATH ---------- */
  // The grades of a branch in the chosen period, oldest first
  function gradesOf(branchId, per) {
    return data.grades
      .filter((g) => g.branchId === branchId && (per === 'year' || g.semester === (per === 's1' ? 1 : 2)))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
  }

  function weighted(grades) {
    let total = 0;
    let weights = 0;
    grades.forEach((g) => {
      const w = Number(g.weight) || 1;
      total += Number(g.value) * w;
      weights += w;
    });
    return weights ? total / weights : null;
  }

  // Average of a branch for the period (same rules as "Mes branches")
  function average(branchId, per) {
    return D.branchStats(data, branchId)[per];
  }

  // The report card ("bulletin") rounds to the nearest half: 4,75 → 5 ; 4,24 → 4
  const bulletin = (avg) => (avg === null ? null : Math.round(avg * 2) / 2);

  /* Trend: how much the last grade moved the average.
     Average with all grades − average without the last one. */
  function trend(grades) {
    if (grades.length < 2) return null;
    return weighted(grades) - weighted(grades.slice(0, -1));
  }

  // State of a branch, for the filters and the colors
  function stateOf(avg) {
    if (avg === null) return 'none';
    if (avg < 4) return 'low';        // insuffisante
    if (avg < 4.5) return 'watch';    // à surveiller
    return 'ok';
  }


  /* ---------- 3. TOP: PERIOD + GENERAL AVERAGE ---------- */
  function renderOverview() {
    document.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.period === period)));
    const general = D.generalAverage(data, period);
    const el = $('[data-general]');
    el.textContent = D.format(general);
    el.dataset.state = stateOf(general);
    const bull = $('[data-general-bulletin]');
    bull.hidden = general === null;
    if (general !== null) {
      bull.textContent = `bulletin ${bullText(bulletin(general))}`;
      bull.className = `pill pill--bulletin is-${general < 4 ? 'low' : 'ok'}`;
    }
    const count = data.branches.reduce((sum, b) => sum + gradesOf(b.id, period).length, 0);
    $('[data-general-count]').textContent = count ? `${count} note${count > 1 ? 's' : ''}` : '';
  }


  /* ---------- 4. FILTERS + CARDS ---------- */
  const FILTERS = [
    { key: 'all', label: 'Toutes' },
    { key: 'low', label: 'Insuffisantes' },
    { key: 'watch', label: 'À surveiller' },
    { key: 'none', label: 'Sans note' }
  ];

  function renderFilters(states) {
    $('[data-filters]').innerHTML = FILTERS.map((f) => {
      const n = f.key === 'all' ? states.length : states.filter((s) => s === f.key).length;
      return `<button class="filter filter--${f.key}" type="button" role="radio" data-filter="${f.key}" aria-checked="${f.key === filter}">
        ${f.label}<span class="filter__count">${n}</span></button>`;
    }).join('');
  }

  // "bulletin 5,0" with one decimal, like on the real report card
  const bullText = (n) => n.toFixed(1).replace('.', ',');

  function card(branch) {
    const grades = gradesOf(branch.id, period);
    const avg = average(branch.id, period);
    const state = stateOf(avg);
    const tr = trend(grades);
    const small = grades.filter((g) => Number(g.weight) === 0.5);
    const last = grades[grades.length - 1];
    // The ring: full = 6
    const fill = avg === null ? 0 : (avg / 6) * 100;

    const trendPill = tr === null || Math.abs(tr) < 0.005
      ? (tr === null ? '' : '<span class="pill pill--trend">= stable</span>')
      : `<span class="pill pill--trend is-${tr > 0 ? 'up' : 'down'}">${icon(tr > 0 ? 'up' : 'down')}${tr > 0 ? '+' : '−'}${Math.abs(tr).toFixed(2).replace('.', ',')}</span>`;

    return `
      <li>
        <button class="gcard is-${state} ${branch.counts === false ? 'is-off' : ''}" type="button" style="--hue: ${branch.hue}" data-open-branch="${esc(branch.id)}"
                aria-label="${esc(branch.name)}, moyenne ${D.format(avg)}">
          <span class="gcard__tab" aria-hidden="true"></span>
          <span class="gcard__body">
            <span class="gcard__name">${esc(branch.name)}</span>
            <span class="gcard__pills">
              ${avg === null
                ? '<span class="pill pill--plain">Pas encore de note</span>'
                : `<span class="pill pill--bulletin is-${avg < 4 ? 'low' : 'ok'}">bulletin ${bullText(bulletin(avg))}</span>${trendPill}`}
              ${state === 'low' ? '<span class="pill pill--alert">Insuffisante</span>' : state === 'watch' ? '<span class="pill pill--watch">À surveiller</span>' : ''}
            </span>
            <span class="gcard__small">Petits tests
              <b>${small.length ? D.format(weighted(small)) : '—'}</b>
              <span>${small.length ? `${small.length} note${small.length > 1 ? 's' : ''}` : 'aucun'}</span>
            </span>
            <span class="gcard__last">${last
              ? `Dernière : <b class="v-${last.value < 4 ? 'low' : 'ok'}">${short(last.value)}</b>${last.date ? ` · ${dateText(last.date)}` : ''} · ${grades.length} note${grades.length > 1 ? 's' : ''}`
              : 'Ajoute ta première note'}</span>
          </span>
          <span class="gring" aria-hidden="true">
            <svg viewBox="0 0 100 100">
              <circle class="gring__track" cx="50" cy="50" r="42"/>
              <circle class="gring__bar" cx="50" cy="50" r="42" pathLength="100" style="stroke-dashoffset: ${(100 - fill).toFixed(1)}; opacity: ${fill ? 1 : 0}"/>
            </svg>
            <span class="gring__value">${avg === null ? '—' : avg.toFixed(2).replace('.', ',')}</span>
          </span>
        </button>
      </li>`;
  }

  function renderCards() {
    const states = data.branches.map((b) => stateOf(average(b.id, period)));
    renderFilters(states);
    const shown = data.branches.filter((b, i) => filter === 'all' || states[i] === filter);
    $('[data-cards]').innerHTML = shown.map(card).join('');

    const empty = $('[data-empty]');
    empty.hidden = shown.length > 0;
    $('[data-empty-link]').hidden = data.branches.length > 0;
    $('[data-empty-text]').textContent = !data.branches.length
      ? 'Pas encore de branche. Ajoute-les d’abord dans « Mes branches ».'
      : 'Aucune branche ici. Bien joué !';
  }

  function renderAll() {
    renderOverview();
    renderCards();
    if (branchDialog.open && openBranchId) renderBranchDialog();
  }


  /* ---------- 5. WINDOW 1: GRADES OF ONE BRANCH ---------- */
  const TYPE = { 0.5: 'Petit test', 1: 'Test', 2: 'Examen' };

  function renderBranchDialog() {
    const b = findBranch(openBranchId);
    if (!b) { closeDialog(branchDialog); return; }
    branchDialog.style.setProperty('--hue', b.hue);
    $('[data-bd-title]').innerHTML = `${markSvg}<span>${esc(b.name)}</span>`;
    const s = D.branchStats(data, b.id);
    $('[data-bd-avgs]').innerHTML = [['Semestre 1', s.s1], ['Semestre 2', s.s2], ['Année', s.year]]
      .map(([label, v]) => `<div><dt>${label}</dt><dd class="v-${v === null ? 'none' : v < 4 ? 'low' : 'ok'}">${D.format(v)}</dd></div>`).join('');

    // Grades grouped by semester, newest first
    const html = [1, 2].map((sem) => {
      const list = gradesOf(b.id, sem === 1 ? 's1' : 's2').slice().reverse();
      if (!list.length) return '';
      return `
        <h3 class="bd-sem">Semestre ${sem}</h3>
        <ul class="glist">${list.map((g) => `
          <li>
            <button class="grow" type="button" data-edit-grade="${esc(g.id)}">
              <span class="grow__value v-${g.value < 4 ? 'low' : 'ok'}">${short(g.value)}</span>
              <span class="grow__text">
                <span class="grow__title">${g.title ? esc(g.title) : TYPE[g.weight] || 'Note'}</span>
                <span class="grow__meta">${g.date ? dateText(g.date) + ' · ' : ''}${TYPE[g.weight] || 'Test'} ×${g.weight === 0.5 ? '½' : g.weight}</span>
              </span>
              ${icon('pencil')}
            </button>
          </li>`).join('')}
        </ul>`;
    }).join('');
    $('[data-bd-list]').innerHTML = html || '<p class="muted-line">Pas encore de note dans cette branche.</p>';
  }

  function openBranch(id) {
    openBranchId = id;
    renderBranchDialog();
    openDialog(branchDialog);
  }


  /* ---------- 6. WINDOW 2: ADD / CHANGE A GRADE ---------- */
  const valueInput = $('#grade-value');
  const titleInput = $('#grade-title');
  const dateInput = $('#grade-date');
  const QUICK = [3, 3.5, 4, 4.5, 5, 5.5, 6];

  function renderGradeForm() {
    $('[data-gd-branches]').innerHTML = data.branches.map((b) => `
      <label class="bpick" style="--hue: ${b.hue}">
        <input type="radio" name="gbranch" value="${esc(b.id)}" ${b.id === form.branchId ? 'checked' : ''}>
        <span class="bpick__ui">${markSvg}${esc(b.name)}</span>
      </label>`).join('');
    const current = parseGrade(valueInput.value);
    $('[data-quick]').innerHTML = QUICK.map((n) =>
      `<button class="quick__btn ${n < 4 ? 'is-low' : ''}" type="button" data-quick-value="${n}" aria-pressed="${current === n}">${short(n)}</button>`).join('');
    document.querySelectorAll('[data-weight]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.weight) === form.weight)));
    document.querySelectorAll('[data-sem]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.sem) === form.semester)));

    // Tests of the Agenda for this branch, up to today (most recent first)
    const today = D.dayKey(new Date());
    const tests = (data.tests || [])
      .filter((t) => t.branchId === form.branchId && t.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
    $('[data-gd-tests-field]').hidden = !tests.length;
    $('[data-gd-tests]').innerHTML = tests.map((t) => `
      <label class="bpick" style="--hue: ${findBranch(t.branchId).hue}">
        <input type="checkbox" data-link-test="${esc(t.id)}" ${t.id === form.testId ? 'checked' : ''}>
        <span class="bpick__ui">${icon('flag')}${esc(t.title)} <small>${dateText(t.date)}</small></span>
      </label>`).join('');
  }

  function openGrade(grade, opts) {
    data = D.load();
    editingId = grade ? grade.id : null;
    const today = D.dayKey(new Date());
    form = {
      branchId: grade ? grade.branchId : (opts && opts.branchId) || (data.branches.length === 1 ? data.branches[0].id : null),
      weight: grade ? Number(grade.weight) || 1 : 1,
      semester: grade ? grade.semester : currentSemester(),
      testId: grade ? grade.testId || null : null
    };
    $('[data-gd-title]').textContent = grade ? 'Modifier la note' : 'Nouvelle note';
    valueInput.value = grade ? short(grade.value) : '';
    titleInput.value = grade ? grade.title || '' : '';
    dateInput.value = grade ? grade.date || today : today;
    $('[data-gd-error]').textContent = '';
    $('[data-gd-delete]').hidden = !grade;
    showConfirm(false);
    renderGradeForm();
    openDialog(gradeDialog);
    if (!data.branches.length) $('[data-gd-error]').textContent = 'Ajoute d’abord une branche dans « Mes branches ».';
    if (!form.branchId) {
      const first = gradeDialog.querySelector('input[name="gbranch"]');
      if (first) first.focus();
    } else {
      valueInput.focus();
    }
  }

  function showConfirm(on) {
    $('[data-gd-actions]').hidden = on;
    $('[data-gd-confirm]').hidden = !on;
    if (on) $('[data-gd-no]').focus();
  }

  // Changing the date picks the semester by itself (she can still change it)
  dateInput.addEventListener('change', () => {
    const d = D.parseDay(dateInput.value);
    if (d) { form.semester = currentSemester(d); renderGradeForm(); }
  });

  valueInput.addEventListener('input', () => {
    const n = parseGrade(valueInput.value);
    document.querySelectorAll('[data-quick-value]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.quickValue) === n)));
  });

  gradeDialog.addEventListener('change', (e) => {
    if (e.target.name === 'gbranch') {
      form.branchId = e.target.value;
      form.testId = null;
      renderGradeForm();
    } else if (e.target.dataset.linkTest !== undefined) {
      // Link a test: its title and date fill the form
      const t = (data.tests || []).find((x) => x.id === e.target.dataset.linkTest);
      form.testId = e.target.checked && t ? t.id : null;
      if (form.testId) {
        titleInput.value = t.title;
        dateInput.value = t.date;
        form.semester = currentSemester(D.parseDay(t.date));
      }
      renderGradeForm();
    }
  });

  $('[data-grade-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    const value = parseGrade(valueInput.value);
    let error = '';
    if (!data.branches.length) error = 'Ajoute d’abord une branche.';
    else if (!form.branchId) error = 'Choisis la branche.';
    else if (value === null) error = 'Écris une note entre 1 et 6 (par exemple 4,5).';
    $('[data-gd-error]').textContent = error;
    if (error) { (form.branchId ? valueInput : gradeDialog.querySelector('input[name="gbranch"]'))?.focus(); return; }

    const values = {
      branchId: form.branchId,
      value,
      weight: form.weight,
      semester: form.semester,
      date: D.parseDay(dateInput.value) ? dateInput.value : D.dayKey(new Date()),
      title: titleInput.value.trim(),
      testId: form.testId
    };
    data = D.load();
    if (editingId) Object.assign(data.grades.find((g) => g.id === editingId) || {}, values);
    else data.grades.push(Object.assign({ id: D.makeId(), createdAt: Date.now() }, values));
    save();
    const wasNew = !editingId;
    closeDialog(gradeDialog);

    // The period on screen follows the grade she just added
    if (period !== 'year' && period !== `s${values.semester}`) period = `s${values.semester}`;
    renderAll();
    BM.toast(wasNew ? `Note ${short(value)} ajoutée en ${findBranch(values.branchId).name} !` : 'Note modifiée.');
  });

  $('[data-gd-delete]').addEventListener('click', () => showConfirm(true));
  $('[data-gd-no]').addEventListener('click', () => { showConfirm(false); $('[data-gd-delete]').focus(); });
  $('[data-gd-yes]').addEventListener('click', () => {
    data = D.load();
    data.grades = data.grades.filter((g) => g.id !== editingId);
    save();
    closeDialog(gradeDialog);
    renderAll();
    BM.toast('Note supprimée.');
  });


  /* ---------- 7. CLICKS AND KEYBOARD ---------- */
  function openDialog(d) {
    if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  }

  function closeDialog(d) {
    if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
  }

  // Click on the dark background closes a window
  [branchDialog, gradeDialog].forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) closeDialog(d); }));
  gradeDialog.addEventListener('close', () => { editingId = null; });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-gd-close]')) { closeDialog(gradeDialog); return; }
    if (t.closest('[data-bd-close]')) { closeDialog(branchDialog); return; }
    const quick = t.closest('[data-quick-value]');
    if (quick) {
      valueInput.value = short(Number(quick.dataset.quickValue));
      valueInput.dispatchEvent(new Event('input'));
      return;
    }
    const weight = t.closest('[data-weight]');
    if (weight) { form.weight = Number(weight.dataset.weight); renderGradeForm(); return; }
    const sem = t.closest('[data-sem]');
    if (sem) { form.semester = Number(sem.dataset.sem); renderGradeForm(); return; }
    const edit = t.closest('[data-edit-grade]');
    if (edit) { openGrade(data.grades.find((g) => g.id === edit.dataset.editGrade)); return; }
    if (t.closest('[data-bd-add]')) { openGrade(null, { branchId: openBranchId }); return; }

    if (gradeDialog.open || branchDialog.open) return;
    const per = t.closest('[data-period]');
    const fil = t.closest('[data-filter]');
    const openB = t.closest('[data-open-branch]');
    if (per) {
      period = per.dataset.period;
      try { localStorage.setItem(PERIOD_KEY, period); } catch (err) { /* ignore */ }
      renderAll();
    } else if (fil) {
      filter = fil.dataset.filter;
      renderCards();
    } else if (openB) {
      openBranch(openB.dataset.openBranch);
    } else if (t.closest('[data-new-grade]')) {
      openGrade(null);
    }
  });

  // N = new grade
  document.addEventListener('keydown', (e) => {
    if (gradeDialog.open || branchDialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openGrade(null); }
  });

  // Another page changed the data: refresh
  window.addEventListener('storage', (e) => {
    if (e.key !== 'bm-data' || gradeDialog.open) return;
    data = D.load();
    renderAll();
  });

  renderAll();
})();
