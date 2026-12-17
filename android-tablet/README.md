# KACA.ID Android Tablet — versi beta, bukan port Electron 1:1

Android tidak bisa menjalankan `camera_server.py` Windows, Canon EDSDK, printer desktop, atau Electron.
Maka proyek ini adalah aplikasi Android **native beta** terpisah yang mendukung:

- aktivasi melalui HTTPS `https://kacastudio.id`, memakai akun terverifikasi dan satu lisensi untuk satu tablet;
- verifikasi Ed25519 lisensi yang mengikat device ID dan masa kedaluwarsa tanpa internet;
- pengambilan foto menggunakan CameraX; pada kamera yang kompatibel, foto dan klip Live Photo MP4 2,2 detik direkam dalam satu sesi kamera;
- fallback foto biasa jika perangkat/kamera tidak mendukung capture foto+video bersamaan, dengan status yang ditampilkan secara eksplisit;
- penambahan satu overlay frame PNG yang dipilih pelanggan, penyimpanan asli dan hasil JPG di Pictures/KACA-ID, serta antrean metadata sesi offline yang dikirim ke Cloud.

**Belum setara dengan Windows**: Live Photo WEBM, DSLR vendor SDK/Live View, frame-slot editor Windows, QR Drive dalam frame, QRIS, Fonnte, pencetakan otomatis tanpa dialog, video studio Windows, remote screen, dan sinkronisasi media lintas perangkat belum setara atau belum tersedia di beta ini. Tampilan kamera Android juga masih native dan berbeda dari UI Windows.

Build via GitHub Actions > `KACA.ID - Android Tablet APK (beta)` > Run workflow. File `app-debug.apk` hanya untuk pengujian privat, bukan installer rilis publik. Build publik membutuhkan penandatanganan release keystore, audit, serta pengujian pada tablet Android asli. 

Perangkat harus memiliki Android 13+ (API 33). Kamera Android bawaan menangani capture. Jangan menggunakan lisensi Windows yang sudah terikat pada perangkat lain.


## v0.9.92 beta — responsif & perangkat

- Menu Pengaturan Umum menggunakan kategori Kamera, Sesi, Printer, Suara, dan Cloud; halaman utama dapat di-scroll sendiri pada portrait dan landscape. Sidebar juga scroll independen.
- Android Print Framework menghasilkan dokumen PDF foto 4R (4x6 inci), 2R standar (2,5x3,5 inci), atau 2R Strip (2x6 inci), dengan pilihan Fit/Fill. Dialog Print Service Android memilih printer. Tidak ada jaminan printer fisik muncul atau menerima media khusus tanpa driver/Print Service yang kompatibel.
- Pemindaian perangkat memeriksa Android Camera2 internal/eksternal dan kamera USB UVC/PTP via USB OTG. DSLR PTP hanya terdeteksi: shutter jarak jauh, Live View, RAW, dan Canon EDSDK Windows **tidak otomatis didukung**.
- Countdown dan cekrek bisa disetel on/off dan custom audio lokal; pengenalan suara bahasa Indonesia bergantung TTS Android/WebView.
- Foto hasil dapat dibagikan dan dicetak melalui layanan Android; sesi lisensi offline dan sinkronisasi metadata Cloud tetap menggunakan implementasi lama.

**Batas kesetaraan:** belum tersedia pada Android: Canon/Nikon DSLR shutter/Live View terintegrasi, Google Drive media/QR dalam frame, Fonnte, sistem filter OpenCV lengkap, pencetakan otomatis tanpa dialog, dan remote-control desktop Windows. APK tidak boleh dinyatakan identik secara fungsional dengan Windows. Uji pada model Android, kamera, printer, dan Print Service yang ditargetkan wajib dilakukan sebelum rilis pelanggan.


## v0.9.93 beta - USB/PTP device interoperability

The Android USB Host path now detects the USB Still Image Class with BULK IN/OUT endpoints, requests permission, probes PTP GetDeviceInfo and InitiateCapture capability and, on devices accepting the standard operation, requests a capture, compares object handles and downloads a new JPEG. It never deletes files on the camera. The JPEG is saved to Originals and follows the existing photo frame/results and Cloud session metadata logic. A valid offline license is required to shoot. Capture Studio has a source selector (Android or DSLR USB/PTP), and the Device settings page has PTP probe/shutter test buttons. Connect with USB OTG and configure the camera for PTP mode and JPEG or RAW+JPEG.

