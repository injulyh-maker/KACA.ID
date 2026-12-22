"""KACA AR Cloud API tests: isolated SQLite, temporary media, no real booth data."""
import contextlib
import threading
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from cloud_control.ar_cloud import (
    AR_PAGE, apply_cloud_response_policy, attach_ar_cloud,
)


class ARResponsePolicyTests(unittest.TestCase):
    def test_public_ar_keeps_public_cache_and_cross_origin_policy(self):
        headers = {"Cache-Control": "public, max-age=3600"}
        apply_cloud_response_policy(
            "/api/ar/v1/abc12345/assets/live-photo.webm",
            "https://injulyh-maker.github.io",
            headers,
        )
        self.assertEqual(headers["Cache-Control"], "public, max-age=3600")
        self.assertEqual(headers["Cross-Origin-Resource-Policy"], "cross-origin")
        self.assertEqual(
            headers["Access-Control-Allow-Origin"],
            "https://injulyh-maker.github.io",
        )
        self.assertEqual(headers["Access-Control-Allow-Methods"], "GET, HEAD, OPTIONS")

    def test_other_api_remains_no_store_and_same_origin(self):
        headers = {"Cache-Control": "public, max-age=3600"}
        apply_cloud_response_policy("/api/health", "", headers)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(headers["Cross-Origin-Resource-Policy"], "same-origin")
        self.assertNotIn("Access-Control-Allow-Origin", headers)

    def test_non_api_page_keeps_cache_policy_and_same_origin(self):
        headers = {}
        apply_cloud_response_policy("/", "", headers)
        self.assertNotIn("Cache-Control", headers)
        self.assertEqual(headers["Cross-Origin-Resource-Policy"], "same-origin")


class ARResponseMiddlewareIntegrationTests(unittest.TestCase):
    def test_fastapi_middleware_applies_policy_to_http_responses(self):
        app = FastAPI()

        # Same middleware call pattern as server.py, isolated from production DB init.
        @app.middleware("http")
        async def response_headers(request, call_next):
            response = await call_next(request)
            response.headers["X-Content-Type-Options"] = "nosniff"
            apply_cloud_response_policy(
                request.url.path, request.headers.get("origin", ""), response.headers
            )
            return response

        @app.get("/api/ar/v1/test/assets/live-photo.webm")
        def public_ar_asset():
            from fastapi.responses import Response
            return Response(
                content=b"ar-media",
                media_type="video/webm",
                headers={"Cache-Control": "public, max-age=3600"},
            )

        @app.get("/api/health")
        def private_api():
            from fastapi.responses import JSONResponse
            return JSONResponse(
                {"ok": True}, headers={"Cache-Control": "public, max-age=3600"}
            )

        @app.get("/")
        def public_page():
            from fastapi.responses import HTMLResponse
            return HTMLResponse("<main>KACA</main>")

        with TestClient(app) as client:
            ar = client.get(
                "/api/ar/v1/test/assets/live-photo.webm",
                headers={"Origin": "https://injulyh-maker.github.io"},
            )
            self.assertEqual(ar.status_code, 200)
            self.assertEqual(ar.headers["cache-control"], "public, max-age=3600")
            self.assertEqual(ar.headers["cross-origin-resource-policy"], "cross-origin")
            self.assertEqual(
                ar.headers["access-control-allow-origin"],
                "https://injulyh-maker.github.io",
            )
            self.assertEqual(ar.headers["x-content-type-options"], "nosniff")

            private = client.get("/api/health")
            self.assertEqual(private.status_code, 200)
            self.assertEqual(private.headers["cache-control"], "no-store")
            self.assertEqual(private.headers["cross-origin-resource-policy"], "same-origin")
            self.assertNotIn("access-control-allow-origin", private.headers)

            page = client.get("/")
            self.assertEqual(page.status_code, 200)
            self.assertEqual(page.headers["cross-origin-resource-policy"], "same-origin")
            self.assertNotIn("cache-control", page.headers)

            rejected_origin = client.get(
                "/api/ar/v1/test/assets/live-photo.webm",
                headers={"Origin": "https://example.invalid"},
            )
            self.assertEqual(rejected_origin.status_code, 200)
            self.assertNotIn("access-control-allow-origin", rejected_origin.headers)


class ARCloudTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="kaca-ar-cloud-")
        self.root = Path(self.tmp.name)
        self.db = self.root / "test.sqlite3"
        self.booth = {"id": "booth_owner_001"}
        self.audit_events = []
        self.app = FastAPI()
        self.data_lock = threading.RLock()

        # Match the reviewed production server.py connection factory exactly:
        # SQLite Row mappings, explicit transaction mode, foreign keys, and
        # the same busy timeout. The test still uses a disposable DB file.
        def sql():
            con = sqlite3.connect(str(self.db), timeout=15, isolation_level=None)
            con.row_factory = sqlite3.Row
            con.execute("PRAGMA foreign_keys=ON")
            con.execute("PRAGMA busy_timeout=15000")
            return con

        @contextlib.contextmanager
        def transaction():
            with self.data_lock:
                con = sql()
                try:
                    con.execute("BEGIN IMMEDIATE")
                    yield con
                    con.execute("COMMIT")
                except Exception:
                    try:
                        con.execute("ROLLBACK")
                    except Exception:
                        pass
                    raise
                finally:
                    con.close()

        @contextlib.contextmanager
        def closing_sql():
            con = sql()
            try:
                yield con
            finally:
                con.close()

        def agent_auth():
            return self.booth

        def audit(con, actor, action, booth_id="", detail=""):
            self.audit_events.append((actor, action, booth_id, detail))

        self.app.dependency_overrides[agent_auth] = lambda: self.booth
        attach_ar_cloud(
            self.app, data=self.root, transaction=transaction,
            closing_sql=closing_sql, agent_auth=agent_auth, unix=lambda: 1770000000,
            audit=audit,
        )
        self.client = TestClient(self.app)

    def tearDown(self):
        self.client.close()
        self.tmp.cleanup()

    def create_draft(self):
        response = self.client.post(
            "/api/agent/ar/v1/drafts", json={"target_aspect_ratio": 16 / 9}
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["ar_id"]

    def upload_package(self, ar_id):
        assets = {
            "target.jpg": b"\xff\xd8\xff" + b"jpeg-test-data",
            "target.mind": b"mindar-target-data",
            "live-photo.webm": b"\x1a\x45\xdf\xa3" + b"webm-test-data",
        }
        for name, payload in assets.items():
            response = self.client.put(
                f"/api/agent/ar/v1/drafts/{ar_id}/assets/{name}",
                content=payload,
                headers={"Content-Type": "application/octet-stream"},
            )
            self.assertEqual(response.status_code, 200, f"{name}: {response.text}")

    def test_publish_manifest_assets_and_webm_range(self):
        ar_id = self.create_draft()
        self.upload_package(ar_id)

        published = self.client.post(f"/api/agent/ar/v1/drafts/{ar_id}/publish")
        self.assertEqual(published.status_code, 200, published.text)
        self.assertEqual(published.json()["status"], "published")
        self.assertEqual(published.json()["url"], AR_PAGE + "?ar=" + ar_id)

        manifest = self.client.get(
            f"/api/ar/v1/{ar_id}/manifest",
            headers={"Origin": "https://injulyh-maker.github.io"},
        )
        self.assertEqual(manifest.status_code, 200, manifest.text)
        self.assertEqual(manifest.json()["schema"], "kaca-ar-manifest/v2")
        self.assertEqual(manifest.json()["ar_id"], ar_id)
        self.assertEqual(manifest.json()["media_asset"], "live-photo.webm")
        self.assertEqual(
            manifest.headers.get("access-control-allow-origin"),
            "https://injulyh-maker.github.io",
        )

        media = self.client.get(
            f"/api/ar/v1/{ar_id}/assets/live-photo.webm",
            headers={"Range": "bytes=0-3"},
        )
        self.assertEqual(media.status_code, 206)
        self.assertEqual(media.content, b"\x1a\x45\xdf\xa3")
        self.assertEqual(media.headers.get("accept-ranges"), "bytes")
        self.assertTrue(media.headers.get("content-range", "").startswith("bytes 0-3/"))

        head = self.client.head(f"/api/ar/v1/{ar_id}/assets/target.jpg")
        self.assertEqual(head.status_code, 200)
        self.assertEqual(head.headers.get("content-type"), "image/jpeg")

    def test_incomplete_or_invalid_assets_cannot_be_published(self):
        ar_id = self.create_draft()
        response = self.client.post(f"/api/agent/ar/v1/drafts/{ar_id}/publish")
        self.assertEqual(response.status_code, 409)

        bad = self.client.put(
            f"/api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg",
            content=b"not-a-jpeg",
        )
        self.assertEqual(bad.status_code, 415)

        oversized_header = self.client.put(
            f"/api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg",
            content=b"x",
            headers={"Content-Length": str(20 * 1024 * 1024 + 1)},
        )
        self.assertEqual(oversized_header.status_code, 413)

    def test_invalid_id_and_unpublished_assets_are_not_public(self):
        self.assertEqual(self.client.get("/api/ar/v1/../../etc/manifest").status_code, 404)
        ar_id = self.create_draft()
        self.assertEqual(
            self.client.get(f"/api/ar/v1/{ar_id}/manifest").status_code, 404
        )
        self.assertEqual(
            self.client.get(f"/api/ar/v1/{ar_id}/assets/target.jpg").status_code, 404
        )

    def test_draft_is_bound_to_creating_booth(self):
        ar_id = self.create_draft()
        self.booth = {"id": "different_booth_002"}
        denied = self.client.put(
            f"/api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg",
            content=b"\xff\xd8\xffjpeg",
        )
        self.assertEqual(denied.status_code, 404)

    def test_preflight_is_limited_to_known_assets_and_expected_origin(self):
        ar_id = self.create_draft()
        allowed = self.client.options(
            f"/api/ar/v1/{ar_id}/assets/live-photo.webm",
            headers={"Origin": "https://injulyh-maker.github.io"},
        )
        self.assertEqual(allowed.status_code, 204)
        self.assertEqual(
            allowed.headers.get("access-control-allow-origin"),
            "https://injulyh-maker.github.io",
        )
        unknown = self.client.options(
            f"/api/ar/v1/{ar_id}/assets/secret.txt"
        )
        self.assertEqual(unknown.status_code, 404)

    def test_android_mp4_variant_is_published_and_declared_in_manifest(self):
        ar_id = self.create_draft()
        assets = {
            "target.jpg": b"\xff\xd8\xff" + b"jpeg-test-data",
            "target.mind": b"mindar-target-data",
            "live-photo.mp4": b"\x00\x00\x00\x18ftypmp42" + b"mp4-test-data",
        }
        for name, payload in assets.items():
            response = self.client.put(
                f"/api/agent/ar/v1/drafts/{ar_id}/assets/{name}", content=payload
            )
            self.assertEqual(response.status_code, 200, f"{name}: {response.text}")
        published = self.client.post(f"/api/agent/ar/v1/drafts/{ar_id}/publish")
        self.assertEqual(published.status_code, 200, published.text)
        manifest = self.client.get(f"/api/ar/v1/{ar_id}/manifest")
        self.assertEqual(manifest.status_code, 200, manifest.text)
        self.assertEqual(manifest.json()["media_asset"], "live-photo.mp4")
        media = self.client.get(f"/api/ar/v1/{ar_id}/assets/live-photo.mp4")
        self.assertEqual(media.status_code, 200)
        self.assertEqual(media.headers.get("content-type"), "video/mp4")

    def test_per_booth_quota_rejects_upload_without_leaving_asset(self):
        ar_id = self.create_draft()
        with patch("cloud_control.ar_cloud.AR_QUOTA_BYTES", 10):
            response = self.client.put(
                f"/api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg",
                content=b"\xff\xd8\xff" + b"quota-exceeded",
            )
        self.assertEqual(response.status_code, 413, response.text)
        self.assertFalse((self.root / "ar-assets" / ar_id / "target.jpg").exists())

    def test_upload_preserves_configured_cloud_free_space_reserve(self):
        ar_id = self.create_draft()
        usage = type("Usage", (), {"free": 100})()
        with patch("cloud_control.ar_cloud.AR_MIN_FREE_BYTES", 100), \
             patch("cloud_control.ar_cloud.shutil.disk_usage", return_value=usage):
            response = self.client.put(
                f"/api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg",
                content=b"\xff\xd8\xff" + b"disk-reserve-test",
            )
        self.assertEqual(response.status_code, 507, response.text)
        self.assertFalse((self.root / "ar-assets" / ar_id / "target.jpg").exists())

    def test_one_video_variant_per_draft(self):
        ar_id = self.create_draft()
        webm = self.client.put(
            f"/api/agent/ar/v1/drafts/{ar_id}/assets/live-photo.webm",
            content=b"\x1a\x45\xdf\xa3" + b"webm-test-data",
        )
        self.assertEqual(webm.status_code, 200, webm.text)
        mp4 = self.client.put(
            f"/api/agent/ar/v1/drafts/{ar_id}/assets/live-photo.mp4",
            content=b"\x00\x00\x00\x18ftypmp42" + b"mp4-test-data",
        )
        self.assertEqual(mp4.status_code, 409, mp4.text)

    def test_booth_owner_can_revoke_published_ar(self):
        ar_id = self.create_draft()
        self.upload_package(ar_id)
        published = self.client.post(f"/api/agent/ar/v1/drafts/{ar_id}/publish")
        self.assertEqual(published.status_code, 200, published.text)
        revoked = self.client.post(f"/api/agent/ar/v1/published/{ar_id}/revoke")
        self.assertEqual(revoked.status_code, 200, revoked.text)
        self.assertTrue(revoked.json()["revoked"])
        self.assertFalse((self.root / "ar-assets" / ar_id).exists())
        self.assertEqual(
            [event[1] for event in self.audit_events],
            ["ar.draft.created", "ar.published", "ar.revoked"],
        )
        self.assertEqual(self.client.get(f"/api/ar/v1/{ar_id}/manifest").status_code, 404)
        self.assertEqual(
            self.client.get(f"/api/ar/v1/{ar_id}/assets/live-photo.webm").status_code, 404
        )

    def test_only_publishing_booth_can_revoke_ar(self):
        ar_id = self.create_draft()
        self.upload_package(ar_id)
        self.assertEqual(self.client.post(f"/api/agent/ar/v1/drafts/{ar_id}/publish").status_code, 200)
        self.booth = {"id": "other_booth_999"}
        denied = self.client.post(f"/api/agent/ar/v1/published/{ar_id}/revoke")
        self.assertEqual(denied.status_code, 404)
        self.assertEqual(self.client.get(f"/api/ar/v1/{ar_id}/manifest").status_code, 200)



class ARCloudProductionContractTests(unittest.TestCase):
    """Exercise AR routes with production-shaped booth/license/audit SQLite tables."""

    def setUp(self):
        import hashlib
        import secrets
        import uuid
        from fastapi import Header, HTTPException

        self.tmp = tempfile.TemporaryDirectory(prefix="kaca-ar-prod-contract-")
        self.root = Path(self.tmp.name)
        self.db = self.root / "cloud.sqlite3"
        self.lock = threading.RLock()
        self.now = 1770000000
        self.keys = {
            "booth_live_001": "test-booth-secret-one",
            "booth_live_002": "test-booth-secret-two",
            "booth_expired": "test-booth-secret-expired",
            "booth_inactive": "test-booth-secret-inactive",
        }

        def sql():
            con = sqlite3.connect(str(self.db), timeout=15, isolation_level=None)
            con.row_factory = sqlite3.Row
            con.execute("PRAGMA foreign_keys=ON")
            con.execute("PRAGMA busy_timeout=15000")
            return con

        @contextlib.contextmanager
        def transaction():
            with self.lock:
                con = sql()
                try:
                    con.execute("BEGIN IMMEDIATE")
                    yield con
                    con.execute("COMMIT")
                except Exception:
                    try:
                        con.execute("ROLLBACK")
                    except Exception:
                        pass
                    raise
                finally:
                    con.close()

        @contextlib.contextmanager
        def closing_sql():
            con = sql()
            try:
                yield con
            finally:
                con.close()

        def one(con, query, params=()):
            row = con.execute(query, params).fetchone()
            return dict(row) if row is not None else None

        def unix():
            return self.now

        def hash_token(value):
            return hashlib.sha256(value.encode()).hexdigest()

        def agent_auth(
            x_booth_id: str = Header(default=""),
            x_booth_key: str = Header(default=""),
        ):
            if not x_booth_id or not x_booth_key:
                raise HTTPException(401, "Kredensial booth tidak ada")
            with closing_sql() as con:
                row = one(
                    con,
                    """SELECT b.*,l.status,l.expires_at
                       FROM booths b JOIN licenses l ON b.license_id=l.id
                       WHERE b.id=?""",
                    (x_booth_id,),
                )
            if (
                not row
                or row["status"] != "active"
                or row["expires_at"] < unix()
                or not secrets.compare_digest(
                    row["secret_hash"], hash_token(x_booth_key)
                )
            ):
                raise HTTPException(401, "Kredensial booth tidak valid")
            return row

        def audit(con, actor, action, booth_id="", detail=""):
            con.execute(
                "INSERT INTO audit VALUES(?,?,?,?,?,?)",
                (uuid.uuid4().hex, actor, action, booth_id, str(detail)[:1000], unix()),
            )

        con = sql()
        try:
            con.executescript("""
                CREATE TABLE licenses (
                    id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    expires_at INTEGER NOT NULL
                );
                CREATE TABLE booths (
                    id TEXT PRIMARY KEY,
                    owner_id TEXT NOT NULL,
                    license_id TEXT NOT NULL UNIQUE REFERENCES licenses(id),
                    name TEXT NOT NULL,
                    device_hash TEXT NOT NULL,
                    secret_hash TEXT NOT NULL,
                    online INTEGER NOT NULL DEFAULT 0,
                    last_seen INTEGER NOT NULL DEFAULT 0,
                    remote_until INTEGER NOT NULL DEFAULT 0,
                    current_version TEXT,
                    camera_caps TEXT NOT NULL DEFAULT '{}',
                    created_at INTEGER NOT NULL
                );
                CREATE TABLE audit (
                    id TEXT PRIMARY KEY,
                    actor TEXT NOT NULL,
                    action TEXT NOT NULL,
                    booth_id TEXT,
                    detail TEXT,
                    created_at INTEGER NOT NULL
                );
            """)
            fixtures = (
                ("booth_live_001", "license_live_001", "active", self.now + 86400, self.keys["booth_live_001"]),
                ("booth_live_002", "license_live_002", "active", self.now + 86400, self.keys["booth_live_002"]),
                ("booth_expired", "license_expired", "active", self.now - 1, self.keys["booth_expired"]),
                ("booth_inactive", "license_inactive", "suspended", self.now + 86400, self.keys["booth_inactive"]),
            )
            for booth_id, license_id, status, expiry, key in fixtures:
                con.execute(
                    "INSERT INTO licenses(id,status,expires_at) VALUES(?,?,?)",
                    (license_id, status, expiry),
                )
                con.execute(
                    """INSERT INTO booths
                       (id,owner_id,license_id,name,device_hash,secret_hash,created_at)
                       VALUES(?,?,?,?,?,?,?)""",
                    (
                        booth_id, "owner_" + booth_id, license_id, booth_id,
                        "device-hash-fixture", hash_token(key), self.now,
                    ),
                )
        finally:
            con.close()

        self.app = FastAPI()
        self.data_dir = self.root / "cloud-data"
        self.data_dir.mkdir()
        legacy = self.data_dir / "gallery"
        legacy.mkdir()
        (legacy / "legacy-marker.txt").write_text("keep-existing-gallery", encoding="utf-8")

        attach_ar_cloud(
            self.app,
            data=self.data_dir,
            transaction=transaction,
            closing_sql=closing_sql,
            agent_auth=agent_auth,
            unix=unix,
            audit=audit,
        )
        self.client = TestClient(self.app)
        self.auth_one = {
            "X-Booth-Id": "booth_live_001",
            "X-Booth-Key": self.keys["booth_live_001"],
        }
        self.auth_two = {
            "X-Booth-Id": "booth_live_002",
            "X-Booth-Key": self.keys["booth_live_002"],
        }

    def tearDown(self):
        self.client.close()
        self.tmp.cleanup()

    def test_production_auth_requires_valid_booth_key_and_active_license(self):
        missing = self.client.post(
            "/api/agent/ar/v1/drafts", json={"target_aspect_ratio": 16 / 9}
        )
        self.assertEqual(missing.status_code, 401)

        wrong_key = self.client.post(
            "/api/agent/ar/v1/drafts",
            json={"target_aspect_ratio": 16 / 9},
            headers={"X-Booth-Id": "booth_live_001", "X-Booth-Key": "wrong-key"},
        )
        self.assertEqual(wrong_key.status_code, 401)

        expired = self.client.post(
            "/api/agent/ar/v1/drafts",
            json={"target_aspect_ratio": 16 / 9},
            headers={
                "X-Booth-Id": "booth_expired",
                "X-Booth-Key": self.keys["booth_expired"],
            },
        )
        self.assertEqual(expired.status_code, 401)

        inactive = self.client.post(
            "/api/agent/ar/v1/drafts",
            json={"target_aspect_ratio": 16 / 9},
            headers={
                "X-Booth-Id": "booth_inactive",
                "X-Booth-Key": self.keys["booth_inactive"],
            },
        )
        self.assertEqual(inactive.status_code, 401)

        accepted = self.client.post(
            "/api/agent/ar/v1/drafts",
            json={"target_aspect_ratio": 16 / 9},
            headers=self.auth_one,
        )
        self.assertEqual(accepted.status_code, 200, accepted.text)

    def test_audit_is_persisted_using_production_table_shape(self):
        created = self.client.post(
            "/api/agent/ar/v1/drafts",
            json={"target_aspect_ratio": 16 / 9},
            headers=self.auth_one,
        )
        self.assertEqual(created.status_code, 200, created.text)
        ar_id = created.json()["ar_id"]

        con = sqlite3.connect(str(self.db))
        try:
            rows = con.execute(
                "SELECT actor,action,booth_id,detail FROM audit ORDER BY created_at"
            ).fetchall()
        finally:
            con.close()
        self.assertEqual(
            rows,
            [("booth_live_001", "ar.draft.created", "booth_live_001", ar_id)],
        )

    def test_real_booth_identity_enforces_draft_ownership(self):
        created = self.client.post(
            "/api/agent/ar/v1/drafts",
            json={"target_aspect_ratio": 16 / 9},
            headers=self.auth_one,
        )
        self.assertEqual(created.status_code, 200, created.text)
        ar_id = created.json()["ar_id"]

        denied = self.client.put(
            f"/api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg",
            content=b"\xff\xd8\xffjpeg",
            headers=self.auth_two,
        )
        self.assertEqual(denied.status_code, 404)

        allowed = self.client.put(
            f"/api/agent/ar/v1/drafts/{ar_id}/assets/target.jpg",
            content=b"\xff\xd8\xffjpeg",
            headers=self.auth_one,
        )
        self.assertEqual(allowed.status_code, 200, allowed.text)

    def test_ar_storage_is_separate_and_does_not_touch_legacy_gallery(self):
        created = self.client.post(
            "/api/agent/ar/v1/drafts",
            json={"target_aspect_ratio": 16 / 9},
            headers=self.auth_one,
        )
        self.assertEqual(created.status_code, 200, created.text)
        ar_id = created.json()["ar_id"]

        self.assertTrue((self.data_dir / "ar-assets" / ar_id).is_dir())
        self.assertTrue(
            (self.data_dir / "gallery" / "legacy-marker.txt").is_file()
        )
        self.assertEqual(
            (self.data_dir / "gallery" / "legacy-marker.txt").read_text(encoding="utf-8"),
            "keep-existing-gallery",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
