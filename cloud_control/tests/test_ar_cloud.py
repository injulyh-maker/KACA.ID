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

from cloud_control.ar_cloud import AR_PAGE, attach_ar_cloud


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

if __name__ == "__main__":
    unittest.main(verbosity=2)
