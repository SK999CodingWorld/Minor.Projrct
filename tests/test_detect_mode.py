import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.core.agent import detect_mode

def run_tests():
    meeting_text = "Alright everyone, thanks for joining the Q3 sync. Let's go over the OKRs and see where we are blocked."
    class_text = "Good morning everyone. Today's lecture will cover the fundamentals of Newton's laws of motion. Please open your textbooks."
    
    print("--- Testing Agent Mode Detection ---")
    m_mode = detect_mode(meeting_text)
    print(f"Sample 1 detected as: {m_mode} (Expected: meeting)")
    
    c_mode = detect_mode(class_text)
    print(f"Sample 2 detected as: {c_mode} (Expected: class)")
    
    if m_mode == "meeting" and c_mode == "class":
        print("✅ Mode detection works perfectly!")

if __name__ == "__main__":
    run_tests()
