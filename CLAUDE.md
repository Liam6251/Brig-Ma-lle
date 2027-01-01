# Brig-Ma-lle: revision and school hub

Project notes for every Claude session, on any computer. Read this first.

## EVERY CHANGE GOES LIVE (owner's rule, 2026-11-30)
- The owner works LOCALLY in this folder (`C:\Users\liamk\Claude\Projects\Brig-Ma-lle`, a clone of
  github.com/Liam6251/Brig-Ma-lle). Maëlle uses the online site: https://liam6251.github.io/Brig-Ma-lle/
- **After every change he asks for: check the page still loads without console errors
  (`node tools/serveur.js` → http://localhost:5174), then commit and push to `main` right away.**
  Don't ask first, don't leave work uncommitted. GitHub Actions (`pages.yml`) puts it online in
  about 1 minute; her open site picks it up on the next reload.
- Shortcut for him: `.\publier.ps1 "ce que j'ai changé"` in PowerShell from this folder.
- Before starting: `git pull` (Claude cloud sessions may have pushed `claude/...` branches that
  `sync-main.yml` merged into main).
- Her data (notes, tests, settings...) is NOT in the code: it lives in her Firebase account (see
  ACCOUNT + SYNC below), so publishing a new version never erases anything of hers.

## What this project is
A website for revision and school, for Maëlle (a student). One hub: a home page and one page per section.

## Decisions already made (do not re-ask)
- Structure: one hub for all subjects (not one site per subject).
- Interface language: French (menus, buttons, labels). Subject content can be in any language.
- Subjects are called "branches" (Swiss word). Do not invent branches: she adds her own.
- Sections, in this order, numbered 1–4 (keys 1–4 open them):
  1 Examens et moyennes, 2 Révision, 3 Minuteurs, 4 Agenda.
  (Section 1 was "Notes et moyennes" until the owner renamed it on 2026-12-03; the file stays
  `notes.html`, the code stays `grades.*`.)
  ("Mes branches" was REMOVED by the owner: everything about branches is in Examens et moyennes.)
  The logo + "Brig Maëlle" at the top of the menu links to the home page.
  Plus a "Réglages" page (`reglages.html`), linked at the bottom of the menu and by the gear
  in the top bar (key ","). Not numbered.
- Status:
  - ALL PAGES BUILT: home (`index.html`), 1 Examens et moyennes (`notes.html`), 2 Révision
    (`revision.html`), 3 Minuteurs (`minuteurs.html`), 4 Agenda (`agenda.html`).
    `data-soon` (in common.js) stays available for future pages.

## Look and shell (owner asked: "10x better", "more stylish, less chunky", then "Apple style, less
   square, a bit 3D, smooth entrances")
- FONT, Apple style: -apple-system (San Francisco) on Apple devices, Inter (Google Fonts,
  opsz + wght 400..800) everywhere else. Text letter-spacing −0.011em, headings 700 and tight.
- PAGE HEAD on every section: colored eyebrow (section name, gradient text) + big TAGLINE in 2 parts
  ("Tes notes. Tes progrès.") + soft subhead. js/common.js splits the title into words
  (`.w`, they come in one by one, blurry → sharp) and puts the part after the first ". " in
  `.grad` (bright accent gradient, each word carries it).
- Rounder corners (panels ~22 px, cards 22–30 px), PILL buttons, thin rings (stroke 6).
- DEPTH / 3D: layered soft shadows + light top edge on panels; blocks enter with a small 3D tilt
  (perspective + rotateX); blocks BELOW the screen get `.reveal` and come in when scrolled to
  (IntersectionObserver, once); cards tilt a little towards the mouse (`.is-tilting`, max ~4°,
  mouse only). Smooth scrolling. All off with Animations "Réduites" / prefers-reduced-motion.
- OPENING ANIMATIONS (owner: "things open up smoothly, Apple style"), ease `--ease-apple`:
  windows (`dialog-in`: up from below, depth, blur → sharp; backdrop fades), and they CLOSE softly
  too (js/common.js wraps HTMLDialogElement.close: `.is-closing` 0.22 s, then real close);
  tab contents `pane-in`; Révision branch panel `panel-open` (unrolls from the top); big photo and
  full-screen board `zoom-in`; Agenda calendar slides in on each change.
- NO JUMPS ("no teleporting", owner): (1) `BM.vt(fn)` (js/common.js) runs a redraw inside a View
  Transition (cross-fade, 0.38 s). Each page's main click handler wraps the buttons that redraw the
  page (`const smooth = ... ? BM.vt : ...`), plus back/forward and the theme button.
  NEVER wrap actions that need a real click right away (file picker, sound start, dialogs).
  (2) SLIDING PILLS: every `.seg`, `.tabs`, `.filters` gets a `<span class="slider">` that slides to
  the button with aria-checked / aria-selected="true" (MutationObserver in js/common.js).
  (3) Every link / button / field has a default soft transition (`:where(...)` in style.css);
  tilted / lifted cards come back slowly.
- PRESS ANIMATION (owner: "when I click it doesn't teleport, smooth press"): js/common.js adds
  `.is-pressed` on pointerdown (sinks to 95.5 % in 0.12 s, a bit brighter) and `.was-pressed` on
  release (springs back, --ease-spring 0.55 s). Buttons, links, tabs, pills, cards, calendar days,
  palettes; keyboard Enter / Space too. Home triangles: the `.shard__body` sinks (the face keeps
  floating). Tilted cards keep their angle while pressed.
- SMOOTH 60 FPS (owner: "no frame skips, only soft animations"): animate ONLY transform + opacity.
  No live blur on big or many elements (background clouds are radial gradients, no filter; no
  backdrop-filter on panels, only on the menu / top bar). CASCADE (style.css): children of tabs,
  lists and grids arrive one after the other (`soft-in`, 50 ms apart) — pure CSS, replays when shown.
  Do NOT add containers that redraw on every input (they would flicker): e.g. .results, .rev-branches.
  Button groups with a sliding pill must be updated IN PLACE (aria-checked), never re-drawn with
  innerHTML, or the pill jumps (see `segOnce` in grades.js). Scroll reveal: wide selector list,
  revealed in reading order; card MORPH (`bm-morph` view-transition-name) from the clicked card to
  .gview-head / .fiche-head / .rev-panel.
- SIGNATURE: "Brig Maëlle" (home title + menu name) uses Corinthia (Google Fonts, `--font-sign`);
  on the home page it is "written" from left to right (clip-path animation `sign`).
- 7 PALETTES (Réglages → Couleurs, list in `BM.PALETTES` js/common.js + rules in style.css):
  Framboise (--h1 348 / --h2 322), Océan (205 / 172), Lavande (266 / 316), Menthe (160 / 190),
  Coucher de soleil `soleil` (22 / 336), Minuit (230 / 262), Noir et blanc `mono` (--sat 0, gray
  accents darkened so white text stays readable, own light-theme rule).
  Every color is built from --h1 / --h2, in dark AND light. COLOR STRENGTH: every
  hsl(var(--h1|--h2) S% …) is written hsl(… calc(S% * var(--sat, 1)) …); hsl(var(--hue) S% …) uses
  var(--hs, 1), and rules that set a palette-derived --hue also set `--hs: var(--sat, 1)` (branch
  colors keep --hs 1 = always in color). Write NEW colors the same way, or "Noir et blanc" breaks.
  `--bad` = always red (bad grades), `--ok` = green. Never hard-code the accent: use the tokens.
- Shell: floating glass side menu (desktop) with a highlight that slides to the hovered / active
  section (`.nav__indicator`, js/common.js), "Rechercher" button, "Réglages" link; thin floating
  rail on tablet; floating bottom dock on phone. Top bar on every page: back link (or greeting on
  home), Rechercher (Ctrl K), gear (Réglages), theme button.
- Background: 3 soft color blobs that drift slowly (`.blob`), a dot grid fading down, light grain.
- Animations: blocks rise in one after the other on page load, cross-page fade (View Transitions),
  small hover lifts. All off with Réglages → Animations "Réduites" or prefers-reduced-motion.
- SEARCH WINDOW (Ctrl K, / or buttons, js/common.js): pages, actions (add grade / test / branch,
  theme, palettes), her branches (notes + révision) and tests. ↑ ↓ Enter, Escape.
- HOME = "ORBITE" by default (owner chose idea 3 "3D orbit"): the 4 sections are glowing 3D spheres
  turning slowly around her name (big screens: the name is IN the orbit, `.stage.is-around`; phones
  < 640 px: name on top, orbit under it with a soft "sun"). js/home.js part 5 places them every frame
  (ellipse, front = bigger + in front of the name with z-index > 50, back = smaller/darker behind;
  only transform/opacity; pauses off-screen). Hover = sphere grows + orbit stops; drag sideways =
  spin (with inertia, a tap still opens); Tab = the focused sphere glides to the front. Each sphere
  shows a live info (moyenne, tests à réviser, minutes today, next test). Reduced motion = no turning.
  Réglages → Apparence → "Accueil": Orbite / Triangles (`home` setting → `data-home` on <html>, set in
  the <head> script of EVERY page and in js/common.js). The triangles stay available.
- Home with "Triangles": title, then the 4 BIG triangles AT THE TOP, then "Aujourd'hui" UNDER them
  (next test, general average of the current semester, minutes studied today vs goal; can be hidden
  in Réglages). Triangles float gently.

## Comfort features (QoL, added in the "polish everything" pass)
- UNDO AFTER DELETE: `BM.toast(msg, { action: 'Annuler', onAction, onClose(undone), duration })`
  (js/common.js) shows a button in the message (6 s); Ctrl+Z does the same while it is shown.
  Used for: grade, branch (with its grades/tests), test (Agenda), document (Révision), board page.
  Things in IndexedDB (notes, photos) are deleted only in onClose when NOT undone. Use this pattern
  for every new delete. Never use alert/confirm.
- Forms remember the last branch used (`bm-last-branch`) for "Nouvelle note" and "Nouveau test".
- Backup reminder on the home page: data exists and no backup for 14 days (`bm-last-backup`, set
  when she copies the backup in Réglages) → message "Sauvegarder" (at most every 3 days,
  `bm-backup-nag`) that opens reglages.html#donnees.
- Home orbit: a test today/tomorrow → Agenda and Révision spheres pulse (`.orb__pulse`).
- Grade table: test title in each cell, "+" at the end of each semester row (`data-gv-add-sem`).
- "?" = shortcuts list (Réglages #raccourcis). Phones: browser bar color follows the page background.
- UNDO MESSAGE: 8 s, a bar shows the time left (`.toast__bar`), it waits while the mouse / focus is on it.
  Also after "Remettre à zéro", "Tout effacer" (IndexedDB deleted + reload only if not undone),
  "Mode léger", "Remettre l'apparence", "Tout réparer", "Revenir ici" (copies).
- "RETOUR / SUIVANT" (owner asked: big, always visible): js/common.js part 8b adds `.navpill` bottom-left
  on every page. Since 2027-01-01 it is IN THE MENU, never on the page (on the iPad it covered buttons:
  "overlapped stuff"): ≥ 1180 px = bottom of the side menu; 821–1179 = round arrows in the thin menu;
  ≤ 820 = left of the bottom dock, which shrinks (`--room-back`, `--room-notes` on <body>, classes
  has-navpill / has-navfwd / has-fab); ≤ 600 = round, arrow only. Same places for `.notes-fab`.
  "← Retour" when there is a step back INSIDE the site, "→" only after going back. Steps are counted:
  `history.state.bmDepth` + sessionStorage `bm-nav-cur` / `bm-nav-max`; history.pushState and
  replaceState are wrapped so every page's own pushState keeps working. Hidden on the full-screen board.
- AUTOMATIC COPIES: js/common.js part 3b saves bm-data / bm-timer / bm-grade-goals once a day
  (first visit of the day = state BEFORE today's changes) in `bm-snapshots` (7 days, drops the oldest
  if the browser is full). `BM.snapshots.list()`. Réglages → Données lists them ("Revenir ici").
- RÉGLAGES QoL: search box (filters rows / groups, accents ignored, `data-k` = extra keywords);
  Données: protection (navigator.storage.persist + space used), backup as FILE or text, with her
  written notes + drawings (IndexedDB "notes" store, `NDB.allNotes` / `putNotes`; photos not
  included), "Dernière sauvegarde" (orange after 14 days), restore PREVIEW while pasting + "Revenir à
  avant" for 7 days (`bm-before-restore`), automatic copies, export grades for Excel (.csv with ";"
  + BOM, or tab-separated copy). New group DÉPANNAGE: "Vérifier mes données" (finds and repairs:
  missing lists, duplicate ids, nameless/colorless branches, grades/tests whose branch is lost →
  moved to a "Branche récupérée" (never deleted), grades outside 1–6, unknown type, missing
  semester/date/title), "Mode léger", "Remettre l'apparence", and FAQ answers (details/summary).
  The search window (Ctrl K) also offers: sauvegarder, copie d'hier, vérifier, mode léger.
- `.main` has `overflow-x: clip` (3D entrances never make the page scroll sideways).

## ACCOUNT + SYNC (owner asked: "she signs in once, same data on phone and computer", like his
   "langue des signes" site → FIREBASE, e-mail + password)
