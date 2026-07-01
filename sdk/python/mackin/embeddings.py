import math
import os
from typing import Optional

_client = None


def _get_client(api_key: Optional[str] = None):
    global _client
    key = api_key or os.environ.get("ANTHROPIC_API_KEY")
    if not key:
        return None
    if _client is None:
        from anthropic import AsyncAnthropic
        _client = AsyncAnthropic(api_key=key)
    return _client


async def embed(text: str, api_key: Optional[str] = None) -> list[float]:
    client = _get_client(api_key)

    if client:
        try:
            response = await client.messages.create(
                model="claude-haiku-4-5-20251001",
                max_tokens=256,
                messages=[
                    {
                        "role": "user",
                        "content": (
                            "Generate a semantic embedding representation for this text. "
                            "Respond with only a JSON array of 64 floating point numbers "
                            f'between -1 and 1 that represent the semantic meaning: "{text}"'
                        ),
                    }
                ],
            )
            content = response.content[0]
            if content.type == "text":
                import json
                parsed = json.loads(content.text)
                if isinstance(parsed, list) and len(parsed) > 0:
                    return [float(x) for x in parsed]
        except Exception:
            pass

    return hash_embed(text)


def hash_embed(text: str) -> list[float]:
    dims = 64
    embedding = [0.0] * dims
    import re
    normalized = re.sub(r"[^\w\s]", " ", text.lower())
    words = normalized.split()

    for i, word in enumerate(words):
        h = 0
        for j, ch in enumerate(word):
            h = ((h << 5) - h + ord(ch)) & 0xFFFFFFFF
            if h >= 0x80000000:
                h -= 0x100000000

        idx1 = abs(h) % dims
        idx2 = abs((h * 31 + i) & 0xFFFFFFFF if (h * 31 + i) >= 0 else (h * 31 + i)) % dims
        idx3 = abs((h * 17 + len(word)) & 0xFFFFFFFF if (h * 17 + len(word)) >= 0 else (h * 17 + len(word))) % dims

        embedding[idx1] += 1.0
        embedding[idx2] += 0.5
        embedding[idx3] += 0.25

        if i > 0:
            bigram_hash = ((h << 3) + len(words[i - 1])) & 0xFFFFFFFF
            if bigram_hash >= 0x80000000:
                bigram_hash -= 0x100000000
            idx4 = abs(bigram_hash) % dims
            embedding[idx4] += 0.3

    magnitude = math.sqrt(sum(v * v for v in embedding))
    if magnitude > 0:
        embedding = [v / magnitude for v in embedding]

    return embedding


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if len(a) != len(b) or len(a) == 0:
        return 0.0

    dot = sum(x * y for x, y in zip(a, b))
    mag_a = math.sqrt(sum(x * x for x in a))
    mag_b = math.sqrt(sum(x * x for x in b))

    denom = mag_a * mag_b
    return dot / denom if denom > 0 else 0.0
