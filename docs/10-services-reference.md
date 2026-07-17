# 10-services-reference.md

# Services Reference

> Version: MVP v1.0

---

This document is the single source of truth for all services in the Cortex platform. It defines what each service does, what it owns, what it communicates with, and what technology it uses.

---

# Service Count: 9 Backend Services + 1 Frontend

---

## 1. API Gateway

### Role
The single entry point for all frontend traffic. Routes requests to internal services. Enforces authentication and rate limiting. The only service that speaks REST to the outside world.

### Responsibilities
- Accept all incoming HTTP requests from the frontend
- Validate JWT tokens (calls Auth Service via gRPC)
- Rate limit requests per organization (Redis-backed)
- Route requests to the correct downstream service via gRPC
- Expose `/health` and `/metrics` endpoints
- Add request correlation IDs for distributed tracing

### What it does NOT do
- It does not contain business logic
- It does not access any database directly
- It does not talk to GitHub

### Owns
- Nothing. It is stateless.

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| Auth Service | gRPC | Token validation |
| Workflow Service | gRPC | Fetch review jobs |
| Redis | Direct | Rate limiting counters |

### Tech
- Python + FastAPI
- gRPC client
- Redis client
- OpenTelemetry

### Port: `8000`

---

## 2. Auth Service

### Role
Manages all identity on the platform. Handles GitHub OAuth, issues JWTs for users, and issues service-account JWTs for inter-service authentication.

### Responsibilities
- Initiate GitHub OAuth login flow
- Process GitHub OAuth callback and exchange code for access token
- Store User and Organization in PostgreSQL
- Issue signed JWTs for authenticated users
- Issue signed service-account JWTs for internal services
- Validate tokens via gRPC (called by API Gateway and all gRPC servers)

### What it does NOT do
- It does not handle repository operations
- It does not interact with Kafka

### Owns
- PostgreSQL tables: `users`, `organizations`

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| GitHub OAuth API | REST (external) | OAuth flow |
| PostgreSQL | Direct | Store users and organizations |

### Tech
- Python + FastAPI
- gRPC server
- SQLAlchemy + Alembic
- PyJWT
- OpenTelemetry

### Port: `8001` (gRPC: `9001`)

---

## 3. GitHub Service

### Role
The platform's bridge to GitHub. Handles all communication in both directions: receiving events from GitHub (webhooks) and sending information back to GitHub (reviews, labels, comments).

### Responsibilities
- Receive GitHub App webhook events
- Validate webhook signatures (HMAC-SHA256)
- Parse and publish relevant events to Kafka:
  - Repository connected → `engineering.repository.connected`
  - PR opened → `engineering.pr.opened`
  - PR merged → `engineering.pr.merged`
  - PR comment created → `engineering.feedback.received`
- Consume `engineering.review.completed` from Kafka → post review to GitHub PR
- Fetch PR diffs, changed files, git history from GitHub API (used by Context Service indirectly)
- Manage GitHub App installation lifecycle

### What it does NOT do
- It does not run AI agents
- It does not build review context
- It does not store reviews (PostgreSQL is owned by Workflow Service for job data)

### Owns
- PostgreSQL tables: `pull_requests`
- GitHub API interactions (the only service that calls the GitHub API)

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| GitHub API | REST (external) | Fetch PR data, post reviews |
| Kafka | Publish/Consume | Event-driven integration |
| PostgreSQL | Direct | Store pull request metadata |

### Tech
- Python + FastAPI
- httpx (GitHub API client)
- aiokafka (Kafka)
- SQLAlchemy
- OpenTelemetry

### Port: `8002`

---

## 4. Workflow Service

### Role
The state machine of the platform. Tracks the lifecycle of every Review Job from creation to completion. Coordinates retries and failure handling.

### Responsibilities
- Consume `engineering.pr.opened` → create ReviewJob (status: CREATED)
- Publish `engineering.review.created` to start the review pipeline
- Track ReviewJob state transitions: CREATED → RUNNING → COMPLETED | FAILED
- Update status as pipeline events arrive
- Expose ReviewJob data via gRPC (used by API Gateway for the frontend)
- Handle retry requests via REST endpoint
- Mark ReviewJobs as FAILED when Dead Letter Topics receive events

