# ⚡ GigaChad AI — Autonomous Meeting & Class Notes Summarizer Agent

An end-to-end AI Agent that converts recorded meetings, classroom lectures, PDF documents, and raw transcripts into structured topic-wise notes, executive summaries, action items, study flashcards, and downloadable reports. Built with **Python, OpenAI Whisper, Google Gemini (`google-genai`), Flask, SQLite, ReportLab, and a Tailwind CSS Web Dashboard**.

---

## ✨ Key Features
- **Local Speech-to-Text (`transcriber.py`)**: Uses OpenAI Whisper (`base` model by default) with automatic CPU `fp32` / GPU `fp16` detection and FFmpeg audio decoding.
- **Autonomous Context Mode Detection (`agent.py`)**: Inspects the opening ~1,500 words of any session to classify it as a **Meeting** or **Class/Lecture**, dynamically routing to specialized system prompts (with manual override support).
- **Map-Reduce Long-Transcript Engine (`chunker.py` + `agent.py`)**: Splits transcripts over 2,500 words into 2,500-word chunks with 200-word overlap, extracts structured insights with at most two concurrent chunk requests (**Map**), deduplicates tasks/decisions, and synthesizes a cohesive global title and summary (**Reduce**).
- **Strict JSON Validation & Auto-Repair (`schemas.py` + `llm_client.py`)**: Enforces Pydantic schemas, provider-side response schemas plus JSON output (`application/json`), bounded retries and fallback model attempts, and automatic self-correction retries.
- **Multi-Workspace Web UI (`frontend/index.html`)**: Includes a SaaS Landing Page, light-themed workspace, dedicated **Meetings & Video**, **PDF & Docs (with Interactive Q&A)**, and **ZeroGPT AI Writing & Detection** suites.
- **Persistent SQLite History & Exports (`storage.py` + `exporter.py`)**: Saves all sessions locally in `backend/notes.db` and exports notes to **Markdown (`.md`)** and **PDF (`.pdf`)**.

---

## 🏗️ System Architecture

```text
[Audio Upload (MP3/WAV/M4A/MP4)]      [PDF / Pasted Transcript]
               │                                  │
               ▼                                  │
     ┌───────────────────┐                        │
     │  OpenAI Whisper   │                        │
     │ (Local STT Model) │                        │
     └─────────┬─────────┘                        │
               └────────────────┬─────────────────┘
                                ▼
                     [Cleaned Raw Transcript]
                                │
                                ▼
                 ┌─────────────────────────────┐
                 │  Agent Mode Classifier      │
                 │  (First 1,500 Words -> LLM) │
                 └──────┬───────────────┬──────┘
                        │               │
             "meeting"  ▼               ▼  "class"
               [meeting.txt]         [class.txt]
                        └───────┬───────┘
                                ▼
                 ┌─────────────────────────────┐
                 │  Overlapping Word Chunker   │
                 │ (2,500 words / 200 overlap) │
                 └──────────────┬──────────────┘
                                │
          ┌─────────────────────┼─────────────────────┐
          ▼                     ▼                     ▼
   [Chunk 1 (MAP)]       [Chunk 2 (MAP)]       [Chunk N (MAP)]
          └─────────────────────┼─────────────────────┘
                                ▼
                 ┌─────────────────────────────┐
                 │  REDUCE Phase (Merge Lists, │
                 │  Dedupe + Final Summary)    │
                 └──────────────┬──────────────┘
                                │
                                ▼
                 ┌─────────────────────────────┐
                 │ Pydantic Schema Validation  │
                 └──────┬───────────────┬──────┘
                        ▼               ▼
              [SQLite (notes.db)]  [MD / PDF Exporter]
```

---

## 🚀 Setup & Installation (Windows)

### 1. Prerequisites
- Python 3.10+
- FFmpeg installed and added to system PATH (`winget install ffmpeg`)
- Google Gemini API Key (Free tier from Google AI Studio)

### 2. Configure Virtual Environment & Install Dependencies
```powershell
cd notes-agent
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
```

### 3. Configure `.env`
Create a `.env` file in the `notes-agent/` root folder:
```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-flash-latest
WHISPER_MODEL=base
```

### 4. Run the Application
Start the Flask backend server:
```powershell
python backend/app.py
```
Open `http://127.0.0.1:5000` in your browser. Flask serves the frontend and API together. The normal startup binds to your computer only, with debug mode disabled.

---

## Interactive exam practice

In **PDF & Docs**, use **Practice with a quiz** after summarizing a document, or enter an exam topic without uploading a file. Choose 3, 5, or 10 questions and a difficulty level, then click **Quiz me**.

