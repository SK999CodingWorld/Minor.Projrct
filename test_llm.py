import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import os
from dotenv import load_dotenv
from google import genai

# Load secrets from .env
load_dotenv()

def test_gemini():
    api_key = os.getenv("GEMINI_API_KEY")
    model_name = os.getenv("GEMINI_MODEL", "gemini-flash-latest")
    
    if not api_key or api_key == "your_actual_api_key_here":
        print("❌ Error: Valid GEMINI_API_KEY not found in .env")
        return

    print(f"Testing Gemini API using model: {model_name}...")
    try:
        # Initialize the new google-genai SDK client
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=model_name,
            contents="Say 'Hello, API is working!' and nothing else."
        )
        print(f"✅ Success! Gemini says: {response.text}")
    except Exception as e:
        print(f"❌ Gemini API failed: {e}")

if __name__ == "__main__":
    test_gemini()
