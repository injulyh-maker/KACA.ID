"""Read-only, additive production extension for KACA.ID Cloud Control.

This module intentionally does not replace server.py, MFA, account_upgrade,
public_site, license_upgrade, or existing gallery routes. It makes no database
schema changes, does not expose deletion routes, and never reads private keys.
Attach it only after the production server has installed its legacy routes.
"""
import datetime as dt

from fastapi import Depends, HTTPException, Query

DATE_LIMIT_DAYS = 92
QUOTA_BYTES = 2 * 1024 * 1024 * 1024


def attach(app, *, closing_sql, user_auth, admin_auth, scope_booth,
           report_today=None):
    existing = {(getattr(r, "path", None), tuple(sorted(getattr(r, "methods", ()) or ())))
                for r in app.routes}
    routes = {
        ("/api/production/studio/daily", ("GET",)),
        ("/api/production/admin/booth-storage", ("GET",)),
        ("/api/production/admin/booth-storage/{booth_id}/records", ("GET",)),
    }
    for path, methods in routes:
        if (path, methods) in existing:
            raise RuntimeError("Production extension route already installed: " + path)

    def local_today():
        if report_today:
            return report_today()
        return dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()

    def parse_dates(date_from, date_to):
        today = local_today()
        try:
            start = dt.date.fromisoformat(date_from) if date_from else today - dt.timedelta(days=29)
            end = dt.date.fromisoformat(date_to) if date_to else today
            if (date_from and start.isoformat() != date_from) or (date_to and end.isoformat() != date_to):
                raise ValueError("noncanonical")
        except ValueError:
            raise HTTPException(400, "Tanggal wajib dalam format YYYY-MM-DD.")
        if start > end or (end - start).days > DATE_LIMIT_DAYS:
            raise HTTPException(400, "Rentang maksimal 93 hari, tanggal akhir tidak boleh sebelum tanggal awal.")
        return start, end

    def query_all(con, sql, params=()):
        return [dict(row) for row in con.execute(sql, params).fetchall()]

    def tables(con):
        names = {row[0] for row in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        return names

    @app.get("/api/production/studio/daily")
    def studio_daily(booth_id: str = Query(min_length=1, max_length=128),
                     date_from: str = "", date_to: str = "",
                     scope: str = Query(default="range", pattern="^(range|all)$"),
                     user=Depends(user_auth)):
        """Isolated booth summary. scope=all aggregates the full history.

        In all mode, daily[] is intentionally empty: we do not misrepresent
        the last 93 days as an all-time daily breakdown.
        """
        if scope == "all":
            if date_from or date_to:
                raise HTTPException(400, "Mode akumulatif tidak menerima filter tanggal.")
            start = end = None
        else:
            start, end = parse_dates(date_from, date_to)
        with closing_sql() as con:
            booth = scope_booth(con, user, booth_id)
            if scope == "all":
                counts = con.execute("""
                    SELECT COUNT(*) AS sessions,
                           COALESCE(SUM(CASE WHEN verified_paid=1 THEN amount_idr ELSE 0 END),0)
                             AS verified_revenue_idr,
                           COALESCE(SUM(CASE WHEN verified_paid=0 AND amount_idr>0 THEN amount_idr ELSE 0 END),0)
                             AS estimated_idr
                    FROM sessions WHERE booth_id=?
                """, (booth_id,)).fetchone()
                return {
                    "booth_id": booth_id, "booth_name": booth["name"],
                    "scope": "all", "date_from": None, "date_to": None, "daily": [],
                    "totals": {
                        "visitors": counts["sessions"],
                        "revenue_idr": counts["verified_revenue_idr"],
                        "unverified_estimate_idr": counts["estimated_idr"],
                    }
                }
            rows = query_all(con, """
                SELECT substr(finished_at, 1, 10) AS day,
                       COUNT(*) AS sessions,
                       COALESCE(SUM(CASE WHEN verified_paid=1 THEN amount_idr ELSE 0 END),0)
                           AS verified_revenue_idr,
                       COALESCE(SUM(CASE WHEN verified_paid=0 AND amount_idr>0 THEN amount_idr ELSE 0 END),0)
                           AS estimated_idr
                FROM sessions
                WHERE booth_id=? AND finished_at>=? AND finished_at<?
                GROUP BY substr(finished_at, 1, 10) ORDER BY day
            """, (booth_id, start.isoformat(),
                  (end + dt.timedelta(days=1)).isoformat()))
        by_date = {row["day"]: row for row in rows}
        daily = []
        for number in range((end - start).days + 1):
            day = (start + dt.timedelta(days=number)).isoformat()
            record = by_date.get(day, {})
            daily.append({"day": day, "sessions": record.get("sessions", 0),
                          "verified_revenue_idr": record.get("verified_revenue_idr", 0),
                          "estimated_idr": record.get("estimated_idr", 0)})
        return {
            "booth_id": booth_id,
            "booth_name": booth["name"], "scope": "range",
            "date_from": start.isoformat(),
            "date_to": end.isoformat(),
            "daily": daily,
            "totals": {
                "visitors": sum(r["sessions"] for r in daily),
                "revenue_idr": sum(r["verified_revenue_idr"] for r in daily),
                "unverified_estimate_idr": sum(r["estimated_idr"] for r in daily),
            },
        }

    @app.get("/api/production/admin/booth-storage")
    def booth_storage(admin=Depends(admin_auth)):
        with closing_sql() as con:
            booths = query_all(con, "SELECT id,name FROM booths ORDER BY name,id")
            has_gallery = "gallery_sessions" in tables(con)
            for booth in booths:
                sessions = con.execute("""
                    SELECT COUNT(*), COALESCE(SUM(LENGTH(thumb_jpeg)),0)
                    FROM sessions WHERE booth_id=?
                """, (booth["id"],)).fetchone()
                if has_gallery:
                    gallery = con.execute("""
                        SELECT COUNT(*),
                          COALESCE(SUM(preview_bytes+archive_bytes+video_bytes),0)
                        FROM gallery_sessions WHERE booth_id=?
                    """, (booth["id"],)).fetchone()
                else:
                    gallery = (0, 0)
                booth.update(sessions=sessions[0], session_thumbnail_bytes=sessions[1],
                             gallery_sessions=gallery[0], gallery_bytes=gallery[1],
                             gallery_quota_bytes=QUOTA_BYTES)
        return {"booths": booths, "purge_enabled": False,
                "note": "Read-only. Database inti, akun, lisensi dan file media tidak diubah. Ukuran hanya media galeri cloud dan thumbnail."}

    @app.get("/api/production/admin/booth-storage/{booth_id}/records")
    def booth_records(booth_id: str, admin=Depends(admin_auth)):
        with closing_sql() as con:
            booth = con.execute("SELECT id,name FROM booths WHERE id=?", (booth_id,)).fetchone()
            if booth is None:
                raise HTTPException(404, "Booth tidak ditemukan.")
            sessions = query_all(con, """
                SELECT session_id,finished_at,mode,amount_idr,verified_paid,
                       LENGTH(thumb_jpeg) AS thumbnail_bytes
                FROM sessions WHERE booth_id=? ORDER BY finished_at DESC LIMIT 100
            """, (booth_id,))
            gallery = []
            if "gallery_sessions" in tables(con):
                gallery = query_all(con, """
                    SELECT session_id,created_at,expires_at,
                           preview_bytes,archive_bytes,video_bytes
                    FROM gallery_sessions WHERE booth_id=?
                    ORDER BY created_at DESC LIMIT 100
                """, (booth_id,))
        return {"booth": booth["name"], "sessions": sessions, "gallery": gallery,
                "note": "100 entri terbaru per kategori. Data ini tidak menyediakan fungsi penghapusan."}
