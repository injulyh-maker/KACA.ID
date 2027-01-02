# Android parity gap register — Windows Build 884

Branch: `feature/android-parity-build884`

## Verified architecture

- The Android build copies the Windows `src/index.html`, shared stylesheets, linked scripts, and eligible bundled assets into the WebView asset directory.
- `android-tablet/tools/prepare_windows_ui.py` deliberately replaces the Windows `app.js` entry with `android-platform-adapter.js` and `android-ui.js`.
- Therefore the Android APK currently shares much of the visual shell and assets, but **does not execute the Windows application flow**. Visual resemblance is not functional parity.
- The Android platform facade currently exposes settings/events persistence, fullscreen, external navigation, and a limited capability declaration. It does not yet implement the complete `window.kaca` contract consumed by Windows `src/app.js`.

## Session-flow comparison

| Stage / behavior | Windows Build 884 | Android branch | Parity |
|---|---|---|---|
| Transaction selection (Voucher / QRIS) | Part of the customer session flow | Capture starts directly | Missing |
| Frame selection and preview | Dedicated slide with frame list, preview and continue action | Admin Frame & Layout editor; no matching customer selection slide | Missing |
| Capture workspace | Shared capture page with session flow header, five-step progress, shot gallery, controls and selection | Separate Android capture page; photo-by-photo confirmation screens | Partial / different flow |
| Photo selection / slot mapping | Customer can select shots to fill frame slots | Uses configured slot source indexes; no equivalent customer picker | Missing |
| Filter review | Framed canvas preview, photo picker, filter choices and text tools | Six basic filters on last-photo preview; no framed canvas/photo picker/text tools | Missing |
| Final result | Result countdown, QR/share/output pipeline and session controls | Local composed image, share and Android print actions | Partial |
| Retake | Integrated capture and result flow | Native last-photo discard and recapture | Partial |
| Camera resume | Windows camera recovery and multi-camera support | WebView visibility + Activity resume recovery; tablet camera/PTP only | Platform-specific / partial |

### Latest implementation note — customer session stage indicator

- Added the five-stage customer photo-session indicator matching the Windows Build 884 labels and order: Transaksi, Pilih Frame, Foto, Filter, Hasil.
- The active stage is highlighted and completed stages are marked separately. The indicator appears on the customer frame confirmation, capture, filter review, composition progress, and final result screens.
- On Android, the transaction stage is only considered passed when both payment methods are explicitly disabled for a free booth. This visual indicator does not implement Voucher/QRIS and must not be interpreted as payment parity.
- The indicator is responsive for narrow phone/tablet widths. Physical-device layout validation remains pending.

### Latest implementation note — payment bypass prevention

- Android does not yet implement the Windows Voucher validation or QRIS checkout/status-verification contract.
- The customer frame confirmation step now blocks entry into photo capture whenever Voucher or QRIS is enabled in booth settings. It explains that Android checkout is unavailable instead of silently starting a paid session without payment verification.
- A genuinely free/no-payment booth can still start a session when both payment methods are explicitly disabled in settings.
- This is a safety guard, not payment parity. The next required implementation is a real Android transaction adapter backed by the same voucher and QRIS server endpoints and verified payment callbacks used by Windows.

### Latest implementation note — slot mapping validation

- Customer slot-to-photo mapping is now bounded on both sides: the WebView clamps each selected photo index to the captured-photo range, and the native composer independently rejects missing, negative, or out-of-range indexes before decoding bitmaps.
- Native composition also rejects malformed slot objects, more than 32 slots, and non-finite or non-positive slot geometry. This prevents an invalid customer mapping from reaching bitmap array access and crashing the composition worker.
- This is input validation only; it does not add the missing Windows canvas/text editor or prove runtime parity. Physical-device validation is still required.

### Latest implementation note — customer frame confirmation

- Android now reads the persisted booth PNG through `AndroidBooth.getFramePreview()` and reloads it in the admin Frame & Layout editor after app restart.
- Starting PHOTO from the dashboard now opens a customer-facing **Pilih Frame Foto** confirmation page before capture. It displays the actual active booth frame, or explicitly shows **Tanpa Frame** when no valid PNG is saved.
- This is a selectable local customer frame catalog (up to 12 PNG frames, with preview and a no-frame choice), backed by `listCustomerFrames()`, `getCustomerFramePreview()`, `selectCustomerFrame()` and `clearCustomerFrame()`. It is not yet equivalent to the full Windows Frame Studio catalog/metadata contract; advanced frame categories, cloud synchronization and exact Windows selection behavior remain open.
- During filter review, customers can now assign any captured photo to each configured frame slot, including reusing the same photo in multiple slots. The selected mapping is passed to the native composition call. This covers slot-to-photo assignment, but does not yet implement Windows' full framed canvas/text tools.
- The next capture step begins the Android photo session only after the customer presses **LANJUT KE FOTO**. Transaction/Voucher/QRIS is still not implemented in the Android photo flow; no simulated payment option was added.
- Changes are committed on `feature/android-parity-build884`; no production deployment or AR branch changes.

