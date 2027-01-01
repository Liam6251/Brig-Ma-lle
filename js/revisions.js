/* =============================================================
   BRIG MAËLLE · the revision sheets ("fiches de révision")
   -------------------------------------------------------------
   This file holds the CONTENT of the revisions. Liam writes them
   (with Claude) and they appear by themselves on the "Révision" page,
   under the right branch.

   HOW A SHEET FINDS ITS BRANCH
   "branch" must be the NAME of one of Maëlle's branches.
   Capitals and accents don't matter: "francais" = "Français".
   If no branch has that name, the sheet stays hidden.

   ONE SHEET LOOKS LIKE THIS:
   {
     id: 'fr-passe-compose',        // unique, lowercase letters, numbers and "-"
     branch: 'Français',            // name of the branch
     title: 'Le passé composé',
     description: 'Pour le test…',  // optional: a short sentence
     date: '2026-12-10',            // optional: the date (year-month-day)
     test: 'Test de conjugaison',   // optional: the test it prepares for
                                    // (later: filled by the Agenda when she adds a test)
     blocks: [ ... ]                // the content, block by block (see below)
   }

   A VOCABULARY SHEET has no "blocks" but:
     vocab: 'en-year1'              // a word list (js/vocab-year1.js) → opens the trainer (js/vocab.js)
     tips: [ ... ]                  // blocks for its page "Astuces"
   Also possible on every sheet:
     also: ['English']              // other names of the branch
     addTest: { title, description }// puts the test in her Agenda on "date" if there is none

   THE BLOCKS (each one is a box on the page):
   { type: 'heading',    text: 'Titre d’une partie' }        → a numbered part, listed in "Sommaire"
   { type: 'text',       text: 'Un paragraphe…' }            → normal text
   { type: 'list',       items: ['…', '…'] }                 → bullet points
   { type: 'steps',      items: ['…', '…'] }                 → numbered steps (1, 2, 3)
   { type: 'definition', term: 'Mot', text: 'Ce qu’il veut dire' }
   { type: 'remember',   text: '…'  or  items: [...] }       → "À retenir" (pink box)
   { type: 'example',    text: '…'  or  items: [...] }       → "Exemple" (green box)
   { type: 'warning',    text: '…'  or  items: [...] }       → "Attention" (orange box)
   { type: 'tip',        text: '…'  or  items: [...] }       → "Astuce" (yellow box)
   { type: 'vocab',      columns: ['Français', 'Allemand'], rows: [['le chat', 'die Katze']] }
   { type: 'question',   question: '…', answer: '…' }        → "Teste-toi": the answer is hidden

   In any text: **mot** = bold, ==mot== = highlighted.
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});

  /* ---------- THE SHEETS ----------
     One after the other. */

  // "Astuces" of the English vocabulary (every word comes from the list of the book)
  const ENGLISH_TIPS = [
    { type: 'heading', text: 'Réviser ce voc sans y passer la nuit' },
    { type: 'steps', items: [
      'Ouvre **Mon plan** et coche seulement les leçons qui sont au test.',
      'Fais une leçon à la fois, environ **20 mots**. Une courte pause, puis la suivante.',
      'Commence par **4 choix** ou **Cartes**, puis passe vite à **Écrire** : c’est là que le mot reste.',
      'Le soir, refais seulement **Mes erreurs**. Le lendemain matin, encore une fois, 5 minutes.',
      'La veille, fais un **Test blanc**, puis dors : ta mémoire range les mots pendant la nuit.'
    ] },
    { type: 'remember', items: [
      'Relire la liste donne l’impression de savoir. **Se tester**, c’est ce qui fait vraiment retenir.',
      'Apprends **dans les deux sens** : du français vers l’anglais, et de l’anglais vers le français.',
      '3 fois 15 minutes dans la journée valent mieux qu’une heure d’un coup.'
    ] },
    { type: 'tip', items: [
      'Dis le mot **à voix haute** avec le bouton du son, puis écris-le sans regarder.',
      'Un mot ne rentre pas ? Invente une image drôle. « Cave » = une grotte où tu as oublié ta valise.',
      'Mets une étoile aux mots difficiles : ils se retrouvent tous dans **Favoris**.',
      'Apprends les mots par groupes (la météo, la maison, le travail) plutôt que dans le désordre.'
    ] },

    { type: 'heading', text: 'Les faux amis de la liste' },
    { type: 'text', text: 'Ces mots ressemblent au français, mais ils veulent dire ==autre chose==.' },
    { type: 'vocab', columns: ['Anglais', 'Veut dire', 'Attention'], rows: [
      ['sensible', 'raisonnable', '« sensible » = sensitive'],
      ['attend', 'assister à', '« attendre » = wait'],
      ['pass (an exam)', 'réussir', '« passer un examen » = take an exam'],
      ['lecture', 'la conférence', '« la lecture » = reading'],
      ['argument', 'la dispute', 'argue with = se disputer avec'],
      ['relative', 'le / la parent(e), la famille', '« les parents » (père et mère) = parents'],
      ['novel', 'le roman', '« une nouvelle » (histoire) = a short story'],
      ['experiment', 'l’expérience scientifique', 'work experience = expérience professionnelle'],
      ['stage', 'la scène', '« faire un stage » = get work experience'],
      ['bookshop', 'la librairie', 'library = la bibliothèque'],
      ['cave', 'la grotte', '« la cave » = cellar'],
      ['grape', 'le raisin', 'raisin = le raisin sec'],
      ['coin', 'la pièce de monnaie', '« le coin » = corner'],
      ['trainer', 'la basket', 'train = s’entraîner'],
      ['rude', 'impoli(e)', '« rude » (difficile) = tough, harsh'],
      ['sale', 'les soldes', '« sale » = dirty'],
      ['confident', 'sûr(e) de soi', '« un confident » (à qui on dit ses secrets) = a confidant']
    ] },

    { type: 'heading', text: 'Do, make, go, play, get, take, have' },
    { type: 'text', text: 'Apprends toujours **le verbe avec le mot**. Les voici rangés par verbe.' },
    { type: 'vocab', columns: ['Verbe', 'Avec quoi'], rows: [
      ['do', 'your homework, the housework, chores, a warm-up, press-ups, karate, yoga, athletics, a degree, an apprenticeship, research into'],
      ['make', 'the bed, a mistake, a reservation, progress, friends, eye contact'],
      ['go + -ing', 'cycling, canoeing, climbing, hiking, jogging, ice skating'],
      ['go', 'home, abroad, to bed, to school, to the gym, for a walk, on a guided tour'],
      ['play', 'football, rugby, basketball, volleyball, badminton'],
      ['get', 'up, dressed, engaged, married, a job, a degree, a driving licence, time off'],
      ['take', 'the bus, risks, orders, part in, an interest in, out the rubbish'],
      ['have', 'breakfast, a shower, lessons, difficulty, a lot of energy']
    ] },
    { type: 'tip', text: 'Pour le sport : **play** = un jeu avec un ballon ou une raquette. **go** = une activité en -ing. **do** = le reste (yoga, karate, athletics).' },

    { type: 'heading', text: 'Petit mot après le verbe, grand changement' },
    { type: 'vocab', columns: ['Anglais', 'Français'], rows: [
      ['give up', 'abandonner, arrêter'],
      ['give away', 'donner (gratuitement)'],
      ['get on', 'se débrouiller'],
      ['get along with', 'bien s’entendre avec'],
      ['take up', 'se mettre à (un loisir)'],
      ['take on', 'accepter, se charger de'],
      ['look after', 's’occuper de'],
      ['look up to', 'admirer'],
      ['look round', 'se retourner'],
      ['put off', 'reporter'],
      ['hang up', 'raccrocher'],
      ['turn up', 'arriver, se pointer'],
      ['run out of', 'ne plus avoir de'],
      ['carry out', 'effectuer'],
      ['set up', 'créer, fonder']
    ] },

    { type: 'heading', text: 'Les pièges d’orthographe' },
    { type: 'list', items: [
      '**receipt** : le ==p== ne se prononce pas, mais il s’écrit.',
      '**embarrassed** : deux r et deux s.',
      '**disappointed** : un s et deux p.',
      '**successfully** : deux c, deux s, deux l.',
      '**lightning** (l’éclair) : pas de e au milieu.',
      '**desert** = le désert, avec un seul s. Avec deux s, **dessert**, ça se mange.',
      '**jewellery**, **centre**, **theatre**, **programme** : c’est l’anglais britannique, comme dans ton livre.'
    ] },
    { type: 'warning', text: '**luggage** et **equipment** n’ont jamais de s : on dit « five pieces of luggage ».' },

    { type: 'heading', text: 'Un mot appris, plusieurs gagnés' },
    { type: 'list', items: [
      'La météo : ajoute **-y**. sun → sunny, wind → windy, storm → stormy, fog → foggy, cloud → cloudy.',
      '**-ed** = ce que je ressens (annoyed, disappointed, worried). **-ing** = ce qui cause l’effet (boring, tiring, interesting).',
      '**-ly** = souvent « -ment ». complete → completely, sad → sadly, careful → carefully.',
      '**un-** ou **in-** = le contraire. healthy → unhealthy, convenient → inconvenient.'
    ] },

    { type: 'heading', text: 'Le jour du test' },
    { type: 'steps', items: [
      'Relis tes erreurs et tes favoris, rien de nouveau.',
      'Commence par les mots que tu sais. Les autres reviennent souvent tout seuls.',
      'Un mot te manque ? Pense à la leçon où il était, puis écris quelque chose : une case vide ne rapporte rien.',
      'Garde 2 minutes pour vérifier les lettres doubles et les petits mots (to, of, in, up).'
    ] }
  ];

  BM.revisions = [
    {
      id: 'en-voc-year1',
      branch: 'Anglais',
      also: ['English', 'Ang', 'Ang.', 'Angl.'],
      title: 'Vocabulaire Year 1',
      description: 'Tout le vocabulaire du livre, en anglais et en français, avec des exercices dans les deux sens.',
      test: 'Examen 2',             // the name of her test in the Agenda
      date: '2027-01-04',
      vocab: 'en-year1',
      // No English test on that day in her Agenda? The site adds this one (once, see js/cloud.js)
      addTest: { title: 'Vocabulaire Year 1', description: 'Ajouté par Liam. La révision est prête dans Révision.' },
      tips: ENGLISH_TIPS
    }
  ];

  /* Is this sheet for the branch with this name? (capitals and accents don't matter,
     "also" = other names she may have given to the branch) */
  const plain = (t) => String(t || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  BM.sheetIsFor = (sheet, name) => [sheet.branch].concat(sheet.also || []).some((n) => plain(n) === plain(name));

  /* TESTS ADDED BY LIAM: a sheet with "addTest" puts its test in her Agenda when she has no test
     of that branch on that day. Only once: the sheet's id is kept in bm-data ("liamTests"), so a
     test she deletes does not come back. Returns true if something was added. */
  BM.addLiamTests = () => {
    const D = BM.data;
    const data = D.load();
    const known = Array.isArray(data.liamTests) ? data.liamTests : [];
    let added = false;
    BM.revisions.forEach((s) => {
      if (!s.addTest || known.includes(s.id) || s.date < D.dayKey(new Date())) return;
      const branch = data.branches.find((b) => BM.sheetIsFor(s, b.name));
      if (!branch || data.tests.some((t) => t.branchId === branch.id && (t.date === s.date || (s.test && plain(t.title) === plain(s.test))))) return;
      data.tests.push({ id: `liam-${s.id}`, branchId: branch.id, title: s.addTest.title, description: s.addTest.description || '', date: s.date, inRevision: true });
      known.push(s.id);
      added = true;
    });
    data.liamTests = known;
    return added && D.save(data);
  };


  /* ---------- EXAMPLE SHEET ----------
     Not linked to any branch. It shows every kind of block,
     and opens with the "Voir un exemple" link.
     To hide that link, set showExample to false. */
  BM.revisionSettings = { showExample: false };

  BM.revisionExample = {
    id: 'exemple',
    branch: null,
    title: 'Exemple de fiche',
    description: 'Voici à quoi ressemble une fiche. Chaque boîte est un bloc.',
    date: null,
    test: null,
    blocks: [
      { type: 'heading', text: 'Comment lire une fiche' },
      { type: 'text', text: 'Une fiche est faite de **blocs**, du haut vers le bas. Les parties numérotées sont aussi dans le ==Sommaire==, en haut de la fiche.' },
      { type: 'definition', term: 'Bloc', text: 'Une boîte avec un seul type d’information : une définition, un exemple, une chose à retenir…' },
      { type: 'remember', items: ['Le rose = **à retenir**.', 'Le vert = un exemple.', 'L’orange = une erreur à éviter.'] },
      { type: 'example', text: 'Le titre, la date et le test sont en haut. Le contenu est en dessous.' },

      { type: 'heading', text: 'Réviser étape par étape' },
      { type: 'steps', items: ['Lis la fiche une première fois.', 'Cache les réponses et teste-toi.', 'Relis ce qui est en rose.'] },
      { type: 'list', items: ['Une liste simple', 'pour les idées courtes', 'sans ordre précis'] },
      { type: 'warning', text: 'Ne lis pas seulement : **teste-toi**, c’est comme ça qu’on retient.' },
      { type: 'tip', text: 'Révise un peu chaque jour plutôt que tout la veille.' },

      { type: 'heading', text: 'Vocabulaire et questions' },
      { type: 'vocab', columns: ['Mot', 'Sens'], rows: [['réviser', 'revoir pour apprendre'], ['une fiche', 'un résumé court'], ['un test', 'une évaluation en classe']] },
      { type: 'question', question: 'De quelle couleur est la boîte « À retenir » ?', answer: 'Rose.' }
    ]
  };
})();
