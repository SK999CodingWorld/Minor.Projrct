import sys
import uuid
import json
import io
import os
import hmac
import time
import shutil
import logging
import threading
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path
from flask import Flask, request, jsonify, send_file, send_from_directory, Response, stream_with_context, g
from flask_cors import CORS
from werkzeug.exceptions import RequestEntityTooLarge, HTTPException

# Ensure project root is on sys.path so 'python backend/app.py' resolves imports cleanly
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import (
    UPLOAD_DIR, LOG_DIR, DB_PATH, GEMINI_API_KEY, GEMINI_MODEL,
    WHISPER_MODEL, ADMIN_TOKEN, CORS_ALLOWED_ORIGINS,
)
from backend.core.jobs import (
    start_job,
    get_job,
    get_job_seq,
    wait_for_job_update,
    get_active_job_count,
    recover_pending_jobs,
    JobQueueFull,
)
from backend.core.quiz import generate_quiz
from backend.core.llm_client import LLMError
from backend.core.docs import extract_text_from_file, ask_document_question, compare_documents, DocError
from backend.core.storage import (
    init_db, list_notes, get_note, save_note, update_note, delete_note, get_db,
    get_recoverable_upload_paths,
)
from backend.core.exporter import to_markdown, to_pdf
from backend.core.youtube import (
    extract_youtube_id,
    fetch_youtube_transcript,
    fetch_youtube_transcript_with_timestamps,
    parse_chapters_from_description,
    auto_detect_chapters,
    format_timestamp,
    YouTubeError,
)
from backend.core.transcriber import is_model_loaded, SUPPORTED_WHISPER_LANGUAGES
from backend.core.writing import (
    paraphrase_text,
    detect_ai_text,
    humanize_text,
    check_grammar_text,
    translate_text,
    WritingError
)

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": CORS_ALLOWED_ORIGINS}})

# Structured JSON logging to backend/logs/app.log
_log_handler = logging.FileHandler(LOG_DIR / "app.log", encoding="utf-8")
_log_handler.setLevel(logging.INFO)
app.logger.addHandler(_log_handler)
app.logger.setLevel(logging.INFO)

# Initialize SQLite database
init_db()

# Upload rules: Max 50 MB
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024
ALLOWED_EXTENSIONS = {'.mp3', '.wav', '.m4a', '.mp4', '.txt', '.pdf'}
MAX_TEXT_CHARS = 100_000

# In-memory sliding-window rate limiter for /api/jobs (10 requests / 60s per IP)
_RATE_LOCK = threading.Lock()
_RATE_HISTORY: dict[str, deque[float]] = defaultdict(deque)
_RATE_LIMIT = 10
_RATE_WINDOW = 60.0


def _sanitize_text(value: str, *, max_chars: int = MAX_TEXT_CHARS) -> str:
    if not isinstance(value, str):
        return ""
    cleaned = value.replace("\x00", "").strip()
    if len(cleaned) > max_chars:
        raise ValueError(f"Input exceeds the maximum length of {max_chars:,} characters.")
    return cleaned


def _validate_file_signature(file_path: Path, ext: str) -> bool:
    """Validates file magic bytes so mismatched/corrupted binaries are rejected early."""
    try:
        with open(file_path, "rb") as f:
            head = f.read(16)
    except OSError:
        return False

    if not head:
        return False

    if ext == ".pdf":
        return head.startswith(b"%PDF-")
    if ext == ".wav":
        return len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WAVE"
    if ext == ".mp3":
        # ID3v2 tag or MPEG audio frame sync
        return head.startswith(b"ID3") or (len(head) >= 2 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0)
    if ext in {".mp4", ".m4a"}:
        return len(head) >= 8 and head[4:8] == b"ftyp"
    if ext == ".txt":
        return b"\x00" not in head
    return False


def _cleanup_stale_uploads(max_age_seconds: int = 3600) -> int:
    """Removes abandoned upload files older than max_age_seconds."""
    now = time.time()
    removed = 0
    recoverable_paths = get_recoverable_upload_paths()
    for item in UPLOAD_DIR.iterdir():
        if item.name == ".gitkeep" or not item.is_file():
            continue
        try:
            if str(item.resolve()) in recoverable_paths:
                continue
            if (now - item.stat().st_mtime) >= max_age_seconds:
                item.unlink(missing_ok=True)
                removed += 1
        except OSError:
            pass
    return removed


