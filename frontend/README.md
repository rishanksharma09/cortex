# Cortex Dashboard (React + Vite + TypeScript)

Developer dashboard integrated with `api-gateway` (`http://localhost:8000`):
- GitHub OAuth sign-in, silent refresh-token rotation, logout
- Connected repositories list, manual re-indexing (Qdrant Docs + Neo4j AST graph)
- PR review job history with filtering, pagination, live polling, and retry
- Review report detail with risk score, severity/agent filters, evidence citations (`REPO_DOC`, `DEPENDENCY_GRAPH`, `SEMGREP_FINDING`), agent execution metrics, and inline human feedback (`ACCEPTED` / `REJECTED` / `MODIFIED` / `IGNORED`)
- Memory Explorer for live semantic search across Qdrant docs, past merged PRs, and Neo4j dependency graphs
- System Health view across all 8 backend services

## Local Development

```bash
npm install
npm run dev
```

Runs at `http://localhost:3000` and proxies `/api` to `http://localhost:8000`.
Matches `FRONTEND_URL=http://localhost:3000` in `services/auth-service/.env` and `GITHUB_CALLBACK_URL=http://localhost:8000/api/v1/auth/github/callback`.
