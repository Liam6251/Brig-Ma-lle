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
  - BUILT: home (`index.html`), 1 Mes branches (`branches.html`), 3 Révision (`revision.html`).
  - NOT BUILT: 2, 4, 5. Their links carry `data-soon` and show a "bientôt" message.
    When a page is ready, create it (e.g. `notes.html`) and remove `data-soon` from
    its links (menu on every page + triangle on the home page).
  - NEXT: 2 Notes et moyennes (where she types her grades).

## Grades (decided)
- Grades are out of 6 (Swiss system: 6 = best, 4 = "suffisant", shown as a dashed line).
- 2 semesters. Branch semester average = weighted average of its grades.
  Branch year average = average of its semester averages.
- General average = average of the branch averages, only for branches whose switch
  "Compte dans la moyenne" is on (each branch counts the same). She can switch branches off.
- Numbers are shown with a comma: 4,75.
- Page 1 "Mes branches": add / rename / recolor / delete branches + stats (general average,
  best branch, branch to work on, bar chart). Page 2 "Notes et moyennes": type the grades.

## Révision (decided)
- Branches appear by themselves on the Révision page (from `bm-data`). Click a branch → a panel
  opens ON TOP ("Révision · Français") with its sheets. Click a sheet → the sheet view.
- A sheet ("fiche") = title, optional description, date, linked test, then content made of BLOCKS.
- Liam writes the sheets (with Claude) in `js/revisions.js` → `BM.revisions`. She can't edit them.
- A sheet finds its branch by NAME (`branch: 'Français'`), ignoring capitals/accents,
  because branch ids are random and only exist in her browser.
- Block types: heading, text, list, steps, definition, remember, example, warning, tip,
  vocab, question. Text supports **bold** and ==highlight==. Full guide at the top of `js/revisions.js`.
- `BM.revisionExample` = a sheet showing every block. Its "Voir un exemple de fiche" button is
  HIDDEN (owner asked): `BM.revisionSettings.showExample = false`. Keep it as a model for new sheets.
- Address: `revision.html#branche-ID` / `#fiche-ID` (back button works).
- LATER (Agenda): when she adds a test, link it to a sheet. Hook = `testOf(sheet)` in `js/revision.js`.
  For now `test` and `date` are written by hand in the sheet.

## Shared data (`js/data.js`)
- Saved in localStorage under `bm-data`:
  `{ version: 1, branches: [{id, name, hue, counts}], grades: [{id, branchId, semester, value, weight}] }`
- `BM.data` gives: load, save, makeId, branchStats, generalAverage, format.
- Deleting a branch also deletes its grades.

## Files
- `index.html` + `css/home.css` + `js/home.js`: home page (title + 5 rounded triangles, hexagon on phones).
- `branches.html` + `css/branches.css` + `js/branches.js`: page 1 "Mes branches".
- `revision.html` + `css/revision.css` + `js/revision.js`: page 3 "Révision".
- `js/revisions.js`: the CONTENT of the revision sheets (written by Liam).
- `css/style.css`: shared: tokens (colors, fonts), menu, page layout, buttons, fields, switch, toast.
- `js/common.js`: shared: theme (saved), toast, "coming soon" links, shortcuts 1–5 and T.
- `js/data.js`: shared data (branches + grades) and average math.
- Every page repeats the same menu HTML and icon list (no build step). Keep them in sync.
- The owner views the site as a claude.ai Artifact:
  https://claude.ai/artifact/WiEKzZctvo4LotNnzCtRz1
  `tools/build_artifact.py` inlines the CSS/JS (main page without <html>/<head>/<body>,
  other pages as full documents).
  Build: `python3 tools/build_artifact.py . OUT branches.html revision.html`. Republish to the SAME Artifact URL, with the other pages as `files`.

## Planned features (build later, when asked)
- Flashcards (flip, mark "known" / "to review", saved progress)
- Quizzes (multiple choice and type-the-answer, with a score)
- Revision notes (summary pages with search and a table of contents)
- Study timer (Pomodoro) and exam countdown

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
