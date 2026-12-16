# Phase 4 — KACA Cloud integration (Android)

Status: implementation gate / API contract discovery. This document deliberately does not invent a media-upload or public-share endpoint.

## Verified Android baseline

- Android sessions can be queued locally and synchronized through the currently implemented `POST /api/agent/sync` request path.
- Session sync assigns a stable `operation_id` (`android-session:<session-id>`) and retains pending records unless the server acknowledges them.
- The current Android result screen explicitly states that Google Drive QR/Live Photo is not yet available on tablet.
- The Android session queue currently carries session metadata and a thumbnail; this is not equivalent to uploading the original, framed image, GIF, or Live Photo media.

## Phase 4 acceptance criteria

1. Reuse the production Cloud booth authentication and authorization rules. Never embed a shared server secret in the APK.
2. Discover and document the exact production API contract before implementing media upload: endpoint, HTTP method, authentication headers, request fields, response fields, size limits, MIME allow-list, and error semantics.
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
