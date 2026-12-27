import logging
import uuid
from typing import List, Optional, Tuple
from qdrant_client import AsyncQdrantClient, models
from src.core.config import settings
from src.core.exceptions import VectorStoreError
from src.domain.schemas import DocKind, DocumentChunk, MemoryDocResult

logger = logging.getLogger(settings.SERVICE_NAME)

_client: Optional[AsyncQdrantClient] = None
_UPSERT_BATCH_SIZE = 100


def build_point_id(repository_id: str, path: str, chunk_index: int) -> str:
    """Generates a deterministic UUID5 so re-indexing overwrites existing points."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"cortex:{repository_id}:{path}:{chunk_index}"))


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


async def ensure_collection() -> None:
    """
    Ensures the repository_documents collection exists with the expected cosine vector
    config AND creates payload indexes required by Qdrant Cloud for filtered queries.
    """
    if not settings.is_qdrant_configured:
        logger.warning("QDRANT_URL is not configured; skipping Qdrant collection initialization")
        return

    client = get_qdrant_client()
    name = settings.QDRANT_DOCS_COLLECTION

    try:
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
        for field in ("repositoryId", "kind"):
            try:
                await client.create_payload_index(
                    collection_name=name,
                    field_name=field,
                    field_schema=models.PayloadSchemaType.KEYWORD,
                )
            except Exception as exc:
                logger.debug("Payload index '%s' on '%s' check: %s", field, name, exc)
    except Exception as exc:
        raise VectorStoreError(f"Failed to initialize Qdrant collection '{name}': {exc}") from exc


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

