# Android adapter contract — Windows build 884

Date: 2027-01-01  
Baseline: Windows installer workflow #884, commit `2b6a66e5f32f0a7cfaab4373a8b69e58db3225b5`  
Branch: `feature/android-parity-build884`

## Decision

Do not replace `android-ui.js` with Windows `src/app.js` yet. Windows renderer calls the Electron preload contract (`window.kaca`), while Android currently exposes a different synchronous `window.AndroidBooth` JavaScript interface. A partial shim would make controls appear functional while silently losing settings, files, camera recovery, printing, Cloud operations, or payment behavior.

The Android APK build on this branch succeeds, but it intentionally retains the Android-specific application logic.

## Windows renderer contract inventory

The renderer uses these preload methods:

| Capability | Windows methods | Android status / required implementation |
|---|---|---|
| Settings and events | `readSettings`, `writeSettings`, `readEvents`, `writeEvents` | Missing. Implement durable schema-compatible storage and migration before sharing UI. |
| App and logs | `version`, `readAppLogs`, `openAppLogs`, `clearAppLogs`, `reportRendererError` | Missing. Add Android version/log implementation; report unsupported actions explicitly where no equivalent exists. |
| Fullscreen and keyboard | `toggleFullscreen`, `isFullscreen`, `onFullscreenChange`, `focusTextInput`, `openTouchKeyboard` | Fullscreen exists under a different bridge name. Add promise/event adapter and Android IME behavior. |
| Dashboard assets and storage | `chooseDashboardAssets`, `chooseStorageFolder` | Missing. Use Android document picker / scoped storage and preserve asset URI permissions. |
| Camera health and recovery | `cameraOsStatus`, `recoverCameraBackend`, `selfHealStatus`, `selfHealCheck`, `onSelfHealed`, `onSystemResume` | Windows backend-specific. Replace with Android CameraX/Camera2/USB lifecycle and safe resume notifications; never fake Windows backend health. |
| Printer | `listPrintFonts`, `openPrinterProperties`, `readExtraPrintRecords`, `recordExtraPrint` | Print services and print dialog exist, but fonts, printer properties and print analytics parity are missing. |
| Cloud and gallery | `cloudStatus`, `listCloudFrames`, `importCloudFrames`, `cloudGalleryPreferences`, `reserveCloudGallerySession`, `uploadCloudGalleryNow`, `cloudSaveGalleryPreferences`, `assertCloudLicense`, `activateCloudLicense`, `openCloudActivation`, `stopCloudRemote`, `syncCloudNow`, `cloudShareThumbnails`, `onCloudSettingsUpdated`, `onCloudDashboard` | Android currently has license activation and metadata sync only. Cloud frames, gallery preferences/media upload, remote control and matching events are not implemented. |
| Payments / external navigation | `openQrisCheckout`, `closeQrisCheckout`, `openExternal` | External URL exists. QRIS checkout lifecycle is missing; must use a safe Android Custom Tab/WebView flow and preserve payment callbacks. |

## Existing Android bridge

`TabletActivity.Bridge` currently exposes:

- License and status: `configure`, `status`, `activate`
- Hardware: `scanDevices`, `printerServices`, `openPrintSettings`, `printLastPhoto`, `probeUsbPtp`, `captureUsbPtp`
- Session: `capture`, `recordVideo`, `sync`, `setFrame`, `getFramePreview` (returns the locally persisted PNG as a data URL, or an empty string when no valid frame exists)
- Output and navigation: `shareLastPhoto`, `openGallery`, `openUrl`, `toggleFullscreen`

These methods are not drop-in equivalents for the Windows preload API. In particular, current Android `recordVideo` and camera capture are not equivalent to Windows multi-camera session/Live Photo processing; Android printing is mediated by Android Print Framework.

## Required adapter design

1. Define a platform-neutral `window.kaca` facade in a dedicated Android adapter file. Preserve method names and argument/return semantics only where a real implementation exists.
2. Persist settings/events with a versioned Android schema. Migrate the Android settings key deliberately; do not silently overwrite Windows-compatible settings with defaults.
3. Keep native hardware implementations behind adapter methods: CameraX/Camera2, USB PTP, MediaStore and Android Print Framework.
4. For unavailable features, expose explicit capability metadata and disable/hide the related UI with a clear explanation. Never return fake success or empty success-shaped data.
5. Implement event subscriptions with removable listeners and deterministic cleanup on Activity/WebView lifecycle changes.
6. Enable Windows `src/app.js` only after contract tests cover every method invoked on the shared UI and the complete session path is validated on physical devices.

## Acceptance gates before shared renderer activation

- Settings, events and app state survive force-stop/relaunch and Android process recreation.
- Dashboard, setup, capture, frame selection, filters, output, print and gallery flows have verified Android behavior.
- Camera resume/reconnect is session-safe; active capture is never interrupted by recovery.
- Print jobs use Android Print Framework and report queued/failed status honestly.
- Cloud operations are real end-to-end operations, not placeholder stubs.
- All shared renderer `window.kaca` calls are covered by adapter tests; no unimplemented method is silently swallowed.
- CI builds debug APK; then test on the actual tablet, camera/USB OTG combinations and installed print services.

## Current CI evidence

Android workflow run [#53092306559](https://github.com/injulyh-maker/KACA.ID/actions/runs/53092306559) completed successfully on 2027-01-01. Asset checks, Android static checks, Gradle debug build and artifact upload all passed. This is a compile/package result only, not feature parity certification.


## Implementation update — Android facade foundation

The current branch now contains `android-tablet/ui/android-platform-adapter.js`. It exposes a promise-based `window.kaca` facade only for native operations that are already implemented: durable settings/events storage, app version, fullscreen toggle, external navigation, and a capability declaration. The facade deliberately does not fabricate desktop camera, Live Photo, Windows printer, Cloud gallery, or remote-control behavior.

The Android packager now places this adapter before `android-ui.js` in the bundled HTML, and CI checks JavaScript syntax, bundle presence, and load order.

Important: this does **not** activate Windows `src/app.js`. The remaining Windows preload API surface and end-to-end session transitions still require implementation and device tests before switching renderers.
