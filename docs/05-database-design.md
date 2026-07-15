# 05-database-design.md

# Database Design

> Version: MVP 1.0

---

# Purpose

Define the storage strategy for all platform components.

Different databases serve different access patterns. No single datastore is forced to do everything.

---

# Storage Overview

| Database | Owner Service | Purpose |
|---|---|---|
| PostgreSQL (Auth DB) | Auth Service | Users, Organizations |
| PostgreSQL (GitHub DB) | GitHub Service | Pull Requests, Issues |
| PostgreSQL (Workflow DB) | Workflow Service | Review Jobs, Local Repositories Cache |
| PostgreSQL (Indexing DB) | Indexing Service | Indexing metadata, Local Repositories State |
| PostgreSQL (AI DB) | AI Review Service | Agent Executions, Findings, Feedback |
| Redis | Context Service | Context bundle cache, barrier state, rate limits, session cache |
| Neo4j | Indexing Service (write) / Context Service (read) | Engineering relationships and graph queries |
| Qdrant | Indexing Service (write) / Context Service (read) | Semantic vector retrieval |

**Rule:** GitHub is the source of truth for all repository state. The platform mirrors, never replaces.

---

# PostgreSQL

Stores all transactional, relational platform data.

---

## organizations

| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| name | VARCHAR | Organization name |
| github_installation_id | BIGINT | GitHub App installation |
| created_at | TIMESTAMPTZ | |

**Indexes:** `github_installation_id`

---

## users

| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| organization_id | UUID | FK → organizations |
| github_id | BIGINT | GitHub user ID |
| email | VARCHAR | |
| role | ENUM | ADMIN, MAINTAINER, DEVELOPER, VIEWER |
| created_at | TIMESTAMPTZ | |

**Indexes:** `organization_id`, `github_id`

---

## repositories (Workflow Service DB)

Stores a local cache of repositories to quickly answer frontend queries and route jobs.

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | Primary key (GitHub repo ID) |
| full_name | VARCHAR | Repo name |
| installation_id | BIGINT | GitHub App Installation ID |
| indexing_status | ENUM | PENDING, COMPLETED, FAILED |

**Indexes:** `installation_id`, `indexing_status`

---

## repositories (Indexing Service DB)

Stores heavy technical metadata regarding the actual graph and vector indexing process.

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | Primary key (GitHub repo ID) |
| last_indexed_sha | VARCHAR | Last HEAD SHA successfully indexed |
| indexing_status | ENUM | PENDING, INDEXING, COMPLETED, FAILED |
| last_indexed_at | TIMESTAMPTZ | |
| created_at | TIMESTAMPTZ | |

**Indexes:** `indexing_status`

---

## pull_requests

| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| repository_id | UUID | FK → repositories |
| github_number | INTEGER | PR number on GitHub |
| title | VARCHAR | |
| author | VARCHAR | GitHub username |
| base_branch | VARCHAR | |
| head_branch | VARCHAR | |
| head_sha | VARCHAR | Latest commit SHA |
| status | ENUM | OPEN, CLOSED, MERGED |
| opened_at | TIMESTAMPTZ | |
| closed_at | TIMESTAMPTZ | |

**Indexes:** `repository_id`, `github_number`, `status`

---

## review_jobs

| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| pull_request_id | UUID | FK → pull_requests |
| status | ENUM | CREATED, RUNNING, COMPLETED, FAILED |
| risk_score | INTEGER | 0–100 (null until completed) |
| summary | TEXT | Final review summary |
| agents_run | JSONB | List of agents that ran |
| started_at | TIMESTAMPTZ | |
| completed_at | TIMESTAMPTZ | |
| created_at | TIMESTAMPTZ | |

**Indexes:** `pull_request_id`, `status`, `created_at`

---

## agent_executions

| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| review_job_id | UUID | FK → review_jobs |
| agent_type | ENUM | SECURITY, ARCHITECTURE, TESTING, CONSENSUS |
| model | VARCHAR | e.g., "gemini-2.0-flash" |
| provider | VARCHAR | e.g., "google" |
| tokens_input | INTEGER | |
| tokens_output | INTEGER | |
| latency_ms | INTEGER | |
| status | ENUM | SUCCESS, FAILED, SKIPPED |
| created_at | TIMESTAMPTZ | |

**Indexes:** `review_job_id`

---

## findings

| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| review_job_id | UUID | FK → review_jobs |
| agent_type | ENUM | SECURITY, ARCHITECTURE, TESTING |
| severity | ENUM | CRITICAL, HIGH, MEDIUM, LOW, INFO |
| confidence | FLOAT | 0.0 – 1.0 |
| file | VARCHAR | Relative file path |
| line | INTEGER | Line number (nullable) |
| recommendation | TEXT | |
| evidence | JSONB | Array of evidence objects |
| created_at | TIMESTAMPTZ | |

**Indexes:** `review_job_id`, `severity`, `agent_type`

---

## feedback

| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| finding_id | UUID | FK → findings |
| user_id | UUID | FK → users |
| action | ENUM | ACCEPTED, REJECTED, MODIFIED, IGNORED |
| comment | TEXT | Optional developer note |
| created_at | TIMESTAMPTZ | |