def _check_rate_limit(client_ip: str) -> tuple[bool, int]:
    if app.testing or os.getenv("DISABLE_RATE_LIMIT") == "1":
        return True, 0
    now = time.monotonic()
    with _RATE_LOCK:
        bucket = _RATE_HISTORY[client_ip]
        while bucket and (now - bucket[0]) > _RATE_WINDOW:
            bucket.popleft()
        if len(bucket) >= _RATE_LIMIT:
            retry_after = max(1, int(_RATE_WINDOW - (now - bucket[0])) + 1)
            return False, retry_after
        bucket.append(now)
        return True, 0


# Clean stale temp uploads on startup
_cleanup_stale_uploads()
recover_pending_jobs()


@app.before_request
def _track_request_start():
    g.request_start = time.perf_counter()
    if request.path.startswith("/api/") and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("Origin")
        if origin and origin.rstrip("/") not in CORS_ALLOWED_ORIGINS:
            return jsonify({"error": "Requests from this website origin are not allowed."}), 403


@app.after_request
def _apply_headers_and_log(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: blob:; "
        "media-src 'self' blob:; "
        "frame-src 'self' blob:; "
        "connect-src 'self' http://127.0.0.1:5000 http://localhost:5000;"
    )
    if request.path.startswith("/api/"):
        elapsed_ms = round((time.perf_counter() - getattr(g, "request_start", time.perf_counter())) * 1000, 2)
        app.logger.info(json.dumps({
            "ts": datetime.now(timezone.utc).isoformat(),
            "method": request.method,
            "path": request.path,
            "status": response.status_code,
            "duration_ms": elapsed_ms,
        }))
    return response


@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(e):
    return jsonify({"error": "File is too large. Maximum allowed size is 50 MB."}), 413


@app.errorhandler(JobQueueFull)
def handle_queue_full(e):
    return jsonify({"error": str(e)}), 503, {"Retry-After": "5"}


@app.errorhandler(Exception)
def handle_unexpected_error(e):
    if isinstance(e, HTTPException):
        return jsonify({"error": e.description}), e.code
    app.logger.exception("Unhandled error")
    return jsonify({"error": "An internal server error occurred. Check the local server log for details."}), 500


@app.route('/')
def serve_index():
    return send_file(ROOT_DIR / 'frontend' / 'index.html')


@app.route('/style.css')
def serve_style():
    return send_file(ROOT_DIR / 'frontend' / 'style.css', mimetype='text/css')


@app.route('/config.js')
def serve_frontend_config():
    return send_file(ROOT_DIR / 'frontend' / 'config.js', mimetype='text/javascript')


@app.route('/assets/<path:asset_name>')
def serve_frontend_asset(asset_name):
    return send_from_directory(ROOT_DIR / 'frontend' / 'assets', asset_name)


@app.route('/quiz.js')
def serve_quiz_script():
    return send_file(ROOT_DIR / 'frontend' / 'quiz.js', mimetype='text/javascript')


@app.route('/demo-data.js')
def serve_demo_data_script():
    return send_file(ROOT_DIR / 'frontend' / 'demo-data.js', mimetype='text/javascript')


@app.route('/workspace.js')
def serve_workspace_script():
    return send_file(ROOT_DIR / 'frontend' / 'workspace.js', mimetype='text/javascript')


@app.route('/learning-lab.js')
def serve_learning_lab_script():
    return send_file(ROOT_DIR / 'frontend' / 'learning-lab.js', mimetype='text/javascript')


@app.route('/api/health', methods=['GET'])
def health_check():
    db_ok = False
    try:
        with get_db() as conn:
            conn.execute("SELECT 1").fetchone()
        db_ok = True
    except Exception:
        db_ok = False

    disk_free_mb = None
    try:
        disk_free_mb = round(shutil.disk_usage(ROOT_DIR).free / (1024 * 1024), 1)
    except OSError:
        pass

    return jsonify({
        "status": "ok" if db_ok else "degraded",
        "message": "Backend is running!",
        "sqlite": "ok" if db_ok else "error",
        "whisper_loaded": is_model_loaded(),
        "whisper_model": WHISPER_MODEL,
        "gemini_configured": bool(GEMINI_API_KEY and GEMINI_API_KEY.strip()),
        "gemini_model": GEMINI_MODEL,
        "active_jobs": get_active_job_count(),
        "disk_free_mb": disk_free_mb,
    }), 200


