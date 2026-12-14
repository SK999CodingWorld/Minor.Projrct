import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import whisper
import os
import subprocess
from dotenv import load_dotenv
import warnings

# Suppress standard CPU warnings from Whisper
warnings.filterwarnings("ignore", message="FP16 is not supported on CPU; using FP32 instead")
load_dotenv()

def test_whisper_load():
    model_name = os.getenv("WHISPER_MODEL", "base")
    print(f"Downloading/Loading Whisper model '{model_name}'...")
    print("(This might take a minute on the first run as it downloads the model...)")
    
    try:
        model = whisper.load_model(model_name)
        print("✅ Whisper model loaded successfully!")
        
        print("Checking if FFmpeg is accessible...")
        subprocess.run(["ffmpeg", "-version"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        print("✅ FFmpeg is installed and accessible!")
            
    except FileNotFoundError:
        print("❌ Error: FFmpeg is not installed or not in system PATH.")
        print("   Fix: Open PowerShell as Admin and run: winget install ffmpeg")
    except Exception as e:
        print(f"❌ Whisper failed: {e}")

if __name__ == "__main__":
    test_whisper_load()
