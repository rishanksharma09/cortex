# 09-development-roadmap.md

# Development Roadmap

> Version: MVP v1.0

---

# Goal

Build the MVP incrementally, one service at a time.

**Rule:** Every phase ends with a working, testable piece of the system. Never build on top of an untested layer.

---

# Build Order Rationale

Services are built bottom-up, following their dependency chain:

```
Infrastructure → Auth → GitHub → Workflow → Indexing → Context → Tools → AI → Frontend
```

Each service depends on the ones before it being stable.

---

# Phase 1 — Infrastructure Setup

**What:** Monorepo structure + all infrastructure running locally.

**Tasks:**
- [ ] Create monorepo directory structure (`/services`, `/shared`, `/infra`, `/frontend`)
- [ ] Docker Compose — infra profile (Postgres, Redis, Kafka, Neo4j, Qdrant, Jaeger)
- [ ] Docker Compose — full profile (all services)
- [ ] Shared `.env` file with all connection strings
- [ ] `shared/proto/` — write all `.proto` files
- [ ] `shared/events/` — Pydantic models for all Kafka event schemas
- [ ] `shared/tracing/` — OpenTelemetry setup utilities
- [ ] `shared/auth/` — service-account JWT middleware
- [ ] `shared/database/` — SQLAlchemy base + Alembic migration setup
- [ ] Run all infrastructure and verify connectivity

**Deliverable:** `docker compose --profile infra up` starts all databases and Kafka. All health checks pass.

---

# Phase 2 — Auth Service

**What:** GitHub OAuth and JWT issuance.

**Tasks:**
- [ ] FastAPI service skeleton with health endpoint
- [ ] GitHub OAuth flow (redirect + callback)
- [ ] JWT issuance on successful OAuth
- [ ] Store User + Organization in PostgreSQL
- [ ] Service-account JWT issuance for other services
- [ ] gRPC server: `ValidateToken()`, `GetUser()`
- [ ] Unit tests for token validation
- [ ] Integration test: full OAuth flow

**Deliverable:** A user can complete GitHub OAuth and receive a JWT.

---

# Phase 3 — API Gateway

**What:** REST entry point that routes frontend traffic to internal services.

**Tasks:**
- [ ] FastAPI service with all REST routes defined
- [ ] JWT validation middleware (calls Auth Service via gRPC)
- [ ] Rate limiting middleware (Redis-backed)
- [ ] Route: `POST /auth/github/login` → redirect to GitHub OAuth
- [ ] Route: `GET /auth/github/callback` → call Auth Service
- [ ] Route: `GET /auth/me` → call Auth Service
- [ ] Route: `GET /repositories` → placeholder (connected in Phase 5)
- [ ] Route: `GET /reviews` → placeholder (connected in Phase 8)
- [ ] Structured logging + OTel tracing

**Deliverable:** Frontend can authenticate through the API Gateway.

---

# Phase 4 — GitHub Service

**What:** GitHub webhook receiver + GitHub API client + review publisher.

**Tasks:**
- [ ] FastAPI service
- [ ] `POST /webhooks/github` — receive and verify GitHub webhooks (HMAC-SHA256)
- [ ] Handle `installation.created` — publish `engineering.repository.connected`
- [ ] Handle `pull_request.opened` — publish `engineering.pr.opened`
- [ ] Handle `pull_request.closed` — publish `engineering.pr.merged` (if merged)
- [ ] Handle `pull_request_review_comment.created` — publish `engineering.feedback.received`
- [ ] GitHub API client (PyGitHub or httpx): fetch PR diff, files, git history
- [ ] GitHub Review Publisher: post inline comments + summary
- [ ] Kafka consumer: `engineering.review.completed` → publish review to GitHub
- [ ] Unit tests: webhook signature validation, event routing

**Deliverable:** GitHub webhooks are received, verified, and published to Kafka. Reviews can be posted back to GitHub.

---

# Phase 5 — Workflow Service

**What:** ReviewJob state machine and lifecycle manager.

**Tasks:**
- [ ] FastAPI service + gRPC server
- [ ] Kafka consumer: `engineering.pr.opened` → create ReviewJob in PostgreSQL
- [ ] Publish: `engineering.review.created`
- [ ] Kafka consumer: `engineering.repository.indexed` → update repository status
- [ ] Kafka consumer: `engineering.review.published` → mark ReviewJob COMPLETED
- [ ] gRPC methods: `CreateReviewJob()`, `UpdateReviewStatus()`, `GetReviewJob()`, `ListReviewJobs()`
- [ ] Dead letter consumer: mark ReviewJob FAILED on DLT events
- [ ] Retry endpoint: `POST /reviews/:id/retry`
- [ ] Unit tests: state machine transitions
- [ ] Integration test: ReviewJob flows from CREATED → RUNNING → COMPLETED

