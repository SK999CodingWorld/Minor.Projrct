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

# Upload, logs, and storage directories
UPLOAD_DIR = BASE_DIR / "backend" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

LOG_DIR = BASE_DIR / "backend" / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = BASE_DIR / "backend" / "notes.db"
