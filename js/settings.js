/* =============================================================
   BRIG MAËLLE · "Réglages" page script
   1. Show the current settings (which button is on)
   2. Change a setting (saved and applied at once)
   3. Left list: jump to a group
   4. Data: counts, protection, backup (file / copy, with notes), restore (preview + undo),
      automatic copies, export for Excel, reset, erase everything
   5. Dépannage: check + repair the data, light mode, reset the look; search a setting
   The settings themselves live in js/common.js (BM.settings).
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const S = BM.settings;
  if (!S) return;
  const D = BM.data;           // shared data helpers (dates, save...)

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);
  const AGENDA_KEY = 'bm-agenda-view';
  // Everything the site saves in localStorage (for the backup)
  const KEYS = ['bm-data', 'bm-timer', 'bm-grade-goals', 'bm-settings', 'bm-agenda-view', 'bm-grades-period', 'bm-board-tools', 'bm-last-branch', 'bm-vocab'];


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

  // Arriving with an address like reglages.html#donnees or #application: the browser
  // jumps there BEFORE the page is fully drawn (the groups grow afterwards), so it
  // lands far too low. Jump again once everything is in place.
  if (location.hash.length > 1) {
    const jump = () => {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
    };
    window.addEventListener('load', () => setTimeout(jump, 120));
    setTimeout(jump, 700);
  }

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
      plural(n(data.homework), 'devoir'),
      plural(n(data.tasks), 'tâche'),
      plural(n(timer.sessions), 'session')
    ].join(' · ');
  }

  const NDB = BM.notesDB;
  const DAY = 86400000;
  let notesCache = [];          // her written notes + drawings, read once (for the backup)

  // Read the notes from IndexedDB in advance, so "Copier" works at once
  function loadNotesCache() {
    if (!NDB || !NDB.allNotes) return;
    NDB.allNotes().then((list) => {
      notesCache = list.filter((n) => (n.text && n.text.trim()) ||
        (n.board && n.board.pages && n.board.pages.some((p) => p.strokes && p.strokes.length)));
      $('[data-notes-count]').textContent = notesCache.length ? `(${notesCache.length})` : '';
    });
  }

  // "il y a 3 jours", "aujourd’hui"...
  function ago(time) {
    const days = Math.floor((Date.now() - time) / DAY);
    if (days <= 0) return 'aujourd’hui';
    if (days === 1) return 'hier';
    return `il y a ${days} jours`;
  }

  function renderLastBackup() {
    let last = 0;
    try { last = Number(localStorage.getItem('bm-last-backup')) || 0; } catch (e) { /* ignore */ }
    const el = $('[data-last-backup]');
    el.textContent = last ? `Dernière sauvegarde : ${ago(last)}.` : 'Tu n’as encore jamais fait de sauvegarde.';
    el.classList.toggle('is-late', !last || Date.now() - last > 14 * DAY);
  }

  // Backup = one text with everything (+ her written notes and drawings if the switch is on)
  function backupText() {
    const keys = {};
    KEYS.forEach((k) => {
      try { const v = localStorage.getItem(k); if (v !== null) keys[k] = v; } catch (e) { /* ignore */ }
    });
    const out = { app: 'brig-maelle', version: 2, savedAt: new Date().toISOString(), keys };
    if ($('[data-backup-notes]').checked && notesCache.length) out.notes = notesCache;
    return JSON.stringify(out);
  }

  function markBackedUp() {
    try { localStorage.setItem('bm-last-backup', String(Date.now())); } catch (e) { /* ignore */ }
    renderLastBackup();
  }

  // Make the browser save a file (works on a normal site; some viewers block it)
  function download(name, text, type) {
    try {
      const url = URL.createObjectURL(new Blob([text], { type }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return true;
    } catch (e) {
      return false;
    }
  }

  const today = () => new Date().toISOString().slice(0, 10);

  // Copy a text; if the browser refuses, show it selected so she can copy it herself
  function copyText(text, okMessage) {
    const box = $('[data-backup-text]');
    const showBox = () => {
      box.hidden = false;
      box.value = text;
      box.focus();
      box.select();
      BM.toast('Sélectionne le texte et copie-le.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => BM.toast(okMessage)).catch(showBox);
    } else {
      showBox();
    }
  }

  $('[data-backup-download]').addEventListener('click', () => {
    if (download(`brig-maelle-sauvegarde-${today()}.json`, backupText(), 'application/json')) {
      markBackedUp();
      BM.toast('Fichier de sauvegarde téléchargé !');
    } else {
      BM.toast('Téléchargement impossible ici : utilise « Copier le texte ».');
    }
  });

  $('[data-backup-copy]').addEventListener('click', () => {
    copyText(backupText(), 'Sauvegarde copiée !');
    markBackedUp();
  });

  // PROTECTION: ask the browser to keep the data for good ("persistent storage")
  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
  function renderStorage() {
    const status = $('[data-persist-status]');
    const btn = $('[data-persist]');
    if (!navigator.storage || !navigator.storage.persist) {
      status.textContent = '';
      btn.hidden = true;
      $('[data-storage-use]').textContent = 'Ce navigateur ne le permet pas : fais des sauvegardes régulières.';
      return;
    }
    (navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false)).then((on) => {
      status.textContent = on ? 'Protégées' : 'Pas protégées';
      status.className = `set-status ${on ? 'is-ok' : 'is-warn'}`;
      btn.hidden = on;
    }).catch(() => {});
    if (navigator.storage.estimate) {
      navigator.storage.estimate().then((e) => {
        if (e && e.usage !== undefined) $('[data-storage-use]').textContent = `Utilisé : ${mb(e.usage)}.`;
      }).catch(() => {});
    }
  }
  $('[data-persist]').addEventListener('click', () => {
    navigator.storage.persist().then((ok) => {
      BM.toast(ok ? 'Tes données sont protégées !' : 'Le navigateur a dit non. Ajoute le site à l’écran d’accueil, puis réessaie.');
      renderStorage();
    }).catch(() => BM.toast('Impossible pour le moment.'));
  });

  // RESTORE --------------------------------------------------------------
  // Read a backup text; null if it is not one
  function readBackup(text) {
    let b;
    try { b = JSON.parse(text); } catch (e) { return null; }
    return b && b.app === 'brig-maelle' && b.keys ? b : null;
  }

  // What is inside: "Sauvegarde du 12 nov. 2026 : 4 branches · 9 notes · 3 tests · 2 pages de notes"
  function describe(keys, notes, when) {
    let d = {};
    try { d = JSON.parse(keys['bm-data']) || {}; } catch (e) { d = {}; }
    const n = (l) => (Array.isArray(l) ? l.length : 0);
    const p = (k, w) => `${k} ${w}${k > 1 ? 's' : ''}`;
    const parts = [p(n(d.branches), 'branche'), p(n(d.grades), 'note'), p(n(d.tests), 'test')];
    if (n(d.homework)) parts.push(p(n(d.homework), 'devoir'));
    if (n(d.tasks)) parts.push(p(n(d.tasks), 'tâche'));
    if (notes && notes.length) parts.push(`${notes.length} page${notes.length > 1 ? 's' : ''} de notes`);
    const date = when ? new Date(when).toLocaleDateString('fr-CH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return `${date ? `Sauvegarde du ${date} : ` : ''}${parts.join(' · ')}`;
  }

  // While she pastes: show what the backup contains (or that it is not one)
  $('[data-restore-text]').addEventListener('input', (e) => {
    const preview = $('[data-restore-preview]');
    const text = e.target.value.trim();
    $('[data-restore-error]').textContent = '';
    if (!text) { preview.hidden = true; return; }
    const b = readBackup(text);
    preview.hidden = false;
    preview.classList.toggle('is-bad', !b);
    preview.textContent = b ? describe(b.keys, b.notes, b.savedAt) : 'Ce texte n’est pas (encore) une sauvegarde complète.';
  });

  // Restore from a file
  $('[data-restore-file]').addEventListener('click', () => $('[data-restore-input]').click());
  $('[data-restore-input]').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    file.text().then((t) => {
      const area = $('[data-restore-text]');
      area.value = t;
      area.dispatchEvent(new Event('input'));   // shows the preview
    });
  });
  $('[data-restore]').addEventListener('click', restore);

  // The current data, to go back to it after a restore
  function currentKeys() {
    const keys = {};
    KEYS.forEach((k) => { try { const v = localStorage.getItem(k); if (v !== null) keys[k] = v; } catch (e) { /* ignore */ } });
    return keys;
  }

  function putKeys(keys) {
    KEYS.forEach((k) => {
      try {
        if (keys[k] !== undefined) localStorage.setItem(k, keys[k]);
        else localStorage.removeItem(k);
      } catch (e) { /* ignore */ }
    });
  }

  function restore() {
    const errorEl = $('[data-restore-error]');
    const backup = readBackup($('[data-restore-text]').value);
    if (!backup) {
      errorEl.textContent = 'Ce texte n’est pas une sauvegarde de Brig Maëlle.';
      return;
    }
    errorEl.textContent = '';
    // Keep how it was just before (for "Revenir à avant")
    try { localStorage.setItem('bm-before-restore', JSON.stringify({ savedAt: Date.now(), keys: currentKeys() })); } catch (e) { /* ignore */ }
    const keys = {};
    Object.keys(backup.keys).forEach((k) => { if (KEYS.includes(k)) keys[k] = backup.keys[k]; });
    Object.keys(keys).forEach((k) => { try { localStorage.setItem(k, keys[k]); } catch (e) { /* ignore */ } });
    const notesDone = backup.notes && NDB && NDB.putNotes ? NDB.putNotes(backup.notes).catch(() => {}) : Promise.resolve();
    BM.toast('Sauvegarde restaurée !');
    notesDone.then(() => setTimeout(() => location.reload(), 700));
  }

  // "Revenir à avant" (shown after a restore, for 7 days)
  function renderUndoRestore() {
    let before = null;
    try { before = JSON.parse(localStorage.getItem('bm-before-restore')); } catch (e) { before = null; }
    const box = $('[data-undo-restore]');
    const show = before && before.keys && Date.now() - before.savedAt < 7 * DAY;
    box.hidden = !show;
    if (show) $('[data-undo-restore-text]').textContent = `Restauration faite ${ago(before.savedAt)}. Avant : ${describe(before.keys)}.`;
  }
  $('[data-undo-restore-btn]').addEventListener('click', () => {
    let before = null;
    try { before = JSON.parse(localStorage.getItem('bm-before-restore')); } catch (e) { before = null; }
    if (!before) return;
    putKeys(before.keys);
    try { localStorage.removeItem('bm-before-restore'); } catch (e) { /* ignore */ }
    BM.toast('C’est comme avant la restauration.');
    setTimeout(() => location.reload(), 700);
  });

  // AUTOMATIC COPIES (made by js/common.js, one per day) ------------------
  function dayName(day) {
    const d = D.parseDay(day);
    if (!d) return day;
    const diff = Math.round((new Date().setHours(0, 0, 0, 0) - d.getTime()) / DAY);
    if (diff === 0) return 'Ce matin';
    if (diff === 1) return 'Hier';
    return d.toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'short' });
  }

  function renderSnaps() {
    const list = BM.snapshots ? BM.snapshots.list() : [];
    $('[data-snaps]').innerHTML = list.length ? list.map((sn, i) => `
      <li class="snap">
        <span class="snap__text"><b>${dayName(sn.day)}</b><small>${describe(sn.keys)}</small></span>
        <button class="btn btn--ghost btn--sm" type="button" data-snap="${i}">Revenir ici</button>
      </li>`).join('') : '<li class="snap snap--empty">Pas encore de copie : elle se fait toute seule demain.</li>';
  }

  $('[data-snaps]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-snap]');
    if (!b) return;
    const sn = BM.snapshots.list()[Number(b.dataset.snap)];
    if (!sn) return;
    const now = currentKeys();                      // for "Annuler"
    Object.keys(sn.keys).forEach((k) => { try { localStorage.setItem(k, sn.keys[k]); } catch (err) { /* ignore */ } });
    renderCounts();
    BM.toast(`Revenu à la copie : ${dayName(sn.day).toLowerCase()}.`, {
      action: 'Annuler',
      onAction: () => { putKeys(now); renderCounts(); BM.toast('C’est comme avant.'); }
    });
  });

  // EXPORT FOR EXCEL ---------------------------------------------------------
  function gradeRows() {
    const d = load('bm-data') || {};
    const branches = {};
    (d.branches || []).forEach((b) => { branches[b.id] = b.name; });
    const type = { 0.5: 'Petit test', 1: 'Test', 2: 'Examen' };
    const rows = (d.grades || []).slice()
      .sort((a, b) => (branches[a.branchId] || '').localeCompare(branches[b.branchId] || '') || (a.date || '').localeCompare(b.date || ''))
      .map((g) => [branches[g.branchId] || '?', `S${g.semester}`, g.date || '', g.title || '', type[g.weight] || 'Test',
        String(g.weight).replace('.', ','), String(g.value).replace('.', ',')]);
    return [['Branche', 'Semestre', 'Date', 'Titre', 'Type', 'Coefficient', 'Note']].concat(rows);
  }

  $('[data-export-csv]').addEventListener('click', () => {
    const rows = gradeRows();
    if (rows.length < 2) { BM.toast('Pas encore de notes à exporter.'); return; }
    // ";" and a "BOM" at the start: Excel in French opens it correctly, with the accents
    const cell = (v) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
    BM.toast(download(`brig-maelle-notes-${today()}.csv`, csv, 'text/csv') ? 'Tableau téléchargé !' : 'Téléchargement impossible ici : utilise « Copier pour Excel ».');
  });

  $('[data-export-copy]').addEventListener('click', () => {
    const rows = gradeRows();
    if (rows.length < 2) { BM.toast('Pas encore de notes à exporter.'); return; }
    // Tabs between the columns: pasted in Excel, each value goes in its own cell
    copyText(rows.map((r) => r.join('\t')).join('\n'), 'Copié ! Colle-le dans Excel (Ctrl + V).');
  });

  // DÉPANNAGE: check and repair the data -----------------------------------
  // Returns { problems: ["..."], fixed: {repaired data} }
  function checkData() {
    const problems = [];
    let d = load('bm-data');
    if (!d || typeof d !== 'object') return { problems: [], fixed: null, empty: true };
    const fixed = JSON.parse(JSON.stringify(d));
    ['branches', 'grades', 'tests'].forEach((k) => {
      if (!Array.isArray(fixed[k])) { fixed[k] = []; problems.push(`La liste « ${k} » manquait.`); }
    });
    // Devoirs and autres (Agenda) came later: missing = simply empty, not a problem
    ['homework', 'tasks'].forEach((k) => {
      if (!Array.isArray(fixed[k])) {
        if (fixed[k] !== undefined) problems.push(`La liste « ${k} » était abîmée.`);
        fixed[k] = [];
      }
    });
    const seen = new Set();
    const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    // Same id twice → a new id for the copy
    ['branches', 'grades', 'tests', 'homework', 'tasks'].forEach((k) => {
      fixed[k].forEach((x) => {
        if (!x.id || seen.has(x.id)) { x.id = newId(); problems.push('Un élément avait le même code qu’un autre.'); }
        seen.add(x.id);
      });
    });
    fixed.branches.forEach((b) => {
      if (!b.name || !String(b.name).trim()) { b.name = 'Branche sans nom'; problems.push('Une branche n’avait pas de nom.'); }
      if (!Number.isFinite(Number(b.hue))) { b.hue = 215; problems.push(`« ${b.name} » n’avait pas de couleur.`); }
    });
    // Grades / tests whose branch was lost → put in a "Branche récupérée" (nothing is thrown away)
    const ids = new Set(fixed.branches.map((b) => b.id));
    let rescue = null;
    const rescueId = () => {
      if (!rescue) { rescue = { id: newId(), name: 'Branche récupérée', hue: 40, counts: false }; fixed.branches.push(rescue); }
      return rescue.id;
    };
    fixed.grades.forEach((g) => {
      if (!ids.has(g.branchId)) { g.branchId = rescueId(); problems.push('Une note n’avait plus de branche.'); }
      const v = Number(String(g.value).replace(',', '.'));
      if (!Number.isFinite(v) || v < 1 || v > 6) {
        g.value = Math.min(6, Math.max(1, Number.isFinite(v) ? v : 4));
        problems.push('Une note n’était pas entre 1 et 6.');
      } else if (typeof g.value !== 'number') g.value = v;
      if (![0.5, 1, 2].includes(Number(g.weight))) { g.weight = 1; problems.push('Une note avait un type inconnu (mis sur « Test »).'); }
      if (g.semester !== 1 && g.semester !== 2) { g.semester = Number(g.semester) === 2 ? 2 : 1; problems.push('Une note n’avait pas de semestre.'); }
    });
    fixed.tests.forEach((t) => {
      if (!ids.has(t.branchId)) { t.branchId = rescueId(); problems.push('Un test n’avait plus de branche.'); }
      if (!D.parseDay(t.date)) { t.date = D.dayKey(new Date()); problems.push(`Le test « ${t.title || '?'} » n’avait pas de date.`); }
      if (!t.title) { t.title = 'Test'; problems.push('Un test n’avait pas de titre.'); }
    });
    // Devoirs / autres: a lost branch is only removed (they don't need one)
    fixed.homework.concat(fixed.tasks).forEach((x) => {
      if (x.branchId && !ids.has(x.branchId)) { x.branchId = ''; problems.push(`« ${x.title || '?'} » (agenda) n’avait plus de branche.`); }
      if (!D.parseDay(x.date)) { x.date = D.dayKey(new Date()); problems.push(`« ${x.title || '?'} » (agenda) n’avait pas de date.`); }
      if (!x.title || !String(x.title).trim()) { x.title = 'Sans titre'; problems.push('Un élément de l’agenda n’avait pas de titre.'); }
    });
    fixed.tasks.forEach((t) => {
      if (t.repeat && !['none', 'week', '2weeks', 'month'].includes(t.repeat)) { t.repeat = 'none'; problems.push(`« ${t.title} » avait une répétition inconnue.`); }
      ['doneDates', 'skip'].forEach((k) => { if (t[k] !== undefined && !Array.isArray(t[k])) { t[k] = []; problems.push(`« ${t.title} » avait une liste abîmée.`); } });
    });
    return { problems, fixed };
  }

  $('[data-check]').addEventListener('click', () => {
    const box = $('[data-check-result]');
    const r = checkData();
    box.hidden = false;
    if (r.empty) {
      box.className = 'set-check is-ok';
      box.innerHTML = 'Pas encore de données à vérifier.';
      return;
    }
    if (!r.problems.length) {
      box.className = 'set-check is-ok';
      box.innerHTML = '<b>Tout est en ordre.</b> Aucun problème trouvé.';
      return;
    }
    // Same message several times → "×3"
    const count = {};
    r.problems.forEach((p) => { count[p] = (count[p] || 0) + 1; });
    box.className = 'set-check is-warn';
    box.innerHTML = `<b>${r.problems.length} problème${r.problems.length > 1 ? 's' : ''} trouvé${r.problems.length > 1 ? 's' : ''} :</b>
      <ul>${Object.keys(count).map((p) => `<li>${D.escapeHtml(p)}${count[p] > 1 ? ` <small>×${count[p]}</small>` : ''}</li>`).join('')}</ul>
      <button class="btn btn--primary btn--sm" type="button" data-repair>Tout réparer</button>`;
  });

  $('[data-check-result]').addEventListener('click', (e) => {
    if (!e.target.closest('[data-repair]')) return;
    const before = localStorage.getItem('bm-data');
    const r = checkData();
    if (!r.fixed) return;
    D.save(r.fixed);
    renderCounts();
    const box = $('[data-check-result]');
    box.className = 'set-check is-ok';
    box.innerHTML = '<b>Réparé !</b> Tout est en ordre maintenant.';
    BM.toast('Données réparées.', {
      action: 'Annuler',
      onAction: () => { try { localStorage.setItem('bm-data', before); } catch (err) { /* ignore */ } renderCounts(); BM.toast('Remis comme avant.'); }
    });
  });

  // Light mode: no animations, no moving background (with "Annuler")
  $('[data-light-mode]').addEventListener('click', () => {
    const before = { motion: S.get('motion'), bg: S.get('bg') };
    S.set('motion', 'reduced');
    S.set('bg', false);
    render();
    BM.toast('Mode léger activé.', {
      action: 'Annuler',
      onAction: () => { S.set('motion', before.motion); S.set('bg', before.bg); render(); }
    });
  });

  // Only the look goes back to the start (her name, school options... stay)
  const LOOK = ['palette', 'theme', 'text', 'motion', 'bg', 'density', 'home'];
  $('[data-reset-look]').addEventListener('click', () => {
    const before = {};
    LOOK.forEach((k) => { before[k] = S.get(k); S.set(k, S.defaults[k]); });
    render();
    BM.toast('Apparence remise comme au début.', {
      action: 'Annuler',
      onAction: () => { LOOK.forEach((k) => S.set(k, before[k])); render(); }
    });
  });

  // SEARCH A SETTING -----------------------------------------------------------
  // "Thème" and "theme" are the same: no accents, no capitals
  const plain = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const searchInput = $('[data-set-search]');
  function filterSettings() {
    const q = plain(searchInput.value.trim());
    let any = false;
    $$('.set-group').forEach((group) => {
      const title = plain(group.querySelector('.set-group__title').textContent + ' ' + (group.querySelector('.set-group__sub') || {}).textContent);
      const items = group.querySelectorAll('.set-row, .keys > div, .faq, .pals');
      let groupHit = false;
      items.forEach((it) => {
        const text = plain(it.textContent + ' ' + (it.dataset.k || ''));
        const hit = !q || title.includes(q) || text.includes(q);
        it.hidden = !hit;
        if (hit) groupHit = true;
        if (hit && q && it.classList.contains('faq')) it.open = true;   // show the answer
      });
      group.hidden = !groupHit;
      if (groupHit) any = true;
    });
    $('[data-set-search-none]').hidden = any;
  }
  searchInput.addEventListener('input', filterSettings);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && searchInput.value) { e.stopPropagation(); searchInput.value = ''; filterSettings(); }
  });

  loadNotesCache();
  renderLastBackup();
  renderStorage();
  renderUndoRestore();
  renderSnaps();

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
