"""Isolated Google Drive publisher for KACA.ID AR beta.

Uses the existing GoogleDriveManager OAuth session and resumable upload helper,
but creates a separate AR namespace and grants public Reader permission only to
the explicitly selected AR assets (never to the containing folder).
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from urllib.parse import urlencode


SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{8,100}$")
REQUIRED_FILES = {
    "target_file": "target.jpg",
    "target_mind_file": "target.mind",
    "video_file": "live-photo.mp4",
}


class ArDrivePublisher:
    def __init__(self, drive_manager, web_origin: str):
        self.drive = drive_manager
        self.web_origin = str(web_origin or "").strip().rstrip("/")
        if not self.web_origin.startswith("https://"):
            raise ValueError("WebAR origin wajib menggunakan HTTPS.")
        if any(ch in self.web_origin for ch in ("?", "#")):
            raise ValueError("WebAR origin tidak boleh memuat query atau fragment.")

    @staticmethod
    def _validate_id(value, label):
        value = str(value or "").strip()
        if not SAFE_ID.fullmatch(value):
            raise ValueError(f"{label} tidak valid.")
        return value

    @staticmethod
    def _validate_aspect_ratio(value):
        ratio = float(value)
        if not 0.1 < ratio <= 10:
            raise ValueError("Rasio foto target harus lebih besar dari 0,1 dan maksimal 10.")
        return ratio

    def _grant_reader_to_file(self, file_id):
        """Share one asset only; parent AR folder remains private."""
        permissions = self.drive._api(
            "GET", f"/files/{file_id}/permissions",
            params={"fields": "permissions(id,type,role)"}
        )
        already_public = any(
            item.get("type") == "anyone" and item.get("role") == "reader"
            for item in permissions.get("permissions", [])
        )
        if not already_public:
            self.drive._api(
                "POST", f"/files/{file_id}/permissions",
                payload={"type": "anyone", "role": "reader"}
            )

    def publish(self, *, ar_id, studio_id, target_file, target_mind_file,
                video_file, target_aspect_ratio, publish_public=False):
        """Upload one AR package and return a manifest ID/QR URL.

        Public sharing is opt-in. With publish_public=False, every file stays
        private and the returned manifest cannot be read by an anonymous guest.
        """
        ar_id = self._validate_id(ar_id, "AR ID")
        studio_id = self._validate_id(studio_id, "Studio ID")
        ratio = self._validate_aspect_ratio(target_aspect_ratio)
        local_files = {
            "target_file": target_file,
            "target_mind_file": target_mind_file,
            "video_file": video_file,
        }
        for key, path in local_files.items():
            if not path or not os.path.isfile(path):
                raise FileNotFoundError(f"File AR belum tersedia: {REQUIRED_FILES[key]}")

        root = self.drive.ensure_root()
        ar_root = self.drive.ensure_folder("AR", root)
        studio_folder = self.drive.ensure_folder("Studio_" + studio_id, ar_root)
        ar_folder = self.drive.ensure_folder("AR_" + ar_id, studio_folder)

        uploaded = {}
        for key, path in local_files.items():
            result = self.drive._upload_resumable(path, ar_folder)
            if not result.get("id"):
                raise RuntimeError(f"Google Drive tidak mengembalikan ID untuk {REQUIRED_FILES[key]}.")
            uploaded[key] = result["id"]

        manifest = {
            "schema": "kaca-ar-manifest/v1",
            "ar_id": ar_id,
            "title": "KACA.ID AR Photo",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "target_file_id": uploaded["target_file"],
            "target_mind_file_id": uploaded["target_mind_file"],
            "video_file_id": uploaded["video_file"],
            "media_type": "video/mp4",
            "target_aspect_ratio": ratio,
            "playback": {"autoplay": True, "muted": True, "loop": True},
        }
        manifest_path = os.path.join(os.path.dirname(target_file), f"{ar_id}-manifest.json")
        with open(manifest_path, "w", encoding="utf-8") as handle:
            json.dump(manifest, handle, ensure_ascii=False, separators=(",", ":"))
        try:
            manifest_result = self.drive._upload_resumable(manifest_path, ar_folder)
        finally:
            try:
                os.remove(manifest_path)
            except OSError:
                pass
        manifest_id = manifest_result.get("id")
        if not manifest_id:
            raise RuntimeError("Google Drive tidak mengembalikan ID manifest AR.")

        file_ids = [uploaded["target_file"], uploaded["target_mind_file"],
                    uploaded["video_file"], manifest_id]
        if publish_public:
            for file_id in file_ids:
                self._grant_reader_to_file(file_id)

        qr_url = self.web_origin + "/?"+urlencode({"manifest": manifest_id})
        return {
            "ok": True,
            "ar_id": ar_id,
            "folder_id": ar_folder,
            "manifest_file_id": manifest_id,
            "asset_file_ids": uploaded,
            "qr_url": qr_url if publish_public else None,
            "public": bool(publish_public),
            "shared_file_count": len(file_ids) if publish_public else 0,
            "folder_is_public": False,
        }
