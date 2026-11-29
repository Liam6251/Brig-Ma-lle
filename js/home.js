/* =============================================================
   BRIG MAËLLE · home page script
   1. Greeting, date and school year in the top bar
   2. Triangle 1 (this page): show a small message instead of reloading
   ============================================================= */
(function () {
  'use strict';

  /* ---------- 1. GREETING, DATE, SCHOOL YEAR ---------- */
  var now = new Date();

  var greetingEl = document.querySelector('[data-greeting]');
  if (greetingEl) {
    var hour = now.getHours();
    greetingEl.textContent = hour < 5 ? 'Bonne nuit' : hour < 18 ? 'Bonjour' : 'Bonsoir';
  }

  var dateEl = document.querySelector('[data-today]');
  if (dateEl) {
    // Example: "dimanche 29 novembre"
    dateEl.textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  // The school year starts at the end of summer: from August, show "this year–next year"
  var yearEl = document.querySelector('[data-school-year]');
  if (yearEl) {
    var startYear = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
    yearEl.textContent = startYear + '–' + (startYear + 1);
  }


  /* ---------- 2. TRIANGLE 1 ---------- */
  var homeLinks = document.querySelectorAll('a[aria-current="page"]');
  homeLinks.forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault();
      if (window.BM && window.BM.toast) window.BM.toast('Tu es déjà sur l’accueil.');
    });
  });
})();
