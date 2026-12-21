# KACA Cloud AR API contract — beta

This contract is the required server-side interface for the WebAR client. It is
not evidence that the KACA Cloud backend has implemented these routes yet.

## Public read routes

- `GET /api/ar/v1/{ar_id}/manifest`
- `GET /api/ar/v1/{ar_id}/assets/target.mind`
- `GET /api/ar/v1/{ar_id}/assets/live-photo.mp4`

The manifest response must be JSON with:

```json
{
  "schema": "kaca-ar-manifest/v2",
  "ar_id": "opaque-public-id",
  "target_aspect_ratio": 1.7777778,
  "playback": { "loop": true, "muted": true }
}
```

The public read API must validate opaque IDs, return 404 for unpublished or revoked
items, expose only explicitly published assets, and never expose credentials or
local paths. It must set Content-Type, Content-Length, Cache-Control and CORS
headers for `https://injulyh-maker.github.io`. MP4 delivery must support HTTP
Range requests (206, Content-Range, Accept-Ranges). Apply rate/size limits and
prevent directory traversal.

AR assets must use a dedicated namespace separate from legacy Photos,
Live_Photos, Final_Results and Video_Results.

## Required Windows upload API (not implemented here)

Windows must authenticate using the existing KACA Cloud booth/studio identity,
not a browser-visible API key. The Cloud backend should provide short-lived,
scoped upload authorization, accept target JPG, MindAR target and Live Photo MP4,
and publish the manifest only after all assets are verified. Return an opaque
`ar_id` and QR URL:

`https://injulyh-maker.github.io/KACA.ID/?ar={ar_id}`

Do not reuse Google Drive OAuth tokens, Client Secrets, or refresh tokens. Do not
alter legacy Google Drive upload paths or customer media.

## Status

The WebAR client and Pages workflow target this contract. The Cloud API and
Windows upload handoff still require implementation in the KACA Cloud backend
repository before end-to-end beta testing.