Limitations: proprietary Canon/Nikon/Sony vendor operations, camera-specific Live View, manual ISO/shutter/aperture settings, RAW-only capture and MTP interfaces without PTP are not covered. Physical model+firmware tests are essential. USB device IDs may change when reconnected.

Printer detection lists USB Printer Class hardware alongside Android Print Services. Output still uses the Android PrintManager pathway for 4R, 2R standard or 2R strip. USB presence does not establish driver compatibility. For Wi-Fi/USB photo printers install a compatible Android vendor, IPP or Mopria Print Service and confirm the media size in the print dialog.

Do not publish as a 100% feature-parity release without testing the intended camera, printer and tablet. A successful CI build only confirms static checks and compilation.


## v0.9.94 beta — Cloud GIF archive compatibility

- Cloud Gallery archive uploader accepts app-private `file://` URIs for locally generated GIFs, while continuing to allow `content://` media and rejecting remote/unknown URI schemes.
- Added regression coverage for the generated-GIF URI path and corrected Cloud sync version reporting to read the installed package version.
- Event names are now carried into still-photo, USB/PTP capture and video metadata.
- Android Beta CI #128 compiled successfully. Its artifact label was found to be stale (0.9.93) despite the Gradle package version being 0.9.94-beta; the workflow now derives the artifact name from `app/build.gradle`. A fresh CI run must confirm the corrected artifact before distributing this beta.


## v0.9.95 beta — native CameraX Live Photo (device testing required)

- Android tablet PHOTO capture now opens a native CameraX screen instead of delegating the still image to a separate camera app.
- The same CameraX controller records a silent 2.2-second MP4 clip and captures the still image during the same camera session.
- The still photo continues through the existing KACA frame, text, filter and session pipeline. The MP4 URI is attached to the same session metadata as `live_video_uri`, so the existing Cloud Gallery ZIP writer can include `Live_Photos/Live_Photo_Frame.mp4`.
- The WebView preview is stopped before CameraX starts to avoid two camera owners competing for the same device.
- USB/PTP DSLR capture and standalone VIDEO mode remain separate flows. This beta does not yet certify front/back camera selection, camera compatibility, clip timing, memory behaviour, or Cloud playback on physical devices.
- Audio is intentionally disabled for this first Live Photo pass; microphone capture and video/audio sync are not claimed.
- A successful CI build verifies compilation and source contracts only. Test on each target tablet/camera before customer rollout.


## v0.9.96 beta — independent Cloud metadata and media queues

- Cloud session metadata sync now runs on the primary worker while Web Gallery preview/archive and video uploads run on a dedicated media worker.
- A slow ZIP or MP4 upload no longer occupies the metadata sync worker or blocks camera/PTP and session processing tasks queued on that worker.
- Gallery queue snapshots and mutations are synchronized so video arrivals, GIF completion, and upload acknowledgements can safely coexist.
- GIF generation remains on its own media worker. A session archive still waits for its GIF to finish because the current Cloud archive is one ZIP containing the optional GIF and Live Photo; preview-only upload is a follow-up task.


## v0.9.97 beta — early Cloud still preview

- Photo sessions now upload the framed still preview to Cloud Gallery as soon as the media worker processes the session, even while the GIF encoder is still running.
- The completed ZIP archive continues to wait for GIF completion so the archive remains complete; its preview is not uploaded a second time.
- The reservation and preview-upload state are persisted in the local gallery queue so an archive retry can reuse the same reservation and skip duplicate preview transfer. When Cloud returns a URL at preview time, it is stored immediately in the booth gallery-link list before the full archive finishes.
- Standalone VIDEO uploads remain on the media worker; metadata sync remains independent.


## v0.9.98 beta — QR sharing and result-screen shortcut

- Cloud Gallery QR sharing now saves a PNG copy under `Pictures/KACA-ID/QR` and shares the QR image together with its destination URL. If an app accepts only text, the URL remains included as the share text.
- Photo and collage result screens now expose a direct **QR & Link Web** action. It opens the existing Cloud Gallery link list; a link appears only after Cloud has returned a valid HTTPS gallery URL.
- The Android print workflow is unchanged: PrintManager still hands the job to the installed Android Print Service, and USB detection is not treated as proof of successful printing.
- This is an APK beta increment. Physical validation is still required for Cloud link reservation, QR scanning on other phones, printer driver/media sizing, and camera compatibility.


## v0.9.99 beta — negotiated printer paper layout

