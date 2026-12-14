/* =============================================================
   BRIG MAËLLE · "Agenda" page script
   3 TABS at the top of the page:
     Tests   = her tests (as before; they also go to Révision)
     Devoirs = her homework: what, for which day, ticked when done
     Autres  = simple things to do (rendez-vous, tâches...) with a THEME, a time if she
               wants, and it can come back every week / month. NO branch (owner asked).
   1. Setup
   2. Dates
   3. The things of the agenda (one list for tests, devoirs and autres)
   4. Calendar: month / week, jump to a month, swipe, drag to another day
   5. The chosen day + the list of the tab
   6. Tick "fait"
   7. The 3 forms (test, devoir, autre) + quick dates
   8. Clicks, keyboard, links from other pages
   Everything is saved in js/data.js (bm-data → tests, homework, tasks),
   so it is in the backups and synced with her account like the rest.
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const D = BM.data;
  if (!D) return;

  /* ---------- 1. SETUP ---------- */
  const VIEW_KEY = 'bm-agenda-view';   // 'month' | 'week' (synced)
  const TAB_KEY = 'bm-agenda-tab';     // last tab (this device)
  const ALL_KEY = 'bm-agenda-all';     // "Tout afficher" on / off (this device)
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };

  // What changes with the tab: texts of the big button, the day button, the list...
  const TABS = {
    test: {
      hash: 'tests', add: 'Ajouter un test', day: 'Test ce jour', side: 'À venir',
      sub: 'Tes tests au mois ou à la semaine, prêts à réviser.',
      empty: 'Aucun test prévu. Appuie sur « Ajouter un test ».'
    },
    hw: {
      hash: 'devoirs', add: 'Ajouter un devoir', day: 'Devoir ce jour', side: 'À faire',
      sub: 'Tes devoirs : pour quel jour, et coche-les quand c’est fait.',
      empty: 'Rien à faire pour l’instant. Bien joué !'
    },
    task: {
      hash: 'autres', add: 'Ajouter une tâche', day: 'Ajouter ce jour', side: 'À venir',
      sub: 'Tes tâches à faire, rendez-vous et petits rappels.',
      empty: 'Rien de prévu. Ajoute un rendez-vous ou une tâche.'
    }
  };
  const KIND_NAMES = { test: 'Tests', hw: 'Devoirs', task: 'Autres' };
  const ALL_KINDS = { test: true, hw: true, task: true };

  // Ready-made themes of "Autres", each with its own color (a hue of the color wheel).
  // She can also type her own theme: it gets a color made from its name.
  const THEMES = [
    { name: 'Rendez-vous', hue: 205 },
    { name: 'Tâche', hue: 38 },
    { name: 'Sport', hue: 145 },
    { name: 'Musique', hue: 275 },
    { name: 'Famille', hue: 12 },
    { name: 'Amis', hue: 325 },
    { name: 'Anniversaire', hue: 52 }
  ];
  const REPEAT_NAMES = { week: 'chaque semaine', '2weeks': 'toutes les 2 semaines', month: 'chaque mois' };

  let data = D.load();
  let view = store.get(VIEW_KEY) === 'week' ? 'week' : 'month';
  let tab = TABS[store.get(TAB_KEY)] ? store.get(TAB_KEY) : 'test';
  let showAll = store.get(ALL_KEY) === '1';
  let taskFilter = 'all';    // theme chosen in the "Autres" list
  let sideLimit = 8;         // how many in the list before "Afficher plus"

  let today = startOfDay(new Date());
  let todayKey = D.dayKey(today);
  let cursor = new Date(today);     // the month / week on screen
  let selected = todayKey;          // the chosen day ("2026-12-03")

  const $ = (sel) => document.querySelector(sel);
  const gridEl = $('[data-grid]');
  const esc = D.escapeHtml;
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';
  const smooth = (fn) => (BM.vt ? BM.vt(fn) : fn());

  function save() {
    if (!D.save(data)) BM.toast('Impossible d’enregistrer dans ce navigateur.');
  }


  /* ---------- 2. DATES ---------- */
  function startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function addDays(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }

  // The Monday of the week of a date (getDay: Sunday = 0, Monday = 1...)
  function mondayOf(date) {
    const d = startOfDay(date);
    return addDays(d, -((d.getDay() + 6) % 7));
  }

  const keyPlus = (key, n) => D.dayKey(addDays(D.parseDay(key), n));
  // How many days from today (Math.round: days of 23 or 25 hours in spring / autumn)
  const daysFromToday = (key) => Math.round((D.parseDay(key) - today) / 86400000);

  // Week number (the one Swiss school calendars use: "semaine 51")
  function weekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  }

  const fr = (date, opts) => date.toLocaleDateString('fr-CH', opts);
  const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const longDay = (key) => capital(fr(D.parseDay(key), { weekday: 'long', day: 'numeric', month: 'long' }));

  // "aujourd’hui", "demain", "après-demain", "hier", "dans 5 jours", "il y a 3 jours"
  function relText(key) {
    const n = daysFromToday(key);
    if (n === 0) return 'aujourd’hui';
    if (n === 1) return 'demain';
    if (n === 2) return 'après-demain';
    if (n === -1) return 'hier';
    return n > 0 ? `dans ${n} jours` : `il y a ${-n} jours`;
  }


  /* ---------- 3. THE THINGS OF THE AGENDA ---------- */
  const branchById = (id) => (id ? data.branches.find((b) => b.id === id) || null : null);
  // "Équipe" → "equipe": to compare names without accents and capitals
  const norm = (text) => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const themeOf = (t) => (t.theme && String(t.theme).trim()) || 'Autre';
  const isRepeat = (t) => !!t.repeat && t.repeat !== 'none';

  function themeHue(name) {
    const n = norm(name);
    const preset = THEMES.find((t) => norm(t.name) === n);
    if (preset) return preset.hue;
    let h = 7;
    for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  // Does this "autre" happen on this day? (it can come back every week, 2 weeks or month)
  function occursOn(t, key) {
    if (!t.date || key < t.date) return false;
    if ((t.skip || []).includes(key)) return false;
    if (key === t.date) return true;
    if (!isRepeat(t) || (t.until && key > t.until)) return false;
    const a = D.parseDay(t.date);
    const b = D.parseDay(key);
    if (!a || !b) return false;
    // Every month on the same day number (started on the 31st → the last day of short months)
    if (t.repeat === 'month') {
      const lastDay = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
      return b.getDate() === Math.min(a.getDate(), lastDay);
    }
    const days = Math.round((b - a) / 86400000);
    return days % (t.repeat === '2weeks' ? 14 : 7) === 0;
  }

  // The next day it happens, from this day on (null = never again)
  function nextOccurrence(t, fromKey) {
    if (!D.parseDay(t.date)) return null;
    if (!isRepeat(t)) return t.date >= fromKey && occursOn(t, t.date) ? t.date : null;
    let key = t.date > fromKey ? t.date : fromKey;
    for (let i = 0; i < 400; i++) {
      if (t.until && key > t.until) return null;
      if (occursOn(t, key)) return key;
      key = keyPlus(key, 1);
    }
    return null;
  }

  /* Every thing becomes the same small object (an "item"), so the calendar
     and the lists draw tests, devoirs and autres with the same code:
     { kind: 'test' | 'hw' | 'task', id, key (its day), obj (the saved thing),
       title, hue (null = no color), branch, done, time, theme, repeat } */
  function testItem(t) {
    const b = branchById(t.branchId);
    if (!b) return null;
    return { kind: 'test', id: t.id, key: t.date, obj: t, title: t.title, hue: b.hue, branch: b, done: false, time: '' };
  }

  function hwItem(h) {
    const b = branchById(h.branchId);
    return { kind: 'hw', id: h.id, key: h.date, obj: h, title: h.title, hue: b ? b.hue : null, branch: b, done: !!h.done, time: '' };
  }

  function taskItem(t, key) {
    const rep = isRepeat(t);
    return {
      kind: 'task', id: t.id, key, obj: t, title: t.title, theme: themeOf(t), hue: themeHue(themeOf(t)),
      branch: null, time: t.time || '', repeat: rep,   // no branch in Autres (owner asked)
      done: rep ? (t.doneDates || []).includes(key) : !!t.done
    };
  }

  // "hw:ID" / "test:ID" / "task:ID:2026-12-16" (a repeating task needs its day)
  const ref = (it) => `${it.kind}:${it.id}${it.kind === 'task' ? ':' + it.key : ''}`;

  function findRef(r) {
    const [kind, id, key] = String(r).split(':');
    const list = kind === 'test' ? data.tests : kind === 'hw' ? data.homework : kind === 'task' ? data.tasks : null;
    const obj = list ? list.find((x) => x.id === id) : null;
    return obj ? { kind, obj, key: key || obj.date } : null;
  }

  const ORDER = { test: 0, hw: 1, task: 2 };
  function byOrder(a, b) {
    return ORDER[a.kind] - ORDER[b.kind] || (a.done - b.done) || (a.time || '99').localeCompare(b.time || '99');
  }

  // Everything on one day, of the given kinds (tests, then devoirs, then the rest by time)
  function itemsOn(key, kinds) {
    const out = [];
    if (kinds.test) data.tests.forEach((t) => { if (t.date === key) { const it = testItem(t); if (it) out.push(it); } });
    if (kinds.hw) data.homework.forEach((h) => { if (h.date === key) out.push(hwItem(h)); });
    if (kinds.task) data.tasks.forEach((t) => { if (occursOn(t, key)) out.push(taskItem(t, key)); });
    return out.sort(byOrder);
  }

  // Kinds drawn big in the calendar (the tab, or all) and the others (tiny dots)
  // What the tab may show at all: Devoirs never shows the tests (owner asked)
  const tabKinds = () => (tab === 'hw' ? { hw: true, task: true } : ALL_KINDS);
  const shownKinds = () => (showAll ? tabKinds() : { [tab]: true });
  const otherKinds = () => (showAll ? null : Object.fromEntries(Object.keys(tabKinds()).filter((k) => k !== tab).map((k) => [k, true])));

  // Branch / theme color. No branch → the palette color (class no-branch, see CSS)
  const hueStyle = (it) => (it.hue === null ? '' : `style="--hue: ${it.hue}"`);
  // A repeating "autre" cannot be dragged to another day (it is a whole series)
  const canMove = (it) => !(it.kind === 'task' && it.repeat);

  // Upcoming tests
  function upcomingTests() {
    return data.tests.map(testItem).filter((it) => it && it.key >= todayKey).sort((a, b) => a.key.localeCompare(b.key));
  }

  // Devoirs not done yet (late ones included), soonest first
  function homeworkToDo() {
    return data.homework.filter((h) => !h.done && D.parseDay(h.date)).map(hwItem).sort((a, b) => a.key.localeCompare(b.key));
  }

  /* Autres to come: each one-time thing not done (also the late ones of the
     last 30 days without a time: a rendez-vous with a time is simply over),
     and the NEXT time of each repeating one. */
  function tasksToCome() {
    const oldest = keyPlus(todayKey, -30);
    const out = [];
    data.tasks.forEach((t) => {
      if (!D.parseDay(t.date)) return;
      if (!isRepeat(t)) {
        if (t.done || (t.skip || []).includes(t.date)) return;
        if (t.date >= todayKey || (t.date >= oldest && !t.time)) out.push(taskItem(t, t.date));
        return;
      }
      let key = nextOccurrence(t, todayKey);
      if (key && (t.doneDates || []).includes(key)) key = nextOccurrence(t, keyPlus(key, 1));
      if (key) out.push(taskItem(t, key));
    });
    return out.sort((a, b) => a.key.localeCompare(b.key) || (a.time || '99').localeCompare(b.time || '99'));
  }


  /* ---------- 4. CALENDAR ---------- */
  // One thing inside a day of the month (small colored chip)
  function chipHtml(it) {
    const cls = ['chip-test', `chip-test--${it.kind}`];
    if (it.done) cls.push('is-done');
    if (it.kind === 'hw' && !it.done && it.key < todayKey) cls.push('is-late');
    else if (it.key < todayKey) cls.push('is-past');
    if (it.hue === null) cls.push('no-branch');
    const lead = it.kind === 'test' ? markSvg
      : it.kind === 'hw' ? `<i class="chip-test__box">${icon('check')}</i>`
      : it.time ? `<i class="chip-test__time">${it.time}</i>` : '<i class="chip-test__dot"></i>';
    const who = it.kind === 'task' ? it.theme : it.branch ? it.branch.name : 'Devoir';
    return `<button class="${cls.join(' ')}" type="button" ${hueStyle(it)} data-open="${ref(it)}" ${canMove(it) ? 'draggable="true"' : ''}
              title="${esc(who)} · ${esc(it.title)}${it.done ? ' (fait)' : ''}">${lead}<span>${esc(it.title)}</span></button>`;
  }

  // Tiny dot (phones, or a kind of another tab)
  const dotHtml = (it, faint) =>
    `<i class="dot dot--${it.kind}${it.hue === null ? ' no-branch' : ''}${it.done ? ' is-done' : ''}${faint ? ' is-faint' : ''}" ${hueStyle(it)}></i>`;

  // "2 tests, 1 devoir" (read aloud on the day button)
  function countText(items) {
    const n = { test: 0, hw: 0, task: 0 };
    items.forEach((it) => { n[it.kind]++; });
    const words = { test: ['test', 'tests'], hw: ['devoir', 'devoirs'], task: ['autre chose', 'autres choses'] };
    return Object.keys(n).filter((k) => n[k]).map((k) => `${n[k]} ${words[k][n[k] > 1 ? 1 : 0]}`).join(', ');
  }

  function renderMonth() {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = mondayOf(first);
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil((((first.getDay() + 6) % 7) + daysInMonth) / 7);
    $('[data-cal-title]').textContent = capital(fr(first, { month: 'long', year: 'numeric' }));
    const kinds = shownKinds();
    const others = otherKinds();

    let html = `<div class="month">${DAY_NAMES.map((n) => `<span class="month__dayname">${n}</span>`).join('')}`;
    for (let i = 0; i < weeks * 7; i++) {
      const day = addDays(start, i);
      const key = D.dayKey(day);
      const items = itemsOn(key, kinds);
      const extra = others ? itemsOn(key, others) : [];
      const classes = ['day'];
      if (day.getMonth() !== cursor.getMonth()) classes.push('is-other');
      if (key === todayKey) classes.push('is-today');
      if (key === selected) classes.push('is-selected');
      if (key < todayKey) classes.push('is-before');
      if (i % 7 >= 5) classes.push('is-weekend');
      if (items.some((it) => it.kind === 'test')) classes.push('has-test');
      const max = items.length > 3 ? 2 : 3;
      const said = countText(items.concat(extra));
      html += `
        <div class="${classes.join(' ')}" data-day="${key}">
          <div class="day__top">
            <button class="day__num" type="button" data-pick="${key}"
                    aria-label="${longDay(key)}${said ? ', ' + said : ''}"
                    aria-pressed="${key === selected}">${day.getDate()}</button>
            ${extra.length ? `<span class="day__also" aria-hidden="true">${extra.slice(0, 3).map((it) => dotHtml(it, true)).join('')}</span>` : ''}
          </div>
          <div class="day__tests">${items.slice(0, max).map(chipHtml).join('')}${items.length > max ? `<button class="day__more" type="button" data-pick="${key}">+${items.length - max} de plus</button>` : ''}</div>
          <div class="day__dots" aria-hidden="true">${items.slice(0, 4).map((it) => dotHtml(it, false)).join('')}${extra.slice(0, Math.max(0, 4 - items.length)).map((it) => dotHtml(it, true)).join('')}</div>
        </div>`;
    }
    gridEl.innerHTML = html + '</div>';
  }

  function renderWeek() {
    const start = mondayOf(cursor);
    const end = addDays(start, 6);
    const sameMonth = start.getMonth() === end.getMonth();
    $('[data-cal-title]').textContent = `Semaine ${weekNumber(start)} · ${fr(start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${fr(end, { day: 'numeric', month: 'short' })}`;
    const kinds = shownKinds();
    const others = otherKinds();

    let html = '<div class="week">';
    for (let i = 0; i < 7; i++) {
      const day = addDays(start, i);
      const key = D.dayKey(day);
      const items = itemsOn(key, kinds);
      const extra = others ? itemsOn(key, others) : [];
      const classes = ['wday'];
      if (key === todayKey) classes.push('is-today');
      if (key === selected) classes.push('is-selected');
      if (key < todayKey) classes.push('is-before');
      if (i >= 5) classes.push('is-weekend');
      html += `
        <div class="${classes.join(' ')}" data-day="${key}">
          <button class="wday__head" type="button" data-pick="${key}" aria-pressed="${key === selected}">
            <span class="wday__name">${DAY_NAMES[i]}</span>
            <span class="wday__num">${day.getDate()}</span>
          </button>
          <div class="wday__tests">
            ${items.map((it) => cardHtml(it, { compact: true })).join('')}
            ${extra.length ? `<div class="wday__also">${extra.map(chipHtml).join('')}</div>` : ''}
            <button class="wday__add" type="button" data-new-on="${key}" aria-label="${TABS[tab].add} le ${fr(day, { weekday: 'long', day: 'numeric', month: 'long' })}">${icon('plus')}</button>
          </div>
        </div>`;
    }
    gridEl.innerHTML = html + '</div>';
  }

  function renderCalendar(dir) {
    gridEl.dataset.view = view;
    gridEl.dataset.dir = dir || '';
    document.querySelectorAll('[data-view-btn]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.viewBtn === view)));
    $('[data-prev]').setAttribute('aria-label', view === 'month' ? 'Mois précédent' : 'Semaine précédente');
    $('[data-next]').setAttribute('aria-label', view === 'month' ? 'Mois suivant' : 'Semaine suivante');
    const allBtn = $('[data-show-all]');
    allBtn.setAttribute('aria-pressed', String(showAll));
    if (view === 'month') renderMonth(); else renderWeek();
    // "Aujourd’hui" rests when today is already on screen and chosen
    const shown = gridEl.querySelector(`[data-day="${todayKey}"]:not(.is-other)`);
    $('[data-today]').disabled = !!shown && selected === todayKey;
  }

  // One step back / forward (month or week)
  function step(n) {
    if (view === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1);
    else cursor = addDays(cursor, 7 * n);
    renderCalendar(n > 0 ? 'next' : 'prev');
  }

  // JUMP TO A MONTH: click the title → the 12 months of a year
  const jumpPop = $('[data-jump-pop]');
  const jumpBtn = $('[data-jump]');
  let jumpYear = today.getFullYear();

  function renderJump() {
    $('[data-jump-year-label]').textContent = jumpYear;
    // How many things of the tab in each month (small number under the month)
    const counts = new Array(12).fill(0);
    const list = tab === 'test' ? data.tests : tab === 'hw' ? data.homework : data.tasks;
    list.forEach((x) => {
      const d = D.parseDay(x.date);
      if (d && d.getFullYear() === jumpYear) counts[d.getMonth()]++;
    });
    let html = '';
    for (let m = 0; m < 12; m++) {
      const d = new Date(jumpYear, m, 1);
      const cls = ['cal-jump__m'];
      if (jumpYear === cursor.getFullYear() && m === cursor.getMonth()) cls.push('is-current');
      if (jumpYear === today.getFullYear() && m === today.getMonth()) cls.push('is-today');
      html += `<button class="${cls.join(' ')}" type="button" data-jump-month="${jumpYear}-${m}">
        ${capital(fr(d, { month: 'short' }).replace('.', ''))}${counts[m] ? `<small>${counts[m]}</small>` : ''}</button>`;
    }
    $('[data-jump-months]').innerHTML = html;
  }

  function toggleJump(force) {
    const open = force === undefined ? jumpPop.hidden : force;
    if (open === !jumpPop.hidden) return;
    jumpPop.hidden = !open;
    jumpBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      jumpYear = cursor.getFullYear();
      renderJump();
      const current = jumpPop.querySelector('.is-current') || jumpPop.querySelector('button');
      if (current) current.focus();
    }
  }


  /* ---------- 5. THE CHOSEN DAY + THE LIST OF THE TAB ---------- */
  // One thing as a card (lists and week view). Devoirs and autres get a round
  // "fait" button on the left.
  function cardHtml(it, opts) {
    const o = opts || {};
    const date = D.parseDay(it.key);
    const n = daysFromToday(it.key);
    const checkable = it.kind !== 'test';
    const cls = ['ag-card', `ag-card--${it.kind}`];
    if (it.done) cls.push('is-done');
    if (it.kind === 'hw' && !it.done && n < 0) cls.push('is-late');
    if (it.hue === null) cls.push('no-branch');
    if (o.compact) cls.push('is-compact');

    // Small line above the title
    let line;
    if (it.kind === 'task') line = `<i class="ag-card__dot"></i>${esc(it.theme)}`;
    else if (it.branch) line = `${markSvg}${esc(it.branch.name)}`;
    else line = `${icon('check-square')}Devoir`;

    // Pills under the title (not in the small week cards)
    const pills = [];
    if (it.time) pills.push(`<span class="pill pill--plain">${icon('clock')}${esc(it.time)}</span>`);
    if (!o.compact) {
      if (it.kind === 'hw') {
        if (it.done) pills.push('<span class="pill pill--ok">fait</span>');
        else if (n < 0) pills.push(`<span class="pill pill--late">en retard · ${relText(it.key)}</span>`);
        else if (o.date) pills.push(`<span class="pill pill--${n <= 1 ? 'soon' : 'plain'}">pour ${n === 0 ? 'aujourd’hui' : relText(it.key)}</span>`);
      } else if (o.date) {
        const late = it.kind === 'task' && n < 0;
        pills.push(`<span class="pill pill--${late ? 'late' : n <= 7 && n >= 0 ? 'soon' : n < 0 ? 'past' : 'plain'}">${late ? 'pas encore fait · ' : ''}${relText(it.key)}</span>`);
      }
      // Objectifs written or photographed (js/objectifs.js)
      if (it.kind === 'test' && (it.obj.objectives || it.obj.objPhotos)) {
        pills.push(`<span class="pill pill--plain">${icon('target')}Objectifs${it.obj.objPhotos ? ` · ${it.obj.objPhotos} photo${it.obj.objPhotos > 1 ? 's' : ''}` : ''}</span>`);
      }
      if (it.kind === 'test' && it.obj.inRevision !== false) pills.push(`<span class="pill pill--plain">${icon('book')}Révision</span>`);
      if (it.kind === 'task' && it.repeat) pills.push(`<span class="pill pill--plain">${icon('repeat')}${REPEAT_NAMES[it.obj.repeat]}</span>`);
    }
    const more = !o.compact && (it.obj.details || it.obj.description);

    return `
      <div class="${cls.join(' ')}" ${hueStyle(it)} data-card="${ref(it)}">
        ${checkable ? `<button class="ag-check" type="button" role="checkbox" aria-checked="${it.done}" data-done="${ref(it)}"
             aria-label="Fait : ${esc(it.title)}" title="${it.done ? 'Pas encore fait' : 'Marquer comme fait'}">${icon('check')}</button>` : ''}
        <button class="test-card" type="button" data-open="${ref(it)}" ${canMove(it) ? 'draggable="true"' : ''}>
          ${o.date ? `<span class="test-card__date"><b>${date.getDate()}</b>${fr(date, { month: 'short' }).replace('.', '')}</span>` : ''}
          <span class="test-card__body">
            <span class="test-card__branch">${line}</span>
            <span class="test-card__title">${esc(it.title)}</span>
            ${more ? `<span class="test-card__details">${esc(more)}</span>` : ''}
            ${pills.length ? `<span class="test-card__meta">${pills.join('')}</span>` : ''}
          </span>
        </button>
      </div>`;
  }

  // Groups by day: En retard / Aujourd’hui / Demain / 7 prochains jours / Plus tard
  const GROUPS = { late: 'En retard', today: 'Aujourd’hui', tomorrow: 'Demain', week: 'Les 7 prochains jours', later: 'Plus tard' };
  function groupOf(key) {
    const n = daysFromToday(key);
    if (n < 0) return 'late';
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    return n <= 7 ? 'week' : 'later';
  }

  function groupedHtml(items) {
    let html = '';
    let last = '';
    items.forEach((it) => {
      const g = groupOf(it.key);
      if (g !== last) {
        html += `<li class="ag-group${g === 'late' ? ' is-late' : ''}">${GROUPS[g]}</li>`;
        last = g;
      }
      html += `<li>${cardHtml(it, { date: true })}</li>`;
    });
    return html;
  }

  function renderDay() {
    $('[data-day-title]').textContent = longDay(selected);
    const n = daysFromToday(selected);
    $('[data-day-rel]').textContent = Math.abs(n) <= 2 ? capital(relText(selected)) : '';
    $('[data-new-day-label]').textContent = TABS[tab].day;
    // The whole day, every kind (the tab's kind first)
    const all = itemsOn(selected, tabKinds())
      .sort((a, b) => (a.kind === tab ? 0 : 1) - (b.kind === tab ? 0 : 1) || byOrder(a, b));
    const kinds = new Set(all.map((it) => it.kind));
    let html = '';
    let last = '';
    all.forEach((it) => {
      if (kinds.size > 1 && it.kind !== last) {
        html += `<li class="ag-group">${KIND_NAMES[it.kind]}</li>`;
        last = it.kind;
      }
      html += `<li>${cardHtml(it, {})}</li>`;
    });
    $('[data-day-list]').innerHTML = html;
    $('[data-day-empty]').hidden = all.length > 0;
  }

  // "Autres": one pill per theme to filter the list (updated IN PLACE so the pill slides)
  function renderFilters(items) {
    const box = $('[data-filters]');
    const themes = [];
    items.forEach((it) => {
      const t = themes.find((x) => norm(x.name) === norm(it.theme));
      if (t) t.n++; else themes.push({ name: it.theme, n: 1 });
    });
    if (taskFilter !== 'all' && !themes.some((t) => norm(t.name) === taskFilter)) taskFilter = 'all';
    box.hidden = themes.length < 2;
    if (box.hidden) return;
    const sig = themes.map((t) => norm(t.name)).join('|');
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.innerHTML = `<button class="filter" type="button" role="radio" data-filter="all" aria-checked="false">Tout<span class="filter__count" data-filter-count="all"></span></button>` +
        themes.map((t) => `<button class="filter filter--theme" type="button" role="radio" style="--hue: ${themeHue(t.name)}" data-filter="${esc(norm(t.name))}" aria-checked="false"><i class="filter__dot"></i>${esc(t.name)}<span class="filter__count" data-filter-count="${esc(norm(t.name))}"></span></button>`).join('');
    }
    box.querySelectorAll('[data-filter]').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.filter === taskFilter));
      const t = themes.find((x) => norm(x.name) === b.dataset.filter);
      b.querySelector('.filter__count').textContent = b.dataset.filter === 'all' ? items.length : t ? t.n : 0;
    });
  }

  function renderSide() {
    const conf = TABS[tab];
    $('[data-side-title]').textContent = conf.side;
    let items = [];
    let done = [];
    let extra = '';

    if (tab === 'test') {
      items = upcomingTests();
      done = data.tests.map(testItem).filter((it) => it && it.key < todayKey).sort((a, b) => b.key.localeCompare(a.key));
      extra = items.length ? `${items.length} prévu${items.length > 1 ? 's' : ''}` : '';
      $('[data-filters]').hidden = true;
    } else if (tab === 'hw') {
      items = homeworkToDo();
      done = data.homework.filter((h) => h.done).map(hwItem)
        .sort((a, b) => (b.obj.doneAt || 0) - (a.obj.doneAt || 0) || b.key.localeCompare(a.key));
      extra = items.length ? `${items.length} à faire` : '';
      $('[data-filters]').hidden = true;
    } else {
      const all = tasksToCome();
      renderFilters(all);
      items = taskFilter === 'all' ? all : all.filter((it) => norm(it.theme) === taskFilter);
      done = data.tasks.filter((t) => !isRepeat(t) && t.done).map((t) => taskItem(t, t.date))
        .sort((a, b) => b.key.localeCompare(a.key));
      extra = all.length ? `${all.length} prévu${all.length > 1 ? 's' : ''}` : '';
    }
    $('[data-side-extra]').textContent = extra;

    // The list (grouped by day), the first `sideLimit`, then "Afficher plus"
    const shown = items.slice(0, sideLimit);
    // Autres = sticky notes in a grid (their own look, owner asked)
    $('[data-side-list]').classList.toggle('ag-list--notes', tab === 'task');
    $('[data-done-list]').classList.toggle('ag-list--notes', tab === 'task');
    $('[data-side-list]').innerHTML = tab === 'test'
      ? shown.map((it) => `<li>${cardHtml(it, { date: true })}</li>`).join('')
      : groupedHtml(shown);
    $('[data-side-empty]').textContent = conf.empty;
    $('[data-side-empty]').hidden = items.length > 0;
    const more = $('[data-more]');
    more.hidden = items.length <= sideLimit;
    more.textContent = `Afficher plus (${items.length - sideLimit})`;

    // Devoirs: how many are done this week (Monday → Sunday)
    const prog = $('[data-hw-progress]');
    prog.hidden = true;
    if (tab === 'hw') {
      const mon = D.dayKey(mondayOf(today));
      const sun = keyPlus(mon, 6);
      const week = data.homework.filter((h) => h.date >= mon && h.date <= sun);
      const ok = week.filter((h) => h.done).length;
      if (week.length) {
        prog.hidden = false;
        $('[data-hw-bar]').style.transform = `scaleX(${ok / week.length})`;
        $('[data-hw-progress-text]').textContent = ok === week.length
          ? `Cette semaine : tout est fait (${ok} devoir${ok > 1 ? 's' : ''}) !`
          : `Cette semaine : ${ok} fait${ok > 1 ? 's' : ''} sur ${week.length}`;
        prog.classList.toggle('is-full', ok === week.length);
      }
    }

    // Folded list: tests passés / devoirs faits / autres faits
    const box = $('[data-done-box]');
    box.hidden = !done.length;
    if (done.length) {
      const label = tab === 'test' ? 'Tests passés' : tab === 'hw' ? 'Devoirs faits' : 'Faits';
      $('[data-done-title]').textContent = `${label} (${done.length})`;
      $('[data-done-list]').innerHTML = done.slice(0, 40).map((it) => `<li>${cardHtml(it, { date: true })}</li>`).join('');
      const clear = $('[data-clear-done]');
      clear.hidden = tab === 'test';
      clear.lastChild.textContent = tab === 'hw' ? 'Effacer les devoirs faits' : 'Effacer les tâches faites';
    }
  }

  // Number on each tab: tests coming, devoirs to do, autres in the next 7 days
  function renderTabs() {
    const counts = {
      test: upcomingTests().length,
      hw: homeworkToDo().length,
      task: tasksToCome().filter((it) => daysFromToday(it.key) <= 7).length
    };
    document.querySelectorAll('[data-tab]').forEach((b) => {
      const on = b.dataset.tab === tab;
      if (b.getAttribute('aria-selected') !== String(on)) b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      const c = b.querySelector('[data-tab-count]');
      const n = counts[b.dataset.tab];
      c.textContent = n ? n : '';
      c.classList.toggle('is-late', b.dataset.tab === 'hw' && homeworkToDo().some((it) => it.key < todayKey));
    });
    $('[data-tab-panel]').setAttribute('aria-labelledby', `agtab-${tab}`);
    $('[data-tab-sub]').textContent = TABS[tab].sub;
    $('[data-add-label]').textContent = TABS[tab].add;
    document.body.dataset.agTab = tab;
    // Legend: no "Test" in Devoirs
    const lgTest = document.querySelector('.lg--test');
    if (lgTest) lgTest.parentElement.hidden = tab === 'hw';
  }

  function renderAll(dir) {
    renderTabs();
    renderCalendar(dir);
    renderDay();
    renderSide();
  }

  function setTab(k) {
    if (!TABS[k]) return;
    if (k !== tab) sideLimit = 8;
    tab = k;
    store.set(TAB_KEY, k);
    try { history.replaceState(history.state, '', `${location.pathname}${location.search}#${TABS[k].hash}`); } catch (e) { /* ignore */ }
    renderAll();
  }


  /* ---------- 6. TICK "FAIT" ---------- */
  let redrawTimer = 0;

  function toggleDone(r) {
    data = D.load();
    const f = findRef(r);
    if (!f || f.kind === 'test') return;
    let now;
    if (f.kind === 'task' && isRepeat(f.obj)) {
      const list = (f.obj.doneDates || []).filter((k) => k !== f.key);
      now = list.length === (f.obj.doneDates || []).length;   // was not ticked → now it is
      if (now) list.push(f.key);
      f.obj.doneDates = list;
    } else {
      f.obj.done = !f.obj.done;
      f.obj.doneAt = f.obj.done ? Date.now() : 0;
      now = f.obj.done;
    }
    save();

    // At once: the box ticks and the card fades (soft), everywhere it is shown
    document.querySelectorAll(`[data-done="${r}"]`).forEach((b) => {
      b.setAttribute('aria-checked', String(now));
      const card = b.closest('.ag-card');
      if (card) card.classList.toggle('is-done', now);
    });
    document.querySelectorAll(`.chip-test[data-open="${r}"]`).forEach((c) => c.classList.toggle('is-done', now));
    if (now && navigator.vibrate && BM.settings && BM.settings.get('vibrate') !== false) {
      try { navigator.vibrate(8); } catch (e) { /* ignore */ }
    }

    // All the devoirs of that day are done → a small "bravo"
    if (now && f.kind === 'hw') {
      const same = data.homework.filter((h) => h.date === f.obj.date);
      if (same.length > 1 && same.every((h) => h.done)) {
        BM.toast(`Tous tes devoirs pour ${daysFromToday(f.obj.date) < 0 ? 'ce jour-là' : relText(f.obj.date)} sont faits. Bravo !`);
      }
    }
    // Then the lists sort themselves again (done ones go to "Faits"), softly
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(() => {
      if (document.querySelector('dialog[open]')) return;
      smooth(() => renderAll());
    }, 700);
  }


  /* ---------- 7. THE FORMS ---------- */
  const dialogs = {
    test: $('[data-dialog="test"]'),
    hw: $('[data-dialog="hw"]'),
    task: $('[data-dialog="task"]')
  };
  const q = (kind, sel) => dialogs[kind].querySelector(sel);
  let editing = { kind: null, id: null, key: null };   // what is in the open form (id null = new)

  function openDialog(kind) {
    const dlg = dialogs[kind];
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
  }

  function closeDialog(kind) {
    const dlg = dialogs[kind];
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
  }

  // Branch pills. optional = first pill "Aucune"
  function branchPickHtml(chosenId, optional) {
    let html = optional
      ? `<label class="bpick bpick--none"><input type="radio" name="branch" value="" ${chosenId ? '' : 'checked'}><span class="bpick__ui">Aucune</span></label>`
      : '';
    html += data.branches.map((b) => `
      <label class="bpick" style="--hue: ${b.hue}">
        <input type="radio" name="branch" value="${esc(b.id)}" ${b.id === chosenId ? 'checked' : ''}>
        <span class="bpick__ui">${markSvg}${esc(b.name)}</span>
      </label>`).join('');
    return html;
  }

  // The branch she used last time (or the only one): one click less
  function lastBranch() {
    if (data.branches.length === 1) return data.branches[0].id;
    const id = store.get('bm-last-branch');
    return data.branches.some((b) => b.id === id) ? id : null;
  }

  function showConfirm(kind, on) {
    q(kind, '[data-actions]').hidden = on;
    q(kind, '[data-confirm]').hidden = !on;
    if (on) q(kind, '[data-confirm-no]').focus();
  }

  function setError(kind, text) {
    q(kind, '[data-error]').textContent = text;
  }

  // QUICK DATES under each date field: Aujourd’hui, Demain, Après-demain, Lundi, Dans 1 semaine
  function quickDatesHtml() {
    const toMonday = ((8 - today.getDay()) % 7) || 7;
    const opts = [['Aujourd’hui', 0], ['Demain', 1], ['Après-demain', 2]];
    if (toMonday > 2) opts.push([`Lundi ${addDays(today, toMonday).getDate()}`, toMonday]);
    opts.push(['Dans 1 semaine', 7]);
    return opts.map(([label, n]) => `<button class="qd" type="button" data-qd="${keyPlus(todayKey, n)}" aria-pressed="false">${label}</button>`).join('') +
      '<span class="qd-hint" data-qd-hint></span>';
  }

  // The chosen date, said in words: "Mardi 16 décembre · dans 2 jours"
  function refreshQuick(inputId) {
    const box = document.querySelector(`[data-quick-dates="${inputId}"]`);
    const value = document.getElementById(inputId).value;
    if (!box) return;
    box.querySelectorAll('[data-qd]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.qd === value)));
    box.querySelector('[data-qd-hint]').textContent = D.parseDay(value) ? `${longDay(value)} · ${relText(value)}` : '';
  }

  function setDate(inputId, key) {
    document.getElementById(inputId).value = key || '';
    refreshQuick(inputId);
  }

  document.querySelectorAll('[data-quick-dates]').forEach((box) => {
    const id = box.dataset.quickDates;
    box.innerHTML = quickDatesHtml();
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-qd]');
      if (b) setDate(id, b.dataset.qd);
    });
    document.getElementById(id).addEventListener('input', () => refreshQuick(id));
    document.getElementById(id).addEventListener('change', () => refreshQuick(id));
  });

  // After saving: show the day of the thing
  function showDay(key) {
    selected = key;
    cursor = D.parseDay(key);
  }

  // Delete with "Annuler" (8 s). undo() puts it back, finish() runs if not undone.
  function deletedToast(message, undo, finish) {
    BM.toast(message, {
      action: 'Annuler',
      onAction: () => { data = D.load(); undo(); save(); renderAll(); BM.toast('C’est revenu.'); },
      onClose: (undone) => { if (!undone && finish) finish(); }
    });
  }

  /* 7a. TEST */
  function openTest(test, options) {
    const opts = options || {};
    data = D.load();
    // A new test gets its id NOW (`goalId`): the objectifs photos are saved under it at once.
    // If she closes without saving, those photos are thrown away (dialog 'close' below).
    editing = { kind: 'test', id: test ? test.id : null, key: null, goalId: test ? test.id : D.makeId(), saved: false };
    q('test', '[data-dialog-title]').textContent = test ? 'Modifier le test' : 'Nouveau test';
    const chosen = test ? test.branchId : (branchById(opts.branchId) ? opts.branchId : lastBranch());
    q('test', '[data-branch-pick]').innerHTML = branchPickHtml(chosen, false);
    q('test', '[data-no-branch]').hidden = data.branches.length > 0;
    $('#test-title').value = test ? test.title : '';
    $('#test-desc').value = test ? test.description || '' : '';
    $('#test-goals').value = test ? test.objectives || '' : '';
    loadGoals();
    setDate('test-date', test ? test.date : (opts.date || selected));
    $('#test-revision').checked = test ? test.inRevision !== false : true;
    setError('test', '');
    q('test', '[data-delete]').hidden = !test;
    const openRev = q('test', '[data-open-revision]');
    openRev.hidden = !(test && test.inRevision !== false);
    if (test) openRev.href = `revision.html#test-${test.id}`;
    showConfirm('test', false);
    openDialog('test');
    const firstRadio = q('test', 'input[name="branch"]');
    if (!chosen && firstRadio) firstRadio.focus(); else $('#test-title').focus();
  }

  q('test', '[data-form="test"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const picked = form.querySelector('input[name="branch"]:checked');
    const title = $('#test-title').value.trim();
    const date = $('#test-date').value;
    let error = '';
    if (!data.branches.length) error = 'Ajoute d’abord une branche.';
    else if (!picked) error = 'Choisis la branche.';
    else if (!title) error = 'Écris le titre du test.';
    else if (!D.parseDay(date)) error = 'Choisis la date.';
    setError('test', error);
    if (error) {
      (!picked ? form.querySelector('input[name="branch"]') : !title ? $('#test-title') : $('#test-date'))?.focus();
      return;
    }
    const values = {
      branchId: picked.value, title, description: $('#test-desc').value.trim(),
      objectives: $('#test-goals').value.trim(), objPhotos: goals.length,
      date, inRevision: $('#test-revision').checked
    };
    data = D.load();   // fresh copy (another page may have changed something)
    const old = editing.id ? data.tests.find((t) => t.id === editing.id) : null;
    if (old) Object.assign(old, values);
    else data.tests.push(Object.assign({ id: editing.goalId || D.makeId(), createdAt: Date.now() }, values));
    save();
    editing.saved = true;   // (keep the objectifs photos)
    store.set('bm-last-branch', values.branchId);
    const wasNew = !editing.id;
    closeDialog('test');
    showDay(date);
    renderAll();
    BM.toast(wasNew ? (values.inRevision ? 'Test ajouté ! Il est aussi dans Révision.' : 'Test ajouté !') : 'Test modifié.');
  });

  q('test', '[data-confirm-yes]').addEventListener('click', () => {
    const id = editing.id;
    data = D.load();
    const removed = data.tests.find((t) => t.id === id);
    data.tests = data.tests.filter((t) => t.id !== id);
    save();
    closeDialog('test');
    renderAll();
    deletedToast('Test supprimé.', () => { if (removed) data.tests.push(removed); },
      // Not undone: now her notes and photos of this test are really deleted
      () => { if (BM.notesDB) BM.notesDB.deleteKey(`test:${id}`); });
  });

  /* 7a-bis. OBJECTIFS OF THE TEST (owner asked 2026-12-14)
     A text + photos / PDF of the objectifs sheet. The photos are saved at once in
     IndexedDB (key "obj:test:ID", js/objectifs.js) and synced to her account by
     js/cloud.js like the "Docs et photos" of Révision. */
  let goals = [];          // [{ id, name, type, url }] of the open form
  let goalAsk = null;      // id of the photo asking "Retirer ?"
  const goalList = q('test', '[data-goal-thumbs]');
  const goalInput = q('test', '[data-goal-input]');

  function renderGoals() {
    if (!BM.objectifs) { goalList.closest('.goals-field').querySelector('[data-goal-hint]').hidden = true; return; }
    goalList.innerHTML = BM.objectifs.thumbsHtml(goals, { edit: true, confirm: goalAsk });
    q('test', '[data-goal-hint]').hidden = goals.length > 0;
  }

  function loadGoals() {
    goals = [];
    goalAsk = null;
    renderGoals();
    const id = editing.goalId;
    if (!BM.objectifs || !editing.id) return;   // a new test has no photos yet
    BM.objectifs.list(id).then((list) => {
      if (editing.goalId !== id) return;          // another form was opened meanwhile
      goals = list;
      renderGoals();
    });
  }

  // An existing test: its photo count follows at once (the pill on the cards)
  function goalCountChanged() {
    if (!editing.id) return;
    data = D.load();
    const t = data.tests.find((x) => x.id === editing.id);
    if (t && t.objPhotos !== goals.length) { t.objPhotos = goals.length; save(); renderAll(); }
  }

  function addGoalFiles(files) {
    const list = Array.from(files || []);
    if (!list.length || !BM.objectifs) return;
    const id = editing.goalId;
    const bad = list.filter((f) => !(f.type.startsWith('image/') || f.type === 'application/pdf') || f.size > 25 * 1024 * 1024).length;
    if (bad) BM.toast(bad > 1 ? `${bad} fichiers refusés (photo ou PDF, 25 Mo max.).` : 'Fichier refusé (photo ou PDF, 25 Mo max.).');
    if (bad === list.length) return;
    goalList.classList.add('is-busy');
    BM.objectifs.add(id, list).then(() => {
      BM.objectifs.release();            // free the old addresses BEFORE making the new ones
      return BM.objectifs.list(id);
    }).then((fresh) => {
      goalList.classList.remove('is-busy');
      if (editing.goalId !== id) return;
      goals = fresh;
      renderGoals();
      goalCountChanged();
    });
  }

  goalInput.addEventListener('change', () => { addGoalFiles(goalInput.files); goalInput.value = ''; });

  goalList.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-goal-add]');
    const viewBtn = e.target.closest('[data-goal-view]');
    const ask = e.target.closest('[data-goal-ask]');
    const yes = e.target.closest('[data-goal-remove]');
    if (addBtn) { goalInput.click(); return; }
    if (ask) { goalAsk = ask.dataset.goalAsk; renderGoals(); return; }
    if (e.target.closest('[data-goal-keep]')) { goalAsk = null; renderGoals(); return; }
    if (yes) {
      const id = yes.dataset.goalRemove;
      goals = goals.filter((g) => g.id !== id);
      goalAsk = null;
      renderGoals();
      BM.objectifs.remove(id).then(goalCountChanged);
      return;
    }
    if (viewBtn) BM.objectifs.view(goals, Number(viewBtn.dataset.goalView));
  });

  // Paste a photo (Ctrl V / screenshot) or drop one on the field
  const goalField = q('test', '.goals-field');
  q('test', '[data-form="test"]').addEventListener('paste', (e) => {
    const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); addGoalFiles(files); }
  });
  goalField.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); goalField.classList.add('is-drop'); }
  });
  goalField.addEventListener('dragleave', () => goalField.classList.remove('is-drop'));
  goalField.addEventListener('drop', (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    goalField.classList.remove('is-drop');
    addGoalFiles(e.dataTransfer.files);
  });

  /* 7b. DEVOIR */
  function openHw(hw, options) {
    const opts = options || {};
    data = D.load();
    editing = { kind: 'hw', id: hw ? hw.id : null, key: null };
    q('hw', '[data-dialog-title]').textContent = hw ? 'Modifier le devoir' : 'Nouveau devoir';
    const chosen = hw ? hw.branchId : (branchById(opts.branchId) ? opts.branchId : lastBranch());
    q('hw', '[data-branch-pick]').innerHTML = branchPickHtml(chosen, true);
    $('#hw-title').value = hw ? hw.title : '';
    $('#hw-details').value = hw ? hw.details || '' : '';
    // New devoir: for the chosen day if it is later, else for tomorrow (devoirs are for later!)
    setDate('hw-date', hw ? hw.date : (opts.date || (selected > todayKey ? selected : keyPlus(todayKey, 1))));
    q('hw', '[data-hw-done-row]').hidden = !hw;
    $('#hw-done').checked = !!(hw && hw.done);
    setError('hw', '');
    q('hw', '[data-delete]').hidden = !hw;
    showConfirm('hw', false);
    openDialog('hw');
    $('#hw-title').focus();
  }

  q('hw', '[data-form="hw"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const picked = form.querySelector('input[name="branch"]:checked');
    const title = $('#hw-title').value.trim();
    const date = $('#hw-date').value;
    let error = '';
    if (!title) error = 'Écris ce que tu dois faire.';
    else if (!D.parseDay(date)) error = 'Choisis pour quel jour.';
    setError('hw', error);
    if (error) { (!title ? $('#hw-title') : $('#hw-date')).focus(); return; }
    const values = {
      branchId: picked ? picked.value : '',
      title,
      details: $('#hw-details').value.trim(),
      date
    };
    data = D.load();
    const old = editing.id ? data.homework.find((h) => h.id === editing.id) : null;
    if (old) {
      const done = $('#hw-done').checked;
      Object.assign(old, values, { done, doneAt: done ? old.doneAt || Date.now() : 0 });
    } else {
      data.homework.push(Object.assign({ id: editing.id || D.makeId(), createdAt: Date.now(), done: false, doneAt: 0 }, values));
    }
    save();
    if (values.branchId) store.set('bm-last-branch', values.branchId);
    const wasNew = !editing.id;
    closeDialog('hw');
    showDay(date);
    renderAll();
    BM.toast(wasNew ? `Devoir ajouté pour ${relText(date)} !` : 'Devoir modifié.');
  });

  q('hw', '[data-confirm-yes]').addEventListener('click', () => {
    const id = editing.id;
    data = D.load();
    const place = data.homework.findIndex((h) => h.id === id);
    const removed = data.homework[place];
    data.homework = data.homework.filter((h) => h.id !== id);
    save();
    closeDialog('hw');
    renderAll();
    deletedToast('Devoir supprimé.', () => { if (removed) data.homework.splice(Math.max(0, place), 0, removed); });
  });

  /* 7c. AUTRE (rendez-vous, tâche...) */
  let repeat = 'none';

  // Her themes: the ready-made ones + every theme she already typed
  function themeChoices() {
    const list = THEMES.map((t) => t.name);
    data.tasks.forEach((t) => {
      const n = themeOf(t);
      if (norm(n) !== 'autre' && !list.some((x) => norm(x) === norm(n))) list.push(n);
    });
    return list.slice(0, 16);
  }

  function refreshThemePick() {
    const value = norm($('#task-theme').value);
    q('task', '[data-theme-pick]').querySelectorAll('[data-theme-choice]').forEach((b) => {
      b.setAttribute('aria-pressed', String(norm(b.dataset.themeChoice) === value));
    });
  }

  function setRepeat(value) {
    repeat = REPEAT_NAMES[value] ? value : 'none';
    q('task', '[data-repeat-pick]').querySelectorAll('[data-repeat]').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.repeat === repeat));
    });
    q('task', '[data-until-row]').hidden = repeat === 'none';
    q('task', '[data-task-date-label]').textContent = repeat === 'none' ? 'Date' : 'À partir du';
  }

  function openTask(task, options) {
    const opts = options || {};
    data = D.load();
    editing = { kind: 'task', id: task ? task.id : null, key: task ? opts.key || task.date : null };
    q('task', '[data-dialog-title]').textContent = task ? 'Modifier' : 'Nouvelle tâche ou rendez-vous';
    // Theme: hers, or the theme of the filter, or the last one she used, or "Tâche"
    const filterTheme = taskFilter !== 'all' ? themeChoices().find((n) => norm(n) === taskFilter) : null;
    $('#task-theme').value = task ? themeOf(task) : (filterTheme || store.get('bm-last-theme') || 'Tâche');
    q('task', '[data-theme-pick]').innerHTML = themeChoices().map((n) =>
      `<button class="tpick" type="button" style="--hue: ${themeHue(n)}" data-theme-choice="${esc(n)}" aria-pressed="false"><i></i>${esc(n)}</button>`).join('');
    refreshThemePick();
    $('#task-title').value = task ? task.title : '';
    $('#task-details').value = task ? task.details || '' : '';
    setDate('task-date', task ? task.date : (opts.date || selected));
    $('#task-time').value = task ? task.time || '' : '';
    $('#task-until').value = task ? task.until || '' : '';
    setRepeat(task ? task.repeat : 'none');
    setError('task', '');
    q('task', '[data-delete]').hidden = !task;
    showConfirm('task', false);
    openDialog('task');
    $('#task-title').focus();
  }

  q('task', '[data-theme-pick]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-choice]');
    if (!b) return;
    $('#task-theme').value = b.dataset.themeChoice;
    refreshThemePick();
    $('#task-title').focus();
  });
  $('#task-theme').addEventListener('input', refreshThemePick);
  q('task', '[data-repeat-pick]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-repeat]');
    if (b) setRepeat(b.dataset.repeat);
  });

  q('task', '[data-form="task"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('#task-title').value.trim();
    const date = $('#task-date').value;
    const until = repeat === 'none' ? '' : $('#task-until').value;
    let error = '';
    if (!title) error = 'Écris ce que tu dois faire.';
    else if (!D.parseDay(date)) error = 'Choisis la date.';
    else if (until && until < date) error = 'La fin doit être après le début.';
    setError('task', error);
    if (error) { (!title ? $('#task-title') : !D.parseDay(date) ? $('#task-date') : $('#task-until')).focus(); return; }
    const theme = $('#task-theme').value.trim().replace(/\s+/g, ' ') || 'Tâche';
    const values = {
      theme: capital(theme),
      title,
      details: $('#task-details').value.trim(),
      branchId: '',
      date,
      time: /^\d{2}:\d{2}$/.test($('#task-time').value) ? $('#task-time').value : '',
      repeat,
      until
    };
    data = D.load();
    const old = editing.id ? data.tasks.find((t) => t.id === editing.id) : null;
    if (old) Object.assign(old, values);
    else data.tasks.push(Object.assign({ id: editing.id || D.makeId(), createdAt: Date.now(), done: false, doneDates: [], skip: [] }, values));
    save();
    store.set('bm-last-theme', values.theme);
    const wasNew = !editing.id;
    closeDialog('task');
    showDay(date);
    renderAll();
    BM.toast(wasNew ? (repeat === 'none' ? 'Ajouté à ton agenda !' : `Ajouté, ${REPEAT_NAMES[repeat]} !`) : 'Modifié.');
  });

  // Delete: a repeating one asks "Ce jour seulement" or all of them
  q('task', '[data-delete]').addEventListener('click', () => {
    const t = data.tasks.find((x) => x.id === editing.id);
    const rep = t && isRepeat(t);
    q('task', '[data-confirm-one]').hidden = !rep;
    q('task', '[data-confirm-yes]').textContent = rep ? 'Toutes les fois' : 'Oui, supprimer';
    q('task', '[data-confirm-text]').textContent = rep
      ? `« ${t.title} » revient ${REPEAT_NAMES[t.repeat]}. Supprimer seulement le ${fr(D.parseDay(editing.key), { day: 'numeric', month: 'long' })}, ou toutes les fois ?`
      : 'Supprimer cette tâche ?';
    showConfirm('task', true);
  });

  q('task', '[data-confirm-yes]').addEventListener('click', () => {
    const id = editing.id;
    data = D.load();
    const place = data.tasks.findIndex((t) => t.id === id);
    const removed = data.tasks[place];
    data.tasks = data.tasks.filter((t) => t.id !== id);
    save();
    closeDialog('task');
    renderAll();
    deletedToast('Supprimé.', () => { if (removed) data.tasks.splice(Math.max(0, place), 0, removed); });
  });

  q('task', '[data-confirm-one]').addEventListener('click', () => {
    const id = editing.id;
    const key = editing.key;
    data = D.load();
    const t = data.tasks.find((x) => x.id === id);
    if (!t) return;
    t.skip = (t.skip || []).filter((k) => k !== key).concat(key);
    save();
    closeDialog('task');
    renderAll();
    deletedToast(`Supprimé le ${fr(D.parseDay(key), { day: 'numeric', month: 'long' })}.`, () => {
      const again = data.tasks.find((x) => x.id === id);
      if (again) again.skip = (again.skip || []).filter((k) => k !== key);
    });
  });

  /* 7d. SHARED: open, "Supprimer" → confirm, close */
  function openRef(r) {
    data = D.load();
    const f = findRef(r);
    if (!f) return;
    if (f.kind === 'test') openTest(f.obj);
    else if (f.kind === 'hw') openHw(f.obj);
    else openTask(f.obj, { key: f.key });
  }

  function openNew(kind, opts) {
    if (kind === 'test') openTest(null, opts);
    else if (kind === 'hw') openHw(null, opts);
    else openTask(null, opts);
  }

  Object.keys(dialogs).forEach((kind) => {
    const dlg = dialogs[kind];
    if (kind !== 'task') q(kind, '[data-delete]').addEventListener('click', () => showConfirm(kind, true));
    q(kind, '[data-confirm-no]').addEventListener('click', () => { showConfirm(kind, false); q(kind, '[data-delete]').focus(); });
    // The dark background closes only if the press STARTED there (selecting text never closes it)
    let downOnBackdrop = false;
    dlg.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dlg; });
    dlg.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]') || (e.target === dlg && downOnBackdrop)) closeDialog(kind);
    });
    dlg.addEventListener('close', () => {
      // A new test closed WITHOUT saving: its objectifs photos go too
      if (kind === 'test' && !editing.id && !editing.saved && editing.goalId && goals.length && BM.objectifs) BM.objectifs.removeAll(editing.goalId);
      if (kind === 'test') { goals = []; goalAsk = null; if (BM.objectifs) BM.objectifs.release(); }
      editing = { kind: null, id: null, key: null };
    });
  });


  /* ---------- 8. CLICKS, KEYBOARD, LINKS ---------- */
  let swipedAt = 0;

  // What a click does when it REDRAWS the page (run inside a soft View Transition)
  function redrawAction(t) {
    const tabBtn = t.closest('[data-tab]');
    if (tabBtn) return () => setTab(tabBtn.dataset.tab);
    const month = t.closest('[data-jump-month]');
    if (month) {
      return () => {
        const [y, m] = month.dataset.jumpMonth.split('-').map(Number);
        cursor = new Date(y, m, 1);
        if (!(today.getFullYear() === y && today.getMonth() === m)) selected = D.dayKey(cursor);
        else { selected = todayKey; cursor = new Date(today); }
        toggleJump(false);
        renderAll();
        jumpBtn.focus();
      };
    }
    const pick = t.closest('[data-pick]');
    const dayCell = t.closest('[data-day]');
    if (pick || dayCell) {
      return () => {
        selected = pick ? pick.dataset.pick : dayCell.dataset.day;
        const day = D.parseDay(selected);
        // A grey day of the month before / after: go to that month
        if (view === 'month' && day.getMonth() !== cursor.getMonth()) cursor = day;
        renderAll();
        const again = gridEl.querySelector(`[data-pick="${selected}"]`);
        if (again && pick) again.focus();
      };
    }
    if (t.closest('[data-prev]')) return () => step(-1);
    if (t.closest('[data-next]')) return () => step(1);
    if (t.closest('[data-today]')) {
      return () => { cursor = new Date(today); selected = todayKey; renderAll(); };
    }
    const viewBtn = t.closest('[data-view-btn]');
    if (viewBtn) {
      return () => {
        view = viewBtn.dataset.viewBtn;
        cursor = D.parseDay(selected);
        store.set(VIEW_KEY, view);
        renderCalendar();
      };
    }
    if (t.closest('[data-show-all]')) {
      return () => { showAll = !showAll; store.set(ALL_KEY, showAll ? '1' : '0'); renderCalendar(); };
    }
    const filter = t.closest('[data-filter]');
    if (filter) return () => { taskFilter = filter.dataset.filter; sideLimit = 8; renderSide(); };
    if (t.closest('[data-more]')) return () => { sideLimit += 20; renderSide(); };
    return null;
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t.closest) return;
    // A swipe just changed the month: the finger lifting is not a click on a day
    if (Date.now() - swipedAt < 400 && t.closest('[data-grid]')) return;
    if (document.querySelector('dialog[open]')) return;

    // The month menu: a click outside closes it
    if (!jumpPop.hidden && !t.closest('[data-jump-pop]') && !t.closest('[data-jump]')) toggleJump(false);
    if (t.closest('[data-jump]')) { toggleJump(); return; }
    const yearBtn = t.closest('[data-jump-year]');
    if (yearBtn) { jumpYear += Number(yearBtn.dataset.jumpYear); renderJump(); return; }

    // Ticks and windows: at once (never inside a View Transition)
    const doneBtn = t.closest('[data-done]');
    if (doneBtn) { toggleDone(doneBtn.dataset.done); return; }
    const openBtn = t.closest('[data-open]');
    if (openBtn) { openRef(openBtn.dataset.open); return; }
    if (t.closest('[data-new-item]')) { openNew(tab, {}); return; }
    if (t.closest('[data-new-day]')) { openNew(tab, { date: selected }); return; }
    const newOn = t.closest('[data-new-on]');
    if (newOn) { selected = newOn.dataset.newOn; renderAll(); openNew(tab, { date: selected }); return; }
    if (t.closest('[data-clear-done]')) { clearDone(); return; }

    const action = redrawAction(t);
    if (action) smooth(action);
  });

  // "Effacer les devoirs faits" / "les tâches faites" (with "Annuler")
  function clearDone() {
    data = D.load();
    const kind = tab;
    if (kind === 'hw') {
      const gone = data.homework.filter((h) => h.done);
      if (!gone.length) return;
      data.homework = data.homework.filter((h) => !h.done);
      save();
      renderAll();
      deletedToast(`${gone.length} devoir${gone.length > 1 ? 's' : ''} effacé${gone.length > 1 ? 's' : ''}.`, () => { data.homework = data.homework.concat(gone); });
    } else if (kind === 'task') {
      const gone = data.tasks.filter((t) => !isRepeat(t) && t.done);
      if (!gone.length) return;
      data.tasks = data.tasks.filter((t) => !gone.includes(t));
      save();
      renderAll();
      deletedToast(`${gone.length} tâche${gone.length > 1 ? 's' : ''} effacée${gone.length > 1 ? 's' : ''}.`, () => { data.tasks = data.tasks.concat(gone); });
    }
  }

  // Keyboard: ← → change month / week (or tab, on the tabs), N = new thing of the tab
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !jumpPop.hidden) { toggleJump(false); jumpBtn.focus(); return; }
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
    const onTab = e.target.closest && e.target.closest('[data-tab]');
    if (onTab && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const order = Object.keys(TABS);
      const next = order[(order.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
      smooth(() => setTab(next));
      const btn = document.querySelector(`[data-tab="${next}"]`);
      if (btn) btn.focus();
      e.preventDefault();
      return;
    }
    if (!jumpPop.hidden) return;
    if (e.key === 'ArrowLeft') smooth(() => step(-1));
    else if (e.key === 'ArrowRight') smooth(() => step(1));
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openNew(tab, {}); }
  });

  // SWIPE the calendar left / right (finger or pen) = next / previous month
  let swipe = null;
  gridEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, at: Date.now() };
  });
  gridEl.addEventListener('pointerup', (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    const quick = Date.now() - swipe.at < 800;
    swipe = null;
    if (quick && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swipedAt = Date.now();
      const n = dx < 0 ? 1 : -1;
      smooth(() => step(n));
    }
  });
  gridEl.addEventListener('pointercancel', () => { swipe = null; });

  // DRAG a test / devoir / tâche onto another day (mouse) = move it, with "Annuler"
  let dragRef = null;
  const clearDrop = () => gridEl.querySelectorAll('.is-drop').forEach((el) => el.classList.remove('is-drop'));
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest && e.target.closest('[data-open][draggable="true"]');
    if (!el) return;
    dragRef = el.dataset.open;
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', dragRef); } catch (err) { /* ignore */ }
    el.classList.add('is-dragging');
    gridEl.classList.add('is-dragging');
  });
  document.addEventListener('dragend', () => {
    dragRef = null;
    clearDrop();
    gridEl.classList.remove('is-dragging');
    document.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
  });
  gridEl.addEventListener('dragover', (e) => {
    const day = dragRef && e.target.closest('[data-day]');
    if (!day) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!day.classList.contains('is-drop')) { clearDrop(); day.classList.add('is-drop'); }
  });
  gridEl.addEventListener('drop', (e) => {
    const day = dragRef && e.target.closest('[data-day]');
    if (!day) return;
    e.preventDefault();
    const r = dragRef;
    const key = day.dataset.day;
    dragRef = null;
    clearDrop();
    data = D.load();
    const f = findRef(r);
    if (!f || f.obj.date === key) return;
    const before = f.obj.date;
    f.obj.date = key;
    save();
    selected = key;
    smooth(() => renderAll());
    BM.toast(`Déplacé au ${longDay(key).toLowerCase()}.`, {
      action: 'Annuler',
      onAction: () => {
        data = D.load();
        const again = findRef(r);
        if (again) { again.obj.date = before; save(); }
        selected = before;
        renderAll();
      }
    });
  });

  // A small tip under the calendar (mouse: drag; touch: swipe)
  const fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  $('[data-cal-tip]').textContent = fine
    ? 'Astuce : glisse un élément sur un autre jour pour le déplacer.'
    : 'Astuce : glisse le calendrier vers la gauche ou la droite.';

  // Another page / device changed the data: refresh
  window.addEventListener('storage', (e) => {
    if (e.key !== 'bm-data' || document.querySelector('dialog[open]')) return;
    data = D.load();
    renderAll();
  });

  // Back on the page (maybe the next day): today moves on
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const key = D.dayKey(new Date());
    if (key !== todayKey) {
      const wasToday = selected === todayKey;
      today = startOfDay(new Date());
      todayKey = key;
      if (wasToday) { selected = key; cursor = new Date(today); }
      document.querySelectorAll('[data-quick-dates]').forEach((box) => { box.innerHTML = quickDatesHtml(); refreshQuick(box.dataset.quickDates); });
    }
    if (document.querySelector('dialog[open]')) return;
    data = D.load();
    renderAll();
  });

  /* Links from other pages (and the search window):
     agenda.html#tests / #devoirs / #autres       → that tab
     agenda.html#test-ID / #devoir-ID / #tache-ID  → show it and open it
     agenda.html#nouveau-BRANCHID                  → new test, branch already chosen
     agenda.html#nouveau-devoir(-BRANCHID)         → new devoir
     agenda.html#nouvelle-tache                    → new tâche / rendez-vous */
  function fromHash() {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (!hash) return;
    const tabByHash = { tests: 'test', devoirs: 'hw', autres: 'task' };
    if (tabByHash[hash]) { if (tabByHash[hash] !== tab) setTab(tabByHash[hash]); return; }
    const showThing = (kind, list, id) => {
      const x = list.find((y) => y.id === id);
      setTab(kind);
      if (!x) return null;
      showDay(x.date);
      renderAll();
      return x;
    };
    if (hash.startsWith('test-')) {
      const t = showThing('test', data.tests, hash.slice(5));
      if (t) openTest(t);
    } else if (hash.startsWith('devoir-')) {
      const h = showThing('hw', data.homework, hash.slice(7));
      if (h) openHw(h);
    } else if (hash.startsWith('tache-')) {
      const t = showThing('task', data.tasks, hash.slice(6));
      if (t) openTask(t);
    } else if (hash === 'nouveau-devoir' || hash.startsWith('nouveau-devoir-')) {
      setTab('hw');
      openHw(null, { branchId: hash.slice(15) });
    } else if (hash === 'nouvelle-tache') {
      setTab('task');
      openTask(null);
    } else if (hash.startsWith('nouveau-')) {
      setTab('test');
      openTest(null, { branchId: hash.slice(8) });
    } else {
      setTab(tab);
    }
  }

  if (!location.hash) {
    try { history.replaceState(history.state, '', `${location.pathname}${location.search}#${TABS[tab].hash}`); } catch (e) { /* ignore */ }
  }
  renderAll();
  fromHash();
  // The search window can change the address while the page is open
  window.addEventListener('hashchange', fromHash);
  // Used by the quick checks (tools) and handy in the console
  BM.agenda = { occursOn, nextOccurrence, setTab };
})();
