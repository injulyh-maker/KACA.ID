# KACA Cloud AR API contract — beta

This contract describes the beta backend implemented in `cloud_control/ar_cloud.py`
and consumed by the GitHub Pages WebAR client. It is a beta interface, not a
production deployment statement.

## Storage isolation

AR files are stored below `KACA_CLOUD_DATA_DIR/ar-assets/{ar_id}/`, separately
from `gallery-media`, booth photos, session archives, frames, and all Google
Drive workflows. The AR API does not modify the legacy gallery module or its
quota accounting.

## Booth-authenticated write routes

Every write request uses the existing booth headers:

- `X-Booth-Id`
- `X-Booth-Key`

Routes:

- `POST /api/agent/ar/v1/drafts`
  - JSON body: `{"target_aspect_ratio": 1.7777778}`
  - Returns an opaque `ar_id` and `draft` status.
- `PUT /api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg`
- `PUT /api/agent/ar/v1/drafts/{ar_id}/assets/target.mind`
- `PUT /api/agent/ar/v1/drafts/{ar_id}/assets/live-photo.webm` (Windows)
- `PUT /api/agent/ar/v1/drafts/{ar_id}/assets/live-photo.mp4` (Android)
- `POST /api/agent/ar/v1/drafts/{ar_id}/publish`
- `DELETE /api/agent/ar/v1/drafts/{ar_id}` (drafts only)

The beta publish operation requires all three assets. Each upload is streamed
to a temporary file, size-limited, hashed with SHA-256, and atomically renamed.
Publish rechecks file sizes and SHA-256 digests before changing status to
`published`. The opaque ID is not an authorization credential; booth ownership
is checked for every write.

Current Cloud per-file limits: JPEG 20 MiB, MindAR target 50 MiB, WebM/MP4 150 MiB. The Windows beta client intentionally caps its compiled MindAR payload at 24 MiB to limit Electron IPC memory use.

## Public read routes

- `GET /api/ar/v1/{ar_id}/manifest`
- `GET|HEAD /api/ar/v1/{ar_id}/assets/target.jpg`
- `GET|HEAD /api/ar/v1/{ar_id}/assets/target.mind`
- `GET|HEAD /api/ar/v1/{ar_id}/assets/live-photo.webm` or `live-photo.mp4`
- `OPTIONS /api/ar/v1/{ar_id}/assets/{asset_name}`

The manifest matches the current WebAR client:

```json
{
  "schema": "kaca-ar-manifest/v2",
  "ar_id": "opaque-public-id",
  "target_aspect_ratio": 1.7777778,
  "playback": { "loop": true, "muted": true }
}
```

Only published assets are readable. Unpublished, revoked, or unknown IDs return
404. Public AR responses allow the GitHub Pages origin
`https://injulyh-maker.github.io`; the middleware applies
`Cross-Origin-Resource-Policy: cross-origin` only to `/api/ar/v1/`.
WebM supports single byte-range requests, including suffix ranges, and returns
206 with `Content-Range` and `Accept-Ranges`.

## WebAR QR URL

`https://injulyh-maker.github.io/KACA.ID/?ar={ar_id}`

## Windows booth handoff

The Windows result slide now calls the Electron preload method
`publishARPhoto(sessionId, payload)`. The Cloud Agent performs the upload using
its existing signed-license state and booth credentials:

1. Create an authenticated AR draft with the final image aspect ratio.
2. Stream the local `output.jpg` to `target.jpg`.
3. Upload the compiled MindAR target as `target.mind`.
4. Stream the local `output_live.webm` to `live-photo.webm`.
5. Publish only after Cloud confirms the complete asset set.
6. Return the GitHub Pages QR URL to the result slide.

The existing Google Drive session/gallery workers are not changed by this
handoff. Original photos, GIF, session archive, and existing gallery QR keep
their previous storage routes. The old local `/ar/publish` endpoint and
Google Drive AR publisher import have been removed from the camera backend.

## Beta limitations

- Windows-to-Cloud and Android-to-Cloud handoffs have automated contract/API coverage but still need end-to-end tests with licensed devices and real completed sessions.
- GitHub Pages deployment workflow has completed successfully on the beta branch. The page is hosted at `https://injulyh-maker.github.io/KACA.ID/`; this does not prove that the Cloud VPS API is deployed or reachable.
- No VPS deployment or production database migration has been performed. The AR Cloud API must be deployed separately after a verified backup.
  Deployment requires a separately reviewed backup and manual release
  procedure.


Manifest v2 includes `media_asset`, whose allowed values are `live-photo.webm` and `live-photo.mp4`.


The v2 manifest `media_asset` field selects the browser-playable file (`live-photo.webm` or `live-photo.mp4`).


The beta clients display a QR after publication and can create a separate reprint copy with the AR QR embedded. The first/automatic print remains unchanged; printer-device validation is still required.


Quota beta: maksimum 2 GiB aset AR per booth, menghitung draft dan paket published. Satu draft hanya dapat menggunakan satu video variant (WebM atau MP4).
