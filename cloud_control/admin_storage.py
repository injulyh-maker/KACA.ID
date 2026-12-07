"""Super-admin scoped storage management.

Only session analytics and gallery-media metadata are removable. User accounts,
license bindings, booth identity, settings and audit records are never touched.
Every purge requires a typed booth-name confirmation and a durable private export.
"""
import base64
import json
import os
import uuid
import re
import shutil
from pathlib import Path

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

GALLERY_FIELDS = ("preview", "archive", "video")
QUOTA = 2 * 1024 * 1024 * 1024
# This cleanup feature must never become writable merely from deploying new code.
# Explicit server-operator opt-in requires backup verification and a maintenance window.
PURGE_ENABLED = (os.getenv("KACA_CLOUD_ENABLE_ADMIN_PURGE", "0").strip() == "1"
                 and os.getenv("KACA_CLOUD_ADMIN_PURGE_BACKUP_VERIFIED", "0").strip() == "1")


class PurgeRequest(BaseModel):
    confirm_name: str = Field(min_length=1, max_length=90)
    delete_sessions: bool = False
    delete_gallery: bool = False


def attach_admin_storage(app, *, data, transaction, closing_sql, admin_auth, audit, unix):
    root = Path(data).resolve()
    media = (root / "gallery-media").resolve()
    backups = (root / "admin-data-exports").resolve()
    backups.mkdir(mode=0o700, parents=True, exist_ok=True)
    try:
        os.chmod(backups, 0o700)
    except OSError:
        pass
    with transaction() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS booth_data_purges(
          id TEXT PRIMARY KEY, booth_id TEXT NOT NULL, booth_name TEXT NOT NULL,
          actor TEXT NOT NULL, created_at INTEGER NOT NULL,
          sessions_deleted INTEGER NOT NULL, gallery_deleted INTEGER NOT NULL,
          media_files_deleted INTEGER NOT NULL DEFAULT 0,
          media_files_failed INTEGER NOT NULL DEFAULT 0,
          export_file TEXT NOT NULL
        )""")

    def existing_booth(db, booth_id):
        if not re.fullmatch(r"[a-f0-9]{32}", booth_id):
            raise HTTPException(404, "Booth tidak ditemukan.")
        row = db.execute("SELECT id,name,owner_id FROM booths WHERE id=?", (booth_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Booth tidak ditemukan.")
        return dict(row)

    def stats(db, booth_id):
        sessions = db.execute(
            "SELECT COUNT(*),COALESCE(SUM(LENGTH(thumb_jpeg)),0) FROM sessions WHERE booth_id=?",
            (booth_id,)).fetchone()
        gallery = db.execute(
            """SELECT COUNT(*),COALESCE(SUM(preview_bytes+archive_bytes+video_bytes),0)
               FROM gallery_sessions WHERE booth_id=?""", (booth_id,)).fetchone()
        return {"sessions": sessions[0], "session_thumbnail_bytes": sessions[1],
                "gallery_sessions": gallery[0], "gallery_bytes": gallery[1],
                "gallery_quota_bytes": QUOTA}

    @app.get("/api/admin/booth-storage")
    def list_storage(u=Depends(admin_auth)):
        with closing_sql() as db:
            booths = [dict(r) for r in db.execute("SELECT id,name FROM booths ORDER BY name,id")]
            for booth in booths:
                booth.update(stats(db, booth["id"]))
        return {"booths": booths, "purge_enabled": PURGE_ENABLED, "note": "Kuota dan ukuran mengacu pada arsip galeri web serta thumbnail sesi di cloud; bukan disk lokal PC booth atau ukuran penuh SQLite."}

    @app.get("/api/admin/booth-storage/history")
    def history(u=Depends(admin_auth)):
        with closing_sql() as db:
            records = [dict(r) for r in db.execute(
                """SELECT id,booth_id,booth_name,actor,created_at,sessions_deleted,
                   gallery_deleted,media_files_deleted,media_files_failed
                   FROM booth_data_purges ORDER BY created_at DESC LIMIT 100""")]
        return {"items": records}

    @app.get("/api/admin/booth-storage/{booth_id}/records")
    def stored_records(booth_id:str, u=Depends(admin_auth)):
        with closing_sql() as db:
            booth=existing_booth(db,booth_id)
            session_rows=[dict(r) for r in db.execute(
                """SELECT session_id,finished_at,mode,amount_idr,verified_paid,
                   LENGTH(thumb_jpeg) thumbnail_bytes FROM sessions WHERE booth_id=?
                   ORDER BY finished_at DESC LIMIT 100""",(booth_id,))]
            gallery_rows=[dict(r) for r in db.execute(
                """SELECT session_id,created_at,expires_at,
                   preview_bytes,archive_bytes,video_bytes FROM gallery_sessions
                   WHERE booth_id=? ORDER BY created_at DESC LIMIT 100""",(booth_id,))]
        return {"booth":booth["name"],"sessions":session_rows,"gallery":gallery_rows,
                "note":"Maksimal 100 catatan terbaru per kategori. Data sensitif dan isi media tidak disertakan."}

    @app.post("/api/admin/booth-storage/{booth_id}/purge")
    def purge(booth_id: str, body: PurgeRequest, u=Depends(admin_auth)):
        if not PURGE_ENABLED:
            raise HTTPException(503, "Pembersihan data dinonaktifkan pada server ini sampai backup dan prosedur pemulihan produksi diverifikasi.")
        if not body.delete_sessions and not body.delete_gallery:
            raise HTTPException(400, "Pilih jenis data yang akan dibersihkan.")
        with transaction() as db:
            booth = existing_booth(db, booth_id)
            # Do not invalidate a customer's active share link during a booth session.
            last_seen=db.execute("SELECT last_seen FROM booths WHERE id=?",(booth_id,)).fetchone()[0]
            if last_seen > unix()-90:
                raise HTTPException(409,"Booth masih online. Putuskan sinkronisasi booth sebelum membersihkan data.")
            if body.confirm_name != booth["name"]:
                raise HTTPException(400, "Nama konfirmasi tidak cocok. Tidak ada data yang dihapus.")

            # Keep the database transaction locked across snapshot and deletion.
            sessions = []
            gallery = []
            if body.delete_sessions:
                for row in db.execute("SELECT * FROM sessions WHERE booth_id=?", (booth_id,)):
                    entry = dict(row)
                    if entry.get("thumb_jpeg") is not None:
                        entry["thumb_jpeg"] = base64.b64encode(entry["thumb_jpeg"]).decode("ascii")
                    sessions.append(entry)
            if body.delete_gallery:
                gallery = [dict(r) for r in db.execute(
                    "SELECT * FROM gallery_sessions WHERE booth_id=?", (booth_id,))]
            # Refuse a cleanup if there is insufficient room for a private
            # recoverable export. Gallery media move on the same filesystem.
            snapshot_size = sum(
                len(row.get("thumb_jpeg") or "") + 1024
                for row in sessions
            ) + 4096 * len(gallery)
            free_bytes = shutil.disk_usage(backups).free
            if free_bytes < max(512 * 1024 * 1024, snapshot_size * 3):
                raise HTTPException(
                    507, "Ruang disk tidak cukup untuk arsip pemulihan. Pembersihan dibatalkan.")
            reference = uuid.uuid4().hex
            archive = backups / (reference + ".json")
            archive_tmp = backups / (reference + ".tmp")
            payload = {"id": reference, "booth": booth, "created_at": unix(),
                       "sessions": sessions, "gallery_sessions": gallery}
            try:
                with archive_tmp.open("x", encoding="utf-8") as out:
                    os.chmod(archive_tmp, 0o600)
                    json.dump(payload, out, ensure_ascii=False)
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(archive_tmp, archive)
                if body.delete_sessions:
                    db.execute("DELETE FROM sessions WHERE booth_id=?", (booth_id,))
                if body.delete_gallery:
                    db.execute("DELETE FROM gallery_sessions WHERE booth_id=?", (booth_id,))
                db.execute("""INSERT INTO booth_data_purges
                  (id,booth_id,booth_name,actor,created_at,sessions_deleted,
                   gallery_deleted,export_file) VALUES(?,?,?,?,?,?,?,?)""",
                   (reference,booth_id,booth["name"],u["id"],unix(),
                    len(sessions),len(gallery),archive.name))
                audit(db, u["id"], "admin.booth_data_purge", booth_id,
                      "export=" + reference + "; sessions=" + str(len(sessions)) +
                      "; gallery=" + str(len(gallery)))
            except Exception:
                archive_tmp.unlink(missing_ok=True)
                # Database rollback is automatic; leave any exported snapshot as recovery evidence.
                raise

        # Files are unlinked only after database commit and only from their booth directory.
        booth_directory = (media / booth_id).resolve()
        removed, failed = 0, 0
        recovery_media = (backups / (reference + "-media")).resolve()
        if gallery:
            recovery_media.mkdir(mode=0o700, exist_ok=False)
            os.chmod(recovery_media, 0o700)
        for row in gallery:
            for kind in GALLERY_FIELDS:
                name = row.get(kind + "_path")
                if not name:
                    continue
                candidate = (media / name).resolve()
                if candidate.parent != booth_directory or not candidate.is_file():
                    failed += 1
                    continue
                try:
                    # Keep complete media in a private quarantine, not public gallery.
                    # Preserving the original filename makes manual recovery possible.
                    destination = recovery_media / candidate.name
                    if destination.exists():
                        failed += 1
                        continue
                    os.replace(candidate, destination)
                    removed += 1
                except OSError:
                    failed += 1
        with transaction() as db:
            db.execute("""UPDATE booth_data_purges SET media_files_deleted=?,
                          media_files_failed=? WHERE id=?""",(removed,failed,reference))
        return {"ok": True, "export_id": reference, "sessions_deleted": len(sessions),
                "gallery_deleted": len(gallery), "media_files_deleted": removed,
                "media_files_failed": failed,
                "note": "Data sesi dicadangkan dalam JSON privat dan media dipindahkan ke karantina pemulihan privat, tidak langsung dimusnahkan. Akun, lisensi, booth, konfigurasi dan audit tetap utuh."}