### What it does NOT do
- It does not build context
- It does not run agents
- It does not call GitHub

### Owns
- PostgreSQL tables: `review_jobs`, `repositories` (local cache for quick routing and frontend queries)

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| Kafka | Publish/Consume | State machine events |
| PostgreSQL | Direct | ReviewJob persistence |
| API Gateway | gRPC server | Expose job data to frontend |

### Tech
- Python + FastAPI
- gRPC server
- aiokafka
- SQLAlchemy
- OpenTelemetry

### Port: `8003` (gRPC: `9003`)

---

## 5. Indexing Service

### Role
Builds and maintains the platform's engineering knowledge base. Runs asynchronously in the background. This is the most complex service in the platform.

### Responsibilities
- Consume `engineering.repository.connected` → run full repository index
- Consume `engineering.pr.merged` → run incremental index on changed files
- Clone repository from GitHub
- Parse source code using tree-sitter (Python + TypeScript for MVP)
- Extract AST metadata: classes, functions, imports, dependencies
- Build dependency graph and call graph
- Read documentation files (README, ADRs, wikis, coding standards)
- Generate vector embeddings (Google text-embedding-004)
- Write embeddings to Qdrant
- Write knowledge graph (nodes + relationships) to Neo4j
- Update `last_indexed_sha` and `indexing_status` in PostgreSQL
- Publish `engineering.repository.indexed`
- **Nightly reconciliation job:** compare HEAD SHA vs `last_indexed_sha` for every repository, trigger re-index if different

### What it does NOT do
- It does not serve synchronous requests
- It does not run AI agents
- It is never in the hot path of a PR review

### Owns
- Neo4j (all nodes and relationships) — exclusive writer
- Qdrant (all vector collections) — exclusive writer
- PostgreSQL tables: `repositories` (internal tracking for graph/vector indexing progress)

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| Kafka | Consume/Publish | Triggered by events, publishes completion |
| GitHub API | REST (external) | Clone repos, fetch HEAD SHA for reconciliation |
| Neo4j | Direct | Write knowledge graph |
| Qdrant | Direct | Write vector embeddings |
| PostgreSQL | Direct | Update indexing metadata |

### Tech
- Python + FastAPI
- tree-sitter (tree-sitter-python, tree-sitter-typescript)
- GitPython (repo cloning)
- Neo4j Python driver
- Qdrant Python client
- Google Generative AI SDK (embeddings)
- aiokafka
- APScheduler (nightly cron job)
- OpenTelemetry

### Port: `8004`

---

## 6. Context Service

### Role
Builds the complete review-ready information package. Combines deterministic context collection (git diff, metadata) with intelligent memory retrieval (Qdrant, Neo4j) and assembles them into a single ContextBundle.

### Responsibilities
- Consume `engineering.review.created`
- **Phase 1 — Context (deterministic):**
  - Fetch PR diff from GitHub API (via GitHub Service or direct API call)
  - Fetch PR description and linked issues (e.g., 'Fixes #45') from GitHub API
  - Fetch list of changed files
  - Read indexed code metadata from PostgreSQL
  - Fetch git history (last 20 commits)
  - Store result in Redis: `bundle:{reviewJobId}:context`
- **Phase 2 — Memory retrieval (deterministic):**
  - Vector search in Qdrant: find similar past PRs, ADRs, coding standards
  - Graph query in Neo4j: find affected services, their owners, related ADRs
  - Store result in Redis: `bundle:{reviewJobId}:memory`
- Both phases run in parallel async tasks
- **Phase 3 — Aggregation (barrier pattern):**
  - When both Redis keys exist → assemble ContextBundle
  - Store assembled bundle in Redis: `bundle:{reviewJobId}:full` (TTL: 30 min)
  - Publish `engineering.context.bundle.ready`

### What it does NOT do
- It does not run AI agents
- It does not write to Neo4j or Qdrant
- It does not modify PostgreSQL (read-only for metadata)

### Owns
- Redis keys: `bundle:{reviewJobId}:*` (temporary, TTL: 30 min)

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| Kafka | Consume/Publish | Triggered by events, publishes bundle.ready |
| Qdrant | Direct (read) | Semantic search for engineering memory |
| Neo4j | Direct (read) | Graph queries for affected services |
| PostgreSQL | Direct (read) | Repository metadata |
| Redis | Direct | Barrier state, bundle storage |
| GitHub API | REST (external) | Fetch PR diff and changed files |