# ----------------- Notes Agent Jobs API -----------------

@app.route('/api/jobs', methods=['POST'])
def create_job_route():
    client_ip = request.remote_addr or "127.0.0.1"
    allowed, retry_after = _check_rate_limit(client_ip)
    if not allowed:
        return jsonify({
            "error": "Too many analysis requests. Please wait a moment before submitting another job."
        }), 429, {"Retry-After": str(retry_after)}

    mode = request.form.get('mode', 'auto').lower()
    if mode not in {'auto', 'meeting', 'class'}:
        return jsonify({"error": "Invalid mode. Choose 'auto', 'meeting', or 'class'."}), 400

    language = request.form.get('language', 'auto').strip().lower()
    if language not in SUPPORTED_WHISPER_LANGUAGES:
        language = 'auto'

    template = request.form.get('template', 'standard').strip().lower()
    if template not in {'standard', 'standup', 'design_review'}:
        template = 'standard'

    # Case 1: File uploaded (Audio or Document)
    if 'file' in request.files and request.files['file'].filename != '':
        file = request.files['file']
        orig_filename = file.filename
        ext = Path(orig_filename).suffix.lower()

        if ext not in ALLOWED_EXTENSIONS:
            return jsonify({
                "error": f"Unsupported file extension '{ext}'. Allowed: mp3, wav, m4a, mp4, txt, pdf."
            }), 400

        # Save to temp file with random UUID name
        temp_filename = f"{uuid.uuid4()}{ext}"
        save_path = UPLOAD_DIR / temp_filename
        file.save(str(save_path))

        if save_path.stat().st_size == 0:
            save_path.unlink(missing_ok=True)
            return jsonify({"error": "Uploaded file is empty (0 bytes)."}), 400

        if not _validate_file_signature(save_path, ext):
            save_path.unlink(missing_ok=True)
            return jsonify({
                "error": f"File contents do not match the '{ext}' format. Please upload a valid {ext} file."
            }), 400

        # If it's a document file (.pdf or .txt), extract text directly
        if ext in {'.pdf', '.txt'}:
            try:
                extracted_text = _sanitize_text(extract_text_from_file(str(save_path)), max_chars=500_000)
                save_path.unlink(missing_ok=True)
                if not extracted_text:
                    return jsonify({"error": "Document contains no readable text."}), 400
                job_id = start_job(
                    text_input=extracted_text,
                    mode=mode,
                    original_filename=orig_filename,
                    language=language,
                    template=template,
                )
                return jsonify({"job_id": job_id, "type": "document"}), 202
            except (DocError, ValueError) as e:
                save_path.unlink(missing_ok=True)
                return jsonify({"error": str(e)}), 400

        # Audio / Video file: process with Whisper
        job_id = start_job(
            file_path=str(save_path),
            mode=mode,
            original_filename=orig_filename,
            language=language,
            template=template,
        )
        return jsonify({"job_id": job_id, "type": "audio"}), 202

    # Case 2: Pasted text transcript / link text
    try:
        text_input = _sanitize_text(request.form.get('text', ''))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    if text_input:
        # Check if the input is a YouTube URL or Video ID
        yt_id = extract_youtube_id(text_input)
        if yt_id and ('youtube.com' in text_input or 'youtu.be' in text_input or len(text_input) == 11):
            try:
                yt_transcript = fetch_youtube_transcript(yt_id)
                job_id = start_job(
                    text_input=yt_transcript,
                    mode=mode,
                    original_filename=f"YouTube: {yt_id}",
                    language=language,
                    template=template,
                )
                return jsonify({"job_id": job_id, "type": "youtube"}), 202
            except YouTubeError as yt_err:
                return jsonify({"error": str(yt_err)}), 400

        job_id = start_job(
            text_input=text_input,
            mode=mode,
            original_filename="pasted_text.txt",
            language=language,
            template=template,
        )
        return jsonify({"job_id": job_id, "type": "text"}), 202

    return jsonify({"error": "Please provide either a media file, document, or text."}), 400


