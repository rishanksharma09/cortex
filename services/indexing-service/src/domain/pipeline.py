import asyncio
import logging
from typing import Dict, Optional
from src.core.config import settings
from src.core.exceptions import GraphStoreError, IndexingError
from src.domain.ast_parser import parse_repository_graph
from src.domain.chunker import discover_and_chunk_repository
from src.domain.schemas import IndexResult, PrMergedEvent
from src.infrastructure.embeddings.gemini import embed_texts
from src.infrastructure.github.cloner import (
    cleanup_clone_dir,
    fetch_pr_changed_files,
    shallow_clone_repository,
)
from src.infrastructure.kafka.publisher import publish_repository_indexed
from src.infrastructure.neo4j.client import ensure_constraints, sync_repository_graph
from src.infrastructure.qdrant.client import (
    ensure_collection,
    upsert_and_prune_documents,
    upsert_pr_summary,
)

logger = logging.getLogger(settings.SERVICE_NAME)

# Serialize indexing per repository so concurrent events don't race on Qdrant/Neo4j sync.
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
    Runs the full repository indexing pipeline on a single shallow clone:
      clone -> Docs RAG (Qdrant) + AST dependency graph (Neo4j) -> publish event.
    Docs and graph indexing degrade independently if one store is unconfigured or fails.
    """
    lock = _get_repo_lock(repo_id)
    async with lock:
        clone_dir: Optional[str] = None
        head_sha: Optional[str] = None

        files_processed = 0
        upserted_count = 0
        stale_deleted = 0
        code_files_indexed = 0
        import_edges_indexed = 0
        stale_files_deleted = 0
        graph_degraded = False
        graph_error: Optional[str] = None

        try:
            logger.info("Starting repository indexing for %s (repoId=%s)", full_name, repo_id)

            # 1. Shallow clone repository once for both docs RAG and AST graph.
            clone_dir, head_sha = await shallow_clone_repository(
                repo_id=repo_id,
                installation_id=installation_id,
                full_name=full_name,
            )

            # 2. Docs RAG indexing (Qdrant)
            if settings.is_qdrant_configured and settings.is_embeddings_configured:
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
                    "Discovered %d doc chunks across %d files for %s (sha=%s)",
                    len(chunks),
                    files_processed,
                    full_name,
                    head_sha[:8],
                )

                await ensure_collection()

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
            else:
                logger.info("Skipping Qdrant docs indexing (embeddings or Qdrant not configured)")

            # 3. AST dependency graph indexing (Neo4j) — degrades gracefully without failing docs RAG
            if settings.is_neo4j_configured:
                try:
                    parsed_files, import_edges = await asyncio.to_thread(
                        parse_repository_graph,
                        clone_dir,
                        repo_id,
                        head_sha,
                        settings.MAX_FILE_BYTES,
                        settings.MAX_CODE_FILES_PER_REPO,
                        settings.MAX_SYMBOLS_PER_FILE,
                    )

                    await ensure_constraints()

                    code_files_indexed, import_edges_indexed, stale_files_deleted = (
                        await sync_repository_graph(
                            repository_id=repo_id,
                            full_name=full_name,
                            sha=head_sha,
                            files=parsed_files,
                            edges=import_edges,
                        )
                    )

                    logger.info(
                        "Synced AST graph for %s: code_files=%d, import_edges=%d, stale_files=%d",
                        full_name,
                        code_files_indexed,
                        import_edges_indexed,
                        stale_files_deleted,
                    )
                except Exception as g_exc:
                    graph_degraded = True
                    graph_error = str(g_exc)
                    log_fn = logger.error if isinstance(g_exc, GraphStoreError) else logger.exception
                    log_fn(
                        "AST graph indexing failed for %s (repoId=%s); keeping docs result: %s",
                        full_name,
                        repo_id,
                        g_exc,
                    )
            else:
                graph_degraded = True
                graph_error = "Neo4j not configured"
                logger.info("Skipping Neo4j AST graph indexing (Neo4j not configured)")

            logger.info(
                "Finished indexing %s: doc_files=%d, chunks=%d, stale_docs=%d, code_files=%d, edges=%d",
                full_name,
                files_processed,
                upserted_count,
                stale_deleted,
                code_files_indexed,
                import_edges_indexed,
            )

            result = IndexResult(
                repoId=repo_id,
                fullName=full_name,
                status="COMPLETED",
                lastIndexedSha=head_sha,
                filesProcessed=files_processed,
                chunksIndexed=upserted_count,
                staleDeleted=stale_deleted,
                codeFilesIndexed=code_files_indexed,
                importEdgesIndexed=import_edges_indexed,
                staleFilesDeleted=stale_files_deleted,
                graphDegraded=graph_degraded,
                graphError=graph_error,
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


def build_pr_summary_text(event: PrMergedEvent, changed_files: list[str]) -> str:
    """Builds a concise deterministic summary of a merged PR for semantic retrieval."""
    lines = [
        f"Merged PR #{event.prNumber} in {event.repoFullName}",
    ]
    if event.prTitle:
        lines.append(f"Title: {event.prTitle.strip()}")
    if event.author:
        lines.append(f"Author: {event.author}")
    if event.headBranch or event.baseBranch:
        lines.append(f"Branches: {event.headBranch or '?'} -> {event.baseBranch or '?'}")
    if event.mergedSha:
        lines.append(f"Merged SHA: {event.mergedSha[:12]}")
    if changed_files:
        lines.append(f"Changed files ({len(changed_files)}): {', '.join(changed_files[:30])}")
    if event.prBody and event.prBody.strip():
        lines.append(f"Description:\n{event.prBody.strip()[:2000]}")
    return "\n".join(lines)


async def handle_pr_merged_pipeline(event: PrMergedEvent) -> IndexResult:
    """
    Handles 'engineering.pr.merged':
      1. Re-indexes repo docs (Qdrant) + AST dependency graph (Neo4j) so knowledge stays fresh.
      2. Stores a deterministic summary of the merged PR in Qdrant pull_request_summaries.
    """
    logger.info(
        "Handling merged PR #%d for %s (repoId=%s, sha=%s)",
        event.prNumber,
        event.repoFullName,
        event.repoId,
        event.mergedSha[:8] if event.mergedSha else "unknown",
    )

    result = await index_repository(
        repo_id=event.repoId,
        installation_id=event.installationId,
        full_name=event.repoFullName,
        publish_event=True,
    )

    if settings.is_qdrant_configured and settings.is_embeddings_configured:
        try:
            changed_files = await fetch_pr_changed_files(
                installation_id=event.installationId,
                full_name=event.repoFullName,
                pr_number=event.prNumber,
            )
            summary_text = build_pr_summary_text(event, changed_files)
            await ensure_collection()
            vectors = await embed_texts([summary_text], task_type="RETRIEVAL_DOCUMENT")
            await upsert_pr_summary(
                repository_id=event.repoId,
                pr_number=event.prNumber,
                merged_sha=event.mergedSha or (result.lastIndexedSha or ""),
                title=event.prTitle or f"PR #{event.prNumber}",
                author=event.author or "unknown",
                files=changed_files,
                summary_text=summary_text,
                vector=vectors[0],
            )
            logger.info(
                "Stored merged PR summary for %s#%d in Qdrant (%d changed files)",
                event.repoFullName,
                event.prNumber,
                len(changed_files),
            )
        except Exception as exc:
            logger.warning(
                "Failed to store merged PR summary for %s#%d (repo re-index unaffected): %s",
                event.repoFullName,
                event.prNumber,
                exc,
            )

    return result
