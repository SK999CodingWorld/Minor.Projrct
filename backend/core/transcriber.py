import os
import threading
import torch
import whisper
import warnings
from backend.config import WHISPER_MODEL

# Suppress FP16 CPU warning from whisper
warnings.filterwarnings("ignore", message="FP16 is not supported on CPU; using FP32 instead")

# Lazy global singleton instance
_whisper_model = None
_model_lock = threading.Lock()
_transcription_lock = threading.Lock()

SUPPORTED_WHISPER_LANGUAGES = {
    "auto": None,
    "en": "en",
    "hi": "hi",
    "es": "es",
    "fr": "fr",
    "de": "de",
    "ja": "ja",
    "zh": "zh",
}


class TranscriptionError(Exception):
    """Custom exception raised when audio transcription fails."""
    pass


def is_model_loaded() -> bool:
    """Returns True if the Whisper model singleton is currently loaded in memory."""
    return _whisper_model is not None


def get_whisper_model():
    """Loads the Whisper model into memory once and reuses the instance."""
    global _whisper_model
    with _model_lock:
        if _whisper_model is None:
            try:
                _whisper_model = whisper.load_model(WHISPER_MODEL)
            except Exception as e:
                raise TranscriptionError(f"Failed to load Whisper model '{WHISPER_MODEL}': {str(e)}")
    return _whisper_model


def diarize_segments(segments: list, gap_threshold: float = 1.5) -> list:
    """
    Lightweight silence-gap speaker turn labeling heuristic.
    Cycles between Speaker A / Speaker B when pauses exceed gap_threshold seconds.
    """
    if not segments:
        return []
    speakers = ["Speaker A", "Speaker B"]
    speaker_idx = 0
    prev_end = None
    labeled = []
    for segment in segments:
        text = str(segment.get("text", "")).strip()
        if not text:
            continue
        start = float(segment.get("start", 0.0))
        end = float(segment.get("end", start))
        if prev_end is not None and (start - prev_end) >= gap_threshold:
            speaker_idx = (speaker_idx + 1) % len(speakers)
        labeled.append({
            "start": start,
            "end": end,
            "text": text,
            "speaker": segment.get("speaker") or speakers[speaker_idx],
        })
        prev_end = end
    return labeled


def transcribe(audio_path: str, language: str | None = None) -> dict:
    """
    Transcribes an audio file into text using OpenAI Whisper.

    Args:
        audio_path (str): Path to the audio file (mp3, wav, m4a, mp4).
        language (str | None): Optional ISO language code (e.g. 'en', 'hi', 'es') or None/'auto'.

    Returns:
        dict: {
            "text": str,
            "segments": list,
            "language": str
        }

    Raises:
        TranscriptionError: If the file is missing, empty, unreadable, or contains no speech.
    """
    if not os.path.exists(audio_path):
        raise TranscriptionError(f"Audio file not found at path: {audio_path}")

    if os.path.getsize(audio_path) == 0:
        raise TranscriptionError("The provided audio file is empty (0 bytes).")

    model = get_whisper_model()

    # Use FP16 only if a CUDA-capable GPU is available; use FP32 on CPU
    use_fp16 = torch.cuda.is_available()
    options = {"fp16": use_fp16}
    if language and language.lower() != "auto":
        options["language"] = language.lower()

    try:
        with _transcription_lock:
            result = model.transcribe(audio_path, **options)
    except Exception as e:
        msg = str(e)
        lowered = msg.lower()
        if "out of memory" in lowered or "oom" in lowered:
            raise TranscriptionError(
                "Whisper ran out of memory while transcribing this recording. "
                "Try a shorter file or switch to a smaller Whisper model (e.g. WHISPER_MODEL=tiny)."
            ) from e
        if "ffmpeg" in lowered or "file not found" in lowered or "winerror 2" in lowered:
            raise TranscriptionError(
                "FFmpeg is required to decode audio/video recordings. Install FFmpeg and add it to PATH."
            ) from e
        raise TranscriptionError(f"Whisper failed to process audio: {msg}") from e

    clean_text = result.get("text", "").strip()
    if not clean_text:
        raise TranscriptionError("No audible speech could be detected in this recording.")

    return {
        "text": clean_text,
        "segments": result.get("segments", []),
        "language": result.get("language", language or "unknown")
    }
