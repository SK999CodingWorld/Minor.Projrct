import os
from pathlib import Path
from dotenv import load_dotenv

# Locate the root folder where .env is stored
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(dotenv_path=BASE_DIR / ".env")

# App configurations
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-latest")
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "base")
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")
CORS_ALLOWED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "CORS_ALLOWED_ORIGINS",
        "http://127.0.0.1:5000,http://localhost:5000",
    ).split(",")
    if origin.strip()
]

# Upload, logs, and storage directories
UPLOAD_DIR = BASE_DIR / "backend" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

LOG_DIR = BASE_DIR / "backend" / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = Path(os.getenv("NOTES_DB_PATH", str(BASE_DIR / "backend" / "notes.db"))).expanduser()
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
