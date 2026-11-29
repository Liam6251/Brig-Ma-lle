/* =============================================================
   BRIG MAËLLE · "Minuteurs" page script
   1. Setup + saved data
   2. Time helpers
   3. The timer (start, pause, +5, stop, end)
   4. Drawing: ring, texts, buttons
   5. Branch chips + time choice
   6. Stats: this week, today, daily goal
   7. Clicks and keyboard

   HOW THE TIMER STAYS EXACT
   We never count "1 second, 1 second...". We save the moment she
   pressed Start (a clock time). The time passed = now − start.
   So it stays right even if she changes app or reloads the page.

   Saved in localStorage under "bm-timer":
   {
     goal: 60,                    // daily goal, in minutes
     minutes: 25,                 // last time chosen (0 = Libre)
     branchId: "k3x9",            // last branch chosen
     testId: "t8q2",              // last test chosen (null = "Révision libre")
     sessions: [ { id, branchId, testId, start, minutes } ],
     run: { kind, branchId, testId, planned, startedAt, before, status }   // the timer on screen
   }
   ============================================================= */
(function () {
  'use strict';

  const BM = window.BM || {};
  const D = BM.data;
  if (!D) return;

  /* ---------- 1. SETUP ---------- */
  const KEY = 'bm-timer';
  const MIN = 60000;                 // one minute in milliseconds
  // Length of a break (Réglages → Minuteur, 5 min by default)
  const breakMinutes = () => Number(BM.settings && BM.settings.get('breakMin')) || 5;

  let data = D.load();               // branches + tests (from the other pages)
  let timer = loadTimer();
  let tick = 0;
  let wakeLock = null;
  let audio = null;

  const $ = (sel) => document.querySelector(sel);
  const card = $('[data-timer]');
  const esc = D.escapeHtml;
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const markSvg = '<svg class="mark" aria-hidden="true"><use href="#i-tri"/></svg>';

  function loadTimer() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignore */ }
    saved = saved || {};
    return {
      goal: Number(saved.goal) > 0 ? Number(saved.goal) : 60,
      minutes: Number.isFinite(saved.minutes) ? saved.minutes : 25,
      branchId: saved.branchId || null,
      testId: saved.testId || null,
      sessions: Array.isArray(saved.sessions) ? saved.sessions : [],
      run: saved.run || null
    };
  }

  function saveTimer() {
    try { localStorage.setItem(KEY, JSON.stringify(timer)); } catch (e) { /* ignore */ }
  }

  const findBranch = (id) => data.branches.find((b) => b.id === id) || null;
  const findTest = (id) => (data.tests || []).find((t) => t.id === id) || null;

  // The coming tests of one branch (today or later), soonest first
  function comingTests(branchId) {
    const today = D.dayKey(new Date());
    return (data.tests || [])
      .filter((t) => t.branchId === branchId && t.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // "jeu. 3 déc."
  const shortDate = (key) => D.parseDay(key).toLocaleDateString('fr-CH', { weekday: 'short', day: 'numeric', month: 'short' });


  /* ---------- 2. TIME HELPERS ---------- */
  // 754000 ms → "12:34" (and "1:02:03" past one hour)
  function clock(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const two = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
  }

  // Minutes and seconds only, even past one hour: 90 min → "90:00"
  function minSec(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  // 135 → "2 h 15", 40 → "40 min"
  function duration(minutes) {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    if (!h) return `${m} min`;
    return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
  }

  // Time passed in the session on screen
  function elapsed() {
    const r = timer.run;
    if (!r) return 0;
    return r.before + (r.status === 'running' ? Date.now() - r.startedAt : 0);
  }

  // Minutes studied today / this week (from the saved sessions)
  function minutesSince(fromMs) {
    return timer.sessions.filter((s) => s.start >= fromMs).reduce((sum, s) => sum + s.minutes, 0);
  }

  function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function startOfWeek() {
    const d = new Date(startOfToday());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));   // back to Monday
    return d.getTime();
  }


  /* ---------- 3. THE TIMER ---------- */
  function start(kind) {
    const isBreak = kind === 'break';
    timer.run = {
      kind: isBreak ? 'break' : 'study',
      branchId: isBreak ? null : timer.branchId,
      testId: isBreak ? null : timer.testId,
      planned: (isBreak ? breakMinutes() : timer.minutes) * MIN,   // 0 = Libre (counts up)
      startedAt: Date.now(),
      before: 0,
      status: 'running'
    };
    saveTimer();
    unlockSound();
    keepScreenOn(true);
    loop();
    render();
  }

  function pause() {
    const r = timer.run;
    r.before = elapsed();
    r.status = 'paused';
    saveTimer();
    keepScreenOn(false);
    render();
  }

  function resume() {
    const r = timer.run;
    r.startedAt = Date.now();
    r.status = 'running';
    saveTimer();
    keepScreenOn(true);
    loop();
    render();
  }

  // +5 / +15: longer session (or a longer choice before starting)
  function addMinutes(n) {
    const r = timer.run;
    if (r && r.status !== 'done' && r.planned) {
      r.planned += n * MIN;
      saveTimer();
      BM.toast(`+${n} min`);
    } else if (!r || r.status === 'done') {
      timer.minutes = Math.min(240, (timer.minutes || 0) + n);
      timer.run = null;
      saveTimer();
    }
    render();
  }

  // Stop: the time studied is saved (if at least 1 minute)
  function stop() {
    const r = timer.run;
    if (!r) return;
    const minutes = Math.floor(elapsed() / MIN);
    if (r.kind === 'study' && minutes >= 1) {
      logSession(r, minutes);
      BM.toast(`${duration(minutes)} enregistrées. Bien joué !`);
    } else if (r.kind === 'study') {
      BM.toast('Moins d’une minute : pas enregistré.');
    }
    timer.run = null;
    saveTimer();
    keepScreenOn(false);
    render();
  }

  // The countdown reached 0
  function finish() {
    const r = timer.run;
    r.before = r.planned;
    r.status = 'done';
    if (r.kind === 'study') logSession(r, Math.round(r.planned / MIN));
    saveTimer();
    keepScreenOn(false);
    ring();
    BM.toast(r.kind === 'study' ? 'Session terminée. Bravo !' : 'La pause est finie !');
    render();
  }

  function logSession(r, minutes) {
    timer.sessions.push({
      id: D.makeId(),
      branchId: r.branchId,
      testId: r.testId || null,
      start: Date.now() - minutes * MIN,
      minutes
    });
    // Keep the last 1000 sessions (more than a school year)
    if (timer.sessions.length > 1000) timer.sessions = timer.sessions.slice(-1000);
  }

  // Runs 4 times per second while the timer runs
  function loop() {
    clearInterval(tick);
    tick = setInterval(() => {
      const r = timer.run;
      if (!r || r.status !== 'running') { clearInterval(tick); return; }
      if (r.planned && elapsed() >= r.planned) { clearInterval(tick); finish(); return; }
      renderTime();
    }, 250);
  }

  /* A soft "ding ding ding" at the end, made by the browser (no sound file).
     Browsers only allow sound after a click, so we prepare it on "Démarrer". */
  function unlockSound() {
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
    } catch (e) { audio = null; }
  }

  function ring() {
    if (!audio) return;   // no click on this page yet: the browser blocks sound and vibration
    const want = (key) => !BM.settings || BM.settings.get(key) !== false;   // Réglages → Minuteur
    if (want('vibrate') && navigator.vibrate) navigator.vibrate([200, 100, 200]);
    if (!want('sound')) return;
    try {
      [0, 0.35, 0.7].forEach((delay) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        const t = audio.currentTime + delay;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        osc.connect(gain).connect(audio.destination);
        osc.start(t);
        osc.stop(t + 0.32);
      });
    } catch (e) { /* no sound: the toast is enough */ }
  }

  // Keep the tablet screen on while the timer runs (if the browser allows it)
  function keepScreenOn(on) {
    try {
      if (on && navigator.wakeLock && !wakeLock) {
        navigator.wakeLock.request('screen').then((lock) => { wakeLock = lock; }).catch(() => {});
      } else if (!on && wakeLock) {
        wakeLock.release().catch(() => {});
        wakeLock = null;
      }
    } catch (e) { /* ignore */ }
  }


  /* ---------- 4. DRAWING ---------- */
  // Only the numbers and the ring (called 4 times per second)
  function renderTime() {
    const r = timer.run;
    const todayMin = minutesSince(startOfToday());
    let label, time, sub, progress;

    if (!r) {
      // Nothing running: today's total against the daily goal
      label = 'Aujourd’hui';
      time = minSec(todayMin * MIN);
      sub = `sur ${minSec(timer.goal * MIN)}`;
      progress = Math.min(1, todayMin / timer.goal);
    } else if (r.planned) {
      // Countdown: the ring empties as time passes
      const left = r.planned - elapsed();
      label = r.kind === 'break' ? 'Pause' : 'Reste';
      time = clock(left);
      sub = `sur ${clock(r.planned)}`;
      progress = Math.max(0, left / r.planned);
    } else {
      // Libre: counts up, the ring turns once per hour
      label = 'Libre';
      time = clock(elapsed());
      sub = 'chrono';
      progress = (elapsed() % (60 * MIN)) / (60 * MIN);
    }

    $('[data-ring-label]').textContent = label;
    $('[data-ring-time]').textContent = time;
    $('[data-ring-sub]').textContent = sub;
    // The ring has a length of 100: dashoffset 100 = empty, 0 = full
    const bar = $('[data-ring]');
    bar.style.strokeDashoffset = String(100 - progress * 100);
    bar.style.opacity = progress > 0.001 ? '1' : '0';   // empty: no dot at the top

    // The browser tab shows the time while it runs
    document.title = r && r.status !== 'done' ? `${time} · Minuteurs` : 'Minuteurs · Brig Maëlle';
  }

  // Everything else (called when something changes)
  function render() {
    const r = timer.run;
    const status = r ? r.status : 'idle';
    card.dataset.status = status;
    card.dataset.kind = r ? r.kind : 'study';
    const branch = findBranch(r && r.kind === 'study' ? r.branchId : timer.branchId);
    card.style.setProperty('--hue', branch ? branch.hue : 326);

    // Title + sentence under it
    const todayMin = minutesSince(startOfToday());
    const leftToGoal = Math.max(0, timer.goal - todayMin);
    const goalText = leftToGoal ? `Encore ${duration(leftToGoal)} pour ton objectif du jour.` : 'Objectif du jour atteint. Super !';
    const runTest = findTest(r && r.kind === 'study' ? r.testId : timer.testId);
    const name = branch ? branch.name + (runTest ? ` · ${runTest.title}` : '') : 'ta révision';
    const titles = {
      idle: ['Prête quand tu l’es', goalText],
      running: r && r.kind === 'break' ? ['Petite pause', 'Bois un verre d’eau, bouge un peu.'] : [`Concentre-toi : ${name}`, goalText],
      paused: ['En pause', 'Reprends quand tu veux.'],
      done: r && r.kind === 'break' ? ['Pause terminée', 'On s’y remet ?'] : ['Bravo !', goalText]
    };
    $('[data-title]').textContent = titles[status][0];
    $('[data-sub]').textContent = titles[status][1];

    // Settings can only change when nothing runs
    const locked = status === 'running' || status === 'paused';
    document.querySelectorAll('[data-setup]').forEach((f) => { f.disabled = locked; });

    // Start / Pause / Reprendre
    const startBtn = $('[data-start]');
    const states = {
      idle: ['play', 'Démarrer'],
      running: ['pause', 'Pause'],
      paused: ['play', 'Reprendre'],
      done: ['play', 'Démarrer']
    };
    startBtn.querySelector('use').setAttribute('href', `#i-${states[status][0]}`);
    $('[data-start-label]').textContent = states[status][1];
    $('[data-stop]').hidden = !locked;
    // +5 / +15 make no sense in "Libre" while it runs
    const free = locked && !r.planned;
    document.querySelectorAll('[data-add]').forEach((b) => { b.hidden = free; });
    $('[data-after]').hidden = status !== 'done' || r.kind !== 'study';
    $('[data-break-label]').textContent = `Pause ${breakMinutes()} min`;

    renderChips();
    renderTests();
    renderDurations();
    renderNextTest();
    renderStats();
    renderTime();
  }


  /* ---------- 5. BRANCHES + TIME CHOICE ---------- */
  function renderChips() {
    // The saved branch may have been deleted: take the first one
    if (!findBranch(timer.branchId)) timer.branchId = data.branches.length ? data.branches[0].id : null;
    $('[data-no-branch]').hidden = data.branches.length > 0;
    $('[data-chips]').innerHTML = data.branches.map((b) => `
      <button class="chip-b" type="button" role="radio" style="--hue: ${b.hue}" data-branch="${esc(b.id)}"
              aria-checked="${b.id === timer.branchId}">${markSvg}${esc(b.name)}</button>`).join('');
  }

  // The tests of the chosen branch, as pills ("Révision libre" = no test)
  function renderTests() {
    const field = $('[data-tests-field]');
    field.hidden = !timer.branchId;
    if (!timer.branchId) return;
    const tests = comingTests(timer.branchId);
    // The saved test must still exist, be coming, and belong to this branch
    if (timer.testId && !tests.some((t) => t.id === timer.testId)) timer.testId = null;
    $('[data-no-test]').hidden = tests.length > 0;
    $('[data-add-test-link]').href = `agenda.html#nouveau-${timer.branchId}`;
    const pill = (id, label, date) => `
      <button class="chip-b chip-b--test" type="button" role="radio" data-test-pick="${esc(id)}"
              aria-checked="${(id || null) === (timer.testId || null)}">
        ${id ? icon('flag') : ''}<span>${label}</span>${date ? `<small>${date}</small>` : ''}
      </button>`;
    $('[data-test-chips]').innerHTML = tests.length
      ? pill('', 'Révision libre', '') + tests.map((t) => pill(t.id, esc(t.title), shortDate(t.date))).join('')
      : '';
  }

  function renderDurations() {
    let presetFound = false;
    document.querySelectorAll('[data-preset]').forEach((b) => {
      const on = Number(b.dataset.preset) === timer.minutes;
      if (on) presetFound = true;
      b.setAttribute('aria-checked', String(on));
    });
    // Her own number: shown in the field when it's not 25 / 45 / 60
    const own = $('#own-minutes');
    if (document.activeElement !== own) own.value = presetFound ? '' : timer.minutes;
    $('[data-own]').classList.toggle('is-on', !presetFound);
  }

  // The next test of the Agenda, as a shortcut to pick its branch
  function renderNextTest() {
    const btn = $('[data-next-test]');
    const today = D.dayKey(new Date());
    const next = (data.tests || [])
      .filter((t) => t.date >= today && findBranch(t.branchId))
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    btn.hidden = !next;
    if (!next) return;
    const b = findBranch(next.branchId);
    const rel = D.relativeDay(D.parseDay(next.date));
    btn.style.setProperty('--hue', b.hue);
    btn.dataset.branchPick = b.id;
    btn.dataset.testId = next.id;
    btn.innerHTML = `${icon('flag')}
      <span class="next-test__text">
        <small>Prochain test · ${rel.text}</small>
        <span class="next-test__name">${markSvg}<span>${esc(b.name)} : ${esc(next.title)}</span></span>
      </span>
      <span class="next-test__go">Réviser</span>`;
  }


  /* ---------- 6. STATS ---------- */
  function renderStats() {
    // This week: minutes per branch, the biggest bar = 100%
    const week = timer.sessions.filter((s) => s.start >= startOfWeek());
    const per = {};
    week.forEach((s) => { per[s.branchId || 'none'] = (per[s.branchId || 'none'] || 0) + s.minutes; });
    const rows = Object.keys(per)
      .map((id) => ({ branch: findBranch(id), minutes: per[id] }))
      .sort((a, b) => b.minutes - a.minutes);
    const max = rows.length ? rows[0].minutes : 1;
    const total = rows.reduce((sum, r) => sum + r.minutes, 0);
    $('[data-week-total]').textContent = total ? duration(total) : '';
    $('[data-week-empty]').hidden = rows.length > 0;
    $('[data-week-bars]').innerHTML = rows.map((r) => `
      <div class="wbar" style="--hue: ${r.branch ? r.branch.hue : 326}">
        <span class="wbar__name">${markSvg}<span>${r.branch ? esc(r.branch.name) : 'Autre'}</span></span>
        <span class="wbar__track"><span class="wbar__fill" style="width: ${((r.minutes / max) * 100).toFixed(1)}%"></span></span>
        <span class="wbar__value">${duration(r.minutes)}</span>
      </div>`).join('');

    // Today: the list of sessions, newest first
    const today = timer.sessions.filter((s) => s.start >= startOfToday()).slice().reverse();
    $('[data-sessions-empty]').hidden = today.length > 0;
    $('[data-sessions]').innerHTML = today.map((s) => {
      const b = findBranch(s.branchId);
      const t = findTest(s.testId);
      const at = new Date(s.start).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' });
      return `
        <li class="session" style="--hue: ${b ? b.hue : 326}">
          <span class="session__time">${at}</span>
          <span class="session__name">${markSvg}<span>${b ? esc(b.name) : 'Autre'}${t ? `<small>${esc(t.title)}</small>` : ''}</span></span>
          <span class="session__min">${duration(s.minutes)}</span>
        </li>`;
    }).join('');
    $('[data-goal-text]').textContent = duration(timer.goal);
  }


  /* ---------- 7. CLICKS AND KEYBOARD ---------- */
  function mainButton() {
    const r = timer.run;
    if (!r || r.status === 'done') start('study');
    else if (r.status === 'running') pause();
    else resume();
  }

  document.addEventListener('click', (e) => {
    // Buttons that redraw the page change smoothly (View Transition, js/common.js)
    const smooth = BM.vt && e.target.closest('[data-branch], [data-preset], [data-test-pick], [data-branch-pick]') ? BM.vt : (fn) => fn();
    smooth(() => {
    const chip = e.target.closest('[data-branch]');
    const preset = e.target.closest('[data-preset]');
    const add = e.target.closest('[data-add]');
    const pick = e.target.closest('[data-branch-pick]');
    const testPick = e.target.closest('[data-test-pick]');

    if (testPick) {
      timer.testId = testPick.dataset.testPick || null;
      if (timer.run && timer.run.status === 'done') timer.run = null;
      saveTimer();
      render();
    } else if (chip) {
      if (timer.branchId !== chip.dataset.branch) timer.testId = null;   // new branch = choose its test again
      timer.branchId = chip.dataset.branch;
      if (timer.run && timer.run.status === 'done') timer.run = null;
      saveTimer();
      render();
    } else if (preset) {
      timer.minutes = Number(preset.dataset.preset);
      if (timer.run && timer.run.status === 'done') timer.run = null;
      saveTimer();
      render();
    } else if (add) {
      addMinutes(Number(add.dataset.add));
    } else if (pick) {
      if (timer.run && timer.run.status !== 'done') { BM.toast('Termine d’abord la session en cours.'); return; }
      timer.branchId = pick.dataset.branchPick;
      timer.testId = pick.dataset.testId || null;
      timer.run = null;
      saveTimer();
      render();
      const picked = findTest(timer.testId);
      BM.toast(`Choisi : ${findBranch(timer.branchId).name}${picked ? ` · ${picked.title}` : ''}`);
    } else if (e.target.closest('[data-start]')) {
      mainButton();
    } else if (e.target.closest('[data-stop]')) {
      stop();
    } else if (e.target.closest('[data-break]')) {
      start('break');
    } else if (e.target.closest('[data-again]')) {
      start('study');
    } else if (e.target.closest('[data-goal-edit]')) {
      $('[data-goal-edit]').hidden = true;
      $('[data-goal-form]').hidden = false;
      $('#goal-input').value = timer.goal;
      $('#goal-input').focus();
      $('#goal-input').select();
    }
    });
  });

  // Her own time: typed in minutes (1 to 240)
  $('#own-minutes').addEventListener('input', (e) => {
    const n = Math.round(Number(e.target.value));
    if (!n || n < 1) return;
    timer.minutes = Math.min(240, n);
    if (timer.run && timer.run.status === 'done') timer.run = null;
    saveTimer();
    render();
  });

  // Enter in the field = start
  $('#own-minutes').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); mainButton(); }
  });

  // Daily goal
  $('[data-goal-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = Math.round(Number($('#goal-input').value));
    if (n >= 5) {
      timer.goal = Math.min(600, n);
      saveTimer();
    }
    $('[data-goal-form]').hidden = true;
    $('[data-goal-edit]').hidden = false;
    render();
    $('[data-goal-edit]').focus();
  });

  // Space = start / pause (not while typing)
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
    if (e.key === ' ') { e.preventDefault(); mainButton(); }
  });

  // Back on the page: catch up (the countdown may have ended meanwhile)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const r = timer.run;
    if (r && r.status === 'running') {
      if (r.planned && elapsed() >= r.planned) finish(); else keepScreenOn(true);
    }
    renderTime();
  });

  // Branches or tests changed in another tab
  window.addEventListener('storage', (e) => {
    if (e.key === 'bm-data') { data = D.load(); render(); }
  });

  // On load: a timer may still be running from before (reload, other page)
  if (timer.run && timer.run.status === 'running') {
    if (timer.run.planned && elapsed() >= timer.run.planned) finish();
    else loop();
  }
  render();
})();
