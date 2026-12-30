# Cortex — AI Engineering Platform

<div align="center">

**An event-driven multi-agent Pull Request review platform backed by hybrid RAG (Qdrant), AST dependency graphs (Neo4j), static analysis (Semgrep), and live cross-file caller verification.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Services: 8/9 Working](https://img.shields.io/badge/Services-8%2F9%20Working-brightgreen.svg)](#services)
[![Frontend: React + Vite](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61dafb.svg)](#tech-stack)
[![Events: Apache Kafka](https://img.shields.io/badge/Events-Apache%20Kafka-231f20.svg)](#architecture)

</div>

---

## Screenshots

### React Review Dashboard (`frontend/`)
![Cortex Dashboard Review Detail](docs/assets/dashboard-review-detail.png)

### Live Self-Review on GitHub (`rishanksharma09/cortex` PR #1)
![Cortex GitHub PR Review](docs/assets/github-pr-review.png)

---

## What is Cortex?

Most AI code review tools only see the git diff of a single PR. **Cortex** understands the surrounding codebase before reasoning:

- **Team docs & ADRs (Qdrant):** Semantic retrieval over `README`, `ARCHITECTURE.md`, ADRs, security/testing guides, and past merged PR summaries (`768`-dim Gemini cosine embeddings).
- **Code topology & blast radius (Neo4j + `tree-sitter`):** File-level AST dependency graph across Python, TypeScript, and JavaScript (`File -[:IMPORTS]-> File`).
- **Live cross-file verification (`context-service`):** Fetches up to 5 impacted caller files directly from GitHub at the PR's head commit so agents can catch real breaking changes (e.g., renamed exports or changed return shapes) without storing source code in Neo4j.
- **Deterministic static analysis (`tool-service`):** Runs Semgrep before any LLM call so agents verify real findings rather than guessing.
- **Evidence-backed multi-agent reviews (`ai-review-service`):** Deterministic PR Triage Router → parallel LangGraph agents (`Security`, `Architecture`, `Testing`) → `Consensus` agent producing ranked findings, risk score (`0–100`), and inline GitHub diff comments with `SEMGREP_FINDING`, `REPO_DOC`, and `DEPENDENCY_GRAPH` citations.

---

## Architecture

```text
GitHub PR Opened
        │
        ▼
  GitHub Service (8002)          HMAC-SHA256 verification, persists PR in Postgres
        │  Kafka: engineering.pr.opened
        ▼
  Workflow Service (8003)        ReviewJob lifecycle tracking in Postgres
        │  Kafka: engineering.review.created
        ▼
  Context Service (8004)         PR diff + metadata + calls Indexing Service (/memory/query)
        │                        + fetches top 5 live impacted caller files from GitHub
        │  Redis: bundle:{jobId}:full
        │  Kafka: engineering.context.bundle.ready
        ▼
  Tool Service (8005)            Runs Semgrep (p/default, p/secrets) on changed files
        │  Redis: tools:{jobId}
        │  Kafka: engineering.tools.completed
        ▼
  AI Review Service (8007)       PRTriageRouter → Security / Architecture / Testing → Consensus
        │  Postgres (ai_svc) + Redis: review:{jobId}:final
        │  Kafka: engineering.review.completed
        ▼
  GitHub Service (8002)          Maps findings to valid diff lines + posts inline review
           Kafka: engineering.review.published

Continuous Memory Loop:
  GitHub PR Merged → engineering.pr.merged → Indexing Service (8006)
    ├── Shallow-clones repo once (always cleaned up)
    ├── Chunks docs/ADRs → Gemini embeddings (768-dim) → Qdrant (repository_documents)
    ├── Parses Python/TS/JS AST (tree-sitter) → Neo4j (File -[:IMPORTS]-> File)
    ├── Stores merged PR summary → Qdrant (pull_request_summaries)
    └── Emits engineering.repository.indexed → Workflow Service updates indexingStatus
```

---

## Services

| # | Service | Stack | Port(s) | Status | Responsibility |
|---|---|---|---|---|---|
| 1 | **API Gateway** | Node.js / TypeScript / Express | `8000` | Working | Single REST entry point, gRPC JWT auth, Redis rate limiting (30/min IP, 100/min org), proxies, `/metrics`, OTel |
| 2 | **Auth Service** | Node.js / TypeScript / Express / Prisma | `8001` HTTP, `9001` gRPC | Working | GitHub OAuth 2.0 (`arctic`), RS256 JWT + rotated refresh tokens, gRPC `ValidateToken`/`GetUser`, cleanup cron |
| 3 | **GitHub Service** | Node.js / TypeScript / Express / Prisma / Octokit | `8002` | Working | Webhook receiver (HMAC-SHA256), `pr.opened`/`pr.merged`/`repository.connected` publisher, inline PR review publisher |
| 4 | **Workflow Service** | Node.js / TypeScript / Express / Prisma | `8003` | Working | `Repository` & `ReviewJob` state tracking, Kafka lifecycle consumer, REST APIs (`/jobs`, `/repositories`, `/retry`) |
| 5 | **Context Service** | Node.js / TypeScript / Express / Octokit / Redis | `8004` | Working | Fetches PR diff/metadata, queries `/memory/query`, fetches live caller files from GitHub, builds Redis bundle |
| 6 | **Tool Service** | Node.js / TypeScript / Express / Semgrep | `8005` | Working | Downloads changed PR files, executes Semgrep (`p/default`, `p/secrets`), stores JSON results in Redis |
| 7 | **Indexing Service** | Python / FastAPI / `tree-sitter` / Qdrant / Neo4j | `8006` | Working | Dual indexer (Docs RAG + AST graph), auto re-index on `pr.merged`, PR summaries, `POST /memory/query`, 429 retry |
| 8 | **AI Review Service** | Python / FastAPI / LangGraph / Gemini / SQLAlchemy | `8007` | Working | `PRTriageRouter`, Security/Architecture/Testing/Consensus agents, Postgres `ai_svc`, report & feedback APIs |
| 9 | **Notification Service** | TBD | — | Planned | Placeholder shell for email notifications on `review.published` / `repository.indexed` |
| — | **Frontend** | React 18 / Vite / TypeScript | `3000` | Working | Overview, Repositories (+ manual re-index), Reviews (+ retry & polling), Findings (+ feedback), Memory Explorer, System Health |

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Platform Services** | Node.js 20, TypeScript, Express, Prisma, Zod, Pino, Octokit |
| **AI & Indexing Services** | Python 3.11, FastAPI, LangGraph, Google Gemini (`gemini-2.5-flash`, `gemini-embedding-001`), `tree-sitter`, SQLAlchemy (async) |
| **Frontend** | React 18, Vite, TypeScript, React Router, Lucide Icons |
| **Communication** | Apache Kafka (KRaft mode), gRPC (`.proto` contracts), REST |
| **Data Stores** | PostgreSQL (Neon, isolated per-service schemas), Redis, Qdrant (768-dim cosine), Neo4j 5 |
| **Static Analysis** | Semgrep |
| **Observability** | Prometheus, Grafana, Jaeger (OpenTelemetry) |
| **Containerization** | Docker + Docker Compose |

---

## Verified Benchmarks

All numbers below were measured directly against the local Docker Compose deployment and live GitHub PR runs. See [loadtest.md](loadtest.md) for full outputs and methodology.

| Benchmark | Result |
|---|---|
| **API Gateway throughput** (`GET /api/v1/health`, `c=50`, `30.1s`) | **`1,335.5 avg req/sec`** (`1,669` peak), **`40k` requests**, **`100% 2xx`**, **`33 ms` median / `74 ms` p99** |
| **Redis rate limiter burst** (`30 req/min` IP limit, `c=50`, `30.2s`) | **`30` allowed (`200`)**, **`37,919` throttled (`429`)** cleanly at `1,265 req/sec` / `72 ms` p99 |
| **Real repo indexing** (`rishanksharma09/cortex`, `repoId: 1292510319`) | **`49` docs**, **`468` Qdrant chunks**, **`230` code files**, **`323` AST `IMPORTS` edges** (`~2.9s` clone/chunk, `~2.1s` Neo4j sync, `~0.3s` Qdrant upsert; `276s` wall-clock due to Gemini Free Tier `100/min` embed quota) |
| **Pure Neo4j 1-hop blast radius** (`PROFILE` on `cortex` graph) | **`4 ms` warm** (`122 ms` cold), **`27` DB hits**, **`64 bytes`**, returning all `5` exact callers of `kafka.client.ts` |
| **Hybrid `POST /memory/query`** (Gemini embed + parallel Qdrant + Neo4j) | **`448.1 ms` warm median** (`525.0 ms` avg, `833.6 ms` p95) on `468` chunks / `230` files / `323` edges |
| **End-to-end PR review** (webhook → inline GitHub comments) | **`~36–47 s`** across PR #3 (`85/100`, 3 inline), PR #4 (`95/100`, 6 findings w/ `REPO_DOC`), and Cortex self-review PR #1 (`95/100`, 3 inline w/ `SEMGREP_FINDING` + `DEPENDENCY_GRAPH`) |
| **`PRTriageRouter` LLM savings** (`43` real commits in `cortex`) | Skipped **`3/43` docs-only commits (`7.0%`)** completely (`0` LLM calls incl. Consensus) |

---

## Repository Structure

```text
cortex/
├── services/
│   ├── api-gateway/           # Express gateway, gRPC auth client, Redis rate limiting (8000)
│   ├── auth-service/          # GitHub OAuth, RS256 JWT, gRPC server (8001 / 9001)
│   ├── github-service/        # Webhooks + Octokit PR review publisher (8002)
│   ├── workflow-service/      # Job state machine + repo/job APIs (8003)
│   ├── context-service/       # Diff/metadata + RAG memory + live caller fetch (8004)
│   ├── tool-service/          # Isolated Semgrep runner (8005)
│   ├── indexing-service/      # Qdrant Docs/PR RAG + tree-sitter/Neo4j graph (8006)
│   ├── ai-review-service/     # LangGraph multi-agent review + feedback API (8007)
│   └── notification-service/  # Placeholder shell (planned)
├── frontend/                  # React + Vite + TypeScript dashboard (3000)
├── shared/proto/              # Language-agnostic gRPC .proto contracts
├── infra/                     # Infra compose (Redis, Kafka, Qdrant, Neo4j, Jaeger, Prometheus, Grafana)
├── docs/                      # Architecture docs + screenshots (docs/assets/)
├── docker-compose.yml         # Backend services compose file
└── loadtest.md                # Full benchmark & load-test results
```

---

## Getting Started

### Prerequisites
- Docker + Docker Compose
- Node.js 20+ (for local React dev server)
- PostgreSQL database URL (e.g., [Neon](https://neon.tech))
- A GitHub App (`Pull requests: Read & write`, `Contents: Read-only`, `Issues: Read-only`) + GitHub OAuth App credentials
- A Google Gemini API key

### 1. Configure Environment Files
Copy `.env.example` → `.env` inside each service you configure:
- `services/auth-service/.env` (`DATABASE_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `FRONTEND_URL=http://localhost:3000`)
- `services/github-service/.env` (`DATABASE_URL`, `GITHUB_APP_ID`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_PRIVATE_KEY`)
- `services/workflow-service/.env` (`DATABASE_URL`)
- `services/context-service/.env` (`GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`)
- `services/tool-service/.env` (`GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`)
- `services/indexing-service/.env` (`GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`, `GOOGLE_API_KEY`) — Docker Compose points automatically to local Qdrant (`cortex-qdrant:6333`) and Neo4j (`cortex-neo4j:7687`)
- `services/ai-review-service/.env` (`DATABASE_URL`, `GOOGLE_API_KEY`)

### 2. Start Infrastructure
```powershell
docker compose -f infra/docker-compose.infra.yml up -d
```
Wait ~15–20 seconds for Kafka and Neo4j to finish booting.

### 3. Start All Backend Services
```powershell
docker compose up -d --build
```
*(After the first build, `docker compose up -d` starts everything quickly.)*

### 4. Start the React Dashboard
```powershell
npm --prefix frontend install   # first time only
npm --prefix frontend run dev
```
Open **http://localhost:3000** and sign in with GitHub (`GITHUB_CALLBACK_URL` should be `http://localhost:8000/api/v1/auth/github/callback`).

### 5. Receive Live GitHub Webhooks (Optional)
```powershell
ngrok http 8002
```
Set your GitHub App Webhook URL to `https://<your-ngrok-domain>/webhooks/github`.

### Useful Local Consoles
| Tool | URL | Default Login |
|---|---|---|
| React Dashboard | http://localhost:3000 | GitHub OAuth |
| API Gateway Health | http://localhost:8000/api/v1/health | — |
| Kafka UI | http://localhost:8081 | — |
| Qdrant Dashboard | http://localhost:6333/dashboard | — |
| Neo4j Browser | http://localhost:7474 | `neo4j` / `cortex` |
| Jaeger UI | http://localhost:16686 | — |
| Prometheus | http://localhost:9090 | — |
| Grafana | http://localhost:3001 | `admin` / `cortex` |

---

## Documentation

Full design documentation lives in [`/docs`](./docs/):

- [00 — Project Overview](docs/00-project-overview.md)
- [01 — Domain Model](docs/01-domain-model.md)
- [02 — Product Requirements](docs/02-product-requirements-document.md)
- [03 — System Architecture](docs/03-system-architecture.md)
- [04 — End-to-End Workflow](docs/04-end-to-end-workflow.md)
- [05 — Database Design](docs/05-database-design.md)
- [06 — Kafka Events](docs/06-kafka-events.md)
- [07 — Communication Contracts](docs/07-communication-contracts.md)
- [08 — AI System](docs/08-ai-system.md)
- [09 — Development Roadmap](docs/09-development-roadmap.md)
- [10 — Services Reference](docs/10-services-reference.md)
- [Load Test & Benchmark Results](loadtest.md)

---

## Remaining / Planned Improvements
- Implement **`notification-service`** (email delivery on `engineering.review.published` / `engineering.repository.indexed`)
- Expand **`tool-service`** with `gitleaks`, `ruff`/`eslint`, `pip-audit`/`npm audit` in parallel
- Add **Kafka startup retry + DLT/retry queues** and `eventId` idempotency across consumers
- Track real per-agent token usage and switch LangGraph agents to async `.ainvoke()`
- Add `/metrics` endpoints across all services + pre-built Grafana dashboards

---

## Author

**Rishank Sharma** — built to explore microservices, event-driven architecture (Kafka), gRPC, hybrid RAG (Qdrant + Neo4j + `tree-sitter`), and multi-agent AI systems.

## License

[MIT](LICENSE)
