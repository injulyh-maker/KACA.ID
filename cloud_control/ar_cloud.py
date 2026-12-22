"""Isolated KACA AR Cloud beta asset API.

AR assets are stored under KACA_CLOUD_DATA_DIR/ar-assets and never share the
legacy gallery media namespace. Only booth-authenticated drafts can be changed.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import shutil
import time
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

AR_ORIGIN = "https://injulyh-maker.github.io"
AR_PAGE = "https://injulyh-maker.github.io/KACA.ID/"
AR_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,100}$")
ASSET_LIMITS = {
    "target.jpg": 20 * 1024 * 1024,
    "target.mind": 50 * 1024 * 1024,
    "live-photo.webm": 150 * 1024 * 1024,
    "live-photo.mp4": 150 * 1024 * 1024,
}
REQUIRED_ASSETS = ("target.jpg", "target.mind")
VIDEO_ASSETS = ("live-photo.webm", "live-photo.mp4")
TOTAL_LIMIT = sum(ASSET_LIMITS.values())
AR_QUOTA_BYTES = 2 * 1024 * 1024 * 1024  # per booth, includes drafts and published AR packages
CHUNK_SIZE = 1024 * 1024
# Keep a configurable reserve so AR uploads cannot exhaust the Cloud volume.
AR_MIN_FREE_BYTES = max(0, int(os.getenv("KACA_AR_MIN_FREE_BYTES", str(1024 * 1024 * 1024))))


def _now(unix):
    return int(unix())


def _ar_id(value: str) -> str:
    if not AR_ID_RE.fullmatch(value or ""):
        raise HTTPException(404, "AR tidak ditemukan")
    return value


def _asset_path(root: Path, ar_id: str, name: str) -> Path:
    if name not in ASSET_LIMITS:
        raise HTTPException(404, "Aset AR tidak ditemukan")
    folder = (root / ar_id).resolve()
    path = (folder / name).resolve()
    if path.parent != folder:
        raise HTTPException(400, "Path aset tidak valid")
    return path


def apply_cloud_response_policy(path: str, origin: str, headers):
    """Apply the Cloud-wide response policy with a narrow public AR exception.

    Public AR reads must retain their explicit public cache headers and allow
    the GitHub Pages origin to fetch media. Every other API remains no-store.
    """
    is_public_ar = path.startswith("/api/ar/v1/")
    if path.startswith("/api/") and not is_public_ar:
        headers["Cache-Control"] = "no-store"

    headers["Cross-Origin-Resource-Policy"] = (
        "cross-origin" if is_public_ar else "same-origin"
    )

    if is_public_ar:
        if origin == AR_ORIGIN:
            headers["Access-Control-Allow-Origin"] = origin
            headers["Vary"] = "Origin"
        headers["Access-Control-Allow-Methods"] = "GET, HEAD, OPTIONS"
        headers["Access-Control-Allow-Headers"] = "Range, Content-Type"
        headers["Access-Control-Expose-Headers"] = (
            "Accept-Ranges, Content-Length, Content-Range"
        )


def _cors_headers():
    return {
        "Access-Control-Allow-Origin": AR_ORIGIN,
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range, Content-Type",
        "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "Vary": "Origin",
    }


def _signature_check(name: str, prefix: bytes):
    if name == "target.jpg" and not prefix.startswith(b"\xff\xd8\xff"):
        raise HTTPException(415, "target.jpg harus berupa JPEG valid")
    if name == "live-photo.webm" and not prefix.startswith(b"\x1a\x45\xdf\xa3"):
        raise HTTPException(415, "live-photo.webm harus berupa WebM valid")
    if name == "live-photo.mp4" and (len(prefix) < 12 or prefix[4:8] != b"ftyp"):
        raise HTTPException(415, "live-photo.mp4 harus berupa MP4 valid")


def _row(closing_sql, ar_id):
    with closing_sql() as con:
        result = con.execute(
            "SELECT ar_id, booth_id, status, target_aspect_ratio, assets_json "
            "FROM ar_assets WHERE ar_id=?",
            (ar_id,),
        ).fetchone()
    return dict(result) if result else None


def attach_ar_cloud(
    app: FastAPI,
    *,
    data: Path,
    transaction,
    closing_sql,
    agent_auth,
    unix,
    audit=None,
):
    data = Path(data).resolve()
    root = (data / "ar-assets").resolve()
    root.mkdir(parents=True, exist_ok=True)

    with transaction() as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS ar_assets (
                ar_id TEXT PRIMARY KEY,
                booth_id TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'draft'
                    CHECK(status IN ('draft','published','revoked')),
                target_aspect_ratio REAL NOT NULL,
                assets_json TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL,
                published_at INTEGER
            )
        """)
        con.execute(
            "CREATE INDEX IF NOT EXISTS idx_ar_assets_booth ON ar_assets(booth_id, created_at)"
        )

    def require_draft(ar_id, booth):
        ar_id = _ar_id(ar_id)
        record = _row(closing_sql, ar_id)
        booth_id = str(booth["id"])
        if not record or record["booth_id"] != booth_id or record["status"] != "draft":
            raise HTTPException(404, "Draft AR tidak ditemukan")
        return record

    @app.post("/api/agent/ar/v1/drafts")
    async def create_draft(request: Request, booth=Depends(agent_auth)):
        try:
            body = await request.json()
            ratio = float(body.get("target_aspect_ratio"))
        except (ValueError, TypeError, AttributeError):
            raise HTTPException(400, "target_aspect_ratio wajib berupa angka")
        if not 0.1 < ratio <= 10:
            raise HTTPException(422, "Rasio target AR di luar batas")

        ar_id = secrets.token_urlsafe(24)
        folder = root / ar_id
        folder.mkdir(mode=0o750, parents=True, exist_ok=False)
        try:
            with transaction() as con:
                con.execute(
                    """INSERT INTO ar_assets
                       (ar_id, booth_id, status, target_aspect_ratio,
                        assets_json, created_at)
                       VALUES (?, ?, 'draft', ?, '{}', ?)""",
                    (ar_id, str(booth["id"]), ratio, _now(unix)),
                )
                if audit:
                    audit(con, str(booth["id"]), "ar.draft.created", str(booth["id"]), ar_id)
        except Exception:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        return {"ok": True, "ar_id": ar_id, "status": "draft"}

    @app.put("/api/agent/ar/v1/drafts/{ar_id}/assets/{asset_name}")
    async def upload_asset(
        ar_id: str,
        asset_name: str,
        request: Request,
        booth=Depends(agent_auth),
    ):
        record = require_draft(ar_id, booth)
        if asset_name not in ASSET_LIMITS:
            raise HTTPException(404, "Jenis aset AR tidak dikenal")

        declared = request.headers.get("content-length")
        if declared:
            try:
                if int(declared) > ASSET_LIMITS[asset_name]:
                    raise HTTPException(413, "Ukuran aset melebihi batas")
            except ValueError:
                raise HTTPException(400, "Content-Length tidak valid")

        destination = _asset_path(root, ar_id, asset_name)
        destination.parent.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(root).free < AR_MIN_FREE_BYTES:
            raise HTTPException(507, "Penyimpanan Cloud hampir penuh; unggahan AR dihentikan demi menjaga layanan.")
        temporary = destination.with_name(
            destination.name + "." + secrets.token_hex(12) + ".part"
        )
        total = 0
        digest = hashlib.sha256()
        prefix = bytearray()
        try:
            with temporary.open("xb") as output:
                async for chunk in request.stream():
                    if not chunk:
                        continue
                    total += len(chunk)
                    if total > ASSET_LIMITS[asset_name]:
                        raise HTTPException(413, "Ukuran aset melebihi batas")
                    if shutil.disk_usage(root).free - len(chunk) < AR_MIN_FREE_BYTES:
                        raise HTTPException(507, "Unggahan AR dihentikan karena batas ruang kosong Cloud tercapai.")
                    if len(prefix) < 32:
                        prefix.extend(chunk[:32 - len(prefix)])
                    digest.update(chunk)
                    output.write(chunk)
                output.flush()
                os.fsync(output.fileno())

            if total == 0:
                raise HTTPException(400, "File aset kosong")
            _signature_check(asset_name, bytes(prefix))

            # Re-check ownership/status inside the write transaction. This avoids
            # accepting a late upload after another request has published the draft.
            with transaction() as con:
                current = con.execute(
                    "SELECT booth_id,status,assets_json FROM ar_assets WHERE ar_id=?",
                    (ar_id,),
                ).fetchone()
                if (not current or current["booth_id"] != str(booth["id"])
                        or current["status"] != "draft"):
                    raise HTTPException(409, "Draft AR sudah tidak dapat diubah")

                metadata = json.loads(current["assets_json"] or "{}")
                previous = int(metadata.get(asset_name, {}).get("size", 0))
                aggregate = sum(int(item.get("size", 0)) for item in metadata.values())
                if aggregate - previous + total > TOTAL_LIMIT:
                    raise HTTPException(413, "Total aset AR melebihi batas")
                if asset_name in VIDEO_ASSETS and any(
                    name in metadata for name in VIDEO_ASSETS if name != asset_name
                ):
                    raise HTTPException(409, "Draft AR hanya boleh memakai satu format video.")

                booth_rows = con.execute(
                    "SELECT assets_json FROM ar_assets WHERE booth_id=?",
                    (str(booth["id"]),),
                ).fetchall()
                booth_used = 0
                for booth_row in booth_rows:
                    try:
                        booth_metadata = json.loads(booth_row["assets_json"] or "{}")
                        booth_used += sum(int(item.get("size", 0)) for item in booth_metadata.values())
                    except (TypeError, ValueError, AttributeError):
                        continue
                if booth_used - previous + total > AR_QUOTA_BYTES:
                    raise HTTPException(413, "Kuota penyimpanan AR booth telah tercapai.")

                os.replace(temporary, destination)
                metadata[asset_name] = {
                    "size": total,
                    "sha256": digest.hexdigest(),
                    "uploaded_at": _now(unix),
                }
                con.execute(
                    "UPDATE ar_assets SET assets_json=? WHERE ar_id=? AND status='draft'",
                    (json.dumps(metadata, separators=(",", ":")), ar_id),
                )

            return {
                "ok": True,
                "asset": asset_name,
                "size": total,
                "sha256": digest.hexdigest(),
            }
        finally:
            temporary.unlink(missing_ok=True)

    @app.post("/api/agent/ar/v1/drafts/{ar_id}/publish")
    async def publish_draft(ar_id: str, booth=Depends(agent_auth)):
        record = require_draft(ar_id, booth)
        metadata = json.loads(record["assets_json"] or "{}")

        # A package must include the target image, MindAR data, and one
        # browser-playable video format. Windows prefers WebM; Android camera
        # capture commonly produces H.264 MP4.
        video_asset = next((name for name in VIDEO_ASSETS
                            if name in metadata and _asset_path(root, ar_id, name).is_file()), None)
        if not video_asset:
            raise HTTPException(409, "Aset video AR (WebM atau MP4) belum tersedia")
        required_assets = REQUIRED_ASSETS + (video_asset,)
        for name in required_assets:
            item = metadata.get(name)
            path = _asset_path(root, ar_id, name)
            if not item or not path.is_file():
                raise HTTPException(409, f"Aset wajib belum tersedia: {name}")
            if path.stat().st_size != int(item.get("size", -1)):
                raise HTTPException(409, f"Ukuran aset tidak cocok: {name}")
            digest = hashlib.sha256()
            with path.open("rb") as source:
                for chunk in iter(lambda: source.read(CHUNK_SIZE), b""):
                    digest.update(chunk)
            if not secrets.compare_digest(digest.hexdigest(), item.get("sha256", "")):
                raise HTTPException(409, f"Checksum aset tidak cocok: {name}")

        with transaction() as con:
            changed = con.execute(
                """UPDATE ar_assets SET status='published', published_at=?
                   WHERE ar_id=? AND booth_id=? AND status='draft'""",
                (_now(unix), ar_id, str(booth["id"])),
            ).rowcount
            if changed != 1:
                raise HTTPException(409, "Draft AR sudah berubah")
            if audit:
                audit(con, str(booth["id"]), "ar.published", str(booth["id"]), ar_id)

        return {
            "ok": True,
            "ar_id": ar_id,
            "status": "published",
            "url": f"{AR_PAGE}?ar={ar_id}",
        }

    @app.delete("/api/agent/ar/v1/drafts/{ar_id}")
    async def delete_draft(ar_id: str, booth=Depends(agent_auth)):
        require_draft(ar_id, booth)
        with transaction() as con:
            deleted = con.execute(
                "DELETE FROM ar_assets WHERE ar_id=? AND booth_id=? AND status='draft'",
                (ar_id, str(booth["id"])),
            ).rowcount
            if deleted != 1:
                raise HTTPException(409, "Draft AR sudah berubah")
            if audit:
                audit(con, str(booth["id"]), "ar.draft.deleted", str(booth["id"]), ar_id)
        shutil.rmtree(root / ar_id, ignore_errors=True)
        return {"ok": True, "deleted": True}

    @app.post("/api/agent/ar/v1/published/{ar_id}/revoke")
    async def revoke_published(ar_id: str, booth=Depends(agent_auth)):
        ar_id = _ar_id(ar_id)
        record = _row(closing_sql, ar_id)
        if (not record or record["booth_id"] != str(booth["id"])
                or record["status"] != "published"):
            raise HTTPException(404, "AR terbit tidak ditemukan")
        with transaction() as con:
            changed = con.execute(
                "UPDATE ar_assets SET status='revoked' WHERE ar_id=? AND booth_id=? AND status='published'",
                (ar_id, str(booth["id"])),
            ).rowcount
            if changed != 1:
                raise HTTPException(409, "Status publikasi AR sudah berubah")
            if audit:
                audit(con, str(booth["id"]), "ar.revoked", str(booth["id"]), ar_id)
        folder = root / ar_id
        shutil.rmtree(folder, ignore_errors=True)
        if not folder.exists():
            with transaction() as con:
                con.execute("UPDATE ar_assets SET assets_json='{}' WHERE ar_id=? AND status='revoked'", (ar_id,))
        return {"ok": True, "revoked": True}

    @app.get("/api/ar/v1/{ar_id}/manifest")
    async def public_manifest(ar_id: str):
        ar_id = _ar_id(ar_id)
        record = _row(closing_sql, ar_id)
        if not record or record["status"] != "published":
            raise HTTPException(404, "AR tidak ditemukan")
        assets = json.loads(record["assets_json"] or "{}")
        media_asset = next((name for name in VIDEO_ASSETS if name in assets), None)
        if not media_asset:
            raise HTTPException(404, "Video AR tidak ditemukan")
        return JSONResponse(
            {
                "schema": "kaca-ar-manifest/v2",
                "ar_id": ar_id,
                "target_aspect_ratio": float(record["target_aspect_ratio"]),
                "media_asset": media_asset,
                "playback": {"loop": True, "muted": True},
            },
            headers={
                **_cors_headers(),
                "Cache-Control": "public, max-age=60",
            },
        )

    @app.options("/api/ar/v1/{ar_id}/assets/{asset_name}")
    async def public_asset_options(ar_id: str, asset_name: str):
        if asset_name not in ASSET_LIMITS:
            raise HTTPException(404, "Aset AR tidak ditemukan")
        return Response(status_code=204, headers=_cors_headers())

    async def send_asset(ar_id: str, asset_name: str, request: Request):
        ar_id = _ar_id(ar_id)
        if asset_name not in ASSET_LIMITS:
            raise HTTPException(404, "Aset AR tidak ditemukan")
        record = _row(closing_sql, ar_id)
        if not record or record["status"] != "published":
            raise HTTPException(404, "Aset AR tidak ditemukan")

        metadata = json.loads(record["assets_json"] or "{}")
        if asset_name not in metadata:
            raise HTTPException(404, "Aset AR tidak ditemukan")
        path = _asset_path(root, ar_id, asset_name)
        if not path.is_file():
            raise HTTPException(404, "Aset AR tidak ditemukan")

        size = path.stat().st_size
        mime = {
            "target.jpg": "image/jpeg",
            "target.mind": "application/octet-stream",
            "live-photo.webm": "video/webm",
            "live-photo.mp4": "video/mp4",
        }[asset_name]
        headers = {
            **_cors_headers(),
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=3600",
            "X-Content-Type-Options": "nosniff",
        }
        start, end, status = 0, size - 1, 200
        wanted = request.headers.get("range")
        if wanted:
            match = re.fullmatch(r"bytes=(\d*)-(\d*)", wanted.strip())
            if not match or size == 0:
                return Response(status_code=416, headers={
                    **headers, "Content-Range": f"bytes */{size}"
                })
            first, last = match.groups()
            if first:
                start = int(first)
                end = int(last) if last else size - 1
            elif last:
                suffix = int(last)
                if suffix <= 0:
                    return Response(status_code=416, headers={
                        **headers, "Content-Range": f"bytes */{size}"
                    })
                start = max(0, size - suffix)
                end = size - 1
            else:
                return Response(status_code=416, headers={
                    **headers, "Content-Range": f"bytes */{size}"
                })
            if start >= size or end < start:
                return Response(status_code=416, headers={
                    **headers, "Content-Range": f"bytes */{size}"
                })
            end = min(end, size - 1)
            status = 206
            headers["Content-Range"] = f"bytes {start}-{end}/{size}"

        length = max(0, end - start + 1)
        headers["Content-Length"] = str(length)
        if request.method == "HEAD":
            return Response(status_code=status, media_type=mime, headers=headers)

        def chunks():
            with path.open("rb") as source:
                source.seek(start)
                remaining = length
                while remaining:
                    chunk = source.read(min(CHUNK_SIZE, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
                    yield chunk

        return StreamingResponse(
            chunks(), status_code=status, media_type=mime, headers=headers
        )

    @app.get("/api/ar/v1/{ar_id}/assets/{asset_name}")
    async def public_asset_get(ar_id: str, asset_name: str, request: Request):
        return await send_asset(ar_id, asset_name, request)

    @app.head("/api/ar/v1/{ar_id}/assets/{asset_name}")
    async def public_asset_head(ar_id: str, asset_name: str, request: Request):
        return await send_asset(ar_id, asset_name, request)
