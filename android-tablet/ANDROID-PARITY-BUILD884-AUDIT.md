# KACA.ID Android parity audit — Windows build 884 baseline

Date: 2027-01-01

## Scope and safety

- Windows baseline: successful Windows installer workflow #884 on `feature/camera-resume-recovery-build884`
- Windows build #884 commit: `2b6a66e5f32f0a7cfaab4373a8b69e58db3225b5`
- Android baseline is the Android source currently present on that same branch. Do not substitute the older `android-parity-implementation` branch without reviewing its changes.
- This work is isolated on `feature/android-parity-build884`.
- Do not merge to `main`, deploy to the production VPS, or resume AR Beta.

## Verified findings

### 1. The Android build does not actually package the full Windows UI shell

Source: `android-tablet/tools/prepare_windows_ui.py`.

The packager copies only `src/index.html` and `src/style.css`, then adds `android-ui.css` and `android-ui.js`. However, the Windows `src/index.html` also references:

- `neo-blue.css`
- `interactive-guide.css`
- `operator_gallery.js`
- `modern-ui-motion.js`
- `interactive-guide.js`

The packager does not copy these files. Therefore the Android APK has missing linked resources and cannot be considered to share the complete Windows visual shell. This is a concrete packaging defect, separate from the duplicated app logic.

The packager also intentionally replaces `app.js` with `android-ui.js`. This is the main source of behavior and page-flow divergence.

### 2. Android has a second application implementation

Source: `android-tablet/ui/android-ui.js`.

Android independently renders dashboard, capture, video, settings, frames, filters, output and navigation. It also stores settings in its own `kaca_android_ui_settings_v1` key. This duplicates Windows behavior and means Windows fixes do not automatically reach Android.

### 3. Android's native hardware layer should be retained

Existing Android-specific modules include:

- `TabletActivity.java`: WebView host, permission handling, file chooser, Android bridge and USB device discovery.
- `MainActivity.java`: offline license validation, camera capture, frame composition and Cloud queue.
- `UsbPtpCamera.java`: standard USB PTP still-image capture for compatible devices; not a Canon/Nikon vendor SDK.
- `AndroidPhotoPrinter.java`: Android Print Framework output and 4R/2R media hints.

These are platform adapters, not UI replacements. Keep them and connect them to a shared application contract.

### 4. Version metadata is inconsistent with the current Windows baseline

The Android Gradle file on the build 884 baseline reports `0.9.93-beta` / versionCode 93. The older Android parity branch separately reported `0.9.115-beta`. The active Android source must be audited and versioned from the selected build 777 baseline; do not assume the older branch is newer or more complete.

### 5. Shared Windows runtime API versus Android bridge API

A source scan of Windows `src/app.js` found 42 calls on `window.kaca`:

`activateCloudLicense`, `assertCloudLicense`, `chooseDashboardAssets`, `chooseStorageFolder`, `clearAppLogs`, `closeQrisCheckout`, `cloudGalleryPreferences`, `cloudSaveGalleryPreferences`, `cloudShareThumbnails`, `cloudStatus`, `importCloudFrames`, `isFullscreen`, `listCloudFrames`, `listPrintFonts`, `onCloudDashboard`, `onCloudSettingsUpdated`, `onFullscreenChange`, `onSelfHealed`, `onSystemResume`, `openAppLogs`, `openCloudActivation`, `openExternal`, `openPrinterProperties`, `openQrisCheckout`, `readAppLogs`, `readAutoRun`, `readEvents`, `readExtraPrintRecords`, `readSettings`, `recordExtraPrint`, `recoverCameraBackend`, `reportRendererError`, `reserveCloudGallerySession`, `selfHealCheck`, `setAutoRun`, `stopCloudRemote`, `syncCloudNow`, `toggleFullscreen`, `uploadCloudGalleryNow`, `version`, `writeEvents`, and `writeSettings`.

The current Android `TabletActivity.Bridge` exposes a much smaller surface: `configure`, `status`, `activate`, `scanDevices`, `printerServices`, `openPrintSettings`, `printLastPhoto`, `probeUsbPtp`, `captureUsbPtp`, `capture`, `recordVideo`, `sync`, `setFrame`, `shareLastPhoto`, `openGallery`, `openUrl`, and `toggleFullscreen`.

Consequences:

- The Android bridge is missing most of the methods the Windows app calls, including shared settings/events persistence, dashboard asset selection, Cloud gallery/frames, license operations, logging and lifecycle callbacks.
- Some browser-standard features can remain web APIs; other methods need Android-native implementations or an explicit unsupported-capability result.
- Do not create no-op stubs that silently pretend to save settings, print, sync, or control a camera. Each method must either work, return a documented capability result, or reject with a clear message.
- The first safe integration slice should cover app startup, settings/events read/write, version/capability reporting, file/asset selection, and navigation. Camera, Cloud and print actions should be migrated in separate tested slices.

## Recommended implementation architecture

1. **Shared web application:** Windows `src/index.html`, CSS, `app.js`, and its imported frontend modules become the single source of truth for navigation, settings, session state, frames, filters, result and operator flow.
2. **Platform adapter:** add a narrow `KacaPlatform` contract. Windows binds it to the desktop camera/backend/printing APIs; Android binds it to the `AndroidBooth` JavaScript bridge and native Android services.
3. **Shared state contract:** settings and session state must use the same schema and defaults. Platform-specific storage can differ internally, but the app-facing API and serialized fields must match.
4. **Hardware capability reporting:** Android reports actual Camera2, USB PTP/UVC, printer and storage capabilities. The shared UI hides or disables unsupported capabilities with an explicit explanation; it must not imply full DSLR Live View, vendor control, or Windows print-driver parity.
5. **Parity tests:** compare the same navigation and session transitions on both platforms, and test every platform adapter independently.

