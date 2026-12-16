# KACA.ID Android — implementation programme

## Objective
Deliver an Android operator application with workflow and business-feature parity with KACA Studio Windows, while using Android-native adapters for hardware. "All Android devices, both built-in and DSLR cameras, and USB/OTG, Wi-Fi and Bluetooth printers" is the product target, not a blanket compatibility guarantee. Compatibility is certified per device, camera model/firmware, printer model/driver and Android version.

## Current baseline (repository audit)
The current Android application is beta v0.9.93, applicationId `id.kaca.tablet`, minSdk 33 (Android 13), compile/target SDK 35. It bundles the Windows HTML/CSS shell but runs `android-ui.js`, not Windows `src/app.js`. Its native implementation includes offline Ed25519 device-bound licensing, Android camera capture, PNG frame overlay, MediaStore output, metadata-only offline session sync, USB PTP capture attempt and Android Print Framework PDF output. The repository README explicitly lists multiple Windows features as absent. USB PTP and printer support are not universal hardware support.

## Architecture decision
- **Shared product contracts:** JSON schemas and versioned API contracts define sessions, media outputs, licensing, print jobs, capabilities and sync state.
- **Shared business rules:** progressively extract pure JavaScript modules from Windows `src/app.js` into a platform-neutral package. Windows keeps Electron/Python hardware adapters; Android invokes the same business rules from its WebView/native bridge.
- **Android hardware adapters:** Kotlin modules for CameraX/Camera2, USB/PTP and vendor SDKs, MediaCodec, MediaStore, Android Print Framework, IPP and printer-vendor SDKs.
- **Cloud:** reuse existing KACA.ID HTTPS APIs; do not duplicate authentication, license, voucher, payment, booth, or gallery business logic in a new server.
- **Offline-first:** persist session and media-upload jobs with stable IDs, retry safely, and make sync idempotent. Do not clear pending jobs until Cloud confirms acceptance.
- **Windows safety:** Android work stays isolated under `android-tablet/`, `shared-contracts/` and documentation. Do not alter Windows camera or print paths as part of Android work without a separate regression-tested change.

## Eight delivery phases

| Phase | Scope | Completion evidence |
|---|---|---|
| 1. Foundation | Audit, contracts, shared-core boundaries, compatibility policy | Contract files, parity manifest, CI validator |
| 2. Operator workflow | Dashboard, settings, events, frames, capture, slots, retake, filters, text | Automated workflow tests and side-by-side acceptance |
| 3. Camera | CameraX/Camera2, USB host/PTP, vendor SDK adapter interfaces, disconnect recovery | Device/camera test matrix with physical results |
| 4. Media | Original, composited output, GIF, Live Photo/video, metadata and media lifecycle | Golden-image, playback, resolution and memory tests |
| 5. Printing | USB, network/IPP, Bluetooth/vendor adapters, primary/secondary queues, paper fit | Physical printer matrix and job acknowledgement |
| 6. Cloud & payments | Auth, device license, offline queue, media upload, QR, QRIS, voucher, reports | API contract tests and idempotent reconnect tests |
| 7. Reliability | Repeated sessions, lifecycle, memory, storage, network loss, device rotation | Stress-test reports and zero critical regressions |
| 8. Release | Signing, versioning, update, privacy/security, distribution | Signed release artifact and release checklist |

## Current delivery status
This branch establishes Phase 1 governance and machine-checkable parity tracking. Phase 2 now includes an initial multi-slot photo session flow: configurable 2–12 slots, slot review, retaking any selected slot, and a completion summary. This is an incremental Android workflow implementation, not yet Windows parity: unfinished sessions can now be recovered after the UI restarts using compact local thumbnails, while advanced frame-slot composition, live-preview filters, and full settings parity remain outstanding. Android now has six native output filter presets (natural, monochrome, sepia, warm, cool, vivid) and a customer text editor with color and size controls; text is rendered on the framed JPG only when non-empty. Text positioning is currently bottom-center and custom fonts/free positioning remain outstanding. Basic event CRUD is now available locally on the tablet (create, edit, delete, select active event); Cloud event synchronization and richer event configuration remain outstanding. Original captures continue to be saved by the native Android media flow; the recovery cache is for slot review, not a replacement for original media. Phases 3–8 still require implementation, service contract verification and physical hardware tests. Never label an APK production-ready solely because Gradle compilation succeeds.

## Build
GitHub Actions workflow: `.github/workflows/build-android-apk.yml`. Debug APK artifacts are for private testing only. A release build requires a protected signing keystore and a separate release workflow.


### Multi-slot output composition (incremental)
- Completed slot captures now retain their Android MediaStore result URI in the recoverable session record.
- Operators can generate a high-resolution local collage from at least two completed slots using 2-column grid, 3-column grid, vertical strip, or horizontal strip layouts.
- Native composition reads the original saved result files (not the small review thumbnails), writes a new JPEG to Pictures/KACA-ID/Results, and records a PHOTO_COMPOSITE metadata queue entry.
- The collage becomes the current printable/shareable result for the Android print/share actions.
- Limitations: layouts are generic collage presets, not the Windows drag-and-drop frame-slot editor; event/cloud media synchronization and a full drag-and-drop frame editor are still outstanding. Existing individual slot outputs remain saved separately.


### Per-slot crop editor (incremental)
- Session review now exposes per-slot zoom (100–180%) and horizontal/vertical pan (-50 to +50).
- Values persist with the recoverable local session record and are sent as normalized slot settings to native composition.
- Native rendering applies each slot's crop transform while clipping to its cell; source slot photos remain unchanged.
- These controls adjust crop at composition time; live drag handles, freeform frame placement, per-slot rotation, arbitrary canvas dimensions and custom templates remain outstanding.



### Collage canvas controls (incremental)
- Session review now lets the operator choose 3:4 portrait, 4:3 landscape, 1:1 square, or 9:16 story output.
- The operator can choose spacing between cells (0–48 px presets) and one of four validated background colors.
- Native composition applies the selected ratio, spacing and background while preserving each slot's crop settings and the original slot files.
- This is a controlled preset editor, not a freeform canvas: arbitrary dimensions, custom background colors, decorative layers, drag-and-drop placement and reusable template management remain outstanding.
