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

**Beta status:** the repository now includes the isolated KACA Cloud AR API
module and the Windows Cloud Agent upload handoff. Windows sends the booth's
existing authenticated credentials from the Electron main process; large JPG
and MP4 files are streamed from the local session backend, while the compiled
MindAR target is sent with a 50 MiB cap. This code has passed the repository's
static contract and Python compile workflow, but it is not end-to-end verified
until the Cloud backend is manually deployed and a real booth/printed-target
test is completed. GitHub Pages must also be enabled under Settings → Pages →
GitHub Actions before the public WebAR page can be deployed.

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
