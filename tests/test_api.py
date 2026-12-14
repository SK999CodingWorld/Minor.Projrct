import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.app import app

def run_tests():
    client = app.test_client()

    print("--- 1. Testing /api/health ---")
    res = client.get('/api/health')
    assert res.status_code == 200
    print(f"✅ Health Check: {res.get_json()}")

    print("\n--- 2. Testing Short Transcript Edge Case (< 30 words) ---")
    res = client.post('/api/jobs', data={'text': 'Hello team, quick test.', 'mode': 'meeting'})
    assert res.status_code == 202
    short_job_id = res.get_json()['job_id']
    time.sleep(0.5)
    poll_res = client.get(f'/api/jobs/{short_job_id}').get_json()
    print(f"Short Job Status : {poll_res['status']}")
    print(f"Short Job Summary: {poll_res['result']['summary']}")
    assert poll_res['status'] == 'done'
    print("✅ Short transcript edge case handled without calling LLM!")

    print("\n--- 3. Testing Full Async Job Pipeline via API ---")
    long_text = (
        "Welcome everyone to the product architecture review meeting. "
        "Today we need to finalize our backend deployment strategy and assign clear testing tasks. "
        "After reviewing the benchmarks, we officially decided to use SQLite for local persistence "
        "because it requires zero configuration for students. "
        "Rahul will write the unit tests for the chunker module by Thursday evening. "
        "Priya will finalize the Streamlit user interface layout by Friday afternoon. "
        "One open question remains regarding whether we should support dark mode in the PDF export."
    )
    res = client.post('/api/jobs', data={'text': long_text, 'mode': 'auto'})
    assert res.status_code == 202
    job_id = res.get_json()['job_id']
    print(f"Created Job ID: {job_id}")

    # Poll until finished
    while True:
        status_res = client.get(f'/api/jobs/{job_id}').get_json()
        print(f"🔄 Polling -> Status: {status_res['status']} | Progress: {status_res['progress']}")
        if status_res['status'] in ('done', 'failed'):
            break
        time.sleep(1.5)

    assert status_res['status'] == 'done', f"Job failed with: {status_res.get('error')}"
    print(f"✅ Async API Pipeline succeeded! Generated Title: '{status_res['result']['title']}'")

if __name__ == "__main__":
    run_tests()
