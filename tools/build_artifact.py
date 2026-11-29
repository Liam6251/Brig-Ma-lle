"""Usage: python3 tools/build_artifact.py . OUT_DIR branches.html [other pages...]

Build the Artifact from the project files.
Main page (index.html) -> one file without <html>/<head>/<body> (the host adds them).
Other pages (branches.html...) -> full documents. CSS and JS are inlined everywhere."""
import re, sys, pathlib
root = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)

def inline(html):
    html = re.sub(r'<link rel="stylesheet" href="(css/[^"]+)">',
                  lambda m: "<style>\n" + (root / m.group(1)).read_text(encoding="utf-8") + "\n</style>", html)
    scripts = re.findall(r'\s*<script src="(js/[^"]+)" defer></script>', html)
    html = re.sub(r'\s*<script src="js/[^"]+" defer></script>', "", html)
    js = "\n".join((root / s).read_text(encoding="utf-8") for s in scripts)
    return html, "<script>\n" + js + "\n</script>\n"

# main page
html, js = inline((root / "index.html").read_text(encoding="utf-8"))
for pat in [r"<!doctype html>\s*", r"<html[^>]*>\s*", r"</html>\s*", r"<head>\s*", r"</head>\s*",
            r"<body>\s*", r"</body>\s*", r'<meta charset="utf-8">\s*', r'<meta name="viewport"[^>]*>\s*']:
    html = re.sub(pat, "", html, flags=re.I)
html = html.replace("<title>Brig Maëlle</title>", '<title>Brig Maëlle</title>\n<meta name="claude:viewport-fit-sides" content="cover">', 1)
(out / "brig-maelle.html").write_text(html.rstrip() + "\n" + js, encoding="utf-8")

# other pages
for name in sys.argv[3:]:
    page, js = inline((root / name).read_text(encoding="utf-8"))
    (out / name).write_text(page.replace("</body>", js + "</body>"), encoding="utf-8")
print("built:", sorted(p.name for p in out.iterdir()))
