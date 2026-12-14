import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.core.llm_client import generate_structured_notes

def run_tests():
    meeting_prompt_path = ROOT_DIR / "backend" / "prompts" / "meeting.txt"
    class_prompt_path = ROOT_DIR / "backend" / "prompts" / "class.txt"

    with open(meeting_prompt_path, "r", encoding="utf-8") as f:
        meeting_prompt = f.read()

    with open(class_prompt_path, "r", encoding="utf-8") as f:
        class_prompt = f.read()

    sample_meeting = (
        "Welcome everyone to the Minor Project kickoff meeting. "
        "We agreed that John will finish the backend implementation by Friday. "
        "Sarah will review the pull request by Sunday. "
        "We also decided to use SQLite as our primary local database. "
        "One open question is whether we will have time to implement speaker diarization later."
    )

    sample_class = (
        "Good morning class. Today we are covering Operating System CPU scheduling. "
        "A critical concept is the difference between preemptive and non-preemptive scheduling. "
        "Preemptive scheduling allows the OS kernel to interrupt an actively running process "
        "when a higher-priority task arrives, like in Round Robin. "
        "In non-preemptive scheduling, like First-Come First-Served, a process keeps the CPU "
        "until it voluntarily yields or terminates. "
        "For your homework, please solve the turnaround time problems on page 42 by Wednesday."
    )

    print("--- 1. Testing Meeting Summarization ---")
    meeting_result = generate_structured_notes(meeting_prompt, sample_meeting)
    print(f"Title       : {meeting_result['title']}")
    print(f"Mode        : {meeting_result['mode']}")
    print(f"Summary     : {meeting_result['summary']}")
    print(f"Decisions   : {meeting_result['decisions']}")
    print(f"Action Items: {meeting_result['action_items']}")
    print("✅ Meeting summarization and schema validation passed!")

    print("\n--- 2. Testing Class Summarization ---")
    class_result = generate_structured_notes(class_prompt, sample_class)
    print(f"Title             : {class_result['title']}")
    print(f"Mode              : {class_result['mode']}")
    print(f"Key Terms Count   : {len(class_result['key_terms'])}")
    print(f"Revision Questions: {class_result['revision_questions']}")
    print("✅ Class summarization and schema validation passed!")

if __name__ == "__main__":
    run_tests()
