import json
import re
from backend.core.ai_service import generate_text, AIServiceError
from backend.schemas import SummaryOutput

class LLMError(Exception):
    pass

def _clean_json_string(raw_text: str) -> str:
    cleaned = raw_text.strip()
    match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
    if match:
        cleaned = match.group(1).strip()
    return cleaned

def generate_structured_notes(prompt_template: str, transcript: str, schema_model=SummaryOutput) -> dict:
    full_prompt = f"{prompt_template}\n\nTRANSCRIPT/DATA:\n{transcript}"

    def call(prompt):
        try:
            return generate_text(prompt, schema=schema_model)
        except AIServiceError as error:
            raise LLMError(str(error)) from error

    raw_response = call(full_prompt)

    for attempt in range(2):
        cleaned = _clean_json_string(raw_response)
        try:
            parsed_dict = json.loads(cleaned)
            validated = schema_model(**parsed_dict)
            return validated.model_dump()
        except Exception as parse_err:
            if attempt == 0:
                repair_prompt = (
                    f"{full_prompt}\n\n"
                    f"CRITICAL ERROR: Your previous response was not valid JSON:\n{parse_err}\n"
                    "Fix this error and return ONLY valid JSON matching the schema."
                )
                raw_response = call(repair_prompt)
            else:
                raise LLMError(f"Failed to produce valid schema-compliant JSON: {parse_err}")
