/* =========================================================
   db.js : a bigger "storage box" in the browser (IndexedDB)
   ---------------------------------------------------------
   localStorage is small (about 5 MB) and only stores text.
   Drawings, photos and documents are too big for it, so we use
   IndexedDB: a small database inside the browser that can store
   real files. Data stays on THIS device only.

   Two "tables" (called object stores):
   - notes: one record per test  -> { text, pages, updatedAt }
   - files: one record per file  -> { id, testId, name, type, size, blob, addedAt }
   ========================================================= */
const DB = (function () {
  'use strict';

  const NAME = 'brig-ma-lle';
  const VERSION = 1;
  let opening = null;

  // Opens the database once, then reuses it
  function open() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(NAME, VERSION);
        // Runs the very first time: creates the tables
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes'); // key = test id
          if (!db.objectStoreNames.contains('files')) {
            const files = db.createObjectStore('files', { keyPath: 'id' });
            files.createIndex('testId', 'testId'); // lets us find all files of one test
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) {
        reject(e); // IndexedDB not available (very old browser, blocked storage...)
      }
    });
    return opening;
  }

  // Runs one action on a table and waits until it is really saved
  function run(storeName, mode, action) {
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const req = action(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  // Ask the browser not to delete our data when the device is low on space
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } catch (e) { /* not supported, no problem */ }

  return {
    getNote: (testId) => run('notes', 'readonly', (s) => s.get(testId)),
    saveNote: (testId, note) => run('notes', 'readwrite', (s) => s.put(note, testId)),
    noteIds: () => run('notes', 'readonly', (s) => s.getAllKeys()),

    filesOf: (testId) => run('files', 'readonly', (s) => s.index('testId').getAll(testId)),
    countFiles: (testId) => run('files', 'readonly', (s) => s.index('testId').count(testId)),
    addFile: (file) => run('files', 'readwrite', (s) => s.put(file)),
    deleteFile: (id) => run('files', 'readwrite', (s) => s.delete(id))
  };
})();