- `js/cloud-config.js` = `window.BM_FIREBASE` (public web config, NOT a secret; empty = account off,
  the site works on the device only). `js/cloud.js` loads Firebase 10.12.2 "compat" from jsdelivr
  (only when configured), on EVERY page right after common.js. Setup guide: `docs/firebase-setup.md`.
- LOCAL FIRST: pages still use localStorage. cloud.js wraps Storage.prototype.setItem/removeItem: a
  change to a SYNC_KEYS key (bm-data, bm-timer, bm-grade-goals, bm-settings, bm-agenda-view,
  bm-grades-period, bm-board-tools, bm-last-branch) notes its time in `bm-sync-meta` and is sent
  1,5 s later (and at once when the tab is hidden) to Firestore `users/{uid}/brig/state`
  `{ keys: { key: { v, t } } }` with set(..., {merge:true}) (only the changed keys). onSnapshot =
  live: for each key the newest `t` wins; new data from another device → toast + soft reload when she
  is not busy (no dialog / field / full-screen board). First sign-in on a device that had other data:
  a copy goes to `bm-before-restore` (Réglages → "Revenir à avant").
- Notes + drawings (IndexedDB) → `users/{uid}/brig_notes/{key}` `{ key, json (text: Firestore refuses
  lists in lists), deleted, t }`; NDB.saveNotes / deleteKey are wrapped; full compare on load
  (pullNotes). > 900 KB → stays local (toast). Photos are NOT synced yet.
- UI: sign-in window (built by cloud.js, `.auth`): "J'ai un compte / Créer un compte", show password,
  "Mot de passe oublié ?" (Firebase sends the e-mail), "Continuer sans compte" (sessionStorage
  `bm-auth-skip`). Opens by itself when signed out, NOT inside the claude.ai preview (iframe).
  Errors in French (`niceError`). Verification e-mail sent at sign-up. Stays signed in (LOCAL).
  Cloud button in every top bar (dot: green ok, pulsing = sending, orange = offline/problem).
  Réglages → first group "Compte" (`data-account`): state, e-mail, last sync, Synchroniser maintenant,
  Se déconnecter (data stays on the device).
