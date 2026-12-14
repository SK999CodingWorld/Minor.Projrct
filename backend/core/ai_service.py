"""Shared, bounded AI requests for notes, study mode, and writing tools."""
import hashlib
import os
import threading
import time
from collections import OrderedDict
from functools import lru_cache
from google import genai
from google.genai import types
from backend.config import GEMINI_API_KEY, GEMINI_MODEL


class AIServiceError(Exception):
    pass


_CACHE_TTL_SECONDS = 3600
_CACHE_MAX_ENTRIES = 128
_RESPONSE_CACHE: OrderedDict[str, tuple[float, str]] = OrderedDict()
_CACHE_LOCK = threading.Lock()


def clear_ai_cache():
    """Clear the in-memory Gemini response cache."""
    with _CACHE_LOCK:
        _RESPONSE_CACHE.clear()


def _make_cache_key(prompt, temperature, schema, json_output, models):
    raw_prompt = prompt if isinstance(prompt, str) else repr(prompt)
    schema_name = getattr(schema, '__name__', '') if schema is not None else ''
    payload = f"{raw_prompt}\x00{temperature}\x00{schema_name}\x00{bool(json_output)}\x00{','.join(models)}"
    return hashlib.sha256(payload.encode('utf-8', errors='replace')).hexdigest()


def _get_cached_response(key: str):
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _RESPONSE_CACHE.get(key)
        if not entry:
            return None
        expires_at, text = entry
        if now > expires_at:
            _RESPONSE_CACHE.pop(key, None)
            return None
        _RESPONSE_CACHE.move_to_end(key)
        return text


def _set_cached_response(key: str, text: str):
    expires_at = time.monotonic() + _CACHE_TTL_SECONDS
    with _CACHE_LOCK:
        _RESPONSE_CACHE[key] = (expires_at, text)
        _RESPONSE_CACHE.move_to_end(key)
        while len(_RESPONSE_CACHE) > _CACHE_MAX_ENTRIES:
            _RESPONSE_CACHE.popitem(last=False)


@lru_cache(maxsize=1)
def get_client():
    if not GEMINI_API_KEY:
        raise AIServiceError('Configure your Gemini API key in .env before using AI features.')
    return genai.Client(api_key=GEMINI_API_KEY, http_options=types.HttpOptions(
        timeout=30000, retry_options=types.HttpRetryOptions(attempts=1)
    ))


def generate_text(prompt, *, temperature=0.2, schema=None, json_output=False, client=None):
    use_cache = client is None
    client = client or get_client()
    models = list(dict.fromkeys(filter(None, [
        GEMINI_MODEL, *os.getenv('GEMINI_FALLBACK_MODELS', 'gemini-flash-lite-latest').split(',')
    ])))[:2]

    cache_key = None
    if use_cache:
        cache_key = _make_cache_key(prompt, temperature, schema, json_output, models)
        cached = _get_cached_response(cache_key)
        if cached is not None:
            return cached

    configuration = {'temperature': temperature}
    if json_output or schema is not None:
        configuration['response_mime_type'] = 'application/json'
    if schema is not None:
        configuration['response_schema'] = schema

    last_code = ''
    for model in models:
        for attempt in range(2):
            try:
                response = client.models.generate_content(
                    model=model.strip(), contents=prompt,
                    config=types.GenerateContentConfig(**configuration)
                )
                if response.text and response.text.strip():
                    if use_cache and cache_key:
                        _set_cached_response(cache_key, response.text)
                    return response.text
                if attempt == 0:
                    continue
            except Exception as error:
                code = str(getattr(error, 'code', getattr(error, 'status_code', '')))
                last_code = code
                if code in {'401', '403'}:
                    raise AIServiceError('The AI service rejected the API key or its permissions. Check GEMINI_API_KEY in .env.') from error
                if code == '404':
                    break
                transient = code in {'408', '429', '500', '502', '503', '504'} or isinstance(error, (TimeoutError, ConnectionError))
                if not transient:
                    raise AIServiceError('The AI request failed. Check the configured model and service connection.') from error
                if attempt == 0:
                    time.sleep(0.5 * (2 ** attempt))

    if last_code == '429':
        raise AIServiceError('Gemini API quota or rate limit exceeded (429). Wait a moment and try again.')
    if last_code == '408' or last_code == '504':
        raise AIServiceError('The AI service timed out while processing your request. Please try again.')
    raise AIServiceError('The AI service is busy or unavailable. Please try again shortly.')
