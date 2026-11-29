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
     Empty for now: add the sheets here, one after the other. */
  BM.revisions = [
  ];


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
