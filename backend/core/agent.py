import json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from backend.core.chunker import chunk_transcript
from backend.core.llm_client import generate_structured_notes
from backend.schemas import SummaryOutput, ReduceOutput, ModeDetectionOutput

TEMPLATE_INSTRUCTIONS = {
    "standard": "",
    "standup": (
        "\n\nMEETING TEMPLATE — DAILY STANDUP:\n"
        "Structure the `notes` sections explicitly into: 'Completed Yesterday', 'Planned Today', and 'Blockers & Risks' "
        "(omit any empty section). Highlight blocker owners in `action_items`."
    ),
    "design_review": (
        "\n\nMEETING TEMPLATE — DESIGN REVIEW:\n"
        "Structure the `notes` sections explicitly into: 'Architecture & Design Proposal', 'Trade-offs & Alternatives', "
        "and 'Feedback & Concerns'. Capture approved design choices in `decisions` and unresolved questions in `open_questions`."
    ),
}


def detect_mode(transcript: str) -> str:
    """Analyzes the first 1500 words to determine if it's a meeting or a class."""
    words = transcript.split()
    sample_text = " ".join(words[:1500])  # Just the beginning is enough to know

    prompt_path = Path(__file__).parent.parent / "prompts" / "detect_mode.txt"
    with open(prompt_path, "r", encoding="utf-8") as f:
        detect_prompt = f.read()

    try:
        res = generate_structured_notes(detect_prompt, sample_text, schema_model=ModeDetectionOutput)
        return res["mode"]
    except Exception as e:
        print(f"Mode detection failed, defaulting to meeting. Error: {e}")
        return "meeting"


def run_pipeline(transcript: str, mode: str = "auto", progress_cb=None, template: str = "standard") -> dict:
    """
    Orchestrates the chunking, map (summarize chunks), and reduce (merge) pipeline.
    """
    if mode not in {"auto", "meeting", "class"}:
        raise ValueError("Invalid summary mode")
    if not transcript.strip():
        raise ValueError("The transcript is empty")
    if template not in TEMPLATE_INSTRUCTIONS:
        template = "standard"

    if mode == "auto":
        if progress_cb:
            progress_cb("Detecting context mode (Meeting vs Class)...")
        mode = detect_mode(transcript)
        if progress_cb:
            progress_cb(f"Detected mode: {mode.upper()}")

    if progress_cb:
        progress_cb("Chunking transcript...")
    chunks = chunk_transcript(transcript)

    prompt_path = Path(__file__).parent.parent / "prompts" / f"{mode}.txt"
    with open(prompt_path, "r", encoding="utf-8") as f:
        mode_prompt = f.read()

    if mode == "meeting" and TEMPLATE_INSTRUCTIONS.get(template):
        mode_prompt += TEMPLATE_INSTRUCTIONS[template]

    chunk_results = []

    # Two concurrent calls reduce long-input latency while bounding API pressure.
    def summarize_chunk(chunk):
        result = generate_structured_notes(mode_prompt, chunk, schema_model=SummaryOutput)
        result["mode"] = mode
        return result

    if len(chunks) == 1:
        chunk_results = [summarize_chunk(chunks[0])]
    else:
        with ThreadPoolExecutor(max_workers=2) as pool:
            for i, result in enumerate(pool.map(summarize_chunk, chunks)):
                chunk_results.append(result)
                if progress_cb:
                    progress_cb(f"Summarized {i + 1} of {len(chunks)} chunks...")

    if len(chunk_results) == 1:
        return chunk_results[0]

    # --- REDUCE STEP ---
    if progress_cb:
        progress_cb("Merging chunks (Reduce step)...")

    merged = {
        "title": "", "mode": mode, "summary": "",
        "notes": [], "action_items": [], "decisions": [],
        "open_questions": [], "key_terms": [], "revision_questions": []
    }

    def normalized(value):
        return " ".join(str(value or "").casefold().split())

    def unique(items, key):
        seen = set()
        output = []
        for item in items:
            identity = key(item)
            if identity not in seen:
                seen.add(identity)
                output.append(item)
        return output

    for res in chunk_results:
        for field in ("notes", "action_items", "decisions", "open_questions", "key_terms", "revision_questions"):
            merged[field].extend(res.get(field, []))

    for field in ("decisions", "open_questions", "revision_questions"):
        merged[field] = unique(merged[field], normalized)
    # Preserve tasks assigned to different people or deadlines rather than silently losing them.
    merged["action_items"] = unique(merged["action_items"], lambda item: (
        normalized(item["task"]), normalized(item.get("owner")), normalized(item.get("deadline"))
    ))
    merged["key_terms"] = unique(merged["key_terms"], lambda item: (
        normalized(item["term"]), normalized(item["definition"])
    ))
    sections = {}
    for section in merged["notes"]:
        heading_key = normalized(section["heading"])
        if heading_key not in sections:
            sections[heading_key] = {"heading": section["heading"], "points": []}
        sections[heading_key]["points"].extend(section["points"])
    merged["notes"] = list(sections.values())
    for section in merged["notes"]:
        section["points"] = unique(section["points"], normalized)

    reduce_prompt_path = Path(__file__).parent.parent / "prompts" / "reduce.txt"
    with open(reduce_prompt_path, "r", encoding="utf-8") as f:
        reduce_prompt = f.read()

    reduce_input = json.dumps([{"title": r["title"], "summary": r["summary"]} for r in chunk_results])
    final_meta = generate_structured_notes(reduce_prompt, reduce_input, schema_model=ReduceOutput)

    merged["title"] = final_meta["title"]
    merged["summary"] = final_meta["summary"]

    return SummaryOutput.model_validate(merged).model_dump()