## Implementation order

- Phase 1 (this audit): establish source baseline, root causes, native modules to preserve and branch isolation.
- Phase 2: add the shared platform contract and Android adapter without replacing Windows behavior.
- Phase 3: migrate Android packaging to include all required shared frontend assets and run shared `app.js` behind the Android adapter. Do not switch the entry script until all required app-facing APIs are implemented.
- Phase 4: migrate settings/session persistence and native camera/print/output actions.
- Phase 5: run automated JS/packaging/contract tests and build a debug APK.
- Phase 6: verify actual device flows before calling it parity-ready.

## Acceptance criteria

- No separate Android implementation of dashboard/session/settings business flow.
- Android packages every local asset referenced by the shared Windows HTML.
- The same settings fields and session state transitions are used on Windows and Android.
- Android hardware actions call native adapters; unavailable capabilities are disclosed honestly.
- Windows build 884 baseline, production and AR Beta remain unchanged.
- APK artifact is only shared after successful workflow completion and artifact verification.

## Immediate next engineering task

Implement Phase 2 first: inventory every desktop API consumed by Windows `src/app.js` and its imported modules, then map each call to either a platform-neutral web API or a Windows/Android adapter method. This compatibility inventory is required before enabling the shared `app.js` on Android; blindly copying it would produce runtime errors or misleading controls.


## Android multi-slot composition slice — 2027-01-01

The Android beta now has an initial native multi-slot composition path on `feature/android-parity-build884`:

- Each successful Android capture registers its original MediaStore URI with the active photo session.
- The session layout uses the Windows-compatible normalized slot fields `x`, `y`, `w`, `h`, and `photo_index`; duplicate slot references can reuse the same source photo.
- If no custom layout is available, Android generates a simple two-column layout from the session photo count.
- Native composition center-crops each selected source into its slot, overlays the uploaded transparent PNG frame over the complete canvas, and saves one final JPEG under `Pictures/KACA-ID/Results`.
- The session result UI receives the composed output; sharing and Android Print Framework actions use that final result.
- Retake removes the last source from the active composition list and deletes its latest composed output, while preserving the original RAW photo in the archive.
- CI now checks the JavaScript/native bridge and composition helpers before Gradle builds the APK.

**Limitations / validation still required:** this is an initial Android composition implementation, not full Build 884 parity. The current Android frame import is still a single local PNG, layout editing and per-slot arbitrary photo reassignment are not yet ported, and composition must be exercised on physical tablets with varied frame aspect ratios, 1–8 source photos, duplicate `photo_index` layouts, retake, share and print. Android still uses `android-ui.js`; the shared Windows `src/app.js` session flow has not yet replaced it. Do not describe the APK as parity-complete until device tests and the shared-flow migration are complete.

## CI verification — 2027-01-01

- Android workflow run: [#53092306559](https://github.com/injulyh-maker/KACA.ID/actions/runs/53092306559)
- Result: success; all asset checks, responsive/native static checks, Gradle debug APK build, and artifact upload steps completed.
- Artifact: `KACA-ID-Android-Tablet-0.9.93-beta-APK` (1,261,913 bytes; temporary test artifact, 30-day retention).
- This validates packaging and compilation only. It does **not** establish Windows UI/feature parity or physical camera/printer compatibility.
- The APK still loads `android-ui.js`, not Windows `src/app.js`. Shared app logic must remain blocked until the Android adapter implements the required platform contract.


## Implementation update — 2027-01-01

The native `TabletActivity.Bridge` already includes durable `readSettings/writeSettings/readEvents/writeEvents` methods backed by Android SharedPreferences. The earlier audit's "missing" label for those four methods was too broad: the methods exist, but the Android UI still consumes its legacy settings path and does not yet run the shared Windows renderer.

A new `android-platform-adapter.js` now provides a promise-based `window.kaca` facade for the subset that is genuinely supported. It is packaged ahead of `android-ui.js`; CI verifies syntax and load order. This is adapter groundwork, not a claim of Windows UI or session parity. Full renderer activation remains blocked pending the rest of the preload API and device-level flow verification.


## Android session-flow implementation update — 2027-01-01

- Added a configurable photo count (1, 2, 3, 4, 5, 6, or 8) to Android Session Settings.
- PHOTO capture now continues through sequential shots, shows progress after each saved image, and allows the operator to end the session early.
- The final result screen displays the images captured in the current WebView session and exposes Android share/print actions for the latest native result.
- Each shot is still a separately saved native photo with the currently selected full-image PNG overlay. This is **not yet** equivalent to Windows frame-slot composition, per-slot retake, filter/text editing, or multi-photo print layout. Those remain explicit parity gaps.
- android-ui.js was parsed with the JavaScript engine after the changes; syntax validation passed. Physical-device camera flow and a new APK build are still pending.

- CI guard updated to recognize the new `preserveSession` capture signature and assert the sequential multi-photo flow before building the APK.

- Added per-shot and final-shot retake controls. The native bridge removes only the latest composed result MediaStore item before a replacement capture; original camera files remain intact. CI now asserts the native cleanup and retake controls. JavaScript syntax validation passed; physical tablet validation remains required.
