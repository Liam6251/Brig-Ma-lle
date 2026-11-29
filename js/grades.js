/* =============================================================
   BRIG MAËLLE · "Notes et moyennes" page script
   1. Setup
   2. Math: averages, bulletin (rounded to ½), trend
   3. View 1: period, general average, filters, branch cards
      3b. The table "like Excel" (used by tab 4b)
   4. View 2: one branch: 3 boxes + 4 tabs
      4a. "Mes notes": add button + progress chart
      4b. "Toutes les notes": the table, one row per semester
      4c. "Et si…": imaginary grades
      4d. "Objectif": which grade she needs
   5. The grade form (add / change / delete)
   6. The branch form (add / rename / recolor / delete a branch)
   7. Navigation, clicks, keyboard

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
  const GOALS_KEY = 'bm-grade-goals';     // the bulletin she wants, per branch
  let data = D.load();
  let period = currentSemester() === 1 ? 's1' : 's2';
  try { const p = localStorage.getItem(PERIOD_KEY); if (['s1', 's2', 'year'].includes(p)) period = p; } catch (e) { /* ignore */ }
  let filter = 'all';
  let branchId = null;           // the branch on screen (view 2)
  let tab = 'overview';
  let whatIf = [{ value: 5, weight: 1 }];   // imaginary grades ("Et si…")
  let goal = { count: 1, weight: 1 };       // "Objectif" options
  let goals = {};
  try { goals = JSON.parse(localStorage.getItem(GOALS_KEY)) || {}; } catch (e) { goals = {}; }
  let editingId = null;          // grade in the form (null = new)
  let form = { branchId: null, weight: 1, semester: 1, testId: null };

  const $ = (sel) => document.querySelector(sel);
  const esc = D.escapeHtml;
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';
  const hubView = $('[data-view="hub"]');
  const branchView = $('[data-view="branch"]');
  const gradeDialog = $('[data-grade-dialog]');
  const branchDialog = $('[data-branch-dialog]');

  const findBranch = (id) => data.branches.find((b) => b.id === id) || null;

  function save() {
    if (!D.save(data)) BM.toast('Impossible d’enregistrer dans ce navigateur.');
  }

  /* Swiss school year: semester 1 = August → January, semester 2 = February → July
     (the start of semester 2 can be changed in Réglages → École) */
  function currentSemester(date) {
    const m = (date || new Date()).getMonth() + 1;     // 1 = January … 12 = December
    // Réglages → École: the month when semester 2 starts (February by default)
    const s2 = Number(BM.settings && BM.settings.get('s2Month')) || 2;
    return m >= s2 && m < 8 ? 2 : 1;                   // August → (s2 − 1) = semester 1
  }

  // "5,5" or "5.5" → 5.5 (null if it's not a grade from 1 to 6)
  function parseGrade(text) {
    const n = Number(String(text).trim().replace(',', '.'));
    return Number.isFinite(n) && n >= 1 && n <= 6 ? Math.round(n * 100) / 100 : null;
  }

  // 5 → "5", 5.5 → "5,5", 4.75 → "4,75"
  const short = (n) => String(n).replace('.', ',');
  const two = (n) => n.toFixed(2).replace('.', ',');
  const dateText = (key) => {
    const d = D.parseDay(key);
    return d ? d.toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' }) : '';
  };
  const TYPE = { 0.5: 'Petit test', 1: 'Test', 2: 'Examen' };
  const WEIGHTS = [[0.5, 'Petit test ×½'], [1, 'Test ×1'], [2, 'Examen ×2']];


  /* ---------- 2. MATH ---------- */
  // The grades of a branch in a period, oldest first
  function gradesOf(id, per, list) {
    return (list || data.grades)
      .filter((g) => g.branchId === id && (per === 'year' || g.semester === (per === 's1' ? 1 : 2)))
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

  const average = (id, per) => D.branchStats(data, id)[per];

  // The report card ("bulletin") rounds to the nearest half: 4,75 → 5 ; 4,24 → 4
  const bulletin = (avg) => (avg === null ? null : Math.round(avg * 2) / 2);
  const bullText = (n) => n.toFixed(1).replace('.', ',');

  // How much the last grade moved the average (null if fewer than 2 grades)
  function trend(grades) {
    if (grades.length < 2) return null;
    return weighted(grades) - weighted(grades.slice(0, -1));
  }

  function stateOf(avg) {
    if (avg === null) return 'none';
    if (avg < 4) return 'low';        // insuffisante
    if (avg < 4.5) return 'watch';    // à surveiller
    return 'ok';
  }

  // The semester used by "Et si…" and "Objectif" (Année → the current semester)
  const workSemester = () => (period === 's2' ? 2 : period === 's1' ? 1 : currentSemester());


  /* ---------- 3. VIEW 1: ALL BRANCHES ---------- */
  // Top: period + the 3 boxes (general average, best branch, branch to work on)
  function renderOverview() {
    document.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.period === period)));
    const general = D.generalAverage(data, period);
    const count = data.branches.reduce((sum, b) => sum + gradesOf(b.id, period).length, 0);
    $('[data-general-count]').textContent = count ? `${count} note${count > 1 ? 's' : ''}` : '';

    $('[data-general]').textContent = D.format(general);
    const counted = data.branches.filter((b) => b.counts !== false && average(b.id, period) !== null).length;
    $('[data-general-meta]').textContent = general === null
      ? 'Pas encore de notes. Appuie sur « Note » pour en ajouter.'
      : `Bulletin ${bullText(bulletin(general))} · ${counted} branche${counted > 1 ? 's' : ''} comptée${counted > 1 ? 's' : ''}`;

    // Best and weakest branch of the period
    const ranked = data.branches
      .map((b) => ({ branch: b, avg: average(b.id, period) }))
      .filter((x) => x.avg !== null)
      .sort((x, y) => y.avg - x.avg);
    showRanked('best', ranked[0], 'Pas encore de notes.');
    showRanked('worst', ranked.length > 1 ? ranked[ranked.length - 1] : null,
      ranked.length === 1 ? 'Il faut des notes dans 2 branches.' : 'Pas encore de notes.');
  }

  function showRanked(name, item, emptyText) {
    const nameEl = $(`[data-${name}]`);
    const metaEl = $(`[data-${name}-meta]`);
    if (!item) {
      nameEl.textContent = '—';
      metaEl.textContent = emptyText;
      return;
    }
    nameEl.style.setProperty('--hue', item.branch.hue);
    nameEl.innerHTML = `${markSvg}<span>${esc(item.branch.name)}</span>`;
    metaEl.textContent = `Moyenne ${D.format(item.avg)} sur 6`;
  }

  // Comparison: one bar per branch, from 1 (0 %) to 6 (100 %)
  function renderComparison() {
    const panel = $('[data-compare-panel]');
    panel.hidden = !data.branches.length;
    if (!data.branches.length) return;
    const rows = data.branches.map((b) => {
      const avg = average(b.id, period);
      const width = avg === null ? 0 : ((avg - 1) / 5) * 100;
      return `
        <div class="chart__row ${b.counts === false ? 'is-off' : ''}" style="--hue: ${b.hue}">
          <span class="chart__label">${markSvg}<span class="chart__name">${esc(b.name)}</span></span>
          <span class="chart__track"><span class="chart__bar" style="width: ${width.toFixed(1)}%"></span></span>
          <span class="chart__value ${avg !== null && avg < 4 ? 'v-low' : ''}">${D.format(avg)}</span>
        </div>`;
    }).join('');
    const ticks = [1, 2, 3, 4, 5, 6].map((n) => `<span style="left: ${(n - 1) * 20}%">${n}</span>`).join('');
    $('[data-chart]').innerHTML = rows + `<div class="chart__axis" aria-hidden="true"><span></span><span class="chart__ticks">${ticks}</span><span></span></div>`;
  }

  const FILTERS = [
    { key: 'all', label: 'Toutes' },
    { key: 'low', label: 'Insuffisantes' },
    { key: 'watch', label: 'À surveiller' },
    { key: 'none', label: 'Sans note' }
  ];

  function renderFilters(states) {
    const box = $('[data-filters]');
    const count = (key) => (key === 'all' ? states.length : states.filter((s) => s === key).length);
    // Already drawn: only update the numbers and the chosen one,
    // so the sliding pill can glide (redrawing would make it jump)
    if (box.querySelector('[data-filter]')) {
      FILTERS.forEach((f) => {
        const b = box.querySelector(`[data-filter="${f.key}"]`);
        b.setAttribute('aria-checked', String(f.key === filter));
        b.querySelector('.filter__count').textContent = count(f.key);
      });
      return;
    }
    box.innerHTML = FILTERS.map((f) => `<button class="filter filter--${f.key}" type="button" role="radio" data-filter="${f.key}" aria-checked="${f.key === filter}">
        ${f.label}<span class="filter__count">${count(f.key)}</span></button>`).join('');
  }

  // Draw a group of buttons once, then only move the "chosen" mark
  // (keeps the sliding pill smooth instead of jumping)
  function segOnce(box, html, attr, current) {
    if (!box.querySelector(`[${attr}]`)) box.innerHTML = html;
    box.querySelectorAll(`[${attr}]`).forEach((b) => b.setAttribute('aria-checked', String(b.getAttribute(attr) === String(current))));
  }

  function trendPill(tr) {
    if (tr === null) return '';
    if (Math.abs(tr) < 0.005) return '<span class="pill pill--trend">= stable</span>';
    return `<span class="pill pill--trend is-${tr > 0 ? 'up' : 'down'}">${icon(tr > 0 ? 'up' : 'down')}${tr > 0 ? '+' : '−'}${two(Math.abs(tr))}</span>`;
  }

  // A ring: full = 6
  function ringHtml(avg, cls) {
    const fill = avg === null ? 0 : (avg / 6) * 100;
    return `
      <span class="gring ${cls || ''}" aria-hidden="true">
        <svg viewBox="0 0 100 100">
          <circle class="gring__track" cx="50" cy="50" r="42"/>
          <circle class="gring__bar" cx="50" cy="50" r="42" pathLength="100" style="stroke-dashoffset: ${(100 - fill).toFixed(1)}; opacity: ${fill ? 1 : 0}"/>
        </svg>
        <span class="gring__value">${avg === null ? '—' : two(avg)}</span>
      </span>`;
  }

  function card(branch) {
    const grades = gradesOf(branch.id, period);
    const avg = average(branch.id, period);
    const state = stateOf(avg);
    const small = grades.filter((g) => Number(g.weight) === 0.5);
    const last = grades[grades.length - 1];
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
                : `<span class="pill pill--bulletin is-${avg < 4 ? 'low' : 'ok'}">bulletin ${bullText(bulletin(avg))}</span>${trendPill(trend(grades))}`}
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
          ${ringHtml(avg)}
        </button>
      </li>`;
  }

  function renderHub() {
    renderOverview();
    const states = data.branches.map((b) => stateOf(average(b.id, period)));
    renderFilters(states);
    const shown = data.branches.filter((b, i) => filter === 'all' || states[i] === filter);
    // The last card "+ Ajouter une branche" (only in "Toutes")
    const addCard = filter === 'all' && data.branches.length
      ? `<li><button class="gcard-add" type="button" data-new-branch>${icon('plus')}<span>Ajouter une branche</span></button></li>` : '';
    $('[data-cards]').innerHTML = shown.map(card).join('') + addCard;
    $('[data-empty]').hidden = shown.length > 0;
    $('[data-empty-link]').hidden = data.branches.length > 0;
    $('[data-empty-text]').textContent = !data.branches.length
      ? 'Pas encore de branche. Commence par ajouter tes branches (Français, Maths…).'
      : 'Aucune branche ici. Bien joué !';
    renderComparison();
  }


  /* ---------- 3b. THE TABLE "LIKE EXCEL" ----------
     A real <table>: one row per semester, the grades from
     left to right (oldest first), and the AVERAGE in the last column.
     The first column (names) and the last one (averages) stay in place
     when she scrolls sideways (position: sticky in grades.css).
     Each grade is a button: a click opens it to change or delete it.

     rows = [{ head: 'html of the first cell', hue, grades: [...], avg, off }]
     foot = { label, avg } (optional last row, e.g. "Année") */
  const weightText = (w) => (Number(w) === 0.5 ? '×½' : `×${w}`);

  function sheetCell(g, prev) {
    // A thin line where semester 2 starts (in the "Année" view)
    const newSem = prev && prev.semester !== g.semester ? ' is-new-sem' : '';
    // Tooltip + screen readers: "Modifier la note 5,5 (Le passé composé · Test · 5 oct.)"
    const details = [g.title, TYPE[g.weight] || 'Test', g.date ? dateText(g.date) : ''].filter(Boolean).join(' · ');
    const label = `Modifier la note ${short(g.value)} (${details})`;
    return `
      <td class="sheet__td${newSem}">
        <button class="sheet__cell" type="button" data-edit-grade="${esc(g.id)}" title="${esc(label)}" aria-label="${esc(label)}">
          <b class="sheet__value v-${g.value < 4 ? 'low' : 'ok'}">${short(g.value)}</b>
          ${g.title ? `<span class="sheet__name-test">${esc(g.title)}</span>` : ''}
          <span class="sheet__date">${g.date ? dateText(g.date) : '—'}</span>
          <span class="sheet__weight w-${String(g.weight).replace('.', '')}">${weightText(g.weight)}</span>
        </button>
      </td>`;
  }

  // The last column: average (2 decimals) + bulletin
  function sheetAvg(avg, extra) {
    if (avg === null) return '<td class="sheet__avg"><span class="v-none">—</span></td>';
    return `
      <td class="sheet__avg">
        <b class="v-${avg < 4 ? 'low' : 'ok'}">${two(avg)}</b>
        <span class="pill pill--bulletin is-${avg < 4 ? 'low' : 'ok'}">${bullText(bulletin(avg))}</span>
        ${extra || ''}
      </td>`;
  }

  function sheetHtml(corner, rows, foot, caption) {
    // Every row gets the same number of columns: the longest row decides
    const n = Math.max(1, ...rows.map((r) => r.grades.length));
    const cols = Array.from({ length: n }, (_, i) => `<th class="sheet__col" scope="col">${i + 1}</th>`).join('');
    // A "+" at the end of each row: add a grade straight into that semester
    const canAdd = rows.some((r) => r.addSem);
    const addHead = canAdd ? '<th class="sheet__col sheet__col--add" scope="col"><span class="sr-only">Ajouter</span></th>' : '';
    const body = rows.map((r) => {
      const cells = Array.from({ length: n }, (_, i) => (r.grades[i]
        ? sheetCell(r.grades[i], r.grades[i - 1])
        : '<td class="sheet__td sheet__td--empty"></td>')).join('');
      return `
        <tr class="sheet__tr${r.off ? ' is-off' : ''}" style="--hue: ${r.hue}">
          <th class="sheet__row" scope="row">${r.head}</th>
          ${cells}
          ${canAdd ? `<td class="sheet__td sheet__td--add"><button class="sheet__plus" type="button" data-gv-add-sem="${r.addSem}" aria-label="Ajouter une note au semestre ${r.addSem}" title="Ajouter une note">${icon('plus')}</button></td>` : ''}
          ${sheetAvg(r.avg)}
        </tr>`;
    }).join('');
    const tfoot = foot ? `
      <tfoot>
        <tr class="sheet__foot">
          <th class="sheet__row" scope="row" colspan="${n + 1 + (canAdd ? 1 : 0)}">${foot.label}</th>
          ${sheetAvg(foot.avg)}
        </tr>
      </tfoot>` : '';
    return `
      <div class="sheet-wrap" role="region" aria-label="${esc(caption)}" tabindex="0">
        <table class="sheet">
          <caption class="sr-only">${esc(caption)}</caption>
          <thead>
            <tr>
              <th class="sheet__corner" scope="col">${corner}</th>
              ${cols}
              ${addHead}
              <th class="sheet__avg sheet__avg--head" scope="col">Moyenne</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
          ${tfoot}
        </table>
      </div>
      <p class="sheet__hint">${icon('pencil')}Touche une note pour la changer · ×½ petit test · ×1 test · ×2 examen</p>`;
  }


  /* ---------- 4. VIEW 2: ONE BRANCH ---------- */
  function renderBranch() {
    const b = findBranch(branchId);
    if (!b) { go(''); return; }
    branchView.style.setProperty('--hue', b.hue);
    $('[data-gv-title]').textContent = b.name;
    $('[data-gv-off]').hidden = b.counts !== false;
    document.title = `${b.name} · Notes et moyennes · Brig Maëlle`;

    // The 3 boxes: they also choose the period of the tabs
    const s = D.branchStats(data, b.id);
    $('[data-gv-stats]').innerHTML = [['s1', 'Semestre 1'], ['s2', 'Semestre 2'], ['year', 'Année']].map(([key, label]) => {
      const v = s[key];
      return `
        <button class="gstat" type="button" role="radio" data-period="${key}" aria-checked="${key === period}">
          <span class="gstat__label">${label}</span>
          <span class="gstat__value v-${v === null ? 'none' : v < 4 ? 'low' : 'ok'}">${D.format(v)}</span>
          ${v === null ? '<span class="gstat__empty">Pas de note</span>' : `<span class="pill pill--bulletin is-${v < 4 ? 'low' : 'ok'}">bulletin ${bullText(bulletin(v))}</span>`}
        </button>`;
    }).join('');

    // Tabs
    document.querySelectorAll('[data-gtab]').forEach((t) => {
      const on = t.dataset.gtab === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll('[data-gpane]').forEach((p) => { p.hidden = p.dataset.gpane !== tab; });

    if (tab === 'overview') renderChart(b);
    if (tab === 'list') renderList(b);
    if (tab === 'whatif') renderWhatIf(b);
    if (tab === 'goal') renderGoal(b);
  }


  /* ---------- 4a. PROGRESS CHART ----------
     An SVG drawn with the real width of the box:
     - the line = the average after each grade
     - the small dots = each grade
     - the dashed line = 4 (suffisant) */
  function renderChart(b) {
    const box = $('[data-gv-chart]');
    const grades = gradesOf(b.id, period);
    renderFacts(grades);
    if (!grades.length) {
      box.innerHTML = '<p class="muted-line gchart__empty">Ajoute une note pour voir ta progression.</p>';
      return;
    }
    const W = Math.max(260, Math.round(box.clientWidth || 600));
    const H = 240;
    const pad = { l: 30, r: 18, t: 14, b: 30 };
    const x = (i) => grades.length === 1 ? pad.l + (W - pad.l - pad.r) / 2 : pad.l + (i / (grades.length - 1)) * (W - pad.l - pad.r);
    const y = (v) => pad.t + ((6 - v) / 5) * (H - pad.t - pad.b);   // 6 on top, 1 at the bottom

    // Average after each grade
    const avgs = grades.map((g, i) => weighted(grades.slice(0, i + 1)));
    const line = avgs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const area = `${line} L${x(avgs.length - 1).toFixed(1)},${y(1)} L${x(0).toFixed(1)},${y(1)} Z`;

    const grid = [1, 2, 3, 4, 5, 6].map((v) => `
      <line class="${v === 4 ? 'gchart__four' : 'gchart__grid'}" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="gchart__axis" x="${pad.l - 10}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');

    // Dates under the chart: all of them if there are few, else first / middle / last
    const labelIdx = grades.length <= 6 ? grades.map((g, i) => i) : [0, Math.floor((grades.length - 1) / 2), grades.length - 1];
    const dates = labelIdx.map((i) => {
      const anchor = grades.length === 1 ? 'middle' : i === 0 ? 'start' : i === grades.length - 1 ? 'end' : 'middle';
      return `<text class="gchart__axis" x="${x(i)}" y="${H - 8}" text-anchor="${anchor}">${dateText(grades[i].date)}</text>`;
    }).join('');

    const dots = grades.map((g, i) => `
      <circle class="gchart__grade ${g.value < 4 ? 'is-low' : ''}" cx="${x(i)}" cy="${y(g.value)}" r="4">
        <title>${short(g.value)}${g.title ? ' · ' + esc(g.title) : ''}${g.date ? ' · ' + dateText(g.date) : ''}</title>
      </circle>`).join('');

    const last = avgs[avgs.length - 1];
    const lx = x(avgs.length - 1);
    const ly = y(last);
    box.innerHTML = `
      <svg class="gchart__svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img"
           aria-label="Progression de la moyenne : ${avgs.map(two).join(', ')}">
        <defs>
          <linearGradient id="gchart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" class="gchart__fill-top"/>
            <stop offset="1" class="gchart__fill-bottom"/>
          </linearGradient>
        </defs>
        ${grid}
        <path class="gchart__area" d="${area}" fill="url(#gchart-fill)"/>
        <path class="gchart__line" d="${line}"/>
        ${dots}
        <circle class="gchart__end" cx="${lx}" cy="${ly}" r="6.5"/>
        <text class="gchart__end-label" x="${lx - 10}" y="${ly - 12}" text-anchor="end">${two(last)}</text>
        ${dates}
      </svg>`;
  }

  // Small facts under the chart
  function renderFacts(grades) {
    const values = grades.map((g) => g.value);
    const small = grades.filter((g) => Number(g.weight) === 0.5);
    const facts = [
      ['Meilleure note', values.length ? short(Math.max(...values)) : '—'],
      ['Plus basse', values.length ? short(Math.min(...values)) : '—'],
      ['Notes', String(grades.length)],
      ['Petits tests', small.length ? D.format(weighted(small)) : '—']
    ];
    $('[data-gv-facts]').innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  }


  /* ---------- 4b. EVERY GRADE: the table "like Excel" ----------
     One row per semester of the period, the grades from left to right,
     the semester average at the end. In "Année": a last row with the
     year average. */
  function renderList(b) {
    const sems = period === 'year' ? [1, 2] : [period === 's1' ? 1 : 2];
    const stats = D.branchStats(data, b.id);
    const rows = sems.map((sem) => ({
      hue: b.hue,
      grades: gradesOf(b.id, `s${sem}`),
      avg: stats[`s${sem}`],
      addSem: sem,
      head: `<span class="sheet__sem">Semestre ${sem}</span>`
    }));
    const add = `<button class="btn btn--primary sheet__add" type="button" data-gv-add>${icon('plus')}Ajouter une note</button>`;
    if (!rows.some((r) => r.grades.length)) {
      $('[data-gv-list]').innerHTML = `<div class="empty-box"><p>Pas encore de note ici.</p>${add}</div>`;
      return;
    }
    $('[data-gv-list]').innerHTML = add + sheetHtml('Semestre', rows,
      period === 'year' ? { label: 'Année', avg: stats.year } : null,
      `Toutes les notes de ${b.name}`);
  }


  /* ---------- 4c. "ET SI…" ----------
     We add the imaginary grades to a COPY of the data, then compute
     the averages with the same functions as the real ones. */
  function withFake(b, fakes) {
    const sem = workSemester();
    const fake = fakes.map((f, i) => ({ id: `fake${i}`, branchId: b.id, semester: sem, value: f.value, weight: f.weight, date: '9999' }));
    return Object.assign({}, data, { grades: data.grades.concat(fake) });
  }

  function renderWhatIf(b) {
    const sem = workSemester();
    $('[data-wi-sem]').textContent = `Pour le semestre ${sem}.`;
    $('[data-wi-rows]').innerHTML = whatIf.map((f, i) => `
      <div class="sim-row">
        <label class="sim-row__label" for="wi-${i}">Note ${whatIf.length > 1 ? i + 1 : ''}</label>
        <input class="slider" type="range" id="wi-${i}" min="1" max="6" step="0.25" value="${f.value}" data-wi-value="${i}">
        <output class="sim-row__value v-${f.value < 4 ? 'low' : 'ok'}" for="wi-${i}">${two(f.value)}</output>
        <div class="seg seg--small" role="radiogroup" aria-label="Type">
          ${WEIGHTS.map(([w, label]) => `<button class="seg__btn" type="button" role="radio" data-wi-weight="${i}:${w}" aria-checked="${f.weight === w}" title="${label}">${TYPE[w].replace('Petit test', 'Petit')}</button>`).join('')}
        </div>
        ${whatIf.length > 1 ? `<button class="icon-btn" type="button" data-wi-remove="${i}" aria-label="Enlever cette note">${icon('x')}</button>` : ''}
      </div>`).join('');
    $('[data-wi-addrow]').hidden = whatIf.length >= 4;
    renderWhatIfResults(b);
  }

  function renderWhatIfResults(b) {
    const sem = workSemester();
    const key = `s${sem}`;
    const after = withFake(b, whatIf);
    const before = D.branchStats(data, b.id);
    const now = D.branchStats(after, b.id);
    const rows = [
      [`Moyenne du semestre ${sem}`, before[key], now[key]],
      ['Bulletin', bulletin(before[key]), bulletin(now[key]), true],
      ['Moyenne de l’année', before.year, now.year],
      ['Moyenne générale', D.generalAverage(data, key), D.generalAverage(after, key)]
    ];
    $('[data-wi-results]').innerHTML = rows.map(([label, a, z, isBull]) => {
      const diff = a === null || z === null ? null : z - a;
      const fmt = (v) => (v === null ? '—' : isBull ? bullText(v) : two(v));
      return `
        <div class="result">
          <span class="result__label">${label}</span>
          <span class="result__values">
            <span class="result__before">${fmt(a)}</span>
            ${icon('chev-right')}
            <strong class="v-${z !== null && z < 4 ? 'low' : 'ok'}">${fmt(z)}</strong>
          </span>
          ${diff === null || Math.abs(diff) < 0.005 ? '<span class="pill pill--plain">=</span>'
            : `<span class="pill pill--trend is-${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '+' : '−'}${isBull ? bullText(Math.abs(diff)) : two(Math.abs(diff))}</span>`}
        </div>`;
    }).join('');
  }


  /* ---------- 4d. "OBJECTIF" ----------
     Grade needed = (target × (all weights + new weights) − points already) ÷ new weights
     The bulletin rounds to ½, so bulletin 5 needs an average of at least 4,75. */
  const TARGETS = [4, 4.5, 5, 5.5, 6];

  function renderGoal(b) {
    const sem = workSemester();
    const target = goals[b.id] || 5;
    $('[data-goal-sem]').textContent = `Pour le semestre ${sem}. Le bulletin arrondit au demi-point.`;
    segOnce($('[data-goal-targets]'), TARGETS.map((t) => `
      <button class="goal-target" type="button" role="radio" data-goal-target="${t}" aria-checked="false">
        <b>${bullText(t)}</b><small>moyenne ≥ ${two(Math.max(1, t - 0.25))}</small>
      </button>`).join(''), 'data-goal-target', target);
    segOnce($('[data-goal-count]'), [1, 2, 3].map((n) =>
      `<button class="seg__btn" type="button" role="radio" data-goal-n="${n}" aria-checked="false">${n} test${n > 1 ? 's' : ''}</button>`).join(''), 'data-goal-n', goal.count);
    segOnce($('[data-goal-weight]'), WEIGHTS.map(([w, label]) =>
      `<button class="seg__btn" type="button" role="radio" data-goal-w="${w}" aria-checked="false">${label}</button>`).join(''), 'data-goal-w', goal.weight);

    // The math
    const grades = gradesOf(b.id, `s${sem}`);
    const points = grades.reduce((sum, g) => sum + g.value * (Number(g.weight) || 1), 0);
    const weights = grades.reduce((sum, g) => sum + (Number(g.weight) || 1), 0);
    const need = target - 0.25;                   // lowest average that gives this bulletin
    const extra = goal.count * goal.weight;
    const needed = (need * (weights + extra) - points) / extra;
    const best = (points + 6 * extra) / (weights + extra);
    const tests = goal.count > 1 ? `à chacun des ${goal.count} prochains tests` : 'au prochain test';

    // The next tests of this branch in the Agenda
    const today = D.dayKey(new Date());
    const next = (data.tests || []).filter((t) => t.branchId === b.id && t.date >= today).sort((a, c) => a.date.localeCompare(c.date))[0];
    const nextLine = next ? `<p class="goal-result__next">${icon('flag')}Prochain test : <b>${esc(next.title)}</b> · ${D.relativeDay(D.parseDay(next.date)).text}</p>` : '';

    let html;
    if (needed <= 1) {
      html = `<p class="goal-result__big is-msg is-ok">${icon('check')}C’est déjà gagné</p>
        <p>Même avec un 1 ${tests}, ton bulletin reste à ${bullText(target)} ou plus.</p>`;
    } else if (needed > 6) {
      html = `<p class="goal-result__big is-msg is-low">Pas possible cette fois</p>
        <p>Même avec des 6 ${tests}, ta moyenne serait de ${two(best)} (bulletin ${bullText(bulletin(best))}). Essaie avec plus de tests.</p>`;
    } else {
      const safe = Math.ceil(needed * 2) / 2;   // rounded up to a half point
      html = `<p class="goal-result__label">Il te faut au moins</p>
        <p class="goal-result__big ${needed > 5.5 ? 'is-low' : ''}">${two(needed)}</p>
        <p>${tests} pour avoir <b>${bullText(target)}</b> au bulletin. Vise <b>${short(safe)}</b> pour être sûre.</p>`;
    }
    $('[data-goal-result]').innerHTML = html + nextLine;
  }


  /* ---------- 5. THE GRADE FORM ---------- */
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
      branchId: grade ? grade.branchId : (opts && opts.branchId) || lastBranch(),
      weight: grade ? Number(grade.weight) || 1 : 1,
      semester: grade ? grade.semester : (opts && opts.semester) || currentSemester(),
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
    if (typeof gradeDialog.showModal === 'function') gradeDialog.showModal(); else gradeDialog.setAttribute('open', '');
    if (!data.branches.length) $('[data-gd-error]').textContent = 'Ajoute d’abord une branche avec « + Ajouter une branche ».';
    if (!form.branchId) {
      const first = gradeDialog.querySelector('input[name="gbranch"]');
      if (first) first.focus();
    } else {
      valueInput.focus();
    }
  }

  // The branch she used last time (or the only one): one click less
  function lastBranch() {
    if (data.branches.length === 1) return data.branches[0].id;
    let id = null;
    try { id = localStorage.getItem('bm-last-branch'); } catch (e) { /* ignore */ }
    return findBranch(id) ? id : null;
  }

  function closeGrade() {
    if (typeof gradeDialog.close === 'function') gradeDialog.close(); else gradeDialog.removeAttribute('open');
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
    try { localStorage.setItem('bm-last-branch', values.branchId); } catch (err) { /* ignore */ }
    const wasNew = !editingId;
    closeGrade();

    // The period on screen follows the grade she just added
    if (period !== 'year' && period !== `s${values.semester}`) period = `s${values.semester}`;
    render();
    BM.toast(wasNew ? `Note ${short(value)} ajoutée en ${findBranch(values.branchId).name} !` : 'Note modifiée.');
  });

  $('[data-gd-delete]').addEventListener('click', () => showConfirm(true));
  $('[data-gd-no]').addEventListener('click', () => { showConfirm(false); $('[data-gd-delete]').focus(); });
  $('[data-gd-yes]').addEventListener('click', () => {
    data = D.load();
    const removed = data.grades.find((g) => g.id === editingId);
    data.grades = data.grades.filter((g) => g.id !== editingId);
    save();
    closeGrade();
    render();
    // "Annuler" puts it back (6 s, or Ctrl+Z)
    BM.toast('Note supprimée.', {
      action: 'Annuler',
      onAction: () => {
        if (!removed) return;
        data = D.load();
        data.grades.push(removed);
        save();
        render();
        BM.toast('Note remise.');
      }
    });
  });

  gradeDialog.addEventListener('click', (e) => { if (e.target === gradeDialog) closeGrade(); });
  gradeDialog.addEventListener('close', () => { editingId = null; });


  /* ---------- 6. THE BRANCH FORM ----------
     Add a branch, or change its name / color / "compte dans la moyenne".
     Deleting a branch also deletes its grades, its tests (Agenda)
     and her notes and photos of those tests (Révision). */
  // A branch color = one number on the color wheel (0–359), the "hue".
  // The 8 first colors of the site are kept (same numbers), 9 new ones added.
  // Any other number is possible with the rainbow slider ("Personnalisée").
  const COLORS = [
    { hue: 8, name: 'Corail' }, { hue: 22, name: 'Orange' }, { hue: 34, name: 'Ambre' },
    { hue: 45, name: 'Jaune' }, { hue: 68, name: 'Citron' }, { hue: 100, name: 'Vert pomme' },
    { hue: 145, name: 'Vert' }, { hue: 165, name: 'Menthe' }, { hue: 185, name: 'Turquoise' },
    { hue: 200, name: 'Ciel' }, { hue: 215, name: 'Bleu' }, { hue: 238, name: 'Indigo' },
    { hue: 265, name: 'Violet' }, { hue: 290, name: 'Orchidée' }, { hue: 318, name: 'Magenta' },
    { hue: 334, name: 'Rose' }, { hue: 350, name: 'Rouge' }
  ];
  const FIRST_COLORS = [350, 22, 45, 145, 185, 215, 265, 318];   // given first to new branches
  const nameInput = $('#branch-name');
  let editingBranchId = null;    // null = new branch
  let pickedHue = 350;

  // The first color nobody uses yet
  function nextFreeHue() {
    const used = data.branches.map((b) => Number(b.hue));
    // "Free" = not close to a used color (less than 8 steps apart on the wheel)
    const isFree = (h) => used.every((u) => { const d = Math.abs(u - h) % 360; return Math.min(d, 360 - d) >= 8; });
    // First the 8 classic colors, then the others, then anything
    const free = FIRST_COLORS.concat(COLORS.map((c) => c.hue)).find(isFree);
    return free !== undefined ? free : COLORS[data.branches.length % COLORS.length].hue;
  }

  // Drawn once when the window opens; then syncColor() only updates it
  // (so the slider can be dragged smoothly)
  function renderSwatches() {
    // Colors already used by OTHER branches: a small ring + the name in the tooltip
    // ("close" = less than 8 steps apart on the color wheel, they look the same)
    const others = data.branches.filter((b) => b.id !== editingBranchId);
    const near = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) < 8; };
    $('[data-bd-swatches]').innerHTML = COLORS.map((c) => {
      const owner = others.find((b) => near(Number(b.hue), c.hue));
      const used = owner ? owner.name : '';
      const label = used ? `${c.name} (déjà prise par ${used})` : c.name;
      return `
      <label class="swatch${used ? ' is-used' : ''}" style="--hue: ${c.hue}" title="${esc(label)}">
        <input type="radio" name="bhue" value="${c.hue}">
        <span class="sr-only">${esc(label)}</span>
      </label>`;
    }).join('') + `
      <label class="swatch swatch--custom" data-bd-custom title="Personnalisée (avec la barre arc-en-ciel)">
        <input type="radio" name="bhue" value="custom">
        <span class="sr-only">Couleur personnalisée</span>
      </label>`;
    syncColor();
  }

  // Show the chosen color everywhere: the checked dot, the slider, the preview
  function syncColor() {
    const known = COLORS.some((c) => c.hue === pickedHue);
    branchDialog.querySelectorAll('input[name="bhue"]').forEach((r) => {
      r.checked = r.value === 'custom' ? !known : Number(r.value) === pickedHue;
    });
    const custom = $('[data-bd-custom]');
    if (custom) custom.style.setProperty('--hue', pickedHue);
    $('[data-bd-hue]').value = pickedHue;
    $('[data-bd-preview]').style.setProperty('--hue', pickedHue);
    $('[data-bd-preview-name]').textContent = nameInput.value.trim() || 'Nouvelle branche';
  }

  function showBranchConfirm(on) {
    $('[data-bd-actions]').hidden = on;
    $('[data-bd-confirm]').hidden = !on;
    if (on) $('[data-bd-no]').focus();
  }

  function openBranchForm(branch) {
    data = D.load();
    editingBranchId = branch ? branch.id : null;
    pickedHue = branch ? branch.hue : nextFreeHue();
    $('[data-bd-title]').textContent = branch ? 'Modifier la branche' : 'Nouvelle branche';
    $('[data-bd-submit]').textContent = branch ? 'Enregistrer' : 'Ajouter';
    nameInput.value = branch ? branch.name : '';
    $('#branch-counts').checked = branch ? branch.counts !== false : true;
    $('[data-bd-error]').textContent = '';
    $('[data-bd-delete]').hidden = !branch;
    showBranchConfirm(false);
    renderSwatches();
    if (typeof branchDialog.showModal === 'function') branchDialog.showModal(); else branchDialog.setAttribute('open', '');
    nameInput.focus();
  }

  function closeBranchForm() {
    if (typeof branchDialog.close === 'function') branchDialog.close(); else branchDialog.removeAttribute('open');
  }

  // Returns an error message, or '' if the name is OK
  function checkName(name) {
    if (!name) return 'Écris le nom de la branche.';
    const taken = data.branches.some((b) => b.id !== editingBranchId && b.name.toLowerCase() === name.toLowerCase());
    return taken ? 'Cette branche existe déjà.' : '';
  }

  branchDialog.addEventListener('change', (e) => {
    if (e.target.name !== 'bhue') return;
    // "custom" = the color of the slider
    pickedHue = e.target.value === 'custom' ? Number($('[data-bd-hue]').value) : Number(e.target.value);
    syncColor();
  });

  // The rainbow slider: the color follows while she drags
  $('[data-bd-hue]').addEventListener('input', (e) => {
    pickedHue = Number(e.target.value);
    syncColor();
  });

  // The preview shows the name while she types it
  nameInput.addEventListener('input', () => {
    $('[data-bd-preview-name]').textContent = nameInput.value.trim() || 'Nouvelle branche';
  });

  $('[data-branch-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    data = D.load();
    const name = nameInput.value.trim();
    const error = checkName(name);
    $('[data-bd-error]').textContent = error;
    if (error) { nameInput.focus(); return; }
    const counts = $('#branch-counts').checked;
    if (editingBranchId) {
      Object.assign(findBranch(editingBranchId), { name, hue: pickedHue, counts });
      save();
      closeBranchForm();
      render();
      BM.toast('Branche modifiée.');
    } else {
      data.branches.push({ id: D.makeId(), name, hue: pickedHue, counts });
      save();
      render();
      BM.toast(`« ${name} » ajoutée !`);
      // The window stays open to add the next branch quickly
      editingBranchId = null;
      nameInput.value = '';
      pickedHue = nextFreeHue();
      renderSwatches();
      nameInput.focus();
    }
  });

  $('[data-bd-delete]').addEventListener('click', () => {
    const grades = data.grades.filter((g) => g.branchId === editingBranchId).length;
    const tests = (data.tests || []).filter((t) => t.branchId === editingBranchId).length;
    const parts = [];
    if (grades) parts.push(grades > 1 ? `ses ${grades} notes` : 'sa note');
    if (tests) parts.push(tests > 1 ? `ses ${tests} tests` : 'son test');
    $('[data-bd-confirm-text]').textContent = `Supprimer cette branche${parts.length ? ', ' + parts.join(' et ') : ''} ?`;
    showBranchConfirm(true);
  });
  $('[data-bd-no]').addEventListener('click', () => { showBranchConfirm(false); $('[data-bd-delete]').focus(); });
  $('[data-bd-yes]').addEventListener('click', () => {
    const id = editingBranchId;
    data = D.load();
    const branch = findBranch(id);
    // Keep a copy of everything, for "Annuler"
    const place = data.branches.findIndex((b) => b.id === id);
    const oldGrades = data.grades.filter((g) => g.branchId === id);
    const oldTests = (data.tests || []).filter((t) => t.branchId === id);
    data.branches = data.branches.filter((b) => b.id !== id);
    data.grades = data.grades.filter((g) => g.branchId !== id);
    data.tests = (data.tests || []).filter((t) => t.branchId !== id);
    save();
    closeBranchForm();
    if (branchId === id) go(''); else render();
    BM.toast(`« ${branch ? branch.name : 'Branche'} » supprimée.`, {
      action: 'Annuler',
      onAction: () => {
        if (!branch) return;
        data = D.load();
        data.branches.splice(Math.max(0, place), 0, branch);   // back at the same place
        data.grades = data.grades.concat(oldGrades);
        data.tests = (data.tests || []).concat(oldTests);
        save();
        render();
        BM.toast(`« ${branch.name} » est revenue.`);
      },
      // Not undone: now her notes and photos of these tests are really deleted
      onClose: (undone) => {
        if (undone || !BM.notesDB) return;
        oldTests.forEach((t) => BM.notesDB.deleteKey(`test:${t.id}`));
      }
    });
  });

  branchDialog.addEventListener('click', (e) => {
    if (e.target === branchDialog || e.target.closest('[data-bd-close]')) closeBranchForm();
  });


  /* ---------- 7. NAVIGATION, CLICKS, KEYBOARD ----------
     notes.html#branche-ID = the page of one branch (back button works) */
  function render() {
    if (branchId) renderBranch(); else renderHub();
  }

  function go(hash) {
    if (location.hash !== hash) {
      try {
        history.pushState(null, '', location.pathname + location.search + hash);
      } catch (e) {
        location.hash = hash;
        return;
      }
    }
    route();
  }

  function route() {
    const hash = decodeURIComponent(location.hash.slice(1));
    // notes.html#nouvelle-branche (from other pages) = open the "new branch" window
    // notes.html#nouvelle-note (search window) = open the "new grade" window
    if (hash === 'nouvelle-note') {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
      branchId = null;
      hubView.hidden = false;
      branchView.hidden = true;
      renderHub();
      openGrade(null);
      return;
    }
    if (hash === 'nouvelle-branche') {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
      branchId = null;
      hubView.hidden = false;
      branchView.hidden = true;
      renderHub();
      openBranchForm(null);
      return;
    }
    const id = hash.startsWith('branche-') ? hash.slice(8) : null;
    branchId = findBranch(id) ? id : null;
    hubView.hidden = !!branchId;
    branchView.hidden = !branchId;
    if (branchId) {
      tab = 'overview';
      whatIf = [{ value: 5, weight: 1 }];
      renderBranch();
      window.scrollTo({ top: 0, behavior: 'auto' });
      $('[data-gv-title]').focus({ preventScroll: true });
    } else {
      document.title = 'Notes et moyennes · Brig Maëlle';
      renderHub();
    }
  }

  function setPeriod(p) {
    period = p;
    try { localStorage.setItem(PERIOD_KEY, period); } catch (err) { /* ignore */ }
    render();
  }

  document.addEventListener('click', (e) => {
    // Buttons that redraw the page change smoothly (View Transition, js/common.js)
    const smooth = BM.vt && e.target.closest('[data-period], [data-gtab], [data-filter], [data-open-branch], [data-back], [data-wi-addrow], [data-wi-remove]') ? BM.vt : (fn) => fn();
    smooth(() => {
    const t = e.target;
    // Inside the grade form
    if (t.closest('[data-gd-close]')) { closeGrade(); return; }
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
    if (gradeDialog.open || branchDialog.open) return;
    if (t.closest('[data-new-branch]')) { openBranchForm(null); return; }
    if (t.closest('[data-edit-branch]')) { openBranchForm(findBranch(branchId)); return; }

    const per = t.closest('[data-period]');
    const gtab = t.closest('[data-gtab]');
    const edit = t.closest('[data-edit-grade]');
    const wiW = t.closest('[data-wi-weight]');
    const wiRm = t.closest('[data-wi-remove]');
    const target = t.closest('[data-goal-target]');
    const gN = t.closest('[data-goal-n]');
    const gW = t.closest('[data-goal-w]');

    if (per) setPeriod(per.dataset.period);
    else if (gtab) { tab = gtab.dataset.gtab; renderBranch(); }
    else if (t.closest('[data-filter]')) { filter = t.closest('[data-filter]').dataset.filter; renderHub(); }
    else if (t.closest('[data-open-branch]')) go(`#branche-${t.closest('[data-open-branch]').dataset.openBranch}`);
    else if (t.closest('[data-back]')) go('');
    else if (t.closest('[data-new-grade]')) openGrade(null);
    else if (t.closest('[data-gv-add]')) openGrade(null, { branchId, semester: period === 'year' ? null : workSemester() });
    else if (t.closest('[data-gv-add-sem]')) openGrade(null, { branchId, semester: Number(t.closest('[data-gv-add-sem]').dataset.gvAddSem) });
    else if (edit) openGrade(data.grades.find((g) => g.id === edit.dataset.editGrade));
    else if (wiW) {
      // Only move the "chosen" mark in this row (the pill slides), then update the results
      const [i, w] = wiW.dataset.wiWeight.split(':');
      whatIf[i].weight = Number(w);
      wiW.parentElement.querySelectorAll('[data-wi-weight]').forEach((b) => b.setAttribute('aria-checked', String(b === wiW)));
      renderWhatIfResults(findBranch(branchId));
    }
    else if (wiRm) { whatIf.splice(Number(wiRm.dataset.wiRemove), 1); renderBranch(); }
    else if (t.closest('[data-wi-addrow]')) { whatIf.push({ value: 5, weight: 1 }); renderBranch(); }
    else if (target) {
      goals[branchId] = Number(target.dataset.goalTarget);
      try { localStorage.setItem(GOALS_KEY, JSON.stringify(goals)); } catch (err) { /* ignore */ }
      renderBranch();
    } else if (gN) { goal.count = Number(gN.dataset.goalN); renderBranch(); }
    else if (gW) { goal.weight = Number(gW.dataset.goalW); renderBranch(); }
    });
  });

  // "Et si…" slider: update the number and the results while she slides
  document.addEventListener('input', (e) => {
    const i = e.target.dataset ? e.target.dataset.wiValue : undefined;
    if (i === undefined) return;
    const v = Number(e.target.value);
    whatIf[i].value = v;
    const out = e.target.nextElementSibling;
    out.textContent = two(v);
    out.className = `sim-row__value v-${v < 4 ? 'low' : 'ok'}`;
    renderWhatIfResults(findBranch(branchId));
  });

  // Tabs: arrow keys. N = new grade. Escape = back to all branches.
  document.addEventListener('keydown', (e) => {
    if (gradeDialog.open || branchDialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest('[role="tablist"]') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const tabs = ['overview', 'list', 'whatif', 'goal'];
      tab = tabs[(tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : 3)) % 4];
      renderBranch();
      $(`[data-gtab="${tab}"]`).focus();
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      openGrade(null, branchId ? { branchId } : null);
    } else if (e.key === 'Escape' && branchId) {
      go('');
    }
  });

  // The chart follows the width of the screen
  if (window.ResizeObserver) {
    let last = 0;
    new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w && w !== last && branchId && tab === 'overview') { last = w; renderChart(findBranch(branchId)); }
    }).observe($('[data-gv-chart]'));
  }

  window.addEventListener('popstate', () => BM.vt(route));
  window.addEventListener('hashchange', () => BM.vt(route));
  window.addEventListener('storage', (e) => {
    if (e.key !== 'bm-data' || gradeDialog.open || branchDialog.open) return;
    data = D.load();
    render();
  });

  route();
})();
