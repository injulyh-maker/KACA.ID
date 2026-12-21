import json
import os
import tempfile
import unittest

from backend.ar_drive import ArDrivePublisher


class FakeDrive:
    def __init__(self):
        self.calls = []
        self.uploaded = 0
        self.permissions = {}

    def ensure_root(self):
        return "root-folder-id"

    def ensure_folder(self, name, parent_id=None):
        self.calls.append(("folder", name, parent_id))
        return "folder-" + name

    def _upload_resumable(self, path, parent_id):
        self.uploaded += 1
        file_id = f"drive-file-id-{self.uploaded:03d}"
        self.calls.append(("upload", os.path.basename(path), parent_id, file_id))
        return {"id": file_id}

    def _api(self, method, path, payload=None, params=None):
        self.calls.append((method, path, payload))
        if method == "GET":
            return {"permissions": self.permissions.get(path, [])}
        if method == "POST":
            self.permissions.setdefault(path, []).append(
                {"type": payload["type"], "role": payload["role"]}
            )
            return {"id": "permission-id"}
        raise AssertionError(method)


class ArDrivePublisherTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.paths = []
        for name in ("target.jpg", "target.mind", "live-photo.mp4"):
            path = os.path.join(self.tmp.name, name)
            with open(path, "wb") as f:
                f.write(b"test-ar-asset")
            self.paths.append(path)
        self.drive = FakeDrive()
        self.publisher = ArDrivePublisher(self.drive, "https://ar.kaca.id")

    def tearDown(self):
        self.tmp.cleanup()

    def publish(self, public=False):
        return self.publisher.publish(
            ar_id="ar_test_0001",
            studio_id="studio_0001",
            target_file=self.paths[0],
            target_mind_file=self.paths[1],
            video_file=self.paths[2],
            target_aspect_ratio=16 / 9,
            publish_public=public,
        )

    def test_private_is_default_and_folder_never_shared(self):
        result = self.publish()
        self.assertFalse(result["public"])
        self.assertIsNone(result["qr_url"])
        self.assertFalse(any(call[0] == "POST" for call in self.drive.calls))
        self.assertFalse(result["folder_is_public"])

    def test_public_mode_shares_four_files_not_folder(self):
        result = self.publish(public=True)
        posts = [call for call in self.drive.calls if call[0] == "POST"]
        self.assertEqual(len(posts), 4)
        self.assertTrue(all(call[1].startswith("/files/drive-file-id-") for call in posts))
        self.assertIn("manifest=", result["qr_url"])
        self.assertEqual(result["shared_file_count"], 4)
        self.assertFalse(result["folder_is_public"])

    def test_rejects_insecure_web_origin_and_bad_ids(self):
        with self.assertRaises(ValueError):
            ArDrivePublisher(self.drive, "http://ar.kaca.id")
        with self.assertRaises(ValueError):
            self.publisher.publish(
                ar_id="../private", studio_id="studio_0001",
                target_file=self.paths[0], target_mind_file=self.paths[1],
                video_file=self.paths[2], target_aspect_ratio=1.7,
            )

    def test_rejects_missing_assets(self):
        with self.assertRaises(FileNotFoundError):
            self.publisher.publish(
                ar_id="ar_test_0001", studio_id="studio_0001",
                target_file=self.paths[0], target_mind_file=self.paths[1],
                video_file=os.path.join(self.tmp.name, "missing.mp4"),
                target_aspect_ratio=1.7,
            )


if __name__ == "__main__":
    unittest.main()
