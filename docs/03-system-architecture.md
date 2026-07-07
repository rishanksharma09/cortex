# 03-system-architecture.md

# System Architecture

> MVP Version 1.0

---

# Architecture Goals

The architecture is:

* Event-driven
* Microservice-based
* Loosely coupled
* Horizontally scalable
* Observable (distributed tracing wired from Day 1)
* AI-native

---

# The 9 Services

| # | Service | Layer | Responsibility |
|---|---------|-------|---------------|
| 1 | API Gateway | Platform | Entry point for frontend traffic |
| 2 | Auth Service | Platform | GitHub OAuth, JWT issuance |
| 3 | GitHub Service | Platform | Webhooks, GitHub API, review publishing |
| 4 | Workflow Service | Platform | ReviewJob lifecycle and state machine |
| 5 | Indexing Service | Knowledge | Repo cloning, AST parsing, Neo4j, Qdrant, nightly reconciliation |
| 6 | Context Service | Knowledge | ReviewContext builder + Memory retrieval + bundle aggregation |
| 7 | Tool Service | Execution | Semgrep, Secret Scan, Dep Scan, Lint, Coverage |
| 8 | AI Review Service | Intelligence | Triage Router, all AI agents, Consensus |
| 9 | Notification Service | Platform | Delivery of alerts and notifications |

---

# High-Level Architecture Diagram

```
┌───────────────────────────────────────────────────────┐
│                    EXTERNAL BOUNDARY                  │
│   GitHub Webhooks              Frontend (Next.js)     │
└─────────────┬──────────────────────────┬──────────────┘
              │                          │ REST (HTTPS)
              ▼                          ▼
┌───────────────────────────────────────────────────────┐
│                    PLATFORM LAYER                     │
│                                                       │
│  ┌─────────────────┐    ┌──────────────────────────┐  │
│  │  GitHub Service  │    │       API Gateway        │  │
│  │  - Webhook recv  │    │  JWT validate, routing   │  │
│  │  - GitHub API    │    └──────────┬───────────────┘  │
│  │  - Review pub    │               │ gRPC              │
│  └────────┬─────────┘    ┌──────────┴───────────────┐  │
│           │              │      Auth Service         │  │
│           │ Kafka         │  GitHub OAuth, JWT issue  │  │
│           ▼              └──────────────────────────┘  │
│  ┌────────────────┐                                    │
│  │Workflow Service│                                    │
│  │ ReviewJob FSM  │                                    │
│  └────────┬───────┘                                    │
└───────────┼────────────────────────────────────────────┘
            │ Kafka: engineering.review.created
            ▼
┌───────────────────────────────────────────────────────┐
│                   KNOWLEDGE LAYER                     │
│                                                       │
│  ┌────────────────────────────────────────────────┐   │
│  │              Context Service                   │   │
│  │  Phase 1: Fetches git diff, changed files,     │   │
│  │           git history, code metadata           │   │
│  │  Phase 2: Queries Qdrant (vector) + Neo4j      │   │
│  │           (graph) for engineering memory       │   │
│  │  Phase 3: Aggregates into one ContextBundle    │   │
│  │           (barrier via Redis)                  │   │
│  └────────────────────┬───────────────────────────┘   │
│                       │ Kafka: context.bundle.ready    │
│  ┌────────────────────────────────────────────────┐   │
│  │            Indexing Service (background)       │   │
│  │  - Clones repo, parses AST (tree-sitter)       │   │
│  │  - Builds dependency + call graph              │   │
│  │  - Generates embeddings → Qdrant               │   │
│  │  - Builds Knowledge Graph → Neo4j              │   │
│  │  - Nightly reconciliation job                  │   │
│  └────────────────────────────────────────────────┘   │
└───────────────────────────────────────────────────────┘
            │ Kafka: engineering.context.bundle.ready
            ▼
┌───────────────────────────────────────────────────────┐
│                  EXECUTION LAYER                      │
│                                                       │
│  ┌────────────────────────────────────────────────┐   │
│  │              Tool Service                      │   │
│  │  Runs in isolated environment (DinD sidecar)   │   │
│  │  - Semgrep      - Secret Scanner               │   │
│  │  - Dep Scanner  - Linter  - Coverage           │   │
│  └──────────────────────┬─────────────────────────┘   │
└─────────────────────────┼─────────────────────────────┘
                          │ Kafka: engineering.tools.completed
                          ▼
┌───────────────────────────────────────────────────────┐
│                INTELLIGENCE LAYER                     │
│                                                       │
│  ┌────────────────────────────────────────────────┐   │
│  │              AI Review Service                 │   │
│  │                                                │   │
│  │  ┌──────────────────────────────────────────┐  │   │
│  │  │         PR Triage Router                 │  │   │
│  │  │  (100% deterministic — zero LLM cost)    │  │   │
│  │  │  Reads diff → decides which agents run   │  │   │
│  │  └──────────────────────────────────────────┘  │   │
│  │                      │                         │   │
│  │        ┌─────────────┼─────────────┐           │   │
│  │        ▼             ▼             ▼           │   │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐       │   │
│  │  │ Security │ │   Arch   │ │ Testing  │       │   │
│  │  │  Agent   │ │  Agent   │ │  Agent   │       │   │
│  │  └────┬─────┘ └────┬─────┘ └────┬─────┘       │   │
│  │       └────────────┼────────────┘              │   │
│  │                    ▼                           │   │
│  │          ┌──────────────────┐                  │   │
│  │          │  Consensus Agent │                  │   │
│  │          │  Merge, dedupe,  │                  │   │
│  │          │  rank, score     │                  │   │
│  │          └──────────────────┘                  │   │
│  └────────────────────────────────────────────────┘   │
└───────────────────────────────────────────────────────┘
            │ Kafka: engineering.review.completed
            ▼
    GitHub Service (publishes review to GitHub)
            │
            ▼
    Notification Service (alerts developer)
```

