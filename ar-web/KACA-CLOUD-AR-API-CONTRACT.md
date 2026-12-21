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
- `PUT /api/agent/ar/v1/drafts/{ar_id}/assets/live-photo.mp4`
- `POST /api/agent/ar/v1/drafts/{ar_id}/publish`
- `DELETE /api/agent/ar/v1/drafts/{ar_id}` (drafts only)

The beta publish operation requires all three assets. Each upload is streamed
to a temporary file, size-limited, hashed with SHA-256, and atomically renamed.
Publish rechecks file sizes and SHA-256 digests before changing status to
`published`. The opaque ID is not an authorization credential; booth ownership
is checked for every write.

Current per-file limits: JPEG 20 MiB, MindAR target 50 MiB, MP4 150 MiB.

## Public read routes

- `GET /api/ar/v1/{ar_id}/manifest`
- `GET|HEAD /api/ar/v1/{ar_id}/assets/target.jpg`
- `GET|HEAD /api/ar/v1/{ar_id}/assets/target.mind`
- `GET|HEAD /api/ar/v1/{ar_id}/assets/live-photo.mp4`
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
MP4 supports single byte-range requests, including suffix ranges, and returns
206 with `Content-Range` and `Accept-Ranges`.

## WebAR QR URL

`https://injulyh-maker.github.io/KACA.ID/?ar={ar_id}`

## Beta limitations

- Windows booth UI and its existing AR publish handoff have not yet been migrated
  from the old Google Drive publisher to these Cloud routes.
- The target JPG is stored and retrievable, while the current browser client uses
  the MindAR target and MP4 directly.
- No VPS deployment or production database migration is performed by this
  repository change. Deployment requires a separately reviewed backup and
  manual release procedure.
