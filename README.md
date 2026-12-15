# GigaChad AI Notes Agent

An AI-assisted workspace for turning meetings, lectures, and documents into organized notes and study materials. The app combines a Flask and SQLite backend with a browser interface. Audio transcription runs locally with Whisper; note generation and study tools use the Google Gemini API.

**Repository:** [SK999CodingWorld/Minor.Projrct](https://github.com/SK999CodingWorld/Minor.Projrct)  
**Local address:** <http://127.0.0.1:5000>

## GitHub Pages static deployment

The repository includes `.github/workflows/pages.yml`. It publishes only the `frontend/` directory to GitHub Pages when frontend files are pushed to `main` (or when the workflow is started manually). The workflow writes the API endpoint into `frontend/config.js` at deploy time; no API URL is hard-coded into the published build.

1. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
2. To enable API features, host the Flask backend separately and add a repository Actions variable named `NOTES_AGENT_API_BASE_URL` with the backend origin, for example `https://api.example.com` (no `/api` suffix).
3. On that backend, set `CORS_ALLOWED_ORIGINS` to the exact frontend origin, such as `https://sk999codingworld.github.io`. For local use, the default allows only `http://127.0.0.1:5000` and `http://localhost:5000`.
4. Push a change under `frontend/` to `main`, or run **Deploy frontend to GitHub Pages** from the Actions tab.

If `NOTES_AGENT_API_BASE_URL` is unset, Pages publishes a static UI preview and displays that the backend is not configured. Uploads, AI tools, saved server notes, and saved-note quizzes need the Flask API. GitHub Pages cannot run this Python backend.

The backend currently has no user authentication or multi-user ownership. Do not connect a public Pages site to a publicly accessible backend until authentication, abuse protection, and production hosting configuration are in place. Keep `GEMINI_API_KEY` on the backend only; never place it in a Pages variable or frontend file.

## Features

- **Meetings:** Upload audio or video, paste a transcript, or provide a supported YouTube source. Whisper transcribes uploaded media locally; Gemini structures the result into a summary, topic notes, decisions, and action items.
- **Documents:** Upload PDF or text material, create structured notes, and ask source-based questions.
- **Study tools:** Generate flashcards from extracted key terms and definitions. Create quizzes from a topic, current document, or saved note; choose difficulty, question count, and an optional 5, 10, or 15 minute timer.
- **Quiz review:** Answer one question at a time, see explanations for the correct and incorrect options, review missed questions, and retry. Quiz streaks and topic progress are stored in browser-local storage.
- **Learning Lab:** A dedicated study studio adds Misconception Radar (missed quiz topics), Teach-back Coach (self-review prompts), Confidence Check (local confidence check-ins), Source Jumpback (return to source documents), and Concept Connections (a topic map from quiz history). Each tool has its own icon and responsive card. Radar and topic maps use saved quiz history; confidence check-ins stay in browser storage. AI evaluation and precise PDF page/timestamp citations require backend/source-location support and are not implied by the static preview.
- **Writing Lab:** Rewrite, paraphrase, summarize, translate, and review text with the available AI writing tools.
- **Library and exports:** Search and filter saved notes, reopen previous sessions, and export notes to Markdown or PDF.
- **Demo workspace:** Select **Explore the demo** on Home to preview sample notes and quiz insights, then try meeting notes, document notes, saved-note flashcards, an interactive local quiz, a Writing Lab example, and Learning Lab. Sample meeting and document results are included so those screens are useful without an AI backend. Demo examples are clearly labeled; quiz answers are not saved. Loading or hiding the demo leaves your saved notes and real quiz attempts unchanged. Choose Analyze to process new content with your configured backend.
- **Local persistence:** Notes and job checkpoints are stored in SQLite at `backend/notes.db`.
- **Responsive interface:** Warm cream and forest green styling, image assets, and layouts for desktop and mobile.

## Sign-in screen

The sign-in and create-account screens are currently **front-end previews only**. The forms validate required fields and matching passwords, but no account is created and credentials are not sent or saved. Expand **Demo how sign-in and sign-up work** to try sample sign-in, account creation, and password-mismatch flows. These use placeholder values only. Use **Open local workspace** to continue. Do not enter real account credentials. User accounts and access control have not been implemented.

## Architecture

```text
Audio/video ──> Local Whisper transcription ──┐
                                              ├─> Gemini processing ──> Structured notes
PDF/text ─────────────────────────────────────┘                            │
                                                                           ├─> SQLite history
                                                                           ├─> Browser study tools
                                                                           └─> Markdown / PDF export
```

The backend uses one web worker process with up to three background processing threads and ten admitted jobs. A single web process is required because live job state and event notifications are process-local. Job state is checkpointed in SQLite. Queued jobs and jobs with saved transcript text can resume after a restart; an interrupted audio job may need the source file again if transcription had not yet been checkpointed.

## Requirements

- Windows 10/11 (the included batch launchers target Windows)
- Python 3.10 or newer
- FFmpeg on `PATH` for audio/video transcription
- A Google Gemini API key for AI summaries, document Q&A, quizzes, and writing tools
- Node.js is optional and only needed for the JavaScript quiz check

## Run checks

Install the development dependencies in the active virtual environment, then run:

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest tests -q
node tests/test_quiz_frontend.cjs
```

## Run locally on Windows

Open PowerShell in the project root:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `.env` and add your Gemini key:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-flash-latest
WHISPER_MODEL=base
ADMIN_TOKEN=
```

`ADMIN_TOKEN` is optional. If set, it protects the database backup endpoint. Keep `.env` private and never commit your API key.

Start the app with either:

```powershell
.\run_local.bat
```

or:

```powershell
.\venv\Scripts\python.exe backend\app.py
```

Then open <http://127.0.0.1:5000>. The normal server binds to loopback (`127.0.0.1`) and is intended for local use.

## Run with Docker Compose

Create `.env` from `.env.example`, set `GEMINI_API_KEY` if you want AI features, then run:

```powershell
docker compose up --build
```

Compose binds to `127.0.0.1:5000` and stores SQLite data in the `notes_data` named volume. The image excludes `.env`, local databases, uploads, logs, and the Python virtual environment through `.dockerignore`.

For development, `.\dev_start.bat` runs the environment check and enables Flask's development reload behavior.

## Configuration and local data

| Path | Purpose |
| --- | --- |
| `.env` | API key and local configuration; do not commit |
| `backend/notes.db` | Saved notes and job checkpoints |
| `backend/uploads/` | Temporary uploaded source files |
| `backend/logs/` | Local application logs |
| `frontend/assets/` | UI illustrations used by the frontend |

Back up `backend/notes.db` if you need to preserve saved notes. The repository's `.gitignore` excludes the local database, uploads, logs, Python caches, virtual environments, `.env` files, and generated sample WAVs.

The login screen does not provide security boundaries. The app has not been configured for public hosting or multiple users. Do not expose this development server directly to the internet.

## Sample data

The public repository omits WAV files. On Windows, run:

```powershell
python generate_samples.py
```

This generates example meeting and lecture audio using Windows text-to-speech, a long synthetic transcript, and a sample PDF under `samples/`. Generated WAVs stay local and are ignored by Git.

## Offline checks

Run from the project root with the virtual environment active:

```powershell
python tests/test_unit_suite.py
python tests/test_regressions.py
python tests/test_quiz.py
python tests/test_quality.py
node tests/test_quiz_frontend.cjs
```

These checks use fixtures and local test data. They do not measure live Gemini accuracy, transcription speed, or production readiness.

## Known limitations

- AI-generated notes, answers, and explanations can be incorrect; confirm important study material with the original source.
- Whisper does not reliably identify individual speakers unless their names are present in the transcript.
- Transcription speed depends on the computer, Whisper model, and recording length.
- The quiz history and streak are local to the browser and device.
- The sign-in UI is not connected to account authentication.
- The Flask development server is for local use, not production hosting.