---

# Architectural Layers

## Platform Layer

Services: API Gateway, Auth Service, GitHub Service, Workflow Service, Notification Service

Responsible for: External integration, request routing, identity, job lifecycle.

---

## Knowledge Layer

Services: Context Service, Indexing Service

Responsible for: Understanding the repository. Building the ReviewContext. Retrieving engineering memory.

Storage owned:
- PostgreSQL (repository metadata, indexing status)
- Neo4j (knowledge graph)
- Qdrant (vector embeddings)
- Redis (context bundle cache, barrier state)

---

## Execution Layer

Services: Tool Service

Responsible for: Running deterministic static analysis tools in an isolated environment.

---

## Intelligence Layer

Services: AI Review Service

Responsible for: AI reasoning over prepared context. Producing evidence-backed findings.

---

# Communication Strategy

## Asynchronous — Kafka

Used for all long-running workflows and state transitions.

| Event | Producer | Consumer |
|---|---|---|
| `engineering.repository.connected` | GitHub Service | Indexing Service |
| `engineering.repository.indexed` | Indexing Service | Workflow Service, Notification Service |
| `engineering.review.created` | Workflow Service | Context Service |
| `engineering.context.bundle.ready` | Context Service | Tool Service |
| `engineering.tools.completed` | Tool Service | AI Review Service |
| `engineering.review.completed` | AI Review Service | GitHub Service |
| `engineering.review.published` | GitHub Service | Notification Service |
| `engineering.pr.merged` | GitHub Service | Indexing Service |
| `engineering.feedback.received` | GitHub Service | AI Review Service |

---

## Synchronous — gRPC

Used only for fast, query-style calls where the caller needs an immediate response.

| Caller | Callee | Method | Timeout |
|---|---|---|---|
| API Gateway | Auth Service | `ValidateToken()` | 3s |
| API Gateway | Workflow Service | `GetReviewJob()` | 5s |
| API Gateway | Workflow Service | `ListReviewJobs()` | 5s |

> **Rule:** gRPC is never used for heavy work (indexing, context building, AI). All heavy work is Kafka-driven.

---

## External — REST

Used only between the frontend and API Gateway.

Base URL: `/api/v1`

REST is never used for service-to-service communication.

---

# Databases

| Database | Owner Service | Purpose |
|---|---|---|
| PostgreSQL | Auth, Workflow, AI Review, GitHub Service | Platform business data |
| Redis | Context Service | Barrier state, context bundle cache, rate limits |
| Neo4j | Indexing Service (writes), Context Service (reads) | Engineering relationships |
| Qdrant | Indexing Service (writes), Context Service (reads) | Semantic vector retrieval |

---

# Observability

Every service:
- Emits structured JSON logs to stdout
- Exposes `/metrics` (Prometheus)
- Instruments with OpenTelemetry (traces)

Every Kafka event carries a `traceContext` field so traces span across service boundaries.

Stack: Jaeger (traces) + Prometheus + Grafana + Loki (logs)

---

# Design Principles

1. Every service has one responsibility.
2. AI never gathers raw data.
3. Deterministic systems prepare context.
4. AI reasons over prepared context.
5. All long-running workflows are asynchronous (Kafka).
6. All synchronous calls are fast queries only (gRPC).
7. Services never share databases — data access through APIs only.
8. Human approval remains the final authority.
9. Every Kafka consumer is idempotent.
10. Trace context is propagated through every event and gRPC call.

---

# Scalability

* Stateless services — horizontally scalable
* Kafka consumer groups — each service owns its group
* Cached context bundles in Redis
* Independent deployment per service
* Indexing Service workers can scale independently of API services

---

# Future Evolution

The architecture is designed so additional products reuse the same foundation.

Examples:
* Incident Investigator — new Kafka topics, new AI agents inside AI Review Service
* Deployment Advisor — new events from CI/CD webhooks
* Engineering Analytics — new consumers on existing topics

No major architectural redesign required.
