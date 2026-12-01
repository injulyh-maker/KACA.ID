# KACA.ID Stability — release gate (Windows)

The stability branch must **not** be merged or installed at customer booths solely because the JavaScript syntax and mocked lifecycle tests pass.

## Automated (CI)
- `node tests/session_loading_watchdog_test.js`
- `node tests/session_lifecycle_stress_test.js` (100 mocked transitions, **not camera sessions**)
- `node tests/camera_recovery_customer_flow_test.js`
- `node tests/customer_frame_slot_retake_regression_test.js`
- Existing print-text raster, QR, license, camera backend, payment and gallery tests from the full Windows installer workflow
- Full installer: bundled Python 3.12, matching OpenCV wheels, Microsoft VC++ and runtime manifest validated with `build/verify-windows-installer.ps1`; `npm run dist:win` alone is insufficient.

## Windows hardware acceptance (manual)
1. Install *full-runtime* NSIS EXE on a clean Windows x64 device with no system Python. Confirm first launch, dashboard and operator menu loading.
2. Connect each supported webcam and DSLR. Verify capture, live preview, rotation, switching, and safe camera-disconnect recovery.
3. With text feature enabled, type on the first click without minimize/restore; choose font, color, placement. Verify actual saved/printed JPG contains text.
4. Complete at least 100 real sessions sequentially (photo, photo/video mixed, filter and slot replacement) without restarting the app. Track failures and resource usage.
5. Disconnect backend during idle; verify status and controlled recover. During active capture, do not silently restart a backend or erase session data.
6. Simulate missing/corrupt frame and offline network: loading must show actionable error within 35 seconds; retry/dashboard must not discard an active session.
7. Simulate stalled Live Photo: finished JPG/QR must be accessible despite video timeout, and background processing can continue.
8. Check event isolation, QR web/Drive, local archive, printing 2R/4R, PIN/license, voucher/QRIS and Android separately.
9. Confirm update preserves customer settings, session history and configured assets. Use a backup or separate test PC.

**Release only when all required automated jobs and hardware checks pass.** Record test date, operator, Windows build, camera driver/model, installer SHA256, GitHub commit and observed logs. A red or pending workflow means no production release.
