"""Isolated read-only compatibility tests for production studio extension."""
import datetime as dt
import sqlite3
import tempfile
import unittest
from contextlib import contextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from cloud_control.production_studio_extension import attach


class ProductionExtensionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Path(self.tmp.name) / "test.sqlite3"
        with sqlite3.connect(self.db) as db:
            db.executescript("""
                CREATE TABLE booths(id TEXT PRIMARY KEY,name TEXT,owner_id TEXT);
                CREATE TABLE sessions(booth_id TEXT,session_id TEXT,finished_at TEXT,
                mode TEXT,amount_idr INTEGER,verified_paid INTEGER,thumb_jpeg BLOB);
                CREATE TABLE gallery_sessions(booth_id TEXT,session_id TEXT,created_at INTEGER,
                expires_at INTEGER,preview_bytes INTEGER,archive_bytes INTEGER,video_bytes INTEGER);
            """)
            db.executemany("INSERT INTO booths VALUES(?,?,?)",[
                ("booth-1","Studio 1","owner-1"),("booth-2","Studio 2","owner-2")])
            db.executemany("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)",[
                ("booth-1","a","2026-12-06T11:00:00","PHOTO",25000,1,b"abc"),
                ("booth-1","b","2026-12-07T12:00:00","PHOTO",50000,0,None),
                ("booth-2","c","2026-12-07T12:00:00","PHOTO",75000,1,None)])
            db.execute("INSERT INTO gallery_sessions VALUES(?,?,?,?,?,?,?)",
                       ("booth-1","z",1796550000,1796650000,10,20,30))

        @contextmanager
        def closing_sql():
            with sqlite3.connect(self.db) as conn:
                conn.row_factory=sqlite3.Row
                yield conn

        def user_auth():
            return {"id":"owner-1","role":"user"}

        def admin_auth():
            raise HTTPException(403,"Hanya Super Admin")

        def scope_booth(db,user,booth_id):
            row=db.execute("SELECT * FROM booths WHERE id=?",(booth_id,)).fetchone()
            if row is None or row["owner_id"]!=user["id"]:
                raise HTTPException(404,"Booth tidak ada")
            return dict(row)

        self.app=FastAPI()
        attach(self.app,closing_sql=closing_sql,user_auth=user_auth,
               admin_auth=admin_auth,scope_booth=scope_booth,
               report_today=lambda:dt.date(2026,12,7))
        self.client=TestClient(self.app)

    def tearDown(self):
        self.client.close()
        self.tmp.cleanup()

    def test_revenue_isolation(self):
        result=self.client.get("/api/production/studio/daily",
                               params={"booth_id":"booth-1","date_from":"2026-12-06",
                                       "date_to":"2026-12-07"})
        self.assertEqual(result.status_code,200,result.text)
        self.assertEqual(result.json()["totals"]["visitors"],2)
        self.assertEqual(result.json()["totals"]["revenue_idr"],25000)
        self.assertEqual(result.json()["totals"]["unverified_estimate_idr"],50000)
        self.assertEqual(self.client.get("/api/production/studio/daily",
                          params={"booth_id":"booth-2"}).status_code,404)

    def test_today_and_all_time_are_distinct(self):
        url="/api/production/studio/daily"
        today=self.client.get(url,params={
            "booth_id":"booth-1","date_from":"2026-12-07","date_to":"2026-12-07"})
        self.assertEqual(today.status_code,200,today.text)
        self.assertEqual(today.json()["totals"]["visitors"],1)
        self.assertEqual(today.json()["totals"]["revenue_idr"],0)
        self.assertEqual(today.json()["totals"]["unverified_estimate_idr"],50000)
        aggregate=self.client.get(url,params={"booth_id":"booth-1","scope":"all"})
        self.assertEqual(aggregate.status_code,200,aggregate.text)
        self.assertEqual(aggregate.json()["totals"]["visitors"],2)
        self.assertEqual(aggregate.json()["totals"]["revenue_idr"],25000)
        self.assertEqual(aggregate.json()["daily"],[])
        self.assertIsNone(aggregate.json()["date_from"])
        self.assertEqual(self.client.get(url,params={
            "booth_id":"booth-1","scope":"all","date_from":"2026-12-07"}).status_code,400)
        self.assertEqual(self.client.get(url,params={
            "booth_id":"booth-2","scope":"all"}).status_code,404)

    def test_date_limits(self):
        endpoint="/api/production/studio/daily"
        self.assertEqual(self.client.get(endpoint,
                          params={"booth_id":"booth-1","date_from":"2025-01-01",
                                  "date_to":"2026-12-07"}).status_code,400)
        self.assertEqual(self.client.get(endpoint,
                          params={"booth_id":"booth-1","date_from":"2026-12-08",
                                  "date_to":"2026-12-07"}).status_code,400)

    def test_admin_endpoints_denied_to_owner(self):
        for path in ("/api/production/admin/booth-storage",
                     "/api/production/admin/booth-storage/booth-1/records"):
            self.assertEqual(self.client.get(path).status_code,403)

    def test_no_mutation_routes(self):
        self.assertFalse(any("DELETE" in (r.methods or set()) for r in self.app.routes))
        self.assertEqual(self.client.post(
            "/api/production/admin/booth-storage/booth-1/purge").status_code,404)

if __name__=="__main__":
    unittest.main()
