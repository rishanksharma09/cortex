# 01-domain-model.md

# Domain Model

> Version: 1.0 (MVP)

---

# Purpose

This document defines the core business entities of the Cortex Engineering Intelligence Platform.

Every microservice, API, database schema, Kafka event, and AI workflow revolves around these entities.

The domain model is intentionally independent of implementation details.

---

# Core Philosophy

The platform does **not** revolve around AI.

It revolves around **engineering knowledge**.

AI is a consumer of this knowledge.

---

# Core Entities

## Organization

Represents a company using the platform.

**Attributes:**
- `organizationId`
- `name`
- `githubInstallationId`
- `createdAt`

**Relationships:**
- Owns many Repositories
- Owns many Users

**Owned by:** Auth Service

---

## User

Represents a platform user (developer, tech lead, admin).

**Attributes:**
- `userId`
- `githubId`
- `email`
- `role` — `ADMIN | MAINTAINER | DEVELOPER | VIEWER`
- `organizationId`

**Owned by:** Auth Service

---

## Repository

Represents a connected GitHub repository.

**Attributes:**
- `repositoryId`
- `githubRepositoryId`
- `name`
- `defaultBranch`
- `language`
- `indexingStatus` — `PENDING | INDEXING | READY | FAILED`
- `lastIndexedSha` — HEAD SHA of the last successful index
- `lastIndexedAt`

**Relationships:**
- Contains Pull Requests
- Contains Code Entities (in Neo4j)
- Contains Knowledge Documents (in Qdrant)

**Owned by:** Workflow Service (maintains local cache for routing), Indexing Service (maintains internal metadata)

---

## Pull Request

Represents a GitHub Pull Request.

**Attributes:**
- `pullRequestId`
- `repositoryId`
- `githubNumber`
- `title`
- `author` — GitHub username
- `baseBranch`
- `headBranch`
- `headSha`
- `status` — `OPEN | CLOSED | MERGED`

**Relationships:**
- Belongs to a Repository
- Creates exactly one Review Job when opened

**Owned by:** GitHub Service

---

## Review Job

The central entity of the review workflow. Every Pull Request creates exactly one Review Job.

**Attributes:**
- `reviewJobId`
- `pullRequestId`
- `status` — `CREATED | RUNNING | COMPLETED | FAILED`
- `riskScore` — 0–100 (null until completed)
- `summary` — final review summary text
- `agentsRun` — list of agents that executed
- `startedAt`
- `completedAt`

**Relationships:**
- Belongs to a Pull Request
- Contains many Agent Executions
- Contains many Findings

**Owned by:** Workflow Service

---

## Agent Execution

Represents one AI agent invocation for a Review Job.

Records observability data for cost tracking and performance monitoring.

**Attributes:**
- `executionId`
- `reviewJobId`
- `agentType` — `SECURITY | ARCHITECTURE | TESTING | CONSENSUS`
- `model` — e.g., `"gemini-2.0-flash"`
- `provider` — e.g., `"google"`
- `tokensInput`
- `tokensOutput`
- `latencyMs`
- `status` — `SUCCESS | FAILED | SKIPPED`

**Owned by:** AI Review Service

---

## Finding

A specific recommendation produced by an AI agent. Every Finding must include evidence.

**Attributes:**
- `findingId`
- `reviewJobId`
- `agentType` — which agent produced this finding
- `severity` — `CRITICAL | HIGH | MEDIUM | LOW | INFO`
- `confidence` — 0.0 to 1.0
- `file` — relative file path
- `line` — line number (nullable)
- `recommendation` — actionable text
- `evidence` — structured list of supporting evidence

**Evidence Types:**
- `SEMGREP_FINDING` — static analysis match
- `SECRET_FOUND` — detected credential
- `DEPENDENCY_CVE` — known vulnerability
- `SIMILAR_INCIDENT` — historical production incident
- `ADR_VIOLATION` — conflict with an Architecture Decision Record
- `CODING_STANDARD` — violation of team standard
- `GRAPH_RELATIONSHIP` — impact via knowledge graph

**Owned by:** AI Review Service

---

## Human Feedback

Represents a developer's response to an AI Finding.

**Attributes:**
- `feedbackId`
- `findingId`
- `userId`
- `action` — `ACCEPTED | REJECTED | MODIFIED | IGNORED`
- `comment` — optional developer note
- `createdAt`

This entity is the foundation of the platform's continuous learning loop.

**Owned by:** AI Review Service

---

