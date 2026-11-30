/* =============================================================
   BRIG MAËLLE · Firebase settings (the account + online save)
   -------------------------------------------------------------
   Paste here the "firebaseConfig" of your Firebase project:
   Firebase console → ⚙ Paramètres du projet → Général →
   "Vos applications" → l'app Web → "Configuration du SDK" (Config).

   It is NOT a secret: these values are made to be in the site's code.
   What protects her data are the "Règles" of Firestore (see
   docs/firebase-setup.md): each account can only read its own data.

   While apiKey is empty, the site works like before, without account
   (everything stays on the device).
   ============================================================= */
window.BM_FIREBASE = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: ''
};