- Questions appear one at a time with four clickable answers.
- Choosing an answer reveals the correct option and a teaching explanation.
- Finish to see your score, review each answer, or retry the same questions.
- In document Q&A, choose **Quiz me** as the response style, or ask for a quiz in the question box.
- Document quizzes use up to the first 40,000 characters; the UI discloses when context is shortened. Topic quizzes use general model knowledge. AI-generated answers should be checked against course materials.
- Practice sessions stay in the browser and reset when a different document result is opened.

## Offline regression checks

Run these from `notes-agent/` with the virtual environment active:

```powershell
python tests/test_unit_suite.py
python tests/test_regressions.py
python tests/test_quiz.py
python tests/test_quality.py
node tests/test_quiz_frontend.cjs
```

The regression suites replace AI calls with fixtures and use temporary databases. They cover detected-mode history, connection cleanup, storage failures, queue rejection, quiz schemas and API validation, answer locking, navigation, scoring, review, retry, and text rendering. The frontend test requires Node.js and uses a minimal DOM fixture; it does not replace a real browser accessibility or layout review.

## 🧪 Running Tests & Sample Generation

```powershell
# 1. Generate the 3 evaluation samples in /samples
python generate_samples.py

# 2. Run unit tests
python tests/test_unit_suite.py

# 3. Run API and storage/exporter tests
python tests/test_api.py
python tests/test_storage_exporter.py
```

---

## ⚠️ Limitations & Guardrails
- **Bounded, restart-aware processing**: Three background workers process at most ten admitted jobs (running plus waiting). A full queue returns HTTP 503 with retry guidance. Job state and source text are checkpointed in SQLite; queued jobs resume after restart, and jobs with a saved transcript resume summarization. An audio job interrupted before its transcript is checkpointed can resume only while its uploaded file is still present. If summarization is interrupted, the model request may need to run again. Whisper inference is serialized to protect the shared model.
- **No Speaker Diarization**: Standard Whisper transcription does not label individual speaker voices (Speaker A vs. Speaker B) unless names are spoken in context.
- **Local CPU transcription speed**: Processing time varies with hardware, model size, and recording length; no benchmark is claimed.
- **Local application**: Authentication, multi-user ownership, persistent task recovery, and production hosting configuration are still needed before public deployment.
- **Writing estimates**: AI/human percentages are model-generated style estimates, not validated authorship probabilities.


## Reliability and evaluation

All AI features share one request adapter with a 30-second per-request timeout, at most two attempts per model, and at most two distinct models. Authentication failures stop immediately. Configure optional fallbacks with `GEMINI_FALLBACK_MODELS` (comma-separated; only the first two total models are used). JSON repair may make one additional bounded generation sequence. Quota limits and actual provider response time still affect latency.

Long summaries preserve input chunk order, merge repeated note headings and points, and keep otherwise identical tasks with different owners or deadlines. Open questions appear in both the meeting UI and exports. Document Q&A selects labelled passages by lexical relevance across the entire document; this is not an embedding retrieval system and may miss paraphrased concepts. Its prompt requests excerpt references and acknowledgement when the selected evidence is insufficient.

Before claiming a high evaluation score, run a held-out set of real meetings, lectures, and documents and record:

- Transcription word error rate against manually corrected transcripts.
- Correctly extracted decisions, owners, deadlines, and unresolved questions against human labels.
- Unsupported factual claims in summaries and answers.
- End-to-end latency on stated hardware, separately for transcription and AI requests.
- Successful export, history restore, and interrupted-service behavior.
- A real browser review on desktop and mobile, including keyboard use.

The current offline tests establish implementation behavior with fixtures. They do not establish live AI accuracy, production readiness, measured speed improvements, or an academic grade.


## Workspace interface

The app opens on Overview with quick access to recordings, documents, writing tools, and a searchable library. Library filters separate meeting sessions and class notes using the saved result mode.

The document workspace keeps source controls alongside four output tabs: **Notes**, **Ask your source**, **Flashcards**, and **Practice quiz**. Flashcards reuse key terms and definitions already extracted into your notes; revealing and navigating them needs no additional AI request. Loading another document resets those cards. Arrow keys, Home, and End navigate the study tabs. The separate **Quiz practice** section supports topic or saved-note quizzes, optional 5/10/15 minute timers, progress by topic, and current/longest study streaks. Up to 30 attempts are stored in browser-local storage, including scores and missed questions for review. Generated question feedback includes explanations for incorrect options.

Interaction references consulted for this iteration:
- [Google's study tools overview](https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-student-features/): source-based study and practice tools.
- [Otter conversation guide](https://help.otter.ai/hc/en-us/articles/5093228433687-Conversation-Page-Overview): separate summary/transcript access and visible next steps.
- [Knowt](https://knowt.com/): turning uploaded material into notes and practice resources.

These informed the workflow; the local app retains its own design and only exposes implemented capabilities. Browser visual QA has not been performed, as requested.
