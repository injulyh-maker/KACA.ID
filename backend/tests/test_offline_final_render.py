"""Offline-first final JPG regression tests (no internet or printer needed)."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
import cv2

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import camera_server as server


class OfflineFinalRenderTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.sid = 'offline-session-012345'
        self.folder = Path(self.dir.name) / 'sessions' / self.sid
        self.frame_dir = Path(self.dir.name) / 'frames'
        self.folder.mkdir(parents=True)
        self.frame_dir.mkdir()
        patcher1 = patch.object(server, 'SESSIONS_DIR', str(self.folder.parent))
        patcher2 = patch.object(server, 'FRAMES_DIR', str(self.frame_dir))
        patcher1.start()
        patcher2.start()
        self.addCleanup(patcher1.stop)
        self.addCleanup(patcher2.stop)
        self.session = {
            'id':self.sid,
            'paper_size':'4R',
            'photos':[{'number':1,'edited':'edited_1.jpg','original':'original_1.jpg'}],
            'settings':{'orientation':'landscape','print_dpi':300,'jpegQuality':95},
            'layout_slots':[{'x':0,'y':0,'w':1,'h':1,'photo_index':0}],
            'drive_qr_enabled':False,
            'print_text':None,
        }

    def test_local_original_fallback_produces_print_jpg_without_network(self):
        image = np.full((80,120,3),(40,100,170), dtype=np.uint8)
        self.assertTrue(cv2.imwrite(str(self.folder/'original_1.jpg'),image))
        with patch.object(server, '_preferred_share_url', side_effect=AssertionError('unexpected network/share lookup')):
            output=server.compose_output(self.session, [1], mark_finished=False)
        self.assertTrue(Path(output).is_file())
        self.assertGreater(Path(output).stat().st_size, 100)
        self.assertFalse((self.folder/'output.jpg.rendering.jpg').exists())
        self.assertEqual(self.session['output'],'output.jpg')

    def test_grayscale_frame_does_not_crash_final_render(self):
        cv2.imwrite(str(self.folder/'original_1.jpg'),np.full((40,60,3),170,dtype=np.uint8))
        fid='abcdef123456'
        cv2.imwrite(str(self.frame_dir/(fid+'.png')),np.full((120,180),150,dtype=np.uint8))
        self.session['frame_id']=fid
        output=server.compose_output(self.session,[1],mark_finished=False)
        self.assertTrue(Path(output).is_file())

    def test_missing_original_raises_instead_of_printing_blank_frame(self):
        with self.assertRaises(FileNotFoundError):
            server.compose_output(self.session,[1],mark_finished=False)
        self.assertFalse((self.folder/'output.jpg').exists())

    def test_slot_outside_print_canvas_is_clipped(self):
        cv2.imwrite(str(self.folder/'original_1.jpg'),np.full((50,50,3),200,dtype=np.uint8))
        self.session['layout_slots']=[{'x':0.95,'y':0.95,'w':0.5,'h':0.5,'photo_index':0}]
        self.assertTrue(os.path.isfile(server.compose_output(self.session,[1],mark_finished=False)))


    def test_png_cache_is_reused_and_invalidated(self):
        fid='abcdef123456'
        path=self.frame_dir/(fid+'.png')
        cv2.imwrite(str(path),np.full((40,60,4),120,dtype=np.uint8))
        first=server._cached_frame_png(fid)
        second=server._cached_frame_png(fid)
        self.assertIs(first,second)
        self.assertFalse(first.flags.writeable)
        cv2.imwrite(str(path),np.full((45,65,4),180,dtype=np.uint8))
        changed=server._cached_frame_png(fid)
        self.assertIsNot(first,changed)
        self.assertEqual(changed.shape[:2],(45,65))

    def test_filter_is_not_recomputed_for_identical_source(self):
        cv2.imwrite(str(self.folder/'original_1.jpg'),np.full((50,70,3),125,dtype=np.uint8))
        self.session['filter']='sepia'
        with patch.object(server,'apply_filter',wraps=server.apply_filter) as filtered:
            server._apply_session_filter_cached(self.session,self.sid,'sepia')
            server._apply_session_filter_cached(self.session,self.sid,'sepia')
            self.assertEqual(filtered.call_count,1)
        self.assertTrue((self.folder/'edited_1.jpg').is_file())

    def test_twenty_offline_sessions_without_network(self):
        """Synthetic lifecycle smoke test; does not replace Windows hardware QA."""
        image=np.full((70,100,3),(55,110,185),dtype=np.uint8)
        with patch.object(server,'_output_dimensions',return_value=(300,200)), \\
             patch.object(server,'_preferred_share_url',side_effect=AssertionError('network dependency')):
            for number in range(20):
                sid='offline-batch-%04d'%number
                folder=Path(self.dir.name)/'sessions'/sid
                folder.mkdir()
                self.assertTrue(cv2.imwrite(str(folder/'original_1.jpg'),image))
                session=dict(self.session)
                session['id']=sid
                output=server.compose_output(session,[1],mark_finished=False)
                self.assertTrue(Path(output).is_file())
                self.assertGreater(Path(output).stat().st_size,100)


if __name__=='__main__':
    unittest.main()
