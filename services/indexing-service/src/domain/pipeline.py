import asyncio
import logging
from typing import Dict, Optional
from src.core.config import settings
from src.core.exceptions import IndexingError
from src.domain.chunker import discover_and_chunk_repository
from src.domain.schemas import IndexResult
from src.infrastructure.embeddings.gemini import embed_texts
from src.infrastructure.github.cloner import cleanup_clone_dir, shallow_clone_repository
from src.infrastructure.kafka.publisher import publish_repository_indexed
from src.infrastructure.qdrant.client import ensure_collection, upsert_and_prune_documents

logger = logging.getLogger(settings.SERVICE_NAME)

# Serialize indexing per repository so concurrent events don't race on Qdrant prune/upsert.
_repo_locks: Dict[str, asyncio.Lock] = {}


def _get_repo_lock(repo_id: str) -> asyncio.Lock:
    lock = _repo_locks.get(repo_id)
    if lock is None:
        lock = asyncio.Lock()
        _repo_locks[repo_id] = lock
    return lock


async def index_repository(
    repo_id: str,
    installation_id: str,
    full_name: str,
    publish_event: bool = True,
) -> IndexResult:
    """
    Runs the full Phase 1 Docs RAG indexing pipeline for a repository:
      clone -> discover & chunk docs/config -> embed (768-dim) -> Qdrant upsert & prune -> publish event.
    """
    lock = _get_repo_lock(repo_id)
    async with lock:
        clone_dir: Optional[str] = None
        head_sha: Optional[str] = None

        try:
            logger.info("Starting Docs RAG indexing for %s (repoId=%s)", full_name, repo_id)

            # 1. Shallow clone repository
            clone_dir, head_sha = await shallow_clone_repository(
                repo_id=repo_id,
                installation_id=installation_id,
                full_name=full_name,
            )

            # 2. Discover and chunk docs/ADRs/key config files off the event loop
            chunks, files_processed = await asyncio.to_thread(
                discover_and_chunk_repository,
                clone_dir,
                repo_id,
                head_sha,
                settings.MAX_FILE_BYTES,
                settings.MAX_CHUNK_CHARS,
                settings.CHUNK_OVERLAP_CHARS,
                settings.MAX_CHUNKS_PER_REPO,
            )

            logger.info(
                "Discovered %d chunks across %d files for %s (sha=%s)",
                len(chunks),
                files_processed,
                full_name,
                head_sha[:8],
            )

            # 3. Ensure collection + indexes exist
            await ensure_collection()

            # 4. Embed chunks (if any) and upsert + prune stale points in Qdrant
            vectors = (
                await embed_texts(
                    [chunk.text for chunk in chunks],
                    task_type="RETRIEVAL_DOCUMENT",
                )
                if chunks
                else []
            )

            upserted_count, stale_deleted = await upsert_and_prune_documents(
                repository_id=repo_id,
                chunks=chunks,
                vectors=vectors,
            )

            logger.info(
                "Finished indexing %s: files=%d, chunks=%d, stale_deleted=%d",
                full_name,
                files_processed,
                upserted_count,
                stale_deleted,
            )

            result = IndexResult(
                repoId=repo_id,
                fullName=full_name,
                status="COMPLETED",
                lastIndexedSha=head_sha,
                filesProcessed=files_processed,
                chunksIndexed=upserted_count,
                staleDeleted=stale_deleted,
            )
        except Exception as exc:
            log_fn = logger.error if isinstance(exc, IndexingError) else logger.exception
            log_fn("Indexing failed for %s (repoId=%s): %s", full_name, repo_id, exc)
            result = IndexResult(
                repoId=repo_id,
                fullName=full_name,
                status="FAILED",
                lastIndexedSha=head_sha,
                error=str(exc),
            )
        finally:
            cleanup_clone_dir(clone_dir)

        if publish_event:
            try:
                await publish_repository_indexed(
                    repo_id=repo_id,
                    status=result.status,
                    last_indexed_sha=result.lastIndexedSha,
                )
            except Exception as pub_exc:
                logger.error(
                    "Failed to publish 'engineering.repository.indexed' for repoId=%s: %s",
                    repo_id,
                    pub_exc,
                    exc_info=True,
                )

        return result