**Deliverable:** Opening a PR on GitHub creates a ReviewJob in the database with correct state transitions.

---

# Phase 6 — Indexing Service

**What:** Repository cloning, AST parsing, knowledge graph building, and nightly reconciliation.

**Tasks:**
- [ ] Background worker (async)
- [ ] Kafka consumer: `engineering.repository.connected` → trigger full index
- [ ] Kafka consumer: `engineering.pr.merged` → trigger incremental index
- [ ] Repository cloner (GitPython)
- [ ] tree-sitter parser setup (Python + TypeScript)
- [ ] AST metadata extractor: functions, classes, imports
- [ ] Dependency graph builder
- [ ] Call graph builder (Python + TypeScript)
- [ ] Document reader: README, ADRs, wikis, coding standards
- [ ] Embedding generator (Google text-embedding-004 or OpenAI)
- [ ] Qdrant writer: upsert document embeddings
- [ ] Neo4j writer: create/update nodes and relationships
- [ ] PostgreSQL: update `last_indexed_sha`, `indexing_status`
- [ ] Publish: `engineering.repository.indexed`
- [ ] Nightly cron job: compare HEAD SHA vs `last_indexed_sha`, trigger re-index if different
- [ ] Unit tests: tree-sitter parsing, Neo4j schema
- [ ] Integration test: full index of a small Python repository

**Deliverable:** Connecting a Python or TypeScript repository results in a fully indexed knowledge graph and vector store.

---

# Phase 7 — Context Service

**What:** ReviewContext builder + Memory retrieval + ContextBundle aggregation.

**Tasks:**
- [ ] FastAPI service (async)
- [ ] Kafka consumer: `engineering.review.created`
- [ ] **Phase 1 (Context):** Fetch PR diff, changed files, git history, code metadata from PostgreSQL
- [ ] **Phase 2 (Memory):** Qdrant semantic search for relevant docs + Neo4j graph queries for affected services
- [ ] Both phases run as parallel async tasks
- [ ] Redis barrier: store results under `bundle:{reviewJobId}:context` and `bundle:{reviewJobId}:memory`
- [ ] When both complete → assemble ContextBundle → store in Redis `bundle:{reviewJobId}:full`
- [ ] Publish: `engineering.context.bundle.ready`
- [ ] Handle partial failure: if memory retrieval fails, continue with context only (degraded mode)
- [ ] Unit tests: barrier pattern, context assembly
- [ ] Integration test: full ContextBundle built from a test repository

**Deliverable:** `engineering.review.created` → `engineering.context.bundle.ready` pipeline working end-to-end.

---

# Phase 8 — Tool Service

**What:** Isolated static analysis execution.

**Tasks:**
- [ ] FastAPI service
- [ ] Kafka consumer: `engineering.context.bundle.ready`
- [ ] Read ContextBundle from Redis
- [ ] Run tools in parallel (async subprocesses):
  - Semgrep (static analysis)
  - Secret scanner (truffleHog or gitleaks)
  - Dependency scanner (pip-audit for Python, npm audit for TypeScript)
  - Linter (ruff for Python, eslint for TypeScript)
  - Coverage diff (if coverage reports available)
- [ ] Collect and structure ToolResults
- [ ] Store ToolResults in Redis: `tools:{reviewJobId}`
- [ ] Publish: `engineering.tools.completed`
- [ ] Graceful degradation: if a tool fails, continue with empty results for that tool
- [ ] Unit tests: tool result parsing
- [ ] Integration test: run all tools on a test Python project

**Deliverable:** `engineering.context.bundle.ready` → `engineering.tools.completed` pipeline working.

---

# Phase 9 — AI Review Service

**What:** PR Triage Router + 3 specialized agents + Consensus Agent.

