# KACA.ID WebAR — Beta

Static WebAR client for AR Photo. The client now reads AR manifests and media
from KACA Cloud at `https://kacastudio.id`; it no longer uses a Google Drive
browser API key.

## WebAR deployment

GitHub Actions publishes `ar-web/` to GitHub Pages. The workflow no longer
requires `KACA_AR_DRIVE_API_KEY`. Enable **Settings → Pages → GitHub Actions**
for the repository before the first deployment.

Project URL:
`https://injulyh-maker.github.io/KACA.ID/`

## Cloud API dependency

The client expects:
- `GET https://kacastudio.id/api/ar/v1/{ar_id}/manifest`
- `GET https://kacastudio.id/api/ar/v1/{ar_id}/assets/target.mind`
- `GET https://kacastudio.id/api/ar/v1/{ar_id}/assets/live-photo.mp4`

QR format:
`https://injulyh-maker.github.io/KACA.ID/?ar={ar_id}`

The manifest schema is `kaca-ar-manifest/v2`. Video delivery must support
HTTP Range requests and the Cloud must allow CORS from the GitHub Pages origin.
See [KACA Cloud AR API contract](KACA-CLOUD-AR-API-CONTRACT.md).

**Important:** this repository does not contain the KACA Cloud backend. The
Cloud routes and authenticated Windows upload handoff have not yet been
implemented or verified. Therefore this WebAR client is not yet end-to-end
functional. Do not deploy this beta as a production feature.

## Local target compiler

Open `target-compiler.html` through a static server (localhost/HTTPS), choose
the exact final printed photo, and compile the MindAR target locally. The photo
is not sent to a third-party compiler service.

Use the exact same image as the printed photo. Plain, blurred, repetitive, or
mostly empty images may track poorly. Test with a physical print.

## Compatibility and data safety

- Google Drive settings and existing upload workflows remain unchanged.
- Legacy Photos, Live_Photos, Final_Results and Video_Results paths must remain
  unchanged.
- AR storage must be isolated in its own Cloud namespace.
- Do not put OAuth secrets, refresh tokens, or Cloud credentials in WebAR
  JavaScript or GitHub Pages.
- Android integration and physical-camera/tracking tests remain pending.
