/* =========================================================
   fiche.js : one revision sheet (fiche.html?id=...)
   ---------------------------------------------------------
   1. Find the test and fill the header
   2. Tabs (Révision par Liam / Notes / Documents et photos)
   3. Notes: typed text editor
   4. Automatic saving (typed notes + handwriting)
   5. Documents and photos
   Needs common.js, db.js and draw.js loaded first.
   ========================================================= */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /* ---------- 1. Find the test ---------- */
  const testId = new URLSearchParams(location.search).get('id');
  const test = Data.tests().find((t) => t.id === testId);

  if (!test) {
    // Wrong or old link: show a message instead of the sheet
    document.querySelector('main').innerHTML =
      '<div class="empty-big" style="margin-top:48px"><strong>Fiche introuvable</strong>' +
      'Ce test n\'existe plus.<br><a class="btn-primary" href="revision.html">Retour à Révision</a></div>';
    return;
  }

  const branch = Data.branchMap()[test.branchId];
  const color = branch ? branch.color : '#8a8fb0';
  document.documentElement.style.setProperty('--branch', color);
  document.title = test.title + ' · Brig-Ma-lle';

  $('hBranch').textContent = branch ? branch.name : 'Sans branche';
  $('hBranch').style.setProperty('--c', color);
  $('hTitle').textContent = test.title;
  const days = daysBetween(toKey(new Date()), test.date);
  const when = days > 1 ? 'dans ' + days + ' jours' : days === 1 ? 'demain' : days === 0 ? "aujourd'hui" : 'passé';
  $('hMeta').textContent = 'Test le ' + FMT.day.format(fromKey(test.date)) + ' · ' + when;
  $('hDesc').textContent = test.description || '';


  /* ---------- 2. Tabs ---------- */
  const tabs = document.querySelectorAll('[role="tab"]');
  const TAB_KEY = 'bml.ficheTab';

  function openTab(name) {
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    Store.set(TAB_KEY, name);
    if (name === 'notes' && mode === 'draw') Board.refresh();
  }

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => openTab(t.dataset.tab));
    // Arrow keys move between tabs (normal behavior for tabs)
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      next.focus();
      openTab(next.dataset.tab);
    });
  });


  /* ---------- 3. Notes: typed editor ---------- */
  const editor = $('editor');
  const typeWrap = $('typeWrap'), drawWrap = $('drawWrap');
  const MODE_KEY = 'bml.noteMode';
  let mode = Store.get(MODE_KEY, 'type'); // "type" (Écrire) or "draw" (À la main)

  function setMode(m) {
    mode = m;
    Store.set(MODE_KEY, m);
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    typeWrap.hidden = m !== 'type';
    drawWrap.hidden = m !== 'draw';
    if (m === 'draw') Board.refresh(); // the canvas needs its size once visible
  }
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // Toolbar buttons. document.execCommand is old but still the simplest
  // way to format text in a "contenteditable" box, and works everywhere.
  document.querySelector('#typeWrap .toolbar').addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) e.preventDefault(); // keep the text selected when clicking a button
  });
  document.querySelector('#typeWrap .toolbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmd]');
    if (!b) return;
    editor.focus();
    const cmd = b.dataset.cmd;
    if (cmd === 'h2' || cmd === 'h3') {
      // Press again to go back to normal text
      const current = (document.queryCommandValue('formatBlock') || '').toLowerCase();
      document.execCommand('formatBlock', false, current === cmd ? 'p' : cmd);
    } else if (cmd === 'highlight') {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('hiliteColor', false, 'rgba(255, 214, 0, .38)');
    } else if (cmd === 'color') {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('foreColor', false, b.dataset.color);
    } else {
      document.execCommand(cmd, false, null);
    }
    changed();
  });

  // Paste = plain text only (no strange styles or hidden code from websites)
  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  });
  editor.addEventListener('drop', (e) => e.preventDefault());
  editor.addEventListener('input', changed);

  // Cleans saved HTML before showing it: keeps only simple formatting tags
  function cleanHTML(html) {
    const allowed = ['B', 'STRONG', 'I', 'EM', 'U', 'H2', 'H3', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI', 'SPAN', 'FONT'];
    const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
    const root = doc.body.firstChild;
    root.querySelectorAll('*').forEach((node) => {
      if (!allowed.includes(node.tagName)) { node.replaceWith(doc.createTextNode(node.textContent)); return; }
      [...node.attributes].forEach((a) => {
        if (a.name !== 'style' && a.name !== 'color') node.removeAttribute(a.name);
      });
    });
    return root.innerHTML;
  }

  function updateWordCount() {
    const words = (editor.innerText.match(/\S+/g) || []).length;
    $('wordCount').textContent = words + ' mot' + (words > 1 ? 's' : '');
    editor.classList.toggle('is-empty', !editor.textContent.trim() && !editor.querySelector('li'));
  }


  /* ---------- 4. Automatic saving ----------
     After each change we wait 700 ms (in case you keep writing),
     then save everything in the browser database. */
  const saveState = $('saveState');
  let saveTimer = null, dirty = false;

  function showSave(state) {
    const labels = { saving: 'Enregistrement…', saved: 'Enregistré', error: 'Pas enregistré !' };
    saveState.textContent = labels[state] || '';
    saveState.dataset.state = state;
  }

  function changed() {
    dirty = true;
    showSave('saving');
    updateWordCount();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 700);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    if (!dirty) return Promise.resolve();
    dirty = false;
    const note = { text: editor.innerHTML, pages: Board.getPages(), updatedAt: Date.now() };
    return DB.saveNote(testId, note)
      .then(() => showSave('saved'))
      .catch(() => { dirty = true; showSave('error'); });
  }

  // Save right away when leaving the page or hiding the app (tablet home button)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  window.addEventListener('pagehide', saveNow);


  /* ---------- 5. Documents and photos ---------- */
  const grid = $('fileGrid'), info = $('filesInfo');
  const viewer = $('viewer'), viewerImg = $('viewerImg');
  const MAX_SIZE = 30 * 1024 * 1024; // 30 MB per file
  let urls = [];                      // temporary links to show files (cleaned at each redraw)
  let filesCache = [];

  function formatSize(bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' Ko';
    return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' Mo';
  }

  // Big photos (often 4 to 10 MB) are made smaller before saving:
  // max 2000 px wide, JPEG quality 85 %. You do not see the difference on screen.
  function shrinkImage(file) {
    if (!/^image\/(jpeg|png|webp|heic|heif)/.test(file.type)) return Promise.resolve(file);
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const ratio = Math.min(1, 2000 / Math.max(img.width, img.height));
        if (ratio === 1 && file.size < 1.5 * 1024 * 1024) return resolve(file); // already small
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * ratio);
        c.height = Math.round(img.height * ratio);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((blob) => resolve(blob && blob.size < file.size ? blob : file), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); }; // cannot read it: keep the original
      img.src = url;
    });
  }

  function addFiles(fileList) {
    const list = [...fileList];
    if (!list.length) return;
    let added = 0, skipped = 0;
    info.textContent = 'Ajout en cours…';
    // One after the other, to keep memory low on tablets
    return list.reduce((chain, file) => chain.then(() => {
      if (file.size > MAX_SIZE) { skipped++; return; }
      return shrinkImage(file).then((blob) => {
        const isImage = file.type.startsWith('image/');
        const name = isImage && blob !== file ? file.name.replace(/\.\w+$/, '') + '.jpg' : file.name;
        return DB.addFile({
          id: uid(), testId: testId, name: name,
          type: blob.type || file.type || 'application/octet-stream',
          size: blob.size, blob: blob, addedAt: Date.now()
        }).then(() => { added++; });
      }).catch(() => { skipped++; });
    }), Promise.resolve()).then(() => {
      if (added) toast(added + ' fichier' + (added > 1 ? 's' : '') + ' ajouté' + (added > 1 ? 's' : ''));
      if (skipped) toast(skipped + ' fichier(s) non ajouté(s) (trop gros : 30 Mo max, ou erreur)');
      return renderFiles();
    });
  }

  const FILE_ICON = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>';

  function renderFiles() {
    return DB.filesOf(testId).then((files) => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls = [];
      filesCache = files.sort((a, b) => b.addedAt - a.addedAt); // newest first

      const photos = files.filter((f) => f.type.startsWith('image/')).length;
      info.textContent = files.length
        ? photos + ' photo' + (photos > 1 ? 's' : '') + ' · ' + (files.length - photos) + ' document' + (files.length - photos > 1 ? 's' : '')
        : 'Aucun fichier pour l\'instant.';

      grid.innerHTML = filesCache.map((f, i) => {
        const url = URL.createObjectURL(f.blob);
        urls.push(url);
        const isImage = f.type.startsWith('image/');
        const ext = (f.name.split('.').pop() || '').toUpperCase().slice(0, 4);
        return (
          '<figure class="file-card" style="animation-delay:' + Math.min(i * 40, 400) + 'ms">' +
            '<button type="button" class="file-open" data-open="' + f.id + '" aria-label="Ouvrir ' + escapeHTML(f.name) + '">' +
              (isImage
                ? '<img src="' + url + '" alt="" loading="lazy">'
                : '<span class="file-icon">' + FILE_ICON + '<b>' + escapeHTML(ext) + '</b></span>') +
            '</button>' +
            '<figcaption><span title="' + escapeHTML(f.name) + '">' + escapeHTML(f.name) + '</span><small>' + formatSize(f.size) + '</small></figcaption>' +
            '<button type="button" class="file-del" data-del="' + f.id + '" aria-label="Supprimer ' + escapeHTML(f.name) + '">' + ICONS.trash + '</button>' +
          '</figure>'
        );
      }).join('');
    }).catch(() => {
      info.textContent = 'Impossible de lire les fichiers sur cet appareil.';
    });
  }

  grid.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!confirm('Supprimer ce fichier ?')) return;
      DB.deleteFile(del.dataset.del).then(renderFiles).then(() => toast('Fichier supprimé'));
      return;
    }
    const open = e.target.closest('[data-open]');
    if (!open) return;
    const index = filesCache.findIndex((f) => f.id === open.dataset.open);
    const f = filesCache[index];
    if (f.type.startsWith('image/')) {
      // Photo: open it big in the viewer
      viewerImg.src = urls[index];
      viewerImg.alt = f.name;
      $('viewerName').textContent = f.name;
      $('viewerDownload').href = urls[index];
      $('viewerDownload').download = f.name;
      viewer.showModal();
    } else {
      // Document: open it in a new tab (the browser shows PDFs; other files are downloaded)
      window.open(urls[index], '_blank');
    }
  });

  $('fileInput').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  $('cameraInput').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });

  // Drag and drop files onto the zone (computer)
  const drop = $('dropZone');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('is-over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });

  // Photo viewer: close with ×, Escape or a click outside
  viewer.querySelector('[data-close]').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });


  /* ---------- Start: load the saved notes, then show everything ---------- */
  DB.getNote(testId)
    .catch(() => {
      showSave('error');
      toast('Ce navigateur bloque la sauvegarde (mode privé ?).');
      return null;
    })
    .then((note) => {
      editor.innerHTML = note ? cleanHTML(note.text) : '';
      updateWordCount();
      Board.init(note && note.pages, changed);
      setMode(mode);
      openTab(Store.get(TAB_KEY, 'notes'));
      if (note) showSave('saved');
    });
  renderFiles();
})();