### Tech
- Python + FastAPI
- aiokafka
- Qdrant Python client
- Neo4j Python driver
- aioredis
- httpx (GitHub API)
- OpenTelemetry

### Port: `8005`

---

## 7. Tool Service

### Role
Executes deterministic static analysis tools in an isolated environment. Produces structured findings without any AI involvement.

### Responsibilities
- Consume `engineering.context.bundle.ready`
- Read ContextBundle from Redis (changed files list)
- Execute tools in parallel, isolated processes:
  - **Semgrep** — static vulnerability analysis
  - **Secret Scanner** (gitleaks) — detect exposed credentials
  - **Dependency Scanner** (pip-audit / npm audit) — known CVEs
  - **Linter** (ruff for Python, eslint for TypeScript) — style and code quality
  - **Coverage diff** — test coverage change from PR
- Collect and structure all results as `ToolResults`
- Store ToolResults in Redis: `tools:{reviewJobId}` (TTL: 30 min)
- Publish `engineering.tools.completed`
- Graceful degradation: if one tool fails, continue with empty results for that tool

### What it does NOT do
- It does not run AI agents
- It does not modify the knowledge graph
- It does not talk to GitHub directly

### Owns
- Redis keys: `tools:{reviewJobId}` (temporary, TTL: 30 min)

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| Kafka | Consume/Publish | Triggered by events, publishes tool results |
| Redis | Direct | Read ContextBundle, store ToolResults |

### Tech
- Python + FastAPI
- aiokafka
- aioredis
- subprocess (Semgrep, gitleaks, pip-audit, ruff, eslint)
- OpenTelemetry

### Port: `8006`

---

## 8. AI Review Service

### Role
The intelligence core of the platform. Orchestrates specialized AI agents to produce evidence-backed code review findings. Contains the PR Triage Router, Agent Orchestrator, all agents, and the Consensus Agent.

### Internal Components (not separate services)

| Component | Type | Responsibility |
|---|---|---|
| PR Triage Router | Deterministic | Decides which agents run based on changed file types |
| Agent Orchestrator | Async coordinator | Runs selected agents in parallel |
| Security Agent | LangGraph AI agent | Security vulnerabilities, secrets, dependency risks |
| Architecture Agent | LangGraph AI agent | Layer violations, design consistency, ADR adherence |
| Testing Agent | LangGraph AI agent | Missing tests, coverage impact, test quality |
| Consensus Agent | LangGraph AI agent | Merges, deduplicates, ranks, scores, summarizes |

### Responsibilities
- Consume `engineering.tools.completed`
- Read ContextBundle and ToolResults from Redis
- Run PR Triage Router (deterministic, zero LLM cost)
- Execute selected agents in parallel (asyncio.gather)
- Run Consensus Agent on all findings
- Store Findings in PostgreSQL
- Store AgentExecutions metadata (tokens, latency, model) in PostgreSQL
- Publish `engineering.review.completed`
- Consume `engineering.feedback.received` → store HumanFeedback in PostgreSQL

