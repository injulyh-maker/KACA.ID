# Phase 4 — Windows archive compatibility contract

Source: `backend/camera_server.py` on `main`, functions `create_local_session_archive`, `_write_local_session_info`, and `_sync_local_session_archive`.

## Canonical Windows session archive

A completed Windows PHOTO session is packaged as `KACA-ID-Hasil-Sesi.zip`, using ZIP_STORED (no compression) and preserving these relative paths:

- `Session_Info.json` — session manifest snapshot. The archive copy rewrites `local_archive_path` to the local folder basename.
- `Photos/Foto_XX_Original.jpg` — one Full-HD exported original JPEG per captured photo, with a two-digit sequence number.
- `Final_Results/Hasil_Frame.jpg` — framed final still.
- `Final_Results/Hasil_Frame_Dengan_QR.jpg` — QR-overlaid print output when generated. This is intentionally local-only in the Windows Google Drive path.
- `Final_Results/GIF_Originals.gif` — animated original-photo GIF when generated.
- `Final_Results/QR_Google_Drive.png` — QR image saved locally; deliberately excluded from Drive upload.
- `Live_Photos/Live_Photo_Frame.mp4` and/or `Live_Photos/Live_Photo_Frame.webm` — live output when available. WebM is a browser/local preview and is not uploaded by the Windows Drive helper; MP4 is the uploaded master.
- `Video_Results/` — video session deliverables, where present.

The ZIP is created only after the final local archive is ready and `Final_Results/Hasil_Frame.jpg` exists. The implementation copies each file into its stable subfolder before bundling. Windows Drive uploads individual eligible assets incrementally and excludes `QR_Google_Drive.png` and `Hasil_Frame_Dengan_QR.jpg`.

## Android compatibility implications

- The Cloud Web Gallery's `archive` kind is a ZIP, max 200 MiB. It is the closest existing Cloud asset to the Windows session bundle.
- Do not place customer media, credentials, or private tokens in logs. The ZIP may include session metadata, so treat it as private customer data.
- Keep QR image generation separate from the uploaded ZIP; the public Cloud page itself is driven by the reserved random-token URL and server-side media record.
- Android must not claim Windows media parity until its archive contains equivalent originals, framed still, and optional GIF/Live Photo assets that Android actually generated. It must not fabricate missing Windows-specific assets.
- Current Cloud gallery has only one ZIP/archive field per session. A later archive replacement replaces the previous archive; therefore Android should upload only after the archive is complete, or deliberately re-upload the completed archive when late assets become available.
- Since the existing server does not provide per-file asset IDs or checksums, local deletion must remain disabled until the exact uploaded archive and preview are confirmed and the product's retention policy permits deletion.

## Android uploader extension (2026-12-16)

The native uploader now accepts optional completed-media URIs on a queued session item:

- `gif_uri` is archived as `Final_Results/GIF_Originals.gif`.
- `live_video_uri` is archived as `Live_Photos/Live_Photo_Frame.mp4` or `.webm`, selected from the actual URI filename.
- Each optional asset is streamed into the ZIP and limited to 150 MiB; the complete archive remains subject to the Cloud 200 MiB limit.

This is an archive-consumer capability only. The current Android capture/session producer does not yet generate or populate these optional fields, so GIF and Live Photo must still be treated as unsupported on Android until their capture pipelines are implemented and tested. No placeholder media is generated.

## Validation gate

For an Android test session, compare ZIP entry names and file hashes against the Android source files. Confirm that the Cloud public page displays the framed still and exposes the expected downloadable archive. Verify retry behavior by uploading the same completed archive twice and confirming it replaces the session archive rather than creating a second gallery session.

### Multi-slot photo archive correction (2026-12-16)

- The native photo callback now passes both the original camera MediaStore URI and the framed-result MediaStore URI to the WebView session state.
- A composed multi-slot archive reads each original from the original URI and uses the composed framed image as `Final_Results/Hasil_Frame.jpg`; this avoids incorrectly archiving already-framed slot previews as the originals.
- When the collage is composed before metadata sync, its pending per-shot metadata rows are coalesced into the single composed-session row to avoid duplicate Cloud sessions. This only coalesces still-pending local rows; a session already synced before composition cannot be retroactively merged.
- The “finish without collage” path still retains the individual per-shot records and requires a later session-grouping enhancement for exact Windows parity.
