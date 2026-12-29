import logging
import uuid
from typing import List, Optional, Tuple
from qdrant_client import AsyncQdrantClient, models
from src.core.config import settings
from src.core.exceptions import VectorStoreError
from src.domain.schemas import DocKind, DocumentChunk, MemoryDocResult, PrSummaryResult

logger = logging.getLogger(settings.SERVICE_NAME)

_client: Optional[AsyncQdrantClient] = None
_UPSERT_BATCH_SIZE = 100


def build_point_id(repository_id: str, path: str, chunk_index: int) -> str:
    """Generates a deterministic UUID5 so re-indexing overwrites existing points."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"cortex:{repository_id}:{path}:{chunk_index}"))


def build_pr_point_id(repository_id: str, pr_number: int) -> str:
    """Generates a deterministic UUID5 for a merged PR summary."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"cortex:pr:{repository_id}:{pr_number}"))


def get_qdrant_client() -> AsyncQdrantClient:
    """Returns the shared AsyncQdrantClient instance."""
    global _client
    if not settings.is_qdrant_configured:
        raise VectorStoreError("QDRANT_URL is not configured")
    if _client is None:
        _client = AsyncQdrantClient(
            url=settings.QDRANT_URL,
            api_key=settings.QDRANT_API_KEY or None,
            timeout=settings.QDRANT_TIMEOUT_SECONDS,
        )
    return _client


async def close_qdrant_client() -> None:
    """Gracefully closes the shared AsyncQdrantClient."""
    global _client
    if _client is not None:
        await _client.close()
        _client = None


async def _ensure_single_collection(
    client: AsyncQdrantClient,
    name: str,
    keyword_fields: Tuple[str, ...],
) -> None:
    exists = await client.collection_exists(collection_name=name)
    if not exists:
        logger.info(
            "Creating Qdrant collection '%s' (size=%d, distance=Cosine)",
            name,
            settings.EMBEDDING_DIMENSION,
        )
        await client.create_collection(
            collection_name=name,
            vectors_config=models.VectorParams(
                size=settings.EMBEDDING_DIMENSION,
                distance=models.Distance.COSINE,
            ),
        )

    # Qdrant Cloud requires keyword payload indexes before filtering on these fields.
    for field in keyword_fields:
        try:
            await client.create_payload_index(
                collection_name=name,
                field_name=field,
                field_schema=models.PayloadSchemaType.KEYWORD,
            )
        except Exception as exc:
            logger.debug("Payload index '%s' on '%s' check: %s", field, name, exc)


async def ensure_collection() -> None:
    """
    Ensures repository_documents and pull_request_summaries collections exist
    with cosine vectors and payload indexes required for filtered queries.
    """
    if not settings.is_qdrant_configured:
        logger.warning("QDRANT_URL is not configured; skipping Qdrant collection initialization")
        return

    client = get_qdrant_client()
    try:
        await _ensure_single_collection(
            client,
            settings.QDRANT_DOCS_COLLECTION,
            ("repositoryId", "kind"),
        )
        await _ensure_single_collection(
            client,
            settings.QDRANT_PR_SUMMARIES_COLLECTION,
            ("repositoryId",),
        )
    except Exception as exc:
        raise VectorStoreError(f"Failed to initialize Qdrant collections: {exc}") from exc


async def upsert_and_prune_documents(
    repository_id: str,
    chunks: List[DocumentChunk],
    vectors: List[List[float]],
) -> Tuple[int, int]:
    """
    Upserts all current chunks for a repository using deterministic UUID5 IDs, then
    deletes any stale points belonging to that repository that are no longer present.
    Returns (upserted_count, stale_deleted_count).
    """
    if len(chunks) != len(vectors):
        raise VectorStoreError(
            f"Chunk/vector count mismatch: {len(chunks)} chunks vs {len(vectors)} vectors"
        )

    client = get_qdrant_client()
    collection = settings.QDRANT_DOCS_COLLECTION
    new_ids: List[str] = []

    try:
        points: List[models.PointStruct] = []
        for chunk, vector in zip(chunks, vectors):
            point_id = build_point_id(chunk.repository_id, chunk.path, chunk.chunk_index)
            new_ids.append(point_id)
            points.append(
                models.PointStruct(
                    id=point_id,
                    vector=vector,
                    payload={
                        "repositoryId": chunk.repository_id,
                        "path": chunk.path,
                        "heading": chunk.heading,
                        "kind": chunk.kind,
                        "chunkIndex": chunk.chunk_index,
                        "sha": chunk.sha,
                        "text": chunk.text,
                    },
                )
            )

        for start in range(0, len(points), _UPSERT_BATCH_SIZE):
            await client.upsert(
                collection_name=collection,
                points=points[start : start + _UPSERT_BATCH_SIZE],
                wait=True,
            )

        # Delete stale points for this repository only AFTER new points are committed.
        stale_conditions: List[models.Condition] = [
            models.FieldCondition(
                key="repositoryId",
                match=models.MatchValue(value=repository_id),
            )
        ]
        stale_filter = (
            models.Filter(
                must=stale_conditions,
                must_not=[models.HasIdCondition(has_id=new_ids)],
            )
            if new_ids
            else models.Filter(must=stale_conditions)
        )

        count_before = await client.count(
            collection_name=collection,
            count_filter=stale_filter,
            exact=True,
        )
        stale_count = count_before.count
        if stale_count > 0:
            await client.delete(
                collection_name=collection,
                points_selector=models.FilterSelector(filter=stale_filter),
                wait=True,
            )

        return len(points), stale_count
    except VectorStoreError:
        raise
    except Exception as exc:
        raise VectorStoreError(
            f"Failed to upsert/prune documents for repository {repository_id}: {exc}"
        ) from exc


