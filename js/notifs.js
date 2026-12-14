/* =============================================================
   BRIG MAËLLE · the NOTIFICATION CENTER (the bell, top bar of every page)
   -------------------------------------------------------------
   (owner asked: "a notification center that says Liam added a revision in …")

   What it shows (newest first):
     - "Liam a ajouté une révision" : a new sheet in js/revisions.js.
       The first time the site sees a sheet, it notes WHEN (that's the
       time shown). Click → the sheet (or her test it is linked to).
     - "Test demain / aujourd'hui / dans 2 jours" : her tests from the
       Agenda, from 2 days before. Says if Liam's revision is ready.
     - "Devoir pour demain / aujourd'hui" : her devoirs not done yet.
     - "Demain à 14:30 : Dentiste" : her autres (rendez-vous, tâches...).

   What was read / removed is saved in localStorage "bm-notifs":
     { known: { sheetId: time first seen }, read: { notifId: time }, gone: { notifId: time } }
   It is synced with her account (js/cloud.js), so a notification read on
   the phone is read on the tablet too.

   Needs: js/common.js (toast, settings), js/data.js, js/revisions.js.
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});
  const D = BM.data;
  const tools = document.querySelector('.topbar__tools');
  if (!D || !tools) return;

  const KEY = 'bm-notifs';
  const DAYS_BEFORE = 2;                  // test reminders from 2 days before

  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignore */ }
    s = s && typeof s === 'object' ? s : {};
    ['known', 'read', 'gone'].forEach((k) => { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
    return s;
  }
  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* full: ignore */ }
  }

  const normalize = (t) => String(t || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const esc = D.escapeHtml;

  // Same rule as the Révision page: a sheet belongs to one of her tests
  function testOfSheet(data, sheet, branch) {
    const mine = data.tests.filter((t) => t.branchId === branch.id);
    return mine.find((t) => normalize(sheet.test) && normalize(t.title) === normalize(sheet.test))
      || mine.find((t) => normalize(t.title) === normalize(sheet.title))
      || mine.find((t) => sheet.date && t.date === sheet.date)
      || null;
  }

  // "à l'instant", "il y a 5 min", "il y a 2 h", "hier", "12 nov."
  function ago(time) {
    const s = (Date.now() - time) / 1000;
    if (s < 60) return 'à l’instant';
    if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
    if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
    if (s < 172800) return 'hier';
    return new Date(time).toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' });
  }

  /* The list of notifications, built from the data each time */
  function build() {
    const s = load();
    const data = D.load();
    const list = [];
    let changed = false;

    // 1. Liam's sheets
    const sheets = Array.isArray(BM.revisions) ? BM.revisions : [];
    sheets.forEach((sheet) => {
      if (!sheet || !sheet.id) return;
      const branch = data.branches.find((b) => normalize(b.name) === normalize(sheet.branch));
      if (!branch) return;                               // no such branch: the sheet is hidden anyway
      if (!s.known[sheet.id]) { s.known[sheet.id] = Date.now(); changed = true; }
      const test = testOfSheet(data, sheet, branch);
      list.push({
        id: `rev:${sheet.id}`,
        kind: 'rev',
        hue: branch.hue,
        time: s.known[sheet.id],
        title: 'Liam a ajouté une révision',
        text: `« ${sheet.title} » en ${branch.name}${test ? `, pour ton test « ${test.title} »` : ''}`,
        href: `revision.html#${test ? `test-${test.id}` : `fiche-${sheet.id}`}`
      });
    });

    // 2. Tests soon (today, tomorrow, in 2 days)
    const today = D.parseDay(D.dayKey(new Date()));
    data.tests.forEach((t) => {
      const day = D.parseDay(t.date);
      const branch = data.branches.find((b) => b.id === t.branchId);
      if (!day || !branch) return;
      const diff = Math.round((day - today) / 86400000);
      if (diff < 0 || diff > DAYS_BEFORE) return;
      const sheet = sheets.find((sh) => normalize(sh.branch) === normalize(branch.name) && testOfSheet(data, sh, branch) === t);
      const when = diff === 0 ? 'aujourd’hui' : diff === 1 ? 'demain' : `dans ${diff} jours`;
      // Shown from the morning of the day it becomes true (2 days before, at 7:00)
      const from = new Date(day);
      from.setDate(from.getDate() - diff);
      from.setHours(7, 0, 0, 0);
      list.push({
        id: `test:${t.id}:${t.date}:${diff}`,
        kind: 'test',
        hue: branch.hue,
        time: Math.min(Date.now(), from.getTime()),
        title: `Test ${when} : ${t.title}`,
        text: `${branch.name} · ${sheet ? 'la révision de Liam est prête' : 'pas encore de révision de Liam'}`,
        href: `revision.html#test-${t.id}`
      });
    });

    // 3. Devoirs not done, due today or tomorrow (Agenda → Devoirs)
    (data.homework || []).forEach((h) => {
      const day = D.parseDay(h.date);
      if (!day || h.done) return;
      const diff = Math.round((day - today) / 86400000);
      if (diff < 0 || diff > 1) return;
      const branch = data.branches.find((b) => b.id === h.branchId);
      const from = new Date(day);
      from.setDate(from.getDate() - diff);
      from.setHours(7, 0, 0, 0);
      list.push({
        id: `hw:${h.id}:${h.date}:${diff}`,
        kind: 'hw',
        hue: branch ? branch.hue : 'var(--h1)',
        time: Math.min(Date.now(), from.getTime()),
        title: `Devoir pour ${diff === 0 ? 'aujourd’hui' : 'demain'} : ${h.title}`,
        text: branch ? branch.name : 'Devoir',
        href: `agenda.html#devoir-${h.id}`
      });
    });

    // 4. Autres (rendez-vous, tâches...) today or tomorrow, also the repeating ones
    const dayKey = (d) => D.dayKey(d);
    const occurs = (t, key) => {
      if (!t.date || key < t.date || (t.skip || []).includes(key)) return false;
      if (key === t.date) return true;
      if (!t.repeat || t.repeat === 'none' || (t.until && key > t.until)) return false;
      const a = D.parseDay(t.date);
      const b = D.parseDay(key);
      if (t.repeat === 'month') return b.getDate() === Math.min(a.getDate(), new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate());
      return Math.round((b - a) / 86400000) % (t.repeat === '2weeks' ? 14 : 7) === 0;
    };
    [0, 1].forEach((diff) => {
      const day = new Date(today);
      day.setDate(day.getDate() + diff);
      const key = dayKey(day);
      (data.tasks || []).forEach((t) => {
        if (!occurs(t, key)) return;
        const repeat = t.repeat && t.repeat !== 'none';
        if (repeat ? (t.doneDates || []).includes(key) : t.done) return;
        const from = new Date(today);
        from.setHours(7, 0, 0, 0);
        list.push({
          id: `task:${t.id}:${key}:${diff}`,
          kind: 'task',
          hue: 'var(--h2)',
          time: Math.min(Date.now(), from.getTime()),
          title: `${diff === 0 ? 'Aujourd’hui' : 'Demain'}${t.time ? ' à ' + t.time : ''} : ${t.title}`,
          text: (t.theme && String(t.theme).trim()) || 'Autre',
          href: `agenda.html#tache-${t.id}`
        });
      });
    });

    if (changed) save(s);
    return list
      .filter((n) => !s.gone[n.id])
      .map((n) => Object.assign(n, { unread: !s.read[n.id] }))
      .sort((a, b) => b.time - a.time);
  }

  /* ---------- The bell button (first of the round buttons, top right) ---------- */
  const bell = document.createElement('button');
  bell.type = 'button';
  bell.className = 'tool-btn tool-btn--icon notif-btn';
  bell.setAttribute('aria-haspopup', 'dialog');
  bell.innerHTML =
    '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8.5a6 6 0 0 1 12 0c0 6.5 2.5 8 2.5 8h-17S6 15 6 8.5"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>' +
    '<span class="notif-btn__badge" hidden></span>';
  tools.insertBefore(bell, tools.firstChild);
  const badge = bell.querySelector('.notif-btn__badge');

  /* ---------- The panel ---------- */
  const panel = document.createElement('dialog');
  panel.className = 'notif';
  panel.setAttribute('aria-labelledby', 'notif-title');
  panel.innerHTML = `
    <div class="notif__head">
      <h2 class="notif__title" id="notif-title">Notifications</h2>
      <button class="notif__all" type="button" data-notif-clear>Tout effacer</button>
      <button class="icon-btn" type="button" data-notif-close aria-label="Fermer">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <ul class="notif__list" data-notif-list></ul>
    <div class="notif__empty" data-notif-empty hidden>
      <span class="notif__empty-icon"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8.5a6 6 0 0 1 12 0c0 6.5 2.5 8 2.5 8h-17S6 15 6 8.5"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg></span>
      <p>Rien de nouveau.<br>Quand Liam ajoute une révision ou qu’un test approche, tu le verras ici.</p>
    </div>`;
  document.body.appendChild(panel);
  const listEl = panel.querySelector('[data-notif-list]');

  const icons = {
    rev: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H9a3 3 0 0 1 3 3v15a2.5 2.5 0 0 0-2.5-2.5h-6A1.5 1.5 0 0 1 2 17z"/><path d="M22 4.5A1.5 1.5 0 0 0 20.5 3H15a3 3 0 0 0-3 3v15a2.5 2.5 0 0 1 2.5-2.5h6A1.5 1.5 0 0 0 22 17z"/></svg>',
    test: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/></svg>',
    hw: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="m8 12.2 2.8 2.8L16.5 9"/></svg>',
    task: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>'
  };

  function render(list) {
    listEl.innerHTML = list.map((n) => `
      <li class="notif__item ${n.unread ? 'is-new' : ''}" style="--hue: ${n.hue}">
        <a class="notif__link" href="${esc(n.href)}" data-notif-id="${esc(n.id)}">
          <span class="notif__icon">${icons[n.kind]}</span>
          <span class="notif__text">
            <span class="notif__line"><strong>${esc(n.title)}</strong><span class="notif__time">${ago(n.time)}</span></span>
            <span class="notif__sub">${esc(n.text)}</span>
          </span>
        </a>
        <button class="notif__x" type="button" data-notif-gone="${esc(n.id)}" aria-label="Effacer cette notification">
          <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </li>`).join('');
    panel.querySelector('[data-notif-empty]').hidden = list.length > 0;
    panel.querySelector('[data-notif-clear]').hidden = !list.length;
  }

  // The red number on the bell
  function refresh() {
    const unread = build().filter((n) => n.unread).length;
    badge.hidden = !unread;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    bell.classList.toggle('has-new', unread > 0);
    bell.setAttribute('aria-label', unread ? `Notifications, ${unread} nouvelle${unread > 1 ? 's' : ''}` : 'Notifications');
    bell.title = 'Notifications';
  }

  // Open: show them, then everything counts as read (the new ones keep their dot until closed)
  function open() {
    const list = build();
    render(list);
    if (typeof panel.showModal === 'function') panel.showModal(); else panel.setAttribute('open', '');
    const s = load();
    list.forEach((n) => { s.read[n.id] = s.read[n.id] || Date.now(); });
    save(s);
    refresh();
  }

  function close() {
    if (panel.open) panel.close();
  }

  bell.addEventListener('click', open);
  panel.addEventListener('click', (e) => {
    if (e.target === panel || e.target.closest('[data-notif-close]')) { close(); return; }
    const gone = e.target.closest('[data-notif-gone]');
    if (gone) {
      const s = load();
      s.gone[gone.dataset.notifGone] = Date.now();
      save(s);
      const item = gone.closest('.notif__item');
      item.classList.add('is-leaving');
      setTimeout(() => render(build()), 220);
      return;
    }
    if (e.target.closest('[data-notif-clear]')) {
      const s = load();
      build().forEach((n) => { s.gone[n.id] = Date.now(); });
      save(s);
      render([]);
      return;
    }
    // A link to the same page with another #: close the panel first
    if (e.target.closest('.notif__link')) close();
  });

  // Keep the saved lists small: forget tests that are over for more than 30 days
  (function tidy() {
    const s = load();
    const limit = Date.now() - 30 * 86400000;
    let changed = false;
    ['read', 'gone'].forEach((k) => Object.keys(s[k]).forEach((id) => {
      if (id.startsWith('test:') && s[k][id] < limit) { delete s[k][id]; changed = true; }
    }));
    if (changed) save(s);
  }());

  refresh();
  // New data from another device / tab (tests, read notifications): update the bell
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === 'bm-data') refresh(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });

  BM.notifs = { open, refresh };
})();
