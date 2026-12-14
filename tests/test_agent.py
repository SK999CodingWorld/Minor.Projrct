import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.core.agent import run_pipeline

def my_progress_callback(msg):
    print(f"🔄 STATUS: {msg}")

def run_tests():
    # Create an artificially long transcript (>3000 words) by repeating text
    base_text = (
        "In this meeting we discussed the Q3 marketing budget. Sarah needs to send the budget report by Monday. "
        "We also decided to increase ad spend on social media. "
        "Later, John mentioned he will look into the server costs by Tuesday. "
    )
    long_transcript = (base_text * 150) # Generates ~4000 words
    
    word_count = len(long_transcript.split())
    print(f"--- Testing Map-Reduce on Transcript with {word_count} words ---")
    
    result = run_pipeline(long_transcript, mode="meeting", progress_cb=my_progress_callback)
    
    print("\n✅ Final Pipeline Result:")
    print(f"Title       : {result['title']}")
    print(f"Summary     : {result['summary']}")
    print(f"Action Items: {len(result['action_items'])} unique items found.")
    print(f"Notes Count : {len(result['notes'])}")
    print(f"Decisions   : {result['decisions']}")

if __name__ == "__main__":
    run_tests()
