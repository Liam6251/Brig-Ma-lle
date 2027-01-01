/* =============================================================
   BRIG MAËLLE · the ACCOUNT: sign in once, the same data everywhere
   -------------------------------------------------------------
   With Firebase (Google): she signs in with her e-mail + password,
   once per device, and stays signed in. Everything she changes is
   saved automatically in HER account, and comes to her other devices
   (phone, computer, tablet) at once.

   What is synced:
     - her branches, grades, tests (bm-data), timer sessions (bm-timer),
       goals, settings (colors, theme...), last choices
     - her written notes and drawings (Révision → Mes notes)
   Photos / PDF stay on the device where they were added (for now).

   HOW IT WORKS (local first: the site never waits for Internet)
   1. The site still reads and writes localStorage, like before.
   2. Every time a synced key is written, we note WHEN ("bm-sync-meta":
      { "bm-data": 1732960000000, ... }) and send it 1,5 s later to
      Firestore: users/{her id}/brig/state → { keys: { "bm-data": { v, t } } }
      (v = the saved text, t = the time it was changed).
   3. Firestore tells every open device at once (onSnapshot). For each
      key, the NEWEST one wins (bigger t).
   4. Notes and drawings: one document per test in users/{id}/brig_notes.
   5. No Internet? Everything keeps working; it syncs when it comes back.

   Without a configuration (js/cloud-config.js empty) nothing happens:
   the site works on the device only, like before.
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});
  const CFG = window.BM_FIREBASE || {};
  const CONFIGURED = !!(CFG.apiKey && CFG.projectId);

  // The library, from the jsdelivr CDN (an exact version: it never changes by itself)
  const LIB = 'https://cdn.jsdelivr.net/npm/firebase@10.12.2/';
  const LIB_FILES = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];

  // What goes to the account (things that only make sense on one device stay out)
  const SYNC_KEYS = ['bm-data', 'bm-timer', 'bm-grade-goals', 'bm-settings', 'bm-agenda-view',
    'bm-grades-period', 'bm-board-tools', 'bm-last-branch', 'bm-notifs', 'bm-vocab'];
  const META_KEY = 'bm-sync-meta';      // { key: time of the last change on THIS device }
  const LAST_KEY = 'bm-sync-last';      // time of the last good sync (shown in Réglages)
  const PUSH_DELAY = 1500;              // wait 1,5 s after a change (many quick changes = 1 send)

  // The real localStorage functions (we watch them below)
  const rawSet = Storage.prototype.setItem;
  const rawRemove = Storage.prototype.removeItem;
  const rawGet = Storage.prototype.getItem;
  const lsGet = (k) => { try { return rawGet.call(localStorage, k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { rawSet.call(localStorage, k, v); } catch (e) { /* full or blocked */ } };
  const lsRemove = (k) => { try { rawRemove.call(localStorage, k); } catch (e) { /* ignore */ } };

  function getMeta() {
    try { return JSON.parse(lsGet(META_KEY)) || {}; } catch (e) { return {}; }
  }
  function setMeta(m) { lsSet(META_KEY, JSON.stringify(m)); }

  let fb = null;            // the firebase library
  let auth = null;
  let db = null;
  let user = null;          // the signed-in account (null = not signed in)
  let state = CONFIGURED ? 'loading' : 'off';   // off | loading | signed-out | syncing | ok | offline | error
  let pushTimer = 0;
  let unsubscribe = [];     // live listeners (stopped when she signs out)
  let pendingReload = false;
  let lastRemote = {};      // the times we know from the account { key: t }

  BM.cloud = {
    configured: CONFIGURED,
    get state() { return state; },
    get user() { return user; },
    open: () => openAuth('login'),
    syncNow: () => syncNow(),
    signOut: () => signOut()
  };


  /* ---------- 1. WATCH THE CHANGES OF THIS DEVICE ----------
     Every page saves with localStorage.setItem: we add one step to it
     (note the time + send soon), without changing anything for the pages. */
  if (CONFIGURED) {
    Storage.prototype.setItem = function (key, value) {
      rawSet.call(this, key, value);
      if (this === window.localStorage && SYNC_KEYS.includes(key)) localChanged(key);
    };
    Storage.prototype.removeItem = function (key) {
      rawRemove.call(this, key);
      if (this === window.localStorage && SYNC_KEYS.includes(key)) localChanged(key);
    };
  }

  function localChanged(key) {
    const meta = getMeta();
    meta[key] = Date.now();
    setMeta(meta);
    schedulePush();
  }

  function schedulePush() {
    if (!user) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, PUSH_DELAY);
  }


  /* ---------- 2. START: load Firebase, find out who is signed in ---------- */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('lib'));
      document.head.appendChild(s);
    });
  }

  function loadLibrary() {
    if (window.firebase && window.firebase.firestore) return Promise.resolve(window.firebase);
    // One after the other: auth and firestore need "app" first
    return LIB_FILES.reduce((p, f) => p.then(() => loadScript(LIB + f)), Promise.resolve())
      .then(() => window.firebase);
  }

  let libLoading = false;       // the library is being loaded (do not load it twice)
  let listenersAdded = false;   // the page listeners below are added only once
  function start() {
    renderUi();
    if (!CONFIGURED || fb || libLoading) return;
    libLoading = true;
    loadLibrary().then((lib) => {
      fb = lib;
      if (!fb.apps.length) fb.initializeApp(CFG);
      auth = fb.auth();
      db = fb.firestore();
      // She stays signed in on this device (until she presses "Se déconnecter")
      auth.setPersistence(fb.auth.Auth.Persistence.LOCAL).catch(() => {});
      auth.onAuthStateChanged((u) => {
        const wasIn = !!user;
        user = u || null;
        stopListening();
        if (user) {
          setState('syncing');
          closeAuth();
          listen();
          if (!wasIn && sessionStorage.getItem('bm-just-signed-in')) {
            sessionStorage.removeItem('bm-just-signed-in');
            BM.toast && BM.toast('Connectée ! Tes données sont synchronisées.');
          }
        } else {
          setState('signed-out');
          askToSignIn();
        }
      });
    }).catch(() => { libLoading = false; setState('offline'); });   // (start() runs again when Internet is back)

    if (listenersAdded) return;
    listenersAdded = true;
    // Back to the site, Internet back: sync
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { if (user) { pullNotes(); pullFiles(); } }
      else if (user && pushTimer) { clearTimeout(pushTimer); push(); }   // leaving: send now
    });
    window.addEventListener('online', () => {
      if (!fb) { start(); return; }   // the library never loaded (cold start offline): try again now
      if (user) { setState('syncing'); push(); pullNotes(true); pullFiles(true); }
    });
    window.addEventListener('offline', () => { if (user) setState('offline'); });
  }


  /* ---------- 3. SYNC: the account ↔ this device ---------- */
  const stateDoc = () => db.doc(`users/${user.uid}/brig/state`);
  const notesCol = () => db.collection(`users/${user.uid}/brig_notes`);

  // Live: every time the account changes (here or on another device), we get it
  function listen() {
    unsubscribe.push(stateDoc().onSnapshot((snap) => {
      const data = snap.exists ? snap.data() : {};
      const meta = snap.metadata || {};
      applyRemote((data && data.keys) || {}, meta.hasPendingWrites, !meta.hasPendingWrites && !meta.fromCache);
    }, () => setState(navigator.onLine === false ? 'offline' : 'error')));
    pullNotes(true);    // the first pull after sign-in / page load is never skipped
    pullFiles(true);
  }

  function stopListening() {
    unsubscribe.forEach((u) => { try { u(); } catch (e) { /* ignore */ } });
    unsubscribe = [];
  }

  // What came from the account: for each key, the newest wins
  // (fromServer = a real answer of the account, not our own change or an offline copy)
  function applyRemote(keys, ownEcho, fromServer) {
    const meta = getMeta();
    const firstTime = !lsGet(LAST_KEY + '-' + user.uid);   // first sync of this account on this device
    let changed = false;
    let needPush = false;
    let saved = null;
    SYNC_KEYS.forEach((k) => {
      const r = keys[k];
      const rt = r ? Number(r.t) || 0 : 0;
      const lt = Number(meta[k]) || 0;
      lastRemote[k] = rt;
      const local = lsGet(k);
      if (r && rt > lt) {
        if ((r.v === null ? null : r.v) !== local) {
          // First time with this account and different data here: keep a copy (Réglages → "Revenir à avant")
          if (firstTime && lt === 0 && local !== null) {
            saved = saved || {};
            saved[k] = local;
          }
          if (r.v === null) lsRemove(k); else lsSet(k, r.v);
          changed = true;
        }
        meta[k] = rt;
      } else if (lt > rt || (!r && local !== null)) {
        // This device has newer (or something the account does not have yet)
        if (!meta[k]) meta[k] = 1;
        needPush = true;
      }
    });
    setMeta(meta);
    if (saved) {
      const before = {};
      SYNC_KEYS.forEach((k) => { if (saved[k] !== undefined) before[k] = saved[k]; });
      lsSet('bm-before-restore', JSON.stringify({ savedAt: Date.now(), keys: before }));
    }
    markSynced();
    if (needPush) schedulePush(); else if (!ownEcho) setState(navigator.onLine === false ? 'offline' : 'ok');
    if (changed) somethingCameIn();
    // Her data here is now the newest: a test prepared by Liam can go in her Agenda
    // (js/revisions.js). Never before this moment: old data would replace the newer one.
    else if (fromServer && BM.addLiamTests && BM.addLiamTests()) somethingCameIn('Liam a ajouté un test dans ton agenda.');
  }

  // Send the keys that are newer here than in the account (only those: "merge")
  function push() {
    pushTimer = 0;
    if (!user || !db) return Promise.resolve();
    const meta = getMeta();
    const keys = {};
    SYNC_KEYS.forEach((k) => {
      const t = Number(meta[k]) || 0;
      if (t > (lastRemote[k] || 0)) keys[k] = { v: lsGet(k), t };
    });
    if (!Object.keys(keys).length) { setState('ok'); return Promise.resolve(); }
    setState('syncing');
    Object.keys(keys).forEach((k) => { lastRemote[k] = keys[k].t; });
    // merge: true = only these keys change in the account, the others stay
    return stateDoc().set({ keys, updatedAt: Date.now() }, { merge: true })
      .then(() => { markSynced(); setState('ok'); })
      .catch(() => {
        Object.keys(keys).forEach((k) => { lastRemote[k] = 0; });   // try again later
        setState(navigator.onLine === false ? 'offline' : 'error');
      });
  }

  function markSynced() {
    lsSet(LAST_KEY, String(Date.now()));
    if (user) lsSet(LAST_KEY + '-' + user.uid, '1');
    renderUi();
  }

  // New data from the account: the page shows it (reload when she is not busy)
  function somethingCameIn(message) {
    if (pendingReload) return;
    pendingReload = true;
    if (BM.toast) BM.toast(message || 'Mis à jour depuis ton autre appareil.');
    const tryReload = () => {
      const busy = document.querySelector('dialog[open]') ||
        /^(input|textarea|select)$/i.test((document.activeElement || {}).tagName || '') ||
        (document.activeElement && document.activeElement.isContentEditable) ||   // the "Écrire" notebook is a contenteditable
        document.body.classList.contains('board-open') ||
        window.__bmBoardBusy;   // a finger / stylus is on the handwriting board (set by js/board.js)
      if (busy) { setTimeout(tryReload, 2000); return; }
      location.reload();
    };
    setTimeout(tryReload, 900);
  }

  function syncNow() {
    if (!user) { openAuth('login'); return; }
    setState('syncing');
    // Read the account once more, then send what is newer here
    stateDoc().get({ source: 'server' }).then((snap) => {
      applyRemote((snap.exists && snap.data().keys) || {}, false);
      return push();
    }).then(() => pullNotes(true)).then(() => pullFiles(true)).then(() => {
      if (BM.toast) BM.toast('Tout est synchronisé.');
    }).catch(() => setState(navigator.onLine === false ? 'offline' : 'error'));
  }


  /* ---------- 4. NOTES AND DRAWINGS (IndexedDB ↔ the account) ----------
     One document per test: { key, json (the notes as text), t, deleted }.
     (Text, because Firestore does not accept "lists inside lists",
      and a drawing is made of lists of points.) */
  const MAX_NOTE = 900000;              // a Firestore document must stay under 1 Mo
  const docId = (key) => String(key).replace(/\//g, '_');
  const noteTimers = {};
  let notesHooked = false;

  function hookNotes() {
    const NDB = BM.notesDB;
    if (notesHooked || !NDB || !NDB.saveNotes) return;
    notesHooked = true;
    const save = NDB.saveNotes;
    const del = NDB.deleteKey;
    // Saved on this device → sent to the account 1,5 s later
    NDB.saveNotes = function (key, notes) {
      return save.call(NDB, key, notes).then((r) => {
        const g = getNotesGone();                 // written again: no longer "deleted"
        if (g[key]) { delete g[key]; setNotesGone(g); }
        queueNote(key);
        return r;
      });
    };
    // Deleted here (a test was deleted) → deleted in the account too.
    // Remembered in "bm-notes-gone" until the account has it (offline: sent at the next sync).
    NDB.deleteKey = function (key) {
      return del.call(NDB, key).then((r) => {
        const g = getNotesGone();
        g[key] = Date.now();
        setNotesGone(g);
        if (user && db) {
          notesCol().doc(docId(key)).set({ key, json: null, deleted: true, t: Date.now() })
            .then(() => { const g2 = getNotesGone(); delete g2[key]; setNotesGone(g2); })
            .catch(() => {});
        }
        return r;
      });
    };
    if (user) pullNotes(true);
  }

  const NOTES_GONE_KEY = 'bm-notes-gone';   // tests deleted here, not yet known by the account: { key: time }
  function getNotesGone() { try { return JSON.parse(lsGet(NOTES_GONE_KEY)) || {}; } catch (e) { return {}; } }
  function setNotesGone(g) { lsSet(NOTES_GONE_KEY, JSON.stringify(g)); }

  function queueNote(key) {
    if (!user) return;
    clearTimeout(noteTimers[key]);
    // Not while the pen is on the handwriting board: sending a big drawing takes a
    // moment, and the writing must never stop for it. Sent as soon as she lifts.
    const go = () => {
      if (window.__bmBoardBusy) { noteTimers[key] = setTimeout(go, 800); return; }
      pushNote(key);
    };
    noteTimers[key] = setTimeout(go, PUSH_DELAY);
  }

  function pushNote(key) {
    const NDB = BM.notesDB;
    if (!user || !db || !NDB) return Promise.resolve();
    return NDB.getNotes(key).then((n) => {
      if (!n) return null;
      const copy = Object.assign({}, n);
      delete copy.key;
      const json = JSON.stringify(copy);
      if (json.length > MAX_NOTE) {
        if (BM.toast) BM.toast('Ces notes sont trop grandes pour aller dans le compte (elles restent ici).');
        return null;
      }
      setState('syncing');
      return notesCol().doc(docId(key)).set({ key, json, deleted: false, t: n.updatedAt || Date.now() })
        .then(() => { markSynced(); setState('ok'); });
    }).catch(() => setState(navigator.onLine === false ? 'offline' : 'error'));
  }

  // Compare all the notes: download the newer ones, send the newer ones.
  // force = true: always (first pull after sign-in, "Synchroniser maintenant", back online).
  // Without force: at most once a minute (coming back to the tab must not download everything again).
  let pullingNotes = null;
  let lastPullNotes = 0;
  function pullNotes(force) {
    const NDB = BM.notesDB;
    if (!user || !db || !NDB || !NDB.allNotes) return Promise.resolve();
    if (pullingNotes) return pullingNotes;
    if (!force && Date.now() - lastPullNotes < 60000) return Promise.resolve();
    lastPullNotes = Date.now();
    // First: tell the account about tests deleted here while offline
    const goneNow = getNotesGone();
    const replay = Object.keys(goneNow).map((k) => notesCol().doc(docId(k))
      .set({ key: k, json: null, deleted: true, t: Date.now() })
      .then(() => { const g = getNotesGone(); delete g[k]; setNotesGone(g); })
      .catch(() => {}));
    pullingNotes = Promise.all(replay).then(() => Promise.all([notesCol().get(), NDB.allNotes()])).then(([snap, local]) => {
      const gone = getNotesGone();           // still not sent (offline): do not bring them back
      const mine = Object.create(null);      // (no prototype: a key like "__proto__" is harmless)
      local.forEach((n) => { mine[n.key] = n; });
      const jobs = [];
      let came = false;
      const seen = Object.create(null);
      snap.forEach((doc) => {
        const r = doc.data();
        // What comes from the account is NOT trusted: only normal note keys ("test:ID", "fiche:ID", "note:ID")
        if (!r || typeof r.key !== 'string' || !/^(test|fiche|note):[\w-]{1,60}$/.test(r.key)) return;
        seen[r.key] = true;
        if (gone[r.key]) return;
        const l = mine[r.key];
        const lt = l ? l.updatedAt || 0 : 0;
        if (r.t > lt) {
          // "came" only when something was really written here (a deletion mark with no
          // local copy changes nothing: otherwise the Révision page would reload forever)
          if (r.deleted) { if (l) { came = true; jobs.push(deleteLocalNotes(r.key)); } }
          else {
            if (typeof r.json !== 'string') return;
            try {
              const parsed = JSON.parse(r.json);
              // Only a plain object is a note (not a list, a number, null...)
              if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
              delete parsed.__proto__;
              jobs.push(NDB.putNotes([Object.assign(parsed, { key: r.key, updatedAt: r.t })]));
              came = true;
            } catch (e) { /* broken note: skip */ }
          }
        } else if (lt > r.t && !r.deleted) {
          jobs.push(pushNote(r.key));
        }
      });
      // Notes only on this device → to the account
      Object.keys(mine).forEach((k) => { if (!seen[k]) jobs.push(pushNote(k)); });
      return Promise.all(jobs).then(() => {
        markSynced();
        if (came && /revision/.test(location.pathname)) somethingCameIn();
      });
    }).catch(() => { lastPullNotes = 0; }).then(() => { pullingNotes = null; });   // failed: next try is not throttled
    return pullingNotes;
  }

  // Delete notes here WITHOUT telling the account again (it already knows)
  function deleteLocalNotes(key) {
    const NDB = BM.notesDB;
    return new Promise((resolve) => {
      const req = indexedDB.open('bm-notes');
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction('notes', 'readwrite');
          tx.objectStore('notes').delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (e) { resolve(); }
      };
      req.onerror = () => resolve();
    }).then(() => NDB);
  }


  /* ---------- 4b. PHOTOS AND PDF (IndexedDB "files" ↔ the account) ----------
     (owner asked: "documents, photos and PDF synced on every device", free:
      no Firebase Storage, so they go in the same database as the notes)
     A Firestore document must stay under 1 Mo, so a file is cut in PIECES:
       users/{id}/brig_files/{fileId}               → the card: { id, key, name, type, size, addedAt, parts, deleted, t }
       users/{id}/brig_files/{fileId}/parts/{0,1…}  → { d: a piece of the file, as text (base64) }
     The pieces are sent FIRST, the card LAST: another device only sees a file
     once it is complete. Deleted = the card says deleted: true (pieces removed).
     Files bigger than 15 Mo stay on the device where they were added.
     Downloads happen on the Révision and Agenda pages only (where files are shown), so the
     other pages never wait for photos. */
  const PART = 700000;                   // bytes per piece (≈ 930 000 characters in base64)
  const MAX_FILE = 15 * 1024 * 1024;     // 15 Mo
  const GONE_KEY = 'bm-files-gone';      // files deleted here while offline: { id: time }
  const filesCol = () => db.collection(`users/${user.uid}/brig_files`);
  // (+ the Agenda: the photos of a test's objectifs are shown in its form)
  const onRevision = () => /revision|agenda/.test(location.pathname) || !!document.querySelector('[data-docs], [data-goal-thumbs]');
  let rawDeleteFile = null;
  let filesHooked = false;
  const uploading = {};                  // fileId → true (sending) | 'cancel' (deleted while sending)
  const UPLOAD_CANCELLED = new Error('upload-cancelled');
  const MAX_PARTS = Math.ceil(MAX_FILE / PART) + 1;   // the most pieces a file can have
  const ID_OK = /^[\w-]{1,60}$/;                      // a file id from the account must look like this

  function getGone() { try { return JSON.parse(lsGet(GONE_KEY)) || {}; } catch (e) { return {}; } }
  function setGone(g) { lsSet(GONE_KEY, JSON.stringify(g)); }

  function hookFiles() {
    const NDB = BM.notesDB;
    if (filesHooked || !NDB || !NDB.addFile || !NDB.allFiles) return;
    filesHooked = true;
    const add = NDB.addFile;
    rawDeleteFile = NDB.deleteFile;
    const delKey = NDB.deleteKey;
    // Added here → sent to the account
    NDB.addFile = function (key, file) {
      return add.call(NDB, key, file).then((record) => {
        if (record.size > MAX_FILE) {
          if (BM.toast) setTimeout(() => BM.toast(`« ${record.name} » est trop gros (plus de 15 Mo) : il reste sur cet appareil.`), 1200);
        } else uploadFile(record);
        return record;
      });
    };
    // Deleted here → deleted in the account too
    NDB.deleteFile = function (id) {
      return rawDeleteFile.call(NDB, id).then((r) => { removeRemote(id); return r; });
    };
    // A whole test deleted (its notes AND its files, AND the pictures inside its notes = "img:" + key)
    NDB.deleteKey = function (key) {
      const docs = NDB.listFiles(key).catch(() => []);
      const pics = NDB.listFiles('img:' + key).catch(() => []);
      const goals = NDB.listFiles('obj:' + key).catch(() => []);   // photos of the objectifs
      return Promise.all([docs, pics, goals]).then(([a, b, c]) => delKey.call(NDB, key).then((r) => {
        a.concat(b, c).forEach((f) => removeRemote(f.id));
        return r;
      }));
    };
  }

  // A piece of a file → text (base64), and back
  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  function fromBase64(text) {
    const bin = atob(text);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function uploadFile(record) {
    if (!user || !db || !record || !record.blob || record.size > MAX_FILE || uploading[record.id]) return Promise.resolve();
    uploading[record.id] = true;
    setState('syncing');
    const parts = Math.max(1, Math.ceil(record.blob.size / PART));
    const ref = filesCol().doc(record.id);
    // The file may be DELETED while it is being sent (removeRemote marks it 'cancel',
    // and "bm-files-gone" remembers it): then we stop, and clean what was already sent.
    const cancelled = () => uploading[record.id] === 'cancel' || !!getGone()[record.id];
    let written = 0;                       // how many pieces are already in the account
    let chain = Promise.resolve();
    for (let i = 0; i < parts; i++) {
      chain = chain
        .then(() => { if (cancelled()) throw UPLOAD_CANCELLED; return toBase64(record.blob.slice(i * PART, (i + 1) * PART)); })
        .then((d) => { if (cancelled()) throw UPLOAD_CANCELLED; return ref.collection('parts').doc(String(i)).set({ d }); })
        .then(() => { written = i + 1; });
    }
    return chain
      .then(() => {
        // Last check, just before the card: a deleted file must not come back
        if (cancelled()) throw UPLOAD_CANCELLED;
        return ref.set({
          id: record.id, key: record.key, name: record.name, type: record.type,
          size: record.size, addedAt: record.addedAt || Date.now(), parts, deleted: false, t: Date.now()
        });
      })
      .then(() => { markSynced(); setState('ok'); })
      .catch((err) => {
        if (err === UPLOAD_CANCELLED) {
          // Deleted meanwhile: remove the pieces already sent, write no card
          const jobs = [];
          for (let i = 0; i < written; i++) jobs.push(ref.collection('parts').doc(String(i)).delete());
          return Promise.all(jobs).catch(() => {}).then(() => setState('ok'));
        }
        setState(navigator.onLine === false ? 'offline' : 'error');
      })
      .then(() => { delete uploading[record.id]; });
  }

  // Mark a file deleted in the account and remove its pieces.
  // Offline: remembered in "bm-files-gone", done at the next sync.
  function removeRemote(id) {
    const gone = getGone();
    gone[id] = Date.now();
    setGone(gone);
    if (uploading[id]) uploading[id] = 'cancel';   // a sending in progress stops before its next piece / card
    if (!user || !db) return Promise.resolve();
    const ref = filesCol().doc(id);
    return ref.get().then((snap) => {
      const parts = snap.exists ? Math.min(Math.max(0, Math.floor(Number(snap.data().parts) || 0)), MAX_PARTS) : 0;
      const jobs = [];
      for (let i = 0; i < parts; i++) jobs.push(ref.collection('parts').doc(String(i)).delete());
      return Promise.all(jobs).then(() => ref.set({ id, deleted: true, parts: 0, t: Date.now() }));
    }).then(() => {
      const g = getGone();
      delete g[id];
      setGone(g);
    }).catch(() => {});
  }

  // What comes from the account is NOT trusted: is this file card well formed?
  function cardOk(m) {
    return !!m && typeof m.id === 'string' && ID_OK.test(m.id)
      && typeof m.key === 'string' && m.key.length <= 120
      && typeof m.type === 'string'
      && (m.type === 'application/pdf' || /^image\/(png|jpeg|webp|gif|avif|bmp|heic|heif)$/.test(m.type))
      && Number.isInteger(m.parts) && m.parts >= 1 && m.parts <= MAX_PARTS
      && typeof m.size === 'number' && isFinite(m.size) && m.size >= 0 && m.size <= MAX_FILE;
  }

  function downloadFile(meta) {
    if (!cardOk(meta)) return Promise.resolve(false);   // strange card: skip it
    const ref = filesCol().doc(meta.id);
    const snaps = [];
    // The pieces come 4 at a time (not all at once: a big file would flood the network)
    const fetchFrom = (start) => {
      if (start >= meta.parts) return Promise.resolve(true);
      const batch = [];
      for (let i = start; i < Math.min(start + 4, meta.parts); i++) batch.push(ref.collection('parts').doc(String(i)).get());
      return Promise.all(batch).then((got) => {
        if (got.some((s) => !s.exists || typeof s.data().d !== 'string')) return false;   // not complete (yet): next time
        got.forEach((s) => snaps.push(s));
        return fetchFrom(start + 4);
      });
    };
    return fetchFrom(0).then((complete) => {
      if (!complete) return false;
      const type = meta.type === 'application/pdf' ? 'application/pdf' : meta.type;
      const blob = new Blob(snaps.map((s) => fromBase64(s.data().d)), { type });
      if (blob.size > MAX_FILE) return false;
      return BM.notesDB.putFile({
        id: meta.id, key: meta.key, name: String(meta.name || 'Document').slice(0, 200), type,
        size: meta.size || blob.size, blob, addedAt: Number(meta.addedAt) || Date.now()
      }).then(() => true);
    });
  }

  // Compare the files here and in the account: download new ones, send missing ones, apply deletions
  let pullingFiles = null;
  let lastPullFiles = 0;
  function pullFiles(force) {
    const NDB = BM.notesDB;
    if (!user || !db || !NDB || !NDB.allFiles || !onRevision()) return Promise.resolve();
    if (pullingFiles) return pullingFiles;
    if (!force && Date.now() - lastPullFiles < 60000) return Promise.resolve();   // at most once a minute
    lastPullFiles = Date.now();
    pullingFiles = Promise.all([filesCol().get(), NDB.allFiles()]).then(([snap, local]) => {
      const mine = Object.create(null);
      local.forEach((f) => { mine[f.id] = f; });
      const gone = getGone();
      const seen = Object.create(null);
      const jobs = [];
      let came = false;
      snap.forEach((doc) => {
        const m = doc.data();
        if (!m || typeof m.id !== 'string' || !ID_OK.test(m.id)) return;   // (downloadFile checks the rest)
        seen[m.id] = true;
        if (m.deleted) {
          // Deleted on another device → delete here (without telling the account again)
          if (mine[m.id]) { came = true; jobs.push(rawDeleteFile.call(NDB, m.id)); }
        } else if (gone[m.id]) {
          jobs.push(removeRemote(m.id));                 // deleted here while offline
        } else if (!mine[m.id]) {
          jobs.push(downloadFile(m).then((ok) => { if (ok) came = true; }).catch(() => {}));
        }
      });
      // Files only on this device (added before the sync existed, or offline) → to the account
      local.forEach((f) => { if (!seen[f.id] && !gone[f.id]) jobs.push(uploadFile(f)); });
      Object.keys(gone).forEach((id) => { if (!seen[id]) { const g = getGone(); delete g[id]; setGone(g); } });
      return Promise.all(jobs).then(() => {
        markSynced();
        if (came) somethingCameIn();
      });
    }).catch(() => { lastPullFiles = 0; }).then(() => { pullingFiles = null; });
    return pullingFiles;
  }


  /* ---------- 5. SIGN IN / CREATE AN ACCOUNT / FORGOT PASSWORD ---------- */
  // French messages for Firebase's error codes
  function niceError(err) {
    const code = (err && err.code) || '';
    const map = {
      'auth/invalid-email': 'Cette adresse e-mail n’est pas valide.',
      'auth/missing-email': 'Écris ton adresse e-mail.',
      'auth/user-not-found': 'E-mail ou mot de passe incorrect.',
      'auth/wrong-password': 'E-mail ou mot de passe incorrect.',
      'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
      'auth/invalid-login-credentials': 'E-mail ou mot de passe incorrect.',
      'auth/missing-password': 'Écris ton mot de passe.',
      'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail : connecte-toi.',
      'auth/weak-password': 'Le mot de passe doit avoir au moins 6 caractères.',
      'auth/too-many-requests': 'Trop d’essais. Attends un moment puis réessaie.',
      'auth/network-request-failed': 'Pas de connexion Internet. Réessaie quand tu es connectée.',
      'auth/operation-not-allowed': 'La connexion par e-mail n’est pas activée dans Firebase.',
      'auth/unauthorized-domain': 'Ce site n’est pas encore autorisé dans Firebase.'
    };
    return map[code] || 'Oups, ça n’a pas marché. Réessaie.';
  }

  let dialog = null;
  let mode = 'login';       // login | signup | reset

  function buildDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'test-dialog auth';
    dialog.setAttribute('aria-labelledby', 'auth-title');
    dialog.innerHTML = `
      <form class="test-form auth__form" data-auth-form novalidate>
        <div class="auth__top">
          <span class="auth__logo" aria-hidden="true">${cloudSvg()}</span>
          <button class="icon-btn" type="button" data-auth-close aria-label="Fermer">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <h2 class="test-form__title" id="auth-title" data-auth-title>Connecte-toi</h2>
        <p class="auth__sub" data-auth-sub>Tes notes, tests et progrès, pareils sur ton téléphone et ton ordi.</p>
        <div class="seg auth__seg" role="radiogroup" aria-label="Compte" data-auth-seg>
          <button class="seg__btn" type="button" role="radio" data-auth-mode="login" aria-checked="true">J’ai un compte</button>
          <button class="seg__btn" type="button" role="radio" data-auth-mode="signup" aria-checked="false">Créer un compte</button>
        </div>
        <div class="field">
          <label for="auth-email">E-mail</label>
          <input class="input" id="auth-email" type="email" autocomplete="email" inputmode="email" required placeholder="toi@exemple.ch">
        </div>
        <div class="field" data-auth-pass-field>
          <label for="auth-pass">Mot de passe</label>
          <div class="auth__pass">
            <input class="input" id="auth-pass" type="password" autocomplete="current-password" minlength="6" required placeholder="Au moins 6 caractères">
            <button class="auth__eye" type="button" data-auth-eye aria-label="Montrer le mot de passe">
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
          </div>
        </div>
        <p class="form-error" data-auth-error aria-live="polite"></p>
        <p class="auth__ok" data-auth-ok hidden></p>
        <button class="btn btn--primary auth__go" type="submit" data-auth-go>Se connecter</button>
        <div class="auth__links">
          <button class="auth__link" type="button" data-auth-forgot>Mot de passe oublié ?</button>
          <button class="auth__link" type="button" data-auth-skip>Continuer sans compte</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);

    const $ = (s) => dialog.querySelector(s);
    dialog.addEventListener('click', (e) => {
      const m = e.target.closest('[data-auth-mode]');
      if (m) { setMode(m.dataset.authMode); return; }
      if (e.target.closest('[data-auth-forgot]')) { setMode(mode === 'reset' ? 'login' : 'reset'); return; }
      if (e.target.closest('[data-auth-skip]') || e.target.closest('[data-auth-close]') || e.target === dialog) {
        try { sessionStorage.setItem('bm-auth-skip', '1'); } catch (err) { /* ignore */ }
        closeAuth();
        return;
      }
      if (e.target.closest('[data-auth-eye]')) {
        const p = $('#auth-pass');
        p.type = p.type === 'password' ? 'text' : 'password';
        $('[data-auth-eye]').setAttribute('aria-label', p.type === 'password' ? 'Montrer le mot de passe' : 'Cacher le mot de passe');
      }
    });

    $('[data-auth-form]').addEventListener('submit', (e) => {
      e.preventDefault();
      const email = $('#auth-email').value.trim();
      const pass = $('#auth-pass').value;
      const err = $('[data-auth-error]');
      const ok = $('[data-auth-ok]');
      err.textContent = '';
      ok.hidden = true;
      if (!auth) { err.textContent = 'Pas de connexion Internet pour le moment.'; return; }
      if (!email) { err.textContent = 'Écris ton adresse e-mail.'; $('#auth-email').focus(); return; }
      const go = $('[data-auth-go]');
      go.disabled = true;
      let job;
      if (mode === 'reset') {
        // Firebase sends an e-mail with a link to choose a new password
        job = auth.sendPasswordResetEmail(email).then(() => {
          ok.hidden = false;
          ok.textContent = 'C’est envoyé ! Regarde tes e-mails (et les spams), choisis un nouveau mot de passe, puis reviens te connecter.';
        });
      } else {
        if (pass.length < 6) { err.textContent = 'Le mot de passe doit avoir au moins 6 caractères.'; go.disabled = false; $('#auth-pass').focus(); return; }
        try { sessionStorage.setItem('bm-just-signed-in', '1'); } catch (er) { /* ignore */ }
        job = mode === 'signup'
          ? auth.createUserWithEmailAndPassword(email, pass).then((cred) => {
            // An e-mail to confirm the address (useful to get the password back one day)
            if (cred && cred.user && cred.user.sendEmailVerification) cred.user.sendEmailVerification().catch(() => {});
          })
          : auth.signInWithEmailAndPassword(email, pass);
      }
      job.catch((er) => { err.textContent = niceError(er); })
        .then(() => { go.disabled = false; });
    });
    return dialog;
  }

  function setMode(m) {
    mode = m;
    const $ = (s) => dialog.querySelector(s);
    dialog.querySelectorAll('[data-auth-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.authMode === (m === 'reset' ? 'login' : m))));
    $('[data-auth-title]').textContent = m === 'signup' ? 'Crée ton compte' : m === 'reset' ? 'Mot de passe oublié' : 'Connecte-toi';
    $('[data-auth-sub]').textContent = m === 'reset'
      ? 'Écris ton e-mail : tu vas recevoir un lien pour choisir un nouveau mot de passe.'
      : m === 'signup'
        ? 'Une seule fois. Ensuite, tout se sauvegarde tout seul dans ton compte.'
        : 'Tes notes, tests et progrès, pareils sur ton téléphone et ton ordi.';
    $('[data-auth-pass-field]').hidden = m === 'reset';
    $('[data-auth-seg]').hidden = m === 'reset';
    $('#auth-pass').autocomplete = m === 'signup' ? 'new-password' : 'current-password';
    $('[data-auth-go]').textContent = m === 'signup' ? 'Créer mon compte' : m === 'reset' ? 'Envoyer le lien' : 'Se connecter';
    $('[data-auth-forgot]').textContent = m === 'reset' ? '← Revenir à la connexion' : 'Mot de passe oublié ?';
    $('[data-auth-error]').textContent = '';
    $('[data-auth-ok]').hidden = true;
  }

  function openAuth(m) {
    if (!CONFIGURED) return;
    buildDialog();
    setMode(m || 'login');
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    }
    setTimeout(() => dialog.querySelector('#auth-email').focus(), 60);
  }

  function closeAuth() {
    if (dialog && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
    }
  }

  // The first time on a device (not signed in): the window opens by itself.
  // "Continuer sans compte" = not again until the browser is closed.
  function askToSignIn() {
    let skip = false;
    try { skip = sessionStorage.getItem('bm-auth-skip') === '1'; } catch (e) { /* ignore */ }
    const inFrame = window.top !== window;     // inside the claude.ai preview: don't push it
    if (!skip && !inFrame) openAuth('login');
  }

  function signOut() {
    if (!auth) return;
    clearTimeout(pushTimer);
    push().then(() => auth.signOut()).then(() => {
      if (BM.toast) BM.toast('Déconnectée. Tes données restent sur cet appareil.');
    });
  }


  /* ---------- 6. WHAT SHE SEES: the cloud button + Réglages → Compte ---------- */
  function cloudSvg() {
    return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.75 4.75 0 0 0 7 18.5z"/></svg>';
  }

  const LABEL = {
    off: 'Compte pas encore activé',
    loading: 'Connexion…',
    'signed-out': 'Pas connectée',
    syncing: 'Synchronisation…',
    ok: 'Synchronisé',
    offline: 'Hors ligne : ça se synchronisera plus tard',
    error: 'Problème de synchronisation'
  };

  function setState(s) {
    state = s;
    renderUi();
  }

  function ago(t) {
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 10) return 'à l’instant';
    if (s < 60) return `il y a ${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `il y a ${m} min`;
    const h = Math.round(m / 60);
    if (h < 24) return `il y a ${h} h`;
    return `il y a ${Math.round(h / 24)} j`;
  }

  // A small cloud in the top bar of every page (green = ok, turning = sending...)
  let btn = null;
  function renderButton() {
    const tools = document.querySelector('.topbar__tools');
    if (!tools || !CONFIGURED) return;
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-btn tool-btn--icon cloud-btn';
      btn.innerHTML = cloudSvg() + '<span class="cloud-btn__dot" aria-hidden="true"></span>';
      btn.addEventListener('click', () => {
        if (!user) openAuth('login');
        else location.href = 'reglages.html#compte';
      });
      tools.insertBefore(btn, tools.firstChild);
    }
    btn.dataset.state = state;
    const text = user ? `${LABEL[state] || ''} · ${user.email}` : 'Se connecter à ton compte';
    btn.title = text;
    btn.setAttribute('aria-label', text);
  }

  // Réglages → Compte (only on the Réglages page)
  function renderSettings() {
    const box = document.querySelector('[data-account]');
    if (!box) return;
    const status = box.querySelector('[data-acc-status]');
    const text = box.querySelector('[data-acc-text]');
    const actions = box.querySelector('[data-acc-actions]');
    const last = Number(lsGet(LAST_KEY)) || 0;
    if (!CONFIGURED) {
      status.textContent = '';
      text.textContent = 'Le compte n’est pas encore activé sur ce site : pour l’instant tout reste sur cet appareil (pense aux sauvegardes).';
      actions.innerHTML = '';
      return;
    }
    status.textContent = user ? (state === 'ok' ? 'Synchronisé' : LABEL[state]) : 'Pas connectée';
    status.className = `set-status ${user && state === 'ok' ? 'is-ok' : 'is-warn'}`;
    if (user) {
      text.textContent = `Connectée : ${user.email}. ${last ? `Dernière synchronisation ${ago(last)}.` : ''} Tout ce que tu changes va dans ton compte, sur tous tes appareils. Les photos restent sur l’appareil où tu les as ajoutées.`;
      const html = `
        <button class="btn btn--ghost" type="button" data-acc-sync>${cloudSvg()}Synchroniser maintenant</button>
        <button class="btn btn--ghost btn--danger-text" type="button" data-acc-out>Se déconnecter</button>`;
      if (actions.dataset.mode !== 'in') { actions.innerHTML = html; actions.dataset.mode = 'in'; }
    } else {
      text.textContent = 'Connecte-toi pour retrouver tes notes, tests et progrès sur ton téléphone et ton ordi. Une seule fois : tu restes connectée.';
      const html = `
        <button class="btn btn--primary" type="button" data-acc-in>Se connecter</button>
        <button class="btn btn--ghost" type="button" data-acc-new>Créer un compte</button>`;
      if (actions.dataset.mode !== 'out') { actions.innerHTML = html; actions.dataset.mode = 'out'; }
    }
  }

  function renderUi() {
    renderButton();
    renderSettings();
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-acc-in]')) openAuth('login');
    else if (e.target.closest('[data-acc-new]')) openAuth('signup');
    else if (e.target.closest('[data-acc-sync]')) syncNow();
    else if (e.target.closest('[data-acc-out]')) signOut();
  });

  // "il y a 30 s" stays true
  setInterval(() => { if (document.visibilityState === 'visible') renderSettings(); }, 20000);

  // Wait until ALL the page's scripts have run (DOMContentLoaded): only then
  // does the notes storage (js/notes-db.js, loaded after this file) exist.
  // (Careful: while "defer" scripts run, readyState is already "interactive".)
  function boot() {
    hookNotes();
    hookFiles();
    start();
  }
  if (document.readyState === 'complete') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
