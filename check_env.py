"""Environment and dependency readiness check for GigaChad AI Notes Agent."""
import os
import shutil
import sys
from pathlib import Path
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent


def main() -> int:
    load_dotenv(ROOT_DIR / ".env")
    issues = []
    warnings = []

    if sys.version_info < (3, 10):
        issues.append(f"Python 3.10+ required; found {sys.version.split()[0]}")
    else:
        print(f"[OK] Python {sys.version.split()[0]}")

    env_path = ROOT_DIR / ".env"
    if not env_path.exists():
        issues.append(".env file is missing (copy .env.example to .env)")
    else:
        print("[OK] .env file found")

    if not os.getenv("GEMINI_API_KEY", "").strip():
        warnings.append("GEMINI_API_KEY is empty in .env — AI summarization, Q&A, quiz, and writing tools require it.")
    else:
        print("[OK] GEMINI_API_KEY is configured")

    if shutil.which("ffmpeg"):
        print("[OK] ffmpeg is available on PATH")
    else:
        warnings.append("ffmpeg not found on PATH — required only for audio/video transcription with Whisper.")

    for folder in (ROOT_DIR / "backend" / "uploads", ROOT_DIR / "backend" / "logs"):
        folder.mkdir(parents=True, exist_ok=True)
        print(f"[OK] Directory ready: {folder.relative_to(ROOT_DIR)}")

    for warn in warnings:
        print(f"[WARN] {warn}")
    for err in issues:
        print(f"[ERROR] {err}")

    return 1 if issues else 0


if __name__ == "__main__":
    sys.exit(main())