### What it does NOT do
- It does not call the GitHub API
- It does not collect raw context (that is Context Service's job)
- It does not run static analysis tools

### Owns
- PostgreSQL tables: `agent_executions`, `findings`, `feedback`

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| Kafka | Consume/Publish | Triggered by events, publishes review completion |
| Redis | Direct (read) | Read ContextBundle and ToolResults |
| PostgreSQL | Direct | Store findings and agent metadata |
| LLM APIs (Google/OpenAI/Anthropic) | REST (external) | AI reasoning |

### Tech
- Python + FastAPI
- LangGraph (agent orchestration)
- LangChain (LLM abstraction)
- Google Generative AI SDK / OpenAI SDK / Anthropic SDK
- aiokafka
- aioredis
- SQLAlchemy
- OpenTelemetry

### Port: `8007`

---

## 9. Notification Service

### Role
Delivers notifications to developers about review completion and repository indexing events. Small, focused, and simple.

### Responsibilities
- Consume `engineering.review.published` → send email to PR author
- Consume `engineering.repository.indexed` → notify organization admin of indexing result
- Support configurable email delivery (SendGrid or Resend)
- Future: webhook delivery to Slack or custom endpoints

### What it does NOT do
- It does not contain business logic
- It does not store data (stateless)
- It does not interact with AI or GitHub

### Owns
- Nothing (stateless service)

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| Kafka | Consume | Triggered by events |
| Email Provider (SendGrid/Resend) | REST (external) | Email delivery |

### Tech
- Python + FastAPI
- aiokafka
- httpx (email provider API)
- OpenTelemetry

### Port: `8008`

---

## Frontend (Next.js Dashboard)

### Role
The web interface for developers and organization admins to manage repositories, view reviews, and submit feedback.

### Pages
| Page | Path | Purpose |
|---|---|---|
| Login | `/login` | GitHub OAuth login button |
| Dashboard | `/` | Overview of repositories and recent reviews |
| Repository Detail | `/repositories/:id` | Repository info, indexing status, PR history |
| Review Detail | `/reviews/:id` | Full review with findings, evidence, risk score |
| Settings | `/settings` | Organization configuration |

### Communicates With
| Target | Protocol | Why |
|---|---|---|
| API Gateway | REST (HTTPS) | All data fetching and mutations |

### Tech
- Next.js (App Router)
- TypeScript
- React
- ShadCN UI or similar component library

### Port: `3000`

---

# Shared Packages

These are not services — they are shared code libraries used across services.

| Package | Location | Contents |
|---|---|---|
| `shared/proto` | `/shared/proto/` | All `.proto` files (gRPC contracts) |
| `shared/events` | `/shared/events/` | Pydantic models for all Kafka event schemas |
| `shared/tracing` | `/shared/tracing/` | OpenTelemetry setup, trace context propagation |
| `shared/auth` | `/shared/auth/` | Service-account JWT validation middleware for gRPC |
| `shared/database` | `/shared/database/` | SQLAlchemy base models, Alembic migration config |

---

# Port Reference

| Service | HTTP Port | gRPC Port |
|---|---|---|
| API Gateway | 8000 | — |
| Auth Service | 8001 | 9001 |
| GitHub Service | 8002 | — |
| Workflow Service | 8003 | 9003 |
| Indexing Service | 8004 | — |
| Context Service | 8005 | — |
| Tool Service | 8006 | — |
| AI Review Service | 8007 | — |
| Notification Service | 8008 | — |
| Frontend | 3000 | — |
| PostgreSQL | 5432 | — |
| Redis | 6379 | — |
| Kafka | 9092 | — |
| Neo4j (Bolt) | 7687 | — |
| Qdrant | 6333 | — |
| Jaeger UI | 16686 | — |
| Grafana | 3001 | — |

---

# Database Ownership Summary

| Database | Exclusive Writer | Readers |
|---|---|---|
| Auth DB: `organizations`, `users` | Auth Service | API Gateway (via gRPC) |
| Workflow DB: `repositories` | Workflow Service | API Gateway |
| Indexing DB: `repositories` | Indexing Service | Context Service (read) |
| GitHub DB: `pull_requests` | GitHub Service | Workflow Service |
| Workflow DB: `review_jobs` | Workflow Service | API Gateway |
| AI DB: `agent_executions`, `findings`, `feedback` | AI Review Service | API Gateway |
| Redis (bundles) | Context Service | Tool Service, AI Review Service |
| Redis (tools) | Tool Service | AI Review Service |
| Neo4j | Indexing Service | Context Service |
| Qdrant | Indexing Service | Context Service |

---

# Service Dependency Graph

```
Frontend
    │ REST
    ▼
API Gateway ──gRPC──→ Auth Service
    │
    └──gRPC──→ Workflow Service

GitHub (webhooks) ──→ GitHub Service ──Kafka──→ Workflow Service
                                             ──Kafka──→ Indexing Service

Workflow Service ──Kafka──→ Context Service
Context Service ──Kafka──→ Tool Service
Tool Service ──Kafka──→ AI Review Service
AI Review Service ──Kafka──→ GitHub Service ──→ GitHub (reviews)
GitHub Service ──Kafka──→ Notification Service

Indexing Service ──writes──→ Neo4j, Qdrant
Context Service ──reads──→ Neo4j, Qdrant
```