- Android PrintManager now reads the final media size selected by the installed Print Service in the system print dialog and sizes the generated PDF page to that negotiated paper.
- Photo fitting (Fit/Fill) is calculated against the final page dimensions, reducing incorrect scale/crop when a printer driver substitutes its supported paper size for the requested 2R/4R/strip hint.
- The app still cannot guarantee borderless output or physical print success; printer margins, supported sizes, color handling and actual paper feed remain controlled by the installed Print Service and must be checked on the target printer.
- Beta version incremented to 0.9.99. Physical printer certification remains pending.


## v0.9.100 beta — printer printable-area handling

- Android PrintManager now reads the negotiated minimum margins from the installed Print Service in addition to the final media size.
- The generated PDF keeps the full negotiated paper dimensions, but Fit/Fill photo placement is calculated inside the driver's printable rectangle. Fill cropping is clipped to that rectangle so content is not intentionally drawn into non-printable hardware margins.
- Printers that support borderless output can still report zero margins. Physical margins, scaling, color and paper feed remain driver/device-specific and require real printer testing.
- Beta version incremented to 0.9.100. This source change does not certify physical printer compatibility.


## v0.9.101 beta — Android print page-range correctness

- The one-page photo PDF adapter now checks the page ranges requested by Android Print Framework and returns an empty written-page list when page 1 was not requested, rather than writing an unrequested page.
- Added a source-contract regression check for the page-range behaviour.
- Beta version incremented to 0.9.101. This is a print-framework correctness fix; real paper size, margins, color and printer compatibility still require physical testing.


## v0.9.102 beta — version identity and parity foundation

- Android operator footer now reads the installed package version through the native bridge instead of displaying a stale hard-coded version string.
- Added a CI source-contract check to prevent the Android footer version from drifting away from the installed APK version.
- This is a parity-foundation correction only; it does not claim Windows feature parity or physical camera/printer certification.


## v0.9.103 beta — Windows theme asset parity

- Android packaging now includes the shared Windows Neo Blue theme stylesheet and UI motion script.
- The Android WebView body now enables the same Neo Blue theme class used by the Windows frontend.
- The Windows operator gallery script is excluded from Android HTML because it requires the Windows-only localhost backend and `window.kaca`; Android keeps its native Cloud gallery entry points.
- CI verifies the theme and motion assets are present and that the incompatible Windows gallery script is not referenced.


## v0.9.106 beta

- Added event-specific frame assignment. Each local event can select its own saved PNG frame or inherit the default frame.
- The selected event frame is activated before a new photo session and is used by the existing native photo-composition path.
- Removing a frame also clears event assignments that pointed to it, preventing stale references.
- CI validates assignment persistence, session activation and cleanup.
- Still outstanding: full Windows frame editor parity, multi-slot frame geometry, Cloud frame catalogue sync and hardware validation.

## v0.9.105 beta

- Added a persistent local Frame Library: operators can import multiple named transparent PNG frames, switch the active frame, and delete unused frames.
- Each frame is stored as its own app-private PNG asset; the selected frame is persisted and reused by the native photo composition pipeline after app restart.
- Existing single-frame installs remain visible as a legacy active frame until replaced or deleted.
- CI validates native persistence and the UI-to-native list/select/delete contract.
- This is an incremental Frame & Layout improvement, not full Windows frame-editor parity. Per-event frame ownership, frame slot geometry/layout templates, video-frame modes and Cloud frame catalog are still outstanding.

## v0.9.104 beta — bounded frame PNG rendering

- Android now reads frame PNG dimensions first and downsamples oversized frame assets to a maximum dimension of 2400 pixels before drawing the overlay.
- This reduces peak memory use when a customer imports a large-dimension transparent PNG, while preserving the stored original PNG and applying the frame over the processed photo.
- Added a CI source-contract check for bounded decoding and bitmap cleanup.
- Beta version incremented to 0.9.104. This is a stability improvement; it does not add the full Windows multi-slot frame editor or certify all frame aspect ratios on physical devices.


## v0.9.107 beta — activation diagnostics and settings scrolling

- Android license activation now reports which stage failed (Cloud login, booth activation/license issuance, offline signature validation, or booth credential persistence). The activation action is re-enabled on both success and failure so an operator can retry without leaving the screen.
- Clarified the cryptographic design: the Cloud signs the device-bound Ed25519 license; Android verifies the public signature and does not need to generate an AndroidKeyStore key pair for this flow.
- Android operator settings now use a single explicit vertical scroll owner, retain content height, and show a visible scrollbar track/thumb on supported WebView devices.
- CI validates the activation-stage feedback, retry state, and scroll contract. Physical-device verification is still required.


