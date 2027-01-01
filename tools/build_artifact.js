// Build the claude.ai Artifact from the project files (same as build_artifact.py, for computers without Python).
//   node tools/build_artifact.js . OUT_DIR notes.html revision.html agenda.html minuteurs.html reglages.html
// Main page (index.html) → OUT_DIR/brig-maelle.html, without <html>/<head>/<body> (the host adds them).
// Other pages → full documents. CSS and JS are put inside each page (no separate files).
const fs = require('fs');
const path = require('path');

const [root, out, ...pages] = process.argv.slice(2);
if (!root || !out) {
  console.log('Usage: node tools/build_artifact.js . OUT_DIR notes.html revision.html ...');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function inline(html) {
  // The installable app (manifest, icon) only works on the real site, not in the Artifact
  html = html.replace(/\s*<!-- Installable app:[^>]*-->/g, '')
    .replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '')
    .replace(/\s*<meta name="(apple-mobile-web-app-[a-z-]+|mobile-web-app-capable)"[^>]*>/g, '');
  html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">/g, (m, f) => `<style>\n${read(f)}\n</style>`);
  const scripts = [...html.matchAll(/\s*<script src="(js\/[^"]+)" defer><\/script>/g)].map((m) => m[1]);
  html = html.replace(/\s*<script src="js\/[^"]+" defer><\/script>/g, '');
  // "</script" inside a script would end it early: write it "<\/script"
  const js = scripts.map((s) => read(s).replace(/<\/script/gi, '<\\/script')).join('\n');
  return { html, js: `<script>\n${js}\n</script>\n` };
}

// Main page
let { html, js } = inline(read('index.html'));
// (every match, like re.sub in the Python version)
[/<!doctype html>\s*/gi, /<html[^>]*>\s*/gi, /<\/html>\s*/gi, /<head>\s*/gi, /<\/head>\s*/gi,
  /<body>\s*/gi, /<\/body>\s*/gi, /<meta charset="utf-8">\s*/gi, /<meta name="viewport"[^>]*>\s*/gi]
  .forEach((re) => { html = html.replace(re, ''); });
html = html.replace('<title>Brig Maëlle</title>', '<title>Brig Maëlle</title>\n<meta name="claude:viewport-fit-sides" content="cover">');
fs.writeFileSync(path.join(out, 'brig-maelle.html'), `${html.trimEnd()}\n${js}`, 'utf8');

// Other pages
pages.forEach((name) => {
  const page = inline(read(name));
  // (a function, not a text: in a text, replace() would turn the "$$" of our scripts into "$")
  fs.writeFileSync(path.join(out, name), page.html.replace('</body>', () => `${page.js}</body>`), 'utf8');
});
console.log('built:', fs.readdirSync(out).sort().join(', '));
