"""Ensure concurrent camera HTTP operations never race the native USB driver."""
import json
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import camera_server as server


class CameraLifecycleHTTPTests(unittest.TestCase):
    def setUp(self):
        self.httpd=ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        self.httpd.daemon_threads=True
        threading.Thread(target=self.httpd.serve_forever,daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)
        self.base=f'http://127.0.0.1:{self.httpd.server_port}'

    def post(self,url,data):
        request=urllib.request.Request(self.base+url,data=json.dumps(data).encode(),
                   method='POST',headers={'Content-Type':'application/json'})
        try:
            with urllib.request.urlopen(request,timeout=5) as resp:
                return resp.status,json.load(resp)
        except urllib.error.HTTPError as exc:
            return exc.code,json.loads(exc.read())

    def test_concurrent_open_is_rejected_without_second_driver_call(self):
        entered=threading.Event()
        release=threading.Event()
        count=[]
        def slow_open(index):
            count.append(index)
            entered.set()
            self.assertTrue(release.wait(4))
            with server.state_lock:
                server.state.update({'camera_open':True,'selected':int(index),'reader_alive':True,'error':None})
            return True
        outcomes=[]
        with patch.object(server,'open_camera',side_effect=slow_open):
            t=threading.Thread(target=lambda:outcomes.append(self.post('/api/camera/open',{'index':1})))
            t.start()
            self.assertTrue(entered.wait(3))
            status,data=self.post('/api/camera/open',{'index':1})
            self.assertEqual(status,409,data)
            self.assertTrue(data.get('retryable'))
            status,data=self.post('/api/camera/close',{})
            self.assertEqual(status,409,data)
            self.assertEqual(count,[1])
            release.set()
            t.join(timeout=5)
            self.assertEqual(outcomes[0][0],200,outcomes)
            self.assertEqual(count,[1])
            # Already-open camera is re-used, not physically reopened.
            status,data=self.post('/api/camera/open',{'index':1})
            self.assertEqual(status,200,data)
            self.assertTrue(data.get('reused'))
            self.assertEqual(count,[1])
        with server.state_lock:
            server.state.update({'camera_open':False,'selected':None,'reader_alive':False})

    def test_health_reports_camera_lifecycle_diagnostics(self):
        req=urllib.request.Request(self.base+'/health')
        with urllib.request.urlopen(req,timeout=5) as resp:
            data=json.load(resp)
        self.assertIn('camera_lifecycle_busy',data)
        self.assertIn('camera_lifecycle_diagnostics',data)

if __name__=='__main__':
    unittest.main()
