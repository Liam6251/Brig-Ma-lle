# Brig-Ma-lle: revision and school hub

Project notes for every Claude session, on any computer. Read this first.

## What this project is
A website for revision and school. One hub with a home page and one section per subject.

## Decisions already made (do not re-ask)
- Structure: one hub for all subjects (not one site per subject).
- Interface language: French (menus, buttons, labels). Subject content can be in any language.
- Subjects: the owner will add them later. Do not invent subjects.
- Status: NOT BUILT YET. Do not start building until the owner says so.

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
- Save user progress in the browser (`localStorage`), wrapped in try/catch.

## Working on two computers
- Pull before you start (`git pull`), push when you finish.
- The repository is public: never commit secrets, API keys, `.env` files or personal data.
