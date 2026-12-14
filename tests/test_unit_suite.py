import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from pathlib import Path
from pydantic import ValidationError

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from backend.core.chunker import chunk_transcript
from backend.schemas import SummaryOutput
from backend.core.agent import detect_mode
import backend.core.agent as agent_module


def test_chunker_short_transcript():
    text = "word " * 500
    chunks = chunk_transcript(text.strip())
    assert len(chunks) == 1, "Transcripts under 3000 words must remain a single chunk"


def test_chunker_long_transcript_with_overlap():
    words = [f"w{i}" for i in range(5200)]
    long_text = " ".join(words)
    chunks = chunk_transcript(long_text, max_words=2500, overlap=200)

    assert len(chunks) == 3, f"Expected 3 chunks for 5200 words, got {len(chunks)}"
    first_chunk_words = chunks[0].split()
    second_chunk_words = chunks[1].split()

    assert len(first_chunk_words) == 2500
    # Verify 200-word overlap: last 200 words of chunk 0 == first 200 words of chunk 1
    assert first_chunk_words[-200:] == second_chunk_words[:200]


def test_schema_validation_and_defaults():
    minimal_valid = {
        "title": "Test Lecture",
        "mode": "class",
        "summary": "A short summary of the class.",
    }
    model = SummaryOutput(**minimal_valid)
    dumped = model.model_dump()

    assert dumped["notes"] == []
    assert dumped["action_items"] == []
    assert dumped["key_terms"] == []
    assert dumped["revision_questions"] == []

    # Invalid mode should raise ValidationError
    try:
        SummaryOutput(title="Bad Mode", mode="invalid_mode", summary="Test")
        assert False, "Should have failed validation for invalid mode"
    except ValidationError:
        pass


def test_mode_fallback_on_error(monkeypatch=None):
    orig_fn = agent_module.generate_structured_notes

    def mock_broken_llm(*args, **kwargs):
        raise RuntimeError("Simulated API failure")

    if monkeypatch:
        monkeypatch.setattr("backend.core.agent.generate_structured_notes", mock_broken_llm)
        fallback_mode = detect_mode("Ambiguous text while API is down")
        assert fallback_mode == "meeting", "detect_mode must safely default to 'meeting' on error"
    else:
        try:
            agent_module.generate_structured_notes = mock_broken_llm
            fallback_mode = detect_mode("Ambiguous text while API is down")
            assert fallback_mode == "meeting", "detect_mode must safely default to 'meeting' on error"
        finally:
            agent_module.generate_structured_notes = orig_fn


if __name__ == "__main__":
    test_chunker_short_transcript()
    print("✅ test_chunker_short_transcript passed")
    test_chunker_long_transcript_with_overlap()
    print("✅ test_chunker_long_transcript_with_overlap passed")
    test_schema_validation_and_defaults()
    print("✅ test_schema_validation_and_defaults passed")
    test_mode_fallback_on_error()
    print("✅ test_mode_fallback_on_error passed")
    print("🎉 All unit tests passed!")
