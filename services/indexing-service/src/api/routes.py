import asyncio
import logging
from typing import List, Optional, Tuple
from fastapi import APIRouter, HTTPException, status
from src.core.config import settings
from src.core.exceptions import EmbeddingError, GraphStoreError, VectorStoreError
from src.domain.pipeline import index_repository
from src.domain.schemas import (
    GraphContext,
    IndexRequest,
    IndexResult,
    MemoryDocResult,
    MemoryQueryRequest,
    MemoryQueryResponse,
)
from src.infrastructure.embeddings.gemini import embed_query
from src.infrastructure.neo4j.client import query_file_graph
from src.infrastructure.qdrant.client import search_documents

logger = logging.getLogger(settings.SERVICE_NAME)

router = APIRouter()


@router.post("/index", response_model=IndexResult)
async def trigger_index(payload: IndexRequest) -> IndexResult:
    """Manually triggers Docs RAG (Qdrant) + AST graph (Neo4j) indexing for a repository."""
    if not settings.is_github_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GitHub App credentials are not configured.",
        )
    docs_ready = settings.is_embeddings_configured and settings.is_qdrant_configured
    graph_ready = settings.is_neo4j_configured
    if not docs_ready and not graph_ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Neither Qdrant/embeddings nor Neo4j are configured.",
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


async def _query_docs_safe(payload: MemoryQueryRequest) -> Tuple[List[MemoryDocResult], bool, Optional[str]]:
    if not settings.is_embeddings_configured or not settings.is_qdrant_configured:
        return [], True, "Embeddings or Qdrant not configured"

    try:
        query_vector = await embed_query(payload.queryText)
        docs = await search_documents(
            repository_id=payload.repoId,
            query_vector=query_vector,
            limit=payload.limit,
            score_threshold=payload.scoreThreshold,
            kinds=payload.kinds,
        )
        return docs, False, None
    except (EmbeddingError, VectorStoreError) as exc:
        logger.warning("Degraded docs memory query for repoId=%s: %s", payload.repoId, exc)
        return [], True, str(exc)


async def _query_graph_safe(payload: MemoryQueryRequest) -> GraphContext:
    if not payload.changedFiles:
        return GraphContext(degraded=False)
    if not settings.is_neo4j_configured:
        return GraphContext(degraded=True, reason="Neo4j not configured")

    try:
        return await query_file_graph(
            repository_id=payload.repoId,
            changed_files=payload.changedFiles,
            limit=payload.graphLimit,
        )
    except GraphStoreError as exc:
        logger.warning("Degraded Neo4j graph query for repoId=%s: %s", payload.repoId, exc)
        return GraphContext(degraded=True, reason=str(exc))


@router.post("/memory/query", response_model=MemoryQueryResponse)
async def query_memory(payload: MemoryQueryRequest) -> MemoryQueryResponse:
    """
    Repository-scoped semantic doc search (Qdrant) + AST dependency graph lookup (Neo4j).
    Both stores run in parallel and degrade independently so PR reviews are never blocked.
    """
    (docs, docs_degraded, docs_reason), graph = await asyncio.gather(
        _query_docs_safe(payload),
        _query_graph_safe(payload),
    )

    return MemoryQueryResponse(
        repoId=payload.repoId,
        docs=docs,
        graph=graph,
        degraded=docs_degraded,
        reason=docs_reason,
    )
