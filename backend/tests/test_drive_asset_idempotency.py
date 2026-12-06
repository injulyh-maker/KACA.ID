"""Drive idempotency, atomic archives and recovery regression tests."""
import ast
import os
import queue
import tempfile
import threading
import unittest
import uuid
import shutil
from pathlib import Path

SERVER = Path(__file__).resolve().parents[1] / 'camera_server.py'
tree = ast.parse(SERVER.read_text(encoding='utf-8'), str(SERVER))
names = {'_drive_asset_signature', '_copy_archive_asset', 'enqueue_drive_asset_job'}
defs = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names]
assert len(defs) == len(names), 'Drive recovery helpers must remain present'

class DriveAssetRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.manifest = {'id':'session-test','drive_folder_id':'folder-test'}
        self.jobs = {}
        self.pending = queue.Queue()
        self.state = {
            '__builtins__':__builtins__, 'os':os, 'uuid':uuid, 'shutil':shutil,
            'datetime':__import__('datetime'),'threading':threading,
            'drive_jobs_lock':threading.RLock(),'drive_jobs':self.jobs,
            'drive_jobs_queue':self.pending,
            'google_drive':type('Drive',(),{'status':lambda _:{'connected':True}})(),
            'read_manifest':lambda sid:self.manifest,
            '_drive_upload_enabled':lambda:True, '_save_drive_jobs':lambda:None
        }
        exec(compile(ast.Module(body=defs,type_ignores=[]),str(SERVER),'exec'),self.state)

    def test_repeat_enqueue_is_idempotent_but_revised_file_requeues(self):
        p=self.root/'Hasil_Frame.jpg'
        p.write_bytes(b'first-render')
        enqueue=self.state['enqueue_drive_asset_job']
        first=enqueue('session-test',str(p),'Final_Results/Hasil_Frame.jpg')
        self.assertEqual(first['status'],'pending')
        self.assertEqual(self.pending.qsize(),1)
        enqueue('session-test',str(p),'Final_Results/Hasil_Frame.jpg')
        self.assertEqual(self.pending.qsize(),1)
        job_id=first['id']
        self.jobs[job_id]['status']='ready'
        enqueue('session-test',str(p),'Final_Results/Hasil_Frame.jpg')
        self.assertEqual(self.pending.qsize(),1)
        p.write_bytes(b'second-render-new')
        enqueue('session-test',str(p),'Final_Results/Hasil_Frame.jpg')
        self.assertEqual(self.pending.qsize(),2)

    def test_atomic_copy_does_not_replace_unchanged_archive(self):
        src=self.root/'render.jpg'
        dst=self.root/'archive.jpg'
        src.write_bytes(b'complete')
        copy=self.state['_copy_archive_asset']
        self.assertTrue(copy(str(src),str(dst)))
        original_stat=dst.stat().st_mtime_ns
        self.assertFalse(copy(str(src),str(dst)))
        self.assertEqual(original_stat,dst.stat().st_mtime_ns)
        src.write_bytes(b'new-complete-output')
        self.assertTrue(copy(str(src),str(dst)))
        self.assertEqual(dst.read_bytes(),b'new-complete-output')
        self.assertEqual(list(self.root.glob('*.tmp')),[])

if __name__=='__main__':
    unittest.main()
