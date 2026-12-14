"""Offline tests for reliability, security, caching, SSE, tags/editing, and comparison."""
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.app import app
from backend.core import ai_service, exporter, jobs, storage, transcriber


class ImprovementTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp.name) / "notes.db"
        self.db_patch = patch.object(storage, "DB_PATH", self.db_path)
        self.db_patch.start()
        storage.init_db()
        jobs.JOBS.clear()
        ai_service.clear_ai_cache()
        app.testing = True
        self.client = app.test_client()

    def tearDown(self):
        jobs.JOBS.clear()
        ai_service.clear_ai_cache()
        self.db_patch.stop()
        self.temp.cleanup()

    def test_health_reports_extended_diagnostics_and_security_headers(self):
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["sqlite"], "ok")
        self.assertIn("whisper_loaded", data)
        self.assertIn("gemini_configured", data)
        self.assertIn("active_jobs", data)
        self.assertIn("disk_free_mb", data)
        self.assertEqual(res.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertIn("default-src 'self'", res.headers.get("Content-Security-Policy", ""))

    def test_magic_byte_validation_rejects_spoofed_pdf_and_mp3(self):
        fake_pdf = (io.BytesIO(b"MZ\x90\x00not a pdf"), "evil.pdf")
        res = self.client.post("/api/jobs", data={"file": fake_pdf, "mode": "class"}, content_type="multipart/form-data")
        self.assertEqual(res.status_code, 400)
        self.assertIn("do not match", res.get_json()["error"])

        fake_mp3 = (io.BytesIO(b"NOTANMP3DATA12345"), "fake.mp3")
        res2 = self.client.post("/api/jobs", data={"file": fake_mp3, "mode": "meeting"}, content_type="multipart/form-data")
        self.assertEqual(res2.status_code, 400)

    def test_input_sanitization_rejects_empty_and_oversized_text(self):
        res_empty = self.client.post("/api/jobs", data={"text": "   \x00  ", "mode": "meeting"})
        self.assertEqual(res_empty.status_code, 400)

        res_big = self.client.post("/api/jobs", data={"text": "a" * 100_005, "mode": "meeting"})
        self.assertEqual(res_big.status_code, 400)
        self.assertIn("maximum length", res_big.get_json()["error"])

    def test_sse_stream_emits_done_event(self):
        res = self.client.post("/api/jobs", data={"text": "Short note for SSE test.", "mode": "meeting"})
        self.assertEqual(res.status_code, 202)
        job_id = res.get_json()["job_id"]

        stream_res = self.client.get(f"/api/jobs/{job_id}/stream")
        self.assertEqual(stream_res.status_code, 200)
        self.assertIn("text/event-stream", stream_res.content_type)
        body = stream_res.get_data(as_text=True)
        self.assertIn("data: ", body)
        self.assertIn('"status": "done"', body)

    def test_ai_service_ttl_cache_avoids_duplicate_calls(self):
        mock_client = Mock()
        mock_client.models.generate_content.return_value = SimpleNamespace(text="Cached reply")
        with patch.object(ai_service, "get_client", return_value=mock_client):
            first = ai_service.generate_text("Explain SQLite WAL mode")
            second = ai_service.generate_text("Explain SQLite WAL mode")
        self.assertEqual(first, "Cached reply")
        self.assertEqual(second, "Cached reply")
        self.assertEqual(mock_client.models.generate_content.call_count, 1)

    def test_note_editing_tags_and_bookmark_exports(self):
        sample_result = {
            "title": "Initial Title",
            "mode": "meeting",
            "summary": "Initial summary.",
            "decisions": ["Use SQLite"],
            "action_items": [],
            "notes": [],
        }
        storage.save_note("n1", "Initial Title", "meeting", "sync.wav", "raw text", sample_result, tags=["eng"])

        patch_res = self.client.patch("/api/history/n1", json={
            "title": "Updated Sync",
            "tags": ["eng", "backend"],
            "result": {
                "summary": "Updated summary.",
                "bookmarks": [{"timestamp": "0:12", "note": "Key architecture call", "text": "SQLite WAL"}]
            }
        })
        self.assertEqual(patch_res.status_code, 200)
        updated = storage.get_note("n1")
        self.assertEqual(updated["title"], "Updated Sync")
        self.assertEqual(updated["tags"], ["eng", "backend"])
        self.assertEqual(updated["result_json"]["summary"], "Updated summary.")

        md_out = exporter.to_markdown(updated["result_json"])
        self.assertIn("Audio Bookmarks", md_out)
        self.assertIn("Key architecture call", md_out)

        pdf_bytes = exporter.to_pdf(updated["result_json"])
        self.assertTrue(pdf_bytes.startswith(b"%PDF-"))

    def test_document_comparison_endpoint(self):
        mock_json = json.dumps({
            "similarities": ["Both cover scheduling"],
            "differences": ["Doc B covers multilevel feedback queues"],
            "verdict": "Document B is more comprehensive.",
            "merged_summary": "Combined scheduling overview."
        })
        with patch("backend.core.docs.generate_text", return_value=mock_json):
            res = self.client.post("/api/docs/compare", json={"doc_a": "FCFS details", "doc_b": "MLFQ details"})
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["verdict"], "Document B is more comprehensive.")
        self.assertEqual(data["similarities"], ["Both cover scheduling"])

    def test_speaker_diarization_heuristic(self):
        segments = [
            {"start": 0.0, "end": 2.0, "text": "Hello everyone."},
            {"start": 2.3, "end": 4.0, "text": "Let's begin."},
            {"start": 6.2, "end": 8.0, "text": "Sounds good!"},
        ]
        labeled = transcriber.diarize_segments(segments, gap_threshold=1.5)
        self.assertEqual([s["speaker"] for s in labeled], ["Speaker A", "Speaker A", "Speaker B"])

    def test_cleanup_and_admin_backup_auth(self):
        res_clean = self.client.post("/api/cleanup")
        self.assertEqual(res_clean.status_code, 200)
        self.assertEqual(res_clean.get_json()["status"], "ok")

        with patch.dict("os.environ", {"ADMIN_TOKEN": "secret-token"}):
            unauth = self.client.get("/api/admin/backup")
            self.assertEqual(unauth.status_code, 401)
            with patch("backend.app.DB_PATH", self.db_path):
                ok = self.client.get("/api/admin/backup", headers={"Authorization": "Bearer secret-token"})
                self.assertEqual(ok.status_code, 200)
                ok.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
