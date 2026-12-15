"""Live HTTP regression for persistent print queue POST routes.

This catches handlers accidentally placed inside do_GET (old 404 bug).
No hardware printer or real photo is required.
"""
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import camera_server as server
from print_queue import PrintQueue


class PrintQueueHTTPTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.queue = PrintQueue(os.path.join(self.tmp.name, 'print.sqlite3'))
        self.old_queue = server.print_queue
        server.print_queue = self.queue
        self.addCleanup(setattr, server, 'print_queue', self.old_queue)
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        self.httpd.daemon_threads = True
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)
        self.base = f'http://127.0.0.1:{self.httpd.server_port}'

    def request(self, path, payload=None):
        data = None if payload is None else json.dumps(payload).encode('utf-8')
        req = urllib.request.Request(self.base + path, data=data,
                                     headers={'Content-Type': 'application/json'},
                                     method='POST' if data is not None else 'GET')
        try:
            with urllib.request.urlopen(req, timeout=5) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read())

    def test_post_creates_job_without_waiting_for_render_or_cloud(self):
        with patch.object(server, 'read_manifest', return_value={'id': 'test-session-012345'}):
            payload = {'printer_name': 'TEST Windows Printer', 'copies': 2, 'auto_print': True}
            code, result = self.request('/api/session/test-session-012345/print-queue', payload)
            self.assertEqual(code, 200, result)
            self.assertEqual(result['job']['status'], 'pending')
            code, again = self.request('/api/session/test-session-012345/print-queue', payload)
            self.assertEqual(code, 200, again)
            self.assertEqual(result['job']['id'], again['job']['id'])
            code, queued = self.request('/api/print-queue')
            self.assertEqual(code, 200)
            self.assertEqual(len(queued['jobs']), 1)

    def test_dual_printer_queue_and_validation(self):
        sid='test-session-012345'
        payload={'printer_name':'Primary','secondary_printer_enabled':True,
                 'secondary_printer_name':'Secondary','auto_print':True}
        with patch.object(server,'read_manifest',return_value={'id':sid}):
            status,result=self.request(f'/api/session/{sid}/print-queue',payload)
            self.assertEqual(status,200,result)
            self.assertEqual(result['job']['kind'],'auto')
            self.assertEqual(result['secondary_job']['kind'],'secondary')
            status,again=self.request(f'/api/session/{sid}/print-queue',payload)
            self.assertEqual(status,200,again)
            self.assertEqual(result['secondary_job']['id'],again['secondary_job']['id'])
            status,listed=self.request('/api/print-queue')
            self.assertEqual(status,200)
            self.assertEqual({x['kind'] for x in listed['jobs']},{'auto','secondary'})
            status,invalid=self.request(f'/api/session/{sid}/print-queue',{
                **payload,'secondary_printer_name':'primary'})
            self.assertEqual(status,400,invalid)

    def test_never_print_unfinished_or_unpainted_text(self):
        sid = 'test-session-012345'
        folder = Path(self.tmp.name) / sid
        folder.mkdir()
        (folder / 'output.jpg').write_bytes(b'jpeg exists but is a stale preview')
        request = {'printer_name': 'TEST Windows Printer', 'auto_print': True}
        with patch.object(server, 'SESSIONS_DIR', self.tmp.name):
            with patch.object(server, 'read_manifest', return_value={
                'id': sid, 'status': 'processing', 'render_status': 'processing',
                'print_text': {'text': 'Hello KACA'}, 'print_text_rendered': False
            }):
                code, result = self.request(f'/api/session/{sid}/print', request)
                self.assertEqual(code, 409, result)
                self.assertTrue(result.get('retryable'))
            with patch.object(server, 'read_manifest', return_value={
                'id': sid, 'status': 'finished', 'render_status': 'ready',
                'print_text': {'text': 'Hello KACA'}, 'print_text_rendered': False
            }):
                code, result = self.request(f'/api/session/{sid}/print', request)
                self.assertEqual(code, 409, result)
                self.assertIn('Teks', result['error'])

    def test_final_still_may_print_before_live_photo_finishes(self):
        sid = 'test-session-012345'
        folder = Path(self.tmp.name) / sid
        folder.mkdir()
        (folder / 'output.jpg').write_bytes(b'finished still placeholder')
        # Under Linux the request reaches the platform guard (501) only
        # after passing final-still readiness. Under Windows mock the platform
        # for this guard without calling a physical spooler.
        with patch.object(server, 'SESSIONS_DIR', self.tmp.name), \
             patch.object(server, 'read_manifest', return_value={
                 'id': sid, 'status': 'processing', 'render_status': 'processing',
                 'print_still_ready': True, 'print_text': {'text':'Hello'},
                 'print_text_rendered': True
             }), patch.object(server.sys, 'platform', 'linux'):
            code, result = self.request(f'/api/session/{sid}/print', {
                'printer_name':'TEST Windows Printer','auto_print':True
            })
            self.assertEqual(code, 501, result)

    def test_skip_preview_is_a_separate_unprinted_jpg(self):
        sid='test-session-012345'
        folder=Path(self.tmp.name)/sid
        folder.mkdir()
        (folder/'output_preview_no_text.jpg').write_bytes(b'frame only preview')
        with patch.object(server,'SESSIONS_DIR',self.tmp.name):
            req=urllib.request.Request(self.base+f'/api/session/{sid}/output-preview-no-text.jpg')
            with urllib.request.urlopen(req,timeout=5) as resp:
                self.assertEqual(resp.status,200)
                self.assertEqual(resp.read(),b'frame only preview')
            # No final JPG: never spool the preview (even with auto print on).
            with patch.object(server,'read_manifest',return_value={'id':sid,'print_still_ready':False}):
                code,result=self.request(f'/api/session/{sid}/print',{'printer_name':'TEST Windows Printer','auto_print':True})
                self.assertEqual(code,409,result)

    def test_retry_is_post_not_get(self):
        code, result = self.request('/api/print-queue/retry', {'job_id': 9999})
        self.assertEqual(code, 400, result)
        self.assertIn('ditemukan', result['error'])
        code, result = self.request('/api/print-queue/retry')
        self.assertNotEqual(code, 200)


if __name__ == '__main__':
    unittest.main()