## v0.9.108 beta — all-menu scrolling and persistent activation errors

- Replaced the Android menu's nested main-panel scroll with document-level vertical scrolling. The same scroll surface now applies across every menu/page, including General Settings, Session, Appearance, Frames, Events, Devices, License, Cloud Control, and other long forms.
- Enabled the native WebView vertical scrollbar, disabled fading, and kept it inset so it can be seen and dragged on touch devices.
- License activation failure details now remain in the license status panel instead of appearing only as a temporary toast. The action button is re-enabled for retry.
- This build improves diagnostics; it does not claim to resolve a device-specific cryptographic/runtime error until the exact failure message is captured and verified.


## v0.9.109 beta — restore dashboard layout and isolate menu scrolling

- Restored the Android stylesheet baseline from v0.9.106 so dashboard sizing, camera card, gallery, and dashboard positioning return to the previously accepted layout.
- Applied the visible vertical scrollbar only to the active non-dashboard menu content pane. Every settings page/menu shares this scroll behavior; dashboard layout is deliberately excluded.
- Activation failures now include the full nested Java exception/cause chain (up to five levels) and the exact stage. This helps identify whether the Android KeyStore message originates in the app runtime, Cloud response, or a platform/provider layer.
- Repository Android Java sources do not call KeyPairGenerator or AndroidKeyStore; Cloud signs Ed25519 licenses server-side and the APK verifies them. No production VPS changes were made.
- CI checks the dashboard baseline, all-menu scrolling, and activation cause diagnostics. Device testing remains required.


## v0.9.110 beta — fix Android Ed25519 provider selection

- Root cause from the device screenshot: license verification constructs an Ed25519 public key from an X.509 public-key specification. Android's default provider selection can route this request to AndroidKeyStore, which rejects that key spec and throws the reported InvalidKeySpecException.
- Added Bouncy Castle bcprov-jdk18on and explicitly use its provider for both Ed25519 KeyFactory and Signature. This verifies the Cloud-issued public signature without generating or storing any AndroidKeyStore key pair.
- Kept the 0.9.106 dashboard CSS baseline restored; menu scrolling remains isolated to non-dashboard pages.
- APK requires build validation and a real-device license activation test. Windows Build #672 and production VPS are untouched.

## v0.9.111 beta — Android PHOTO session workflow

- Added the Windows-style session-photo gallery to the capture screen: slot thumbnails, active-slot highlighting, progress indicator, selectable slot replacement, finish, and cancel.
- After each paired photo capture, the session now advances to the next empty slot and opens review only when all configured slots are complete.
- The native CameraX flow starts the silent Live Photo MP4 recording and still-image capture from the same shutter action. This is already simultaneous in the CameraX activity; the separate Android activity is a platform UI limitation, not two separate user actions. DSLR/PTP remains a separate protocol and Live Photo is not claimed there.
- Full Windows transaction/frame/filter/result parity remains a staged port and needs device validation. Windows Build #672 and production VPS are untouched.


## v0.9.112 beta — capture screen syntax correction

- Fixed a missing closing brace around the Android capture renderer that caused the WebView UI syntax check to fail before Gradle could build the APK.
- Moved the session gallery decorator back to top-level scope so it can be reused safely by the capture screen.
- Version incremented to 0.9.112-beta. No Windows or production VPS changes.


## v0.9.113 beta — keep capture helpers inside Android UI module

- Removed an extra closing brace after the capture renderer. It prematurely closed the Android UI IIFE before the Frame & Layout and remaining page functions, causing the JavaScript parser to fail later in the file.
- Kept decorateCaptureSession and all page renderers in the same module scope.
- Version incremented to 0.9.113-beta. Windows Build #672 and production VPS untouched.


## v0.9.114 beta — fix unclosed capture template literal

- Fixed the actual JavaScript syntax failure in the Android capture renderer: the display('capture', ...) template literal was not terminated before the call's closing parenthesis.
- This caused the parser to continue consuming the Frame & Layout template and report a misleading syntax error at line 123.
- Version incremented to 0.9.114-beta. Windows Build #672 and production VPS remain untouched.


## v0.9.115 beta — fix onPhotoReady callback braces

- Fixed the missing closing brace around the active photo-session branch in window.kacaAndroid.onPhotoReady. The result-screen fallback now runs outside that branch and the callback/object literal closes correctly.
- This addresses the reported Node syntax error at line 350 (Unexpected token ';').
- Version incremented to 0.9.115-beta. Windows Build #672 and production VPS untouched.
