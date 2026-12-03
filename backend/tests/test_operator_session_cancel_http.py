"""HTTP regression: PIN-approved operator exit cancels session, never finalizes/prints."""
import json
import sys
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import camera_server as server


class OperatorCancelTests(unittest.TestCase):
    def setUp(self):
        self.server=ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        self.server.daemon_threads=True
        threading.Thread(target=self.server.serve_forever,daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.url=f'http://127.0.0.1:{self.server.server_port}/api/session/cancel'

    def post(self):
        req=urllib.request.Request(self.url,data=b'{}',headers={'Content-Type':'application/json'},method='POST')
        with urllib.request.urlopen(req,timeout=5) as response:
            return response.status,json.load(response)

    def test_cancel_preserves_existing_photos_and_does_not_finalize(self):
        session={'id':'test-cancel-photo','status':'active','photos':[{'original':'original_1.jpg'}],
                 'live_recording':True,'recording':True}
        with patch.object(server,'active_session',session), \
             patch.object(server,'stop_shot_live_photo') as stop_live, \
             patch.object(server,'stop_session_video') as stop_video, \
             patch.object(server,'write_manifest') as write_manifest, \
             patch.object(server,'queue_session_render') as render:
            status,payload=self.post()
            self.assertEqual(status,200,payload)
            self.assertTrue(payload['cancelled'])
            self.assertEqual(session['status'],'cancelled')
            self.assertEqual(len(session['photos']),1)
            self.assertIsNone(server.active_session)
            self.assertFalse(session['recording'])
            self.assertFalse(session['live_recording'])
            stop_live.assert_called_once_with(discard=True)
            stop_video.assert_called_once()
            write_manifest.assert_called_once()
            render.assert_not_called()
            status,payload=self.post()
            self.assertEqual(status,200)
            self.assertFalse(payload['cancelled'])

if __name__=='__main__':
    unittest.main()
