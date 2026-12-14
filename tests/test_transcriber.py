import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from pathlib import Path

# Add project root to path so backend imports resolve cleanly
ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.core.transcriber import transcribe, TranscriptionError

def run_tests():
    print("--- 1. Testing non-existent file error handling ---")
    try:
        transcribe("non_existent_file.wav")
        print("❌ Failed: Did not raise error for missing file.")
    except TranscriptionError as e:
        print(f"✅ Caught expected error: {e}")

    sample_path = ROOT_DIR / "samples" / "sample_test.wav"
    print(f"\n--- 2. Testing real transcription on {sample_path.name} ---")
    if not sample_path.exists():
        print(f"❌ Missing sample audio file: {sample_path}")
        print("Run the PowerShell audio generation command before running this test.")
        return

    try:
        output = transcribe(str(sample_path))
        print("✅ Transcription successful!")
        print(f"Detected Language : {output['language']}")
        print(f"Segments Count    : {len(output['segments'])}")
        print(f"Transcribed Text  : \"{output['text']}\"")
    except Exception as e:
        print(f"❌ Transcription failed: {e}")

if __name__ == "__main__":
    run_tests()
