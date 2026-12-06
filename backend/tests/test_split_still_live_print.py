"""Regression: final still must be printable while Live Photo is blocked or fails."""
import sys, os, time, tempfile, threading, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import camera_server as server


class SplitStillMediaTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.sid='split-media-000001'
        self.path=Path(self.temp.name)/self.sid
        self.path.mkdir()
        stub=patch.object(server,'SESSIONS_DIR',self.temp.name)
        stub.start();self.addCleanup(stub.stop)
        self.session={
            'id':self.sid,'status':'active','photos':[{'number':1,'edited':'edited_1.jpg','original':'original_1.jpg'}],
            'settings':{},'frame_id':None,'filter':None,'live_photo_enabled':True,
            'drive_qr_enabled':False,'print_text':None,
        }
        server.write_manifest(self.session)
        self.release=threading.Event()
        self.live_entered=threading.Event()
        with server.render_jobs_lock:
            server.render_jobs.pop(self.sid,None)
        self.addCleanup(self.cleanup_job)

    def cleanup_job(self):
        self.release.set()
        with server.render_jobs_lock:
            server.render_jobs.pop(self.sid,None)

    def wait_until(self,predicate,timeout=4):
        deadline=time.monotonic()+timeout
        while time.monotonic()<deadline:
            if predicate():return True
            time.sleep(.02)
        return False

    def test_printable_still_ready_even_while_live_render_is_blocked(self):
        def still(snapshot,selected,mark_finished=False):
            (self.path/'output.jpg').write_bytes(b'final-jpg-not-preview')
            snapshot['output']='output.jpg'
        def live(snapshot,photos):
            self.live_entered.set()
            self.release.wait(3)
            return 'output_live.mp4'
        with patch.object(server,'compose_output',side_effect=still),\
             patch.object(server,'_apply_session_filter_cached'),\
             patch.object(server,'compose_live_output',side_effect=live),\
             patch.object(server,'create_session_gif',return_value=None),\
             patch.object(server,'enqueue_local_session_archive'),\
             patch.object(server,'_cleanup_session_live_sources'),\
             patch.object(server,'_resume_print_waiting_for_render'):
            server.queue_session_render(self.session,[1],None,finish_requested=True)
            self.assertTrue(self.live_entered.wait(3))
            manifest=server.read_manifest(self.sid)
            self.assertTrue(manifest['print_still_ready'])
            self.assertEqual(manifest['still_render_status'],'ready')
            self.assertEqual(manifest['render_status'],'processing')
            self.assertTrue((self.path/'output.jpg').is_file())
            self.release.set()
            self.assertTrue(self.wait_until(lambda:(server.read_manifest(self.sid) or {}).get('media_render_status')=='ready'))
            self.assertTrue(server.read_manifest(self.sid)['print_still_ready'])

    def test_live_render_failure_does_not_make_final_still_unprintable(self):
        def still(snapshot,selected,mark_finished=False):
            (self.path/'output.jpg').write_bytes(b'final-jpg')
            snapshot['output']='output.jpg'
        with patch.object(server,'compose_output',side_effect=still),\
             patch.object(server,'_apply_session_filter_cached'),\
             patch.object(server,'compose_live_output',side_effect=RuntimeError('DSLR Live codec failed')),\
             patch.object(server,'enqueue_local_session_archive'),\
             patch.object(server,'_resume_print_waiting_for_render'):
            server.queue_session_render(self.session,[1],None,finish_requested=True)
            self.assertTrue(self.wait_until(lambda:(server.read_manifest(self.sid) or {}).get('media_render_status')=='error'))
            manifest=server.read_manifest(self.sid)
            self.assertTrue(manifest['print_still_ready'])
            self.assertEqual(manifest['render_status'],'ready')
            self.assertIn('codec failed',manifest['media_render_error'])

    def test_save_text_readiness_flag_is_set_after_prepared_jpg(self):
        def still(snapshot,selected,mark_finished=False):
            (self.path/'output.jpg').write_bytes(b'prepared-jpg-with-text')
            snapshot['output']='output.jpg'
            snapshot['print_text_rendered']=True
        with patch.object(server,'compose_output',side_effect=still),\
             patch.object(server,'_apply_session_filter_cached'):
            self.session['print_text']={'text':'ALDI & DIAH','x':.5,'y':.88}
            server.queue_session_render(self.session,[1],None,finish_requested=False)
            self.assertTrue(self.wait_until(lambda:server.render_jobs.get(self.sid,{}).get('still_ready')))
            with server.render_jobs_lock:
                prepared=server.render_jobs[self.sid]
                self.assertTrue(prepared['prepared_still_ready'])
                self.assertTrue(prepared['session']['print_text_rendered'])
                self.assertTrue(prepared['session']['prepared_still_ready'])

    def test_prepared_still_is_not_rendered_again_when_customer_finishes(self):
        counts=[]
        def still(snapshot,selected,mark_finished=False):
            counts.append(1)
            (self.path/'output.jpg').write_bytes(b'prepared-final-jpg')
            snapshot['output']='output.jpg'
        with patch.object(server,'compose_output',side_effect=still),\
             patch.object(server,'_apply_session_filter_cached'),\
             patch.object(server,'compose_live_output',return_value=None),\
             patch.object(server,'create_session_gif',return_value=None),\
             patch.object(server,'enqueue_local_session_archive'),\
             patch.object(server,'_cleanup_session_live_sources'),\
             patch.object(server,'_resume_print_waiting_for_render'):
            server.queue_session_render(self.session,[1],None,finish_requested=False)
            self.assertTrue(self.wait_until(lambda:server.render_jobs.get(self.sid,{}).get('still_ready')))
            server.queue_session_render(self.session,[1],None,finish_requested=True)
            self.assertTrue(self.wait_until(lambda:(server.read_manifest(self.sid) or {}).get('print_still_ready')))
            self.assertEqual(len(counts),1)


if __name__=='__main__':unittest.main()
