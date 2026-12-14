/* =============================================================
   BRIG MAËLLE · storage for her notes, drawings and photos
   -------------------------------------------------------------
   Photos and drawings are too big for localStorage (about 5 MB max),
   so they go in IndexedDB: a bigger storage inside the browser.
   It stays on HER device (tablet), like localStorage.

   Each test (or sheet) has a "key": "test:ID" or "fiche:ID".
   Two "stores" (like two tables):
     notes → { key, text, board: { bg, pages: [ { strokes: [...] } ] }, updatedAt }
     files → { id, key, name, type, size, blob, addedAt }
             (key = "test:ID" for documents, "img:test:ID" for pictures
              placed inside her notes, see js/note-images.js)

   Every function returns a Promise (an answer that comes a bit later):
     BM.notesDB.getNotes(key).then((notes) => ...)
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});
  const DB_NAME = 'bm-notes';
  let dbPromise = null;

  // Open the database once (and create the stores the first time)
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('no-indexeddb')); return; }
      let request;
      try {
        request = window.indexedDB.open(DB_NAME, 1);
      } catch (e) { reject(e); return; }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('files')) {
          const files = db.createObjectStore('files', { keyPath: 'id' });
          files.createIndex('key', 'key');   // find all the files of one test
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  // Run one action on a store and wait for the result
  function run(storeName, mode, action) {
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result;
      const request = action(store);
      if (request) request.onsuccess = () => { result = request.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  /* ---------- NOTES (typed text + handwriting board) ---------- */
  function getNotes(key) {
    return run('notes', 'readonly', (s) => s.get(key)).then((n) => n || null);
  }

  function saveNotes(key, notes) {
    const record = Object.assign({}, notes, { key, updatedAt: Date.now() });
    return run('notes', 'readwrite', (s) => s.put(record));
  }

  /* ---------- FILES (photos, PDF...) ---------- */
  function listFiles(key) {
    return run('files', 'readonly', (s) => s.index('key').getAll(key))
      .then((files) => (files || []).sort((a, b) => a.addedAt - b.addedAt));
  }

  function addFile(key, file) {
    const record = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      key,
      name: file.name || 'Photo',
      type: file.type || 'application/octet-stream',
      size: file.size || 0,
      blob: file,
      addedAt: Date.now()
    };
    return run('files', 'readwrite', (s) => s.put(record)).then(() => record);
  }

  function deleteFile(id) {
    return run('files', 'readwrite', (s) => s.delete(id));
  }

  // For the sync with her account (js/cloud.js): all the files, and putting back
  // a file that came from another device (same id, same key)
  function allFiles() {
    return run('files', 'readonly', (s) => s.getAll()).then((list) => list || []).catch(() => []);
  }

  function putFile(record) {
    return run('files', 'readwrite', (s) => s.put(record));
  }

  /* ---------- CLEAN UP ----------
     When a test is deleted, its notes and files go too.
     That also means the pictures placed IN her notes (js/note-images.js):
     they are files with the key "img:" + key (e.g. "img:test:ID"). */
  function deleteKey(key) {
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(['notes', 'files'], 'readwrite');
      tx.objectStore('notes').delete(key);
      const index = tx.objectStore('files').index('key');
      // Same cleanup for both keys: the documents ("test:ID") and the pictures in the notes ("img:test:ID")
      // (+ the photos of the test's objectifs: "obj:test:ID", js/objectifs.js)
      [key, 'img:' + key, 'obj:' + key].forEach((fileKey) => {
        const cursor = index.openKeyCursor(IDBKeyRange.only(fileKey));
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (c) { tx.objectStore('files').delete(c.primaryKey); c.continue(); }
        };
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    })).catch(() => {});
  }

  /* ---------- SUMMARY ----------
     For the cards: which tests have notes, and how many files.
     Returns { "test:ID": { notes: true, files: 2 }, ... } */
  function summary() {
    return open().then((db) => new Promise((resolve) => {
      const out = {};
      const tx = db.transaction(['notes', 'files'], 'readonly');
      tx.objectStore('notes').openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (!c) return;
        const n = c.value;
        const drawn = n.board && n.board.pages && n.board.pages.some((p) => p.strokes && p.strokes.length);
        if ((n.text && n.text.trim()) || drawn) (out[n.key] = out[n.key] || { notes: false, files: 0 }).notes = true;
        c.continue();
      };
      tx.objectStore('files').openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (!c) return;
        (out[c.value.key] = out[c.value.key] || { notes: false, files: 0 }).files += 1;
        c.continue();
      };
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => resolve(out);
    })).catch(() => ({}));
  }

  /* ---------- BACKUP ----------
     All her written notes and drawings (not the photos: too big for a text backup),
     and putting them back from a backup. */
  function allNotes() {
    return run('notes', 'readonly', (s) => s.getAll()).then((list) => list || []).catch(() => []);
  }

  function putNotes(list) {
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite');
      (list || []).forEach((n) => { if (n && n.key) tx.objectStore('notes').put(n); });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    }));
  }

  BM.notesDB = { getNotes, saveNotes, listFiles, addFile, deleteFile, deleteKey, summary, allNotes, putNotes, allFiles, putFile };
})();
