/* =============================================================
   BRIG MAËLLE · shared JavaScript (every page uses this file)
   1. Safe storage (localStorage that never crashes)
   2. Theme: dark / light, saved in the browser
   3. Toast: small pop-up messages
   4. "Coming soon" links
   5. Keyboard shortcuts (1–4, T)
   ============================================================= */
(function () {
  'use strict';

  var root = document.documentElement;

  /* ---------- 1. SAFE STORAGE ----------
     localStorage can crash (private mode, blocked cookies...),
     so every read and write is wrapped in try/catch. */
  var store = {
    get: function (key) {
      try { return window.localStorage.getItem(key); } catch (e) { return null; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    }
  };

  // One shared object, so page scripts (like home.js) can use these tools
  var BM = (window.BM = window.BM || {});
  BM.store = store;


  /* ---------- 2. THEME ---------- */
  var THEME_KEY = 'bm-theme';
  var themeButton = document.querySelector('[data-theme-toggle]');
  var themeColorMeta = document.querySelector('meta[name="theme-color"]');

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    if (themeButton) {
      themeButton.setAttribute('aria-pressed', String(theme === 'light'));
      themeButton.setAttribute('aria-label', theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre');
    }
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', theme === 'light' ? '#fff5f7' : '#160a13');
    }
  }

  function toggleTheme() {
    var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    store.set(THEME_KEY, next);
    applyTheme(next);
  }

  // Sync the button with the theme chosen in <head>
  applyTheme(store.get(THEME_KEY) === 'light' ? 'light' : 'dark');
  if (themeButton) themeButton.addEventListener('click', toggleTheme);


  /* ---------- 3. TOAST ---------- */
  var toastEl = document.querySelector('[data-toast]');
  var toastTimer = 0;

  BM.toast = function (message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-visible'); }, 2800);
  };


  /* ---------- 4. "COMING SOON" LINKS ----------
     Links with data-soon point to pages that don't exist yet.
     Instead of a broken page, show a friendly message. */
  document.addEventListener('click', function (event) {
    var link = event.target.closest('[data-soon]');
    if (!link) return;
    event.preventDefault();
    var name = link.getAttribute('data-name') || 'Cette section';
    BM.toast('« ' + name + ' » arrive bientôt !');
  });


  /* ---------- 5. KEYBOARD SHORTCUTS ----------
     1 to 4 = open a section (same numbers as the menu), T = theme. */
  document.addEventListener('keydown', function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;   // don't steal typing

    if (/^[1-4]$/.test(event.key)) {
      var link = document.querySelector('.nav__link[data-key="' + event.key + '"]');
      if (link) link.click();
    } else if (event.key === 't' || event.key === 'T') {
      toggleTheme();
    }
  });
})();
