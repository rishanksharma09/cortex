import logging
from typing import List, Optional, Tuple
from neo4j import AsyncDriver, AsyncGraphDatabase
from src.core.config import settings
from src.core.exceptions import GraphStoreError
from src.domain.ast_parser import normalize_repo_path
from src.domain.schemas import GraphContext, ImportEdge, ParsedFile

logger = logging.getLogger(settings.SERVICE_NAME)

_driver: Optional[AsyncDriver] = None
_BATCH_SIZE = 200

_CONSTRAINT_STATEMENTS = (
    "CREATE CONSTRAINT repo_id IF NOT EXISTS FOR (r:Repository) REQUIRE r.repositoryId IS UNIQUE",
    "CREATE CONSTRAINT service_id IF NOT EXISTS FOR (s:Service) REQUIRE s.serviceId IS UNIQUE",
    "CREATE CONSTRAINT file_path IF NOT EXISTS FOR (f:File) REQUIRE (f.repositoryId, f.path) IS UNIQUE",
    "CREATE CONSTRAINT developer_username IF NOT EXISTS FOR (d:Developer) REQUIRE d.githubUsername IS UNIQUE",
    "CREATE INDEX repo_org IF NOT EXISTS FOR (r:Repository) ON (r.organizationId)",
    "CREATE INDEX service_repo IF NOT EXISTS FOR (s:Service) ON (s.repositoryId)",
    "CREATE INDEX file_repo IF NOT EXISTS FOR (f:File) ON (f.repositoryId)",
    "CREATE INDEX node_freshness IF NOT EXISTS FOR (n:Service) ON (n.lastVerifiedAt)",
)


def get_neo4j_driver() -> AsyncDriver:
    """Returns the shared AsyncDriver instance for Neo4j."""
    global _driver
    if not settings.is_neo4j_configured:
        raise GraphStoreError("Neo4j credentials (NEO4J_URI / NEO4J_USER / NEO4J_PASSWORD) are not configured")
    if _driver is None:
        _driver = AsyncGraphDatabase.driver(
            settings.NEO4J_URI,
            auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD),
            connection_timeout=settings.NEO4J_TIMEOUT_SECONDS,
        )
    return _driver


async def close_neo4j_driver() -> None:
    """Gracefully closes the shared Neo4j driver."""
    global _driver
    if _driver is not None:
        await _driver.close()
        _driver = None


async def ensure_constraints() -> None:
    """Applies uniqueness constraints and indexes matching infra/neo4j/constraints.cypher."""
    if not settings.is_neo4j_configured:
        logger.warning("Neo4j is not configured; skipping Neo4j constraint initialization")
        return

    driver = get_neo4j_driver()
    try:
        async with driver.session(database=settings.NEO4J_DATABASE) as session:
            for statement in _CONSTRAINT_STATEMENTS:
                await session.run(statement)
        logger.info("Neo4j constraints and indexes verified")
    except Exception as exc:
        raise GraphStoreError(f"Failed to initialize Neo4j constraints: {exc}") from exc


