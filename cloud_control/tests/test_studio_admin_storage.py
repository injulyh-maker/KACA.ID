"""Cloud studio revenue isolation and safe superadmin data cleanup tests."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient


class AdminStorageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary=tempfile.TemporaryDirectory()
        os.environ["KACA_CLOUD_DATA_DIR"]=cls.temporary.name
        sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
        from cloud_control import server
        cls.server=server
        server.mail_enabled=lambda: True
        server.send_security_mail=lambda *args,**kwargs: None
        cls.client=TestClient(server.app)
        server.create_superadmin("admin-storage@kaca.test","Storage Admin","AdminSecurePassword123!")
        login=cls.client.post("/api/auth/login",json={"email":"admin-storage@kaca.test","password":"AdminSecurePassword123!"})
        assert login.status_code==200,login.text
        cls.admin={"Authorization":"Bearer "+login.json()["token"]}
        register=cls.client.post("/api/auth/register",json={
            "name":"Customer","email":"storage-owner@kaca.test","password":"CustomerSecure12345!"})
        assert register.status_code==200,register.text
        with server.transaction() as con:
            con.execute("UPDATE users SET email_verified_at=? WHERE email=?",(server.unix(),"storage-owner@kaca.test"))
        owner=cls.client.post("/api/auth/login",json={"email":"storage-owner@kaca.test","password":"CustomerSecure12345!"})
        cls.owner={"Authorization":"Bearer "+owner.json()["token"]}
        license_result=cls.client.post("/api/admin/licenses",headers=cls.admin,json={
            "owner_email":"storage-owner@kaca.test","days":90}).json()
        activated=cls.client.post("/api/booths/activate",headers=cls.owner,json={
            "license_code":license_result["code"],"device_id":"STORAGE-TEST-PC-12345","name":"Studio Poso"})
        assert activated.status_code==200,activated.text
        cls.booth=activated.json()["booth_id"]
        cls.license=license_result["id"]
        with server.transaction() as con:
            con.execute("INSERT INTO sessions(booth_id,session_id,finished_at,mode,amount_idr,verified_paid,thumb_jpeg) VALUES(?,?,?,?,?,?,?)",
                        (cls.booth,"studio_a","2026-12-06T10:15:00","PHOTO",25000,1,b"jpeg"))
            con.execute("INSERT INTO sessions(booth_id,session_id,finished_at,mode,amount_idr,verified_paid) VALUES(?,?,?,?,?,?)",
                        (cls.booth,"studio_b","2026-12-07T09:15:00","PHOTO",50000,0))
            con.execute("INSERT INTO gallery_sessions(booth_id,session_id,token,mode,created_at,expires_at,preview_bytes) VALUES(?,?,?,?,?,?,?)",
                        (cls.booth,"gallery_a","testtoken-"+cls.booth,"PHOTO",server.unix(),server.unix()+86400,123))
            con.execute("UPDATE booths SET last_seen=0 WHERE id=?",(cls.booth,))

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.temporary.cleanup()

    def test_01_daily_revenue_and_access(self):
        query="/api/analytics/daily?booth_id="+self.booth+"&date_from=2026-12-06&date_to=2026-12-07"
        report=self.client.get(query,headers=self.owner)
        self.assertEqual(report.status_code,200,report.text)
        self.assertEqual(report.json()["totals"]["visitors"],2)
        self.assertEqual(report.json()["totals"]["revenue_idr"],25000)
        self.assertEqual(report.json()["totals"]["unverified_estimate_idr"],50000)
        self.assertEqual(self.client.get(query.replace("2026-12-07","2027-12-07"),headers=self.owner).status_code,400)
        self.assertEqual(self.client.get("/api/admin/booth-storage",headers=self.owner).status_code,403)

    def test_015_missing_media_blocks_delete_without_partial_changes(self):
        from cloud_control import admin_storage
        original=admin_storage.PURGE_ENABLED
        admin_storage.PURGE_ENABLED=True
        try:
            with self.server.transaction() as con:
                con.execute("UPDATE gallery_sessions SET preview_path=? WHERE booth_id=?",
                            (self.booth+"/nonexistent-preview.jpg",self.booth))
            response=self.client.post(
                "/api/admin/booth-storage/"+self.booth+"/purge",
                headers=self.admin,
                json={"confirm_name":"Studio Poso","delete_gallery":True})
            self.assertEqual(response.status_code,409,response.text)
            with self.server.closing_sql() as con:
                self.assertEqual(con.execute(
                    "SELECT COUNT(*) FROM gallery_sessions WHERE booth_id=?",
                    (self.booth,)).fetchone()[0],1)
                con.execute("UPDATE gallery_sessions SET preview_path=NULL WHERE booth_id=?",
                            (self.booth,))
                con.commit()
        finally:
            admin_storage.PURGE_ENABLED=original

    def test_016_prepare_real_media_for_quarantine(self):
        from cloud_control import server
        media=Path(self.temporary.name)/"gallery-media"/self.booth
        media.mkdir(parents=True,exist_ok=True)
        (media/"gallery-a-preview.jpg").write_bytes(b"valid-test-image")
        with server.transaction() as con:
            con.execute(
                "UPDATE gallery_sessions SET preview_path=?,preview_bytes=? WHERE booth_id=?",
                (self.booth+"/gallery-a-preview.jpg",16,self.booth))
        self.assertTrue((media/"gallery-a-preview.jpg").is_file())

    def test_02_safe_purge_requires_name_and_preserves_core(self):
        url="/api/admin/booth-storage/"+self.booth+"/purge"
        from cloud_control import admin_storage
        self.assertFalse(admin_storage.PURGE_ENABLED, "Destructive cleanup must default to disabled")
        self.assertFalse(self.client.get("/api/admin/booth-storage",headers=self.admin).json()["purge_enabled"])
        self.assertEqual(self.client.post(url,headers=self.admin,json={
            "confirm_name":"Studio Poso","delete_sessions":True}).status_code,503)
        # CI is an isolated throwaway database; opt-in explicitly to exercise the purge flow.
        admin_storage.PURGE_ENABLED=True
        self.assertEqual(self.client.post(url,headers=self.owner,json={
            "confirm_name":"Studio Poso","delete_sessions":True}).status_code,403)
        self.assertEqual(self.client.post(url,headers=self.admin,json={
            "confirm_name":"incorrect","delete_sessions":True}).status_code,400)
        self.assertEqual(self.client.get("/api/admin/booth-storage/"+self.booth+"/records",headers=self.admin).json()["sessions"][0]["session_id"],"studio_b")
        response=self.client.post(url,headers=self.admin,json={
            "confirm_name":"Studio Poso","delete_sessions":True,"delete_gallery":True})
        self.assertEqual(response.status_code,200,response.text)
        body=response.json()
        self.assertEqual(body["sessions_deleted"],2)
        self.assertEqual(body["gallery_deleted"],1)
        self.assertEqual(body["media_files_deleted"],1)
        self.assertEqual(body["media_files_failed"],0)
        backup=Path(self.temporary.name)/"admin-data-exports"/(body["export_id"]+".json")
        self.assertTrue(backup.is_file())
        self.assertTrue((Path(self.temporary.name)/"admin-data-exports"/(body["export_id"]+"-media")/"gallery-a-preview.jpg").is_file())
        self.assertFalse((Path(self.temporary.name)/"gallery-media"/self.booth/"gallery-a-preview.jpg").exists())
        self.assertNotIn("password_hash",backup.read_text("utf-8"))
        with self.server.closing_sql() as con:
            self.assertEqual(con.execute("SELECT COUNT(*) FROM sessions WHERE booth_id=?",(self.booth,)).fetchone()[0],0)
            self.assertEqual(con.execute("SELECT COUNT(*) FROM gallery_sessions WHERE booth_id=?",(self.booth,)).fetchone()[0],0)
            self.assertEqual(con.execute("SELECT COUNT(*) FROM booths WHERE id=?",(self.booth,)).fetchone()[0],1)
            self.assertEqual(con.execute("SELECT COUNT(*) FROM licenses WHERE id=?",(self.license,)).fetchone()[0],1)
            self.assertGreater(con.execute("SELECT COUNT(*) FROM audit WHERE booth_id=?",(self.booth,)).fetchone()[0],0)
        history=self.client.get("/api/admin/booth-storage/history",headers=self.admin).json()["items"]
        self.assertEqual(history[0]["id"],body["export_id"])
        admin_storage.PURGE_ENABLED=False

if __name__=="__main__":
    unittest.main()
