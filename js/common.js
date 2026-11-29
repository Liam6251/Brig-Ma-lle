/* =========================================================
   common.js : code shared by every page
   ---------------------------------------------------------
   1. Saving in the browser (localStorage)
   2. Data: branches and tests
   3. Date helpers
   4. Small tools (escape text, icons, toast)
   5. Light / dark theme button
   ========================================================= */


/* ---------- 1. Saving in the browser ----------
   localStorage keeps data in this browser, even after closing it.
   It can fail (private mode, full storage), so every call is
   wrapped in try/catch: if it fails, the site still works. */
const Store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }
};

// The names of our saved "boxes". "bml" = Brig-Ma-lle.
const KEYS = {
  branches: 'bml.branches',     // list of branches (subjects)
  tests: 'bml.tests',           // list of tests in the agenda
  lastBranch: 'bml.lastBranch', // last branch used, to pre-select it
  view: 'bml.agendaView',       // "month" or "week"
  theme: 'bml.theme'            // "dark" or "light"
};


/* ---------- 2. Data ----------
   A branch looks like: { id, name, color }
   A test looks like:   { id, date: "2026-12-03", branchId, title,
                          description, inRevision: true/false, createdAt } */

// Colors you can pick for a branch
const BRANCH_COLORS = ['#7c5cff', '#22d3ee', '#ff5cad', '#ffb547', '#4ade80', '#f87171', '#60a5fa', '#c084fc'];

const Data = {
  branches() { return Store.get(KEYS.branches, []); },
  saveBranches(list) { Store.set(KEYS.branches, list); },
  tests() { return Store.get(KEYS.tests, []); },
  saveTests(list) { Store.set(KEYS.tests, list); },

  // Returns an object { branchId: branch } to find a branch fast
  branchMap() {
    const map = {};
    this.branches().forEach((b) => { map[b.id] = b; });
    return map;
  },

  // Creates a branch and returns it. Returns null if the name is empty.
  // If a branch with the same name exists, returns that one instead.
  createBranch(name, color) {
    name = (name || '').trim();
    if (!name) return null;
    const list = this.branches();
    const same = list.find((b) => b.name.toLowerCase() === name.toLowerCase());
    if (same) return same;
    const branch = { id: uid(), name: name, color: color || BRANCH_COLORS[list.length % BRANCH_COLORS.length] };
    list.push(branch);
    this.saveBranches(list);
    return branch;
  }
};

// Makes a unique id like "lq2k9x3ab"
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}


/* ---------- 3. Date helpers ----------
   We store dates as text "YYYY-MM-DD" (example: "2026-12-03").
   It is easy to sort and does not shift with time zones. */
function toKey(date) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + m + '-' + d;
}

function fromKey(key) {
  const parts = key.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]); // month starts at 0 in JS
}

// Number of days from date key a to date key b (b - a)
function daysBetween(a, b) {
  const da = fromKey(a), db = fromKey(b);
  // Date.UTC avoids errors on summer/winter time change days
  const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((ub - ua) / 86400000);
}

// French date formats, made by the browser
const FMT = {
  month: new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }),
  day: new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
  short: new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }),
  weekday: new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
};

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}


/* ---------- 4. Small tools ---------- */

// Makes text safe before putting it into HTML (stops "<script>" tricks)
function escapeHTML(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Inline SVG icons used by the JavaScript
const ICONS = {
  book: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  lock: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>'
};

// Small message that pops up at the bottom for 2.6 seconds
let toastTimer = null;
function toast(message, linkHref, linkText) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.innerHTML = escapeHTML(message) + (linkHref ? '<a href="' + linkHref + '">' + escapeHTML(linkText) + '</a>' : '');
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}


/* ---------- 5. Theme button ----------
   The saved theme is applied very early by a tiny script in <head>
   (so the page does not flash white). Here we only handle the click. */
(function initTheme() {
  const btn = document.getElementById('themeToggle');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const root = document.documentElement;
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try { localStorage.setItem(KEYS.theme, next); } catch (e) { /* not saved, no problem */ }
  });
})();
