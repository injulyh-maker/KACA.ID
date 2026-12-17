# Android parity matrix — beta audit

Branch: `android-parity-implementation`  
Audited against the Windows frontend in `src/app.js` and the Android adapter in `android-tablet/ui/android-ui.js`.  
Status: source-level audit only; this is not a hardware certification.

## Status legend

- **Implemented (Android-native):** a working Android-specific flow exists in source; still requires device validation.
- **Partial:** a limited Android equivalent exists, but behavior or coverage differs from Windows.
- **Not ported:** Android UI currently explains the limitation or routes to a placeholder; do not advertise as available.
- **Test required:** source exists, but real device / printer / camera validation is outstanding.

## Operator and customer workflows

| Windows area / workflow | Android beta status | Evidence / gap |
|---|---|---|
| Dashboard and theme | Partial — shared HTML, base CSS, Neo Blue theme and motion assets are packaged; dashboard behavior is Android-specific | Android dashboard uses native WebView camera preview and local gallery |
| License activation | Partial — Android device-bound license bridge exists | Cloud activation and offline validation need device/network testing |
| Event management | Implemented (Android-native), test required | Events are stored locally on the tablet; Windows event-scoped Cloud configuration is not equivalent |
| Multi-slot photo session | Implemented (Android-native), test required | Session recovery, retake-any-slot, per-slot crop and collage composition exist |
| Camera capture | Partial, test required | CameraX / Android capture path; USB PTP still capture exists, but DSLR vendor SDK and full Live View are not equivalent |
| Live Photo | Partial, test required | Paired short silent MP4 on supported CameraX devices; not Windows WebM/live pipeline parity |
| Frame & layout | Partial | Single imported transparent PNG and placement controls; full Windows multi-frame editor and frame catalog are not equivalent |
| Photo filters | Partial | A limited native set is available; Windows OpenCV live/filter suite is not ported |
| Photo text | Partial | Native text rendering supports bounded text/color/size; font selection and free positioning are not equivalent |
| Output and sharing | Partial | Local media, Cloud gallery links, and Android share path exist; full Windows QR-in-frame / Drive behavior is not equivalent |
| Printing | Partial, test required | Android Print Framework and paper-size choices exist; driver-specific Windows printing and unattended auto-print are not equivalent |
| Printer configuration | Partial, test required | Android print service integration; compatibility depends on installed Android print service and printer |
| General settings | Partial | Android-native settings for camera, session, printer, sound and Cloud; many Windows backend settings are not ported |
| Session settings | Partial | Photo/video mode, slot count, countdown, JPEG quality and video duration; Windows settings parity incomplete |
| Archive | Partial | Android MediaStore / local session archive and sync queue; Windows archive controls differ |
| Voucher / QRIS / payment | Not ported | Android menu route is a limitation placeholder; do not treat payment as supported |
| Fonnte / WhatsApp automation | Not ported | No Android-equivalent integration currently exposed |
| Remote screen / desktop operator services | Not ported | Windows backend-dependent features are not included in the Android shell |

## Guardrails for subsequent phases

1. Keep Windows Build #672 and the production VPS unchanged.
2. Keep Android work on `android-parity-implementation` and beta-only until device tests pass.
3. Never mark a camera, DSLR, printer, payment, or Cloud workflow complete from source inspection alone.
4. For every Android feature, require: UI control, native implementation, explicit capability/error reporting, persistence where appropriate, and a test path.
5. Increment the Android package version for changes that affect the APK. Documentation-only commits do not require a package version bump.
6. Prioritize full Frame & Layout workflow, output/QR parity, then camera/printer hardware coverage. Payment integrations should be a separate security and backend scope.

## Current verified build

- Version: `0.9.103-beta` (versionCode 103)
- CI run: [49782747290](https://github.com/injulyh-maker/KACA.ID/actions/runs/49782747290)
- CI result: success
- APK artifact: `KACA-ID-Android-Tablet-0.9.103-beta-APK`
- Artifact size: 4,021,382 bytes
- Hardware status: not certified; physical device tests remain required.
