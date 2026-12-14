/* =============================================================
   BRIG MAËLLE · shared data: branches and grades
   -------------------------------------------------------------
   Everything is saved in the browser (localStorage), under one key.
   Pages that use it: Examens et moyennes, Révision, Minuteurs, Agenda.

   What is saved looks like this:
   {
     version: 1,
     branches: [ { id: "k3x9", name: "Français", hue: 350, counts: true } ],
     grades:   [ { id: "p2m1", branchId: "k3x9", semester: 1, value: 5.5, weight: 1 } ],
     tests:    [ { id: "t8q2", branchId: "k3x9", title: "Le passé composé",
                   description: "", date: "2026-12-10", inRevision: true } ],
     homework: [ { id: "h1a2", branchId: "k3x9" (or "" = no branch), title: "Ex. 4 à 7 p. 52",
                   details: "", date: "2026-12-11" (= due day), done: false, doneAt: 0 } ],
     tasks:    [ { id: "a9z8", theme: "Rendez-vous", title: "Dentiste", details: "",
                   branchId: "" (optional), date: "2026-12-12", time: "14:30" (or ""),
                   repeat: "none" | "week" | "2weeks" | "month", until: "" (last day),
                   done: false, doneDates: [] (repeating: the days ticked), skip: [] (days removed) } ]
   }
   - homework and tasks come from the Agenda (tabs "Devoirs" and "Autres").
   - tests come from the Agenda. inRevision = true → it shows in Révision.
   (Her written notes, drawings and photos are bigger: they live in
    js/notes-db.js, in another browser storage called IndexedDB.)
   - hue    = the branch color (a number from the color wheel, 0–360)
   - counts = true if the branch counts in the general average
   - grades are out of 6, semester is 1 or 2, weight = how much a grade counts
   ============================================================= */
(function () {
  'use strict';

  const KEY = 'bm-data';
  const BM = (window.BM = window.BM || {});

  function emptyData() {
    return { version: 1, branches: [], grades: [], tests: [], homework: [], tasks: [] };
  }

  // Read the saved data. If nothing is saved (or it's broken), start empty.
  function load() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(KEY));
      if (!saved) return emptyData();
      // Every list is kept (and anything else saved by a newer version of the site),
      // because every page saves the WHOLE object back.
      const list = (k) => (Array.isArray(saved[k]) ? saved[k] : []);
      return Object.assign({}, saved, {
        version: 1,
        branches: list('branches'),
        grades: list('grades'),
        tests: list('tests'),
        homework: list('homework'),
        tasks: list('tasks')
      });
    } catch (e) {
      return emptyData();
    }
  }

  // Save the data. Returns false if the browser refused (private mode...).
  function save(data) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  // A short random id, like "lq2k9x4f"
  function makeId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  // Average of a list of numbers (null if the list is empty)
  function mean(numbers) {
    if (!numbers.length) return null;
    return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
  }

  // Average of grades where some count more (weight 2 = counts double)
  function weightedMean(grades) {
    let total = 0;
    let weights = 0;
    grades.forEach((g) => {
      const w = Number(g.weight) || 1;
      total += Number(g.value) * w;
      weights += w;
    });
    return weights ? total / weights : null;
  }

  /* Averages of ONE branch:
     s1 / s2 = average of the grades of semester 1 / 2
     year    = average of the semester averages that exist
     count   = how many grades the branch has */
  function branchStats(data, branchId) {
    const grades = data.grades.filter((g) => g.branchId === branchId);
    const s1 = weightedMean(grades.filter((g) => g.semester === 1));
    const s2 = weightedMean(grades.filter((g) => g.semester === 2));
    const year = mean([s1, s2].filter((n) => n !== null));
    return { s1, s2, year, count: grades.length };
  }

  /* General average for a period ('s1', 's2' or 'year'):
     the average of the branch averages, only for branches that
     count (switch on) and have at least one grade in that period. */
  function generalAverage(data, period) {
    const averages = data.branches
      .filter((b) => b.counts !== false)
      .map((b) => branchStats(data, b.id)[period])
      .filter((n) => n !== null);
    return mean(averages);
  }

  // 4.75 → "4,75" (no grade → "—")
  function format(n) {
    return n === null || n === undefined ? '—' : n.toFixed(2).replace('.', ',');
  }

  // A date as text "2026-12-10" (local time, not UTC)
  function dayKey(date) {
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${m}-${d}`;
  }

  // "2026-12-10" → a Date at midnight (local time), or null
  function parseDay(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }

  // How far a day is: "aujourd’hui", "demain", "dans 5 jours", "passé"
  function relativeDay(date) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((date - today) / 86400000);
    if (days < 0) return { text: 'passé', state: 'past', days };
    if (days === 0) return { text: 'aujourd’hui', state: 'soon', days };
    if (days === 1) return { text: 'demain', state: 'soon', days };
    return { text: `dans ${days} jours`, state: days <= 7 ? 'soon' : 'later', days };
  }

  // User text must never be read as HTML: "<" becomes "&lt;" etc.
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  BM.data = { load, save, makeId, branchStats, generalAverage, format, dayKey, parseDay, relativeDay, escapeHtml };
})();
