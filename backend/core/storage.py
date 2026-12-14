import sqlite3
import json
from pathlib import Path
from contextlib import contextmanager
from backend.config import DB_PATH


@contextmanager
def get_db():
    """Establishes a connection to the SQLite database."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # Allows accessing columns by name (like a dictionary)
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db():
    """Creates storage tables if they don't exist yet and applies lightweight migrations."""
    with get_db() as conn:
        conn.execute('''
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                created_at TEXT,
                title TEXT,
                mode TEXT,
                source_file TEXT,
                transcript TEXT,
                result_json TEXT,
                tags TEXT DEFAULT '[]'
            )
        ''')
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(notes)").fetchall()}
        if "tags" not in cols:
            conn.execute("ALTER TABLE notes ADD COLUMN tags TEXT DEFAULT '[]'")
        conn.execute('''
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                status TEXT NOT NULL,
                progress TEXT NOT NULL,
                result_json TEXT,
                transcript TEXT,
                segments_json TEXT NOT NULL DEFAULT '[]',
                language TEXT,
                source_file TEXT,
                error TEXT,
                file_path TEXT,
                text_input TEXT,
                mode TEXT NOT NULL DEFAULT 'auto',
                template TEXT NOT NULL DEFAULT 'standard'
            )
        ''')


def save_job(job_id: str, job: dict):
    """Persist a job snapshot so in-flight work can be recovered after a restart."""
    with get_db() as conn:
        conn.execute('''
            INSERT INTO jobs (
                id, created_at, status, progress, result_json, transcript, segments_json,
                language, source_file, error, file_path, text_input, mode, template
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                status=excluded.status,
                progress=excluded.progress,
                result_json=excluded.result_json,
                transcript=excluded.transcript,
                segments_json=excluded.segments_json,
                language=excluded.language,
                source_file=excluded.source_file,
                error=excluded.error,
                file_path=excluded.file_path,
                text_input=excluded.text_input,
                mode=excluded.mode,
                template=excluded.template
        ''', (
            job_id,
            job.get("created_at"),
            job.get("status", "queued"),
            job.get("progress", "Job queued..."),
            json.dumps(job["result"]) if job.get("result") is not None else None,
            job.get("transcript"),
            json.dumps(job.get("segments") or []),
            job.get("language"),
            job.get("source_file"),
            job.get("error"),
            job.get("file_path"),
            job.get("text_input"),
            job.get("mode", "auto"),
            job.get("template", "standard"),
        ))


def list_jobs() -> list[dict]:
    """Load saved jobs in creation order, including terminal jobs for status polling."""
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM jobs ORDER BY created_at ASC").fetchall()
    jobs = []
    for row in rows:
        data = dict(row)
        data["result"] = json.loads(data.pop("result_json")) if data.get("result_json") else None
        data["segments"] = json.loads(data.pop("segments_json") or "[]")
        jobs.append(data)
    return jobs


def get_recoverable_upload_paths() -> set[str]:
    """Return upload paths belonging to unfinished jobs, protecting them from stale cleanup."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT file_path FROM jobs WHERE status IN ('queued', 'transcribing', 'summarizing') AND file_path IS NOT NULL"
        ).fetchall()
    return {str(Path(row["file_path"]).resolve()) for row in rows}


def _parse_tags(raw_tags) -> list[str]:
    if isinstance(raw_tags, list):
        return [str(t).strip() for t in raw_tags if str(t).strip()][:5]
    if not raw_tags:
        return []
    try:
        parsed = json.loads(raw_tags)
        if isinstance(parsed, list):
            return [str(t).strip() for t in parsed if str(t).strip()][:5]
    except Exception:
        pass
    return []


def save_note(
    note_id: str,
    title: str,
    mode: str,
    source_file: str,
    transcript: str,
    result_json: dict,
    tags: list[str] | None = None,
):
    """Inserts a new generated note into the database."""
    from datetime import datetime
    clean_tags = _parse_tags(tags or [])
    with get_db() as conn:
        conn.execute('''
            INSERT INTO notes (id, created_at, title, mode, source_file, transcript, result_json, tags)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            note_id,
            datetime.now().isoformat(),
            title,
            mode,
            source_file,
            transcript,
            json.dumps(result_json),
            json.dumps(clean_tags),
        ))


def get_note(note_id: str) -> dict:
    """Fetches a specific note by its UUID."""
    with get_db() as conn:
        row = conn.execute('SELECT * FROM notes WHERE id = ?', (note_id,)).fetchone()
        if row:
            data = dict(row)
            data["result_json"] = json.loads(data["result_json"])
            data["mode"] = data["result_json"].get("mode", data["mode"])
            data["tags"] = _parse_tags(data.get("tags"))
            return data
        return None


def update_note(
    note_id: str,
    title: str | None = None,
    result_json: dict | None = None,
    tags: list[str] | None = None,
) -> dict | None:
    """Updates an existing note's title, structured result, and/or tags."""
    existing = get_note(note_id)
    if not existing:
        return None

    new_result = existing["result_json"]
    if isinstance(result_json, dict):
        new_result = {**new_result, **result_json}

    new_title = title.strip() if isinstance(title, str) and title.strip() else new_result.get("title", existing["title"])
    new_result["title"] = new_title
    new_tags = _parse_tags(tags) if tags is not None else existing.get("tags", [])

    with get_db() as conn:
        conn.execute(
            'UPDATE notes SET title = ?, result_json = ?, tags = ? WHERE id = ?',
            (new_title, json.dumps(new_result), json.dumps(new_tags), note_id)
        )
    return get_note(note_id)


def list_notes() -> list:
    """Returns a lightweight list of all notes for the history sidebar/table."""
    with get_db() as conn:
        rows = conn.execute(
            'SELECT id, created_at, title, mode, source_file, result_json, tags FROM notes ORDER BY created_at DESC'
        ).fetchall()
        notes = []
        for row in rows:
            note = dict(row)
            result = json.loads(note.pop("result_json"))
            note["mode"] = result.get("mode", note["mode"])
            note["tags"] = _parse_tags(note.get("tags"))
            summary = str(result.get("summary", "") or "").strip()
            note["summary_snippet"] = (summary[:160] + "…") if len(summary) > 160 else summary
            notes.append(note)
        return notes


def delete_note(note_id: str):
    """Removes a note from the database."""
    with get_db() as conn:
        conn.execute('DELETE FROM notes WHERE id = ?', (note_id,))
