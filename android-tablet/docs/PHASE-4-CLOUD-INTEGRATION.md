# Phase 4 — KACA Cloud integration (Android)

Status: initial Android Web Gallery adapter implemented; real booth/device validation and full media parity remain open.

## Verified Android baseline

- Android sessions can be queued locally and synchronized through the currently implemented `POST /api/agent/sync` request path.
- Session sync assigns a stable `operation_id` (`android-session:<session-id>`) and retains pending records unless the server acknowledges them.
- Android now calls the verified booth-authenticated Cloud Gallery preferences, reserve, preview and archive endpoints; Web storage remains opt-in and the booth's Drive preference is never silently changed.
- A successful completed photo archive upload stores the exact public URL returned by Cloud. Cloud Control exposes the saved URLs as QR codes and native share/copy actions.
- The archive includes originals and the framed still. Optional GIF and Live Photo MP4/WebM entries are supported by the ZIP writer only when completed URIs are supplied; the current Android producer does not yet generate or populate those fields.
- /api/agent/sync returns accepted_sessions as a count of valid session rows processed, not accepted operation IDs. Android removes a whole batch only when this count exactly matches the submitted batch size; partial or ambiguous batches remain queued.

## Phase 4 acceptance criteria

1. Reuse the production Cloud booth authentication and authorization rules. Never embed a shared server secret in the APK.
2. Reuse only the verified production Cloud Gallery contract: booth-authenticated preferences, reservation, and raw preview/archive/video uploads. Cloud currently accepts one ZIP archive per session, not separate records for each media kind.
3. Upload media as separate records with stable `media_id`, `session_id`, `kind`, MIME type, byte length, SHA-256, and creation time. Required kinds: `original`, `framed`, `text_render`, `gif`, `live_video`.
4. Use idempotency keys for every upload. A retry after timeout must not create duplicate cloud files or duplicate session records.
5. Keep local originals and pending upload records until the server confirms the exact media IDs and checksums. A partial acknowledgement must remove only acknowledged items.
6. Preserve the Windows retention policy: local device, Cloud, and optional Google Drive retention must be explicit settings. Do not silently upload to a personal Drive account.
7. Create/retrieve the share URL and QR only through the existing Cloud share mechanism. QR must not be shown as ready until the framed still and share record are confirmed available.
8. Live video and GIF must upload in the background and must never block the still-photo print queue.
9. Expose upload state per asset: `local`, `queued`, `uploading`, `uploaded`, `failed`. Retry transient failures with bounded backoff; surface permanent authorization/quota/validation failures to the operator.
10. Protect customer media: validate booth ownership server-side, use short-lived or revocable share tokens where supported, and never log credentials, tokens, or image payloads.

## Required server contract evidence before coding the Android adapter

- The production handler for `/api/agent/sync`, including its exact accepted-ID response.
- The Windows client implementation for media upload and share/QR generation.
- The server-side booth authentication middleware and storage quota enforcement.
- The public share-page contract and supported media types.
- Existing retention and deletion behavior.

## Device and regression test matrix

- Online upload of original + framed still; verify exact byte length and SHA-256 at the server.
- Offline capture, app restart, reconnect, and upload; verify one cloud object per media ID.
- Simulate timeout after server acceptance; retry and verify idempotency.
- Partial batch acknowledgement; verify only acknowledged local items are cleared.
- Expired/invalid booth credentials, quota exceeded, unsupported MIME, and oversized media.
- QR/share link opens the correct session and does not expose another booth's content.
- GIF and Live Photo upload in background while the still is immediately printable.
- Retention setting changes; verify local and cloud copies follow the selected policy.

## Release gate

A successful Android debug build or source validator is not proof of Cloud parity. Phase 4 is complete only after the server contract is confirmed, the Android adapter passes the matrix above, and the same session is visible through the existing KACA Cloud web workflow.


## Android adapter progress (2026-12-16)

- CloudGalleryUploader reserves a stable session ID, uploads the JPEG preview and a Windows-compatible ZIP archive, and streams the archive from disk.
- The ZIP writer can include optional GIF and Live Photo MP4/WebM assets at the exact paths recognized by the public gallery. These remain dormant until Android capture pipelines generate the files.
- MainActivity persists media upload jobs separately from metadata jobs. Jobs remain queued when Web storage is disabled or an upload fails.
- The bundled WebView Cloud Control screen now exposes a QR/link dialog backed by the native ZXing renderer, plus Android share-sheet and copy-link actions. The UI lists only URLs saved after a successful archive upload.
- The current app still has no Google Drive OAuth upload path or Live Photo producer. Android GIF generation and the initial system-camera VIDEO upload path are now implemented incrementally, but both still require Android build and physical-device/Cloud end-to-end validation.
- Static checks and a successful Gradle build have not yet been observed for the latest branch head; no physical booth/device end-to-end test has been performed.

### Android VIDEO upload (incremental, 2026-12-16)

- A completed Android system-camera video capture is now converted into a persistent media queue job with its MediaStore content URI and stable session ID.
- CloudGalleryUploader branches VIDEO jobs to the verified reservation flow with mode VIDEO and raw `kind=video` upload using `video/mp4`; the file is streamed from a temporary file and capped at 150 MiB.
- The upload runs through the existing background worker. Failed or Web-disabled uploads remain in the persistent queue; successful uploads save the exact Cloud-returned session URL for QR/share.
- This is the Android system-camera capture path, not an in-app encoder, video editing pipeline, or DSLR video/live-view implementation. The device camera app's actual MP4 output, permissions, upload behavior, and public gallery playback still require physical-device testing.

### Android multi-slot GIF producer (2026-12-16)

- Added a dependency-free Android GIF89a encoder using a fixed 3-3-2 RGB palette. It produces a looping animated GIF from 2–12 original photo URIs, scales frames to a maximum 480-pixel dimension, and uses 500 ms frame delays.
- The encoder runs on a dedicated single-thread media worker after the composed session is saved, isolated from the primary camera-processing and Cloud-sync worker. It does not run in the still-photo render/print callback. Queue-state updates are serialized back onto the primary worker.
- The session queue records `gif_status=pending`; the Cloud archive worker waits for GIF generation to finish. On success the internal GIF file URI is attached as `gif_uri`, which activates the already-implemented `Final_Results/GIF_Originals.gif` ZIP entry. On failure the queue marks the GIF failed and still allows the photo/archive upload to proceed without it.
- Pending GIF jobs are recovered after app restart from their stored original-photo URI list. The temporary output is renamed only after a complete GIF is written, preventing partial files from being uploaded.
- This GIF producer currently runs for the **multi-slot collage session** path. The separate “finish without collage” path and single-shot mode do not yet create an animated GIF. Live Photo production remains unimplemented.
- The encoder format was independently smoke-tested with a two-frame GIF decoder check (frame count, colors, and 500 ms timing). This does not replace Android compilation, physical-device performance testing, or Cloud upload/playback validation.
