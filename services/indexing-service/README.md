# Indexing Service (Phase 1 — Docs RAG)

Indexes connected GitHub repositories into **Qdrant** (`repository_documents`) using **Google Gemini** embeddings (`768`-dim cosine) and exposes a centralized semantic search endpoint for downstream services (`context-service`, `ai-review-service`).

See [docs/10-services-reference.md](../../docs/10-services-reference.md) for full architecture context.

## What Phase 1 Does
- Consumes `engineering.repository.connected` from Kafka
- Shallow-clones the repository using a short-lived GitHub App installation token (always cleaned up)
- Discovers documentation and key config files (`README*`, `docs/**/*.md`, ADRs, `CONTRIBUTING*`, `ARCHITECTURE*`, `package.json`, `pyproject.toml`, etc.)
- Chunks Markdown by heading hierarchy with bounded size and overlap
- Embeds chunks with Gemini (`gemini-embedding-001`, `output_dimensionality=768`)
- Upserts deterministic UUID5 points into Qdrant `repository_documents` and prunes stale points for that `repositoryId`
- Publishes `engineering.repository.indexed` (`status: "COMPLETED" | "FAILED"`, `lastIndexedSha`)

## API Endpoints (port `8006`)
- `GET /health` — service health check + configuration readiness
- `POST /index` — manually trigger indexing (`{ repoId, installationId, fullName }`)
- `POST /memory/query` — semantic search filtered by `repositoryId`

## Local Development

```bash
cp .env.example .env
# Fill in GITHUB_APP_ID, GITHUB_PRIVATE_KEY, GOOGLE_API_KEY, QDRANT_URL, QDRANT_API_KEY
pip install -r requirements.txt
uvicorn src.main:app --host 0.0.0.0 --port 8006 --reload
```

## Unit Tests

```bash
python -m unittest discover -s tests/unit -v
```
