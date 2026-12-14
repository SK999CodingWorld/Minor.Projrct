import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import uuid
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.app import app
from backend.core.storage import init_db, save_note, get_note, list_notes, delete_note
from backend.core.exporter import to_markdown, to_pdf

def run_tests():
    print("--- 1. Testing SQLite Storage ---")
    init_db()
    test_id = str(uuid.uuid4())
    sample_result = {
        "title": "Database Architecture Sync",
        "mode": "meeting",
        "summary": "Team aligned on SQLite for local note storage and ReportLab for PDF rendering.",
        "decisions": ["Store structured notes in SQLite", "Enable local PDF and Markdown exports"],
        "action_items": [{"task": "Wire history table into UI", "owner": "Atharva", "deadline": "Friday", "priority": "high"}],
        "notes": [{"heading": "Storage Engine", "points": ["Zero configuration local SQLite file.", "Thread-safe connection handling."]}],
        "key_terms": [],
        "revision_questions": []
    }

    save_note(
        note_id=test_id,
        title=sample_result["title"],
        mode="meeting",
        source_file="architecture_sync.mp3",
        transcript="Team aligned on SQLite for local note storage.",
        result_json=sample_result
    )

    note = get_note(test_id)
    assert note is not None
    assert note["title"] == "Database Architecture Sync"
    print(f"✅ Note saved & retrieved: {note['title']}")

    notes_list = list_notes()
    assert any(n["id"] == test_id for n in notes_list)
    print(f"✅ Note found in list_notes() (Total notes: {len(notes_list)})")

    print("\n--- 2. Testing Exporters ---")
    md_output = to_markdown(sample_result)
    assert "# Database Architecture Sync" in md_output
    assert "Wire history table into UI" in md_output
    print(f"✅ Markdown exporter passed ({len(md_output)} chars)")

    pdf_bytes = to_pdf(sample_result)
    assert len(pdf_bytes) > 500
    assert pdf_bytes.startswith(b"%PDF")
    print(f"✅ PDF exporter passed ({len(pdf_bytes)} bytes)")

    print("\n--- 3. Testing Flask History & Export Routes ---")
    client = app.test_client()

    # GET /api/history
    res = client.get('/api/history')
    assert res.status_code == 200
    assert any(n["id"] == test_id for n in res.get_json())
    print("✅ GET /api/history passed")

    # GET /api/history/<id>
    res = client.get(f'/api/history/{test_id}')
    assert res.status_code == 200
    assert res.get_json()["result"]["title"] == "Database Architecture Sync"
    print("✅ GET /api/history/<id> passed")

    # GET /api/export/<id>?format=md
    res = client.get(f'/api/export/{test_id}?format=md')
    assert res.status_code == 200
    assert b"# Database Architecture Sync" in res.data
    print("✅ GET /api/export/<id>?format=md passed")

    # GET /api/export/<id>?format=pdf
    res = client.get(f'/api/export/{test_id}?format=pdf')
    assert res.status_code == 200
    assert res.data.startswith(b"%PDF")
    print("✅ GET /api/export/<id>?format=pdf passed")

    # DELETE /api/history/<id>
    del_res = client.delete(f'/api/history/{test_id}')
    assert del_res.status_code == 200
    assert get_note(test_id) is None
    print("✅ DELETE /api/history/<id> passed")

    print("\n🎉 ALL PART 8 TESTS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    run_tests()
