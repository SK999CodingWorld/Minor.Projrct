import json
import re
from backend.core.ai_service import get_client, generate_text, AIServiceError

class WritingError(Exception):
    pass

def _clean_json(text: str) -> str:
    cleaned = text.strip()
    match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
    if match:
        cleaned = match.group(1).strip()
    return cleaned

def _get_client():
    try:
        return get_client()
    except AIServiceError as error:
        raise WritingError(str(error)) from error


def _call_llm_with_fallback(client, prompt: str, temperature: float = 0.2) -> str:
    try:
        raw = generate_text(prompt, temperature=temperature, json_output=True, client=client)
        parsed = json.loads(_clean_json(raw))
        if not isinstance(parsed, dict):
            raise ValueError("Expected a JSON object")
        return raw
    except (AIServiceError, ValueError) as error:
        raise WritingError("The writing service could not produce a valid response. Please try again.") from error


def paraphrase_text(text: str, tone: str = "Standard", thinking: bool = False) -> dict:
    """Paraphrases text according to the selected tone and style."""
    client = _get_client()
    tone_guidance = {
        "Standard": "Maintain natural tone, improve clarity and flow while keeping the exact core meaning.",
        "Fluency": "Ensure perfect smooth English phrasing and seamless grammatical transitions.",
        "Formal": "Use professional, sophisticated business vocabulary and structured syntax.",
        "Academic": "Use scholarly vocabulary, objective framing, passive voice where appropriate, and intellectual rigor.",
        "Simple": "Explain in plain English, using short words and straightforward sentences (ELI5 style).",
        "Creative": "Use engaging, vivid, dynamic phrasing with varied sentence rhythms.",
        "Expand": "Elaborate with illustrative explanations and comprehensive vocabulary while preserving meaning.",
        "Shorten": "Make it as punchy, concise, and direct as possible, removing all fluff."
    }.get(tone, "Improve clarity and rephrase naturally.")

    prompt = (
        f"You are an expert AI Paraphraser (ZeroGPT style).\n"
        f"Target Tone: {tone} ({tone_guidance})\n\n"
        f"Rewrite and reformulate the following text:\n\"\"\"{text}\"\"\"\n\n"
        f"Return ONLY valid JSON with this exact schema:\n"
        f"{{\n"
        f"  \"paraphrased_text\": \"The complete rephrased text\",\n"
        f"  \"tone\": \"{tone}\",\n"
        f"  \"word_count\": 0,\n"
        f"  \"improvements\": [\"Key improvement 1\", \"Key improvement 2\"]\n"
        f"}}"
    )

    raw = _call_llm_with_fallback(client, prompt, temperature=0.4 if tone in ["Creative", "Expand"] else 0.2)
    data = json.loads(_clean_json(raw))
    data["word_count"] = len(data.get("paraphrased_text", "").split())
    return data

def detect_ai_text(text: str) -> dict:
    """Analyzes text for AI generation vs Human writing characteristics (ZeroGPT style)."""
    client = _get_client()
    prompt = (
        f"You are an AI Content & GPT Detector (ZeroGPT style).\n"
        f"Analyze the following text for signs of AI generation versus human writing.\n\n"
        f"TEXT TO ANALYZE:\n\"\"\"{text}\"\"\"\n\n"
        f"Return ONLY a single valid JSON object:\n"
        f"{{\n"
        f"  \"ai_percentage\": 85,\n"
        f"  \"human_percentage\": 15,\n"
        f"  \"verdict\": \"Your text is Likely AI Generated\" | \"Your text is Human Written\" | \"Your text contains Mixed Signals\",\n"
        f"  \"confidence\": \"High\" | \"Medium\" | \"Low\",\n"
        f"  \"flagged_sentences\": [\"Sentence that exhibits AI characteristics\"],\n"
        f"  \"analysis\": \"Detailed 2-3 sentence breakdown of stylistic markers observed.\"\n"
        f"}}"
    )

    raw = _call_llm_with_fallback(client, prompt, temperature=0.1)
    return json.loads(_clean_json(raw))

def humanize_text(text: str) -> dict:
    """Rewrites text to mimic natural human writing with varied burstiness and cadence."""
    client = _get_client()
    prompt = (
        f"You are an expert AI Humanizer.\n"
        f"Transform the following text into organic, authentic human writing. Vary sentence lengths (burstiness), introduce natural rhythms, avoid robotic AI transition formulas, while preserving 100% of the meaning.\n\n"
        f"TEXT:\n\"\"\"{text}\"\"\"\n\n"
        f"Return ONLY valid JSON:\n"
        f"{{\n"
        f"  \"humanized_text\": \"The humanized rewritten text\",\n"
        f"  \"estimated_human_score\": 98,\n"
        f"  \"word_count\": 0,\n"
        f"  \"techniques_used\": [\"Varied sentence pacing\", \"Conversational cadence\"]\n"
        f"}}"
    )

    raw = _call_llm_with_fallback(client, prompt, temperature=0.5)
    data = json.loads(_clean_json(raw))
    data["word_count"] = len(data.get("humanized_text", "").split())
    return data

def check_grammar_text(text: str) -> dict:
    """Checks and corrects grammar, punctuation, and phrasing."""
    client = _get_client()
    prompt = (
        f"You are a professional editor and grammar checker.\n"
        f"Correct all grammatical errors, typos, punctuation errors, and awkward phrasing.\n\n"
        f"TEXT:\n\"\"\"{text}\"\"\"\n\n"
        f"Return ONLY valid JSON:\n"
        f"{{\n"
        f"  \"corrected_text\": \"The fully corrected text\",\n"
        f"  \"total_issues_found\": 2,\n"
        f"  \"corrections\": [\n"
        f"    {{\"original\": \"error snippet\", \"correction\": \"corrected snippet\", \"explanation\": \"reason\"}}\n"
        f"  ]\n"
        f"}}"
    )

    raw = _call_llm_with_fallback(client, prompt, temperature=0.1)
    return json.loads(_clean_json(raw))

def translate_text(text: str, target_language: str) -> dict:
    """Translates text accurately into the target language."""
    client = _get_client()
    prompt = (
        f"You are an expert translator.\n"
        f"Translate the following text accurately and idiomatically into {target_language}.\n\n"
        f"TEXT:\n\"\"\"{text}\"\"\"\n\n"
        f"Return ONLY valid JSON:\n"
        f"{{\n"
        f"  \"translated_text\": \"The translated text\",\n"
        f"  \"target_language\": \"{target_language}\",\n"
        f"  \"detected_source_language\": \"English\"\n"
        f"}}"
    )

    raw = _call_llm_with_fallback(client, prompt, temperature=0.2)
    return json.loads(_clean_json(raw))
