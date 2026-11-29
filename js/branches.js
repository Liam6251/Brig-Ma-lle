/* =============================================================
   BRIG MAËLLE · "Mes branches" page script
   1. Setup (colors, saved data, page elements)
   2. Stats (general average, best branch, branch to work on)
   3. Branch cards (normal / edit / delete confirmation)
   4. Bar chart
   5. Add form
   6. Clicks and changes on the cards
   The data (branches + grades) is loaded and saved by js/data.js.
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const D = BM.data;
  if (!D) return;

  /* ---------- 1. SETUP ---------- */
  // Colors she can pick for a branch (hue = position on the color wheel)
  const COLORS = [
    { hue: 350, name: 'Rouge' },
    { hue: 22, name: 'Orange' },
    { hue: 45, name: 'Jaune' },
    { hue: 145, name: 'Vert' },
    { hue: 185, name: 'Turquoise' },
    { hue: 215, name: 'Bleu' },
    { hue: 265, name: 'Violet' },
    { hue: 318, name: 'Magenta' }
  ];

  let data = D.load();
  let editingId = null;    // the branch being renamed (or null)
  let deletingId = null;   // the branch waiting for "Supprimer ?" (or null)

  const $ = (selector) => document.querySelector(selector);
  const listEl = $('[data-list]');
  const emptyEl = $('[data-empty]');
  const countEl = $('[data-count]');
  const chartEl = $('[data-chart]');
  const addForm = $('[data-add-form]');
  const addOpenBtn = $('[data-add-open]');
  const addInput = $('#add-name');

  // User text must never be read as HTML: "<" becomes "&lt;" etc.
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function save() {
    if (!D.save(data)) BM.toast('Impossible d’enregistrer dans ce navigateur.');
  }

  function findBranch(id) {
    return data.branches.find((b) => b.id === id);
  }

  // The first color nobody uses yet (or start again from the first one)
  function nextFreeHue() {
    const used = data.branches.map((b) => b.hue);
    const free = COLORS.find((c) => !used.includes(c.hue));
    return free ? free.hue : COLORS[data.branches.length % COLORS.length].hue;
  }

  // Returns an error message, or '' if the name is OK
  function checkName(name, ignoreId) {
    if (!name) return 'Écris le nom de la branche.';
    const taken = data.branches.some((b) => b.id !== ignoreId && b.name.toLowerCase() === name.toLowerCase());
    return taken ? 'Cette branche existe déjà.' : '';
  }

  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';

  function swatchesHtml(prefix, selectedHue) {
    return COLORS.map((c) => `
      <label class="swatch" style="--hue: ${c.hue}">
        <input type="radio" name="${prefix}-hue" id="${prefix}-hue-${c.hue}" value="${c.hue}" ${c.hue === selectedHue ? 'checked' : ''}>
        <span class="sr-only">${c.name}</span>
      </label>`).join('');
  }


  /* ---------- 2. STATS ---------- */
  function renderStats() {
    const general = D.generalAverage(data, 'year');
    // Branches really used: switch on AND at least one grade
    const counted = data.branches.filter((b) => b.counts !== false && D.branchStats(data, b.id).year !== null).length;

    $('[data-general]').textContent = D.format(general);
    $('[data-general-meta]').textContent = general === null
      ? 'Pas encore de notes. Elles s’ajouteront dans « Notes et moyennes ».'
      : `S1 ${D.format(D.generalAverage(data, 's1'))} · S2 ${D.format(D.generalAverage(data, 's2'))} · ${counted} branche${counted > 1 ? 's' : ''} comptée${counted > 1 ? 's' : ''}`;

    // Only branches that already have grades can be compared
    const ranked = data.branches
      .map((b) => ({ branch: b, avg: D.branchStats(data, b.id).year }))
      .filter((item) => item.avg !== null)
      .sort((a, b) => b.avg - a.avg);

    showRankedBranch('best', ranked[0], 'Pas encore de notes.');
    showRankedBranch('worst', ranked.length > 1 ? ranked[ranked.length - 1] : null,
      ranked.length === 1 ? 'Il faut des notes dans 2 branches.' : 'Pas encore de notes.');
  }

  function showRankedBranch(name, item, emptyText) {
    const nameEl = $(`[data-${name}]`);
    const metaEl = $(`[data-${name}-meta]`);
    if (!item) {
      nameEl.textContent = '—';
      metaEl.textContent = emptyText;
      return;
    }
    nameEl.style.setProperty('--hue', item.branch.hue);
    nameEl.innerHTML = markSvg + `<span>${escapeHtml(item.branch.name)}</span>`;
    metaEl.textContent = `Moyenne ${D.format(item.avg)} sur 6`;
  }


  /* ---------- 3. BRANCH CARDS ---------- */
  function cardHtml(branch) {
    const id = escapeHtml(branch.id);
    const name = escapeHtml(branch.name);

    // a) Edit mode: a small form inside the card
    if (branch.id === editingId) {
      return `
        <li class="branch" style="--hue: ${branch.hue}" data-id="${id}">
          <form class="branch-edit" data-edit-form novalidate>
            <div class="field">
              <label for="edit-name">Nom de la branche</label>
              <input class="input" id="edit-name" name="name" maxlength="40" autocomplete="off" value="${name}">
            </div>
            <fieldset class="field">
              <legend>Couleur</legend>
              <div class="swatches">${swatchesHtml('edit', branch.hue)}</div>
            </fieldset>
            <p class="form-error" data-error aria-live="polite"></p>
            <div class="form-actions">
              <button class="btn btn--ghost" type="button" data-action="cancel">Annuler</button>
              <button class="btn btn--primary" type="submit">Enregistrer</button>
            </div>
          </form>
        </li>`;
    }

    // b) Delete mode: ask before deleting
    if (branch.id === deletingId) {
      const count = D.branchStats(data, branch.id).count;
      const tests = (data.tests || []).filter((t) => t.branchId === branch.id).length;
      const parts = [];
      if (count) parts.push(`${count} note${count > 1 ? 's' : ''}`);
      if (tests) parts.push(`${tests} test${tests > 1 ? 's' : ''}`);
      return `
        <li class="branch" style="--hue: ${branch.hue}" data-id="${id}">
          <div class="branch__top">${markSvg}<h3 class="branch__name">${name}</h3></div>
          <p class="branch__confirm">Supprimer cette branche${parts.length ? ` et ses ${parts.join(' et ')}` : ''}&nbsp;?</p>
          <div class="form-actions">
            <button class="btn btn--ghost" type="button" data-action="cancel">Annuler</button>
            <button class="btn btn--danger" type="button" data-action="confirm-delete">Supprimer</button>
          </div>
        </li>`;
    }

    // c) Normal card: averages + switch
    const s = D.branchStats(data, branch.id);
    const counts = branch.counts !== false;
    return `
      <li class="branch ${counts ? '' : 'is-off'}" style="--hue: ${branch.hue}" data-id="${id}">
        <div class="branch__top">
          ${markSvg}
          <h3 class="branch__name">${name}</h3>
          <div class="branch__actions">
            <button class="icon-btn" type="button" data-action="edit" aria-label="Modifier ${name}"><svg class="ic" aria-hidden="true"><use href="#i-pencil"/></svg></button>
            <button class="icon-btn" type="button" data-action="delete" aria-label="Supprimer ${name}"><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg></button>
          </div>
        </div>
        <p class="branch__avg ${s.year === null ? 'is-empty' : ''}">${D.format(s.year)}<small>/6</small></p>
        <dl class="branch__details">
          <div><dt>Semestre 1</dt><dd>${D.format(s.s1)}</dd></div>
          <div><dt>Semestre 2</dt><dd>${D.format(s.s2)}</dd></div>
          <div><dt>Notes</dt><dd>${s.count}</dd></div>
        </dl>
        <label class="switch">
          <input type="checkbox" id="counts-${id}" data-action="toggle" ${counts ? 'checked' : ''}>
          <span class="switch__ui" aria-hidden="true"></span>
          Compte dans la moyenne
        </label>
      </li>`;
  }

  function renderList() {
    const total = data.branches.length;
    countEl.textContent = total ? `(${total})` : '';
    listEl.innerHTML = data.branches.map(cardHtml).join('');
    emptyEl.hidden = total > 0;
    // No branch yet: open the form straight away
    if (!total) openAddForm(false);
  }


  /* ---------- 4. BAR CHART ---------- */
  function renderChart() {
    if (!data.branches.length) {
      chartEl.innerHTML = '<p class="chart__empty">Le graphique apparaîtra quand tu auras des branches et des notes.</p>';
      return;
    }
    const rows = data.branches.map((b) => {
      const avg = D.branchStats(data, b.id).year;
      // Bar length: grade 1 = 0%, grade 6 = 100%
      const width = avg === null ? 0 : ((avg - 1) / 5) * 100;
      const off = b.counts === false;
      return `
        <div class="chart__row ${off ? 'is-off' : ''}" style="--hue: ${b.hue}">
          <span class="chart__label">${markSvg}<span class="chart__name">${escapeHtml(b.name)}</span></span>
          <span class="chart__track"><span class="chart__bar" style="width: ${width.toFixed(1)}%"></span></span>
          <span class="chart__value">${D.format(avg)}</span>
        </div>`;
    }).join('');

    const ticks = [1, 2, 3, 4, 5, 6].map((n) => `<span style="left: ${(n - 1) * 20}%">${n}</span>`).join('');
    chartEl.innerHTML = rows + `<div class="chart__axis" aria-hidden="true"><span></span><span class="chart__ticks">${ticks}</span><span></span></div>`;
  }

  function renderAll() {
    renderStats();
    renderList();
    renderChart();
  }


  /* ---------- 5. ADD FORM ---------- */
  function openAddForm(focus) {
    addForm.hidden = false;
    addOpenBtn.setAttribute('aria-expanded', 'true');
    $('[data-swatches="add"]').innerHTML = swatchesHtml('add', nextFreeHue());
    if (focus) addInput.focus();
  }

  function closeAddForm() {
    if (!data.branches.length) return;   // keep it open while there is no branch
    addForm.hidden = true;
    addOpenBtn.setAttribute('aria-expanded', 'false');
    addForm.querySelector('[data-error]').textContent = '';
    addOpenBtn.focus();
  }

  addOpenBtn.addEventListener('click', () => {
    if (addForm.hidden) openAddForm(true); else closeAddForm();
  });

  $('[data-add-close]').addEventListener('click', closeAddForm);

  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = addInput.value.trim();
    const error = checkName(name, null);
    addForm.querySelector('[data-error]').textContent = error;
    if (error) { addInput.focus(); return; }

    const checked = addForm.querySelector('input[name="add-hue"]:checked');
    data.branches.push({ id: D.makeId(), name, hue: checked ? Number(checked.value) : nextFreeHue(), counts: true });
    save();
    renderAll();
    BM.toast(`« ${name} » ajoutée !`);

    // The form stays open to add the next branch quickly
    addInput.value = '';
    openAddForm(true);
  });


  /* ---------- 6. CLICKS AND CHANGES ON THE CARDS ---------- */
  listEl.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const id = button.closest('[data-id]').dataset.id;
    const action = button.dataset.action;

    if (action === 'edit') {
      editingId = id;
      deletingId = null;
      renderList();
      const input = $('#edit-name');
      input.focus();
      input.select();
    } else if (action === 'delete') {
      deletingId = id;
      editingId = null;
      renderList();
      listEl.querySelector(`[data-id="${id}"] [data-action="cancel"]`).focus();
    } else if (action === 'cancel') {
      editingId = null;
      deletingId = null;
      renderList();
      listEl.querySelector(`[data-id="${id}"] [data-action="edit"]`).focus();
    } else if (action === 'confirm-delete') {
      const branch = findBranch(id);
      data.branches = data.branches.filter((b) => b.id !== id);
      data.grades = data.grades.filter((g) => g.branchId !== id);   // its grades go too
      // ...and its tests, with their notes and photos
      (data.tests || []).filter((t) => t.branchId === id).forEach((t) => {
        if (BM.notesDB) BM.notesDB.deleteKey(`test:${t.id}`);
      });
      data.tests = (data.tests || []).filter((t) => t.branchId !== id);
      deletingId = null;
      save();
      renderAll();
      BM.toast(`« ${branch.name} » supprimée.`);
    }
  });

  // Saving the edit form
  listEl.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    const id = form.closest('[data-id]').dataset.id;
    const input = form.querySelector('#edit-name');
    const name = input.value.trim();
    const error = checkName(name, id);
    form.querySelector('[data-error]').textContent = error;
    if (error) { input.focus(); return; }

    const branch = findBranch(id);
    branch.name = name;
    const checked = form.querySelector('input[name="edit-hue"]:checked');
    if (checked) branch.hue = Number(checked.value);
    editingId = null;
    save();
    renderAll();
    listEl.querySelector(`[data-id="${id}"] [data-action="edit"]`).focus();
  });

  // The "Compte dans la moyenne" switch
  listEl.addEventListener('change', (event) => {
    if (event.target.dataset.action !== 'toggle') return;
    const id = event.target.closest('[data-id]').dataset.id;
    findBranch(id).counts = event.target.checked;
    save();
    renderAll();
    $(`#counts-${CSS.escape(id)}`).focus();   // keep the keyboard focus on the switch
  });

  // Escape closes the form that is open
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (editingId || deletingId) {
      const id = editingId || deletingId;
      editingId = null;
      deletingId = null;
      renderList();
      const editBtn = listEl.querySelector(`[data-id="${id}"] [data-action="edit"]`);
      if (editBtn) editBtn.focus();
    } else if (!addForm.hidden) {
      closeAddForm();
    }
  });

  // Another tab changed the data (for example the grades page): refresh
  window.addEventListener('storage', (event) => {
    if (event.key !== 'bm-data') return;
    data = D.load();
    renderAll();
  });

  renderAll();
})();
