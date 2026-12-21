# KACA.ID AR — Cloud Integration and Production Gate

Status: **BETA IMPLEMENTATION — NOT DEPLOYED TO PRODUCTION**

## Verified production baseline

The source archive reviewed from the live VPS shows that the deployed Cloud Control service uses:

- FastAPI application in `cloud_control/server.py`.
- SQLite database at `KACA_CLOUD_DATA_DIR/cloud.sqlite3`.
- Existing `transaction()` and `closing_sql()` helpers.
- Booth authentication through `agent_auth`, using `X-Booth-Id` and `X-Booth-Key`, checking the booth secret hash and active, unexpired license.
- Booth identity exposed as `booth["id"]`.
- Persistent Cloud data mounted at `/var/lib/kaca-cloud`.

This corrects the earlier PostgreSQL assumption. Do not create a PostgreSQL migration or replace the Cloud service with a separate reference stack. The AR module must use the deployed Cloud's existing SQLite helpers and booth authentication.

## Beta implementation

The beta branch contains `cloud_control/ar_cloud.py`, registered from `cloud_control/server.py`. It provides:

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/agent/ar/v1/drafts` | Create booth-owned draft |
| PUT | `/api/agent/ar/v1/drafts/{id}/assets/{name}` | Stream and validate an asset |
| POST | `/api/agent/ar/v1/drafts/{id}/publish` | Verify required files and SHA-256 before publish |
| DELETE | `/api/agent/ar/v1/drafts/{id}` | Delete an owned draft |
| POST | `/api/agent/ar/v1/published/{id}/revoke` | Revoke an owned publication |
| GET | `/api/ar/v1/{id}/manifest` | Public manifest for published AR |
| GET/HEAD | `/api/ar/v1/{id}/assets/{name}` | Published assets, including video byte ranges |

Required package: `target.jpg`, `target.mind`, and exactly one browser-playable video (`live-photo.webm` for Windows or `live-photo.mp4` for Android). Public reads are limited to published records. CORS is restricted to `https://injulyh-maker.github.io`.

AR files use a dedicated `ar-assets` directory below the Cloud data directory. They do not share the legacy gallery media namespace.

## Minimal integration point in the reviewed VPS source

The reviewed VPS archive does not yet import or register `ar_cloud.py`. Its `server.py` already defines the required `DATA`, `transaction`, `closing_sql`, `agent_auth`, `audit`, and `unix` helpers. After copying the reviewed beta module into the matching `cloud_control/ar_cloud.py` path, the additive registration point is after the existing admin-storage registration at the end of `server.py`:

```python
from cloud_control.ar_cloud import attach_ar_cloud

attach_ar_cloud(
    app,
    data=DATA,
    transaction=transaction,
    closing_sql=closing_sql,
    agent_auth=agent_auth,
    unix=unix,
    audit=audit,
)
```

This is a source-level integration note only. It has not been applied to the VPS. Before any deployment, compare the exact source revision again, validate Python imports and route registration in a staging copy, and run the full AR test suite.

## Storage protection

- Per-asset limits: target JPEG 20 MiB, MindAR target 50 MiB, video 150 MiB.
- Per-booth quota: 2 GiB across drafts and published packages.
- Free-space reserve: `KACA_AR_MIN_FREE_BYTES`, default 1 GiB.
- Uploads are rejected before writing when the reserve is already reached and stopped during streaming if the next chunk would cross the reserve.
- The reserve is a safety floor, not a substitute for monitoring, backup, or capacity planning.

## Remaining production requirements

1. Confirm the exact deployed source revision and compare it with the reviewed VPS archive before any deployment.
2. Verify the live container's writable directory and ownership for `/var/lib/kaca-cloud/ar-assets`; do not change permissions broadly.
3. Add an audit trail for AR create, publish, delete, and revoke actions using the existing audit helper.
4. Add admin visibility for AR storage usage and safe cleanup controls, with confirmation and audit logging.
5. Test quota accounting, concurrent uploads, disk-reserve rejection, checksum mismatch, unauthorized booth access, public CORS, Range/HEAD behavior, and revocation.
6. Test the full Windows and Android booth flows, including QR print, AR scan, and existing normal print/Live Photo paths.
7. Back up the Cloud database and storage before a separately approved production deployment.

## Deployment restrictions

- No production VPS, Cloud database, or production files are changed by beta branch commits.
- Do not deploy the SQLite reference stack as a replacement for the live service.
- Do not mark Cloud AR production-ready until authenticated end-to-end tests pass on a non-production booth.
- Do not create the final Windows installer or release APK until Cloud, WebAR, Windows, and Android gates pass.

**This document is a beta engineering checklist, not a deployment instruction.**
