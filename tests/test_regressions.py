"""Offline regression checks; never call paid services or the user's database."""
import io
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.core import storage, jobs


class RegressionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp.name) / "notes.db"
        self.db_patch = patch.object(storage, "DB_PATH", self.db_path)
        self.db_patch.start()
        storage.init_db()
        jobs.JOBS.clear()

    def tearDown(self):
        jobs.JOBS.clear()
        self.db_patch.stop()
        self.temp.cleanup()

    def test_connections_close_after_success_and_failure(self):
        with storage.get_db() as connection:
            connection.execute("SELECT 1")
        with self.assertRaises(Exception):
            connection.execute("SELECT 1")
        with self.assertRaises(RuntimeError):
            with storage.get_db() as failed:
                raise RuntimeError("rollback")
        with self.assertRaises(Exception):
            failed.execute("SELECT 1")

    def test_auto_mode_persists_detected_class(self):
        result = {"title": "Lecture", "mode": "class", "summary": "Lecture summary"}
        jid = jobs.create_job()
        with patch.object(jobs, "run_pipeline", return_value=result):
            jobs._process_job(jid, None, "word " * 40, "auto", "lecture.txt")
        self.assertEqual(jobs.get_job(jid)["status"], "done")
        with storage.get_db() as db:
            self.assertEqual(db.execute("SELECT mode FROM notes").fetchone()[0], "class")

    def test_existing_auto_history_uses_result_mode(self):
        storage.save_note("legacy", "Lecture", "auto", "lecture.txt", "text",
                          {"title": "Lecture", "mode": "class", "summary": "Summary"})
        self.assertEqual(storage.get_note("legacy")["mode"], "class")
        self.assertEqual(storage.list_notes()[0]["mode"], "class")
        self.assertNotIn("result_json", storage.list_notes()[0])

    def test_short_input_avoids_llm_and_persists_mode(self):
        jid = jobs.create_job()
        with patch.object(jobs, "run_pipeline") as llm:
            jobs._process_job(jid, None, "Short input", "auto", "short.txt")
        llm.assert_not_called()
        self.assertEqual(storage.get_note(jid)["mode"], "meeting")

    def test_save_failure_marks_job_failed(self):
        for text in ["Short input", "word " * 40]:
            with self.subTest(text_length=len(text)):
                jid = jobs.create_job()
                with patch.object(jobs, "save_note", side_effect=RuntimeError("Disk unavailable")), patch.object(
                    jobs, "run_pipeline", return_value={"title": "Test", "mode": "class"}
                ):
                    jobs._process_job(jid, None, text, "auto", "test.txt")
                self.assertEqual(jobs.get_job(jid)["status"], "failed")
                self.assertIn("Disk unavailable", jobs.get_job(jid)["error"])

    def test_full_queue_rejects_and_removes_upload(self):
        upload = Path(self.temp.name) / "upload.wav"
        upload.write_bytes(b"audio")
        slots = threading.BoundedSemaphore(1)
        slots.acquire()
        with patch.object(jobs, "_JOB_SLOTS", slots):
            with self.assertRaises(jobs.JobQueueFull):
                jobs.start_job(file_path=str(upload))
        self.assertFalse(upload.exists())
        self.assertFalse(jobs.JOBS)

    def test_worker_releases_capacity_on_failure(self):
        slots = threading.BoundedSemaphore(1)
        slots.acquire()
        with patch.object(jobs, "_JOB_SLOTS", slots), patch.object(
            jobs, "_process_job", side_effect=RuntimeError("failure")
        ):
            with self.assertRaises(RuntimeError):
                jobs._run_queued_job()
        self.assertTrue(slots.acquire(blocking=False))

    def test_api_queue_full_returns_retryable_error(self):
        from backend.app import app
        with patch("backend.app.start_job", side_effect=jobs.JobQueueFull("Queue full")):
            response = app.test_client().post("/api/jobs", data={"text": "A short input"})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.headers["Retry-After"], "5")


if __name__ == "__main__":
    unittest.main(verbosity=2)
