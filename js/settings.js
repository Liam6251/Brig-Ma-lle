/* =============================================================
   BRIG MAËLLE · "Réglages" page script
   1. Show the current settings (which button is on)
   2. Change a setting (saved and applied at once)
   3. Left list: jump to a group
   4. Data: counts, backup (copy), restore, reset, erase everything
   The settings themselves live in js/common.js (BM.settings).
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const S = BM.settings;
  if (!S) return;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);
  const AGENDA_KEY = 'bm-agenda-view';
  // Everything the site saves in localStorage (for the backup)
  const KEYS = ['bm-data', 'bm-timer', 'bm-grade-goals', 'bm-settings', 'bm-agenda-view', 'bm-grades-period', 'bm-board-tools'];


  /* ---------- 1. SHOW THE CURRENT SETTINGS ---------- */
  function render() {
    const all = S.all();
    $$('[data-set]').forEach((b) => {
      b.setAttribute('aria-checked', String(String(all[b.dataset.set]) === b.dataset.value));
    });
    $$('[data-set-switch]').forEach((input) => { input.checked = all[input.dataset.setSwitch] !== false; });
    $$('[data-set-select]').forEach((select) => { select.value = String(all[select.dataset.setSelect]); });
    $$('[data-set-input]').forEach((input) => {
      if (document.activeElement !== input) input.value = all[input.dataset.setInput] || '';
    });
    let view = 'month';
    try { view = localStorage.getItem(AGENDA_KEY) === 'week' ? 'week' : 'month'; } catch (e) { /* ignore */ }
    $$('[data-agenda-view]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.agendaView === view)));
    renderCounts();
  }


  /* ---------- 2. CHANGE A SETTING ---------- */
  // Numbers stay numbers ("10" → 10), the rest stays text
  const value = (text) => (/^\d+$/.test(text) ? Number(text) : text);
  let savedTimer = 0;

  function saved() {
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => BM.toast('Réglage enregistré'), 250);
  }

  document.addEventListener('click', (e) => {
    // Buttons that redraw the page change smoothly (View Transition, js/common.js)
    const smooth = BM.vt && e.target.closest('[data-set], [data-agenda-view]') ? BM.vt : (fn) => fn();
    smooth(() => {
    const b = e.target.closest('[data-set]');
    const view = e.target.closest('[data-agenda-view]');
    const go = e.target.closest('[data-goto]');
    if (b) {
      S.set(b.dataset.set, value(b.dataset.value));
      render();
      saved();
    } else if (view) {
      try { localStorage.setItem(AGENDA_KEY, view.dataset.agendaView); } catch (err) { /* ignore */ }
      render();
      saved();
    } else if (go) {
      // 3. Jump to a group
      const target = document.getElementById(go.dataset.goto);
      const smooth = document.documentElement.getAttribute('data-motion') !== 'reduced';
      if (target) target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    }
    });
  });

  document.addEventListener('change', (e) => {
    const sw = e.target.dataset.setSwitch;
    const sel = e.target.dataset.setSelect;
    if (sw) { S.set(sw, e.target.checked); saved(); }
    if (sel) { S.set(sel, value(e.target.value)); saved(); }
  });

  // First name: saved while she types (a moment after she stops)
  let nameTimer = 0;
  document.addEventListener('input', (e) => {
    const key = e.target.dataset.setInput;
    if (!key) return;
    clearTimeout(nameTimer);
    nameTimer = setTimeout(() => { S.set(key, e.target.value.trim()); saved(); }, 500);
  });


  /* ---------- 4. DATA ---------- */
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }

  function renderCounts() {
    const data = load('bm-data') || {};
    const timer = load('bm-timer') || {};
    const n = (list) => (Array.isArray(list) ? list.length : 0);
    const plural = (k, word) => `${k} ${word}${k > 1 ? 's' : ''}`;
    $('[data-counts]').textContent = [
      plural(n(data.branches), 'branche'),
      plural(n(data.grades), 'note'),
      plural(n(data.tests), 'test'),
      plural(n(timer.sessions), 'session')
    ].join(' · ');
  }

  // Backup = one text with everything (except drawings and photos)
  function backupText() {
    const keys = {};
    KEYS.forEach((k) => {
      try { const v = localStorage.getItem(k); if (v !== null) keys[k] = v; } catch (e) { /* ignore */ }
    });
    return JSON.stringify({ app: 'brig-maelle', version: 1, savedAt: new Date().toISOString(), keys });
  }

  $('[data-backup-copy]').addEventListener('click', () => {
    const text = backupText();
    // Remember when (the home page reminds her to save again after 14 days)
    try { localStorage.setItem('bm-last-backup', String(Date.now())); } catch (e) { /* ignore */ }
    const box = $('[data-backup-text]');
    // Copying can be refused by some browsers: then the text is shown, selected
    const showBox = () => {
      box.hidden = false;
      box.value = text;
      box.focus();
      box.select();
      BM.toast('Sélectionne le texte et copie-le.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => BM.toast('Sauvegarde copiée !')).catch(showBox);
    } else {
      showBox();
    }
  });

  // Restore from a file
  $('[data-restore-file]').addEventListener('click', () => $('[data-restore-input]').click());
  $('[data-restore-input]').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    file.text().then((t) => { $('[data-restore-text]').value = t; restore(); });
  });
  $('[data-restore]').addEventListener('click', restore);

  function restore() {
    const errorEl = $('[data-restore-error]');
    let backup;
    try { backup = JSON.parse($('[data-restore-text]').value); } catch (e) { backup = null; }
    if (!backup || backup.app !== 'brig-maelle' || !backup.keys) {
      errorEl.textContent = 'Ce texte n’est pas une sauvegarde de Brig Maëlle.';
      return;
    }
    errorEl.textContent = '';
    Object.keys(backup.keys).forEach((k) => {
      if (KEYS.includes(k)) {
        try { localStorage.setItem(k, backup.keys[k]); } catch (e) { /* ignore */ }
      }
    });
    BM.toast('Sauvegarde restaurée !');
    setTimeout(() => location.reload(), 700);
  }

  $('[data-reset-settings]').addEventListener('click', () => {
    const before = S.all();                 // copy, for "Annuler"
    S.reset();
    render();
    BM.toast('Réglages remis comme au début.', {
      action: 'Annuler',
      onAction: () => {
        Object.keys(before).forEach((k) => S.set(k, before[k]));
        render();
        BM.toast('Réglages remis comme avant.');
      }
    });
  });

  // Erase everything: 2 clicks (the second one is a clear red button)
  const eraseBox = $('[data-erase-box]');
  eraseBox.addEventListener('click', (e) => {
    if (e.target.closest('[data-erase]')) {
      eraseBox.innerHTML = `
        <span class="set-warn">Vraiment tout effacer ?</span>
        <button class="btn btn--ghost" type="button" data-erase-no>Non</button>
        <button class="btn btn--danger" type="button" data-erase-yes>Oui, tout effacer</button>`;
      eraseBox.querySelector('[data-erase-no]').focus();
    } else if (e.target.closest('[data-erase-no]')) {
      eraseBox.innerHTML = '<button class="btn btn--ghost btn--danger-text" type="button" data-erase><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>Tout effacer</button>';
    } else if (e.target.closest('[data-erase-yes]')) {
      // Keep a copy for "Annuler" (8 s). Her notes and photos (IndexedDB) are
      // deleted only when the message is gone, then the page reloads.
      const copy = {};
      KEYS.concat(['bm-theme']).forEach((k) => {
        try { const v = localStorage.getItem(k); if (v !== null) copy[k] = v; localStorage.removeItem(k); } catch (err) { /* ignore */ }
      });
      eraseBox.innerHTML = '<button class="btn btn--ghost btn--danger-text" type="button" data-erase><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg>Tout effacer</button>';
      renderCounts();
      BM.toast('Tout est effacé.', {
        action: 'Annuler',
        onAction: () => {
          Object.keys(copy).forEach((k) => { try { localStorage.setItem(k, copy[k]); } catch (err) { /* ignore */ } });
          renderCounts();
          BM.toast('Tout est revenu !');
        },
        onClose: (undone) => {
          if (undone) return;
          try { indexedDB.deleteDatabase('bm-notes'); } catch (err) { /* ignore */ }
          setTimeout(() => location.reload(), 300);
        }
      });
    }
  });

  render();
})();
