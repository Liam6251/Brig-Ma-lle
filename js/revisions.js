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
     units: ['u2', 'u3']            // optional: only these units of the list (nothing = all)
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

  // "Astuces" for the test on Units 2 and 3 (every word comes from her list)
  const TIPS_UNITS_2_3 = [
    { type: 'heading', text: 'Ta méthode pour ces 165 mots' },
    { type: 'steps', items: [
      '**Un jour, une unité.** D’abord Unit 2 (la maison), puis Unit 3 (la santé et le sport). Le dernier jour, tu revois tout.',
      'Fais **une leçon à la fois**, puis 5 minutes de pause. Il y a 12 petites leçons, pas un gros bloc.',
      'Commence par **Cartes** ou **4 choix**. Dès que ça va, passe à **Écrire** : c’est là que le mot reste.',
      'Le soir, refais seulement **Mes erreurs**. Le lendemain matin, encore une fois, 5 minutes.',
      'La veille, fais un **Test blanc**, puis dors : ta mémoire range les mots pendant la nuit.'
    ] },
    { type: 'remember', items: [
      'Relire la liste donne l’impression de savoir. **Se tester**, c’est ce qui fait vraiment retenir.',
      'Travaille **dans les deux sens** : français → anglais, et anglais → français.',
      'Les numéros dans **Les mots** sont les mêmes que sur ta feuille : 1 à 84 pour Unit 2, 85 à 165 pour Unit 3.'
    ] },

    { type: 'heading', text: 'Le bon verbe avec le bon mot' },
    { type: 'text', text: 'Un tiers de ta liste, ce sont des **expressions avec un verbe**. Apprends-les par famille : tu en retiens 7 d’un coup.' },
    { type: 'vocab', columns: ['Verbe', 'Avec quoi'], rows: [
      ['do', 'your homework, all the housework, a warm-up, press-ups, athletics, karate, yoga'],
      ['make', 'the bed, a mistake'],
      ['have', 'a shower, breakfast, lessons, a lot of energy'],
      ['go to', 'bed, school, the gym, a dance class'],
      ['go …ing', 'go hiking, go jogging, go ice skating'],
      ['go', 'home (sans « to » !), for a walk'],
      ['play', 'badminton, volleyball, basketball, football, rugby'],
      ['get', 'up, dressed']
    ] },
    { type: 'tip', text: 'Pour le sport : **play** = avec un ballon, une balle ou un volant. **go** = activité en -ing. **do** = le reste (karate, yoga, athletics).' },

    { type: 'heading', text: 'Le ménage : l’objet et l’action' },
    { type: 'text', text: 'Imagine que tu ranges ta maison. Chaque **objet** va avec son **action**.' },
    { type: 'vocab', columns: ['L’objet', 'L’action'], rows: [
      ['broom (le balai)', 'sweep the floor (balayer le sol)'],
      ['duster (le chiffon)', 'dust the shelves (dépoussiérer les étagères)'],
      ['ironing board (la planche à repasser)', 'iron your clothes (repasser tes vêtements)'],
      ['wardrobe (l’armoire)', 'fold the clothes, puis put away clothes (plier, puis ranger)'],
      ['washing machine', 'load = remplir, empty = vider'],
      ['washing line, tumble dryer', 'pour sécher : la corde à linge, le sèche-linge'],
      ['the table', 'lay = mettre (avant), clear = débarrasser (après)'],
      ['the dishes', 'wash = faire la vaisselle, dry = l’essuyer']
    ] },

    { type: 'heading', text: 'Les maisons, de la plus seule à la plus collée' },
    { type: 'list', items: [
      '**detached house** : détachée, toute seule. La maison individuelle.',
      '**semi-detached house** : à moitié détachée, collée d’un seul côté. La maison jumelée.',
      '**terraced house** : en rangée, avec des voisins collés. La maison mitoyenne.',
      '**apartment block** : l’immeuble. **basement flat** : l’appartement en sous-sol.',
      '**new build house** : la maison neuve. **houseboat** : house + boat, la maison-bateau.'
    ] },

    { type: 'heading', text: 'Les mots pièges' },
    { type: 'text', text: 'Ces mots ressemblent à un mot français, ou à un autre mot anglais. ==Lis-les deux fois.==' },
    { type: 'vocab', columns: ['Anglais', 'Veut dire', 'Attention'], rows: [
      ['miserable', 'malheureux', 'surtout « très triste », pas « pauvre »'],
      ['so rude', 'tellement impoli(e)', 'pas « rude » (dur)'],
      ['cooker', 'la cuisinière (l’appareil)', 'la personne qui cuisine = cook'],
      ['kitchen', 'la cuisine', 'chicken = le poulet'],
      ['hall', 'l’entrée (la pièce), le couloir', 'entrance = l’entrée (là où on entre)'],
      ['chimney', 'la cheminée (conduit)', 'celle du salon = fireplace'],
      ['trainer', 'la basket', 'train = s’entraîner'],
      ['grape', 'le raisin', 'raisin = le raisin sec'],
      ['recipe', 'la recette', 'receipt = le ticket de caisse'],
      ['court', 'le terrain', '« court » (pas long) = short'],
      ['goal', 'le but', 'shoot = tirer (au but)'],
      ['well done', 'bien cuit(e)', 'veut aussi dire « bravo »'],
      ['support', 'soutenir, encourager', '« supporter » (tolérer) = put up with'],
      ['notice', 'remarquer', '« la notice » = instructions'],
      ['benefit', 'l’avantage, le bienfait', '« le bénéfice » (argent) = profit']
    ] },

    { type: 'heading', text: 'Un petit mot change tout' },
    { type: 'text', text: 'Le verbe est simple, mais le petit mot derrière change le sens. Compare-les **deux par deux**.' },
    { type: 'vocab', columns: ['Anglais', 'Français'], rows: [
      ['give up', 'renoncer à, arrêter'],
      ['give away', 'donner (gratuitement)'],
      ['get on', 'se débrouiller, s’en sortir'],
      ['get up', 'se lever'],
      ['go on', 'se passer (« What’s going on? »)'],
      ['set up', 'créer, fonder'],
      ['find out', 'découvrir, se renseigner'],
      ['check out', 'quitter l’hôtel, régler la note'],
      ['bring together', 'rassembler, rapprocher'],
      ['take out', 'sortir (la poubelle)'],
      ['put away', 'ranger'],
      ['focus on', 'se concentrer sur']
    ] },
    { type: 'warning', text: 'Le petit mot compte au test : **fed up ==with==**, **focus ==on==**, **keep track ==of==**, **succeed ==in== doing**.' },

    { type: 'heading', text: 'Des images pour les mots difficiles' },
    { type: 'text', text: 'Plus l’image est bête, mieux elle reste.' },
    { type: 'list', items: [
      '**bucket** (le seau) : un **bouquet** de fleurs dans un seau.',
      '**broom** (le balai) : la sorcière démarre son balai, « **vroum** » !',
      '**roof** (le toit) : un chien sur le toit qui fait « **rouf** ».',
      '**helmet** (le casque) : **Hélène met** son casque.',
      '**rug** (le tapis) : jouer au **rug**by sur le tapis du salon.',
      '**bean** (le haricot) : Mr **Bean** mange des haricots.',
      '**cabbage** (le chou) : un chou géant dans une **caba**ne.',
      '**wardrobe** (l’armoire) : presque « **garde-robe** ».',
      '**outhouse** (les toilettes extérieures) : **out** (dehors) + **house** (maison).',
      '**watermelon** (la pastèque) : un **melon** plein d’**eau** (water).'
    ] },

    { type: 'heading', text: 'Les pièges d’orthographe' },
    { type: 'list', items: [
      '**embarrassed** : deux r et deux s.',
      '**disappointed** : un s, deux p.',
      '**succeed** : deux c, deux e.',
      '**vacuum cleaner** : un c, puis deux u.',
      '**broccoli** : deux c, un seul l.',
      '**carbohydrate** : carbo + hydrate.',
      '**spinach** : il finit par -ch.',
      '**vegetarian**, **electricity**, **traditional** : sans accent, et la fin change.'
    ] },
    { type: 'tip', items: [
      '**-ed** = ce que je ressens : annoyed, confused, disappointed, embarrassed, frightened, worried.',
      '**un-** ou **im-** = le contraire : healthy → unhealthy, balanced → unbalanced, patient → impatient.'
    ] },

    { type: 'heading', text: 'Le jour du test' },
    { type: 'steps', items: [
      'Le matin, relis tes erreurs et tes favoris. Rien de nouveau.',
      'Commence par les mots que tu sais. Les autres reviennent souvent tout seuls.',
      'Un mot te manque ? Pense à sa famille : la cuisine, le ménage, le sport… Puis écris quelque chose : une case vide ne rapporte rien.',
      'Garde 2 minutes pour vérifier les lettres doubles et les petits mots (up, on, of, with).'
    ] }
  ];

  BM.revisions = [
    {
      id: 'en-voc-units-2-3',
      branch: 'Anglais',
      also: ['English', 'Ang', 'Ang.', 'Angl.'],
      title: 'Vocabulaire Units 2 et 3',
      description: 'Home sweet home et Staying healthy : tes 165 mots, dans les deux sens.',
      test: 'Examen 2',             // the name of her test in the Agenda
      date: '2027-01-04',
      vocab: 'en-year1',
      units: ['u2', 'u3'],          // only these units of the list (she marked pages 9 to 16)
      tips: TIPS_UNITS_2_3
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