- Firestore rules: users/{uid}/brig/** and brig_notes/** only for request.auth.uid == uid.
- LIVE (2026-11-30): uses the SAME Firebase project as the sign language site (`lsf-maelle`), so one
  e-mail + password works on both sites. The project's rules hold BOTH sites (`firestore.rules` here
  is the full file): if you change them, paste the whole file in Firebase → Firestore → Règles, never
  only the Brig part (that would break the sign language site). Authorized domains already include
  localhost and liam6251.github.io. Local test: `node tools/serveur.js` → http://localhost:5174.
- The claude.ai Artifact probably cannot reach Firebase (blocked): the account is for GitHub Pages.

## Réglages (decided)
- Saved in localStorage `bm-settings` via `BM.settings` (js/common.js: get / set / all / reset).
  The <head> script of EVERY page applies them before drawing (data-theme, data-palette,
  data-text, data-motion, data-bg, data-density on <html>). Keep it the same on every page.
- Groups: Apparence (palette cards, Thème Sombre / Clair / Auto, Taille du texte = `zoom` on
  .content, Animations, Fond animé, Espacement), Profil (prénom, résumé du jour), École (début du
  semestre 2 → grades.js), Minuteur (durée de la pause, son, vibration → minuteurs.js), Agenda
  (affichage de départ = `bm-agenda-view`), Révision (mode des notes → revision.js), Données
  (counts, copy backup, restore from text / file, reset settings, erase everything in 2 clicks),
  Raccourcis, À propos.

## Grades (decided)
- Grades are out of 6 (Swiss system: 6 = best, 4 = "suffisant", shown as a dashed line).
- 2 semesters. Branch semester average = weighted average of its grades.
  Branch year average = average of its semester averages.
- General average = average of the branch averages, only for branches whose switch
  "Compte dans la moyenne" is on (each branch counts the same). She can switch branches off.
- Numbers are shown with a comma: 4,75.
- EVERYTHING about branches and grades is in "Examens et moyennes" (owner asked):
  add / rename / recolor / "compte dans la moyenne" / delete branches, the 3 boxes (general average,
  best branch, branch to work on), the comparison bar chart, the grades.
  The old "Mes branches" page was deleted.

## Examens et moyennes (decided)
- Design inspired by a grades screen the owner liked (NOT a copy): filter pills with counts
  (Toutes / Insuffisantes < 4 / À surveiller 4–4,49 / Sans note), one card per branch with a colored
  folder TAB on top, glow in the branch color, ring (full = 6), pills: "bulletin" (average rounded
  to the TENTH, owner asked 2026-11-30: 4,75 → 4,8), trend (how much the LAST grade moved the average), (no "Petits tests": owner removed small tests),
  "Dernière : 4,5 · 5 oct. · 2 notes".
- Period: Semestre 1 / Semestre 2 / Année (saved in `bm-grades-period`; default = current semester).
  Semester 1 = August → January, semester 2 = February → July (auto from the date, can be changed).
- Top: period + 3 boxes (Moyenne générale with bulletin, Meilleure branche, À travailler), all for the period.
  Bottom: "Comparaison" (one bar per branch, 1 → 6, dashed line at 4).
- BRANCH COLORS (owner asked for more): a branch color is only a hue (0–359). The window shows
  17 dots (the 8 first colors kept with the same numbers + 9 new), a "custom" rainbow dot and a
  rainbow SLIDER for any hue, a small ring on colors already used (or within 8° of one), and a live
  PREVIEW (name + pill + ring). New branches get the first free color (classic 8 first).
- Branches: dashed card "+ Ajouter une branche" at the end of the grid (filter "Toutes") and a
  ✎ "Modifier" button on the branch page → window (name, 17 colors + any color, switch "Compte dans la moyenne
  générale", Supprimer with confirmation; deleting also removes its grades, tests and their notes/photos).
  `notes.html#nouvelle-branche` opens the "new branch" window (used by links on other pages).
- Big "Note" button → form: branch, grade (typed, comma OK, or quick buttons 3…6), type
  Test ×1 / Examen ×2 (= weight; "Petit test ×½" REMOVED 2026-11-30, she has none: its button only shows to edit an old ×½ grade), quick buttons 1 … 6 by ½ (owner asked: grades below 3 too), optional link to a past Agenda test (fills title
  + date), title, date, semester.
- Click a card → BRANCH PAGE (`notes.html#branche-ID`, Escape / back button = all branches):
  3 boxes S1 / S2 / Année (average + bulletin; clicking one = choose the period) and 4 TABS:
  1. "Mes notes": wide "+ Ajouter une note" + "Progression" chart (SVG: line = average after each
     grade, dots = grades, dashed = 4) + 4 facts (best, lowest, count, exams average) + list
     "Mes notes" (newest first; touch / ✎ = change, trash = delete at once with "Annuler").
  2. "Toutes les notes": a TABLE LIKE EXCEL (owner asked): one row per semester of the period, grades
     from left to right (oldest first) with date + weight (×½ / ×1 / ×2), the semester average in the
     LAST column (+ bulletin); in "Année" a last row "Année". Click a grade = change / delete.
     First and last columns are sticky (stay when it scrolls sideways). Code: `sheetHtml()` in
     js/grades.js, section 6 of css/grades.css. The owner wants this table ONLY here, NOT on the
     main Notes page (a "Cartes / Tableau" switch there was removed).
  3. "Et si…": up to 4 imaginary grades (slider + type), shows before → after for semester average,
     bulletin, year and general average. Nothing is saved (computed on a copy of the data).
  4. "Objectif": choose the bulletin wanted (buttons 4 … 6 + "− 0,1 / + 0,1" for any tenth → average ≥ target − 0,05), 1/2/3 tests, type →
     grade needed = (need × (weights + new) − points) ÷ new. Saved per branch in `bm-grade-goals`.
  "Et si…" and "Objectif" use the chosen semester (Année → the current semester).
- Grade: `{ id, branchId, semester, value, weight, date, title, testId, createdAt }`. Averages use
  `BM.data.branchStats` / `generalAverage`. N = new grade.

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
- 3 TABS at the top (owner asked 2026-12-14): "Tests" (as before), "Devoirs" (homework), "Autres"
  (simple things to do: rendez-vous, tâches… NO branch, owner asked 2026-12-14). Tab = what the big button adds, what the calendar shows big, the
  right list. Number on each tab (tests coming / devoirs to do, red if late / autres in 7 days).
  Last tab in `bm-agenda-tab` (device); address `#tests` `#devoirs` `#autres` (replaceState).
- DEVOIRS NEVER SHOW TESTS (owner asked): `tabKinds()` = devoirs + autres there (calendar, dots, day
  panel, "Tout afficher", legend). Other tabs see every kind.
- AUTRES LOOK DIFFERENT (owner: "random things", must stand out): STICKY NOTES (end of css/agenda.css):
  tinted with the theme hue, folded corner, theme tag, "fait" box top right, in a grid
  (`.ag-list--notes`, each note a little turned, straight on hover); tab icon `i-note`; calendar
  chips = mini notes.
- Saved in bm-data (synced, backups, copies): `homework: [{ id, branchId ('' = none), title, details,
  date (due), done, doneAt }]`, `tasks: [{ id, theme, title, details, branchId (optional), date,
  time ('' or 'HH:MM'), repeat 'none'|'week'|'2weeks'|'month', until, done, doneDates [], skip [] }]`.
  `D.load()` keeps every list (and unknown keys): never drop them when saving.
- All 3 kinds are "items" in js/agenda.js part 3 (`itemsOn`, ref `kind:id(:day)`). Repeating autres
  are expanded on the fly (`occursOn`; month on the 31st → last day of short months); ticking one
  occurrence = doneDates, deleting "Ce jour seulement" = skip.
- Devoirs/autres have a round "fait" box (ticks at once, list re-sorts 0.7 s later in a View
  Transition; all devoirs of a day done → "Bravo" toast). Right list grouped En retard / Aujourd'hui /
  Demain / 7 prochains jours / Plus tard, "Afficher plus", folded "Devoirs faits" / "Faits" / "Tests
  passés" (+ "Effacer les … faits" with Annuler). Devoirs: bar "Cette semaine : 3 faits sur 5".
  Autres: theme filter pills (updated in place). The day panel shows EVERY kind of that day.
- Themes: 7 ready-made with a hue (Rendez-vous, Tâche, Sport, Musique, Famille, Amis, Anniversaire)
  + her own typed themes (hue from the name). Devoirs: branch optional ("Aucune" pill); Autres: no
  branch field at all (old saved branchId ignored, saved as ''). New devoir defaults
  to tomorrow (or the chosen later day). Quick dates under every date field.
- Calendar QoL: click the title = month picker (12 months + count); "Tout afficher" (`bm-agenda-all`,
  device) shows all kinds big, otherwise other kinds = tiny faint dots; legend + tip; swipe the grid
  (touch / pen) = next / previous; drag a chip / card onto a day (mouse) = move it (Annuler);
  "Semaine 51" in the week title; week view becomes one day per row under 900 px; N = new thing of
  the tab; ← → on the tabs = change tab. "Aujourd’hui" rests when today is shown and chosen.
- Links: `#devoir-ID`, `#tache-ID`, `#nouveau-devoir(-BRANCHID)`, `#nouvelle-tache` (+ the old ones).
  Search (Ctrl K) lists devoirs to do and autres to come; notifs.js: "Devoir pour demain", "Demain à
  14:30 : Dentiste"; home orbit: "Test demain · 2 devoirs". Deleting a BRANCH keeps its devoirs /
  autres (branch removed, put back by Annuler). Réglages counts + "Vérifier" know both lists.
- Month view and week view (choice saved in `bm-agenda-view`). Weeks start on Monday.
- Big "Test" button → form (`<dialog>`): branch, title, description (optional), date,
  switch "Mettre dans Révision" (on by default). Click a test = change / delete it.
- Tests are saved in `bm-data.tests`. Deleting a test also deletes its notes and photos.
- OBJECTIFS of a test (owner asked 2026-12-14): field in the test form under the description: text
  (`test.objectives`, synced with bm-data) + photos / PDF of the objectifs sheet (`js/objectifs.js`,
  `BM.objectifs`: IndexedDB files key `obj:test:ID`, shrunk to 2000 px, synced by cloud.js part 4b,
  which now also downloads on the Agenda page). A NEW test gets its id when the form opens
  (`editing.goalId`): photos are saved at once and thrown away if she closes without saving.
  `test.objPhotos` = count (pill "Objectifs · 2 photos" on cards). Add: tile, paste, drop. Tap = big view
  (← →), × = "Retirer ?". Révision test page shows them in `.goals-box` under the description.
  deleteKey('test:ID') also removes `obj:test:ID` files. CSS at the end of css/style.css.
- Links: `agenda.html#test-ID` opens that test, `agenda.html#nouveau-BRANCHID` = new test for that branch.

## Révision (decided)
- Hub, from top to bottom: page head, "PROCHAINS TESTS" (a row of tall cards you can swipe,
  scroll-snap: date square, countdown, branch, title, Liam status; every coming test in Révision),
  the panel of the chosen branch, then the branch cards. The test view has a colored banner
  (branch color) and Apple-like pill tabs. New-look rules are at the END of css/revision.css.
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
     "ÉCRIRE" = THE NOTEBOOK (owner asked for QoL + "nicer page", 2026-11-30; js/revision.js part
     6b, `.notebook` CSS): a CONTENTEDITABLE box that is only a VIEW of a model (2026-12-02):
     `notes.text` (plain text as before, U+FFFC = one picture anchor) + `notes.marks`
     ([start, end, 'c'|'h'|'i', value]: text color / Stabilo / picture id), read back on every
     input, redrawn after our own edits, OWN undo / redo (200 steps, pictures included). API for
     other files = `BM.notebook` (documented at the top of part 6b). Lined page with a pink
     margin line, grows with the text (no inner scroll), sticky glass toolbar (44 px buttons,
     labels hidden < 760 px): Liste / 1, 2, 3 / À cocher / Titre (CAPITALS toggle) / Couleur /
     Stabilo / retrait ⇤ ⇥ / → / date du jour / Image (see PHOTOS IN NOTES) /
     A− A+ (5 sizes, `bm-notes-type`, device only, tablet starts bigger) /
     Agrandir (full screen, Escape closes, `body.board-open`). Smart typing: "- " or "* " → "• ",
     "[] " → "☐ ", "[x] " → "☑ ", "->" → "→", "=>" → "⇒"; Enter continues a list (numbers +1,
     new ☐), Enter on an empty item ends it; Tab / Shift+Tab indent list lines; tap ☐ = ☑.
     Our own changes edit the model then redraw (never execCommand). Toolbar
     pointerdown is prevented (the tablet keyboard stays open). Word + ticked-box count below.
     Save state = a pill (green, pulsing dot while saving). Board bar / paper restyled to match.
     "DESSINER" (owner asked 2026-12-02: "a version that combines both"): colored first button of
     the notebook bar (then labelled "Taper"). A second BM.createBoard in OVERLAY mode
     (js/revision.js part 6c, `.board--overlay`): transparent layer exactly on the text (inside
     .notebook__page, follows its scroll in "Agrandir"), every À la main tool (pen, highlighter,
     eraser, colors, sizes, ↶ ↷, Touches multiples, trait droit, 2-finger tap undo, palm
     rejection) in a bar under the notebook bar (`.notebook__inkbar`); no zoom / photos / pages /
     Fond: 2 fingers scroll the notes. Off = drawings stay visible, touches go to the text. Saved
     as `notes.ink = { pages: [{ strokes }] }` (1200-wide units, follows the page width); the page
     grows to the lowest drawing (`--nb-ink-bottom`, `.has-ink`). Text buttons rest while drawing.
     While drawing there is always one more empty screen below (padding-bottom 85vh: endless).
     "Agrandir" in Écrire has the same side scroll tab (`.scrolltab--notes`, scrolls the text box).
  3. "Docs et photos": photos / PDF. Big photos are shrunk to 2000 px JPEG before saving.
- Her notes, drawings and files are in IndexedDB (`js/notes-db.js`, database `bm-notes`),
  key `test:ID` or `fiche:ID`. Too big for localStorage. Only on her device.
- The board (`js/board.js`): pen / highlighter / eraser (erases whole strokes), 6 colors that
  follow the theme, 3 sizes, undo/redo, pages, background (carreaux / lignes / vide), "Agrandir"
  (full screen). Strokes are vectors on a fixed 1200×900 board. Stylus pressure is used, and
  once a stylus is seen the palm (touch) is ignored.
  "TOUCHES MULTIPLES" toggle in the toolbar (owner asked; saved in `bm-board-tools.multi`):
  Non (default) = ONE touch writes so she can rest her hand: a big contact (≥ 80 px; was 42, which
  took her firm fingertip for a palm and lost lines) is ignored,
  a touch landing while she writes is ignored, and if the palm landed first and barely moved
  (< 20 board units) the next finger takes over and the palm's mark is removed.
  Oui = every finger draws its own line (eraser stays one finger).
  ZOOM (only when "Touches multiples" = Non): 2 touches that land before she really writes are
  "pending": they landed < 300 ms apart AND (pinch: both moved ≥ 5 px and their distance changed
  ≥ 8 px, or 2-finger move: both moved ≥ 16 px, about the same) → zoom (100–400 %); otherwise once
  one moved 24 px → the one that moved more writes, the other is the palm (a resting hand that
  drifts is NOT a zoom); one lifts first → it was a tap (dot).
  INPUT SAFETY (fix 2026-12-02, "only 1 line in 2–3 registers, ink not under the pen"):
  the canvas is measured itself (not the paper and its 1 px border), position re-read on every
  touch / move, size re-checked at every touch and after any opening animation (`ensureFresh`):
  the board was measured mid-animation and the ink slid away from the pen. A new PRIMARY pointer
  ends any pointer of its kind that lost its "lift" (`forgetStale`, its line is kept). The lift
  point is part of the line. "Trait droit" never fires after a stall (timer late / input pending).
  NOTHING ELSE STEALS THE PEN (fix 2026-12-02, "it stops writing after a few lines, Rechercher
  gets highlighted"): on iPad, quick Pencil taps / long press = Safari's select-word / magnifier /
  Scribble gestures; the Pencil then moved a text selection instead of writing. Now: touchstart /
  touchmove / touchend preventDefault on the canvas (passive: false), any page selection is
  removed and a focused text field blurred at each board touch (`guardOutside`), `selectstart`
  is blocked while she writes (+ 0,8 s), no dblclick / gesturestart. Saves (revision.js
  `saveWhenIdle`) and cloud pushes (cloud.js queueNote) WAIT while the pen is down
  (`window.__bmBoardBusy`). Strokes are simplified at the lift (Douglas–Peucker 0,35 unit: same
  look, 2–3× fewer points) and drawn as one cached filled shape each (see LINE LOOK). Canvases are capped
  at 12 M pixels (iPad blanks bigger ones).
  ENDLESS PAGES (owner asked 2026-12-02: "infinite pages, 2 fingers scroll, a scroll tab on the
  side, like Notes on the iPad"): the paper is a fixed WINDOW (4:3, or the whole screen in
  "Agrandir") and the page scrolls inside it (view.y). `page.h` = how far down she wrote (grows by
  whole squares at each stroke / photo, up to 60 screens, saved); `scrollH()` = page.h + one more
  empty screen, so writing lower always makes more room. Pages (arrows) still exist. Scrolling:
  2 fingers (no stylus: the pending → gesture code; with a stylus: `scrollTouches`, only 2 fingers
  that land < 400 ms apart, never a palm, never while the pen writes; pinch = zoom), the wheel
  (Ctrl = zoom; at the top / end the web page scrolls on), or the SIDE SCROLL TAB
  (`BM.scrollTab`, js/board.js: thin pill on the right, grows while scrolling, drag it, tap above /
  below = one screen). Only visible strokes are drawn (`boxOf` cache). Old tall pages now scroll.
  "FOND" button (replaces the old select; owner asked 2026-12-02): pattern Carreaux / Lignes /
  Points / Uni + paper color Comme le thème / Noir / Bleu nuit / Tableau vert / Blanc / Crème /
  Bleu ciel / Rose pâle. Saved per note (`board.bg`, `board.paper`); new notes start with the last
  choice (`bm-board-tools.lastBg / lastPaper`). `data-paper` + `data-tone` (dark / light) on the
  .board: the ink colors follow the paper (white ink on black paper, dark ink on white).
  Ctrl + wheel / trackpad pinch zooms on a computer, the wheel moves when zoomed. "150 %" pill in
  the corner = back to 100 %. A new test opens at 100 %. Canvas transform + CSS vars --z/--px/--py
  (background squares follow).
  SMOOTH INK, "LIKE NOTES ON THE iPAD" (owner asked 2026-12-03: "smoother, high Hz, 10x better"):
  - Every coalesced move is used; `inkPoint()` softens the stylus pressure (EMA), gives finger /
    mouse a SPEED pressure (slow 0.56 → fast 0.42) and a soft smoothing for a finger when slow.
    A move < 1.2 units is not saved but drawn as `d.tail` (the line always reaches the tip).
  - PREDICTION (`predictTail`): getPredictedEvents or the speed of the last 40 ms, 14 ms ahead
    (+ up to 8 ms when the frame is painted later than the move: it is computed in drawLiveNow),
    max 12 units, only on the live layer, gone 45 ms after the pen stops (`d.predStop`, `d.predOn`).
  - Live canvas asks `desynchronized: true` (low latency on Chrome; ignored elsewhere).
  - LINE LOOK (2026-12-03, "no delay, smooth, like Apple Notes"; js/board.js part 5): a pen line
    is ONE FILLED SHAPE, not one stroke() per piece (their round ends made tiny bumps on the edges
    and cost one draw call each). `sampleLine` cuts the midpoint quadratic curves (same centre
    line as before: old notes keep their shape) into bits within FLAT 0.1 unit of the curve, the
    half thickness is interpolated smoothly; `addRibbons` makes "ribbons" (left edge, round end,
    right edge back, round start) and starts a new ribbon (= round corner) where the inside edge
    would fold (turn > 41° or r·sin(turn/2) of 2 corners > the bit). All ribbons wind the same
    way (nonzero fill = union, no gaps). Highlighter = one stroke() along the same curves (it
    was straight lineTo; `densify` follows); perfect shapes (`k: 'poly'`) unchanged.
    Shapes are CACHED per stroke (`geoOf`, WeakMap, rebuilt when pts change or `geoVersion`
    changes = "Bouts fins" toggled; memory guard GEO_MAX bits). Redraw = one fill per line.
  - LIVE LAYER, INCREMENTAL (part 5b): no full clear + full redraw per frame any more.
    Pieces 1 … n−2 of a pen line are DRY (`growDry`: painted once, kept in chunks of 48 pieces
    with their box); only the WET end (last piece + d.tail + guess, `wetOf`) is rebuilt. Each
    frame wipes and repaints only the rectangle that changed (`liveWet` = what may change next
    frame, clip in canvas pixels). "Bouts fins" keeps the last TAPER units wet. Highlighter /
    straight line / shape = painted whole (`wholeOf`). A line that leaves the live layer: its
    box (`d.ext`) is cleaned. `redraw()` repaints both layers (liveAll).
  - NO JUMP AT THE LIFT: the lift point is added if ≥ LIFT_MIN 0.3 units (was 1.2; a lost
    pointer keeps d.tail), the shape is built from ALL points, then pts are simplified for
    saving and `keepGeo` keeps the exact shape for this visit. Chrome (lowLatency): the line
    stays 60 ms on the live layer (`settling`) so it never blinks away before the main layer shows it.
  - `window.__bmBoardBusy` stays true 350 ms after the lift (saves / cloud pushes wait for a
    real pause, not the gap between 2 letters). revision.js `showState` skips identical messages
    (no DOM change after every line). Test without a visible pane: rAF does not run (override it).
  - HOLD = TRAIT DROIT + PERFECT SHAPES (`recognize`): an almost-straight open line → straight;
    a closed drawing → circle / ellipse / rectangle (`squareUp`, level if ≤ 10°) / triangle /
    4-sided shape; anything else (words, curves) stays as drawn. Shapes are saved with
    `k: 'poly'` (drawn point to point, sharp corners, one thickness); moving after the snap
    scales the shape (`reshape`).
  - GOMME PRÉCISE (default, `bm-board-tools.eraser.mode` 'part' | 'stroke', pill next to the
    sizes, only with the eraser): `cutStroke` samples the DRAWN curve (`densify`) and keeps the
    pieces outside the eraser. Both modes test the line segments (a 2-point line is erasable in
    its middle), skip far strokes by their box, and redraw once per frame (`redrawSoon`).
  RÈGLE + CHOIX DE GOMME (owner asked 2026-12-14): button "Règle" (ruler icon, key R) in the first
  tool group = toggle `tools.ruler` (saved in `bm-board-tools`, shared with the "Dessiner" board via
  `bm-board-opts`). On: a pen / highlighter line has 2 points from the first touch (`d.ruler` +
  `d.straight`, so `reshape` makes the end follow the pen), flat / plumb within 6°, 45° within 3°,
  one even thickness (`RULER_P`), end = the lift point, a tap = a dot. The eraser kind is now TWO
  PILLS always shown ("Zone" = precise, "Trait entier"; `data-erase-mode="part|stroke"`), dimmed
  while another tool is chosen; tapping one also picks the eraser.
  RÉGLAGES DU TABLEAU (owner asked 2026-12-03: "a small settings area to toggle the features"):
  gear button in the board bar (also in the "Dessiner" ink bar) → `.board__pop--opts` window with
  switches, list = `OPTS` at the top of js/board.js (group, key, default, label, hint), saved in
  `bm-board-tools.opts` (read with `opt(key)`). Écriture: Encre en avance (prediction), Réaction
  immédiate (`pointerrawupdate` + draw at once on the low-latency canvas, Chrome), Haute
  résolution (canvases ×1.5 pixels, not the overlay), Pression du stylet, Épaisseur selon la
  vitesse, Lissage du doigt, Bouts fins (taper, off). Gestes: Ligne droite, Formes parfaites,
  2-finger tap undo, Zoom à 2 doigts, Touches multiples (= tools.multi). Gomme: précise (=
  eraser.mode), Gomme temporaire (back to the pen after erasing, off), Gomme du stylet, Cercle.
  Confort: Cacher les outils en écrivant (full screen, `.is-inking`, off), Écran toujours allumé
  (Wake Lock in full screen), Barre de défilement, Vibration. "Remettre par défaut". The 2 boards
  of the page stay in step (`bm-board-opts` window event). ADD NEW BOARD OPTIONS TO `OPTS`.
  Zoomed in, points are kept closer (step 1.2 / zoom) and simplify uses 0.35 / zoom.
  TABLET QoL (owner: "she is on a tablet most of the time", 2026-11-30):
  - Each tool REMEMBERS its own color + size (`bm-board-tools` = { tool, color, size, multi,
    pen:{color,size}, hl:{color,size}, eraser:{size}, lastDraw }; old saves are migrated).
    Highlighter default = new color JAUNE (`--ink-yellow`), size 2. Color picked while erasing →
    back to the last pen / highlighter.
  - Highlighter strokes are drawn FIRST in redraw() (under the ink).
  - TRAIT DROIT: still (< 5 board units) for 550 ms at the end of a line (path ≥ 30) → 2 points,
    average pressure; then the end follows the finger; ≤ 6° from flat / vertical snaps (`armHold`,
    `snapStraight`). Small vibration.
  - 2-FINGER TAP = undo (one touch mode): both land < 180 ms apart, move < 12 px, first lifts
    < 320 ms, second lifts within 250 ms (`tapWait`). A palm that landed earlier + a quick finger
    stays a dot.
  - Eraser circle (live canvas, `drawCursor`) on mouse / stylus hover and while erasing; stylus
    eraser end (button 5 / buttons & 32) erases with any tool. Keys P / S / G = stylo / surligneur /
    gomme. One-time tip toast after her first line (`bm-board-tip`, device only).
  - Coarse pointer: bigger color (36 px) and size (44 px) dots; no text selection / callout on the bar.
  FULL SCREEN = THE WHOLE SCREEN (owner asked, 2026-11-30): ONE uniform scale `s` = paper width /
  1200 (x and y the same, drawings never stretched). A page is 1200 wide and `page.h` high
  (default 900, saved in the page; old saves = 900). Outside full screen the paper has the page's
  shape (`--ratio`). In full screen the paper fills the screen edge to edge: tablet upright → more
  paper below; a line below the page end makes page.h grow (whole 45-unit squares, max 3600) =
  `growPage`, so nothing is ever cut off. Wide screens: wheel / 2 fingers move down the page
  (view clamped to the page). Background squares / lines use `--cell` (45 units in px) from js.
  Floating toolbar at the top + page pill at the bottom; a small ARROW (`.board__toggle`, under
  the bar, `--bar-h`) hides them (`.tools-hidden`, remembered in `bm-board-tools.barHidden`);
  hidden = only the paper + a pink arrow pill at the top. "150 %" pill goes bottom-right.
- Liam writes the sheets (with Claude) in `js/revisions.js` → `BM.revisions`. She can't edit them.
- LINK SHEET ↔ TEST: same branch NAME (capitals/accents ignored) AND
  sheet `test` = her test title (best), or sheet `title` = test title, or sheet `date` = test date.
  Ask Liam for the exact test title she typed in the Agenda.
- Block types: heading, text, list, steps, definition, remember, example, warning, tip,
  vocab, question. Text supports **bold** and ==highlight==. Full guide at the top of `js/revisions.js`.
- `BM.revisionExample` = a sheet showing every block (button HIDDEN, owner asked). Keep it as a model.
- Address: `revision.html#branche-ID` / `#test-ID` / `#fiche-ID` (back button works).

## VOCABULARY TRAINER (owner asked 2027-01-01, for her English test of 2027-01-04)
- A sheet of js/revisions.js with `vocab: 'en-year1'` (no `blocks`) opens the trainer in "Révision par
  Liam": `js/vocab.js` (API `BM.vocab.open/close`), `css/vocab.css`, words in `js/vocab-year1.js`
  (`BM.vocabSets`, from the school PDF "Year 1 Vocabulary List": 739 lines, 719 different words).
  ONLY English + French (owner: no definitions, no example sentences), and always BOTH WAYS
  (`dir` 'mix' by default, 'fr' = French → English, 'en' = English → French).
- 4 pages (white pill bar): "Mon plan" (progress, "Ce qui est au test" = lessons ticked, one card per
  day until the test (cut at the end of a unit when possible), made again each day without what she knows), "Les mots" (units, search, hide a
  side, favourites), "S'entraîner" (Mélange malin, Cartes, 4 choix, Écrire, Écouter, Paires, Test
  blanc with a mark = 1 + 5 × points ÷ total), "Astuces" (`tips` = normal blocks).
- Games are in one `<dialog class="voc-play">` (an open dialog also blocks the sync reload). A wrong word comes
  back 4 questions later. Answers: capitals, accents, articles and "to" ignored, US spelling OK,
  synonym or 1–2 wrong letters = a second try, button "Ma réponse était juste".
- Progress: localStorage `bm-vocab` (synced, in backups and daily copies): level 1 à revoir, 2 en
  cours, 3 acquis, per word id (= the English word, shared by 2 lessons).
- NEW LIST: add a file like js/vocab-year1.js (+ script in revision.html + sw.js CORE) and a sheet.
- `also: [...]` in a sheet = other names of the branch (`BM.sheetIsFor`, used by revision.js + notifs.js).
- `addTest: { title, description }` = Liam puts the test in her Agenda if she has NO test of that
  branch on `date` (`BM.addLiamTests`, called by js/cloud.js only after a real answer of the account,
  never with old data; once per sheet: `bm-data.liamTests`). Signed out: nothing is added, but the
  dated sheet still shows in "Prochains tests" and in the branch.
- Her real test is called "Examen 2" (sheet `test`), branch "Anglais", 2027-01-04. It covers ONLY Units 2
  and 3 (she marked pages 9–16 of the PDF, 165 lines; the first version had the whole year by mistake).
  Sheet `units: ['u2', 'u3']` = only these units in the trainer (the full list stays in
  js/vocab-year1.js: for the next test, just change `units` in a new sheet and write its `tips`).
- Numbers in "Les mots" = HER numbers on the paper list (1–165), counted per line; a line with 2 verbs
  ("clear / lay the table") is 2 words with the same number (6th item `true` in the data) → 168 words.
- "Les mots" opens on "Tout" when the test has ≤ 3 units (she thought Unit 3 was missing when only Unit 2
  was open), with a title per unit; each day of "Mon plan" says its unit.
- The chosen lessons (`pick`) belong to the units of one test (`scope`); progress per word is shared.

## Shared data (`js/data.js`)
- Saved in localStorage under `bm-data`:
  `{ version: 1, branches: [{id, name, hue, counts}], grades: [{id, branchId, semester, value, weight}],
     tests: [{id, branchId, title, description, date, inRevision}] }`
- `BM.data` gives: load, save, makeId, branchStats, generalAverage, format,
  dayKey, parseDay, relativeDay, escapeHtml.
- `load()` must keep every list (branches, grades, tests): every page saves the whole object.
- Deleting a branch also deletes its grades, its tests and their notes/photos.

## Files
- `index.html` + `css/home.css` + `js/home.js`: home page (title + 4 BIG rounded triangles ▲▼▲▼ in ONE
  row on every screen, up to 430 px wide each; owner disliked the vertical 2-row version. Small phones:
  number + icon + title). Triangles are 3D SLABS (owner: "more 3D, depth, big"): SVG layers side
  (thickness = triangle pushed down 7.5 %, darker) + top face + gloss + light edge; a gradient
  contact shadow on the floor (no blur filter); with a mouse they tilt towards the pointer (max ~12°,
  js/home.js) and the text floats in front (translateZ). Small gap between triangles (--gap) leaves
  room for the thickness.
- `notes.html` + `css/grades.css` + `js/grades.js`: section 1 "Examens et moyennes" (grades, not her written notes).
- `revision.html` + `css/revision.css` + `js/revision.js`: section 2 "Révision" (+ `js/board.js`).
- `minuteurs.html` + `css/minuteurs.css` + `js/minuteurs.js`: section 3 "Minuteurs".
- `agenda.html` + `css/agenda.css` + `js/agenda.js`: section 4 "Agenda".
- `js/revisions.js`: the CONTENT of the revision sheets (written by Liam).
- `js/vocab.js` + `css/vocab.css` + `js/vocab-year1.js`: the vocabulary trainer and its words.
- `js/notes-db.js`: IndexedDB storage for her notes, drawings and files.
- `js/objectifs.js`: the objectifs photos of a test (`BM.objectifs`), used by Agenda + Révision.
- `js/board.js`: the handwriting board (+ `css/board-images.css`: its photos).
- `js/note-images.js`: `BM.noteImages`, stores the pictures placed in notes (files `img:<noteKey>`).
- `js/note-page-images.js` + `css/note-page-images.css`: the pictures in "Écrire" (`BM.notePics`).
- `css/style.css`: shared: tokens (colors, fonts), menu, page layout, buttons, fields, switch, toast,
  branch mark, pills, segmented buttons (`.seg`), big page button (`.btn-test`), form windows
  (`.test-dialog`, `.test-form`, branch pills `.bpick`), `--ok` green.
- `js/common.js`: shared: settings (BM.settings), theme, toast, "coming soon" links, sliding menu
  highlight, search window, shortcuts (1–4, T, /, Ctrl K, comma).
- `reglages.html` + `css/settings.css` + `js/settings.js`: the Réglages page.
- `js/data.js`: shared data (branches + grades) and average math.
- Every page repeats the same menu HTML and icon list (no build step). Keep them in sync.
- The owner views the site as a claude.ai Artifact:
  https://claude.ai/artifact/WiEKzZctvo4LotNnzCtRz1
  `tools/build_artifact.py` inlines the CSS/JS (main page without <html>/<head>/<body>,
  other pages as full documents).
  Build: `python3 tools/build_artifact.py . OUT notes.html revision.html agenda.html minuteurs.html reglages.html`. Republish to the SAME Artifact URL, with the other pages as `files`.
  No Python on the owner's PC: `node tools/build_artifact.js . OUT notes.html revision.html agenda.html minuteurs.html reglages.html`
  does exactly the same (OUT/brig-maelle.html = the main page).

## PHOTOS IN NOTES (owner asked 2026-12-02: "toggle an option to take space and the text wraps around")
- FILES: `BM.noteImages` (js/note-images.js) shrinks to 2000 px JPEG and saves with NDB.addFile, key
  `img:<noteKey>` (test:ID / fiche:ID / note:ID) → synced like "Docs et photos" (cloud.js part 4b).
  NOT in the note record. One shared URL cache: `BM.noteImages.release()` only when leaving a note.
- ÉCRIRE (js/note-page-images.js): `notes.pics = [{ id, f, mode 'wrap'|'free', side
  'left'|'right'|'center', w (part of the text width 0.15–1), a (h ÷ w), r (deg), x (part of page
  width), y (px) }]`. Switch "Texte autour" (`role="switch"`, first in the picture's small bar):
  ON = 'wrap': a U+FFFC anchor in the text, the picture floats left / right (`shape-outside`, the
  text goes around) or centre (takes the whole line); OFF = 'free': in the layer `.nb-pics-free`
  above the page, the text does not move, the page grows to the lowest picture. Toggling keeps it
  where it is on screen. Add: toolbar "Image", paste, drop (drop place = anchor place + side). New
  picture: portrait → right 40 %, landscape → centre 60 %, at the start of the caret's line,
  selected. Tap = select (bar: Texte autour, Gauche / Centre / Droite, − / +, Pivoter, Devant /
  Derrière (free), Dupliquer, Supprimer with Annuler); drag = move (wrap: the anchor moves, a line
  shows where); corner handle(s) = size; free: knob = rotate (snaps to 90°); double tap = big
  (lightbox, `BM.notebook.openPhoto`); ⌫ beside a picture selects it, again = delete; Escape = let
  go; Ctrl+Z works while selected. Every change = one step of the notebook's undo (getExtra /
  setExtra). Files are deleted only when she LEAVES the note (`BM.notePics.release()`, called by
  `releaseAssets()` in js/revision.js): files the note used that no picture / board photo uses.
- À LA MAIN (js/board.js part 10): each page `images: [{ id, f, x, y, w, h, r }]` (board units),
  tool "Déplacer" (key M) + "Image" button, undo includes photos. `board.setNoteKey(key)` on load.
- Library: a note with only pictures is not empty ("Image sans titre"); board pages with photos count.

## "MES NOTES" = THE NOTES LIBRARY (owner asked 2026-11-30: "draft notes, named or not, that I can
   file later in a branch or a test, a Notes button, save as many as I want with Fini")
- js/revision.js part 9 + revision.html (view `data-view="library"`, switch `.rev-switch`
  "Révision / Mes notes", button `.notes-fab` bottom RIGHT = mirror of the "Retour" bubble, badge =
  drafts, dialog `[data-file-dialog]`; now in the menu, see RETOUR / SUIVANT). CSS at the end of css/revision.css.
- A note = IndexedDB record key `note:ID` { title, text, board, mode, branchId, testId, createdAt,
  updatedAt } → synced by js/cloud.js like test notes (any key syncs). Draft = no branch, no test.
- Addresses: `revision.html#notes` (library: search, filters Toutes / Brouillons / Classées, cards
  with the branch color bar), `#note-ID` (the item view with `.is-note`: name input, "Classée dans …"
  button → dialog branch then optional test, delete with undo, "Fini" → back to the library),
  `#nouvelle-note` (new note; also in the Ctrl K search: "Prendre une note", "Mes notes").
- The notes editor works on a KEY (`editKey`, `loadEditor(key, base)`); flushSave saves the WHOLE
  record. A new note is not saved until she writes; an empty note is thrown away when she leaves
  (`releaseEditor`). Filed in a TEST → chips in that test's "Mes notes" tab ("Notes du test", each
  note, "+ Note" = new note filed in this test; "Renommer, classer…" link). Filed in a BRANCH only
  → a card in the branch panel. Test cards show "N notes".

## NOTIFICATION CENTER (owner asked: "Liam added a revision in …")
- js/notifs.js on EVERY page (after data.js + revisions.js, now loaded everywhere): a bell first in
  `.topbar__tools` with a number, a `<dialog class="notif">` (top right; phone: from the top).
- Built each time from the data: new sheets of js/revisions.js ("Liam a ajouté une révision",
  time = first time the site saw the sheet id → link to her test or the sheet) and tests from 2 days
  before ("Test demain : …", says if Liam's revision is ready; id includes the day count so each
  day is new). Opening = all read; ✕ = removed; "Tout effacer". Saved in `bm-notifs`
  { known, read, gone } = in SYNC_KEYS (read on one device = read everywhere).
- Phone (≤ 480 px): "Accueil" in the top bar shows only its arrow so 5 round buttons fit.

## PHOTOS AND PDF SYNC (owner chose "option A", 2026-11-30: free, no Firebase Storage / no card)
- js/cloud.js part 4b. A file is cut in pieces of 700 000 bytes (base64 ≈ 933 000 chars < 1 Mo):
  `users/{uid}/brig_files/{fileId}/parts/{n}` = { d }, then the card `brig_files/{fileId}` =
  { id, key, name, type, size, addedAt, parts, deleted, t } (pieces FIRST, card LAST).
  NDB.addFile / deleteFile / deleteKey are wrapped; NDB.allFiles / putFile added in notes-db.js.
  > 15 Mo stays on the device (toast). Downloads only on the Révision page (`pullFiles`), new files
  → `somethingCameIn` (soft reload). Deleted while offline → `bm-files-gone`, done at next sync.
- Firestore rules: `match /users/{uid}/brig_files/{rest=**}` (published 2026-11-30, both repos'
  firestore.rules updated). Free quota: 1 GiB stored, plenty for school photos.

## INSTALLABLE APP (PWA, owner asked 2026-11-30, "still updated automatically")
- manifest.webmanifest (standalone, icons/, shortcuts: Prendre une note, Mes notes, Agenda,
  Minuteurs) + head tags on EVERY page (manifest, apple-touch-icon, apple-mobile-web-app-*,
  status bar black-translucent → `.main` / `.side` get env(safe-area-inset-top) room).
- sw.js (root): NETWORK FIRST for the site's files (4 s limit, then the copy) = every push still
  arrives at once when online; cache first for fonts + Firebase lib (jsdelivr). Firebase API
  requests untouched. CORE list in sw.js: ADD NEW CSS/JS FILES THERE. Bump VERSION only if sw.js
  logic changes. Registered in js/common.js part 10 (only github.io / localhost, never the Artifact).
- js/common.js part 10: Réglages → Application (`#application`): iPad steps (Safari → Partager →
  « Sur l'écran d'accueil »), "Installer" button with beforeinstallprompt (Android / Chrome),
  "Installée" when standalone; one-time tip on the home page for iPad/iPhone Safari
  (`bm-install-tip`); in the app, back after ≥ 30 min hidden → reload (if not busy).
- NEW VERSION WHILE OPEN (2027-01-01: she kept the page open and did not see Liam's new revision):
  end of js/common.js, github.io only: HEAD of the page (at opening = the version on screen, on return, every 3 min);
  a newer Last-Modified → toast + reload when she is not busy, once per version
  (`bm-updated-to`, sessionStorage). Nothing to bump by hand: every deploy changes the date.
- iOS: the installed app has its OWN storage (separate from Safari): she signs in once in it.
- Icons: `node tools/make_icons.js` (draws the logo triangle, PNG, no library).
- The Claude Browser pane blocks service workers ("unknown error when fetching the script"):
  test the app in real Chrome. tools/build_artifact.js strips the app tags for the Artifact.

## Planned features (build later, when asked)
- (Flashcards and quizzes are DONE for vocabulary: see VOCABULARY TRAINER)
- Revision notes (summary pages with search and a table of contents)

## Design rules
- Dark mode by default, with a light mode toggle.
- Colors come from the chosen palette (see "Look and shell"); each menu section / home triangle is
  a shade of --h1 (nth-child in CSS, no inline hue). Branches keep their own 8 colors.
- Animations: the owner asked for more (background, page entry, smooth transitions) but the very
  first version was "overkill": keep them slow, soft and few. No mouse-follow effects.
- STYLISH, Apple-like and calm (owner: the round "fun" version was "too fun, big and chunky"):
  system font / Inter, bold tight headings, rounded shapes, soft glows and soft depth,
  no neon/HUD style, no gaming look.
- Colors, fonts and mood are defined once as CSS variables, so the whole site stays consistent.
- Short, strong titles. Understandable within a few seconds.
- Respect `prefers-reduced-motion`. Fully responsive (desktop, tablet, phone). Fast loading.
- The home ORBIT is the big 3D showcase (owner asked). It is "fake" 3D (sizes + shading), no WebGL.
- 3D stays SUBTLE on cards (owner asked for "a little more 3D"): small mouse tilt, perspective entrances.
  EXCEPTION: the home triangles are clearly 3D (thickness, shadow, bigger tilt), owner asked for it.

## iPAD / SAFARI (audit 2027-01-01, owner: "bugs, overlapped stuff on iPad mostly")
- SAFARI RUNS `defer` SCRIPTS BEFORE THE CSS IS LOADED (Chrome waits): sizes measured at the start were
  wrong (menu highlight 236 px too low, 20 px high) and buttons flashed grey / links purple. FIX: the
  small inline script before </body> on EVERY page (an inline script waits for the CSS, and "defer"
  scripts come after it). Keep it on every new page. Also: ResizeObserver on the menu and on every
  pill group (they follow a turned iPad, a loaded font, a bigger text).
- Keyboard hints (Ctrl K, 1–4, T) are hidden on touch screens (`hover: none` + `pointer: coarse`).
- Form windows: the buttons (Enregistrer...) stick to the bottom (`.test-form__actions`).
- TEST IN WEBKIT, not only Chrome: `apt-get install webkit2gtk-driver` (WebKitWebDriver + MiniBrowser
  --automation under Xvfb) shows the Safari bugs. iPad sizes: 1366×1024 (hers), 1180×820, 1024×768,
  820×1180, 744×1133.

## Code rules
- Plain HTML, CSS and JavaScript with no build step, so it works as-is on GitHub Pages.
- Write clear comments: the owner is learning to code.
- Save user data in the browser (`localStorage`), wrapped in try/catch.
- Never use alert/confirm/prompt: confirmations are built into the page (they don't work in the Artifact).

## AUTOMATIC UPDATE OF THE WEBSITE (owner asked: "every change here updates the site")
- The real site: https://liam6251.github.io/Brig-Ma-lle/ (GitHub Pages, deployed by GitHub Actions).
- `.github/workflows/sync-main.yml`: every push on a `claude/**` branch is MERGED into `main` by
  GitHub (normal merge, never erases; a conflict = the run fails, fix it in the branch).
- `.github/workflows/pages.yml`: deploys `main` to Pages (on push to main, after "Sync to main",
  or by hand). `configure-pages` tries to turn Pages on by itself; if that fails, the owner sets
  Settings → Pages → Source: "GitHub Actions" once.
- So: just commit + push the session branch as usual; the site follows 1–2 minutes later.
  Still republish the claude.ai Artifact too (the owner also looks at it).

## Working on two computers
- Pull before you start (`git pull`), push when you finish.
- The repository is public: never commit secrets, API keys, `.env` files or personal data.