**Indexes:** `finding_id`, `user_id`

---

# Redis

Used only for temporary, short-lived data. **Never the source of truth.**

| Key Pattern | Owner | TTL | Purpose |
|---|---|---|---|
| `bundle:{reviewJobId}:context` | Context Service | 30 min | Phase 1 result (context) |
| `bundle:{reviewJobId}:memory` | Context Service | 30 min | Phase 2 result (memory) |
| `bundle:{reviewJobId}:full` | Context Service | 30 min | Assembled ContextBundle |
| `tools:{reviewJobId}` | Tool Service | 30 min | ToolResults |
| `event:seen:{eventId}` | All services | 24 hrs | Idempotency deduplication key |
| `rate:{orgId}:{endpoint}` | API Gateway | 1 min | Rate limiting counter |
| `session:{userId}` | Auth Service | 8 hrs | Session data |

---

# Neo4j

Stores engineering relationships. Written exclusively by Indexing Service. Read by Context Service.

---

## Node Types

| Node | Properties |
|---|---|
| `Repository` | repositoryId, name, language |
| `Service` | serviceId, name, repositoryId |
| `File` | path, language, repositoryId |
| `Class` | name, filePath |
| `Function` | name, filePath, line |
| `API` | path, method, serviceId |
| `Event` | name, topic |
| `Developer` | githubUsername |
| `ADR` | title, decision, status |
| `Incident` | title, severity, rootCause |

---

## Relationship Types

| Relationship | From | To |
|---|---|---|
| `CONTAINS` | Repository | Service |
| `CONTAINS` | Service | File |
| `CONTAINS` | File | Class |
| `CONTAINS` | Class | Function |
| `CALLS` | Service | Service |
| `CALLS` | Function | Function |
| `EXPOSES` | Service | API |
| `PUBLISHES` | Service | Event |
| `CONSUMES` | Service | Event |
| `OWNS` | Developer | Service |
| `AFFECTED` | Incident | Service |
| `RELATED_TO` | ADR | Service |
| `IMPORTS` | File | File |

---

## Node Properties for Freshness

Every node and edge includes:

| Property | Type | Purpose |
|---|---|---|
| `lastVerifiedAt` | datetime | When this node was last confirmed current |
| `lastIndexedSha` | string | The Git SHA when this node was built |

Context Service filters stale nodes (> 30 days old) from graph queries.

---

## Key Cypher Queries

**Find services affected by changed files:**
```cypher
MATCH (f:File)-[:CONTAINS]->(fn:Function)
WHERE f.path IN $changedFiles
  AND f.repositoryId = $repositoryId
MATCH (s:Service)-[:CONTAINS]->(f)
RETURN DISTINCT s
```

**Find services that call the affected service:**
```cypher
MATCH (caller:Service)-[:CALLS]->(affected:Service {serviceId: $serviceId})
RETURN caller
```

**Find ADRs related to affected services:**
```cypher
MATCH (adr:ADR)-[:RELATED_TO]->(s:Service)
WHERE s.serviceId IN $affectedServiceIds
RETURN adr
```

---

# Qdrant

Stores vector embeddings for semantic search. Written by Indexing Service. Read by Context Service.

---

## Collections

| Collection | Content | Embedding Model |
|---|---|---|
| `repository_documents` | READMEs, ADRs, wikis, coding standards, API docs | text-embedding-004 (Google) |
| `pull_request_summaries` | Summaries of merged PRs | text-embedding-004 |
| `incident_summaries` | Historical incident reports | text-embedding-004 |

---

## Payload Fields (Metadata per Vector)

```json
{
  "repositoryId": "uuid",
  "documentType": "ADR | README | CODING_STANDARD | PR_SUMMARY | INCIDENT",
  "source": "docs/adr/001-use-kafka.md",
  "title": "Use Kafka for async communication",
  "version": 1,
  "createdAt": "ISO8601",
  "lastIndexedSha": "abc123"
}
```

---

## Key Queries

**Find similar past PRs:**
```python
qdrant.search(
    collection_name="pull_request_summaries",
    query_vector=embed(pr_title + pr_description),
    query_filter=Filter(must=[FieldCondition(key="repositoryId", match=MatchValue(value=repo_id))]),
    limit=5
)
```

**Find relevant ADRs:**
```python
qdrant.search(
    collection_name="repository_documents",
    query_vector=embed(git_diff_summary),
    query_filter=Filter(must=[
        FieldCondition(key="repositoryId", match=MatchValue(value=repo_id)),
        FieldCondition(key="documentType", match=MatchValue(value="ADR"))
    ]),
    limit=3
)
```

---

# Design Principles

1. PostgreSQL stores all business-critical, transactional data.
2. Neo4j stores structural relationships that are hard to query relationally.
3. Qdrant stores semantic knowledge for similarity search.
4. Redis stores only ephemeral, temporary data with TTLs.
5. GitHub is the source of truth for all repository state.
6. Only the Indexing Service writes to Neo4j and Qdrant.
7. Context Service reads from Neo4j and Qdrant — never writes.
8. All Neo4j nodes carry freshness timestamps for staleness filtering.
