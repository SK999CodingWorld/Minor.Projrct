import os
import uuid
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from backend.core.agent import run_pipeline
from backend.core.storage import save_note, save_job, list_jobs, get_note
from backend.core.transcriber import diarize_segments

# In-memory working set backed by SQLite. The source text/audio path is retained
# only until a transcript checkpoint or terminal state has been saved.
JOBS = {}
_JOBS_LOCK = threading.RLock()
_EXECUTOR = ThreadPoolExecutor(max_workers=3, thread_name_prefix="notes-worker")
_JOB_SLOTS = threading.BoundedSemaphore(10)

_COND_LOCK = threading.Lock()
_JOB_CONDITIONS: dict[str, threading.Condition] = {}
_JOB_SEQ: dict[str, int] = {}


class JobQueueFull(Exception):
    """Raised when the workers and bounded waiting queue are full."""


def _get_condition(job_id: str) -> threading.Condition:
    with _COND_LOCK:
        cond = _JOB_CONDITIONS.get(job_id)
        if cond is None:
            cond = threading.Condition()
            _JOB_CONDITIONS[job_id] = cond
            _JOB_SEQ.setdefault(job_id, 0)
        return cond


def _notify_job(job_id: str):
    cond = _get_condition(job_id)
    with cond:
        _JOB_SEQ[job_id] = _JOB_SEQ.get(job_id, 0) + 1
        cond.notify_all()


def _update_job(job_id: str, **changes):
    with _JOBS_LOCK:
        job = JOBS[job_id]
        job.update(changes)
        save_job(job_id, job)
    _notify_job(job_id)
    return job


def get_job_seq(job_id: str) -> int:
    return _JOB_SEQ.get(job_id, 0)


def wait_for_job_update(job_id: str, last_seq: int, timeout: float = 15.0) -> int:
    cond = _get_condition(job_id)
    with cond:
        if _JOB_SEQ.get(job_id, 0) == last_seq:
            cond.wait(timeout=timeout)
        return _JOB_SEQ.get(job_id, 0)


def get_active_job_count() -> int:
    return sum(1 for job in JOBS.values() if job.get("status") in {"queued", "transcribing", "summarizing"})


def _submit_saved_job(job_id: str):
    """Reserve capacity and submit an already-persisted job to the worker pool."""
    if not _JOB_SLOTS.acquire(blocking=False):
        raise JobQueueFull("The processing queue is full. Please try again shortly.")
    job = JOBS[job_id]
    resume_transcript = job.get("transcript") if job.get("transcript") else None
    file_path = None if resume_transcript else job.get("file_path")
    text_input = None if resume_transcript else job.get("text_input")
    try:
        _EXECUTOR.submit(
            _run_queued_job,
            job_id,
            file_path,
            text_input,
            job.get("mode", "auto"),
            job.get("source_file", "pasted_text"),
            None,
            job.get("language"),
            job.get("template", "standard"),
            resume_transcript,
        )
    except Exception:
        _JOB_SLOTS.release()
        raise


def _run_queued_job(*args):
    try:
        _process_job(*args)
    finally:
        _JOB_SLOTS.release()


def create_job(
    *,
    file_path: str = None,
    text_input: str = None,
    mode: str = "auto",
    original_filename: str = None,
    language: str | None = None,
    template: str = "standard",
    job_id: str | None = None,
) -> str:
    """Create and persist a job before it is submitted to a worker."""
    job_id = job_id or str(uuid.uuid4())
    job = {
        "status": "queued",
        "progress": "Job queued...",
        "result": None,
        "transcript": None,
        "segments": [],
        "language": language or "en",
        "source_file": original_filename,
        "error": None,
        "created_at": datetime.now().isoformat(),
        "file_path": file_path,
        "text_input": text_input,
        "mode": mode,
        "template": template,
    }
    with _JOBS_LOCK:
        JOBS[job_id] = job
        save_job(job_id, job)
    _notify_job(job_id)
    return job_id


def get_job(job_id: str) -> dict:
    """Retrieve job details, including jobs restored from the SQLite store."""
    return JOBS.get(job_id)


def recover_pending_jobs():
    """Restore durable job status and resume every unfinished job on startup."""
    restored = list_jobs()
    active = {"queued", "transcribing", "summarizing"}
    recovered = 0
    for saved in restored:
        job_id = saved.pop("id")
        saved.pop("segments_json", None)
        saved.pop("result_json", None)
        current = JOBS.get(job_id)
        if current and current.get("status") in active:
            continue
        with _JOBS_LOCK:
            JOBS[job_id] = saved
        if saved.get("status") not in active:
            continue

        # A crash between saving the note and marking its job complete is safe
        # to recover without calling the LLM a second time.
        existing_note = get_note(job_id)
        if existing_note:
            _update_job(
                job_id,
                status="done",
                progress="Done!",
                result=existing_note["result_json"],
                transcript=existing_note.get("transcript", saved.get("transcript")),
                source_file=existing_note.get("source_file", saved.get("source_file")),
                file_path=None,
                text_input=None,
                error=None,
            )
            continue

        file_path = saved.get("file_path")
        if not saved.get("transcript") and file_path and not os.path.isfile(file_path):
            _update_job(
                job_id,
                status="failed",
                progress="Could not resume after restart.",
                error="The uploaded media file is missing, so this job could not be resumed. Please upload it again.",
                file_path=None,
                text_input=None,
            )
            continue
        if not saved.get("transcript") and not file_path and not saved.get("text_input"):
            _update_job(
                job_id,
                status="failed",
                progress="Could not resume after restart.",
                error="This job has no saved source text or media file, so it could not be resumed.",
            )
            continue

        _update_job(job_id, status="queued", progress="Resuming after restart...")
        try:
            _submit_saved_job(job_id)
            recovered += 1
        except JobQueueFull:
            _update_job(
                job_id,
                status="failed",
                progress="Could not resume after restart.",
                error="This job could not be resumed because the processing queue is full. Please submit it again.",
                file_path=None,
                text_input=None,
            )
        except Exception as error:
            _update_job(
                job_id,
                status="failed",
                progress="Could not resume after restart.",
                error=f"The job could not be restored: {error}",
                file_path=None,
                text_input=None,
            )
    return recovered


