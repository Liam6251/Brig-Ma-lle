/* =============================================================
   BRIG MAËLLE · home page script
   1. Greeting ("Bonjour, Maëlle"), date and school year
   2. "Aujourd'hui": next test, general average, time studied today
   3. 3D tilt of the triangles (mouse only)
   4. Logo link (this page): a small message instead of reloading
   5. THE ORBIT: live info on the spheres + the motion (turn, drag, hover)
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
        (Math.round((avg + 1e-9) * 10) / 10).toFixed(1).replace('.', ',');   // bulletin = rounded to the tenth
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


  /* ---------- 3. 3D TILT OF THE TRIANGLES ----------
     With a mouse, the triangle under the pointer leans towards it (max 12°).
     The text floats in front (translateZ in home.css), so you see the depth.
     Off on touch screens and when animations are reduced. */
  var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var calm = function () {
    return document.documentElement.getAttribute('data-motion') === 'reduced' ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  if (fine) {
    document.querySelectorAll('.shard__face').forEach(function (face) {
      face.addEventListener('pointermove', function (e) {
        if (calm()) return;
        // Measure the BODY (it does not tilt, so the numbers stay stable)
        var box = face.parentElement.getBoundingClientRect();
        var x = (e.clientX - box.left) / box.width - 0.5;   // -0.5 (left) … 0.5 (right)
        var y = (e.clientY - box.top) / box.height - 0.5;   // -0.5 (top) … 0.5 (bottom)
        face.style.setProperty('--ry', (x * 24).toFixed(2) + 'deg');
        face.style.setProperty('--rx', (-y * 20).toFixed(2) + 'deg');
        face.classList.add('is-tilting-3d');
      });
      // Mouse leaves: the triangle comes back flat, slowly (transition in home.css)
      face.addEventListener('pointerleave', function () {
        face.classList.remove('is-tilting-3d');
        face.style.removeProperty('--rx');
        face.style.removeProperty('--ry');
      });
    });
  }


  /* ---------- 4. LOGO LINK ---------- */
  var homeLinks = document.querySelectorAll('a[aria-current="page"]');
  homeLinks.forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault();
      if (BM.toast) BM.toast('Tu es déjà sur l’accueil.');
    });
  });


  /* ---------- 5. THE ORBIT ----------
     a) Live info under each sphere
     b) Placing the spheres on a tilted circle, 60 times per second
     c) Mouse, finger and keyboard */
  var orbit = document.querySelector('[data-orbit]');
  if (!orbit) return;

  // a) LIVE INFO (works even when "Résumé du jour" is off)
  (function () {
    var D = BM.data;
    if (!D) return;
    var info = function (key, text) {
      var el = orbit.querySelector('[data-orb-info="' + key + '"]');
      if (el) el.textContent = text;
    };
    var data = D.load();
    var today = D.dayKey(now);
    var hasBranch = function (t) { return data.branches.some(function (b) { return b.id === t.branchId; }); };
    var coming = data.tests
      .filter(function (t) { return t.date >= today && hasBranch(t); })
      .sort(function (a, b) { return a.date.localeCompare(b.date); });
    // Notes: general average of the current semester
    var month = now.getMonth() + 1;
    var s2 = (BM.settings && Number(BM.settings.get('s2Month'))) || 2;
    var avg = D.generalAverage(data, month >= s2 && month < 8 ? 's2' : 's1');
    if (avg !== null) info('notes', 'Moyenne ' + D.format(avg));
    // Révision: tests to revise
    var toRevise = coming.filter(function (t) { return t.inRevision !== false; }).length;
    info('revision', toRevise ? toRevise + ' test' + (toRevise > 1 ? 's' : '') + ' à réviser' : 'Rien à réviser');
    // Minuteurs: minutes studied today / goal
    var timer = {};
    try { timer = JSON.parse(localStorage.getItem('bm-timer')) || {}; } catch (e) { timer = {}; }
    var start = new Date(now); start.setHours(0, 0, 0, 0);
    var minutes = (timer.sessions || []).filter(function (x) { return x.start >= start.getTime(); })
      .reduce(function (sum, x) { return sum + x.minutes; }, 0);
    info('timer', minutes + ' / ' + (Number(timer.goal) || 60) + ' min aujourd’hui');
    // Agenda: when is the next test + the devoirs to do for today / tomorrow (or late)
    var tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    var hwSoon = (data.homework || []).filter(function (h) { return !h.done && h.date && h.date <= D.dayKey(tomorrow); }).length;
    var hwText = hwSoon ? hwSoon + ' devoir' + (hwSoon > 1 ? 's' : '') : '';
    if (hwText && !coming.length) info('agenda', hwText + ' à faire');
    if (coming.length) {
      var rel = D.relativeDay(D.parseDay(coming[0].date));
      info('agenda', 'Test ' + rel.text + (hwText ? ' · ' + hwText : ''));
      // A test today or tomorrow: Agenda and Révision pulse softly (look at me!)
      if (rel.days <= 1) {
        orbit.querySelectorAll('.orb[href="agenda.html"], .orb[href="revision.html"]').forEach(function (orb) {
          var pulse = document.createElement('span');
          pulse.className = 'orb__pulse';
          pulse.setAttribute('aria-hidden', 'true');
          orb.querySelector('.orb__sphere').appendChild(pulse);
          orb.closest('.orbit__item').classList.add('is-urgent');
        });
      }
    }

    // BACKUP REMINDER: her data lives only in this browser. If she has grades or
    // tests and did not save a copy for 14 days, a message offers to do it
    // (at most once every 3 days, so it never nags).
    var DAY = 86400000;
    var lastBackup = 0;
    var lastNag = 0;
    try {
      lastBackup = Number(localStorage.getItem('bm-last-backup')) || 0;
      lastNag = Number(localStorage.getItem('bm-backup-nag')) || 0;
    } catch (e) { /* ignore */ }
    var hasData = data.grades.length + data.tests.length > 0;
    if (hasData && Date.now() - lastBackup > 14 * DAY && Date.now() - lastNag > 3 * DAY) {
      try { localStorage.setItem('bm-backup-nag', String(Date.now())); } catch (e) { /* ignore */ }
      setTimeout(function () {
        if (BM.toast) {
          BM.toast(lastBackup ? 'Ta dernière sauvegarde date un peu.' : 'Pense à sauvegarder tes notes.', {
            action: 'Sauvegarder',
            duration: 9000,
            onAction: function () { location.href = 'reglages.html#donnees'; }
          });
        }
      }, 2500);
    }
  })();

  // b) THE MOTION
  var stage = orbit.closest('.stage');
  var hero = stage ? stage.querySelector('.hero') : null;
  var items = Array.prototype.slice.call(orbit.querySelectorAll('[data-orb]'));
  var sparks = Array.prototype.slice.call(orbit.querySelectorAll('[data-spark]'));
  var TURN = (Math.PI * 2) / 48;     // one full turn in 48 seconds
  var STEP = (Math.PI * 2) / items.length;
  var angle = 0;                      // where the orbit is (radians)
  var speed = TURN;                   // current speed (radians per second)
  var spin = 0;                       // extra speed after a drag (slows down by itself)
  var spread = calm() ? 1 : 0;        // 0 → 1: the spheres fly out from the center at the start
  var hot = -1;                       // sphere under the mouse (-1 = none)
  var focusTarget = null;             // keyboard: angle that brings the focused sphere to the front
  var geo = null;                     // sizes, measured by measure()
  var running = false;
  var visible = true;
  var last = 0;

  // Sizes: the ellipse fits the width; on big screens it goes AROUND the name
  function measure() {
    if (!orbit.offsetParent) { geo = null; return; }   // orbit hidden (Triangles)
    var W = orbit.clientWidth;
    var S = items[0].querySelector('.orb__sphere').offsetWidth || 110;
    var around = W >= 640;
    if (stage) stage.classList.toggle('is-around', around);
    if (hero) hero.style.marginTop = '';
    var heroH = around && hero ? hero.offsetHeight : 0;
    var rx = W / 2 - S * 0.62;
    // Around the name: the front spheres pass UNDER the text (not on it)
    var ry = around ? Math.max(rx * 0.34, heroH / 2 + S * 0.74) : rx * 0.55;
    var label = S * 0.7;                                // room for the title + info under a sphere
    // Little room on top (the back spheres are small), more at the bottom (big front ones + labels)
    var cy = ry + S * 0.45;
    var H = Math.round(cy + ry + S * 0.6 + label);
    orbit.style.height = H + 'px';
    // The name is centered on the orbit's center
    if (around && hero) hero.style.marginTop = Math.max(0, cy - heroH / 2) + 'px';
    geo = { W: W, S: S, rx: rx, ry: ry, cx: W / 2, cy: cy, itemW: items[0].offsetWidth };
    orbit.style.setProperty('--cx', geo.cx + 'px');
    orbit.style.setProperty('--cy', geo.cy + 'px');
    orbit.style.setProperty('--rx', rx + 'px');
    orbit.style.setProperty('--ry', ry + 'px');
  }

  // Put every sphere (and the little sparks) at its place
  function place() {
    if (!geo) return;
    var ease = 1 - Math.pow(1 - spread, 3);             // fly-out: fast, then soft
    items.forEach(function (item, i) {
      var t = angle + i * STEP;
      var depth = (Math.sin(t) + 1) / 2;               // 0 = far behind, 1 = in front
      var x = geo.cx + Math.cos(t) * geo.rx * ease;
      var y = geo.cy + Math.sin(t) * geo.ry * ease;
      var scale = (0.62 + depth * 0.46) * (0.6 + 0.4 * ease);
      item.style.transform = 'translate3d(' + (x - geo.itemW / 2).toFixed(1) + 'px,' +
        (y - geo.S / 2).toFixed(1) + 'px,0) scale(' + scale.toFixed(3) + ')';
      item.style.transformOrigin = '50% ' + (geo.S / 2) + 'px';   // grow around the ball's center
      // In front of the name (z-index 50) only when it is in the front half
      item.style.zIndex = i === hot ? 200 : String(10 + Math.round(depth * 80));
      item.style.setProperty('--depth', depth.toFixed(3));
    });
    sparks.forEach(function (sp, k) {
      var t = -angle * (1.6 + k * 0.5) + k * 2.1;
      var depth = (Math.sin(t) + 1) / 2;
      sp.style.transform = 'translate3d(' + (geo.cx + Math.cos(t) * geo.rx).toFixed(1) + 'px,' +
        (geo.cy + Math.sin(t) * geo.ry).toFixed(1) + 'px,0) scale(' + (0.5 + depth * 0.8).toFixed(2) + ')';
      sp.style.opacity = (0.25 + depth * 0.75).toFixed(2);
      sp.style.zIndex = String(10 + Math.round(depth * 80));
    });
  }

  function frame(time) {
    if (!running) return;
    var dt = last ? Math.min(0.05, (time - last) / 1000) : 0;
    last = time;
    if (spread < 1) spread = Math.min(1, spread + dt / 1.4);
    if (focusTarget !== null) {
      // Keyboard: glide the focused sphere to the front
      angle += (focusTarget - angle) * Math.min(1, dt * 6);
    } else if (!dragging) {
      // Normal turning; slows down to 0 under the mouse; the drag "spin" fades away
      var target = hot >= 0 || calm() ? 0 : TURN;
      speed += (target - speed) * Math.min(1, dt * 3);
      spin *= Math.pow(0.04, dt);
      angle += (speed + spin) * dt;
    }
    place();
    requestAnimationFrame(frame);
  }

  function startOrbit() {
    if (running || !visible || document.hidden || !geo) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }
  function stopOrbit() { running = false; }

  // c) MOUSE: hover a sphere = it grows and the orbit stops
  items.forEach(function (item, i) {
    var orb = item.querySelector('.orb');
    orb.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      hot = i;
      item.classList.add('is-hot');
    });
    orb.addEventListener('pointerleave', function () {
      if (hot === i) hot = -1;
      item.classList.remove('is-hot');
    });
    // KEYBOARD (Tab): the focused sphere comes to the front
    orb.addEventListener('focusin', function () {
      var want = Math.PI / 2 - i * STEP;                // its angle when it is in front
      var turns = Math.round((angle - want) / (Math.PI * 2));
      focusTarget = want + turns * Math.PI * 2;         // the closest way
      if (!running) { angle = focusTarget; place(); }
    });
    orb.addEventListener('focusout', function () { focusTarget = null; });
  });

  // FINGER / MOUSE DRAG: slide sideways to spin the orbit (a tap still opens a sphere)
  var dragging = false;
  var downX = null;
  var lastX = 0;
  var lastT = 0;
  var justDragged = false;
  orbit.addEventListener('pointerdown', function (e) {
    if (e.button > 0) return;
    downX = e.clientX;
    lastX = e.clientX;
    lastT = performance.now();
  });
  orbit.addEventListener('pointermove', function (e) {
    if (downX === null || !geo) return;
    if (!dragging && Math.abs(e.clientX - downX) > 8) {
      dragging = true;
      spin = 0;
      orbit.classList.add('is-dragging');
      try { orbit.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    if (!dragging) return;
    var nowT = performance.now();
    var d = -(e.clientX - lastX) / geo.rx;             // moving right turns the front sphere right
    angle += d;
    spin = (d / Math.max(0.008, (nowT - lastT) / 1000)) * 0.8;
    lastX = e.clientX;
    lastT = nowT;
    if (!running) place();
  });
  function endDrag() {
    downX = null;
    if (!dragging) return;
    dragging = false;
    justDragged = true;
    orbit.classList.remove('is-dragging');
    if (calm()) spin = 0;
    setTimeout(function () { justDragged = false; }, 0);
  }
  orbit.addEventListener('pointerup', endDrag);
  orbit.addEventListener('pointercancel', endDrag);
  // After a drag, the click must not open a page
  orbit.addEventListener('click', function (e) {
    if (justDragged) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  orbit.addEventListener('dragstart', function (e) { e.preventDefault(); });

  // Only move when the orbit is on screen and the tab is visible (saves battery)
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) startOrbit(); else stopOrbit();
    }).observe(orbit);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopOrbit(); else startOrbit();
  });

  function setup() {
    measure();
    place();
    startOrbit();
  }
  if (window.ResizeObserver) new ResizeObserver(function () { measure(); place(); startOrbit(); }).observe(orbit);
  else window.addEventListener('resize', setup);
  // The fonts change the size of the name: measure again when they are ready
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { measure(); place(); });
  setup();
})();
