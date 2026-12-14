/* =============================================================
   BRIG MAËLLE · the "OBJECTIFS" of a test (BM.objectifs)
   -------------------------------------------------------------
   (owner asked 2026-12-14: "when she adds a test, a place for the
    objectifs, like attaching a photo, and it must sync")

   A test can have:
     - a text      → test.objectives   (in bm-data, synced like the test)
     - photos/PDF  → files in IndexedDB (js/notes-db.js) with the key
                     "obj:test:ID". js/cloud.js sends them to her account
                     and downloads them on the other devices (Agenda and
                     Révision pages), like "Docs et photos".
     - test.objPhotos = how many photos (for the small pill on the cards)

   Used by: js/agenda.js (the test form: add / remove / view) and
            js/revision.js (the test page: read and view).

   BM.objectifs.key(testId)            → "obj:test:ID"
   BM.objectifs.list(testId)           → Promise<[{ id, name, type, size, url }]>
   BM.objectifs.add(testId, files)     → Promise<number added>  (photos made smaller)
   BM.objectifs.remove(fileId)         → Promise
   BM.objectifs.removeAll(testId)      → Promise  (a new test that was not saved)
   BM.objectifs.thumbsHtml(list, opts) → HTML of the small pictures
   BM.objectifs.view(list, index)      → shows one in big (← → to change)
   BM.objectifs.release()              → frees the pictures' temporary addresses
   ============================================================= */
