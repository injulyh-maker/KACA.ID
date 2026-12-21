"""Persistent, session-isolated Windows print queue.

Only a pre-spool HTTP 409 is automatically retried. An uncertain printer
submission is never replayed without explicit operator acknowledgement.
"""
import json
import os
import sqlite3
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

VALID_SID = __import__('re').compile(r'^[A-Za-z0-9_-]{6,64}$')


class PrintQueue:
    def __init__(self, database, base_url='http://127.0.0.1:8765', clock=time.time):
        self.database = database
        self.base_url = base_url.rstrip('/')
        self.clock = clock
        self.lock = threading.RLock()
        self.stop_event = threading.Event()
        os.makedirs(os.path.dirname(os.path.abspath(database)), exist_ok=True)
        with self._connect() as db:
            db.execute('''CREATE TABLE IF NOT EXISTS print_jobs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                settings_json TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                attempts INTEGER NOT NULL DEFAULT 0,
                next_try REAL NOT NULL DEFAULT 0,
                error TEXT NOT NULL DEFAULT '',
                created REAL NOT NULL,
                updated REAL NOT NULL,
                UNIQUE(session_id, kind)
            )''')
            # A crash while submitting to Windows leaves the outcome unknown.
            db.execute("UPDATE print_jobs SET status='uncertain', error='Proses berhenti ketika mengirim ke printer; periksa spooler sebelum cetak ulang' WHERE status='submitting'")

    def _connect(self):
        db = sqlite3.connect(self.database, timeout=15)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA busy_timeout=15000')
        return db

    def enqueue(self, sid, settings, kind='auto'):
        if not VALID_SID.fullmatch(str(sid)):
            raise ValueError('ID sesi tidak valid')
        if kind not in ('auto', 'secondary', 'ar', 'ar_secondary'):
            raise ValueError('Jenis antrean cetak tidak dikenal')
        if not isinstance(settings, dict) or not str(settings.get('printer_name') or '').strip():
            raise ValueError('Printer belum dipilih')
        settings = dict(settings)
        settings['auto_print'] = True
        settings['print_target'] = 'ar' if kind in ('ar', 'ar_secondary') else ('secondary' if kind == 'secondary' else 'primary')
        settings['print_queue_kind'] = kind
        now = self.clock()
        with self.lock, self._connect() as db:
            count = db.execute("SELECT COUNT(*) FROM print_jobs WHERE status IN ('pending','submitting')").fetchone()[0]
            existing = db.execute('SELECT * FROM print_jobs WHERE session_id=? AND kind=?', (sid, kind)).fetchone()
            if not existing and count >= 500:
                raise ValueError('Antrean penuh; operator perlu memeriksa pekerjaan tertunda')
            if not existing:
                db.execute('INSERT INTO print_jobs(session_id,kind,settings_json,created,updated,next_try) VALUES(?,?,?,?,?,?)',
                           (sid, kind, json.dumps(settings, ensure_ascii=False), now, now, now))
            row = db.execute('SELECT * FROM print_jobs WHERE session_id=? AND kind=?', (sid, kind)).fetchone()
            return self._public(row)

    def _public(self, row):
        return {'id': row['id'], 'session_id': row['session_id'], 'kind': row['kind'],
                'status': row['status'], 'attempts': row['attempts'],
                'error': row['error'], 'created': row['created'], 'updated': row['updated']}

    def list(self, limit=100):
        # Submitted jobs are retained as hidden deduplication tombstones: they
        # must never reappear in the operator history or be replayed after exit.
        with self.lock, self._connect() as db:
            rows = db.execute("SELECT * FROM print_jobs WHERE status != 'submitted' ORDER BY id DESC LIMIT ?", (max(1, min(500, int(limit))),)).fetchall()
            return [self._public(r) for r in rows]

    def claim(self):
        with self.lock, self._connect() as db:
            row = db.execute("SELECT * FROM print_jobs WHERE status='pending' AND next_try<=? ORDER BY id LIMIT 1", (self.clock(),)).fetchone()
            if not row:
                return None
            db.execute("UPDATE print_jobs SET status='submitting',attempts=attempts+1,updated=? WHERE id=? AND status='pending'", (self.clock(), row['id']))
            return dict(row)

    def finish(self, job_id, status, error=''):
        if status not in ('pending','submitted','failed','uncertain'):
            raise ValueError('Status tidak valid')
        with self.lock, self._connect() as db:
            row = db.execute('SELECT attempts FROM print_jobs WHERE id=?', (job_id,)).fetchone()
            if not row:
                return
            # Rendering and QR readiness are safe to recheck quickly because HTTP 409
            # guarantees the Windows spool submission did not begin.
            # Do NOT retry transport/unknown-spool errors: those remain uncertain.
            delay = 2 if status == 'pending' else min(60, 3 * 2 ** min(5, row['attempts']))
            db.execute('UPDATE print_jobs SET status=?,error=?,next_try=?,updated=? WHERE id=? AND status=\'submitting\'',
                       (status, str(error)[:1200], self.clock()+delay, self.clock(), job_id))

    def retry(self, job_id):
        with self.lock, self._connect() as db:
            row = db.execute('SELECT * FROM print_jobs WHERE id=?', (int(job_id),)).fetchone()
            if not row:
                raise ValueError('Pekerjaan tidak ditemukan')
            if row['status'] not in ('failed', 'uncertain'):
                raise ValueError('Hanya pekerjaan gagal atau tidak pasti yang dapat diulang')
            db.execute("UPDATE print_jobs SET status='pending',next_try=?,error='',updated=? WHERE id=?", (self.clock(), self.clock(), job_id))
            return self._public(db.execute('SELECT * FROM print_jobs WHERE id=?', (job_id,)).fetchone())

    def process_once(self):
        job = self.claim()
        if not job:
            return False
        url = self.base_url + '/api/session/' + job['session_id'] + '/print'
        data = job['settings_json'].encode('utf-8')
        req = urllib.request.Request(url, data=data, headers={'Content-Type':'application/json'}, method='POST')
        try:
            with urllib.request.urlopen(req, timeout=75) as response:
                result = json.loads(response.read().decode('utf-8'))
            if result.get('ok'):
                self.finish(job['id'], 'submitted')
            else:
                self.finish(job['id'], 'uncertain', result.get('error') or 'Respons cetak tidak diketahui')
        except urllib.error.HTTPError as exc:
            try:
                result = json.loads(exc.read().decode('utf-8'))
                error = str(result.get('error') or exc)
            except (ValueError, UnicodeError):
                error = str(exc)
            # 409 means no spool submission occurred: render/QR can safely retry.
            if exc.code == 409:
                self.finish(job['id'], 'pending', error)
            elif exc.code in (400, 404, 501):
                self.finish(job['id'], 'failed', error)
            else:
                self.finish(job['id'], 'uncertain', error)
        except Exception as exc:
            # A connection loss may happen AFTER Windows accepted the print.
            self.finish(job['id'], 'uncertain', str(exc))
        return True

    def run(self):
        while not self.stop_event.is_set():
            if not self.process_once():
                self.stop_event.wait(1.0)

    def start(self):
        # Independent workers let Windows spool to both physical printers
        # without waiting for one printer's slow driver to finish first.
        threads = []
        for index in (1, 2):
            thread = threading.Thread(target=self.run, name=f'kaca-print-worker-{index}', daemon=True)
            thread.start()
            threads.append(thread)
        return threads