## Known Android-native boundaries

The following Windows functions cannot be declared complete by copying the Windows UI. Each requires a real Android implementation and device test:

- DSLR/mirrorless live view and vendor-specific capture SDK support.
- Windows Live Photo / WebM pipeline parity.
- Cloud gallery upload, QR publishing, and remote booth control.
- Windows printer-driver behavior; Android Print Framework / USB printing is a separate backend.
- Windows camera multi-device switching and DSLR live preview.

## APK size investigation

The Android Gradle module is a small native WebView shell with two AndroidX dependencies. The web bundle is generated from `src/` plus Android UI files and selected assets. A small APK is not, by itself, proof of missing assets; verify the actual APK file size, generated WebView asset directory size, and asset exclusions in `prepare_windows_ui.py`. The current packaging script intentionally excludes MP4, WebM, JPG, JPEG and GIF files from `src/assets`, and it does not package the Windows Python camera backend.

## Safe implementation order

1. Keep the Android native adapter and Android UI isolated; do not load Windows `app.js` until the full API contract is implemented and checked.
2. Port the customer flow state machine in the same order as Windows: transaction → frame → capture → filter/review → result.
3. Implement a frame catalog and customer frame-selection slide using Android-local frame assets and the same frame metadata format as Windows.
4. Match capture gallery, selection controls, duplicate slot mapping, retake and filter-review behavior.
5. Connect Android-native composition, share, QR/cloud and printing only where real implementations exist; show an explicit unavailable state otherwise.
6. Add automated parity checks for required stage IDs, transitions and capability gates, then build and test on a physical tablet.

## Guardrails

- Do not claim Windows parity based only on a successful APK build.
- Do not replace the Windows `app.js` entry with an incomplete adapter.
- Do not fake unsupported camera, Live Photo, cloud or printer functions.
- Keep all work on `feature/android-parity-build884`; do not merge to `main` or deploy to production as part of this work.


### Latest implementation note — Android frame text overlay

- Added customer text controls to Android filter review: up to 100 characters, sans/serif/mono/italic font, color, size and top/center/bottom placement.
- Text settings are sent with the frame-slot layout to the native Android composer. Android Canvas renders the text into the final JPEG after the saved frame PNG, so it is part of the exported and printed image.
- This is a functional subset of Windows Build 884 text tools; drag-to-position, imported/custom font catalogue and exact canvas preview parity are still missing. Physical-device font metrics and print-size validation remain pending.
- Changes are isolated on `feature/android-parity-build884`; no APK build or device test is claimed.


### Text editor positioning refinement

- Added direct touch/mouse drag positioning on the text preview, with keyboard arrow-key adjustment for accessibility.
- Horizontal placement is preserved as a normalized canvas coordinate and passed to native composition; vertical placement maps to top/center/bottom anchors supported by the current Android compositor.
- Exact free-form vertical baseline dragging and pixel-identical preview-to-print typography are still follow-up work.


### Preview-to-JPEG text calibration

- Matched preview text scaling to the native compositor's `fontSize × outputWidth / 1000` rule, using the preview canvas width as the corresponding display scale.
- Native text baseline is now vertically centered around the selected preview anchor using Android font metrics, rather than treating the anchor as a raw baseline.
- Text is constrained horizontally and vertically to the final image bounds to reduce clipping near edges.
- This improves coordinate/scale consistency; device-specific font rasterization and print validation are still required.


### APK size and packaging audit (Build #388)

- GitHub Actions run #388 completed successfully for commit `d9d0e5f9362285fa260a6e6823ea4a122eee85db`.
- Debug APK artifact size reported by GitHub: 1,332,973 bytes (about 1.27 MiB); artifact is a test-only build, not a production release.
- The Windows frontend source contains `src/app.js` at 513,957 bytes. The Android packaging script deliberately excludes it and loads `android-ui.js` instead because the Android native adapter does not yet implement the complete `window.kaca` API contract. Enabling the Windows script now would risk calling unsupported desktop features.
- Windows `src/style.css` (245,998 bytes), `src/neo-blue.css` (101,719 bytes), and the linked guide/gallery/motion assets are packaged through the WebView preparation step.
- The packaging script excludes sample photos, GIFs, video files, and dashboard background media; it copies only top-level files from `src/assets`.
- The APK size gap is therefore not evidence that the full Windows runtime is present on Android. Windows Python/OpenCV and desktop hardware runtimes are not packaged in this WebView APK. Native Android equivalents and full session-flow parity remain separate work.
- Do not resolve the size gap by blindly copying `src/app.js` or large Windows runtime binaries. First complete and verify the Android bridge contract, then package only Android-compatible assets and dependencies.



