# Brig-Ma-lle: revision and school hub

Project notes for every Claude session, on any computer. Read this first.

## What this project is
A website for revision and school. One hub with a home page and one section per subject.

## Decisions already made (do not re-ask)
- Structure: one hub for all subjects (not one site per subject).
- Interface language: French (menus, buttons, labels). Subject content can be in any language.
- Subjects: the owner will add them later. Do not invent subjects.
- Sections (from the owner's sketch, in this order, numbered 1–5):
  1 Brig Maëlle (home), 2 Notes et moyennes, 3 Révision, 4 Minuteurs, 5 Agenda.
- Status: HOME PAGE BUILT (`index.html`). Sections 2–5 are not built yet: their links
  carry `data-soon` and show a "bientôt" message. When a page is ready, create it
  (e.g. `notes.html`) and remove `data-soon` from its links (menu + triangle).

## Files
- `index.html`: home page (side menu + title + 5 rounded triangles, as in the sketch).
- `css/style.css`: shared styles: design tokens (colors, fonts), menu, theme button, toast.
- `css/home.css`: home page only (title, triangles, phone hexagon layout).
- `js/common.js`: shared: theme (saved), toast, "coming soon" links, shortcuts 1–5 and T.
- `js/home.js`: home page only: greeting, date, school year.
- New pages reuse the same menu HTML, `style.css` and `common.js`.
- The owner also views the page as a claude.ai Artifact. To update it, inline the CSS and JS
  into one file without `<html>/<head>/<body>` tags and republish to the same Artifact.

## Decided for "Notes et moyennes" (section 2, not built yet)
- Grades are out of 6.
- The school year has 2 semesters (an average per semester + the year average).
- Subjects: the owner adds them on the page ("Ajouter une matière"), saved in the browser.

## Button 1 "Brig Maëlle"
- The owner finds it useless as a plain "you are here" home tile. Ideas were proposed;
  wait for the owner's choice before building anything for it.

## Planned features (build later, when asked)
- Flashcards (flip, mark "known" / "to review", saved progress)
- Quizzes (multiple choice and type-the-answer, with a score)
- Revision notes (summary pages with search and a table of contents)
- Study timer (Pomodoro) and exam countdown

## Design rules
- Dark mode by default, with a light mode toggle.
- Colors: dark red → magenta (each section has its own hue: 350, 342, 334, 326, 318).
- KEEP IT SIMPLE. The owner said the first version was "overkill". No floating shapes,
  no things moving in every direction, no mouse-follow effects, no stacked animations.
  One gentle intro fade at most, and a small lift on hover. When in doubt, do less.
- It is a school site: fun and friendly, NOT a "gaming" look. Slightly rounded shapes,
  round fonts (Fredoka for titles, Nunito for text), soft glows only, no neon/HUD style.
- Simple and professional, but fun: a few colorful accents (soft highlights, gradients).
- Colors, fonts and mood are defined once as CSS variables, so the whole site stays consistent.
- Short, strong titles. Understandable within a few seconds.
- Smooth 60 fps animations. Respect `prefers-reduced-motion`.
- Fully responsive (desktop, tablet, phone). Fast loading, no heavy files.
- No 3D tilt effects: a soft shadow and a small lift on hover are enough.

## Code rules
- Plain HTML, CSS and JavaScript with no build step, so it works as-is on GitHub Pages.
- Write clear comments: the owner is learning to code.
- Save user progress in the browser (`localStorage`), wrapped in try/catch.

## Working on two computers
- Pull before you start (`git pull`), push when you finish.
- The repository is public: never commit secrets, API keys, `.env` files or personal data.
