# Brig-Ma-lle: revision and school hub

Project notes for every Claude session, on any computer. Read this first.

## What this project is
A website for revision and school, for Maëlle (a student). One hub: a home page and one page per section.

## Decisions already made (do not re-ask)
- Structure: one hub for all subjects (not one site per subject).
- Interface language: French (menus, buttons, labels). Subject content can be in any language.
- Subjects are called "branches" (Swiss word). Do not invent branches: she adds her own.
- Sections, in this order, numbered 1–5 (keys 1–5 open them):
  1 Mes branches, 2 Notes et moyennes, 3 Révision, 4 Minuteurs, 5 Agenda.
  The logo + "Brig Maëlle" at the top of the menu links to the home page.
- Status:
  - ALL 5 PAGES BUILT: home (`index.html`), 1 Mes branches (`branches.html`),
    2 Notes et moyennes (`notes.html`), 3 Révision (`revision.html`), 4 Minuteurs (`minuteurs.html`),
    5 Agenda (`agenda.html`). `data-soon` (in common.js) stays available for future pages.

## Grades (decided)
- Grades are out of 6 (Swiss system: 6 = best, 4 = "suffisant", shown as a dashed line).
- 2 semesters. Branch semester average = weighted average of its grades.
  Branch year average = average of its semester averages.
- General average = average of the branch averages, only for branches whose switch
  "Compte dans la moyenne" is on (each branch counts the same). She can switch branches off.
- Numbers are shown with a comma: 4,75.
- EVERYTHING about branches and grades is now in page 2 "Notes et moyennes" (owner asked):
  add / rename / recolor / "compte dans la moyenne" / delete branches, the 3 boxes (general average,
  best branch, branch to work on), the comparison bar chart, the grades.
- Page 1 "Mes branches" (`branches.html`) is EMPTY for now: a short message + 2 buttons to
  Notes et moyennes. The owner has to choose what goes there (ideas given: Devoirs, Flashcards / quiz,
  or remove the section). Its old js/css files were deleted.

## Notes et moyennes (decided)
- Design inspired by a grades screen the owner liked (NOT a copy): filter pills with counts
  (Toutes / Insuffisantes < 4 / À surveiller 4–4,49 / Sans note), one card per branch with a colored
  folder TAB on top, glow in the branch color, ring (full = 6), pills: "bulletin" (average rounded
  to the nearest ½), trend (how much the LAST grade moved the average), "Petits tests" average,
  "Dernière : 4,5 · 5 oct. · 2 notes".
- Period: Semestre 1 / Semestre 2 / Année (saved in `bm-grades-period`; default = current semester).
  Semester 1 = August → January, semester 2 = February → July (auto from the date, can be changed).
- Top: period + 3 boxes (Moyenne générale with bulletin, Meilleure branche, À travailler), all for the period.
  Bottom: "Comparaison" (one bar per branch, 1 → 6, dashed line at 4).
