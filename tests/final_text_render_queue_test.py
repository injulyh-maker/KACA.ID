"""Regression: final text must invalidate an in-flight preview render job."""
import ast
import copy
import datetime
from pathlib import Path
import threading
import unittest

SOURCE = Path("backend/camera_server.py").read_text(encoding="utf-8")
FUNCTION = next(node for node in ast.parse(SOURCE).body
                if isinstance(node, ast.FunctionDef) and node.name == "queue_session_render")

class DummyThread:
    starts = 0
    def __init__(self, target=None, args=(), daemon=None):
        self.target = target
        self.args = args
    def start(self):
        type(self).starts += 1

class DummyThreading:
    Thread = DummyThread

render_jobs = {}
namespace = {
    "copy": copy,
    "datetime": datetime,
    "render_jobs": render_jobs,
    "render_jobs_lock": threading.RLock(),
    "threading": DummyThreading,
    "_render_session_worker": lambda sid: None,
    "_cleanup_session_live_sources": lambda snapshot: None,
    "enqueue_local_session_archive": lambda *args, **kw: None,
    "write_manifest": lambda snapshot: None,
}
exec(compile(ast.Module(body=[FUNCTION], type_ignores=[]), "<session render queue>", "exec"), namespace)
queue = namespace["queue_session_render"]

class FinalTextRevisionTests(unittest.TestCase):
    def setUp(self):
        render_jobs.clear()
        DummyThread.starts = 0
        self.base = {"id": "test-session", "print_text": {"text": "LAMA"},
                     "filter": "original", "frame_id": "abcdef123456",
                     "frame_slots": 2, "layout_slots": [],
                     "drive_qr_enabled": False, "drive_qr_layout": {}}

    def test_final_request_invalidates_running_preview(self):
        preview = dict(self.base)
        queue(preview, [1, 2], "original")
        self.assertEqual(render_jobs["test-session"]["version"], 1)
        final = dict(self.base, print_text={"text": "BARU"}, print_text_revision="rev-2")
        queue(final, [1, 2], "original", True)
        job = render_jobs["test-session"]
        self.assertEqual(job["version"], 2)
        self.assertEqual(job["session"]["print_text"], {"text": "BARU"})
        self.assertEqual(job["session"]["print_text_revision"], "rev-2")
        self.assertTrue(job["finish_requested"])
        self.assertFalse(job["ready"])
        self.assertEqual(DummyThread.starts, 1, "Do not race two render workers")

    def test_revision_changes_always_invalidate_ready_preview(self):
        preview = dict(self.base, print_text_revision="rev-1")
        queue(preview, [1, 2], "original")
        render_jobs["test-session"]["ready"] = True
        render_jobs["test-session"]["running"] = False
        final = dict(preview, print_text_revision="rev-2")
        queue(final, [1, 2], "original", True)
        job = render_jobs["test-session"]
        self.assertEqual(job["version"], 2)
        self.assertFalse(job["ready"])
        self.assertEqual(job["session"]["print_text_revision"], "rev-2")
        self.assertEqual(DummyThread.starts, 2)

    def test_matching_final_revision_keeps_ready_result(self):
        final = dict(self.base, print_text_revision="rev-9")
        queue(final, [1, 2], "original")
        job = render_jobs["test-session"]
        job["ready"] = True
        job["running"] = False
        job["session"]["output_text_revision"] = "rev-9"
        result = queue(final, [1, 2], "original", True)
        self.assertEqual(result["output_text_revision"], "rev-9")
        self.assertNotIn("test-session", render_jobs)
        self.assertEqual(DummyThread.starts, 1)

if __name__ == "__main__":
    unittest.main()
