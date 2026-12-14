def chunk_transcript(text: str, max_words: int = 2500, overlap: int = 200) -> list[str]:
    """Cover every input word with bounded, overlapping chunks and no redundant tail."""
    if type(max_words) is not int or max_words < 1:
        raise ValueError("max_words must be a positive integer")
    if type(overlap) is not int or not 0 <= overlap < max_words:
        raise ValueError("overlap must be an integer smaller than max_words")
    words = text.split()
    if not words:
        raise ValueError("The transcript is empty")
    if len(words) <= max_words:
        return [text]
    chunks = []
    start = 0
    while start < len(words):
        end = min(start + max_words, len(words))
        chunks.append(" ".join(words[start:end]))
        if end == len(words):
            break
        start += max_words - overlap
    return chunks