- Branches: dashed card "+ Ajouter une branche" at the end of the grid (filter "Toutes") and a
  ✎ "Modifier" button on the branch page → window (name, 8 colors, switch "Compte dans la moyenne
  générale", Supprimer with confirmation; deleting also removes its grades, tests and their notes/photos).
  `notes.html#nouvelle-branche` opens the "new branch" window (used by links on other pages).
- Big "Note" button → form: branch, grade (typed, comma OK, or quick buttons 3…6), type
  Petit test ×½ / Test ×1 / Examen ×2 (= weight), optional link to a past Agenda test (fills title
  + date), title, date, semester.
- Click a card → BRANCH PAGE (`notes.html#branche-ID`, Escape / back button = all branches):
  3 boxes S1 / S2 / Année (average + bulletin; clicking one = choose the period) and 4 TABS:
  1. "Mes notes": wide "+ Ajouter une note" + "Progression" chart (SVG: line = average after each
     grade, dots = grades, dashed = 4) + 4 facts (best, lowest, count, small tests).
  2. "Toutes les notes": list by semester, click one = change / delete.
  3. "Et si…": up to 4 imaginary grades (slider + type), shows before → after for semester average,
     bulletin, year and general average. Nothing is saved (computed on a copy of the data).
  4. "Objectif": choose the bulletin wanted (4 … 6 → average ≥ target − 0,25), 1/2/3 tests, type →
     grade needed = (need × (weights + new) − points) ÷ new. Saved per branch in `bm-grade-goals`.
  "Et si…" and "Objectif" use the chosen semester (Année → the current semester).
- Grade: `{ id, branchId, semester, value, weight, date, title, testId, createdAt }`. Averages use
  `BM.data.branchStats` / `generalAverage`, so "Mes branches" shows the same numbers. N = new grade.

## Minuteurs (decided)
- Design inspired by a study-timer card the owner liked (NOT a copy): ring on the left, eyebrow + title,
  branch pills, time presets, big Start button, +5 / +15. Warm glow in the chosen branch color.
- Branch = one of HER branches (pills). Then "Test" = the COMING tests of that branch (from the Agenda)
  as pills, or "Révision libre" (no test). Changing branch resets the test. No test → link to add one.
- Time = Libre (counts up) / 25 / 45 / 60, or she TYPES minutes (1–240).
- Start / Pause / Reprendre, stop button (saves the time if ≥ 1 min), +5 / +15, "Pause 5 min" after a session.
- Exact time: saves the start moment (Date.now), so it survives reloads and background tabs.
- Idle ring = today's total vs daily goal (default 60 min, editable). Stats: this week per branch, today's sessions.
- "Prochain test" shortcut from the Agenda picks that branch AND that test. Space = start/pause. Sound + vibration at the end.
- Saved in localStorage `bm-timer`: `{ goal, minutes, branchId, testId, sessions: [{id, branchId, testId, start, minutes}], run }`.

## Agenda (decided)
- Month view and week view (choice saved in `bm-agenda-view`). Weeks start on Monday.
- Big "Test" button → form (`<dialog>`): branch, title, description (optional), date,
  switch "Mettre dans Révision" (on by default). Click a test = change / delete it.
- Tests are saved in `bm-data.tests`. Deleting a test also deletes its notes and photos.
- Links: `agenda.html#test-ID` opens that test, `agenda.html#nouveau-BRANCHID` = new test for that branch.

## Révision (decided)
- Branch cards (owner asked for a nicer look): all the same height, a colored square with the
  FIRST LETTER of the branch + the name. Only branches with tests show more: a number bubble and
  "Test dans 4 jours" + a bit more color. Empty branches show only the name.
- Branches appear by themselves (from `bm-data`). Click a branch → a panel opens ON TOP
  ("Révision · Français") with cards: her tests with "Mettre dans Révision" + Liam's sheets
  that are not linked to a test.
- Click a card → the test view with 3 TABS:
  1. "Révision par Liam": Liam's sheet. LOCKED ("Liam prépare ta révision") until he writes it.
  2. "Mes notes": 2 modes, "Écrire" (textarea) or "À la main" (board, finger or stylus).
     Saved automatically (0.7 s after she stops, and when she leaves). Tablet starts in "À la main".
  3. "Docs et photos": photos / PDF. Big photos are shrunk to 2000 px JPEG before saving.
- Her notes, drawings and files are in IndexedDB (`js/notes-db.js`, database `bm-notes`),
  key `test:ID` or `fiche:ID`. Too big for localStorage. Only on her device.
- The board (`js/board.js`): pen / highlighter / eraser (erases whole strokes), 6 colors that
  follow the theme, 3 sizes, undo/redo, pages, background (carreaux / lignes / vide), "Agrandir"
  (full screen). Strokes are vectors on a fixed 1200×900 board. Stylus pressure is used, and
  once a stylus is seen the palm (touch) is ignored.
- Liam writes the sheets (with Claude) in `js/revisions.js` → `BM.revisions`. She can't edit them.
- LINK SHEET ↔ TEST: same branch NAME (capitals/accents ignored) AND
  sheet `test` = her test title (best), or sheet `title` = test title, or sheet `date` = test date.
  Ask Liam for the exact test title she typed in the Agenda.
- Block types: heading, text, list, steps, definition, remember, example, warning, tip,
  vocab, question. Text supports **bold** and ==highlight==. Full guide at the top of `js/revisions.js`.
- `BM.revisionExample` = a sheet showing every block (button HIDDEN, owner asked). Keep it as a model.
- Address: `revision.html#branche-ID` / `#test-ID` / `#fiche-ID` (back button works).

## Shared data (`js/data.js`)
- Saved in localStorage under `bm-data`:
  `{ version: 1, branches: [{id, name, hue, counts}], grades: [{id, branchId, semester, value, weight}],
     tests: [{id, branchId, title, description, date, inRevision}] }`
- `BM.data` gives: load, save, makeId, branchStats, generalAverage, format,
  dayKey, parseDay, relativeDay, escapeHtml.
- `load()` must keep every list (branches, grades, tests): every page saves the whole object.
- Deleting a branch also deletes its grades, its tests and their notes/photos.

## Files
- `index.html` + `css/home.css` + `js/home.js`: home page (title + 5 rounded triangles, hexagon on phones).
- `branches.html`: page 1 "Mes branches" (empty for now, see above; small inline style).
- `notes.html` + `css/grades.css` + `js/grades.js`: page 2 "Notes et moyennes" (grades, not her written notes).
- `revision.html` + `css/revision.css` + `js/revision.js`: page 3 "Révision" (+ `js/board.js`).
- `minuteurs.html` + `css/minuteurs.css` + `js/minuteurs.js`: page 4 "Minuteurs".
- `agenda.html` + `css/agenda.css` + `js/agenda.js`: page 5 "Agenda".
- `js/revisions.js`: the CONTENT of the revision sheets (written by Liam).
- `js/notes-db.js`: IndexedDB storage for her notes, drawings and files.
- `js/board.js`: the handwriting board.
- `css/style.css`: shared: tokens (colors, fonts), menu, page layout, buttons, fields, switch, toast,
  branch mark, pills, segmented buttons (`.seg`), big page button (`.btn-test`), form windows
  (`.test-dialog`, `.test-form`, branch pills `.bpick`), `--ok` green.
- `js/common.js`: shared: theme (saved), toast, "coming soon" links, shortcuts 1–5 and T.
- `js/data.js`: shared data (branches + grades) and average math.
- Every page repeats the same menu HTML and icon list (no build step). Keep them in sync.
- The owner views the site as a claude.ai Artifact:
  https://claude.ai/artifact/WiEKzZctvo4LotNnzCtRz1
  `tools/build_artifact.py` inlines the CSS/JS (main page without <html>/<head>/<body>,
  other pages as full documents).
  Build: `python3 tools/build_artifact.py . OUT branches.html notes.html revision.html agenda.html minuteurs.html`. Republish to the SAME Artifact URL, with the other pages as `files`.

## Planned features (build later, when asked)
- Flashcards (flip, mark "known" / "to review", saved progress)
- Quizzes (multiple choice and type-the-answer, with a score)
- Revision notes (summary pages with search and a table of contents)
- Agenda: homework ("devoirs"), not only tests

## Design rules
- Dark mode by default, with a light mode toggle.
- Colors: dark red → magenta (each section has its own hue: 350, 342, 334, 326, 318).
  Branches can use 8 colors (red, orange, yellow, green, turquoise, blue, purple, magenta).
- KEEP IT SIMPLE. The owner said the first version was "overkill". No floating shapes,
  no things moving in every direction, no mouse-follow effects, no stacked animations.
  One gentle intro fade at most, and a small lift on hover. When in doubt, do less.
- It is a school site: fun and friendly, NOT a "gaming" look. Slightly rounded shapes,
  round fonts (Fredoka for titles, Nunito for text), soft glows only, no neon/HUD style.
- Colors, fonts and mood are defined once as CSS variables, so the whole site stays consistent.
- Short, strong titles. Understandable within a few seconds.
- Respect `prefers-reduced-motion`. Fully responsive (desktop, tablet, phone). Fast loading.
- No 3D tilt effects: a soft shadow and a small lift on hover are enough.

## Code rules
- Plain HTML, CSS and JavaScript with no build step, so it works as-is on GitHub Pages.
- Write clear comments: the owner is learning to code.
- Save user data in the browser (`localStorage`), wrapped in try/catch.
- Never use alert/confirm/prompt: confirmations are built into the page (they don't work in the Artifact).

## Working on two computers
- Pull before you start (`git pull`), push when you finish.
- The repository is public: never commit secrets, API keys, `.env` files or personal data.
