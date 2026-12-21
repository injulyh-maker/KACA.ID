"""Durable print queue regression tests; no printer or OpenCV required."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from print_queue import PrintQueue


class FakeResponse:
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def read(self): return b'{"ok":true}'


class PrintQueueTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = os.path.join(self.temp.name, 'print.sqlite3')
        self.queue = PrintQueue(self.db)
        self.settings = {'printer_name': 'Test printer', 'copies': 2, 'paper_size': '4R'}

    def test_idempotent_and_snapshot(self):
        first = self.queue.enqueue('session-012345', self.settings)
        self.settings['copies'] = 12
        again = self.queue.enqueue('session-012345', self.settings)
        self.assertEqual(first['id'], again['id'])
        with self.queue._connect() as db:
            saved = db.execute('SELECT settings_json FROM print_jobs').fetchone()[0]
        self.assertEqual(json.loads(saved)['copies'], 2)

    def test_queue_survives_restart(self):
        first = self.queue.enqueue('session-012345', self.settings)
        restarted = PrintQueue(self.db)
        self.assertEqual(restarted.list()[0]['id'], first['id'])
        self.assertEqual(restarted.claim()['session_id'], 'session-012345')
        next_start = PrintQueue(self.db)
        self.assertEqual(next_start.list()[0]['status'], 'uncertain')
        self.assertIsNone(next_start.claim())

    def test_success_once_only(self):
        self.queue.enqueue('session-012345', self.settings)
        with patch('urllib.request.urlopen', return_value=FakeResponse()) as urlopen:
            self.assertTrue(self.queue.process_once())
            self.assertFalse(self.queue.process_once())
            self.assertEqual(urlopen.call_count, 1)
        # Completed print work must disappear from the operator history,
        # while the hidden row remains for deduplication on restart.
        self.assertEqual(self.queue.list(), [])
        with self.queue._connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM print_jobs WHERE status='submitted'").fetchone()[0], 1)
        restarted=PrintQueue(self.db)
        self.assertEqual(restarted.enqueue('session-012345',self.settings)['status'],'submitted')
        self.assertIsNone(restarted.claim())

    def test_409_retries_before_spooling(self):
        import urllib.error
        import io
        self.queue.enqueue('session-012345', self.settings)
        error=urllib.error.HTTPError('url', 409, 'not yet ready', {}, io.BytesIO(b'{"error":"QR belum siap"}'))
        with patch('urllib.request.urlopen', side_effect=error):
            self.queue.process_once()
        self.assertEqual(self.queue.list()[0]['status'], 'pending')
        with self.queue._connect() as db:
            row=db.execute('SELECT updated,next_try FROM print_jobs').fetchone()
        self.assertAlmostEqual(row['next_try']-row['updated'], 2, delta=0.2)

    def test_unexpected_connection_failure_is_not_auto_retried(self):
        self.queue.enqueue('session-012345', self.settings)
        with patch('urllib.request.urlopen', side_effect=TimeoutError('unknown spool status')):
            self.queue.process_once()
        job=self.queue.list()[0]
        self.assertEqual(job['status'], 'uncertain')
        self.assertFalse(self.queue.process_once())
        self.assertEqual(self.queue.retry(job['id'])['status'], 'pending')

    def test_two_printers_are_independent_and_idempotent(self):
        primary=self.queue.enqueue('session-012345', self.settings, kind='auto')
        second_settings={**self.settings,'printer_name':'Second Windows Printer'}
        secondary=self.queue.enqueue('session-012345', second_settings, kind='secondary')
        self.assertNotEqual(primary['id'],secondary['id'])
        self.assertEqual(secondary['kind'],'secondary')
        self.assertEqual(self.queue.enqueue('session-012345',second_settings,kind='secondary')['id'],secondary['id'])
        with patch('urllib.request.urlopen',return_value=FakeResponse()) as urlopen:
            self.assertTrue(self.queue.process_once())
            self.assertTrue(self.queue.process_once())
            self.assertFalse(self.queue.process_once())
            self.assertEqual(urlopen.call_count,2)
            payloads=[json.loads(call.args[0].data.decode('utf-8')) for call in urlopen.call_args_list]
            self.assertEqual({p['printer_name'] for p in payloads},{'Test printer','Second Windows Printer'})
            self.assertEqual({p['print_target'] for p in payloads},{'primary','secondary'})
        self.assertEqual(self.queue.list(),[])

    def test_secondary_failure_does_not_replay_primary(self):
        self.queue.enqueue('session-012345',self.settings,kind='auto')
        self.queue.enqueue('session-012345',{**self.settings,'printer_name':'Secondary'},kind='secondary')
        with patch('urllib.request.urlopen',return_value=FakeResponse()):
            self.queue.process_once()
        with patch('urllib.request.urlopen',side_effect=TimeoutError('secondary spool uncertain')):
            self.queue.process_once()
        jobs=self.queue.list()
        self.assertEqual(len(jobs),1)
        self.assertEqual(jobs[0]['kind'],'secondary')
        self.assertEqual(jobs[0]['status'],'uncertain')
        with self.queue._connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM print_jobs WHERE kind='auto' AND status='submitted'").fetchone()[0],1)

    def test_ar_qr_reprint_has_an_independent_queue_target(self):
        job=self.queue.enqueue('session-012345',self.settings,kind='ar')
        self.assertEqual(job['kind'],'ar')
        with self.queue._connect() as db:
            payload=json.loads(db.execute('SELECT settings_json FROM print_jobs WHERE id=?',(job['id'],)).fetchone()[0])
        self.assertEqual(payload['print_target'],'ar')
        with patch('urllib.request.urlopen',return_value=FakeResponse()) as urlopen:
            self.assertTrue(self.queue.process_once())
            posted=json.loads(urlopen.call_args.args[0].data.decode('utf-8'))
            self.assertEqual(posted['print_target'],'ar')
        self.assertEqual(self.queue.list(),[])

    def test_invalid_inputs(self):
        with self.assertRaises(ValueError): self.queue.enqueue('../../etc/passwd', self.settings)
        with self.assertRaises(ValueError): self.queue.enqueue('session-012345', {})


if __name__ == '__main__':
    unittest.main()