async def search_documents(
    repository_id: str,
    query_vector: List[float],
    limit: int = 6,
    score_threshold: float = 0.35,
    kinds: Optional[List[DocKind]] = None,
) -> List[MemoryDocResult]:
    """Performs a repository-scoped semantic search against repository_documents."""
    client = get_qdrant_client()
    must_conditions: List[models.Condition] = [
        models.FieldCondition(
            key="repositoryId",
            match=models.MatchValue(value=repository_id),
        )
    ]
    if kinds:
        must_conditions.append(
            models.FieldCondition(
                key="kind",
                match=models.MatchAny(any=list(kinds)),
            )
        )

    query_filter = models.Filter(must=must_conditions)

    try:
        response = await client.query_points(
            collection_name=settings.QDRANT_DOCS_COLLECTION,
            query=query_vector,
            query_filter=query_filter,
            limit=limit,
            score_threshold=score_threshold,
            with_payload=True,
        )
        hits = response.points
    except Exception as exc:
        raise VectorStoreError(
            f"Qdrant semantic search failed for repository {repository_id}: {exc}"
        ) from exc

    results: List[MemoryDocResult] = []
    for hit in hits:
        payload = hit.payload or {}
        results.append(
            MemoryDocResult(
                id=str(hit.id),
                score=float(hit.score),
                path=str(payload.get("path", "")),
                heading=str(payload.get("heading", "")),
                kind=str(payload.get("kind", "docs")),
                sha=str(payload.get("sha", "")),
                text=str(payload.get("text", "")),
            )
        )
    return results


async def upsert_pr_summary(
    repository_id: str,
    pr_number: int,
    merged_sha: str,
    title: str,
    author: str,
    files: List[str],
    summary_text: str,
    vector: List[float],
) -> str:
    """Upserts a merged PR summary into Qdrant pull_request_summaries (deterministic UUID5)."""
    client = get_qdrant_client()
    point_id = build_pr_point_id(repository_id, pr_number)

    try:
        await client.upsert(
            collection_name=settings.QDRANT_PR_SUMMARIES_COLLECTION,
            points=[
                models.PointStruct(
                    id=point_id,
                    vector=vector,
                    payload={
                        "repositoryId": repository_id,
                        "prNumber": pr_number,
                        "mergedSha": merged_sha,
                        "title": title,
                        "author": author,
                        "files": files,
                        "summary": summary_text,
                    },
                )
            ],
            wait=True,
        )
        return point_id
    except Exception as exc:
        raise VectorStoreError(
            f"Failed to upsert PR summary for {repository_id}#{pr_number}: {exc}"
        ) from exc


async def search_pr_summaries(
    repository_id: str,
    query_vector: List[float],
    limit: int = 3,
    score_threshold: float = 0.35,
) -> List[PrSummaryResult]:
    """Performs a repository-scoped semantic search against pull_request_summaries."""
    if limit <= 0:
        return []

    client = get_qdrant_client()
    query_filter = models.Filter(
        must=[
            models.FieldCondition(
                key="repositoryId",
                match=models.MatchValue(value=repository_id),
            )
        ]
    )

    try:
        response = await client.query_points(
            collection_name=settings.QDRANT_PR_SUMMARIES_COLLECTION,
            query=query_vector,
            query_filter=query_filter,
            limit=limit,
            score_threshold=score_threshold,
            with_payload=True,
        )
        hits = response.points
    except Exception as exc:
        raise VectorStoreError(
            f"Qdrant PR summary search failed for repository {repository_id}: {exc}"
        ) from exc

    results: List[PrSummaryResult] = []
    for hit in hits:
        payload = hit.payload or {}
        files_val = payload.get("files")
        results.append(
            PrSummaryResult(
                id=str(hit.id),
                score=float(hit.score),
                prNumber=int(payload.get("prNumber", 0)),
                title=str(payload.get("title", "")),
                author=str(payload.get("author", "")),
                mergedSha=str(payload.get("mergedSha", "")),
                files=list(files_val) if isinstance(files_val, list) else [],
                summary=str(payload.get("summary", "")),
            )
        )
    return results

