# Activer le compte (Firebase)

Le site garde tout dans le navigateur. Avec Firebase, Maëlle se connecte **une fois** par appareil
(e-mail + mot de passe), reste connectée, et retrouve **les mêmes données partout** :
branches, notes, tests, minuteurs, réglages, notes écrites et dessins.
Les photos / PDF restent sur l'appareil où elles ont été ajoutées.

Tu peux utiliser **le même projet Firebase** que le site langue des signes.

> **C'est fait (30.11.2026)** : le site utilise le projet `lsf-maelle` (le même que le site langue
> des signes, donc le même e-mail + mot de passe marche sur les deux). Les règles des deux sites
> sont dans `firestore.rules`. Les étapes ci-dessous restent pour mémoire.

## 1. Le projet Firebase
1. Va sur https://console.firebase.google.com et ouvre ton projet (ou crée-en un, gratuit).
2. **Authentication** → *Sign-in method* → active **E-mail/Mot de passe**.
3. **Authentication** → *Settings* → *Domaines autorisés* → ajoute `liam6251.github.io`
   (il y est peut-être déjà, grâce au site langue des signes).
4. **Firestore Database** → crée la base si elle n'existe pas (mode production, région `europe-west`).

## 2. Les règles de sécurité (Firestore → Règles)
Chaque compte ne peut lire et écrire **que ses propres données**.
Si le projet a déjà des règles (site langue des signes), **ajoute** seulement le bloc
`match /users/{uid}/brig...` à côté des règles existantes, puis clique sur **Publier**.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Brig Maëlle: her own data only
    match /users/{uid}/brig/{doc} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    match /users/{uid}/brig_notes/{note} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## 3. La configuration dans le site
Firebase → ⚙ *Paramètres du projet* → *Général* → *Vos applications* → l'app **Web**
(ou *Ajouter une app* → Web) → **Configuration du SDK** → *Config*.
Copie les 6 valeurs dans `js/cloud-config.js` (ou donne-les à Claude).
Ce ne sont **pas** des secrets : elles sont faites pour être dans le code du site.

## 4. Mettre le site sur GitHub Pages
GitHub → le dépôt → *Settings* → *Pages* → *Deploy from a branch* → `main` / `(root)`.
L'adresse sera `https://liam6251.github.io/Brig-Ma-lle/`.

## Comment ça marche (pour plus tard)
- Données : `users/{uid}/brig/state` → `{ keys: { "bm-data": { v: "…", t: 1732960000000 }, … } }`.
  Pour chaque clé, la plus récente gagne (`t`). Envoi 1,5 s après un changement.
- Notes et dessins : `users/{uid}/brig_notes/{test:ID}` → `{ key, json, deleted, t }`.
- Code : `js/cloud.js` (tout est expliqué en commentaires).
