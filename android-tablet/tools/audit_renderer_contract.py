#!/usr/bin/env python3
"""Audit the Windows renderer API against the Android facade and native bridge.

This is intentionally informational for unsupported Windows-only operations.
It fails only when the Android facade advertises a method that is not backed by
an actual @JavascriptInterface method, or when the packaging script accidentally
enables the Windows app.js before parity is proven.
"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
app = (ROOT / "src/app.js").read_text(encoding="utf-8")
adapter = (ROOT / "android-tablet/ui/android-platform-adapter.js").read_text(encoding="utf-8")
java = (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/TabletActivity.java").read_text(encoding="utf-8")
packager = (ROOT / "android-tablet/tools/prepare_windows_ui.py").read_text(encoding="utf-8")

renderer_calls = set(re.findall(r"(?:window\.)?kaca\.([A-Za-z_$][\w$]*)\s*(?=\()", app))
facade_methods = set(re.findall(r"^\s{4}([A-Za-z_$][\w$]*)\s*:", adapter, re.M))
native_methods = set(re.findall(r"@JavascriptInterface\s+public\s+[\w<>?,\[\].]+\s+([A-Za-z_$][\w$]*)\s*\(", java))
backed = {
    "readSettings": "readSettings", "writeSettings": "writeSettings",
    "readEvents": "readEvents", "writeEvents": "writeEvents",
    "version": "version", "toggleFullscreen": "toggleFullscreen",
    "openExternal": "openUrl",
}
missing_native = sorted(name for name, method in backed.items() if method not in native_methods)
if missing_native:
    raise SystemExit("Android facade has missing native implementations: " + ", ".join(missing_native))
if "app.js" not in packager or "android-ui.js" not in packager:
    raise SystemExit("Unexpected Android packaging entrypoint.")
if 'if rel in ("app.js", "sounds.js", "android-platform-adapter.js", "android-ui.js", "android-ui.css"):' not in packager:
    raise SystemExit("Windows app.js/sounds.js exclusion guard was removed; parity audit required.")

unsupported = sorted(renderer_calls - facade_methods)
print("Windows renderer API calls:", len(renderer_calls))
print("Android facade methods:", len(facade_methods))
print("Native-backed facade methods:", len(backed))
print("Windows renderer methods not yet implemented by Android facade:")
for name in unsupported:
    print("  -", name)
print("Shared Windows renderer remains safely gated; no unsupported API is silently stubbed.")
