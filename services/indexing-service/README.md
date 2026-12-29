# Indexing Service (Docs RAG + AST Dependency Graph)

Indexes connected GitHub repositories into:
- **Qdrant** (`repository_documents`) using **Google Gemini** embeddings (`768`-dim cosine) for docs/ADRs/config RAG.
- **Neo4j** (`Repository` / `File` / `IMPORTS` / `CONTAINS`) using **tree-sitter** AST parsing (Python, TypeScript, JavaScript) for blast-radius and dependency graph lookup.

Exposes a centralized `POST /memory/query` endpoint for `context-service` (returning relevant docs + impacted callers + dependencies + related test files).

See [docs/10-services-reference.md](../../docs/10-services-reference.md) for full architecture context.

## What It Does
- Consumes `engineering.repository.connected` from Kafka
- Shallow-clones the repository once using a short-lived GitHub App installation token (always cleaned up)
- **Docs RAG (Qdrant):** chunks `README*`, `docs/**/*.md`, ADRs, `ARCHITECTURE*`, `CONTRIBUTING*`, and key config files; embeds with Gemini (`output_dimensionality=768`); upserts deterministic UUID5 points and prunes stale points
- **AST Dependency Graph (Neo4j):** parses Python/TS/TSX/JS/JSX with `tree-sitter`, extracts top-level symbols + internal `IMPORTS` edges (skipping external packages), syncs scoped by `repositoryId`, and prunes removed files/edges
- Publishes `engineering.repository.indexed` (`status: "COMPLETED" | "FAILED"`, `lastIndexedSha`)

## API Endpoints (port `8006`)
- `GET /health` — service health check + readiness flags (`github`, `embeddings`, `qdrant`, `neo4j`)
- `POST /index` — manually trigger indexing (`{ repoId, installationId, fullName }`)
- `POST /memory/query` — parallel semantic doc search + Neo4j 1-hop graph lookup (`{ repoId, queryText, changedFiles }`)

## Local Development

```bash
cp .env.example .env
# Fill in GITHUB_APP_ID, GITHUB_PRIVATE_KEY, GOOGLE_API_KEY, QDRANT_URL, NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD
pip install -r requirements.txt
uvicorn src.main:app --host 0.0.0.0 --port 8006 --reload
```

## Unit Tests

```bash
python -m unittest discover -s tests/unit -v
```
