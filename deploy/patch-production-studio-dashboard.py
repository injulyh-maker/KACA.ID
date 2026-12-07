#!/usr/bin/env python3
"""Patch only the actual /cloud page in KACA.ID VPS, preserving inline app JS.

Run from the deployment source root *after* copying the versioned CSS/JS files
into cloud_control/web. No restart, database changes or container operations.
Idempotent. Fail closed when the expected production HTML has changed.
"""
from pathlib import Path
import os
import shutil
import sys
import tempfile
from datetime import datetime, timezone

ROOT = Path("cloud_control/web")
TARGET = ROOT / "cloud.html"
JS = ROOT / "production-studio-dashboard.js"
CSS = ROOT / "production-studio-dashboard.css"
ANCHOR = "await loadTrend();break;"
INSERT = "await loadTrend();if(window.KacaStudioProduction)await window.KacaStudioProduction.refresh(d,allBooths);break;"
LINK = '<link rel="stylesheet" href="/static/production-studio-dashboard.css">'
SCRIPT = '<script src="/static/production-studio-dashboard.js"></script>'
MARKER = 'KACA_ID_STUDIO_DASHBOARD_OVERLAY_V1'


def main():
    for path in (TARGET, JS, CSS):
        if not path.is_file():
            raise SystemExit("RELEASE BLOCKED: required file missing: " + str(path))
    original = TARGET.read_text(encoding="utf-8")
    if 'id="dashboard"' not in original or 'id="metricVisitors"' not in original:
        raise SystemExit("RELEASE BLOCKED: this is not the expected /cloud dashboard markup")
    if "id=\"admin\"" not in original:
        raise SystemExit("RELEASE BLOCKED: Super Admin section is missing")
    if original.count('id="dashboard"') != 1:
        raise SystemExit("RELEASE BLOCKED: dashboard section ambiguous")
    if LINK in original and SCRIPT in original and INSERT in original:
        print("ALREADY INSTALLED: no file changes")
        return
    if LINK in original or SCRIPT in original or INSERT in original:
        raise SystemExit("RELEASE BLOCKED: partial pre-existing patch, inspect manually")
    if original.count(ANCHOR) != 1:
        raise SystemExit("RELEASE BLOCKED: loadTrend integration anchor changed or ambiguous")
    if original.count("</head>") != 1 or original.count("</body>") != 1:
        raise SystemExit("RELEASE BLOCKED: HTML closing tags ambiguous")
    result = original.replace(ANCHOR, INSERT)
    result = result.replace("</head>", LINK + "\n</head>")
    # Classic script loads after existing inline application logic.
    result = result.replace("</body>", SCRIPT + "\n</body>")
    if MARKER not in JS.read_text(encoding="utf-8"):
        raise SystemExit("RELEASE BLOCKED: JS marker not found")
    # Keep backup OUTSIDE /static so the former dashboard HTML is not public.
    private_backups = ROOT.parent / ".studio-backups"
    private_backups.mkdir(mode=0o700, exist_ok=True)
    os.chmod(private_backups, 0o700)
    backup = private_backups / (TARGET.name + ".before-studio-" +
        datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S") + ".bak")
    shutil.copy2(TARGET, backup)
    fd, temp_name = tempfile.mkstemp(prefix=".cloud-studio-", dir=ROOT)
    try:
        os.fchmod(fd, TARGET.stat().st_mode & 0o777)
        with os.fdopen(fd, "w", encoding="utf-8") as writer:
            writer.write(result)
            writer.flush()
            os.fsync(writer.fileno())
        os.replace(temp_name, TARGET)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)
    print("PATCH APPLIED:", TARGET)
    print("ROLLBACK HTML BACKUP:", backup)
    print("DATA AND DATABASE UNCHANGED")


if __name__ == "__main__":
    main()
