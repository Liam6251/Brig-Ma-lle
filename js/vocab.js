/* =============================================================
   BRIG MAËLLE · the VOCABULARY TRAINER (Révision → a test → "Révision par Liam")
   -------------------------------------------------------------
   A revision sheet with  vocab: 'en-year1'  (js/revisions.js) opens this trainer
   instead of a simple page. The words are in js/vocab-year1.js.

   4 PAGES
     plan  = "Mon plan"    : progress, what is in the test, what to do each day
     words = "Les mots"    : the whole list, unit by unit (hide a side, search, favourites)
     train = "S’entraîner" : 7 games (cards, 4 choices, typing, listening, pairs, mix, mock test)
     tips  = "Astuces"     : normal revision blocks (drawn by js/revision.js)

   PROGRESS (localStorage "bm-vocab", also sent to her account by js/cloud.js):
     { "en-year1": { w: { wordId: [level, time] },   level 1 = à revoir, 2 = en cours, 3 = acquis
                     star: { wordId: 1 },            favourites
                     pick: ["1.1", ...] or null,     lessons of the test (null = all)
                     scope: "u2,u3",                 the units of this test (pick belongs to them)
                     dir, n,                         last choices in "S’entraîner"
                     plan: { key, days },            the plan of the day
                     resetAt } }                     older answers are ignored

   1. Words and progress      4. The 4 pages
   2. Is the answer right?    5. The game window
   3. Sound                   6. Clicks and keyboard
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});
  const D = BM.data;
  if (!D) return;

  const KEY = 'bm-vocab';
  const esc = D.escapeHtml;
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const LEVELS = ['Nouveau', 'À revoir', 'En cours', 'Acquis'];

  let root = null;        // where the trainer is drawn
  let set = null;         // the word list
  let words = [];         // every line of the list (a word can be in 2 lessons)
  let byId = {};          // id → word
  let lessons = [];       // every lesson { id, name, unit, words }
  let st = null;          // her progress (see the top of this file)
  let testDate = null;    // day of the test, "2027-01-04"
  let tipsHtml = '';
  let page = 'plan';
  let view = { unit: '', hide: '', only: 'all', q: '', pool: 'test' };   // choices that are not saved


  /* ---------- 1. WORDS AND PROGRESS ---------- */
  const plain = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/’/g, "'");

  // units = only these units of the list (["u2", "u3"]); nothing = the whole list
  function prepare(id, units) {
    const full = BM.vocabSets && BM.vocabSets[id];
    if (!full) return false;
    set = units ? Object.assign({}, full, { units: full.units.filter((u) => units.includes(u.id)) }) : full;
    words = []; byId = {}; lessons = [];
    let no = 0;              // number of the line in the school list (she numbers her words 1, 2, 3...)
    set.units.forEach((unit) => unit.lessons.forEach((l) => {
      const lesson = { id: l.id, name: l.name, unit, words: [] };
      l.words.forEach(([en, fr, kind, also, syn, sameLine]) => {
        if (!sameLine) no += 1;
        // Same English word in 2 lessons = same id, so learning it once counts twice
        const wid = plain(en).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const w = { id: wid, en, fr, kind, also: also || [], syn: syn || [], lesson, no };
        if (!byId[wid]) byId[wid] = w;
        lesson.words.push(w);
        words.push(w);
      });
      lessons.push(lesson);
    }));
    return true;
  }

  function readAll() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }

  function loadState() {
    const s = readAll()[set.id] || {};
    st = Object.assign({ pick: null, dir: 'mix', n: 20, plan: null, resetAt: 0 }, s);
    st.w = s.w && typeof s.w === 'object' ? s.w : {};
    st.star = s.star && typeof s.star === 'object' ? s.star : {};
    // Her choice of lessons belongs to ONE test: another list of units starts with everything
    const scope = set.units.map((u) => u.id).join();
    if (st.scope !== scope) { st.scope = scope; st.pick = null; st.plan = null; }
  }

  function saveState() {
    const all = readAll();
    // Another device may have answered meanwhile: for each word the newest answer wins
    const other = (all[set.id] && all[set.id].w) || {};
    Object.keys(other).forEach((id) => {
      const mine = st.w[id];
      if (other[id][1] > st.resetAt && (!mine || other[id][1] > mine[1])) st.w[id] = other[id];
    });
    all[set.id] = st;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* full: the game still works */ }
  }

  const level = (w) => (st.w[w.id] ? st.w[w.id][0] : 0);
  const seenAt = (w) => (st.w[w.id] ? st.w[w.id][1] : 0);

  // One answer: right = one level up (typed = two), wrong = back to "à revoir"
  function record(w, right, strong) {
    const now = level(w);
    st.w[w.id] = [right ? Math.min(3, Math.max(now, 1) + (strong ? 2 : 1)) : 1, Date.now()];
    saveState();
  }

  const unique = (list) => { const s = new Set(); return list.filter((w) => !s.has(w.id) && s.add(w.id)); };
  const isPicked = (l) => !st.pick || st.pick.includes(l.id);
  const pickedLessons = () => lessons.filter(isPicked);
  const testWords = () => unique(pickedLessons().flatMap((l) => l.words));

  function count(list) {
    const c = [0, 0, 0, 0];
    list.forEach((w) => { c[level(w)] += 1; });
    return { total: list.length, fresh: c[0], weak: c[1], mid: c[2], done: c[3] };
  }

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // The best words for now: first what she got wrong, then new words, then the older ones
  function choose(pool, n) {
    const old = (a, b) => seenAt(a) - seenAt(b);
    const at = (l) => pool.filter((w) => level(w) === l);
    const review = at(1).sort(old).concat(at(2).sort(old));
    const first = review.slice(0, Math.ceil(n * 0.6));
    const order = first.concat(at(0), review.slice(first.length), at(3).sort(old));
    return shuffle(order.slice(0, n));
  }


  /* ---------- 2. IS THE ANSWER RIGHT? ----------
     Capitals, accents, "to", "the", "le", "la", hyphens and punctuation never count as a mistake.
     "affreux / affreuse, horrible" = any of the three is right. */
  const US = { center: 'centre', theater: 'theatre', program: 'programme', jewelry: 'jewellery', organized: 'organised' };

  function clean(text, lang) {
    let t = plain(text);
    if (lang === 'en') {
      t = t.replace(/'/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
        .replace(/\b(someone|somebody)\b/g, 'sb').replace(/\bsomething\b/g, 'sth')
        .split(' ').map((x) => US[x] || x).join(' ')
        .replace(/^(to|a|an|the) (?=.)/, '').replace(/(.) (sth|sb)$/, '$1');
    } else {
      t = t.replace(/[^a-z0-9]+/g, ' ').trim()
        .replace(/\bquelque chose\b/g, 'qch').replace(/\bquelqu un\b/g, 'qn')
        .replace(/^(le|la|les|l|un|une|des|du) (?=.)/, '').replace(/(.) (qch|qn)$/, '$1').replace(/(.) (de|a|d)$/, '$1');
    }
    return t;
  }

  const ONLY_ARTICLE = /^(le|la|les|l['’]|un|une)$/i;
  function variants(text, lang) {
    const out = new Set();
    const add = (t) => { const c = clean(t, lang); if (c) out.add(c); };
    // "attirant(e)" → "attirant" and "attirante"; other brackets "(m)" are only information
    [text.replace(/\([^)]*\)/g, ''), text.replace(/\((e|s|ne|le|ue)\)/g, '$1').replace(/\([^)]*\)/g, '')].forEach((t) => {
      add(t);
      const parts = lang === 'fr' ? t.split(',') : [t];          // ("no pain, no gain" is one answer)
      parts.forEach((part) => {
        const alt = part.split('/').map((x) => x.trim()).filter(Boolean);
        alt.forEach((a, i) => {
          const len = a.split(' ').length;
          const next = alt[i + 1];
          // "rater / manquer un train": "rater" alone is not enough, "rater un train" is right
          const cut = next && next.split(' ').length >= len + 2 && !/[!?.…]$/.test(a);
          if (!ONLY_ARTICLE.test(a) && !cut) add(a);
          if (next) {
            add(`${a} ${next.split(' ').slice(1).join(' ')}`);
            add(`${a.split(' ').slice(0, -1).join(' ')} ${next}`);
          }
        });
      });
    });
    return out;
  }

  // The accepted answers of a word (computed once)
  function accepted(w, lang) {
    const k = `_${lang}`;
    if (!w[k]) {
      w[k] = variants(w[lang], lang);
      if (lang === 'en') w.also.forEach((a) => w[k].add(clean(a, 'en')));
    }
    return w[k];
  }
  const overlap = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };

  // How many letters are different between 2 words (2 letters swapped, "ie" / "ei", count as 1)
  function distance(a, b) {
    let before = [];
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
      }
      before = row;
      row = next;
    }
    return row[b.length];
  }

  // → 'ok', 'syn' (true, but another word of the same meaning), 'near' (1–2 letters wrong) or 'no'
  function check(w, typed, lang) {
    const t = clean(typed, lang);
    if (!t) return 'no';
    if (accepted(w, lang).has(t)) return 'ok';
    const sameWord = words.find((x) => x.id === w.id && x !== w && accepted(x, lang).has(t));
    if (sameWord) return 'ok';
    // She wrote several answers ("affreux, horrible"): right if all of them are right
    const many = typed.split(/[,/]/).filter((x) => x.trim());
    if (many.length > 1 && many.every((x) => accepted(w, lang).has(clean(x, lang)))) return 'ok';
    if (lang === 'en') {
      if (w.syn.some((s) => clean(s, 'en') === t)) return 'syn';
      if (words.some((x) => x.id !== w.id && accepted(x, 'en').has(t) && overlap(accepted(x, 'fr'), accepted(w, 'fr')))) return 'syn';
    }
    for (const a of accepted(w, lang)) {
      const d = distance(a, t);
      if (a.length >= 4 && d <= (a.length >= 9 ? 2 : 1)) return 'near';
    }
    return 'no';
  }


  /* ---------- 3. SOUND: the device reads the English word ---------- */
  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  function speak(w, slow) {
    if (!canSpeak) return;
    const u = new SpeechSynthesisUtterance(w.en.replace(/ \/ /g, ', ').replace(/’/g, "'"));
    const voices = speechSynthesis.getVoices();
    u.lang = 'en-GB';
    u.voice = voices.find((v) => /en[-_]GB/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
    u.rate = slow ? 0.55 : 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  if (canSpeak) speechSynthesis.getVoices();     // (some browsers load the voices only when asked)

  const sayBtn = (w, extra) => (canSpeak
    ? `<button class="icon-btn voc-say ${extra || ''}" type="button" data-v-say="${w.id}" aria-label="Écouter « ${esc(w.en)} »" title="Écouter">${icon('sound')}</button>` : '');


  /* ---------- 4. THE 4 PAGES ---------- */
  const PAGES = [['plan', 'Mon plan', 'calendar'], ['words', 'Les mots', 'list'], ['train', 'S’entraîner', 'target'], ['tips', 'Astuces', 'bulb']];

  function drawShell() {
    root.innerHTML = `
      <div class="seg voc-nav" role="tablist" aria-label="Pages de la révision">
        ${PAGES.map(([id, label, ic]) => `
          <button class="seg__btn" type="button" role="tab" data-v-page="${id}" aria-selected="${id === page}">${icon(ic)}<span>${label}</span></button>`).join('')}
      </div>
      <div class="voc-page" data-v-body role="tabpanel"></div>`;
    drawPage();
  }

  function drawPage() {
    if (!root || !st) return;
    root.querySelectorAll('[data-v-page]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vPage === page)));
    const body = root.querySelector('[data-v-body]');
    body.dataset.page = page;
    body.innerHTML = { plan: planHtml, words: wordsHtml, train: trainHtml, tips: () => tipsHtml }[page]();
    if (page === 'words') drawList();
  }

  // A small bar: acquis / en cours / à revoir
  function bar(c) {
    const pc = (n) => `${c.total ? (n / c.total) * 100 : 0}%`;
    return `<span class="voc-bar" role="img" aria-label="${c.done} acquis, ${c.mid} en cours, ${c.weak} à revoir, sur ${c.total}">
      <i class="is-3" style="width:${pc(c.done)}"></i><i class="is-2" style="width:${pc(c.mid)}"></i><i class="is-1" style="width:${pc(c.weak)}"></i></span>`;
  }

  function ring(part, text, small) {
    const len = 2 * Math.PI * 52;
    return `<span class="voc-ring"><svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="52"/><circle class="is-on" cx="60" cy="60" r="52" stroke-dasharray="${len}" stroke-dashoffset="${len * (1 - part)}"/></svg>
      <b>${text}</b><small>${small}</small></span>`;
  }

  // The 2 ways (French → English, English → French, or both mixed), on "Mon plan" and "S’entraîner"
  const dirSeg = () => `<div class="seg voc-seg" role="radiogroup" aria-label="Sens">${[['mix', 'Les deux sens'], ['fr', 'Français → anglais'], ['en', 'Anglais → français']]
    .map(([v, l]) => `<button class="seg__btn" type="button" role="radio" data-v-dir="${v}" aria-checked="${v === st.dir}">${l}</button>`).join('')}</div>`;

  /* --- Page "Mon plan" --- */
  const lessonOk = (l) => { const c = count(l.words); return (c.done + c.mid) / c.total >= 0.8; };

  /* The plan: the lessons are shared between today and the day before the test (same number of
     words each day); with 2 days or more the last one is for revising everything.
     It is made again every new day, without what she already knows: a missed day is no problem. */
  function getPlan() {
    const today = D.dayKey(new Date());
    const key = [today, testDate, st.pick ? st.pick.join() : 'all'].join('|');
    if (st.plan && st.plan.key === key && Array.isArray(st.plan.days)) return st.plan.days;
    const start = D.parseDay(today);
    const end = D.parseDay(testDate);
    const left = end ? Math.round((end - start) / 86400000) : 0;
    const nb = Math.min(14, Math.max(1, left));
    const learn = nb > 1 ? nb - 1 : 1;
    const todo = pickedLessons().filter((l) => !lessonOk(l));
    const total = todo.reduce((n, l) => n + l.words.length, 0);
    const days = Array.from({ length: nb }, (_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return { d: D.dayKey(d), l: [] };
    });
    // Where each day stops: the lesson that ends closest to its share of the words
    // (the end of a whole unit is preferred: "today Unit 2, tomorrow Unit 3")
    let from = 0;
    for (let k = 0; k < learn; k++) {
      let to = todo.length;
      if (k < learn - 1) {
        const target = (total * (k + 1)) / learn;
        let sum = 0;
        let best = Infinity;
        todo.forEach((l, i) => {
          sum += l.words.length;
          const endOfUnit = !todo[i + 1] || todo[i + 1].unit !== l.unit;
          const gap = Math.abs(sum - target) - (endOfUnit ? 12 : 0);
          if (i >= from && gap < best) { best = gap; to = i + 1; }
        });
      }
      days[k].l = todo.slice(from, to).map((l) => l.id);
      from = Math.max(from, to);
    }
    st.plan = { key, days };
    saveState();
    return days;
  }

  function planHtml() {
    const all = testWords();
    const c = count(all);
    const days = getPlan();
    const today = D.dayKey(new Date());
    const over = testDate && testDate < today;
    const perDay = Math.max(...days.map((d) => d.l.reduce((n, id) => n + (lessons.find((l) => l.id === id) || { words: [] }).words.length, 0)));
    const dayName = (k) => {
      const t = D.parseDay(k).toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' });
      return t.charAt(0).toUpperCase() + t.slice(1);
    };
    const row = (id) => {
      const l = lessons.find((x) => x.id === id);
      if (!l) return '';
      const lc = count(l.words);
      const ok = lessonOk(l);
      return `<li><button class="voc-task ${ok ? 'is-ok' : ''}" type="button" data-v-lesson="${l.id}">
        <span class="voc-task__check">${ok ? icon('check') : ''}</span>
        <span class="voc-task__text"><b>${esc(l.name)}</b><small>Leçon ${l.id} · ${plural(lc.total, 'mot')}</small></span>
        ${bar(lc)}${icon('chev-right')}</button></li>`;
    };
    return `
      <section class="panel voc-hero">
        ${ring(c.total ? (c.done + c.mid * 0.5) / c.total : 0, `${Math.round(c.total ? ((c.done + c.mid * 0.5) / c.total) * 100 : 0)}%`, 'appris')}
        <div class="voc-hero__text">
          <h2>${c.fresh === c.total ? 'On commence&nbsp;?' : c.done === c.total ? 'Tu sais tout&nbsp;!' : 'Continue comme ça.'}</h2>
          <p class="voc-legend"><span class="is-3">${c.done} acquis</span><span class="is-2">${c.mid} en cours</span><span class="is-1">${c.weak} à revoir</span><span class="is-0">${plural(c.fresh, 'nouveau').replace('nouveaus', 'nouveaux')}</span></p>
          ${bar(c)}
          ${dirSeg()}
          <div class="voc-actions">
            <button class="btn btn--primary" type="button" data-v-start="smart" data-v-from="test">${icon('sparkle')}Réviser ${Math.min(20, c.total)} mots</button>
            ${c.weak ? `<button class="btn btn--ghost" type="button" data-v-start="type" data-v-from="weak">${icon('undo')}Mes erreurs (${c.weak})</button>` : ''}
          </div>
        </div>
      </section>

      <details class="panel voc-pick" data-v-pick ${view.pickOpen ? 'open' : ''}>
        <summary><span><b>Ce qui est au test</b><small data-v-pick-text>${pickText()}</small></span><span class="btn btn--ghost btn--sm">Choisir</span></summary>
        <div class="voc-pick__body">
          <div class="voc-actions">
            <button class="btn btn--ghost btn--sm" type="button" data-v-pick-all>Tout</button>
            <button class="btn btn--ghost btn--sm" type="button" data-v-pick-none>Rien</button>
          </div>
          ${set.units.map((u) => `
            <div class="voc-pick__unit">
              <label class="voc-tick"><input type="checkbox" data-v-pick-unit="${u.id}"><span><b>${esc(unitName(u))}</b></span></label>
              <div class="voc-chips">${u.lessons.map((l) => `<button class="voc-chip" type="button" data-v-pick-lesson="${l.id}" aria-pressed="false">${l.id} · ${esc(l.name)}</button>`).join('')}</div>
            </div>`).join('')}
        </div>
      </details>
      ${perDay > 120 && !over ? `<p class="voc-note">${icon('alert')}<span>C’est beaucoup : jusqu’à <b>${perDay} mots par jour</b>. Si le test ne demande que quelques leçons, choisis-les juste au-dessus : le plan se refait tout seul.</span></p>` : ''}

      <div class="voc-days">
        ${over ? '' : days.map((day, i) => {
          const last = days.length > 1 && i === days.length - 1;
          const isToday = day.d === today;
          const n = day.l.reduce((s, id) => s + (lessons.find((l) => l.id === id) || { words: [] }).words.length, 0);
          return `
          <section class="panel voc-day ${isToday ? 'is-today' : ''}">
            <h3>${isToday ? 'Aujourd’hui' : dayName(day.d)}<small>${last ? 'on revoit tout' : n ? `${dayUnits(day)} · ${plural(n, 'mot')}` : 'rien de nouveau'}</small></h3>
            <ul>
              ${day.l.slice(0, day.l.length > 7 ? 5 : 7).map(row).join('')}
              ${day.l.length > 7 ? `<li><details class="voc-more"><summary>Voir les ${day.l.length - 5} autres leçons</summary><ul>${day.l.slice(5).map(row).join('')}</ul></details></li>` : ''}
              ${last || (days.length === 1 && !day.l.length) || (isToday && !day.l.length) ? `
                <li><button class="voc-task" type="button" data-v-start="smart" data-v-from="test"><span class="voc-task__check">${icon('sparkle')}</span><span class="voc-task__text"><b>Révision mélangée</b><small>Tes erreurs d’abord</small></span>${icon('chev-right')}</button></li>
                <li><button class="voc-task" type="button" data-v-start="test" data-v-from="test"><span class="voc-task__check">${icon('flag')}</span><span class="voc-task__text"><b>Test blanc</b><small>Comme le vrai, avec une note sur 6</small></span>${icon('chev-right')}</button></li>` : ''}
            </ul>
          </section>`;
        }).join('')}
        ${testDate && !over ? `<section class="panel voc-day voc-day--test"><h3>${dayName(testDate)}<small>${testDate === today ? 'c’est aujourd’hui' : 'le test'}</small></h3><p>Relis seulement tes erreurs et tes favoris. Tu es prête&nbsp;!</p></section>` : ''}
      </div>
      <p class="voc-foot">Ton avancée se sauvegarde toute seule. <button class="voc-link" type="button" data-v-reset>Recommencer à zéro</button></p>`;
  }

  // "Unit 2" or "Unit 2 et Unit 3": the units of one day of the plan
  const dayUnits = (day) => [...new Set(day.l.map((id) => (lessons.find((l) => l.id === id) || {}).unit).filter(Boolean))].map(unitShort).join(' et ');
  const unitName = (u) => (u.id === 'intro' ? u.name : `Unit ${u.id.slice(1)} · ${u.name}`);
  const allName = () => (set.units.length > 3 ? 'Toute la liste' : set.units.map(unitShort).join(' et '));
  const unitShort = (u) => (u.id === 'intro' ? 'Intro' : `Unit ${u.id.slice(1)}`);
  function pickText() {
    const n = testWords().length;
    if (!st.pick) return `${allName()} · ${n} mots`;
    return `${plural(pickedLessons().length, 'leçon')} · ${plural(n, 'mot')}`;
  }
  // The boxes are updated in place (the list does not jump while she chooses)
  function syncPick() {
    root.querySelectorAll('[data-v-pick-lesson]').forEach((b) => b.setAttribute('aria-pressed', String(draft.has(b.dataset.vPickLesson))));
    root.querySelectorAll('[data-v-pick-unit]').forEach((box) => {
      const ids = set.units.find((u) => u.id === box.dataset.vPickUnit).lessons.map((l) => l.id);
      const on = ids.filter((id) => draft.has(id)).length;
      box.checked = on === ids.length;
      box.indeterminate = on > 0 && on < ids.length;
    });
    const n = unique(lessons.filter((l) => draft.has(l.id)).flatMap((l) => l.words)).length;
    root.querySelector('[data-v-pick-text]').textContent = !draft.size ? 'Choisis au moins une leçon'
      : draft.size === lessons.length ? `${allName()} · ${n} mots` : `${plural(draft.size, 'leçon')} · ${plural(n, 'mot')}`;
  }
  let draft = new Set();       // the lessons ticked while the box is open (saved when it closes)
  function openPick() { draft = new Set(pickedLessons().map((l) => l.id)); syncPick(); }
  function keepPick() {
    if (!draft.size) return;
    st.pick = draft.size === lessons.length ? null : lessons.filter((l) => draft.has(l.id)).map((l) => l.id);
    saveState();
  }

  /* --- Page "Les mots" --- */
  function wordsHtml() {
    // A few units: everything is shown at once (she thought Unit 3 was missing when only the first
    // unit was open). The whole year (9 units) would be too long: it opens on the first unit.
    if (!view.unit) view.unit = set.units.length <= 3 ? 'all' : pickedLessons()[0].unit.id;
    const size = (ls) => ls.reduce((n, l) => n + l.words.length, 0);
    const opt = (group, now, list) => list.map(([v, label]) => `<button class="seg__btn" type="button" role="radio" data-v-${group}="${v}" aria-checked="${v === now}">${label}</button>`).join('');
    return `
      <div class="voc-tools">
        <label class="voc-search">${icon('search')}<span class="sr-only">Chercher un mot</span>
          <input type="search" data-v-search value="${esc(view.q)}" placeholder="Chercher en anglais ou en français" autocomplete="off" spellcheck="false"></label>
        <div class="seg voc-seg" role="radiogroup" aria-label="Cacher un côté">${opt('hide', view.hide, [['', 'Tout voir'], ['fr', 'Cacher le français'], ['en', 'Cacher l’anglais']])}</div>
        <div class="voc-chips" role="group" aria-label="Filtrer">
          ${[['all', 'Tous'], ['new', 'Nouveaux'], ['weak', 'À revoir'], ['done', 'Acquis'], ['star', 'Favoris']].map(([v, l]) => `<button class="voc-chip" type="button" data-v-only="${v}" aria-pressed="${v === view.only}">${l}</button>`).join('')}
        </div>
        <div class="voc-chips voc-units" role="group" aria-label="Unités">
          <button class="voc-chip voc-chip--unit" type="button" data-v-unit="all" aria-pressed="${view.unit === 'all'}"><b>Tout</b>${size(lessons)} mots</button>
          ${set.units.map((u) => `<button class="voc-chip voc-chip--unit" type="button" data-v-unit="${u.id}" aria-pressed="${u.id === view.unit}"><b>${unitShort(u)}</b>${u.id === 'intro' ? '' : `${esc(u.name)} · `}${size(u.lessons)} mots</button>`).join('')}
        </div>
      </div>
      <div class="voc-list" data-v-list></div>`;
  }

  function wordRow(w) {
    const on = !!st.star[w.id];
    const side = (lang) => (view.hide === lang
      ? `<button class="voc-word__${lang} is-hidden" type="button" data-v-show aria-label="Montrer la réponse"><span lang="${lang}">${esc(w[lang])}</span></button>`
      : `<span class="voc-word__${lang}" lang="${lang}">${esc(w[lang])}</span>`);
    return `<li class="voc-word"><span class="voc-word__no"><i class="voc-dot is-${level(w)}" title="${LEVELS[level(w)]}"></i>${w.no}</span>${side('en')}${side('fr')}
      <span class="voc-word__tools">${sayBtn(w)}<button class="icon-btn voc-star" type="button" data-v-star="${w.id}" aria-pressed="${on}" aria-label="Favori : ${esc(w.en)}" title="Favori">${icon('star')}</button></span></li>`;
  }

  function drawList() {
    const box = root.querySelector('[data-v-list]');
    const q = plain(view.q.trim());
    const keep = (w) => (view.only === 'all' || (view.only === 'star' ? st.star[w.id] : view.only === 'new' ? level(w) === 0 : view.only === 'weak' ? level(w) === 1 : level(w) === 3))
      && (!q || plain(w.en).includes(q) || plain(w.fr).includes(q));
    // Searching or filtering looks in ALL the units; else one unit at a time
    const wide = q || view.only !== 'all';
    root.querySelector('.voc-units').hidden = !!wide;
    const list = lessons.filter((l) => wide || view.unit === 'all' || l.unit.id === view.unit);
    let unitNow = null;      // a title where a new unit begins
    box.innerHTML = list.map((l) => {
      const ws = l.words.filter(keep);
      if (!ws.length) return '';
      const title = l.unit !== unitNow && set.units.length > 1 ? `<h2 class="voc-unit">${esc(unitName(l.unit))}</h2>` : '';
      unitNow = l.unit;
      return `${title}
        <section class="panel voc-lesson">
          <header><div><h3>${esc(l.name)}</h3><small>Leçon ${l.id}${wide ? ` · ${esc(unitName(l.unit))}` : ''} · n° ${l.words[0].no} à ${l.words[l.words.length - 1].no}</small></div>
            <button class="btn btn--ghost btn--sm" type="button" data-v-lesson="${l.id}">${icon('target')}Réviser</button></header>
          ${bar(count(l.words))}
          <ul>${ws.map(wordRow).join('')}</ul>
        </section>`;
    }).join('') || `<p class="empty">${q ? 'Aucun mot trouvé.' : view.only === 'star' ? 'Pas encore de favori. Touche l’étoile à côté d’un mot.' : 'Aucun mot ici pour le moment.'}</p>`;
  }

  /* --- Page "S’entraîner" --- */
  const MODES = [
    ['smart', 'Mélange malin', 'sparkle', 'Le site choisit l’exercice selon ce que tu sais déjà.'],
    ['cards', 'Cartes', 'cards', 'Lis le mot, retourne la carte, dis si tu savais.'],
    ['mcq', '4 choix', 'grid', 'Trouve la bonne traduction. Parfait pour commencer.'],
    ['type', 'Écrire', 'type', 'Écris la traduction. C’est le plus efficace.'],
    ['listen', 'Écouter', 'sound', 'Écoute le mot anglais et écris-le.'],
    ['match', 'Paires', 'pairs', 'Relie chaque mot à sa traduction.'],
    ['test', 'Test blanc', 'flag', 'Sans aide, avec une note sur 6 à la fin.']
  ];

  function poolOf(from) {
    if (from === 'weak') return unique(words).filter((w) => level(w) === 1);
    if (from === 'star') return unique(words).filter((w) => st.star[w.id]);
    if (from && from.startsWith('u:')) return unique(words.filter((w) => w.lesson.unit.id === from.slice(2)));
    if (from && from.startsWith('l:')) return unique(words.filter((w) => w.lesson.id === from.slice(2)));
    return testWords();
  }

  function trainHtml() {
    const radio = (name, now, list) => list.map(([v, l]) => `<button class="seg__btn" type="button" role="radio" data-v-${name}="${v}" aria-checked="${String(v) === String(now)}">${l}</button>`).join('');
    return `
      <section class="panel voc-setup">
        <label class="field"><span class="voc-label">Quels mots</span>
          <select class="input" data-v-pool>
            <option value="test">Ce qui est au test (${testWords().length})</option>
            <option value="weak">Mes erreurs (${poolOf('weak').length})</option>
            <option value="star">Mes favoris (${poolOf('star').length})</option>
            ${set.units.map((u) => `<optgroup label="${esc(unitName(u))}"><option value="u:${u.id}">${esc(unitName(u))} : tout</option>${u.lessons.map((l) => `<option value="l:${l.id}">${l.id} · ${esc(l.name)} (${l.words.length})</option>`).join('')}</optgroup>`).join('')}
          </select></label>
        <div><span class="voc-label">Sens</span>${dirSeg()}</div>
        <div><span class="voc-label">Combien</span><div class="seg voc-seg" role="radiogroup" aria-label="Nombre de mots">${radio('n', st.n, [[10, '10'], [20, '20'], [40, '40'], [999, 'Tous']])}</div></div>
      </section>
      <div class="voc-modes">
        ${MODES.filter((m) => m[0] !== 'listen' || canSpeak).map(([id, name, ic, text]) => `
          <button class="voc-mode voc-mode--${id}" type="button" data-v-start="${id}"><span class="voc-mode__icon">${icon(ic)}</span><b>${name}</b><small>${text}</small></button>`).join('')}
      </div>`;
  }


  /* ---------- 5. THE GAME WINDOW ----------
     One window (<dialog>) for all the games. G = the game being played:
     { mode, list: [{ w, mode, dir, again }], i, total, right, wrong: [words], results (test) } */
  let G = null;
  const dlg = document.createElement('dialog');
  dlg.className = 'voc-play';
  dlg.setAttribute('aria-label', 'Exercice de vocabulaire');
  document.body.appendChild(dlg);

  function start(mode, pool, n) {
    if (!pool.length) { BM.toast('Il n’y a pas encore de mot ici.'); return; }
    const size = Math.min(n || st.n, pool.length);
    const chosen = mode === 'test' ? shuffle(pool).slice(0, size) : choose(pool, size);
    const dirOf = () => (mode === 'listen' ? 'listen' : st.dir === 'mix' ? (Math.random() < 0.5 ? 'fr' : 'en') : st.dir);
    G = { mode, pool, size, i: 0, right: 0, done: 0, total: chosen.length, wrong: [], results: [], list: chosen.map((w) => ({
      w, dir: dirOf(),
      // "Mélange malin": new word → card, shaky → 4 choices, better known → typing
      mode: mode === 'smart' ? ['cards', 'mcq', 'type', 'type'][level(w)] : mode === 'listen' || mode === 'test' ? 'type' : mode
    })) };
    if (mode === 'match') G.list = chosen.reduce((rows, w, i) => { if (i % 5 === 0) rows.push({ mode: 'match', words: [] }); rows[rows.length - 1].words.push(w); return rows; }, []);
    dlg.style.setProperty('--hue', getComputedStyle(root).getPropertyValue('--hue') || 334);
    dlg.innerHTML = `
      <header class="voc-play__top">
        <button class="icon-btn" type="button" data-v-quit aria-label="Quitter" title="Quitter">${icon('x')}</button>
        <span class="voc-play__bar"><i data-v-progress></i></span>
        <span class="voc-play__count" data-v-count></span>
      </header>
      <div class="voc-play__body" data-v-stage></div>`;
    if (!dlg.open) dlg.showModal();
    ask();
  }

  const stage = () => dlg.querySelector('[data-v-stage]');
  function progress() {
    dlg.querySelector('[data-v-progress]').style.transform = `scaleX(${G.total ? G.done / G.total : 0})`;
    dlg.querySelector('[data-v-count]').textContent = `${G.done} / ${G.total}`;
  }

  function ask() {
    progress();
    const item = G.list[G.i];
    if (!item) { finish(); return; }
    G.answered = false;
    G.tries = 0;
    const { w, dir } = item;
    const from = dir === 'fr' ? 'fr' : 'en';           // the language she SEES
    const to = dir === 'fr' ? 'en' : dir === 'listen' ? 'en' : 'fr';
    item.to = to;
    const label = { en: 'Anglais', fr: 'Français' };
    const again = item.again ? '<span class="pill pill--plain">Encore une fois</span>' : '';
    if (item.mode === 'cards') {
      const face = (lang, side) => `<span class="voc-card__face voc-card__face--${side}"><small>${label[lang]}</small><b lang="${lang}">${esc(w[lang])}</b></span>`;
      stage().innerHTML = `<div class="voc-q">${again}
        <div class="voc-cardwrap"><button class="voc-card" type="button" data-v-flip aria-label="Retourner la carte"><span class="voc-card__in">${face(from, 'front')}${face(to, 'back')}</span></button>${sayBtn(w, 'voc-say--big')}</div>
        <p class="hint" data-v-hint>Touche la carte pour la retourner</p>
        <div class="voc-judge" data-v-judge hidden><button class="btn voc-no" type="button" data-v-know="0">${icon('undo')}À revoir</button><button class="btn voc-yes" type="button" data-v-know="1">${icon('check')}Je savais</button></div></div>`;
      // (the sound would give the answer when the English side is hidden)
      const say = stage().querySelector('[data-v-say]');
      if (say && from === 'fr') say.hidden = true;
    } else if (item.mode === 'mcq') {
      stage().innerHTML = `<div class="voc-q">${again}${prompt(w, from)}
        <div class="voc-options">${options(w, to).map((o, i) => `<button class="voc-option" type="button" data-v-option="${o.id}" lang="${to}"><kbd>${i + 1}</kbd><span>${esc(o[to])}</span></button>`).join('')}</div>
        <div class="voc-feed" data-v-feed aria-live="polite"></div></div>`;
    } else if (item.mode === 'match') {
      item.left = item.words.length;
      const tile = (x, lang) => `<button class="voc-tile" type="button" data-v-tile="${x.id}" data-lang="${lang}" lang="${lang}">${esc(x[lang])}</button>`;
      stage().innerHTML = `<div class="voc-q"><p class="voc-q__label">Relie les paires</p>
        <div class="voc-pairs"><div>${shuffle(item.words).map((x) => tile(x, 'en')).join('')}</div><div>${shuffle(item.words).map((x) => tile(x, 'fr')).join('')}</div></div></div>`;
    } else {
      const head = dir === 'listen'
        ? `<p class="voc-q__label">Écris ce que tu entends</p><div class="voc-actions voc-actions--mid"><button class="btn btn--primary" type="button" data-v-say="${w.id}">${icon('sound')}Écouter</button><button class="btn btn--ghost" type="button" data-v-slow="${w.id}">Plus lent</button></div>`
        : prompt(w, from);
      stage().innerHTML = `<form class="voc-q" data-v-form novalidate>${again}${head}
        <input class="input voc-input" type="text" data-v-answer lang="${to}" aria-label="Ta réponse en ${label[to].toLowerCase()}" placeholder="En ${label[to].toLowerCase()}…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
        <div class="voc-feed" data-v-feed aria-live="polite"></div>
        <div class="voc-judge" data-v-buttons><button class="btn btn--ghost" type="button" data-v-skip>Je ne sais pas</button><button class="btn btn--primary" type="submit">${G.mode === 'test' ? 'Suivant' : 'Vérifier'}</button></div></form>`;
      stage().querySelector('[data-v-answer]').focus();
      if (dir === 'listen') speak(w);
    }
  }

  const prompt = (w, lang) => `<p class="voc-q__label">${lang === 'fr' ? 'En anglais ?' : 'En français ?'}</p><p class="voc-q__word"><span lang="${lang}">${esc(w[lang])}</span>${lang === 'en' ? sayBtn(w) : ''}</p>`;

  // 1 right answer + 3 wrong ones of the same kind (never another word with the same meaning)
  function options(w, to) {
    const kind = (x) => (['phrase', 'pv', 'idm'].includes(x.kind) ? 'phrase' : x.kind);
    const other = unique(words).filter((x) => x.id !== w.id && !overlap(accepted(x, 'fr'), accepted(w, 'fr')) && !overlap(accepted(x, 'en'), accepted(w, 'en')) && !w.syn.includes(x.en) && !x.syn.includes(w.en));
    const near = other.filter((x) => kind(x) === kind(w) && x.lesson.unit === w.lesson.unit);
    const same = other.filter((x) => kind(x) === kind(w));
    const out = [w];
    shuffle(near).concat(shuffle(same), shuffle(other)).some((x) => {
      if (!out.some((o) => o.id === x.id || o[to] === x[to] || overlap(accepted(o, to), accepted(x, to)))) out.push(x);
      return out.length === 4;
    });
    return shuffle(out);
  }

  // The answer of the word on screen is known: count it, and bring a wrong word back a bit later
  function settle(right, strong) {
    const item = G.list[G.i];
    G.answered = true;
    record(item.w, right, strong);
    if (!item.again) {
      if (right) G.right += 1;
      else if (!G.wrong.includes(item.w)) G.wrong.push(item.w);
    }
    if (right) G.done += 1;
    else {
      const copy = { w: item.w, dir: item.dir, mode: item.mode === 'cards' && G.mode === 'smart' ? 'mcq' : item.mode, again: true };
      G.list.splice(Math.min(G.list.length, G.i + 4), 0, copy);
    }
    progress();
  }
  function next() { G.i += 1; ask(); }

  function feedback(kind, html) {
    const el = dlg.querySelector('[data-v-feed]');
    el.className = `voc-feed is-${kind}`;
    el.innerHTML = html;
  }
  const solution = (w) => `<span class="voc-sol"><b lang="en">${esc(w.en)}</b> = <span lang="fr">${esc(w.fr)}</span></span>${sayBtn(w)}`;
  const nextBtn = `<button class="btn btn--primary" type="button" data-v-next>Continuer${icon('chev-right')}</button>`;

  function submit(skip) {
    const item = G.list[G.i];
    const input = dlg.querySelector('[data-v-answer]');
    if (G.answered) { next(); return; }
    const typed = skip ? '' : input.value.trim();
    if (!skip && !typed) { input.focus(); return; }
    const r = skip ? 'no' : check(item.w, typed, item.to);
    if (G.mode === 'test') {
      // Mock test: nothing is said before the end
      const pts = r === 'ok' || r === 'syn' ? 1 : r === 'near' ? 0.5 : 0;
      G.results.push({ w: item.w, to: item.to, typed, pts });
      record(item.w, pts === 1, pts === 1);
      if (pts < 1) G.wrong.push(item.w);
      G.done += 1;
      next();
      return;
    }
    if (r === 'syn' && !G.tries) {
      G.tries = 1;
      feedback('hint', 'C’est juste aussi ! Mais la liste demande un autre mot : essaie encore.');
      input.select();
      return;
    }
    if (r === 'near' && !G.tries) {
      G.tries = 1;
      feedback('hint', 'Presque ! Regarde bien l’orthographe.');
      input.focus();
      return;
    }
    const right = r === 'ok' || r === 'syn';
    settle(right, right && !G.tries);
    input.readOnly = true;
    input.classList.add(right ? 'is-right' : 'is-wrong');
    feedback(right ? 'right' : 'wrong', `<p>${right ? 'Juste !' : 'Pas encore.'}</p>${solution(item.w)}`);
    dlg.querySelector('[data-v-buttons]').innerHTML = `${right || skip ? '' : '<button class="btn btn--ghost" type="button" data-v-mine>Ma réponse était juste</button>'}${nextBtn}`;
  }

  // "Ma réponse était juste": take the mistake back
  function countAsRight() {
    const item = G.list[G.i];
    const k = G.list.findIndex((x, i) => i > G.i && x.w === item.w && x.again);
    if (k > 0) G.list.splice(k, 1);
    if (!item.again) { G.wrong = G.wrong.filter((w) => w !== item.w); G.right += 1; }
    G.done += 1;
    record(item.w, true, true);
    next();
  }

  function pickOption(btn) {
    if (G.answered) return;
    const item = G.list[G.i];
    const right = btn.dataset.vOption === item.w.id;
    dlg.querySelectorAll('[data-v-option]').forEach((b) => {
      b.disabled = true;
      if (b.dataset.vOption === item.w.id) b.classList.add('is-right');
    });
    if (!right) btn.classList.add('is-wrong');
    settle(right, false);
    if (right) { const g = G; const at = G.i; setTimeout(() => { if (G === g && G.i === at && dlg.open) next(); }, 750); return; }
    feedback('wrong', `<p>Pas encore.</p>${solution(item.w)}${nextBtn}`);
    dlg.querySelector('[data-v-next]').focus();
  }

  function flip() {
    const card = dlg.querySelector('[data-v-flip]');
    card.classList.toggle('is-flipped');
    dlg.querySelector('[data-v-judge]').hidden = false;
    dlg.querySelector('[data-v-hint]').hidden = true;
    const say = dlg.querySelector('[data-v-say]');
    if (say) say.hidden = false;
  }

  let tileOn = null;
  function pickTile(tile) {
    const item = G.list[G.i];
    if (tileOn && !tileOn.isConnected) tileOn = null;
    if (!tileOn || tileOn.dataset.lang === tile.dataset.lang) {
      if (tileOn) tileOn.classList.remove('is-on');
      tileOn = tileOn === tile ? null : tile;
      if (tileOn) tileOn.classList.add('is-on');
      return;
    }
    const a = tileOn;
    tileOn = null;
    a.classList.remove('is-on');
    const w = item.words.find((x) => x.id === a.dataset.vTile);
    if (a.dataset.vTile === tile.dataset.vTile) {
      [a, tile].forEach((t) => { t.classList.add('is-right'); t.disabled = true; });
      if (!G.wrong.includes(w)) { G.right += 1; record(w, true, false); }
      G.done += 1;
      item.left -= 1;
      progress();
      if (!item.left) { const g = G; setTimeout(() => { if (G === g && dlg.open) next(); }, 600); }
    } else {
      if (!G.wrong.includes(w)) { G.wrong.push(w); record(w, false); }
      [a, tile].forEach((t) => { t.classList.add('is-wrong'); setTimeout(() => t.classList.remove('is-wrong'), 500); });
    }
  }

  function finish() {
    const test = G.mode === 'test';
    const pts = test ? G.results.reduce((s, r) => s + r.pts, 0) : G.right;
    const part = G.total ? pts / G.total : 0;
    // Swiss mark: 1 + 5 × points ÷ total, rounded to the tenth
    const mark = (Math.round((1 + 5 * part) * 10) / 10).toFixed(1).replace('.', ',');
    const missed = unique(G.wrong);
    const title = part === 1 ? 'Parfait !' : part >= 0.8 ? 'Très bien !' : part >= 0.6 ? 'Bien joué.' : 'C’est un bon début.';
    const line = (w, r) => `<li><span lang="en"><b>${esc(w.en)}</b></span><span lang="fr">${esc(w.fr)}</span>${sayBtn(w)}${r ? `<small>${r.typed ? `Ta réponse : ${esc(r.typed)}${r.pts ? ' (faute d’orthographe : ½ point)' : ''}` : 'Pas de réponse'}</small>` : ''}</li>`;
    const list = test ? G.results.filter((r) => r.pts < 1).map((r) => line(r.w, r)) : missed.map((w) => line(w));
    stage().innerHTML = `<div class="voc-q voc-end">
      ${ring(part, test ? mark : `${Math.round(part * 100)}%`, test ? 'sur 6' : 'du premier coup')}
      <h2>${title}</h2>
      <p class="hint">${test ? `${String(pts).replace('.', ',')} points sur ${G.total}` : `${G.right} sur ${G.total} du premier coup`}</p>
      <div class="voc-actions voc-actions--mid">
        ${missed.length ? `<button class="btn btn--primary" type="button" data-v-retry>${icon('undo')}Refaire mes erreurs (${missed.length})</button>` : ''}
        <button class="btn ${missed.length ? 'btn--ghost' : 'btn--primary'}" type="button" data-v-more>${test ? 'Un autre test' : 'Encore une série'}</button>
        <button class="btn btn--ghost" type="button" data-v-quit>Terminer</button>
      </div>
      ${list.length ? `<h3>À revoir</h3><ul class="voc-missed">${list.join('')}</ul>` : ''}</div>`;
    G.missed = missed;
    G.over = true;
  }

  dlg.addEventListener('close', () => {
    G = null;
    if (canSpeak) speechSynthesis.cancel();
    if (root && root.isConnected) drawPage();      // the new progress shows at once
  });


  /* ---------- 6. CLICKS AND KEYBOARD ---------- */
  // Sound and favourites work on the pages AND in the game window
  function common(e) {
    const say = e.target.closest('[data-v-say], [data-v-slow]');
    if (say) { speak(byId[say.dataset.vSay || say.dataset.vSlow], !!say.dataset.vSlow); return true; }
    return false;
  }

  dlg.addEventListener('click', (e) => {
    if (common(e) || !G) return;
    const hit = (name) => e.target.closest(`[data-v-${name}]`);
    if (hit('quit')) dlg.close();
    else if (hit('flip')) flip();
    else if (hit('know')) { if (!G.answered) { settle(hit('know').dataset.vKnow === '1', false); next(); } }
    else if (hit('option')) pickOption(hit('option'));
    else if (hit('tile')) pickTile(hit('tile'));
    else if (hit('skip')) submit(true);
    else if (hit('mine')) countAsRight();
    else if (hit('next')) next();
    else if (hit('retry')) start(G.mode === 'listen' ? 'listen' : 'type', G.missed, G.missed.length);
    else if (hit('more')) start(G.mode, G.pool, G.size);
  });
  dlg.addEventListener('submit', (e) => { e.preventDefault(); if (G && !G.over) submit(false); });
  dlg.addEventListener('keydown', (e) => {
    if (!G || G.over || e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return;
    const item = G.list[G.i];
    if (!item) return;
    if (item.mode === 'mcq' && /^[1-4]$/.test(e.key)) {
      const b = dlg.querySelectorAll('[data-v-option]')[e.key - 1];
      if (b) pickOption(b);
    } else if (item.mode === 'cards') {
      const shown = !dlg.querySelector('[data-v-judge]').hidden;
      if (e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); flip(); }
      else if (shown && (e.key === '1' || e.key === 'ArrowLeft')) dlg.querySelector('[data-v-know="0"]').click();
      else if (shown && (e.key === '2' || e.key === 'ArrowRight')) dlg.querySelector('[data-v-know="1"]').click();
    }
  });

  const smooth = (fn) => (BM.vt ? BM.vt(fn) : fn());
  // One group of buttons: only the chosen one changes (the pill slides)
  function mark(name, attr, value) {
    root.querySelectorAll(`[data-v-${name}]`).forEach((b) => b.setAttribute(attr, String(b.getAttribute(`data-v-${name}`) === String(value))));
  }

  function onClick(e) {
    if (common(e)) return;
    const hit = (name) => e.target.closest(`[data-v-${name}]`);
    let b;
    if ((b = hit('page'))) {
      page = b.dataset.vPage;
      try { sessionStorage.setItem('bm-voc-page', page); } catch (err) { /* ignore */ }
      smooth(drawPage);
    } else if ((b = hit('start'))) {
      const from = b.dataset.vFrom;
      start(b.dataset.vStart, poolOf(from || view.pool), from ? (from === 'weak' ? 40 : 20) : st.n);
    } else if ((b = hit('lesson'))) {
      start('smart', poolOf(`l:${b.dataset.vLesson}`), 30);
    } else if ((b = hit('star'))) {
      const id = b.dataset.vStar;
      if (st.star[id]) delete st.star[id]; else st.star[id] = 1;
      b.setAttribute('aria-pressed', String(!!st.star[id]));
      saveState();
    } else if ((b = hit('show'))) {
      b.classList.toggle('is-hidden');
    } else if ((b = hit('hide'))) {
      view.hide = b.dataset.vHide; mark('hide', 'aria-checked', view.hide); drawList();
    } else if ((b = hit('only'))) {
      view.only = b.dataset.vOnly; mark('only', 'aria-pressed', view.only); drawList();
    } else if ((b = hit('unit'))) {
      view.unit = b.dataset.vUnit; mark('unit', 'aria-pressed', view.unit); drawList();
    } else if ((b = hit('dir'))) {
      st.dir = b.dataset.vDir; mark('dir', 'aria-checked', st.dir); saveState();
    } else if ((b = hit('n'))) {
      st.n = Number(b.dataset.vN); mark('n', 'aria-checked', st.n); saveState();
    } else if ((b = hit('pick-lesson'))) {
      const id = b.dataset.vPickLesson;
      if (draft.has(id)) draft.delete(id); else draft.add(id);
      syncPick(); keepPick();
    } else if (hit('pick-all')) {
      draft = new Set(lessons.map((l) => l.id)); syncPick(); keepPick();
    } else if (hit('pick-none')) {
      draft = new Set(); syncPick();
    } else if (hit('reset')) {
      const before = JSON.stringify(st);
      st.w = {}; st.plan = null; st.resetAt = Date.now();
      saveState(); smooth(drawPage);
      const mine = set.id;
      BM.toast('Avancée remise à zéro.', { action: 'Annuler', onAction: () => {
        if (!set || set.id !== mine) return;
        st = JSON.parse(before); saveState(); drawPage();
      } });
    }
  }
  function onChange(e) {
    if (e.target.matches('[data-v-pool]')) view.pool = e.target.value;
    if (e.target.matches('[data-v-pick-unit]')) {
      set.units.find((u) => u.id === e.target.dataset.vPickUnit).lessons.forEach((l) => { if (e.target.checked) draft.add(l.id); else draft.delete(l.id); });
      syncPick(); keepPick();
    }
  }
  function onInput(e) {
    if (e.target.matches('[data-v-search]')) { view.q = e.target.value; drawList(); }
  }
  // "Ce qui est au test" opens / closes ("toggle" does not bubble: caught on its way down)
  function onToggle(e) {
    if (!e.target.matches('[data-v-pick]')) return;
    if (e.target.open) { view.pickOpen = true; openPick(); }
    else if (view.pickOpen) { view.pickOpen = false; smooth(drawPage); }   // closed: the plan is made again
  }

  /* BM.vocab.open(element, { id, units, date, tips }) draws the trainer in the element.
     BM.vocab.close() forgets it (she leaves the test). */
  BM.vocab = {
    has: (id) => !!(BM.vocabSets && BM.vocabSets[id]),
    open(el, o) {
      if (!prepare(o.id, o.units)) return false;
      if (root !== el) {
        el.addEventListener('click', onClick);
        el.addEventListener('change', onChange);
        el.addEventListener('input', onInput);
        el.addEventListener('toggle', onToggle, true);
      }
      root = el;
      testDate = o.date || null;
      tipsHtml = o.tips || '';
      view = { unit: '', hide: '', only: 'all', q: '', pool: 'test', pickOpen: false };
      page = 'plan';
      try { const p = sessionStorage.getItem('bm-voc-page'); if (PAGES.some((x) => x[0] === p)) page = p; } catch (e) { /* ignore */ }
      loadState();
      drawShell();
      return true;
    },
    close() { if (dlg.open) dlg.close(); if (root) root.innerHTML = ''; st = null; },
    _check: check, _words: () => words     // (used by the tests)
  };
})();