**Tasks:**
- [ ] FastAPI service with LangGraph
- [ ] Kafka consumer: `engineering.tools.completed`
- [ ] Read ContextBundle and ToolResults from Redis
- [ ] **PR Triage Router:** deterministic agent selection based on changed file types
- [ ] **Prompt Builder:** assemble agent prompts with context window budgeting
- [ ] **Security Agent:** LangGraph graph — analyze semgrep + secret scan + dep scan
- [ ] **Architecture Agent:** LangGraph graph — analyze graph context + ADRs + design consistency
- [ ] **Testing Agent:** LangGraph graph — analyze coverage + missing tests
- [ ] Run selected agents in parallel (asyncio.gather)
- [ ] **Consensus Agent:** merge, deduplicate, rank, score, summarize
- [ ] Store Findings in PostgreSQL
- [ ] Store AgentExecutions (tokens, latency, model) in PostgreSQL
- [ ] Publish: `engineering.review.completed`
- [ ] Kafka consumer: `engineering.feedback.received` → store HumanFeedback
- [ ] Unit tests: triage router logic, prompt assembly
- [ ] Integration test: full agent pipeline on a test PR context

**Deliverable:** Full AI review pipeline working end-to-end with all agents.

---

# Phase 10 — Full Pipeline Integration Test

**What:** End-to-end test of the complete pipeline.

**Tasks:**
- [ ] Open a real test PR on a connected test repository
- [ ] Verify: GitHub webhook received → ReviewJob created → ContextBundle built → Tools run → Agents run → Review posted to GitHub
- [ ] Verify: All Kafka events fire in correct order
- [ ] Verify: All database records are correct
- [ ] Verify: Distributed traces visible in Jaeger
- [ ] Fix any inter-service integration issues

**Deliverable:** A full PR review posted to a real GitHub PR.

---

# Phase 11 — Frontend

**What:** Next.js dashboard.

**Tasks:**
- [ ] Setup Next.js project
- [ ] Login page (GitHub OAuth button)
- [ ] Dashboard: list of repositories and their indexing status
- [ ] Repository detail page: PR review history
- [ ] Review detail page: findings list with severity, evidence, recommendations
- [ ] Feedback UI: accept / reject buttons per finding
- [ ] Real-time review status (polling or SSE)
- [ ] Responsive design

**Deliverable:** Developers can view reviews and submit feedback through the web UI.

---

# Phase 12 — Notification Service

**What:** Email and webhook delivery.

**Tasks:**
- [ ] Simple service (Kafka consumer)
- [ ] Consume: `engineering.review.published` → send email to PR author
- [ ] Consume: `engineering.repository.indexed` → notify on indexing completion
- [ ] Email via SMTP (SendGrid or Resend)
- [ ] Configurable webhook delivery (future)

**Deliverable:** Developers receive email notifications when their PR review is ready.

---

# Phase 13 — Hardening and Observability

**What:** Production-readiness.

**Tasks:**
- [ ] Grafana dashboards: review latency, LLM cost per review, Kafka consumer lag, agent acceptance rate
- [ ] Prometheus alerts: DLT queue depth > 0, review latency > 5 min, service health check failures
- [ ] Load test: simulate 10 concurrent PR reviews
- [ ] Security review: JWT expiry, webhook signature validation, service account rotation
- [ ] Write `CONTRIBUTING.md` and `README.md`
- [ ] Production Docker Compose with resource limits

**Deliverable:** Platform is observable, secure, and load-tested.

---

# MVP Completion Checklist

## Infrastructure
- [ ] PostgreSQL
- [ ] Redis
- [ ] Apache Kafka
- [ ] Neo4j
- [ ] Qdrant
- [ ] Jaeger

## Services
- [ ] API Gateway
- [ ] Auth Service
- [ ] GitHub Service
- [ ] Workflow Service
- [ ] Indexing Service
- [ ] Context Service
- [ ] Tool Service
- [ ] AI Review Service
- [ ] Notification Service

## AI
- [ ] PR Triage Router
- [ ] Security Agent
- [ ] Architecture Agent
- [ ] Testing Agent
- [ ] Consensus Agent

## Frontend
- [ ] Login
- [ ] Dashboard
- [ ] Repository Page
- [ ] Review Detail Page
- [ ] Feedback UI

## Production Readiness
- [ ] All services Dockerized
- [ ] Distributed tracing wired (OTel)
- [ ] Grafana dashboards
- [ ] Dead letter topics and retry logic
- [ ] Documentation

---

# Future Roadmap

## V2 — Extended Intelligence
- Incident Analysis feature
- Deployment Advisor feature
- Slack integration
- Jira integration

## V3 — Analytics
- Engineering Analytics dashboard
- Multi-repository memory
- Team performance insights
- Performance Agent

## Long-Term Vision

Transform the platform from an AI Pull Request Reviewer into a complete Engineering Intelligence Platform that assists software teams throughout the entire software development lifecycle.