import logging
from fastapi import APIRouter, HTTPException, status
from src.core.config import settings
from src.core.exceptions import EmbeddingError, VectorStoreError
from src.domain.pipeline import index_repository
from src.domain.schemas import (
    IndexRequest,
    IndexResult,
    MemoryQueryRequest,
    MemoryQueryResponse,
)
from src.infrastructure.embeddings.gemini import embed_query
from src.infrastructure.qdrant.client import search_documents

logger = logging.getLogger(settings.SERVICE_NAME)

router = APIRouter()


@router.post("/index", response_model=IndexResult)
async def trigger_index(payload: IndexRequest) -> IndexResult:
    """Manually triggers full Docs RAG indexing for a connected repository."""
    if not settings.is_github_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GitHub App credentials are not configured.",
        )
    if not settings.is_embeddings_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GOOGLE_API_KEY is not configured.",
        )
    if not settings.is_qdrant_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="QDRANT_URL is not configured.",
        )

    result = await index_repository(
        repo_id=payload.repoId,
        installation_id=payload.installationId,
        full_name=payload.fullName,
        publish_event=True,
    )
    if result.status == "FAILED":
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=result.error or "Repository indexing failed.",
        )
    return result


@router.post("/memory/query", response_model=MemoryQueryResponse)
async def query_memory(payload: MemoryQueryRequest) -> MemoryQueryResponse:
    """
    Repository-scoped semantic search over indexed docs/ADRs/configs.
    Degrades gracefully when embeddings or Qdrant are unavailable so callers
    (e.g. context-service) never block PR reviews.
    """
    if not settings.is_embeddings_configured or not settings.is_qdrant_configured:
        return MemoryQueryResponse(
            repoId=payload.repoId,
            docs=[],
            degraded=True,
            reason="Embeddings or Qdrant not configured",
        )

    try:
        query_vector = await embed_query(payload.queryText)
        docs = await search_documents(
            repository_id=payload.repoId,
            query_vector=query_vector,
            limit=payload.limit,
            score_threshold=payload.scoreThreshold,
            kinds=payload.kinds,
        )
        return MemoryQueryResponse(repoId=payload.repoId, docs=docs, degraded=False)
    except (EmbeddingError, VectorStoreError) as exc:
        logger.warning("Degraded memory query for repoId=%s: %s", payload.repoId, exc)
        return MemoryQueryResponse(
            repoId=payload.repoId,
            docs=[],
            degraded=True,
            reason=str(exc),
        )

