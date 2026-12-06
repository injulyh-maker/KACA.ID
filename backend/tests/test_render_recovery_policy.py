"""Recovery policy regression: never retry permanent, finished or active jobs."""
import os, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import camera_server as server

class RenderRecoveryPolicyTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.sid='recover-session-012345'
        self.folder=Path(self.tmp.name)/self.sid
        self.folder.mkdir()
        p=patch.object(server,'SESSIONS_DIR',self.tmp.name)
        p.start();self.addCleanup(p.stop)
        self.manifest={
          'id':self.sid,'status':'finished','render_status':'error',
          'render_error_kind':'transient','render_error':'temporary disk busy',
          'print_still_ready':False,'render_recovery_attempts':0,
          'photos':[{'number':1,'original':'original_1.jpg','edited':'edited_1.jpg'}],
          'selected_photo_numbers':[1],
        }
        server.write_manifest(self.manifest)
    def test_retry_one_failed_final_and_persist_before_dispatch(self):
        def dispatch(snapshot,selected,*args,**kwargs):
            self.assertEqual(selected,[1])
            self.assertEqual(server.read_manifest(self.sid)['render_recovery_attempts'],1)
        with patch.object(server,'queue_session_render',side_effect=dispatch) as enqueue:
            self.assertEqual(server.recover_failed_local_renders_once(),1)
            enqueue.assert_called_once()
    def test_never_retry_when_final_still_already_ready(self):
        self.manifest['print_still_ready']=True;server.write_manifest(self.manifest)
        with patch.object(server,'queue_session_render') as dispatch:
            self.assertEqual(server.recover_failed_local_renders_once(),0)
            dispatch.assert_not_called()
    def test_never_retry_permanent_or_exhausted(self):
        with patch.object(server,'queue_session_render') as dispatch:
            self.manifest['render_error_kind']='permanent';server.write_manifest(self.manifest)
            self.assertEqual(server.recover_failed_local_renders_once(),0)
            self.manifest['render_error_kind']='transient'
            self.manifest['render_recovery_attempts']=2;server.write_manifest(self.manifest)
            self.assertEqual(server.recover_failed_local_renders_once(),0)
            dispatch.assert_not_called()
    def test_only_pre_spool_render_failure_is_requeued(self):
        jobs=[
          {'id':11,'session_id':self.sid,'kind':'auto','status':'failed','error':'Render JPG final gagal: temporary disk busy'},
          {'id':12,'session_id':self.sid,'kind':'auto','status':'uncertain','error':'Windows spool unknown'},
          {'id':13,'session_id':'other-session','kind':'auto','status':'failed','error':'Render JPG final gagal: missing'},
          {'id':14,'session_id':self.sid,'kind':'auto','status':'failed','error':'Printer not configured'},
        ]
        with patch.object(server.print_queue,'list',return_value=jobs),patch.object(server.print_queue,'retry') as retry:
            server._resume_print_waiting_for_render(self.sid)
            retry.assert_called_once_with(11)
    def test_active_session_is_protected(self):
        with patch.object(server,'active_session',{'id':'another-active-session','status':'active'}),patch.object(server,'queue_session_render') as dispatch:
            self.assertEqual(server.recover_failed_local_renders_once(),0)
            dispatch.assert_not_called()

if __name__=='__main__':unittest.main()