def _process_job(
    job_id: str,
    file_path: str,
    text_input: str,
    mode: str,
    original_filename: str,
    on_complete_cb=None,
    language: str | None = None,
    template: str = "standard",
    resume_transcript: str | None = None,
):
    """Worker function that runs inside a background thread."""
    try:
        cleanup_path = file_path or JOBS[job_id].get("file_path")
        if resume_transcript is not None:
            transcript = resume_transcript
        elif file_path:
            _update_job(job_id, status="transcribing", progress="Transcribing audio with Whisper...")
            from backend.core.transcriber import transcribe
            trans_res = transcribe(file_path, language=language)
            transcript = trans_res["text"]
            raw_segments = [
                {"start": segment["start"], "end": segment["end"], "text": segment["text"].strip()}
                for segment in trans_res.get("segments", []) if segment.get("text", "").strip()
            ]
            _update_job(
                job_id,
                segments=diarize_segments(raw_segments),
                language=trans_res.get("language", "unknown"),
            )
        else:
            transcript = (text_input or "").strip()
            _update_job(job_id, language=language if (language and language != "auto") else "en")

        # Checkpoint the transcript before deleting audio or summarizing. If the
        # process stops here, startup can resume from the transcript safely.
        _update_job(
            job_id,
            transcript=transcript,
            source_file=original_filename or "pasted_text",
            text_input=None,
        )
        if cleanup_path and os.path.exists(cleanup_path):
            try:
                os.remove(cleanup_path)
            except OSError:
                pass
        _update_job(job_id, file_path=None)

        word_count = len(transcript.split())
        if word_count < 30:
            short_res = {
                "title": "Short Transcript Notice",
                "mode": mode if mode in ["meeting", "class"] else "meeting",
                "summary": (
                    f"The provided transcript is very short ({word_count} words). "
                    "Please provide a recording or text with at least 30 words for full AI note generation. "
                    f"Raw content: \"{transcript}\""
                ),
                "notes": [{"heading": "Raw Input", "points": [transcript]}],
                "action_items": [],
                "decisions": [],
                "open_questions": [],
                "key_terms": [],
                "revision_questions": []
            }
            short_res["transcript_segments"] = JOBS[job_id]["segments"]
            save_note(
                note_id=job_id,
                title=short_res["title"],
                mode=short_res["mode"],
                source_file=original_filename or "pasted_text",
                transcript=transcript,
                result_json=short_res
            )
            _update_job(job_id, status="done", progress="Completed (Transcript too short for full analysis).", result=short_res)
            if on_complete_cb:
                on_complete_cb(job_id, JOBS[job_id])
            return

        _update_job(job_id, status="summarizing", progress="Analyzing content and generating notes...")

        def update_progress(msg: str):
            _update_job(job_id, progress=msg)

        result = run_pipeline(transcript, mode=mode, progress_cb=update_progress, template=template)
        result["transcript_segments"] = JOBS[job_id]["segments"]
        save_note(
            note_id=job_id,
            title=result.get("title", "Untitled"),
            mode=result["mode"],
            source_file=original_filename or "pasted_text",
            transcript=transcript,
            result_json=result
        )
        _update_job(
            job_id,
            status="done",
            progress="Done!",
            result=result,
            file_path=None,
            text_input=None,
        )
        if on_complete_cb:
            on_complete_cb(job_id, JOBS[job_id])

    except Exception as e:
        with _JOBS_LOCK:
            job = JOBS[job_id]
            job.update(
                status="failed",
                error=str(e),
                progress="Failed.",
                file_path=None,
                text_input=None,
            )
            try:
                save_job(job_id, job)
            except Exception:
                pass
        _notify_job(job_id)
    finally:
        if file_path and os.path.exists(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass


def start_job(
    file_path: str = None,
    text_input: str = None,
    mode: str = "auto",
    original_filename: str = None,
    on_complete_cb=None,
    language: str | None = None,
    template: str = "standard",
) -> str:
    """Admit at most ten durable jobs, processed by background workers."""
    if not _JOB_SLOTS.acquire(blocking=False):
        if file_path:
            try:
                os.remove(file_path)
            except OSError:
                pass
        raise JobQueueFull("The processing queue is full. Please try again shortly.")
    job_id = None
    try:
        job_id = create_job(
            file_path=file_path,
            text_input=text_input,
            mode=mode,
            original_filename=original_filename,
            language=language,
            template=template,
        )
        job = JOBS[job_id]
        _EXECUTOR.submit(
            _run_queued_job,
            job_id, file_path, text_input, mode, original_filename, on_complete_cb,
            language, template, None
        )
        return job_id
    except Exception:
        _JOB_SLOTS.release()
        if job_id and job_id in JOBS:
            try:
                _update_job(
                    job_id,
                    status="failed",
                    progress="Could not start job.",
                    error="The processing worker could not be started.",
                    file_path=None,
                    text_input=None,
                )
            except Exception:
                pass
        if file_path:
            try:
                os.remove(file_path)
            except OSError:
                pass
        raise
