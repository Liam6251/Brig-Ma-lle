/* =============================================================
   BRIG MAËLLE · home page script
   1. Greeting ("Bonjour, Maëlle"), date and school year
   2. "Aujourd'hui": next test, general average, time studied today
   3. Logo link (this page): a small message instead of reloading
   ============================================================= */
(function () {
  'use strict';

  var BM = window.BM || {};
  var now = new Date();

  /* ---------- 1. GREETING, DATE, SCHOOL YEAR ---------- */
  var greetingEl = document.querySelector('[data-greeting]');
  if (greetingEl) {
    var hour = now.getHours();
    var hello = hour < 5 ? 'Bonne nuit' : hour < 18 ? 'Bonjour' : 'Bonsoir';
    // Her first name comes from Réglages → Profil
    var name = BM.settings ? BM.settings.get('name') : '';
    greetingEl.textContent = name ? hello + ', ' + name : hello;
  }

  var dateEl = document.querySelector('[data-today]');
  if (dateEl) {
    // Example: "dimanche 29 novembre"
    dateEl.textContent = now.toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  // The school year starts at the end of summer: from August, show "this year–next year"
  var yearEl = document.querySelector('[data-school-year]');
  if (yearEl) {
    var startYear = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
    yearEl.textContent = startYear + '–' + (startYear + 1);
  }


  /* ---------- 2. "AUJOURD'HUI" ---------- */
  var box = document.querySelector('[data-today-box]');
  var D = BM.data;
  if (box && D && (!BM.settings || BM.settings.get('summary') !== false)) {
    box.hidden = false;
    var data = D.load();
    var $ = function (sel) { return document.querySelector(sel); };
    var findBranch = function (id) { return data.branches.find(function (b) { return b.id === id; }); };

    // a) Next test (today or later)
    var today = D.dayKey(now);
    var next = data.tests
      .filter(function (t) { return t.date >= today && findBranch(t.branchId); })
      .sort(function (a, b) { return a.date.localeCompare(b.date); })[0];
    if (next) {
      var branch = findBranch(next.branchId);
      var rel = D.relativeDay(D.parseDay(next.date));
      var card = $('[data-today-test]');
      card.href = next.inRevision !== false ? 'revision.html#test-' + next.id : 'agenda.html#test-' + next.id;
      card.style.setProperty('--hue', branch.hue);
      $('[data-today-test-title]').textContent = next.title;
      $('[data-today-test-meta]').textContent = branch.name;
      var when = $('[data-today-test-when]');
      when.hidden = false;
      when.textContent = rel.text;
      when.classList.toggle('is-soon', rel.days <= 3);
    }

    // b) General average of the current semester (start of semester 2 from Réglages)
    var month = now.getMonth() + 1;
    var s2 = (BM.settings && Number(BM.settings.get('s2Month'))) || 2;
    var period = month >= s2 && month < 8 ? 's2' : 's1';
    var avg = D.generalAverage(data, period);
    if (avg !== null) {
      $('[data-today-avg]').textContent = D.format(avg);
      $('[data-today-avg]').classList.toggle('is-low', avg < 4);
      $('[data-today-avg-meta]').textContent = 'Semestre ' + period.slice(1) + ' · bulletin ' +
        (Math.round(avg * 2) / 2).toFixed(1).replace('.', ',');
    }

    // c) Minutes studied today (Minuteurs) and the daily goal
    var timer = {};
    try { timer = JSON.parse(localStorage.getItem('bm-timer')) || {}; } catch (e) { timer = {}; }
    var start = new Date(now); start.setHours(0, 0, 0, 0);
    var minutes = (timer.sessions || [])
      .filter(function (s) { return s.start >= start.getTime(); })
      .reduce(function (sum, s) { return sum + s.minutes; }, 0);
    var goal = Number(timer.goal) || 60;
    $('[data-today-time]').textContent = minutes + ' min sur ' + goal;
    $('[data-today-bar]').style.width = Math.min(100, (minutes / goal) * 100).toFixed(1) + '%';
  }


  /* ---------- 3. LOGO LINK ---------- */
  var homeLinks = document.querySelectorAll('a[aria-current="page"]');
  homeLinks.forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault();
      if (BM.toast) BM.toast('Tu es déjà sur l’accueil.');
    });
  });
})();