### Arsip foto/video dan cetak langsung — 2 Januari 2027

- Android kini membaca arsip foto asli, hasil frame, dan video dari folder aplikasi KACA.ID di MediaStore; menampilkan thumbnail, tanggal, dan ukuran file.
- Video dapat diputar melalui aplikasi Android yang menangani video. Foto dan video dapat dibagikan dengan validasi URI, jenis media, dan folder arsip.
- Foto di arsip sekarang memiliki aksi **Cetak Foto**. Bridge native hanya menerima foto MediaStore di bawah `Pictures/KACA-ID/`, memeriksa ukuran gambar, lalu meneruskan ke Android Print Framework dengan ukuran 4R, 2R, atau 2R Strip dan mode fit/fill.
- Build #428, #429, #430 dan pemeriksaan #431 berhasil. Build #430 menghasilkan artifact APK beta sebesar 1.341.434 byte; artifact berlaku sampai 1 Februari 2027. Ini adalah APK uji beta, bukan bukti parity penuh atau sertifikasi printer.
- Batas parity yang masih terbuka setelah audit terhadap galeri Windows: Windows operator gallery dapat memutar Live Photo WebM dan menyediakan unduhan ZIP sesi; Android archive saat ini belum mengarsipkan/menampilkan Live Photo WebM, GIF, atau membuat unduhan ZIP sesi. Sinkronisasi cloud/QR juga belum dinyatakan selesai.
- Print Service Android berbeda dari driver printer Windows. Pengujian printer fisik, margin tanpa border, jumlah salinan, custom paper, dan model USB masih diperlukan.
- Semua perubahan tetap di `feature/android-parity-build884`; tidak ada perubahan pada `main`, VPS produksi, atau branch AR Beta.

### Penyesuaian kerangka visual sesi pelanggan — 2 Januari 2027

- Android customer frame, capture, review/filter, composition, dan result screens sekarang memakai shell sesi foto Windows yang sama: `photo-session-mode`, `#content.photo-session-content`, `.photo-flow-head`, `.photo-flow-steps`, dan `.flow-step`. Tujuannya agar aturan layout dan tema Windows Build 884 yang sudah dibundel menjadi sumber styling, bukan membuat indikator tahap Android versi sendiri.
- Header sesi dan tombol keluar sekarang berada di dalam shell customer-session; halaman sesi menyembunyikan sidebar/header operator sebagaimana mode sesi foto Windows.
- Workspace capture Android sekarang memiliki panel kamera dan panel SESSION PHOTOS terpisah, indikator jumlah/progres, thumbnail foto yang telah diambil, dan RETAKE. Setelah satu foto berhasil, Android kembali ke workspace capture yang sama sampai jumlah foto sesi terpenuhi, bukan berpindah ke halaman konfirmasi terpisah untuk setiap foto.
- Perubahan ini memperbaiki struktur dan alur tampilan yang sebelumnya berbeda. Ini **belum** berarti identik 100%: tahap transaksi Voucher/QRIS belum tersedia di Android, frame selector Android masih memakai katalog lokal yang lebih sederhana daripada Frame Studio Windows, filter/editor masih subset Android, dan komposisi/hasil masih memakai kontrol native Android.
- Build CI hanya memvalidasi sintaks dan paket. Perbandingan visual akhir tetap perlu dilakukan pada browser/WebView dengan resolusi ponsel dan tablet, termasuk tema Modern, dan pengujian perangkat fisik.

### Penyelarasan layout tahap sesi foto — lanjutan 2 Januari 2027

- Root konten Android kini membawa `data-flow-step` yang sama dengan Windows (Frame=2, Foto=3, Filter=4, Hasil=5), sehingga selector tahap pada stylesheet Windows dapat diterapkan secara konsisten.
- Pemilih frame Android diberi struktur/kelas `flow-frame-panel`, `flow-frame-grid`, dan `flow-frame-choice` agar mengikuti layout Frame Studio Windows, dengan preview gambar lokal tetap dipakai.
- Tahap Filter dan Hasil memakai kelas komponen Windows `filter-review-panel`, `filter-preview-frame`, `filter-picker-grid`, `result-card-final`, dan `result-preview-stage`; aturan responsif Android memastikan preview tetap satu kolom pada layar kecil.
- Mode sesi Android menyembunyikan sidebar/header operator dan menggunakan lebar serta padding halaman khusus sesi, sesuai shell Windows. Indikator tahap mengikuti perilaku Windows yang menyembunyikan bar tahap pada layar pelanggan.
- Perbaikan alur pembayaran: jika Voucher atau QRIS aktif tetapi checkout Android belum tersedia, sesi ditolak sebelum halaman pilih frame dibuka. Sesi gratis hanya tersedia ketika kedua metode pembayaran dinonaktifkan.
- Pemeriksaan statis workflow untuk UI retake kembali lolos pada Build #443. APK Build #443 masih dalam proses build ketika catatan ini ditulis; Build #444 juga sedang berjalan untuk perubahan styling tahap hasil. Belum ada validasi visual pada perangkat fisik.


