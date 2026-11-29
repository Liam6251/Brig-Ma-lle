# Brig-Ma-lle: revision and school hub

Project notes for every Claude session, on any computer. Read this first.

## What this project is
A website for revision and school. One hub with a home page and one section per subject.

## Decisions already made (do not re-ask)
- Structure: one hub for all subjects (not one site per subject).
- Interface language: French (menus, buttons, labels). Subject content can be in any language.
- Subjects: the owner will add them later. Do not invent subjects.
- Status: home, Agenda and Révision are built (see "What is built" below). Build other parts only when the owner asks.

## What is built
- `index.html`: home with two tiles (Agenda, Révision).
- `agenda.html` + `js/agenda.js`: big calendar, **month and week views** (remembered). Big "Test" button opens a form: date, branche, titre, description, and a "Mettre dans révision" switch. Branches are created by the owner (+ button or "Branches" window), never invented. Shortcuts: T, ← →, M / S.
- `revision.html` + `js/revision.js`: tests marked "Mettre dans révision", grouped by branche, as cards. A card opens `fiche.html?id=<test id>`.
- `fiche.html` + `js/fiche.js` + `js/draw.js`: one revision sheet with 3 tabs:
  - "Révision par Liam": placeholder, the owner will write this content later.
  - "Notes" (the most important part): two modes, "Écrire" (formatted typed text) and "À la main" (handwriting with finger, stylus or mouse: pen with pressure, highlighter, eraser, colors, sizes, undo/redo, paper types incl. "Tableau", several pages, full screen, palm rejection when a stylus is detected). Autosaved.
  - "Documents et photos": add files or take a photo; big photos are shrunk before saving; viewer and delete.
- Shared: `css/style.css` (all design tokens at the top), `js/common.js` (storage, data, dates, theme, toast), `js/db.js` (IndexedDB).

## Data (saved on the device only)
- localStorage: `bml.branches` [{id, name, color}], `bml.tests` [{id, date "YYYY-MM-DD", branchId, title, description, inRevision, createdAt}], plus small preferences (`bml.theme`, `bml.agendaView`, `bml.drawPrefs`...).
- IndexedDB `brig-ma-lle`: store `notes` (key = test id → {text (HTML), pages [{bg, strokes}], updatedAt}), store `files` ({id, testId, name, type, size, blob, addedAt}).
- Nothing is synced between devices yet.

## Planned features (build later, when asked)
- Flashcards (flip, mark "known" / "to review", saved progress)
- Quizzes (multiple choice and type-the-answer, with a score)
- Revision notes (summary pages with search and a table of contents)
- Study timer (Pomodoro) and exam countdown

## Design rules
- Dark mode by default, with a light mode toggle.
- Simple and professional, but fun: a few colorful accents (glowing highlights, gradients).
- Colors, fonts and mood are defined once as CSS variables, so the whole site stays consistent.
- Short, strong titles. Understandable within a few seconds.
- Smooth 60 fps animations. Respect `prefers-reduced-motion`.
- Fully responsive (desktop, tablet, phone). Fast loading, no heavy files.
- Skip 3D unless the owner asks for it.

## Code rules
- Plain HTML, CSS and JavaScript with no build step, so it works as-is on GitHub Pages.
- Write clear comments: the owner is learning to code.
- Save user progress in the browser (`localStorage`), wrapped in try/catch. Big data (drawings, files) goes in IndexedDB (`js/db.js`).

## Working on two computers
- Pull before you start (`git pull`), push when you finish.
- The repository is public: never commit secrets, API keys, `.env` files or personal data.
