# KACA.ID AR — Production Cloud Porting Plan

Status: **REQUIRED BEFORE END-TO-END RELEASE**  
Target: existing production `cloud-api` service, not the SQLite reference server.

## Why this is separate

The beta implementation in `cloud_control/ar_cloud.py` is attached to `cloud_control/server.py`, whose database adapter uses SQLite. The production preflight script explicitly blocks replacing a detected PostgreSQL + `cloud-api` deployment with this SQLite reference stack.

The WebAR Pages client is already configured for the KACA Cloud public origin, but the production origin must not be considered ready until these routes are implemented in the live API.

## Production adapter requirements

1. Reuse the production booth authentication dependency and authorization scope. Do not create a parallel booth key system.
2. Use the existing PostgreSQL connection pool and transaction helper.
3. Store metadata in a new AR table; use JSONB for asset metadata and indexes for booth/status lookups.
4. Store binary assets under a dedicated AR namespace on the existing persistent storage volume. Never mix them into the legacy gallery or Drive archive directories.
5. Enforce per-asset limits, one video variant per publication (WebM or MP4), a per-booth quota, and a minimum free-disk reserve.
6. Publish atomically only after every required asset has been written, size-checked, and SHA-256 verified.
7. Public GET/HEAD routes must serve only `published` assets, support byte ranges for video, and allow CORS only from `https://injulyh-maker.github.io`.
8. Add booth-owner revocation and admin audit/override controls before exposing long-term asset cleanup.
9. Add integration tests against a temporary PostgreSQL database or the same database adapter used by production.

## Proposed PostgreSQL metadata table

```sql
CREATE TABLE IF NOT EXISTS ar_assets (
    ar_id TEXT PRIMARY KEY,
    booth_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'revoked')),
    target_aspect_ratio DOUBLE PRECISION NOT NULL,
    assets_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at BIGINT NOT NULL,
    published_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_ar_assets_booth_status
    ON ar_assets (booth_id, status, created_at DESC);
```

The final migration must follow the production project's naming, timestamp, and foreign-key conventions after inspecting its real schema. Do not apply this SQL blindly.

## Route contract to port

| Method | Route | Production behavior |
|---|---|---|
| POST | `/api/agent/ar/v1/drafts` | Booth-authenticated draft |
| PUT | `/api/agent/ar/v1/drafts/{id}/assets/{name}` | Stream and validate one asset |
| POST | `/api/agent/ar/v1/drafts/{id}/publish` | Verify checksums, atomically publish |
| DELETE | `/api/agent/ar/v1/drafts/{id}` | Delete only an owned draft |
| GET | `/api/ar/v1/{id}/manifest` | Public manifest for published AR |
| GET/HEAD | `/api/ar/v1/{id}/assets/{name}` | Public published asset with Range support |

Manifest v2 must return `media_asset` as either `live-photo.webm` (Windows) or `live-photo.mp4` (Android).

## Safe deployment sequence

1. Run `deploy/preflight-cloud-production.sh` read-only and capture the output.
2. Identify the exact live API source, container, DB schema, and persistent volume.
3. Implement the adapter in that live API repository; do not replace the live service.
4. Back up the production database and AR storage volume before migration.
5. Apply the additive PostgreSQL migration, deploy only the API image, then verify health and old gallery/booth endpoints.
6. Run authenticated draft/upload/publish tests with a non-production booth.
7. Test public manifest, CORS, Range requests, revoke behavior, quota rejection, and disk reserve.
8. Only then mark the production Cloud gate complete.

**This plan is not a deployment instruction. No production VPS changes have been made.**