### Latest implementation note — customer flow UI parity pass (2027-01-02)

- Build #447 completed successfully for commit `bc6909b`; the APK artifact was produced (1,344,491 bytes). This confirms packaging and the static Android layout checks only, not visual or functional parity on a physical device.
- The customer frame stage now lays out the available local frame catalog beside a dedicated selected-frame preview, with the continue action inside the preview area. The mirror-camera SVG is included by the existing asset-copy step, which copies non-photo assets from `src/assets` into the WebView bundle.
- The camera stage has a persisted mirror-preview toggle and a two-area capture / SESSION PHOTOS layout. Android camera resume and USB/PTP remain platform-specific and are not equivalent to Windows multi-camera live view.
- Filter review was restructured into a Windows-style preview column and a separate controls column. The preview includes the selected source-photo picker; the controls retain filter choices, per-slot photo mapping, text overlay editing, and apply/skip actions. Phone layouts collapse to one column.
- The final Android result remains a local composition / share / Android Print Framework screen. Windows QR publishing, cloud gallery, Live Photo/WebM and full output pipeline are not yet implemented in Android.
- Remaining verification: inspect the new GitHub Actions run, install the artifact on a physical Android tablet, compare screenshots at matching aspect ratio/resolution against Windows Build 884, and test each button transition. Do not claim pixel-identical parity until those checks pass.
### Result workspace verification — 2 Januari 2027

- Build #452 (`80b7ab4`) completed successfully. The Android responsive-layout check and APK packaging step both passed; artifact `KACA-ID-Android-Tablet-0.9.93-beta-APK` is 1,346,774 bytes and expires 1 Februari 2027.
- The result screen's action row remains wired to the Android bridge: new session, retake last photo, retry composition, share result, dashboard, and print 4R / 2R / 2R Strip. Print requests are routed to Android Print Framework, not the Windows printer driver.
- The native composition path writes result JPEGs to MediaStore under `Pictures/KACA-ID/Results`; original USB/PTP JPEGs use `Pictures/KACA-ID/Originals`. The result UI is therefore accurately describing Android local storage, not cloud/QR availability.
- A follow-up UI polish removes the generic panel eyebrow, heading, and duplicate notice when the dedicated result workspace is assembled. This keeps one clear result header and avoids repeating the same storage status.
- CI success does not prove that every action works on all Android devices. Physical testing is still required for share chooser, retake lifecycle, print-service discovery, printer margins, and final image output. Visual parity against Windows Build 884 also remains pending.
### Retake sequencing hardening — 2 Januari 2027

- A race was identified in the retake path: JavaScript requested native deletion of the last composed/intermediate result, but immediately reopened capture before the Android UI-thread deletion had acknowledged completion.
- The bridge now sends an explicit `onLastPhotoDiscarded` acknowledgement. The WebView removes the final source from its in-memory session and re-enters capture only after native cleanup succeeds; repeated retake taps are ignored while cleanup is pending.
- On native cleanup failure, the photo list is retained and the user receives an error instead of silently advancing to a new capture.
- This change is awaiting CI compilation and Android device validation. It does not change the Windows Build 884 branch or production deployment.

### CI verification — Build #470 (2 Januari 2027)

- Commit `50b6f4359f391bc6cdebe4239a8df9d02eddfcf2` completed the Android beta workflow successfully.
- Packaging, WebView asset checks, renderer/native API audit, responsive-layout checks, Gradle compilation and APK artifact upload all passed.
- Test-only APK artifact: `KACA-ID-Android-Tablet-0.9.93-beta-APK`, uploaded as artifact ID `18475162125` (1,346,685 bytes; 30-day retention).
- This is a CI build, not a signed production release. CI does not validate runtime camera behavior, screenshot-level Windows parity, USB/DSLR compatibility, or printer output on a physical device.
- The earlier customer-frame note above was corrected: Android already has a selectable local PNG catalog; its remaining gap is feature/metadata parity with Windows Frame Studio, not absence of a customer frame list.