async def sync_repository_graph(
    repository_id: str,
    full_name: str,
    sha: str,
    files: List[ParsedFile],
    edges: List[ImportEdge],
) -> Tuple[int, int, int]:
    """
    Synchronizes a repository's file-level AST dependency graph into Neo4j.
    Every node and relationship is scoped by repositoryId.
    Returns (files_indexed, edges_indexed, stale_files_deleted).
    """
    driver = get_neo4j_driver()
    current_paths = [f.path for f in files]

    try:
        async with driver.session(database=settings.NEO4J_DATABASE) as session:
            # 1. Upsert Repository node
            await session.run(
                """
                MERGE (r:Repository {repositoryId: $repositoryId})
                SET r.fullName = $fullName,
                    r.lastIndexedSha = $sha,
                    r.updatedAt = datetime()
                """,
                repositoryId=repository_id,
                fullName=full_name,
                sha=sha,
            )

            # 2. Batch upsert File nodes and CONTAINS edges
            for start in range(0, len(files), _BATCH_SIZE):
                batch = [
                    {
                        "repositoryId": repository_id,
                        "path": f.path,
                        "language": f.language,
                        "isTest": f.is_test,
                        "symbols": f.symbols,
                        "sha": f.sha,
                    }
                    for f in files[start : start + _BATCH_SIZE]
                ]
                await session.run(
                    """
                    MATCH (r:Repository {repositoryId: $repositoryId})
                    UNWIND $files AS item
                    MERGE (f:File {repositoryId: item.repositoryId, path: item.path})
                    SET f.language = item.language,
                        f.isTest = item.isTest,
                        f.symbols = item.symbols,
                        f.sha = item.sha,
                        f.updatedAt = datetime()
                    MERGE (r)-[:CONTAINS]->(f)
                    """,
                    repositoryId=repository_id,
                    files=batch,
                )

            # 3. Replace IMPORTS edges cleanly so removed imports never linger
            await session.run(
                """
                MATCH (:File {repositoryId: $repositoryId})-[rel:IMPORTS]->(:File {repositoryId: $repositoryId})
                DELETE rel
                """,
                repositoryId=repository_id,
            )

            for start in range(0, len(edges), _BATCH_SIZE):
                batch = [
                    {"source": e.source, "target": e.target}
                    for e in edges[start : start + _BATCH_SIZE]
                ]
                await session.run(
                    """
                    UNWIND $edges AS edge
                    MATCH (src:File {repositoryId: $repositoryId, path: edge.source})
                    MATCH (dst:File {repositoryId: $repositoryId, path: edge.target})
                    MERGE (src)-[:IMPORTS]->(dst)
                    """,
                    repositoryId=repository_id,
                    edges=batch,
                )

            # 4. Delete stale File nodes no longer present in the repo
            stale_result = await session.run(
                """
                MATCH (f:File {repositoryId: $repositoryId})
                WHERE NOT f.path IN $paths
                WITH collect(f) AS staleNodes
                FOREACH (node IN staleNodes | DETACH DELETE node)
                RETURN size(staleNodes) AS deleted
                """,
                repositoryId=repository_id,
                paths=current_paths,
            )
            stale_record = await stale_result.single()
            stale_deleted = int(stale_record["deleted"]) if stale_record else 0

        return len(files), len(edges), stale_deleted
    except GraphStoreError:
        raise
    except Exception as exc:
        raise GraphStoreError(f"Failed to sync Neo4j graph for repository {repository_id}: {exc}") from exc


async def query_file_graph(
    repository_id: str,
    changed_files: List[str],
    limit: int = 25,
) -> GraphContext:
    """
    Queries 1-hop importers (blast radius), dependencies, and related test files
    for the given changed PR files, strictly scoped to repositoryId.
    """
    normalized = sorted({normalize_repo_path(p) for p in changed_files if p and p.strip()})
    if not normalized:
        return GraphContext()

    driver = get_neo4j_driver()
    safe_limit = max(1, min(limit, 50))

    try:
        async with driver.session(database=settings.NEO4J_DATABASE) as session:
            # 1. Direct non-test importers (excluding files already changed in this PR)
            imp_result = await session.run(
                """
                MATCH (caller:File {repositoryId: $repositoryId})-[:IMPORTS]->(target:File {repositoryId: $repositoryId})
                WHERE target.path IN $paths
                  AND NOT caller.path IN $paths
                  AND coalesce(caller.isTest, false) = false
                WITH DISTINCT caller.path AS path
                ORDER BY path
                WITH collect(path) AS allPaths
                RETURN size(allPaths) AS total, allPaths[0..$limit] AS items
                """,
                repositoryId=repository_id,
                paths=normalized,
                limit=safe_limit,
            )
            imp_record = await imp_result.single()
            total_impacted = int(imp_record["total"]) if imp_record else 0
            impacted_files = list(imp_record["items"]) if imp_record else []

            # 2. Direct test files importing any changed file
            test_result = await session.run(
                """
                MATCH (t:File {repositoryId: $repositoryId})-[:IMPORTS]->(target:File {repositoryId: $repositoryId})
                WHERE target.path IN $paths
                  AND coalesce(t.isTest, false) = true
                RETURN DISTINCT t.path AS path
                ORDER BY path
                LIMIT $limit
                """,
                repositoryId=repository_id,
                paths=normalized,
                limit=safe_limit,
            )
            related_tests = [rec["path"] async for rec in test_result]

            # 3. Direct internal dependencies imported by changed files
            dep_result = await session.run(
                """
                MATCH (src:File {repositoryId: $repositoryId})-[:IMPORTS]->(dep:File {repositoryId: $repositoryId})
                WHERE src.path IN $paths
                  AND NOT dep.path IN $paths
                RETURN DISTINCT dep.path AS path
                ORDER BY path
                LIMIT $limit
                """,
                repositoryId=repository_id,
                paths=normalized,
                limit=safe_limit,
            )
            dependencies = [rec["path"] async for rec in dep_result]

        return GraphContext(
            impactedFiles=impacted_files,
            totalImpactedCount=total_impacted,
            dependencies=dependencies,
            relatedTests=related_tests,
            degraded=False,
        )
    except GraphStoreError:
        raise
    except Exception as exc:
        raise GraphStoreError(f"Neo4j graph query failed for repository {repository_id}: {exc}") from exc
