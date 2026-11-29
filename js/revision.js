/* =========================================================
   revision.js : the Révision page
   ---------------------------------------------------------
   Shows every test marked "Mettre dans révision" in the agenda,
   grouped by branch, as cards with the title.
   A card opens its sheet: fiche.html?id=<test id>
   Needs js/common.js and js/db.js loaded first.
   ========================================================= */
(function () {
  'use strict';

  const groupsEl = document.getElementById('revGroups');
  const countEl = document.getElementById('revCount');

  const tests = Data.tests().filter((t) => t.inRevision);
  const branches = Data.branches();
  const known = Data.branchMap();

  // Sort tests by date (closest test first)
  tests.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  // Build the groups: one per branch (in the branch order), then "Sans branche"
  const groups = branches
    .map((b) => ({ name: b.name, color: b.color, items: tests.filter((t) => t.branchId === b.id) }))
    .filter((g) => g.items.length);
  const orphans = tests.filter((t) => !known[t.branchId]);
  if (orphans.length) groups.push({ name: 'Sans branche', color: '#8a8fb0', items: orphans });

  countEl.textContent =
    tests.length + ' fiche' + (tests.length > 1 ? 's' : '') + ' · ' +
    groups.length + ' branche' + (groups.length > 1 ? 's' : '');

  // Nothing yet: friendly message with a link to the agenda
  if (!tests.length) {
    groupsEl.innerHTML =
      '<div class="empty-big">' +
        '<strong>Rien à réviser pour l\'instant</strong>' +
        'Ajoute un test dans l\'agenda et active « Mettre dans révision ».' +
        '<br><a class="btn-primary" href="agenda.html">Ouvrir l\'agenda</a>' +
      '</div>';
    return;
  }

  let delay = 0; // small delay between cards, so they appear one after another
  groupsEl.innerHTML = groups.map((g) => {
    const cards = g.items.map((t) => {
      delay += 40;
      return (
        '<a class="rev-card" href="fiche.html?id=' + encodeURIComponent(t.id) + '" ' +
          'style="--c:' + escapeHTML(g.color) + ';animation-delay:' + Math.min(delay, 600) + 'ms">' +
          // Small badges (notes / files), filled in a moment later by fillBadges()
          '<span class="rev-badges" data-badges="' + t.id + '"></span>' +
          '<h3>' + escapeHTML(t.title) + '</h3>' +
          '<p class="meta">Test le ' + FMT.short.format(fromKey(t.date)) + '</p>' +
        '</a>'
      );
    }).join('');

    return (
      '<section class="rev-group" style="--c:' + escapeHTML(g.color) + '">' +
        '<header class="rev-group-head">' +
          '<span class="dot"></span><h2>' + escapeHTML(g.name) + '</h2>' +
          '<span class="count">' + g.items.length + '</span>' +
        '</header>' +
        '<div class="rev-grid">' + cards + '</div>' +
      '</section>'
    );
  }).join('');

  // Shows on each card if it has notes and how many files.
  // The database answers a bit later, so we fill the badges afterwards.
  function fillBadges() {
    DB.noteIds().then((noteIds) => {
      tests.forEach((t) => {
        DB.countFiles(t.id).then((n) => {
          const el = groupsEl.querySelector('[data-badges="' + t.id + '"]');
          if (!el) return;
          let html = '';
          if (noteIds.includes(t.id)) html += '<span class="lock">' + ICONS.book + ' Notes</span>';
          if (n) html += '<span class="lock">' + n + ' fichier' + (n > 1 ? 's' : '') + '</span>';
          el.innerHTML = html;
        });
      });
    }).catch(() => { /* no database on this device: no badges, no problem */ });
  }
  fillBadges();
})();
