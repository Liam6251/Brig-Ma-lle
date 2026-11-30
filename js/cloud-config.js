/* =============================================================
   BRIG MAËLLE · Firebase settings (the account + online save)
   -------------------------------------------------------------
   Paste here the "firebaseConfig" of your Firebase project:
   Firebase console → ⚙ Paramètres du projet → Général →
   "Vos applications" → l'app Web → "Configuration du SDK" (Config).

   It is NOT a secret: these values are made to be in the site's code.
   What protects her data are the "Règles" of Firestore (see
   docs/firebase-setup.md): each account can only read its own data.

   Same Firebase project as the sign language site (lsf-maelle):
   Maëlle can use the same e-mail + password on both sites.
   If apiKey is emptied, the site works without account (device only).
   ============================================================= */
window.BM_FIREBASE = {
  apiKey: 'AIzaSyBEAeS-rT0xkn9Z7iglUS6mbfL54lLLMMM',
  authDomain: 'lsf-maelle.firebaseapp.com',
  projectId: 'lsf-maelle',
  storageBucket: 'lsf-maelle.firebasestorage.app',
  messagingSenderId: '260858359992',
  appId: '1:260858359992:web:0f602babcc5e9da608044d'
};
