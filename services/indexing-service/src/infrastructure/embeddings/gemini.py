import asyncio
import logging
import re
from typing import List, Literal, Optional
from google import genai
from google.genai import types
from src.core.config import settings
from src.core.exceptions import EmbeddingError

logger = logging.getLogger(settings.SERVICE_NAME)

_client: Optional[genai.Client] = None
_MAX_RETRIES = 6
_RETRY_IN_RE = re.compile(r"retry in (\d+(?:\.\d+)?)s", re.IGNORECASE)
_RETRY_DELAY_RE = re.compile(r"retryDelay['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)s", re.IGNORECASE)


def _get_client() -> genai.Client:
    global _client
    if not settings.is_embeddings_configured:
        raise EmbeddingError("GOOGLE_API_KEY is not configured")
    if _client is None:
        _client = genai.Client(api_key=settings.GOOGLE_API_KEY)
    return _client


def _is_rate_limit_error(exc: Exception) -> bool:
    text = str(exc)
    return "429" in text or "RESOURCE_EXHAUSTED" in text


def _extract_retry_delay_seconds(exc: Exception, attempt: int) -> float:
    text = str(exc)
    match = _RETRY_IN_RE.search(text) or _RETRY_DELAY_RE.search(text)
    if match:
        return min(float(match.group(1)) + 2.0, 90.0)
    return min(15.0 * (attempt + 1), 65.0)


async def embed_texts(
    texts: List[str],
    task_type: Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"] = "RETRIEVAL_DOCUMENT",
) -> List[List[float]]:
    """
    Embeds a list of texts using Google Gemini in bounded batches, enforcing the
    configured EMBEDDING_DIMENSION (default 768 to match Qdrant collections) and
    automatically retrying on HTTP 429 rate-limit responses.
    """
    if not texts:
        return []

    client = _get_client()
    batch_size = max(1, settings.EMBEDDING_BATCH_SIZE)
    expected_dim = settings.EMBEDDING_DIMENSION
    vectors: List[List[float]] = []

    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]
        response = None

        for attempt in range(_MAX_RETRIES + 1):
            try:
                response = await client.aio.models.embed_content(
                    model=settings.GEMINI_EMBEDDING_MODEL,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        task_type=task_type,
                        output_dimensionality=expected_dim,
                    ),
                )
                break
            except Exception as exc:
                if _is_rate_limit_error(exc) and attempt < _MAX_RETRIES:
                    delay = _extract_retry_delay_seconds(exc, attempt)
                    logger.warning(
                        "Gemini embedding rate limit on batch %d..%d (attempt %d/%d); sleeping %.1fs",
                        start,
                        start + len(batch),
                        attempt + 1,
                        _MAX_RETRIES,
                        delay,
                    )
                    await asyncio.sleep(delay)
                    continue
                raise EmbeddingError(
                    f"Gemini embedding request failed for batch {start}..{start + len(batch)}: {exc}"
                ) from exc

        embeddings = getattr(response, "embeddings", None) or []
        if len(embeddings) != len(batch):
            raise EmbeddingError(
                f"Expected {len(batch)} embeddings from Gemini, received {len(embeddings)}"
            )

        for emb in embeddings:
            values = list(emb.values)
            if len(values) != expected_dim:
                raise EmbeddingError(
                    f"Embedding dimension mismatch: expected {expected_dim}, got {len(values)}"
                )
            vectors.append(values)

    return vectors


async def embed_query(query_text: str) -> List[float]:
    """Embeds a single search query with RETRIEVAL_QUERY task type."""
    vectors = await embed_texts([query_text], task_type="RETRIEVAL_QUERY")
    return vectors[0]