(function () {
  'use strict';

  const BM = (window.BM = window.BM || {});
  const MAX_BYTES = 25 * 1024 * 1024;     // a bigger file is refused
  let urls = [];                          // temporary addresses (blob:) to free later

  const NDB = () => BM.notesDB;
  const key = (testId) => `obj:test:${testId}`;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // A PDF always gets the type application/pdf (never opened as something else)
  function urlOf(rec) {
    const blob = rec.type === 'application/pdf' ? new Blob([rec.blob], { type: 'application/pdf' }) : rec.blob;
    const url = URL.createObjectURL(blob);
    urls.push(url);
    return url;
  }

  function list(testId) {
    if (!NDB() || !testId) return Promise.resolve([]);
    return NDB().listFiles(key(testId))
      .then((files) => files.map((f) => ({ id: f.id, name: f.name, type: String(f.type || ''), size: f.size, url: urlOf(f) })))
      .catch(() => []);
  }

  /* Big photos (tablet camera: 4000 px!) become max 2000 px JPEG before saving:
     much less space, quicker to sync, still easy to read. */
  function shrink(file) {
    if (!file.type.startsWith('image/') || file.type === 'image/gif' || !window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file).then((img) => {
      const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
      if (scale === 1 && file.size < 1.5 * 1024 * 1024) { if (img.close) img.close(); return file; }
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';                     // JPEG has no transparency: white, not black
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (img.close) img.close();
      return new Promise((resolve) => canvas.toBlob((blob) => {
        if (!blob) { resolve(file); return; }
        resolve(new File([blob], (file.name || 'Photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }));
      }, 'image/jpeg', 0.85));
    }).catch(() => file);
  }

  // Add photos / PDF one after the other. Returns how many were added.
  function add(testId, files) {
    if (!NDB() || !testId) return Promise.resolve(0);
    const ok = Array.from(files || []).filter((f) =>
      f.size <= MAX_BYTES && (f.type.startsWith('image/') || f.type === 'application/pdf'));
    let added = 0;
    return ok.reduce((chain, f) => chain
      .then(() => shrink(f))
      .then((small) => NDB().addFile(key(testId), small))
      .then(() => { added++; })
      .catch(() => {}), Promise.resolve())
      .then(() => added);
  }

  function remove(fileId) {
    return NDB() ? NDB().deleteFile(fileId).catch(() => {}) : Promise.resolve();
  }

  function removeAll(testId) {
    if (!NDB() || !testId) return Promise.resolve();
    return NDB().listFiles(key(testId)).then((files) => Promise.all(files.map((f) => remove(f.id)))).catch(() => {});
  }

  /* The small pictures. opts.edit = with a × to remove and an "Ajouter" tile.
     opts.confirm = id of the one asking "Retirer ?" */
  function thumbsHtml(items, opts) {
    const o = opts || {};
    const html = items.map((f, i) => {
      const isImg = f.type.startsWith('image/');
      const inner = isImg
        ? `<img src="${esc(f.url)}" alt="" loading="lazy">`
        : '<span class="goal-thumb__file">PDF</span>';
      const asking = o.confirm === f.id;
      return `
        <li class="goal-thumb${asking ? ' is-asking' : ''}" data-goal-id="${esc(f.id)}">
          <button class="goal-thumb__open" type="button" data-goal-view="${i}" aria-label="Voir ${esc(f.name)} en grand">${inner}</button>
          ${o.edit ? (asking
            ? `<div class="goal-thumb__ask"><span>Retirer ?</span>
                 <button type="button" class="goal-thumb__no" data-goal-keep>Non</button>
                 <button type="button" class="goal-thumb__yes" data-goal-remove="${esc(f.id)}">Oui</button></div>`
            : `<button class="goal-thumb__x" type="button" data-goal-ask="${esc(f.id)}" aria-label="Retirer ${esc(f.name)}">
                 <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`) : ''}
        </li>`;
    }).join('');
    const addTile = o.edit
      ? `<li class="goal-thumb goal-thumb--add"><button type="button" data-goal-add>
           <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="15" rx="3"/><circle cx="12" cy="12.5" r="3.5"/><path d="M8.5 5 10 3h4l1.5 2"/></svg>
           <span>${items.length ? 'Ajouter' : 'Ajouter une photo'}</span></button></li>`
      : '';
    return html + addTile;
  }

  /* THE BIG VIEW: one photo on the whole screen, ← → or the arrows to change,
     Escape / click outside to close. A PDF opens in a new tab instead. */
  let viewer = null;
  let viewList = [];
  let viewIndex = 0;

  function buildViewer() {
    if (viewer) return viewer;
    viewer = document.createElement('dialog');
    viewer.className = 'goal-viewer';
    viewer.setAttribute('aria-label', 'Objectifs en grand');
    viewer.innerHTML = `
      <button class="goal-viewer__close" type="button" data-gv-close aria-label="Fermer">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <button class="goal-viewer__nav goal-viewer__nav--prev" type="button" data-gv-step="-1" aria-label="Précédente">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
      <img class="goal-viewer__img" alt="" data-gv-img>
      <button class="goal-viewer__nav goal-viewer__nav--next" type="button" data-gv-step="1" aria-label="Suivante">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>
      <p class="goal-viewer__cap" data-gv-cap></p>`;
    document.body.appendChild(viewer);
    viewer.addEventListener('click', (e) => {
      const stepBtn = e.target.closest('[data-gv-step]');
      if (stepBtn) { show(viewIndex + Number(stepBtn.dataset.gvStep)); return; }
      if (e.target.closest('[data-gv-close]') || e.target === viewer) viewer.close();
    });
    viewer.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(viewIndex - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); show(viewIndex + 1); }
    });
    return viewer;
  }

  function show(i) {
    const imgs = viewList;
    if (!imgs.length) return;
    viewIndex = (i + imgs.length) % imgs.length;
    const f = imgs[viewIndex];
    viewer.querySelector('[data-gv-img]').src = f.url;
    viewer.querySelector('[data-gv-cap]').textContent = imgs.length > 1 ? `${viewIndex + 1} / ${imgs.length}` : '';
    viewer.querySelectorAll('[data-gv-step]').forEach((b) => { b.hidden = imgs.length < 2; });
  }

  function view(items, index) {
    const f = items[index];
    if (!f) return;
    if (!f.type.startsWith('image/')) { window.open(f.url, '_blank', 'noopener'); return; }
    viewList = items.filter((x) => x.type.startsWith('image/'));
    buildViewer();
    if (!viewer.open) { if (viewer.showModal) viewer.showModal(); else viewer.setAttribute('open', ''); }
    show(viewList.indexOf(f));
  }

  function release() {
    urls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } });
    urls = [];
  }

  BM.objectifs = { key, list, add, remove, removeAll, thumbsHtml, view, release };
})();
