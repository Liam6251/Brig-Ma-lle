/* =============================================================
   BRIG MAËLLE · shared JavaScript (every page uses this file)
   1. Safe storage (localStorage that never crashes)
   2. Settings ("Réglages"): read, save, apply
   3. Theme: dark / light / automatic
   4. Toast: small pop-up messages
   5. "Coming soon" links
   6. Menu: the highlight that slides to the active section
   7. Search window (Ctrl K or /): pages, actions, branches, tests
   8. Keyboard shortcuts (1–4, T, /, Ctrl K, comma)
   9. Effects: titles word by word, blocks that appear on scroll, 3D tilt,
      windows that close softly, sliding pills, PRESS ANIMATION
   ============================================================= */
(function () {
  'use strict';

  var root = document.documentElement;
  var BM = (window.BM = window.BM || {});

  /* ---------- 1. SAFE STORAGE ----------
     localStorage can crash (private mode, blocked cookies...),
     so every read and write is wrapped in try/catch. */
  var store = {
    get: function (key) {
      try { return window.localStorage.getItem(key); } catch (e) { return null; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    },
    remove: function (key) {
      try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ }
    }
  };
  BM.store = store;


  /* ---------- 2. SETTINGS ----------
     Everything chosen in "Réglages", saved under "bm-settings".
     DEFAULTS = the value used when she never changed it. */
  var SETTINGS_KEY = 'bm-settings';
  var DEFAULTS = {
    theme: 'dark',          // 'dark' | 'light' | 'auto'
    palette: 'framboise',   // see BM.PALETTES below (framboise, ocean, lavande, menthe, soleil, minuit, mono)
    text: 'normal',         // 'small' | 'normal' | 'large'
    motion: 'full',         // 'full' | 'reduced'
    bg: true,               // animated background
    density: 'comfy',       // 'comfy' | 'compact'
    name: '',               // her first name (home greeting)
    summary: true,          // "Aujourd'hui" boxes on the home page
    s2Month: 2,             // month when semester 2 starts (2 = February)
    breakMin: 5,            // break after a timer session
    sound: true,            // sound at the end of the timer
    vibrate: true,          // vibration at the end of the timer
    notesMode: 'auto',      // Révision → Mes notes: 'auto' | 'type' | 'hand'
    home: 'orbit'           // home page: 'orbit' (3D spheres) | 'triangles'
  };

  function readSettings() {
    var saved = {};
    try { saved = JSON.parse(store.get(SETTINGS_KEY)) || {}; } catch (e) { saved = {}; }
    // Old sites saved the theme alone under "bm-theme"
    if (!saved.theme && store.get('bm-theme')) saved.theme = store.get('bm-theme');
    var all = {};
    Object.keys(DEFAULTS).forEach(function (k) { all[k] = k in saved ? saved[k] : DEFAULTS[k]; });
    return all;
  }

  var settings = readSettings();

  // The real theme: "auto" follows the device (dark or light)
  var systemLight = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function realTheme() {
    if (settings.theme === 'auto') return systemLight && systemLight.matches ? 'light' : 'dark';
    return settings.theme === 'light' ? 'light' : 'dark';
  }

  // Phones: the browser's top bar takes the color of the page background
  function syncBarColor() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta || !document.body) return;
    setTimeout(function () { meta.setAttribute('content', getComputedStyle(document.body).backgroundColor); }, 60);
  }

  // Put the settings on <html> (the CSS reads these attributes)
  function applySettings() {
    root.setAttribute('data-theme', realTheme());
    root.setAttribute('data-palette', settings.palette);
    root.setAttribute('data-text', settings.text);
    root.setAttribute('data-motion', settings.motion);
    root.setAttribute('data-bg', settings.bg ? 'on' : 'off');
    root.setAttribute('data-density', settings.density);
    root.setAttribute('data-home', settings.home === 'triangles' ? 'triangles' : 'orbit');
    syncThemeButton();
    syncBarColor();
  }

  /* The color palettes (Réglages → Couleurs). The colors themselves are in
     css/style.css (:root[data-palette="..."]). Add a new one in both places. */
  BM.PALETTES = [
    { key: 'framboise', name: 'Framboise', sub: 'Rouge et magenta' },
    { key: 'ocean', name: 'Océan', sub: 'Bleu et turquoise' },
    { key: 'lavande', name: 'Lavande', sub: 'Violet et rose' },
    { key: 'menthe', name: 'Menthe', sub: 'Vert et cyan' },
    { key: 'soleil', name: 'Coucher de soleil', sub: 'Orange et rose' },
    { key: 'minuit', name: 'Minuit', sub: 'Bleu nuit et violet' },
    { key: 'mono', name: 'Noir et blanc', sub: 'Sans couleur, très sobre' }
  ];

  BM.settings = {
    get: function (key) { return settings[key]; },
    all: function () { return Object.assign({}, settings); },
    defaults: DEFAULTS,
    set: function (key, value) {
      settings[key] = value;
      store.set(SETTINGS_KEY, JSON.stringify(settings));
      if (key === 'theme') store.set('bm-theme', realTheme());
      applySettings();
    },
    reset: function () {
      settings = Object.assign({}, DEFAULTS);
      store.remove(SETTINGS_KEY);
      applySettings();
    }
  };

  if (systemLight && systemLight.addEventListener) {
    systemLight.addEventListener('change', function () { if (settings.theme === 'auto') applySettings(); });
  }


  /* ---------- 3. THEME BUTTON ---------- */
  var themeButtons = document.querySelectorAll('[data-theme-toggle]');
  var themeColorMeta = document.querySelector('meta[name="theme-color"]');

  function syncThemeButton() {
    var light = realTheme() === 'light';
    themeButtons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(light));
      b.setAttribute('aria-label', light ? 'Passer en mode sombre' : 'Passer en mode clair');
    });
    if (themeColorMeta) themeColorMeta.setAttribute('content', light ? '#fff6f9' : '#12070d');
  }

  function toggleTheme() {
    BM.vt(function () { BM.settings.set('theme', realTheme() === 'light' ? 'dark' : 'light'); });
  }

  /* SMOOTH CHANGES: BM.vt(fn) runs fn inside a "View Transition": the browser
     takes a picture of the page, runs fn (which redraws things), then blends
     the old picture into the new page. No more jumps.
     Browsers without View Transitions (or animations off) just run fn. */
  /* MORPH: when she opens a card, the card "grows" into what opens
     (same name "bm-morph" on the card before, and on the new header after). */
  var MORPH_FROM = '.gcard, .rev-branch, .fiche-card, .up-card';
  var MORPH_TO = '.gview-head, .fiche-head, .rev-panel';
  var lastCard = null;
  document.addEventListener('pointerdown', function (e) {
    lastCard = e.target.closest ? e.target.closest(MORPH_FROM) : null;
  }, true);

  BM.vt = function (fn) {
    if (!document.startViewTransition || !motionOn() || document.querySelector('dialog[open]')) {
      fn();
      return;
    }
    var source = lastCard && document.contains(lastCard) ? lastCard : null;
    var target = null;
    lastCard = null;
    if (source) source.style.viewTransitionName = 'bm-morph';
    var t = document.startViewTransition(function () {
      if (source) source.style.viewTransitionName = '';   // never 2 elements with the same name
      fn();
      if (!source) return;
      target = Array.prototype.find.call(document.querySelectorAll(MORPH_TO), function (el) {
        return el.getClientRects().length > 0;             // the first one that is on screen
      }) || null;
      if (target) target.style.viewTransitionName = 'bm-morph';
    });
    t.finished.then(function () {
      if (source) source.style.viewTransitionName = '';
      if (target) target.style.viewTransitionName = '';
    }, function () {
      if (source) source.style.viewTransitionName = '';
      if (target) target.style.viewTransitionName = '';
    });
    // Two quick clicks: the browser skips the first animation (the change still
    // happens). That's normal, so we ignore its "skipped" message.
    var ignore = function () {};
    t.ready.catch(ignore);
    t.finished.catch(ignore);
    t.updateCallbackDone.catch(ignore);
  };

  themeButtons.forEach(function (b) { b.addEventListener('click', toggleTheme); });
  applySettings();


  /* ---------- 3b. AUTOMATIC COPIES ----------
     Once a day (the first time she opens the site that day), we keep a copy of
     her branches, grades, tests, timer sessions and goals in "bm-snapshots".
     The 7 last days are kept. Réglages → Données → "Copies automatiques" can
     bring one back (after a mistake). Photos and drawings are not in it. */
  var SNAP_KEYS = ['bm-data', 'bm-timer', 'bm-grade-goals', 'bm-vocab'];
  BM.snapshots = {
    list: function () {
      try { return JSON.parse(store.get('bm-snapshots')) || []; } catch (e) { return []; }
    },
    save: function (list) {
      // If the browser is full, drop the oldest copies until it fits
      while (list.length) {
        try { localStorage.setItem('bm-snapshots', JSON.stringify(list)); return true; } catch (e) { list.pop(); }
      }
      return false;
    }
  };
  (function takeDailyCopy() {
    var d = new Date();
    var day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var keys = {};
    SNAP_KEYS.forEach(function (k) { var v = store.get(k); if (v !== null && v !== undefined) keys[k] = v; });
    if (!keys['bm-data']) return;                       // nothing to keep yet
    var list = BM.snapshots.list();
    if (list[0] && list[0].day === day) return;         // already done today
    if (list[0] && JSON.stringify(list[0].keys) === JSON.stringify(keys)) return;   // nothing changed
    list.unshift({ day: day, savedAt: Date.now(), keys: keys });
    BM.snapshots.save(list.slice(0, 7));
  })();


  /* ---------- 4. TOAST ---------- */
  var toastEl = document.querySelector('[data-toast]');
  var toastTimer = 0;

  /* BM.toast(message) = a small message for 2.8 s.
     BM.toast(message, { action: 'Annuler', onAction, onClose, duration })
       = the message has a BUTTON (for example "Annuler" after a delete):
         onAction() runs when she clicks it (or presses Ctrl+Z),
         onClose(undone) runs when the message goes away (undone = true if she clicked).
       Used to delete things for real only at the end (photos, notes), so "Annuler"
       can bring everything back. */
  var toastAction = null;

  function hideToast() {
    if (toastEl) toastEl.classList.remove('is-visible');
  }

  // The message with a button is over: tell its owner (clicked or not)
  function finishToast(undone) {
    var a = toastAction;
    toastAction = null;
    if (toastEl) toastEl.classList.remove('has-action');
    if (a && a.onClose) a.onClose(undone);
  }

  BM.toast = function (message, opts) {
    if (!toastEl) return;
    opts = opts || {};
    finishToast(false);                  // an older message with a button ends now
    toastLeft = 0;
    toastEl.classList.remove('is-paused');
    toastEl.textContent = '';
    var text = document.createElement('span');
    text.textContent = message;
    toastEl.appendChild(text);
    var duration = opts.duration || (opts.action ? 8000 : 2800);
    if (opts.action) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast__action';
      // A small "go back" arrow before the word
      btn.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
      btn.appendChild(document.createTextNode(opts.action));
      toastAction = { onAction: opts.onAction, onClose: opts.onClose };
      toastEl.classList.add('has-action');
      btn.addEventListener('click', BM.toastAction);
      toastEl.appendChild(btn);
      // A thin bar that shrinks: the time left to click "Annuler"
      var bar = document.createElement('span');
      bar.className = 'toast__bar';
      bar.style.animationDuration = duration + 'ms';
      toastEl.appendChild(bar);
    }
    toastEl.classList.add('is-visible');
    startToastTimer(duration);
  };

  // The timer of the message. Under the mouse (or keyboard focus) it waits,
  // so she has all the time she needs to click "Annuler".
  var toastEnd = 0;
  var toastLeft = 0;
  function startToastTimer(ms) {
    clearTimeout(toastTimer);
    toastEnd = Date.now() + ms;
    toastTimer = setTimeout(function () {
      finishToast(false);
      hideToast();
    }, ms);
  }
  function pauseToast() {
    if (!toastAction || toastLeft) return;
    toastLeft = Math.max(800, toastEnd - Date.now());
    clearTimeout(toastTimer);
    toastEl.classList.add('is-paused');
  }
  function resumeToast() {
    if (!toastLeft) return;
    var ms = toastLeft;
    toastLeft = 0;
    toastEl.classList.remove('is-paused');
    if (toastAction) startToastTimer(ms);
  }
  if (toastEl) {
    toastEl.addEventListener('mouseenter', pauseToast);
    toastEl.addEventListener('mouseleave', resumeToast);
    toastEl.addEventListener('focusin', pauseToast);
    toastEl.addEventListener('focusout', resumeToast);
  }

  // Click on the button of the message (or Ctrl+Z while it is shown)
  BM.toastAction = function () {
    var a = toastAction;
    if (!a) return false;
    toastAction = null;
    clearTimeout(toastTimer);
    toastEl.classList.remove('has-action');
    hideToast();
    if (a.onAction) a.onAction();
    if (a.onClose) a.onClose(true);
    return true;
  };

  // Leaving the page: what was waiting is done now (e.g. deleting photos)
  window.addEventListener('pagehide', function () { finishToast(false); });


  /* ---------- 5. "COMING SOON" LINKS ----------
     Links with data-soon point to pages that don't exist yet. */
  document.addEventListener('click', function (event) {
    var link = event.target.closest('[data-soon]');
    if (!link) return;
    event.preventDefault();
    var name = link.getAttribute('data-name') || 'Cette section';
    BM.toast('« ' + name + ' » arrive bientôt !');
  });


  /* ---------- 6. MENU: SLIDING HIGHLIGHT ----------
     One rounded box moves (with an animation) to the section under
     the mouse, then back to the active section when the mouse leaves. */
  var nav = document.querySelector('.nav');
  var indicator = document.querySelector('.nav__indicator');
  var activeLink = document.querySelector('.nav__link.is-active');

  // The settings page has no section: light up "Réglages" instead
  if (/reglages\.html$/.test(location.pathname)) {
    var settingsLink = document.querySelector('[data-settings-link]');
    if (settingsLink) settingsLink.classList.add('is-active');
  }

  function moveIndicator(link) {
    if (!indicator || !nav) return;
    if (!link) { indicator.classList.remove('is-on'); return; }
    var navBox = nav.getBoundingClientRect();
    var box = link.getBoundingClientRect();
    indicator.style.setProperty('--y', (box.top - navBox.top) + 'px');
    indicator.style.height = box.height + 'px';
    indicator.classList.add('is-on');
  }

  if (nav && indicator) {
    // First placement without animation
    indicator.style.transition = 'none';
    moveIndicator(activeLink);
    requestAnimationFrame(function () { indicator.style.transition = ''; });
    nav.addEventListener('mouseover', function (e) {
      var link = e.target.closest('.nav__link');
      if (link) moveIndicator(link);
    });
    nav.addEventListener('mouseleave', function () { moveIndicator(activeLink); });
    window.addEventListener('resize', function () { moveIndicator(activeLink); });
    // The menu changed size (font loaded, iPad turned, text size): put it back on its link
    if ('ResizeObserver' in window) new ResizeObserver(function () { moveIndicator(activeLink); }).observe(nav);
  }


  /* ---------- 7. SEARCH WINDOW ----------
     Opens with Ctrl K (Cmd K on Mac), "/" or the "Rechercher" buttons.
     It lists pages, quick actions, her branches and her tests.
     Type to filter; ↑ ↓ to move; Enter to open; Escape to close. */
  var esc = function (text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var ico = function (name) { return '<svg class="ic" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; };
  // "Français" → "francais" (search ignores capitals and accents)
  var norm = function (text) {
    return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  };

  var searchEl = null;
  var results = [];
  var selected = 0;

  function buildEntries() {
    var entries = [
      { group: 'Pages', title: 'Accueil', sub: 'La page de départ', icon: 'sparkle', href: 'index.html' },
      { group: 'Pages', title: 'Examens et moyennes', sub: 'Tes branches et tes notes', icon: 'chart', href: 'notes.html' },
      { group: 'Pages', title: 'Révision', sub: 'Tes tests, tes notes et tes photos', icon: 'book', href: 'revision.html' },
      { group: 'Pages', title: 'Mes notes', sub: 'Tes brouillons et tes notes de cours', icon: 'book', href: 'revision.html#notes' },
      { group: 'Actions', title: 'Prendre une note', sub: 'Mes notes · brouillon, à classer plus tard', icon: 'plus', href: 'revision.html#nouvelle-note' },
      { group: 'Pages', title: 'Minuteurs', sub: 'Lance une session de révision', icon: 'timer', href: 'minuteurs.html' },
      { group: 'Pages', title: 'Agenda', sub: 'Tes tests, devoirs et rendez-vous', icon: 'calendar', href: 'agenda.html#tests' },
      { group: 'Pages', title: 'Devoirs', sub: 'Agenda · ce que tu dois faire, à cocher', icon: 'calendar', href: 'agenda.html#devoirs' },
      { group: 'Pages', title: 'Autres : rendez-vous, tâches', sub: 'Agenda · sport, musique, famille…', icon: 'calendar', href: 'agenda.html#autres' },
      { group: 'Pages', title: 'Réglages', sub: 'Couleurs, thème, texte, données…', icon: 'gear', href: 'reglages.html' },
      { group: 'Actions', title: 'Ajouter une note', sub: 'Examens et moyennes', icon: 'plus', href: 'notes.html#nouvelle-note' },
      { group: 'Actions', title: 'Ajouter un test', sub: 'Agenda', icon: 'plus', href: 'agenda.html#nouveau-' },
      { group: 'Actions', title: 'Ajouter un devoir', sub: 'Agenda · Devoirs', icon: 'plus', href: 'agenda.html#nouveau-devoir' },
      { group: 'Actions', title: 'Ajouter un rendez-vous ou une tâche', sub: 'Agenda · Autres', icon: 'plus', href: 'agenda.html#nouvelle-tache' },
      { group: 'Actions', title: 'Ajouter une branche', sub: 'Examens et moyennes', icon: 'plus', href: 'notes.html#nouvelle-branche' },
      { group: 'Actions', title: 'Changer de thème (clair / sombre)', sub: 'Touche T', icon: 'sparkle', run: toggleTheme },
      { group: 'Actions', title: 'Sauvegarder mes données', sub: 'Télécharger un fichier de sauvegarde', icon: 'gear', href: 'reglages.html#donnees' },
      { group: 'Actions', title: 'Revenir à une copie d’hier', sub: 'Copies automatiques (7 jours)', icon: 'gear', href: 'reglages.html#donnees' },
      { group: 'Actions', title: 'Vérifier et réparer mes données', sub: 'Dépannage', icon: 'gear', href: 'reglages.html#depannage' },
      { group: 'Actions', title: 'Mode léger (site lent)', sub: 'Sans animations ni fond qui bouge', icon: 'sparkle', run: function () {
        BM.settings.set('motion', 'reduced');
        BM.settings.set('bg', false);
        BM.toast('Mode léger activé.');
      } },
      { group: 'Actions', title: 'Accueil : Orbite / Triangles', sub: 'Changer la page d’accueil', icon: 'sparkle', run: function () {
        BM.settings.set('home', BM.settings.get('home') === 'triangles' ? 'orbit' : 'triangles');
        if (document.querySelector('[data-orbit]')) location.reload();
      } }
    ].concat(BM.PALETTES.map(function (p) {
      // One action per palette: "Couleurs : Menthe"
      return { group: 'Actions', title: 'Couleurs : ' + p.name, sub: p.sub, icon: 'sparkle', run: function () { BM.settings.set('palette', p.key); } };
    }));
    // Her branches and tests (read straight from the saved data)
    var data = {};
    try { data = JSON.parse(store.get('bm-data')) || {}; } catch (e) { data = {}; }
    var branches = Array.isArray(data.branches) ? data.branches : [];
    var byId = {};
    branches.forEach(function (b) {
      byId[b.id] = b;
      entries.push({ group: 'Branches', title: b.name, sub: 'Examens et moyennes', letter: b.name.charAt(0).toUpperCase(), hue: b.hue, href: 'notes.html#branche-' + b.id });
      entries.push({ group: 'Branches', title: 'Réviser ' + b.name, sub: 'Révision', letter: b.name.charAt(0).toUpperCase(), hue: b.hue, href: 'revision.html#branche-' + b.id });
    });
    (Array.isArray(data.tests) ? data.tests : []).slice().sort(function (a, b) { return (a.date || '').localeCompare(b.date || ''); })
      .forEach(function (t) {
        var b = byId[t.branchId];
        if (!b) return;
        var d = t.date ? new Date(t.date + 'T00:00').toLocaleDateString('fr-CH', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
        entries.push({
          group: 'Tests', title: t.title, sub: b.name + (d ? ' · ' + d : ''), icon: 'flag', hue: b.hue,
          href: t.inRevision !== false ? 'revision.html#test-' + t.id : 'agenda.html#test-' + t.id
        });
      });
    // Her devoirs not done yet, and her autres (rendez-vous, tâches) to come
    var now = new Date();
    var todayKey = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
    var shortDay = function (key) {
      return key ? new Date(key + 'T00:00').toLocaleDateString('fr-CH', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
    };
    (Array.isArray(data.homework) ? data.homework : []).filter(function (h) { return !h.done; })
      .sort(function (a, b) { return (a.date || '').localeCompare(b.date || ''); })
      .forEach(function (h) {
        var b = byId[h.branchId];
        entries.push({
          group: 'Devoirs', title: h.title, sub: (b ? b.name + ' · ' : '') + 'pour le ' + shortDay(h.date), icon: 'calendar',
          hue: b ? b.hue : undefined, href: 'agenda.html#devoir-' + h.id
        });
      });
    (Array.isArray(data.tasks) ? data.tasks : []).filter(function (t) {
      return !t.done && ((t.repeat && t.repeat !== 'none') || (t.date || '') >= todayKey);
    }).forEach(function (t) {
      entries.push({
        group: 'Agenda', title: t.title, sub: (t.theme || 'Autre') + ' · ' + shortDay(t.date) + (t.time ? ' ' + t.time : ''),
        icon: 'calendar', href: 'agenda.html#tache-' + t.id
      });
    });
    return entries;
  }

  function renderResults(query) {
    var words = norm(query).split(/\s+/).filter(Boolean);
    var all = buildEntries();
    results = all.filter(function (e) {
      var hay = norm(e.title + ' ' + e.sub + ' ' + e.group);
      return words.every(function (w) { return hay.indexOf(w) !== -1; });
    });
    // Without a search: pages + actions + the next tests only
    if (!words.length) results = results.filter(function (e) { return e.group !== 'Branches'; }).slice(0, 16);
    selected = 0;
    var list = searchEl.querySelector('[data-search-list]');
    if (!results.length) {
      list.innerHTML = '<li class="search__empty">Rien trouvé. Essaie un autre mot.</li>';
      return;
    }
    var html = '';
    var lastGroup = '';
    results.forEach(function (e, i) {
      if (e.group !== lastGroup) {
        html += '<li class="search__group" role="presentation">' + e.group + '</li>';
        lastGroup = e.group;
      }
      html += '<li role="presentation"><button class="search__item" type="button" role="option" data-result="' + i + '" aria-selected="' + (i === 0) + '"' +
        (e.hue !== undefined ? ' style="--hue: ' + e.hue + '"' : '') + '>' +
        '<span class="search__icon">' + (e.letter ? esc(e.letter) : ico(e.icon)) + '</span>' +
        '<span class="search__text"><span class="search__title">' + esc(e.title) + '</span><span class="search__sub">' + esc(e.sub) + '</span></span>' +
        '<span class="search__go">' + (e.run ? 'Faire' : 'Ouvrir') + '</span></button></li>';
    });
    list.innerHTML = html;
  }

  function highlight(i) {
    var items = searchEl.querySelectorAll('[data-result]');
    if (!items.length) return;
    selected = (i + items.length) % items.length;
    items.forEach(function (it, k) { it.setAttribute('aria-selected', String(k === selected)); });
    items[selected].scrollIntoView({ block: 'nearest' });
  }

  function choose(i) {
    var e = results[i];
    if (!e) return;
    closeSearch();
    if (e.run) { e.run(); BM.toast('C’est fait !'); return; }
    var target = new URL(e.href, location.href);
    // Same page, other #address: the page reacts to the change by itself
    if (target.pathname === location.pathname && target.hash) location.hash = target.hash;
    else location.href = e.href;
  }

  function buildSearch() {
    searchEl = document.createElement('dialog');
    searchEl.className = 'search';
    searchEl.setAttribute('aria-label', 'Rechercher');
    searchEl.innerHTML =
      '<div class="search__bar">' + ico('search') +
      '<input class="search__input" type="search" placeholder="Chercher une page, une branche, un test…" aria-label="Rechercher" data-search-input autocomplete="off">' +
      '<kbd>Échap</kbd></div>' +
      '<ul class="search__list" role="listbox" data-search-list></ul>' +
      '<div class="search__foot"><span><kbd>↑</kbd> <kbd>↓</kbd> choisir</span><span><kbd>Entrée</kbd> ouvrir</span><span><kbd>Ctrl K</kbd> ou <kbd>/</kbd> ouvrir la recherche</span></div>';
    document.body.appendChild(searchEl);
    var input = searchEl.querySelector('[data-search-input]');
    input.addEventListener('input', function () { renderResults(input.value); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); highlight(selected + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(selected - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(selected); }
    });
    searchEl.addEventListener('click', function (e) {
      var item = e.target.closest('[data-result]');
      if (item) choose(Number(item.dataset.result));
      else if (e.target === searchEl) closeSearch();   // click on the dark background
    });
  }

  function openSearch() {
    if (!searchEl) buildSearch();
    if (searchEl.open) return;
    var input = searchEl.querySelector('[data-search-input]');
    input.value = '';
    renderResults('');
    if (typeof searchEl.showModal === 'function') searchEl.showModal(); else searchEl.setAttribute('open', '');
    input.focus();
  }

  function closeSearch() {
    if (!searchEl) return;
    if (typeof searchEl.close === 'function') searchEl.close(); else searchEl.removeAttribute('open');
  }

  BM.openSearch = openSearch;
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-open-search]')) openSearch();
  });


  /* ---------- 8. KEYBOARD SHORTCUTS ----------
     1–4 = open a section, T = theme, / or Ctrl K = search, comma = Réglages,
     ? = the list of shortcuts, Ctrl+Z right after a delete = "Annuler". */
  document.addEventListener('keydown', function (event) {
    // Ctrl+Z while "… supprimé · Annuler" is shown = bring it back
    if ((event.ctrlKey || event.metaKey) && (event.key || '').toLowerCase() === 'z' && !event.shiftKey && toastAction) {
      var typing = event.target && /^(input|textarea)$/i.test(event.target.tagName || '');
      if (!typing && BM.toastAction()) { event.preventDefault(); return; }
    }
    // Ctrl K / Cmd K works everywhere, even while typing
    if ((event.ctrlKey || event.metaKey) && (event.key || '').toLowerCase() === 'k') {
      event.preventDefault();
      openSearch();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target.isContentEditable) return;
    if (document.querySelector('dialog[open]')) return;   // a window is open

    if (/^[1-4]$/.test(event.key)) {
      var link = document.querySelector('.nav__link[data-key="' + event.key + '"]');
      if (link) link.click();
    } else if (event.key === 't' || event.key === 'T') {
      toggleTheme();
    } else if (event.key === '/') {
      event.preventDefault();
      openSearch();
    } else if (event.key === ',') {
      location.href = 'reglages.html';
    } else if (event.key === '?') {
      // The list of shortcuts (in Réglages)
      var keys = document.getElementById('raccourcis');
      if (keys) keys.scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'start' });
      else location.href = 'reglages.html#raccourcis';
    }
  });
  /* ---------- 8b. "RETOUR" / "SUIVANT" BUBBLE ----------
     A big button at the bottom left of every page, IN the menu (never on top of the page):
       ← Retour  = go back one step (the page or the view she saw before)
       →         = go forward again (only after she went back)
     It appears as soon as there is a step to go back to INSIDE the site.

     How we know where she is: every step gets a number ("depth") saved in
     history.state (1 = the first page she opened, 2 = the next one...).
     sessionStorage keeps the current number and the highest one, so after
     going back we know a "forward" step exists. */
  var navMem = { cur: 0, max: 0 };       // used when sessionStorage is not allowed
  var navStore = {
    get: function (k) {
      try { var v = sessionStorage.getItem(k); if (v !== null) return Number(v) || 0; } catch (e) { /* ignore */ }
      return navMem[k === 'bm-nav-cur' ? 'cur' : 'max'];
    },
    set: function (k, v) {
      navMem[k === 'bm-nav-cur' ? 'cur' : 'max'] = v;
      try { sessionStorage.setItem(k, String(v)); } catch (e) { /* ignore */ }
    }
  };
  var depthOf = function (st) { return st && typeof st.bmDepth === 'number' ? st.bmDepth : null; };
  var stampDepth = function (d) {
    try { history.replaceState(Object.assign({}, history.state || {}, { bmDepth: d }), ''); } catch (e) { /* ignore */ }
  };

  var navEl = document.createElement('nav');
  navEl.className = 'navpill';
  navEl.setAttribute('aria-label', 'Retour et suivant');
  navEl.innerHTML =
    '<button class="navpill__btn" type="button" data-nav-back title="Retour (Alt + ←)">' +
      '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></svg>' +
      '<span>Retour</span></button>' +
    '<button class="navpill__btn navpill__btn--fwd" type="button" data-nav-fwd aria-label="Suivant" title="Suivant (Alt + →)">' +
      '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>' +
    '</button>';
  document.body.appendChild(navEl);

  function updateNav() {
    var cur = navStore.get('bm-nav-cur');
    var max = navStore.get('bm-nav-max');
    var canBack = cur > 1;
    var canFwd = cur < max;
    navEl.classList.toggle('is-visible', canBack || canFwd);
    navEl.classList.toggle('can-back', canBack);
    navEl.classList.toggle('can-fwd', canFwd);
    navEl.querySelector('[data-nav-back]').disabled = !canBack;
    navEl.querySelector('[data-nav-fwd]').disabled = !canFwd;
    document.body.classList.toggle('has-navpill', canBack || canFwd);
    document.body.classList.toggle('has-navfwd', canBack && canFwd);   // 2 buttons: the menu keeps more room
  }
  function setStep(d, isNew) {
    navStore.set('bm-nav-cur', d);
    if (isNew) navStore.set('bm-nav-max', d);    // a NEW step erases the old "forward" ones
    updateNav();
  }

  // This page: a new step (link, address), or one we know (back, forward, reload)?
  var pageDepth = depthOf(history.state);
  if (pageDepth === null) {
    pageDepth = navStore.get('bm-nav-cur') + 1;
    // No memory at all (private window...): if she came from a page of the site, "Retour" still works
    if (pageDepth === 1 && document.referrer && document.referrer.indexOf(location.origin) === 0 && history.length > 1) pageDepth = 2;
    stampDepth(pageDepth);
    setStep(pageDepth, true);
  } else {
    setStep(pageDepth, false);
  }

  // Steps INSIDE a page (opening a branch, a test...): pages use history.pushState
  // replaceState (change the address without a new step) keeps the step number
  var nativeReplace = history.replaceState;
  history.replaceState = function (state, title, url) {
    var keep = depthOf(history.state);
    var next = Object.assign({}, state || {});
    if (keep !== null && depthOf(next) === null) next.bmDepth = keep;
    nativeReplace.call(history, next, title, url);
  };
  var nativePush = history.pushState;
  history.pushState = function (state, title, url) {
    var d = navStore.get('bm-nav-cur') + 1;
    nativePush.call(history, Object.assign({}, state || {}, { bmDepth: d }), title, url);
    setStep(d, true);
  };
  window.addEventListener('popstate', function (e) {
    var d = depthOf(e.state);
    if (d === null) {                     // a new "#address" (a link inside the page)
      d = navStore.get('bm-nav-cur') + 1;
      stampDepth(d);
      setStep(d, true);
    } else {
      setStep(d, false);
    }
  });

  navEl.addEventListener('click', function (e) {
    if (e.target.closest('[data-nav-back]')) history.back();
    else if (e.target.closest('[data-nav-fwd]')) history.forward();
  });
  // Back from the browser cache (iPhone / Safari): show the right buttons again
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    var d = depthOf(history.state);
    if (d !== null) setStep(d, false);
  });


  /* ---------- 9. EFFECTS ----------
     Only when animations are on (Réglages) and the device doesn't ask for less motion. */
  function motionOn() {
    return root.getAttribute('data-motion') !== 'reduced' &&
      !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* a) Titles: each word in its own <span class="w"> (they come in one by one).
        "Tes notes. Tes progrès." → the part after the first ". " gets the color gradient. */
  document.querySelectorAll('.page-title').forEach(function (title) {
    var text = title.textContent.trim();
    var cut = text.indexOf('. ');
    var first = cut > -1 ? text.slice(0, cut + 1) : text;
    var second = cut > -1 ? text.slice(cut + 2) : '';
    var i = 0;
    var words = function (part) {
      return part.split(/\s+/).filter(Boolean).map(function (w) {
        return '<span class="w" style="--i: ' + (i++) + '">' + esc(w) + '</span>';
      }).join(' ');
    };
    title.setAttribute('aria-label', text);   // screen readers read the whole sentence
    title.innerHTML = words(first) + (second ? ' <span class="grad">' + words(second) + '</span>' : '');
  });

  /* b) Blocks that are BELOW the screen wait (.reveal), then come in when she
        scrolls to them, one after the other in reading order. Blocks already
        on screen are never hidden (the page is complete at once). */
  var REVEAL = '.panel, .gcard, .gcard-add, .rev-branch, .fiche-card, .up-card, .test-card, .set-group, ' +
    '.today__card, .box, .b-heading, .b-text, .b-list, .b-steps, .toc, .gstat, .result, .stat, .goal-result, ' +
    '.wday, .doc, .timer, .grow, .session, .wbar, .chart__row, .sim-row, .set-row, .keys div, ' +
    '.empty, .empty-box, .locked, .note-text, .board, .fiche-head, .upcoming';
  var seen = new WeakSet();
  var revealObserver = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    // The ones that arrive together: top to bottom, left to right, 50 ms apart
    var batch = entries.filter(function (e) { return e.isIntersecting; })
      .sort(function (x, y) {
        return (x.boundingClientRect.top - y.boundingClientRect.top) || (x.boundingClientRect.left - y.boundingClientRect.left);
      });
    batch.forEach(function (entry, i) {
      var el = entry.target;
      el.style.setProperty('--d', Math.min(i * 0.05, 0.35) + 's');
      el.classList.add('is-in');
      revealObserver.unobserve(el);
      // Clean up after the animation, so hover effects work normally
      setTimeout(function () { el.classList.remove('reveal', 'is-in'); el.style.removeProperty('--d'); }, 1300);
    });
  }, { rootMargin: '0px 0px -5% 0px' }) : null;

  function scanReveal() {
    if (!revealObserver || !motionOn()) return;
    var limit = window.innerHeight;
    document.querySelectorAll(REVEAL).forEach(function (el) {
      if (seen.has(el)) return;
      var box = el.getBoundingClientRect();
      if (!box.height) return;                    // hidden for now: look again later
      seen.add(el);
      if (box.top < limit) return;                // already on screen: leave it
      if (el.parentElement && el.parentElement.closest('.reveal')) return;   // its parent already comes in
      el.classList.add('reveal');
      revealObserver.observe(el);
    });
  }

  // Pages draw blocks later (data, tabs that open): look again when they change
  var scanTimer = 0;
  if ('MutationObserver' in window && document.querySelector('.main')) {
    new MutationObserver(function () {
      clearTimeout(scanTimer);
      scanTimer = setTimeout(scanReveal, 60);
    }).observe(document.querySelector('.main'), { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  window.addEventListener('load', scanReveal);
  setTimeout(scanReveal, 50);
  // Safety: never leave anything invisible (for example before printing)
  window.addEventListener('beforeprint', function () {
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.remove('reveal', 'is-in'); });
  });

  /* c) 3D tilt: with a mouse, cards lean a little towards the pointer (max 5°). */
  var TILT = '.gcard, .rev-branch, .fiche-card, .up-card, .today__card, .pal, .stat, .gstat, .test-card';
  var tilted = null;
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (finePointer) {
    document.addEventListener('pointermove', function (e) {
      var card = motionOn() ? e.target.closest(TILT) : null;
      if (tilted && tilted !== card) { tilted.classList.remove('is-tilting'); tilted = null; }
      if (!card || card.classList.contains('reveal')) return;
      var box = card.getBoundingClientRect();
      var x = (e.clientX - box.left) / box.width - 0.5;    // -0.5 (left) … 0.5 (right)
      var y = (e.clientY - box.top) / box.height - 0.5;    // -0.5 (top) … 0.5 (bottom)
      card.style.setProperty('--ry', (x * 8).toFixed(2) + 'deg');
      card.style.setProperty('--rx', (-y * 8).toFixed(2) + 'deg');
      card.classList.add('is-tilting');
      tilted = card;
    });
    document.addEventListener('pointerleave', function () {
      if (tilted) { tilted.classList.remove('is-tilting'); tilted = null; }
    });
  }
  /* d) Windows close softly: we add .is-closing, wait 0.22 s, then really close.
        (We change the browser's own close() for every <dialog> of the site.) */
  if (window.HTMLDialogElement && HTMLDialogElement.prototype.close) {
    var nativeClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.close = function (value) {
      var dialog = this;
      if (!dialog.open || dialog.classList.contains('is-closing') || !motionOn()) {
        if (!dialog.classList.contains('is-closing')) nativeClose.call(dialog, value);
        return;
      }
      dialog.classList.add('is-closing');
      setTimeout(function () {
        dialog.classList.remove('is-closing');
        nativeClose.call(dialog, value);
      }, 220);
    };
  }
  /* e) SLIDING PILLS (like on iPhone): in every group of buttons (.seg, .tabs, .filters)
        a pill slides to the chosen button instead of the color jumping.
        The pill is a <span class="slider"> placed behind the buttons. */
  var PILL_GROUPS = '.seg, .tabs, .filters';

  function placePill(group) {
    var chosen = group.querySelector(':scope > [aria-checked="true"], :scope > [aria-selected="true"]');
    var pill = group.querySelector(':scope > .slider');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'slider';
      pill.setAttribute('aria-hidden', 'true');
      pill.dataset.fresh = '1';
      group.appendChild(pill);
      group.classList.add('has-slider');
      if (pillSizes) pillSizes.observe(group);
    }
    if (!chosen || !chosen.offsetWidth) { pill.style.opacity = '0'; return; }
    // A new pill goes straight to its place (no slide the first time)
    if (pill.dataset.fresh) pill.style.transition = 'none';
    pill.style.opacity = '1';
    pill.style.width = chosen.offsetWidth + 'px';
    pill.style.height = chosen.offsetHeight + 'px';
    pill.style.transform = 'translate(' + chosen.offsetLeft + 'px, ' + chosen.offsetTop + 'px)';
    if (pill.dataset.fresh) {
      delete pill.dataset.fresh;
      pill.offsetWidth;                // apply now, then turn the animation back on
      pill.style.transition = '';
    }
  }

  // A group changed size (iPad turned, menu opened, bigger text): its pill follows
  var pillSizes = 'ResizeObserver' in window ? new ResizeObserver(function (list) {
    list.forEach(function (e) { placePill(e.target); });
  }) : null;

  var pillFrame = 0;
  function placeAllPills() {
    cancelAnimationFrame(pillFrame);
    pillFrame = requestAnimationFrame(function () {
      document.querySelectorAll(PILL_GROUPS).forEach(placePill);
    });
  }

  if ('MutationObserver' in window) {
    new MutationObserver(placeAllPills).observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['aria-checked', 'aria-selected', 'hidden']
    });
  }
  window.addEventListener('resize', placeAllPills);
  window.addEventListener('load', placeAllPills);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeAllPills);
  placeAllPills();
  /* f) PRESS ANIMATION (Apple style): when she presses a button or a card it
        sinks a little (.is-pressed); when she lets go it springs back with a
        small bounce (.was-pressed). Works with finger, mouse and keyboard. */
  var PRESSABLE = 'button, a, summary, [role="tab"], [role="radio"], label.bpick, label.swatch, ' +
    '.gcard, .rev-branch, .fiche-card, .up-card, .today__card, .test-card, .chip-test, .day, .pal, .shard__face';
  var pressed = null;
  var pressedAt = 0;

  function release() {
    var el = pressed;
    if (!el) return;
    pressed = null;
    // Even a very quick tap shows the press for at least 0.12 s
    var wait = Math.max(0, 120 - (Date.now() - pressedAt));
    setTimeout(function () {
      el.classList.remove('is-pressed');
      el.classList.add('was-pressed');
      setTimeout(function () { el.classList.remove('was-pressed'); }, 600);
    }, wait);
  }

  document.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || !motionOn()) return;
    var el = e.target.closest(PRESSABLE);
    if (!el || el.disabled || el.closest('.board__paper')) return;
    // Home triangles: the floating part must keep floating, so the BODY sinks
    if (el.classList.contains('shard__face')) el = el.closest('.shard__body') || el;
    release();
    pressed = el;
    pressedAt = Date.now();
    el.classList.remove('was-pressed');
    el.classList.add('is-pressed');
  });
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);

  // Keyboard: Enter or Space on a focused button = a short press
  document.addEventListener('keydown', function (e) {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat || !motionOn()) return;
    var el = document.activeElement && document.activeElement.closest ? document.activeElement.closest(PRESSABLE) : null;
    if (!el || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    if (el.classList.contains('shard__face')) el = el.closest('.shard__body') || el;
    pressed = el;
    pressedAt = Date.now();
    el.classList.add('is-pressed');
    setTimeout(release, 10);
  });


  /* ---------- 10. THE INSTALLED APP (home screen) ----------
     (owner asked: "make it an app, still updated automatically")
     - sw.js (the service worker) keeps a copy of the site on the device:
       it works without Internet, and always takes the newest version first
       when there is Internet. Only on the real site (GitHub Pages) and the
       local preview, never inside the claude.ai preview.
     - Réglages → Application: how to install (iPad / iPhone: Safari →
       Partager → « Sur l'écran d'accueil »), or an "Installer" button where
       the browser allows it (Android, Chrome on a computer).
     - iPad / iPhone in Safari, home page: one small tip, only once.
     - NEW VERSION ONLINE while the site is open: it reloads by itself (see the end).
     - In the app: back after 30 min or more → the page reloads by itself
       (the newest version, like a fresh start), unless she is busy. */
  var realSite = /github\.io$/.test(location.hostname) || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  var isApp = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  var isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var installEvent = null;
  document.documentElement.classList.toggle('is-app', isApp);

  if (realSite && 'serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* not available: the site works without */ });
    });
  }

  // Android / Chrome: the browser offers to install; we keep it for the "Installer" button
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installEvent = e;
    renderInstall();
  });
  window.addEventListener('appinstalled', function () {
    installEvent = null;
    if (BM.toast) BM.toast('Brig Maëlle est installée ! Ouvre-la depuis son icône.');
    renderInstall();
  });

  function renderInstall() {
    var status = document.querySelector('[data-app-status]');
    if (!status) return;
    var hint = document.querySelector('[data-app-hint]');
    var steps = document.querySelector('[data-app-steps]');
    var btn = document.querySelector('[data-app-install]');
    status.textContent = isApp ? 'Installée' : '';
    status.classList.toggle('is-ok', isApp);
    if (isApp) {
      hint.textContent = 'Tu utilises l’app. Elle se met à jour toute seule et marche aussi sans internet.';
      steps.hidden = true;
      btn.hidden = true;
    } else if (installEvent) {
      hint.textContent = 'Un seul appui : l’app arrive sur ton écran d’accueil. Tout reste synchronisé avec ton compte.';
      steps.hidden = true;
      btn.hidden = false;
    } else if (!isApple) {
      hint.textContent = 'Sur Android ou un ordinateur avec Chrome : menu ⋮ → « Installer l’application » (ou « Ajouter à l’écran d’accueil »). Sur iPad / iPhone :';
      steps.hidden = false;
      btn.hidden = true;
    }
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-app-install]') || !installEvent) return;
    installEvent.prompt();
    installEvent.userChoice.then(function () { installEvent = null; renderInstall(); });
  });
  renderInstall();

  // iPad / iPhone in Safari (not the app yet): one tip on the home page, once
  if (realSite && isApple && !isApp && document.querySelector('[data-home-root], .stage, .shards') !== null) {
    var tipSeen = false;
    try { tipSeen = !!localStorage.getItem('bm-install-tip'); } catch (e) { tipSeen = true; }
    if (!tipSeen) {
      setTimeout(function () {
        try { localStorage.setItem('bm-install-tip', '1'); } catch (e) { /* ignore */ }
        if (BM.toast) {
          BM.toast('Astuce : installe Brig Maëlle comme une app (Partager → « Sur l’écran d’accueil »).', {
            action: 'Comment ?',
            onAction: function () { location.href = 'reglages.html#application'; },
            duration: 9000
          });
        }
      }, 3500);
    }
  }

  // The app comes back after a long time: start fresh with the newest version (if she is not busy)
  if (isApp) {
    var hiddenAt = 0;
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (!hiddenAt || Date.now() - hiddenAt < 30 * 60 * 1000) return;
      var busy = document.querySelector('dialog[open]') || document.body.classList.contains('board-open') ||
        /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
      if (!busy && navigator.onLine !== false) location.reload();
    });
  }

  /* NEW VERSION ONLINE (Maëlle kept the page open while Liam added a revision: she still saw
     "Liam prépare ta révision"). We ask GitHub for the date of this page (HEAD = only the
     headers, a few bytes). The first answer, just after opening, is the version on screen; a
     newer one later → soft reload, when she is not busy.
     Asked when she comes back to the site, and every 3 minutes. */
  if (/github\.io$/.test(location.hostname) && window.fetch) {
    var pageDate = 0;             // when the version on screen was put online
    var lastCheck = 0;
    var updating = false;
    var checkVersion = function () {
      if (updating || document.visibilityState !== 'visible' || navigator.onLine === false || Date.now() - lastCheck < 20000) return;
      lastCheck = Date.now();
      fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }).then(function (res) {
        var online = Date.parse(res.headers.get('last-modified') || '');
        if (!res.ok || !online) return;
        if (!pageDate) { pageDate = online; return; }
        if (online <= pageDate) return;
        // Only one reload for each version (never a loop, even if an old copy comes back)
        try {
          if (sessionStorage.getItem('bm-updated-to') === String(online)) return;
        } catch (e) { return; }
        updating = true;
        reloadWhenFree(online);
      }).catch(function () { /* no Internet: next time */ });
    };
    var reloadWhenFree = function (online) {
      var el = document.activeElement || {};
      var busy = document.querySelector('dialog[open]') || document.body.classList.contains('board-open') ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '') || el.isContentEditable || window.__bmBoardBusy || toastAction;
      if (busy || document.visibilityState !== 'visible') { setTimeout(function () { reloadWhenFree(online); }, 3000); return; }
      try { sessionStorage.setItem('bm-updated-to', String(online)); } catch (e) { return; }
      if (BM.toast) BM.toast('Nouvelle version du site : mise à jour…');
      setTimeout(function () { location.reload(); }, 900);
    };
    checkVersion();
    setInterval(checkVersion, 3 * 60 * 1000);
    document.addEventListener('visibilitychange', checkVersion);
  }
})();
