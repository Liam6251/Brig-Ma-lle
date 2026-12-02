/* =============================================================
   BRIG MAËLLE · pictures placed INSIDE her notes (BM.noteImages)
   -------------------------------------------------------------
   She can put photos in "Mes notes", both in "Écrire" (the notebook)
   and "À la main" (the board). This file only STORES the pictures;
   placing them on the page is done by js/note-page-images.js (Écrire)
   and js/board.js (À la main).

   Where are they kept?
   - NOT in the note record (it must stay small: it is synced as text).
     The note only remembers the picture's id and where it sits,
     e.g. notes.images = [{ id, x, y, w, ... }].
   - The picture itself is a FILE in IndexedDB (js/notes-db.js), with the
     key "img:" + noteKey, e.g. "img:test:ab12" for the notes of test ab12.
     noteKey = "test:ID" | "fiche:ID" | "note:ID".
     Because it goes through BM.notesDB.addFile, js/cloud.js sends it to
     her account like the photos of "Docs et photos" (synced for free).
   - When a note / test is deleted, BM.notesDB.deleteKey(noteKey) also
     deletes its "img:" files (and cloud.js removes them online).

   To show a picture we need a URL: an "object URL" (blob:...) points to
   the file in memory. They must be freed (revoked) when she leaves the
   note, or the memory fills up: that is what release() does.

   API (every "Promise" = an answer that comes a bit later):
     BM.noteImages.add(noteKey, file)  → Promise<{ id, url, w, h }>
         Shrinks big photos (max 2000 px, JPEG 0.85), saves the file,
         remembers it. w / h = real size of the picture in pixels.
         On failure: shows a message and the Promise is rejected.
     BM.noteImages.load(noteKey)       → Promise<void>  (never fails)
         Gets every picture of that note ready (url + size).
     BM.noteImages.url(id)             → "blob:..." or null (not loaded)
     BM.noteImages.size(id)            → { w, h } or null
     BM.noteImages.has(id)             → true / false
     BM.noteImages.remove(id)          → Promise  (deletes the file for good)
         Call it ONLY when the "Annuler" message closes without undo.
     BM.noteImages.release()           → frees every URL (when she leaves a note)
     BM.noteImages.pick(multiple=true) → Promise<File[]>  ([] if cancelled)
         Opens the "choose a picture" window. Call it straight from a click.
     BM.noteImages.fromTransfer(dt)    → File[]
         The pictures of a paste (e.clipboardData) or a drop (e.dataTransfer).
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});
  const MAX_SIDE = 2000;                       // longest side after shrinking (px)
  const KEEP_UNDER = 1.5 * 1024 * 1024;        // small enough pictures are kept as they are

  const MAX_INPUT = 25 * 1024 * 1024;          // a file bigger than this is refused
  const MAX_RAW = 6 * 1024 * 1024;             // never stored as it is above this size
  const MAX_PIXELS = 50 * 1000 * 1000;         // 50 megapixels: more could crash the browser

  // id → { url, w, h, key }  (only the pictures of the open note(s))
  const cache = new Map();

  // Goes up each time release() is called. A load() / add() that started in an
  // older "generation" (she already left the note) must not fill the cache.
  let generation = 0;

  // An error with a short code, so add() can show the right message.
  function codeError(code) {
    const e = new Error('note-image-' + code);
    e.code = code;
    return e;
  }

  // Type of a file, cleaned: lower case, without ";charset=..." . If the
  // browser gave no type (some pastes, Windows / Android files), we guess it
  // from the end of the file name.
  const EXT_TYPES = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
    gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp'
  };
  function typeOf(file) {
    if (!file) return '';
    let t = String(file.type || '').toLowerCase().split(';')[0].trim();
    if (!t) {
      const m = /\.([a-z0-9]+)$/i.exec(String(file.name || ''));
      t = m ? (EXT_TYPES[m[1].toLowerCase()] || '') : '';
    }
    return t;
  }

  // Accepted pictures: real photos / screenshots. Not SVG (a drawing made of
  // code, it could hide things), not HEIC / HEIF (most browsers can't show
  // them) and not other odd "image/..." types.
  function isImage(file) {
    return /^image\/(png|jpe?g|webp|gif|avif|bmp)$/.test(typeOf(file));
  }

  // Reads the size of a picture WITHOUT keeping it (null if it can't be read).
  function readSize(file) {
    return new Promise((resolve) => {
      const u = URL.createObjectURL(file);
      const img = new Image();
      const done = (r) => { URL.revokeObjectURL(u); resolve(r); };
      img.onload = () => done({ w: img.naturalWidth || 0, h: img.naturalHeight || 0 });
      img.onerror = () => done(null);
      img.src = u;
    });
  }

  /* Big photos (tablet camera: 4000 px!) are made smaller before saving:
     max 2000 px, JPEG. Same rule as "Docs et photos" in js/revision.js.
     GIF (can move) and small pictures are kept as they are. If shrinking
     fails, the original is kept ONLY if it is small (≤ 6 Mo); else refused. */
  function shrink(file) {
    if (file.size > MAX_INPUT) return Promise.reject(codeError('too-big'));
    // Too big to keep as it is: refuse (instead of filling her storage).
    const keepOrRefuse = () => (file.size > MAX_RAW ? Promise.reject(codeError('unsupported')) : file);
    return readSize(file).then((dim) => {
      if (dim && dim.w * dim.h > MAX_PIXELS) throw codeError('unsupported');
      if (file.type === 'image/gif' || !window.createImageBitmap) return keepOrRefuse();
      return createImageBitmap(file).then((img) => {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        if (scale === 1 && file.size < KEEP_UNDER) { if (img.close) img.close(); return file; }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        // JPEG has no transparency: without a white background, a transparent
        // PNG / WebP would turn black.
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        if (img.close) img.close();   // free the big decoded picture
        return new Promise((resolve) => canvas.toBlob((blob) => {
          if (!blob) { resolve(keepOrRefuse()); return; }
          const name = String(file.name || 'Image').replace(/\.[^.]+$/, '') + '.jpg';
          resolve(new File([blob], name, { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.85));
      }).catch((err) => (err && err.code ? Promise.reject(err) : keepOrRefuse()));
    });
  }

  // Real size of a picture (px). If it can't be read: 1 × 1 (= a square).
  function measure(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      img.onerror = () => resolve({ w: 1, h: 1 });
      img.src = url;
    });
  }

  // Put a saved file record in the cache (url + size). Already there → reuse it.
  // `gen` = the generation when the work started. If she left the note since
  // (release() was called), nothing is put in the cache and the answer is null.
  function remember(record, gen) {
    if (gen !== generation) return Promise.resolve(null);
    if (cache.has(record.id)) return Promise.resolve(cache.get(record.id));
    const url = URL.createObjectURL(record.blob);
    const entry = { url, w: 1, h: 1, key: record.key };
    cache.set(record.id, entry);
    return measure(url).then((size) => {
      entry.w = size.w;
      entry.h = size.h;
      return entry;   // (if release() ran meanwhile, it already freed the URL)
    });
  }

  /* ---------- ADD a picture to a note ---------- */
  function add(noteKey, file) {
    const NDB = BM.notesDB;
    const gen = generation;
    const say = (msg) => { if (BM.toast) BM.toast(msg); };
    const fail = (err) => {
      const code = err && err.code;
      if (code === 'stale') { /* she left the note: no message */ }
      else if (code === 'too-big') say('Cette image est trop lourde (plus de 25 Mo).');
      else if (code === 'unsupported') say('Ce fichier n’est pas une image que je peux ouvrir.');
      else say('Impossible d’ajouter l’image : la mémoire du navigateur est pleine ?');
      return Promise.reject(err || new Error('note-image'));
    };
    if (!NDB || !noteKey) return fail(new Error('note-image'));
    if (!isImage(file)) return fail(codeError('unsupported'));
    // A file without a type (e.g. a paste): give it the type guessed from its name.
    const t = typeOf(file);
    const clean = file.type === t ? file : new File([file], file.name || 'Image', { type: t });
    return shrink(clean)
      .then((small) => NDB.addFile('img:' + noteKey, small))   // wrapped by cloud.js → synced
      .then((record) => remember(record, gen).then((e) => {
        if (!e) {   // she left the note meanwhile: the picture is not used, delete it
          NDB.deleteFile(record.id).catch(() => {});
          throw codeError('stale');
        }
        return { id: record.id, url: e.url, w: e.w, h: e.h };
      }))
      .catch(fail);
  }

  /* ---------- LOAD every picture of a note ---------- */
  function load(noteKey) {
    const NDB = BM.notesDB;
    if (!NDB || !noteKey) return Promise.resolve();
    const gen = generation;
    return NDB.listFiles('img:' + noteKey)
      .then((files) => Promise.all(files.filter((f) => f && f.blob).map((f) => remember(f, gen))))
      .then(() => {})
      .catch(() => {});
  }

  /* ---------- READ ---------- */
  function url(id) { const e = cache.get(id); return e ? e.url : null; }
  function size(id) { const e = cache.get(id); return e ? { w: e.w, h: e.h } : null; }
  function has(id) { return cache.has(id); }

  // Forget one picture (and free its URL)
  function forget(id) {
    const e = cache.get(id);
    if (e) { URL.revokeObjectURL(e.url); cache.delete(id); }
  }

  /* ---------- DELETE a picture for good ---------- */
  function remove(id) {
    forget(id);
    const NDB = BM.notesDB;
    if (!NDB || !id) return Promise.resolve();
    return NDB.deleteFile(id).catch(() => {});   // wrapped by cloud.js → deleted online too
  }

  /* ---------- LEAVING a note: free every URL ---------- */
  function release() {
    generation++;   // work still running from before must not fill the cache
    cache.forEach((e) => URL.revokeObjectURL(e.url));
    cache.clear();
  }

  /* ---------- CHOOSE pictures (file window) ----------
     One hidden <input type="file">, created the first time. */
  let input = null;
  let waiting = null;   // the "resolve" of the pick() that is waiting for an answer

  function answer(files) {
    const done = waiting;
    waiting = null;
    if (done) done(files);
  }

  function pick(multiple) {
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.className = 'sr-only';
      input.tabIndex = -1;
      input.setAttribute('aria-hidden', 'true');
      input.addEventListener('change', () => {
        const chosen = Array.from(input.files || []);
        const files = chosen.filter(isImage);
        if (files.length < chosen.length && BM.toast) BM.toast('Ce fichier n’est pas une image que je peux ouvrir.');
        input.value = '';   // so the same picture can be chosen again
        answer(files);
      });
      input.addEventListener('cancel', () => answer([]));   // window closed without choosing
      document.body.appendChild(input);
    }
    answer([]);   // an older pick() still waiting: it gets "nothing"
    input.multiple = multiple !== false;
    return new Promise((resolve) => {
      waiting = resolve;
      input.click();   // must happen during her click, or the browser blocks it
    });
  }

  /* ---------- PASTE / DROP ----------
     The pictures inside a clipboard (paste) or a drag (drop). */
  function fromTransfer(dt) {
    if (!dt) return [];
    const out = [];
    Array.from(dt.items || []).forEach((item) => {
      if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f && isImage(f)) out.push(f);
      }
    });
    // Some browsers only fill "files"
    if (!out.length) Array.from(dt.files || []).forEach((f) => { if (isImage(f)) out.push(f); });
    return out;
  }

  BM.noteImages = { add, load, url, size, has, remove, release, pick, fromTransfer };
})();
