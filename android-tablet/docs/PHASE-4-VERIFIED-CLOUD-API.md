# Phase 4 — Verified Cloud API contract

Status: source-verified contract discovery (implementation not yet complete).

Source inspected on the repository default branch `main`:
- `cloud_control/server.py`
- `cloud_control/web_gallery.py`
- Android client `android-tablet/app/src/main/java/id/kaca/tablet/MainActivity.java` on `android-parity-implementation`

## Booth authentication

Agent endpoints use the existing booth credential dependency and these headers:
- `X-Booth-Id: <booth_id>`
- `X-Booth-Key: <booth_key>`

The key is issued by `POST /api/booths/activate` after account login and license validation. Do not embed a shared API secret in the APK. The server checks active, unexpired license status and compares the stored credential hash.

## Existing session metadata sync

`POST /api/agent/sync` accepts JSON with `version`, `cameras`, `sessions`, and `remote_until`. It returns `ok`, `accepted_sessions`, `server_time`, and `commands`. It does **not** return `accepted_operation_ids` or `accepted_session_ids` in the inspected server handler. It upserts each valid session using booth ID + session ID. The Android client's optional acknowledgement-ID parsing therefore cannot be relied on; only its full-batch accepted-count fallback currently matches this server response.

The sync route accepts a base64 JPEG thumbnail only (maximum 140,000 bytes and JPEG signature). It does not upload original/framed photo bytes.

## Existing Web Gallery / public share contract

The actual media API is in `cloud_control/web_gallery.py`:

1. `GET /api/agent/gallery/preferences` — booth-authenticated; returns `ok`, `mode`, `share`. If no preference exists, server defaults are `mode=drive`, `share=drive`.
2. `POST /api/agent/gallery/preferences` — booth-authenticated JSON: `{ "booth_id": "<this booth>", "mode": "local|drive|web|both", "share": "drive|web" }`. The booth ID must match the authenticated booth. `share=web` requires `mode=web` or `both`.
3. `POST /api/agent/gallery/{session_id}/reserve?mode=PHOTO|VIDEO&event_name=...` — booth-authenticated; reserves the session's public link before media upload. Web storage must already be enabled. Returns `ok`, `booth_id`, `session_id`, `mode`, `event_name`, `created_at`, `expires_at`, `url`, `has_preview`, `has_archive`, `has_video`, and `bytes`.
4. `POST /api/agent/gallery/{session_id}/upload?kind=preview|archive|video&mode=PHOTO|VIDEO&event_name=...` — booth-authenticated; send raw file bytes as the HTTP request body (not JSON and not multipart). Supported MIME and limits:
   - `preview`: `image/jpeg`, max 20 MiB, JPEG signature required.
   - `archive`: `application/zip`, max 200 MiB, ZIP signature required.
   - `video`: `video/mp4`, max 150 MiB, MP4 `ftyp` signature required.
   All files must be at least 32 bytes. Booth Web quota is 2 GiB. The server streams to a temporary file then atomically replaces the session/kind file. Re-uploading the same session/kind replaces that asset; there is no separate media-ID/idempotency-key field.
5. Public session URL is returned in `url` from reserve/upload. Public routes include `GET /api/public/session/{token}/state`, `/items`, `/assets/{index}`, and `/media`; browser page is `/session/{token}`. The random URL token is a bearer secret. Do not log or expose it outside the intended QR/share flow.

## Important product constraints

- Gallery upload is **opt-in Web storage**. The default `drive/drive` preference will reject Web upload until the booth owner changes storage preferences.
- Current Cloud Gallery supports only three upload kinds: JPEG preview, ZIP archive, MP4 video. It has no separate raw-original, framed-JPEG, GIF, or WebM upload kinds.
- The current public gallery builds its result view from the uploaded archive/preview/video. The archive must be prepared to contain the supported session assets; inspect the Windows archive builder before defining its exact contents.
- Existing Windows Google Drive upload is a separate path (`backend/google_drive.py`) and must not be silently replaced by Web Gallery or pointed at a personal Drive account.
- Do not label Android QR/Cloud parity complete merely because a reserve URL exists. Verify the matching session is visible and the public page serves the uploaded media.

## Next implementation steps

1. Inspect the Windows session ZIP/archive builder and determine the canonical archive contents and file naming.
2. Add explicit Android Web Gallery preference UI or read-only handling that respects the owner-configured Cloud preference; never silently switch storage mode.
3. Implement a durable Android upload queue for preview + archive (and MP4 only for VIDEO), using the exact booth headers and raw-body requests above.
4. Reserve before upload, preserve local media until upload confirmation, and retry safely. Because the server has no idempotency key, use the stable session ID + asset kind as the replacement identity and do not generate new session IDs on retry.
5. Show the returned public URL/QR only after the expected required assets are confirmed. Keep large video upload in background.
6. Add automated contract tests and run the Android build; hardware/network validation remains a separate release gate.

## Verified limitations

The current Cloud server has no acknowledgement-ID fields for session sync and no dedicated upload endpoint for standalone original/framed/GIF/WEBM files. Any implementation requiring those semantics needs a server contract change first; do not invent routes or response fields in Android.


## Android adapter progress (2026-12-16)

Implemented on `android-parity-implementation`:
- Native `CloudGalleryUploader` calls the booth-authenticated preference, reserve, preview upload, and archive upload routes described above.
- Preview and ZIP are streamed from temporary files to avoid buffering a large ZIP in memory.
- Single-photo sessions retain the original MediaStore URI and framed-result URI in a separate durable Gallery queue.
- Multi-slot collage sessions retain each source photo URI and the framed collage URI; the ZIP uses the Windows-recognized `Photos/Foto_XX_Original.jpg` and `Final_Results/Hasil_Frame.jpg` entries.
- Metadata acknowledgements move items from the metadata queue to the separate Gallery queue. Media remains pending if Web storage is not enabled or an upload fails; retrying uses the same session ID. The owner must enable Web or Both storage in Cloud preferences; Android does not silently change a Drive preference.
- On successful archive upload, Android stores the returned public session URL in app preferences.

Not implemented/verified yet:
- In-app QR rendering and a customer-facing share/QR screen.
- MP4 video-session upload, GIF, standalone Live Photo WebM, and Windows Google Drive OAuth upload.
- End-to-end Cloud upload test against a real activated booth and public result page.
- Physical Android device tests, APK compilation for the latest commit, and final security review.

The previous CI run for commit `62c8826` failed at the source validator because the status label had changed; the source label was restored. That run did not reach Gradle compilation. Subsequent GitHub API commits have not yet produced a new Actions run, so latest-code compilation remains unverified.
