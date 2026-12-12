# KACA.ID v0.9.111 — Modern Customer Session UI

## Scope
This is an optional **appearance-only** release. No backend API, camera, QRIS/voucher payment logic, event handling, photo-slot mapping, live media rendering, print queue or cloud-upload behavior is replaced.

### Selected in Tampilan & Tema
- **Default** (startup default) — original KACA.ID appearance; existing dark/light area setting remains.
- **Modern** — opt-in Neo Blue visual design for the payment/voucher screen, frame chooser, photo capture, filter/text panel, and final result/QR/share/print. Also updates settings styles and control highlights.
- The saved preference is `settings.kacaUiTheme`. A session/event-specific setting does not override the user theme.

### Safety
- Source `src/style.css`, all DOM IDs and event listeners remain in place.
- Added visual rules are scoped to `body.kaca-neo-blue` and `data-flow-step`.
- The customer's capture video/canvas sizing and printer output sizes are owned by the existing style and backend. Do not transfer the demo prototype's mock payment, capture, QR or print handlers.
- For reduced motion the shutter glow is disabled.

## Rollback
- **Fast visual rollback:** Tampilan & Tema → Ubah Tema Aplikasi → **Default** → Simpan Tampilan. No reinstall required.
- **Code rollback:** the immutable pre-release snapshot is maintained at branch `backup/v0.9.110-before-modern-session`, based on commit `f927a86329b36324171d5e96be8051728f9c960b`.
- **Installer rollback:** use a verified v0.9.110 build artifact from the GitHub Actions history, after backing up the customer data and settings; do not replace stored customer databases solely to change the appearance.
- Verify installer outputs before rollout; existing user data should be backed up before any installer downgrade.

## QA and build
Run `node tests/modern_theme_v09111_test.js` and the existing complete Windows build workflow. Do not label a build successful until GitHub Actions has finished and published the installer artifact. Hardware-camera and printer smoke tests still require a real booth.
