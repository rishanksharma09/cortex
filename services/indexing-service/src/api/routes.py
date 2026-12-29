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
    PrSummaryResult,
)
from src.infrastructure.embeddings.gemini import embed_query
from src.infrastructure.neo4j.client import query_file_graph
from src.infrastructure.qdrant.client import search_documents, search_pr_summaries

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


async def _query_qdrant_safe(
    payload: MemoryQueryRequest,
) -> Tuple[List[MemoryDocResult], List[PrSummaryResult], bool, Optional[str]]:
    if not settings.is_embeddings_configured or not settings.is_qdrant_configured:
        return [], [], True, "Embeddings or Qdrant not configured"

    try:
        query_vector = await embed_query(payload.queryText)
        docs_task = search_documents(
            repository_id=payload.repoId,
            query_vector=query_vector,
            limit=payload.limit,
            score_threshold=payload.scoreThreshold,
            kinds=payload.kinds,
        )
        pr_task = (
            search_pr_summaries(
                repository_id=payload.repoId,
                query_vector=query_vector,
                limit=payload.prLimit,
                score_threshold=payload.scoreThreshold,
            )
            if payload.prLimit > 0
            else asyncio.sleep(0, result=[])
        )
        docs_res, pr_res = await asyncio.gather(docs_task, pr_task, return_exceptions=True)

        docs: List[MemoryDocResult] = []
        pr_summaries: List[PrSummaryResult] = []
        errors: List[str] = []

        if isinstance(docs_res, Exception):
            logger.warning("Degraded docs query for repoId=%s: %s", payload.repoId, docs_res)
            errors.append(str(docs_res))
        else:
            docs = docs_res

        if isinstance(pr_res, Exception):
            logger.warning("Degraded PR summary query for repoId=%s: %s", payload.repoId, pr_res)
        else:
            pr_summaries = pr_res

        return docs, pr_summaries, bool(errors), ("; ".join(errors) if errors else None)
    except (EmbeddingError, VectorStoreError) as exc:
        logger.warning("Degraded Qdrant memory query for repoId=%s: %s", payload.repoId, exc)
        return [], [], True, str(exc)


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
    Repository-scoped semantic search (Qdrant docs + merged PR summaries) and
    AST dependency graph lookup (Neo4j). All stores run in parallel and degrade independently.
    """
    (docs, pr_summaries, docs_degraded, docs_reason), graph = await asyncio.gather(
        _query_qdrant_safe(payload),
        _query_graph_safe(payload),
    )

    return MemoryQueryResponse(
        repoId=payload.repoId,
        docs=docs,
        prSummaries=pr_summaries,
        graph=graph,
        degraded=docs_degraded,
        reason=docs_reason,
    )
