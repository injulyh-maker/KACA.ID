#!/usr/bin/env python3
"""Package the shared Windows visual shell and Android platform UI for WebView.

The Android business-flow script remains separate until the AndroidBooth adapter
implements the shared window.kaca contract. Every local stylesheet/script linked
by Windows index.html is copied so Android does not silently lose its theme or
interactive guide assets.
"""
from pathlib import Path
import re
import shutil
import sys

repo = Path(__file__).resolve().parents[2]
web = repo / "src"
out = repo / "android-tablet/app/src/main/assets/www"

for rel in ("index.html", "style.css"):
    if not (web / rel).is_file():
        raise SystemExit("Windows frontend missing: " + str(web / rel))

out.mkdir(parents=True, exist_ok=True)
html = (web / "index.html").read_text(encoding="utf-8")
html = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", html, count=1)
html = html.replace('<body class="kaca-booting">', "<body>")
html = html.replace(
    'name="viewport" content="width=device-width,initial-scale=1"',
    'name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"',
)
html = html.replace('<script src="sounds.js"></script>', "")
html = html.replace('<script src="app.js"></script>', '<script src="android-platform-adapter.js"></script><script src="android-ui.js"></script>')
if '<script src="android-ui.js"></script>' not in html:
    raise SystemExit("Unexpected Windows HTML: no app.js script entry")

html = html.replace(
    "</head>",
    '<link rel="stylesheet" href="android-ui.css"></head>',
    1,
)
# WebView only serves trusted bundled files, no remote scripts/iframes and no file URL access.
html = html.replace(
    "<head>",
    "<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; "
    "script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    "media-src 'self' blob: data:; connect-src 'none'; frame-src 'none'; "
    "object-src 'none'; base-uri 'self';\">",
    1,
)
(out / "index.html").write_text(html, encoding="utf-8")

# Copy every local stylesheet/script referenced by the shared Windows HTML.
# app.js and sounds.js are intentionally excluded/replaced for this interim
# Android adapter; the shared app.js is enabled only after API parity is proven.
linked = re.findall(r'(?:href|src)="([^"]+)"', html)
copied = []
for rel in linked:
    if "://" in rel or rel.startswith(("data:", "blob:", "#")):
        continue
    if rel in ("app.js", "sounds.js", "android-platform-adapter.js", "android-ui.js", "android-ui.css"):
        continue
    source = (web / rel).resolve()
    if not source.is_relative_to(web.resolve()):
        raise SystemExit("Refusing frontend asset outside src/: " + rel)
    if not source.is_file():
        raise SystemExit("Windows HTML references missing asset: " + rel)
    target = out / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)
    copied.append(rel)

shutil.copy2(repo / "android-tablet/ui/android-platform-adapter.js", out / "android-platform-adapter.js")\nshutil.copy2(repo / "android-tablet/ui/android-ui.js", out / "android-ui.js")
shutil.copy2(repo / "android-tablet/ui/android-ui.css", out / "android-ui.css")

# Keep bundled brand/icons and fonts, but never ship operator recordings,
# photo examples, or demo movies into the APK.
assets = web / "assets"
dst = out / "assets"
if assets.is_dir():
    dst.mkdir(exist_ok=True)
    for source in assets.iterdir():
        if not source.is_file():
            continue
        if source.suffix.lower() in {".mp4", ".webm", ".jpg", ".jpeg", ".gif"}:
            continue
        if source.name.startswith("dashboard-background"):
            continue
        shutil.copy2(source, dst / source.name)

# Verify every local HTML link now resolves inside the generated WebView bundle.
missing = []
for rel in linked:
    if "://" in rel or rel.startswith(("data:", "blob:", "#")):
        continue
    if rel in ("app.js", "sounds.js"):
        continue
    if not (out / rel).is_file():
        missing.append(rel)
if missing:
    raise SystemExit("Android WebView bundle is missing: " + ", ".join(missing))

print("Android WebView package prepared from", web)
print("Copied shared Windows assets:", ", ".join(copied) or "(none)")
print("Android app logic remains on android-ui.js until the native adapter contract is complete.")
