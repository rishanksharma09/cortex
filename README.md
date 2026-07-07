# Cortex — AI Engineering Platform

<div align="center">

**An AI-native platform that understands your codebase and delivers evidence-backed Pull Request reviews.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Status: MVP Planning](https://img.shields.io/badge/Status-MVP%20Planning-yellow.svg)]()
[![Architecture: Microservices](https://img.shields.io/badge/Architecture-Microservices-green.svg)]()
[![Event Driven](https://img.shields.io/badge/Events-Apache%20Kafka-red.svg)]()

</div>

---

## What is Cortex?

Cortex is an **AI Engineering Platform** that reviews your Pull Requests using the full context of your organization's engineering knowledge — not just the code diff.

Most AI code review tools today see:
- The changed files
- The git diff
- A few lines of surrounding context

Cortex understands:
- Your repository's architecture and service relationships
- Your Architecture Decision Records (ADRs)
- Your internal coding standards
- Historical production incidents
- Past Pull Requests and their outcomes
- How the changed files affect the rest of your system

The result: **evidence-backed engineering reviews** that feel like they were written by someone who deeply understands your codebase.

---

## The Problem

> "AI code review tools give generic suggestions that ignore how our team actually builds software."

Engineering teams waste hours reviewing PRs that touch sensitive parts of the codebase — areas with known architectural constraints, security-sensitive code paths, or complex dependencies. Generic AI tools miss all of this because they only see the diff.

Cortex solves this by continuously building an engineering knowledge base from your repositories. When a PR is opened, specialized AI agents combine that knowledge with static analysis results to produce reviews that are:

- **Specific** — grounded in your actual architecture and history
- **Evidence-backed** — every finding cites its source (ADR, past incident, static analysis finding)
- **Explainable** — developers understand *why* a suggestion is being made

---

## Architecture Overview

Cortex is built as a **9-service event-driven microservice platform**:

```
GitHub PR Opened
        │
        ▼
  GitHub Service (validates webhook, publishes event)
        │
        ▼  Kafka: engineering.review.created
  Workflow Service (creates ReviewJob, tracks lifecycle)
        │
        ▼  Kafka: engineering.review.created
  Context Service (builds ReviewContext + retrieves Memory from Qdrant + Neo4j)
        │
        ▼  Kafka: engineering.context.bundle.ready
  Tool Service (runs Semgrep, secret scan, dep scan, linter)
        │
        ▼  Kafka: engineering.tools.completed
  AI Review Service
        ├── PR Triage Router (decides which agents are needed)
        ├── Security Agent (LangGraph)
        ├── Architecture Agent (LangGraph)
        ├── Testing Agent (LangGraph)
        └── Consensus Agent (merges, ranks, scores)
        │
        ▼  Kafka: engineering.review.completed
  GitHub Service (posts inline comments + PR summary)
        │
        ▼  Kafka: engineering.review.published
  Notification Service (emails developer)
```

**Knowledge is continuously maintained by the Indexing Service** — which clones repositories, parses ASTs, builds a knowledge graph (Neo4j), and generates vector embeddings (Qdrant) whenever a repo is connected or a PR is merged.

---

## Services

| # | Service | Responsibility |
|---|---------|----------------|
| 1 | **API Gateway** | Single entry point for frontend. JWT validation, rate limiting, routing |
| 2 | **Auth Service** | GitHub OAuth, JWT issuance, service-account identity |
| 3 | **GitHub Service** | Webhook receiver, GitHub API client, review publisher |
| 4 | **Workflow Service** | ReviewJob state machine and lifecycle management |
| 5 | **Indexing Service** | AST parsing, knowledge graph (Neo4j), embeddings (Qdrant), nightly reconciliation |
| 6 | **Context Service** | ReviewContext builder + engineering memory retrieval + bundle aggregation |
| 7 | **Tool Service** | Semgrep, secret scanner, dependency scanner, linter, coverage diff |
| 8 | **AI Review Service** | PR Triage Router, Security/Architecture/Testing Agents, Consensus Agent |
| 9 | **Notification Service** | Email notifications on review completion |

---

## Technology Stack

| Concern | Technology |
|---|---|
| Backend Services | Python (FastAPI) |
| Internal Communication | gRPC (Protocol Buffers) |
| Event Bus | Apache Kafka |
| Platform Database | PostgreSQL (per-service schemas) |
| Cache & Sessions | Redis |
| Knowledge Graph | Neo4j |
| Vector Database | Qdrant |
| Code Parsing | tree-sitter (Python + TypeScript, MVP) |
| AI Framework | LangGraph |
| LLM Providers | Google Gemini / OpenAI / Anthropic Claude (configurable per agent) |
| Containerization | Docker + Docker Compose |
| Observability | OpenTelemetry + Prometheus + Grafana + Jaeger |
| Frontend | Next.js (TypeScript) |

---

## Key Design Principles

**1. AI reasons, deterministic systems collect data.**
Context collection, static analysis, and memory retrieval are all deterministic. AI agents only reason over fully prepared information — they never fetch raw data.

**2. Everything is event-driven.**
Every significant workflow transition produces a Kafka event. Services are decoupled and react independently. No service calls another service's database.

**3. Every service has one responsibility.**
GitHub Service handles all GitHub interactions. Context Service handles all context preparation. No service does two unrelated things.

**4. Cost is controlled at the source.**
The PR Triage Router runs before any LLM call and decides which agents are actually needed. A docs-only PR does not trigger the Architecture or Testing agents. Estimated 40–60% cost reduction on typical repositories.

**5. Knowledge stays fresh.**
Incremental indexing runs on every merged PR. A nightly reconciliation job detects and fixes knowledge drift caused by force pushes or direct commits to main.

**6. Humans remain in control.**
AI suggestions are advisory. Every finding includes evidence. Developers accept, reject, or modify suggestions. All feedback is stored for future improvement.

---

## Repository Structure

```
cortex/
├── services/              # All 9 microservices
│   ├── api-gateway/
│   ├── auth-service/
│   ├── github-service/
│   ├── workflow-service/
│   ├── indexing-service/
│   ├── context-service/
│   ├── tool-service/
│   ├── ai-review-service/
│   └── notification-service/
├── shared/
│   └── proto/             # gRPC .proto contracts (language-agnostic)
├── infra/                 # Docker Compose, Kafka, Postgres, Grafana
├── frontend/              # Next.js dashboard
├── docs/                  # Full architecture documentation
└── Makefile               # Developer commands
```

---

## Getting Started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) + Docker Compose
- [Make](https://www.gnu.org/software/make/)
- A GitHub account with permission to create a GitHub App

### 1. Clone the repository

```bash
git clone https://github.com/rishanksharma09/cortex.git
cd cortex
```

### 2. Configure environment

```bash
cp infra/.env.example infra/.env
# Edit infra/.env with your GitHub App credentials and API keys
```

### 3. Start infrastructure

```bash
# Start only databases + Kafka + Jaeger (for local service development)
docker compose -f infra/docker-compose.infra.yml up

# OR start the full platform
docker compose -f infra/docker-compose.yml up
```

### 4. Initialize infrastructure

```bash
make init
# Creates Kafka topics, Postgres schemas, Neo4j constraints, Qdrant collections
```

### 5. Run a single service locally

```bash
cd services/auth-service
# Follow the service-specific README.md
```

---

## Documentation

All architecture documentation lives in [`/docs`](./docs/).

| Document | Description |
|---|---|
| [00 — Project Overview](docs/00-project-overview.md) | Vision, goals, and design philosophy |
| [01 — Domain Model](docs/01-domain-model.md) | Core business entities and relationships |
| [02 — Product Requirements](docs/02-product-requirements-document.md) | Functional and non-functional requirements |
| [03 — System Architecture](docs/03-system-architecture.md) | Architectural layers, diagrams, and design principles |
| [04 — End-to-End Workflow](docs/04-end-to-end-workflow.md) | Full lifecycle from webhook to published review |
| [05 — Database Design](docs/05-database-design.md) | PostgreSQL schema, Redis keys, Neo4j graph, Qdrant collections |
| [06 — Kafka Events](docs/06-kafka-events.md) | All events, payloads, topics, and consumer groups |
| [07 — Communication Contracts](docs/07-communication-contracts.md) | REST APIs, gRPC services, and communication matrix |
| [08 — AI System](docs/08-ai-system.md) | Agents, RAG pipeline, triage router, LangGraph |
| [09 — Development Roadmap](docs/09-development-roadmap.md) | Phased build plan with task checklists |
| [10 — Services Reference](docs/10-services-reference.md) | Every service: role, ownership, ports, dependencies |

---

## Development Commands

```bash
make dev        # Start full platform locally
make infra      # Start infrastructure only (DBs + Kafka)
make proto      # Regenerate gRPC stubs from .proto files
make init       # Initialize Kafka topics, DB schemas, Neo4j constraints
make test       # Run all service tests
make lint       # Lint all services
make logs       # Tail logs from all services
```

---

## Observability

The platform ships with a full observability stack:

- **Jaeger** — distributed traces (every PR review is one trace, end-to-end)
- **Prometheus** — metrics from every service
- **Grafana** — dashboards for review latency, LLM cost, Kafka consumer lag
- **Loki** — structured log aggregation

Every Kafka event carries a `traceContext` field so traces span across service boundaries seamlessly.

---

## MVP Scope

The MVP focuses on **GitHub Pull Request Review** for **Python and TypeScript** repositories.

**In scope:**
- GitHub App integration (webhooks + review publishing)
- Repository indexing (AST, dependency graph, knowledge graph, embeddings)
- PR Triage Router (cost optimization)
- Security, Architecture, and Testing AI agents
- Evidence-backed findings with severity scoring
- Human feedback capture
- Web dashboard

**Out of scope for MVP:**
- IDE plugin, chat interface, autonomous coding
- Slack, Jira, Sentry integrations
- Languages other than Python and TypeScript
- CI/CD intelligence, deployment advisor

---

## Roadmap

| Version | Focus |
|---|---|
| **v1.0 — MVP** | GitHub PR Review (Python + TypeScript) |
| **v2.0** | Incident analysis, deployment advisor, Slack integration |
| **v3.0** | Engineering analytics dashboard, multi-language support |
| **v4.0** | Full Engineering Intelligence Platform |

---

## Contributing

This project is currently in the MVP planning and development phase.

If you'd like to contribute:
1. Read the [architecture documentation](./docs/) first
2. Check the [development roadmap](./docs/09-development-roadmap.md) to understand what's being built
3. Open an issue to discuss your proposed change before writing code
4. Follow the service-specific `README.md` for local development setup

---

## Author

**Rishank Sharma**

Built as a learning project to explore microservice architecture, event-driven systems, distributed tracing, and multi-agent AI systems.

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
