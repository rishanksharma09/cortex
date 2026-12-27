import logging
from typing import List, Literal, Optional
from google import genai
from google.genai import types
from src.core.config import settings
from src.core.exceptions import EmbeddingError

logger = logging.getLogger(settings.SERVICE_NAME)

_client: Optional[genai.Client] = None


def _get_client() -> genai.Client:
    global _client
    if not settings.is_embeddings_configured:
        raise EmbeddingError("GOOGLE_API_KEY is not configured")
    if _client is None:
        _client = genai.Client(api_key=settings.GOOGLE_API_KEY)
    return _client


async def embed_texts(
    texts: List[str],
    task_type: Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"] = "RETRIEVAL_DOCUMENT",
) -> List[List[float]]:
    """
    Embeds a list of texts using Google Gemini in bounded batches, enforcing the
    configured EMBEDDING_DIMENSION (default 768 to match Qdrant collections).
    """
    if not texts:
        return []

    client = _get_client()
    batch_size = max(1, settings.EMBEDDING_BATCH_SIZE)
    expected_dim = settings.EMBEDDING_DIMENSION
    vectors: List[List[float]] = []

    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]
        try:
            response = await client.aio.models.embed_content(
                model=settings.GEMINI_EMBEDDING_MODEL,
                contents=batch,
                config=types.EmbedContentConfig(
                    task_type=task_type,
                    output_dimensionality=expected_dim,
                ),
            )
        except Exception as exc:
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