## Knowledge Document

Represents any document that contributes to engineering knowledge. Stored as a vector embedding in Qdrant.

**Examples:**
- README.md
- Architecture Decision Records (ADRs)
- Wiki pages
- API documentation
- Coding standards documents

**Attributes:**
- `documentId`
- `repositoryId`
- `documentType` — `ADR | README | CODING_STANDARD | API_DOC | PR_SUMMARY | INCIDENT`
- `title`
- `source` — relative file path
- `content` — raw text
- `embedding` — vector (stored in Qdrant)
- `lastIndexedSha`

**Owned by:** Indexing Service (writes), Context Service (reads)

---

## Code Entity

Represents a source code component. Stored as a node in Neo4j.

**Examples:**
- Package / Module
- Class / Interface
- Function / Method

**Attributes:**
- `entityId`
- `repositoryId`
- `type` — `PACKAGE | MODULE | CLASS | FUNCTION | FILE`
- `name`
- `filePath`
- `language`
- `lastVerifiedAt` — freshness timestamp

**Owned by:** Indexing Service (writes), Context Service (reads)

---

## Service (Engineering Service)

Represents a logical service inside the repository (not a platform microservice).

**Examples:**
- Payment Service (a module inside the reviewed codebase)
- Auth Service (inside the customer's code)
- Notification Service (inside the customer's code)

**Attributes:**
- `serviceId`
- `repositoryId`
- `name`
- `owner` — GitHub username
- `lastVerifiedAt`

**Relationships:**
- Calls other Services
- Exposes APIs
- Publishes Events
- Consumes Events
- Affected by Incidents
- Related to ADRs

**Stored in:** Neo4j

**Owned by:** Indexing Service (writes), Context Service (reads)

---

## Architecture Decision (ADR)

Represents an engineering decision made by the team.

**Attributes:**
- `title`
- `decision`
- `rationale`
- `alternatives`
- `status` — `ACCEPTED | DEPRECATED | SUPERSEDED`
- `relatedServices` — list of affected services

**Stored in:** Qdrant (vector) + Neo4j (relationship node)

**Owned by:** Indexing Service

---

# Context Bundle

The `ContextBundle` is not a database entity — it is a transient data structure assembled by the Context Service and stored temporarily in Redis.

It contains everything the AI agents need to review a Pull Request:

```
ContextBundle
  ├── ReviewContext (deterministic)
  │     ├── changedFiles
  │     ├── gitDiff
  │     ├── gitHistory
  │     ├── codeMetadata
  │     └── dependencyGraph
  │
  └── MemoryBundle (retrieved)
        ├── similarPullRequests
        ├── architectureDecisions (ADRs)
        ├── codingStandards
        ├── graphContext (affected services, owners)
        └── relevantDocuments
```

---

# Aggregate Relationships

```
Organization
    │
    └── has many → Repositories
                        │
                        └── has many → Pull Requests
                                            │
                                            └── has one → Review Job
                                                              │
                                                              ├── has many → Agent Executions
                                                              │
                                                              └── has many → Findings
                                                                                │
                                                                                └── has many → Human Feedback
```

---

# Knowledge Layer Relationships

```
Repository
    │
    ├── contains → Code Entities (Neo4j nodes)
    ├── contains → Services (Neo4j nodes)
    └── contains → Knowledge Documents (Qdrant vectors)
                        │
                        ▼
                  Context Service
                        │
                        ▼
                   AI Agents (read-only consumers)
```

---

# Domain Rules

1. Every Pull Request creates **exactly one** Review Job.
2. Every Review Job contains **one or more** Agent Executions.
3. Every Agent Execution produces **zero or more** Findings.
4. Findings are merged and ranked by the Consensus Agent.
5. Human Feedback is stored independently from Findings.
6. **Only merged Pull Requests modify repository knowledge** (Neo4j + Qdrant).
7. Closed (unmerged) Pull Requests only update review history.
8. Repository knowledge is updated by the Indexing Service exclusively.
9. Context Service reads knowledge — it never writes to it.
10. Every Finding must include at least one piece of evidence.

---

# Future Entities

Intentionally excluded from the MVP:

- `Deployment` — future Deployment Advisor feature
- `Build` — CI/CD integration
- `Release` — version tracking
- `Incident` — Sentry/PagerDuty integration
- `JiraTicket` — Jira integration
- `SlackMessage` — Slack integration
- `ProductionMetric` — runtime performance data
- `Runbook` — operational documentation