def _build_job_payload(job_id: str, job: dict) -> dict:
    response = {
        "status": job["status"],
        "progress": job["progress"],
        "job_id": job_id
    }
    if job["status"] in {"summarizing", "done", "failed"} and job.get("transcript") is not None:
        response["transcript"] = job["transcript"]
        response["segments"] = job.get("segments", [])
    if job["status"] == "done":
        response["result"] = job["result"]
        response["language"] = job["language"]
        response["source_file"] = job.get("source_file", "")
    elif job["status"] == "failed":
        response["error"] = job["error"]
    return response


@app.route('/api/jobs/<job_id>', methods=['GET'])
def get_job_route(job_id):
    job = get_job(job_id)
    if not job:
        return jsonify({"error": "Job not found."}), 404
    return jsonify(_build_job_payload(job_id, job)), 200


@app.route('/api/jobs/<job_id>/stream', methods=['GET'])
def stream_job_route(job_id):
    job = get_job(job_id)
    if not job:
        return jsonify({"error": "Job not found."}), 404

    def event_stream():
        last_seq = -1
        while True:
            current_job = get_job(job_id)
            if not current_job:
                yield f"event: error\ndata: {json.dumps({'error': 'Job not found.'})}\n\n"
                break
            seq = get_job_seq(job_id)
            if seq != last_seq:
                last_seq = seq
                payload = _build_job_payload(job_id, current_job)
                yield f"data: {json.dumps(payload)}\n\n"
                if current_job["status"] in {"done", "failed"}:
                    break
            else:
                # Keep-alive comment if no update occurred within timeout
                yield ": keepalive\n\n"
            wait_for_job_update(job_id, last_seq, timeout=15.0)

    return Response(
        stream_with_context(event_stream()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ----------------- History & Storage API -----------------

@app.route('/api/history', methods=['GET'])
def get_history_route():
    try:
        return jsonify(list_notes()), 200
    except Exception as e:
        app.logger.exception("Could not load note history")
        return jsonify({"error": "Could not load note history. Check the local server log for details."}), 500


@app.route('/api/history/<note_id>', methods=['GET'])
def get_single_history_route(note_id):
    note = get_note(note_id)
    if not note:
        return jsonify({"error": "Note not found."}), 404

    return jsonify({
        "status": "done",
        "job_id": note["id"],
        "title": note["title"],
        "mode": note["mode"],
        "source_file": note["source_file"],
        "created_at": note["created_at"],
        "result": note["result_json"],
        "transcript": note["transcript"],
        "tags": note.get("tags", []),
        "language": "en"
    }), 200


@app.route('/api/history/<note_id>', methods=['PATCH'])
@app.route('/api/notes/<note_id>', methods=['PATCH'])
def update_history_route(note_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please send a JSON object."}), 400

    title = data.get("title")
    result_patch = data.get("result")
    tags = data.get("tags")

    if title is not None and not isinstance(title, str):
        return jsonify({"error": "Title must be text."}), 400
    if result_patch is not None and not isinstance(result_patch, dict):
        return jsonify({"error": "Result patch must be an object."}), 400
    if tags is not None and not isinstance(tags, list):
        return jsonify({"error": "Tags must be a list."}), 400

    updated = update_note(note_id, title=title, result_json=result_patch, tags=tags)
    if not updated:
        return jsonify({"error": "Note not found."}), 404

    return jsonify({
        "status": "updated",
        "id": updated["id"],
        "title": updated["title"],
        "tags": updated.get("tags", []),
        "result": updated["result_json"],
    }), 200


@app.route('/api/history/<note_id>', methods=['DELETE'])
def delete_history_route(note_id):
    try:
        delete_note(note_id)
        return jsonify({"status": "deleted", "id": note_id}), 200
    except Exception as e:
        app.logger.exception("Could not delete saved note")
        return jsonify({"error": "Could not delete the saved note. Check the local server log for details."}), 500


# ----------------- Exporter API (PDF & Markdown) -----------------

@app.route('/api/export/<note_id>', methods=['GET'])
def export_note_route(note_id):
    fmt = request.args.get('format', 'md').lower()
    note = get_note(note_id)
    if not note:
        return jsonify({"error": "Note not found."}), 404

    result_data = note["result_json"]
    safe_title = "".join(c if c.isalnum() or c in "-_" else "_" for c in note.get("title", "notes")[:30])

    if fmt == 'pdf':
        try:
            pdf_bytes = to_pdf(result_data)
            return send_file(
                io.BytesIO(pdf_bytes),
                mimetype='application/pdf',
                as_attachment=True,
                download_name=f"{safe_title}_{note_id[:8]}.pdf"
            )
        except Exception as e:
            app.logger.exception("PDF note export failed")
            return jsonify({"error": "PDF export failed. Check the local server log for details."}), 500
    else:
        md_text = to_markdown(result_data)
        return send_file(
            io.BytesIO(md_text.encode('utf-8')),
            mimetype='text/markdown',
            as_attachment=True,
            download_name=f"{safe_title}_{note_id[:8]}.md"
        )


# ----------------- Document Q&A, Quiz & Compare API -----------------

@app.route('/api/docs/qa', methods=['POST'])
def doc_qa_route():
    data = request.get_json(silent=True) or request.form
    try:
        doc_text = _sanitize_text(data.get('document_text', ''), max_chars=500_000)
        question = _sanitize_text(data.get('question', ''), max_chars=5000)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    if not doc_text or not question:
        return jsonify({"error": "Both 'document_text' and 'question' are required."}), 400

    try:
        answer = ask_document_question(doc_text, question)
        return jsonify({"answer": answer}), 200
    except DocError as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/docs/compare', methods=['POST'])
def doc_compare_route():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please send a JSON object."}), 400
    try:
        doc_a = _sanitize_text(data.get('doc_a', ''), max_chars=200_000)
        doc_b = _sanitize_text(data.get('doc_b', ''), max_chars=200_000)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    if not doc_a or not doc_b:
        return jsonify({"error": "Please provide both Document A and Document B to compare."}), 400

    try:
        return jsonify(compare_documents(doc_a, doc_b)), 200
    except DocError as e:
        return jsonify({"error": str(e)}), 502


@app.route('/api/docs/quiz', methods=['POST'])
def document_quiz_route():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please send a JSON object."}), 400
    document_text = data.get('document_text', '')
    topic = data.get('topic', '')
    difficulty = data.get('difficulty', 'medium')
    count = data.get('count', 5)
    if not all(isinstance(value, str) for value in [document_text, topic, difficulty]):
        return jsonify({"error": "Document, topic, and difficulty must be text."}), 400
    document_text = document_text.replace("\x00", "")
    topic = topic.replace("\x00", "")
    if len(document_text) > 500000 or len(topic) > 1000:
        return jsonify({"error": "Document or topic is too long."}), 400
    if not document_text.strip() and not topic.strip():
        return jsonify({"error": "Provide document text or an exam topic."}), 400
    if type(count) is not int or not 1 <= count <= 10 or difficulty not in {'easy', 'medium', 'hard'}:
        return jsonify({"error": "Choose 1–10 questions and easy, medium, or hard difficulty."}), 400
    try:
        return jsonify(generate_quiz(document_text, topic, count, difficulty)), 200
    except LLMError:
        app.logger.exception("Quiz generation service failed")
        return jsonify({"error": "The AI service could not create a quiz. Please try again."}), 502
    except ValueError as error:
        return jsonify({"error": str(error)}), 422


# ----------------- Writing Lab API -----------------

@app.route('/api/writing/paraphrase', methods=['POST'])
def paraphrase_route():
    data = request.get_json(silent=True) or request.form
    try:
        text = _sanitize_text(data.get('text', ''))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    tone = data.get('tone', 'Standard')
    thinking = bool(data.get('thinking', False))

    if not text:
        return jsonify({"error": "Please provide text to paraphrase."}), 400

    try:
        result = paraphrase_text(text, tone=tone, thinking=thinking)
        return jsonify(result), 200
    except WritingError as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/writing/detect', methods=['POST'])
def detect_ai_route():
    data = request.get_json(silent=True) or request.form
    try:
        text = _sanitize_text(data.get('text', ''))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    if not text:
        return jsonify({"error": "Please provide text to analyze."}), 400

    try:
        result = detect_ai_text(text)
        return jsonify(result), 200
    except WritingError as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/writing/humanize', methods=['POST'])
def humanize_route():
    data = request.get_json(silent=True) or request.form
    try:
        text = _sanitize_text(data.get('text', ''))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    if not text:
        return jsonify({"error": "Please provide text to humanize."}), 400

    try:
        result = humanize_text(text)
        return jsonify(result), 200
    except WritingError as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/writing/grammar', methods=['POST'])
def grammar_route():
    data = request.get_json(silent=True) or request.form
    try:
        text = _sanitize_text(data.get('text', ''))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    if not text:
        return jsonify({"error": "Please provide text to check."}), 400

    try:
        result = check_grammar_text(text)
        return jsonify(result), 200
    except WritingError as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/writing/translate', methods=['POST'])
def translate_route():
    data = request.get_json(silent=True) or request.form
    try:
        text = _sanitize_text(data.get('text', ''))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    target_lang = data.get('target_language', 'Spanish')

    if not text:
        return jsonify({"error": "Please provide text to translate."}), 400

    try:
        result = translate_text(text, target_language=target_lang)
        return jsonify(result), 200
    except WritingError as e:
        return jsonify({"error": str(e)}), 500


# ----------------- YouTube Chapters API -----------------

@app.route('/api/youtube/chapters', methods=['POST'])
def youtube_chapters_route():
    """Extract chapters and transcript from a YouTube video."""
    data = request.get_json(silent=True) or request.form
    url_or_id = (data.get('url') or data.get('video_id') or '').strip()

    if not url_or_id:
        return jsonify({"error": "Please provide a YouTube URL or video ID."}), 400

    video_id = extract_youtube_id(url_or_id)
    if not video_id:
        return jsonify({"error": "Could not extract a valid YouTube video ID from the input."}), 400

    try:
        # Get full transcript text
        transcript_text = fetch_youtube_transcript(video_id)

        # Try to get timestamped snippets for auto-chapter detection
        chapters = []
        try:
            snippets = fetch_youtube_transcript_with_timestamps(video_id)
            # Try description-style chapters first (from transcript lines)
            chapters = parse_chapters_from_description(transcript_text)
            if not chapters and snippets:
                chapters = auto_detect_chapters(snippets)
        except Exception:
            pass

        # Format chapters for display
        formatted_chapters = []
        for ch in chapters:
            formatted_chapters.append({
                "timestamp": ch["timestamp"],
                "display_time": format_timestamp(ch["timestamp"]),
                "title": ch["title"],
            })

        return jsonify({
            "video_id": video_id,
            "transcript": transcript_text,
            "chapters": formatted_chapters,
            "chapter_count": len(formatted_chapters),
        }), 200

    except YouTubeError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        app.logger.exception("YouTube chapters extraction failed")
        return jsonify({"error": f"Failed to extract chapters: {str(e)}"}), 500


# ----------------- Maintenance & Admin API -----------------

@app.route('/api/cleanup', methods=['POST'])
def cleanup_uploads_route():
    max_age = request.args.get('max_age_seconds', default=3600, type=int)
    removed = _cleanup_stale_uploads(max_age_seconds=max(0, max_age))
    return jsonify({"status": "ok", "removed_files": removed}), 200


@app.route('/api/admin/backup', methods=['GET'])
def admin_backup_route():
    token = os.getenv("ADMIN_TOKEN", ADMIN_TOKEN)
    if not token:
        return jsonify({"error": "ADMIN_TOKEN is not configured in .env."}), 503
    auth_header = request.headers.get("Authorization", "")
    provided = auth_header[7:].strip() if auth_header.startswith("Bearer ") else ""
    if not provided or not hmac.compare_digest(provided, token):
        return jsonify({"error": "Unauthorized"}), 401
    if not DB_PATH.exists():
        return jsonify({"error": "Database file not found."}), 404
    return send_file(
        DB_PATH,
        mimetype="application/x-sqlite3",
        as_attachment=True,
        download_name=f"notes_backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.db"
    )


if __name__ == '__main__':
    is_dev = os.getenv("FLASK_ENV") == "development"
    app.run(host="127.0.0.1", port=5000, debug=is_dev, use_reloader=is_dev)
