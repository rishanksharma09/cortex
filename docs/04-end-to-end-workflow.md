# 04-end-to-end-workflow.md

# End-to-End Workflow

> Version: MVP 1.0

---

# Purpose

This document describes the complete lifecycle of a repository — from onboarding to AI review and knowledge updates.

The workflow is intentionally event-driven to ensure scalability, resiliency, and loose coupling between services.

---

# Workflow Overview

```
Repository Connected
        │
        ▼
Repository Indexed
        │
        ▼
Repository Ready
        │
        ▼
Developer Opens PR
        │
        ▼
Review Job Created
        │
        ▼
Context + Memory Bundle Built
        │
        ▼
Static Analysis Run
        │
        ▼
AI Agents Execute
        │
        ▼
Consensus Report Generated
        │
        ▼
Review Published to GitHub
        │
        ▼
Developer Feedback
        │
        ▼
PR Merged → Knowledge Updated
```

---

# Workflow 1 — Repository Onboarding

## Step 1: GitHub OAuth Login

User logs into the platform using GitHub OAuth.

**Auth Service** processes the OAuth callback and issues a JWT.

Output: Organization, User, Access Token stored in PostgreSQL.

---

## Step 2: GitHub App Installation

User installs the GitHub App.

**GitHub Service** receives the `installation.created` webhook from GitHub.

Grants: Repository access, Webhook permissions.

---

## Step 3: Repository Selection

User selects repositories via the dashboard (Frontend → API Gateway → Workflow Service).

Selected repositories enter status: `PENDING`.

**GitHub Service** publishes: `engineering.repository.connected`

---

# Workflow 2 — Repository Indexing

**Triggered by:** `engineering.repository.connected`

**Handled by:** Indexing Service

```
Steps:
1. Clone repository from GitHub
2. Checkout default branch
3. Parse source code using tree-sitter (Python + TypeScript)
4. Build AST metadata
5. Build dependency graph
6. Build call graph (Python + TypeScript only)
7. Read documentation files (README, ADRs, wikis)
8. Generate embeddings for all documents
9. Write embeddings → Qdrant
10. Build Knowledge Graph → Neo4j
11. Store last indexed SHA in PostgreSQL
12. Publish: engineering.repository.indexed
```

Repository status transitions: `PENDING` → `INDEXING` → `READY` (or `FAILED`)

---

# Workflow 3 — Pull Request Opened

```
Developer opens PR on GitHub
        │
        ▼
GitHub emits webhook: pull_request.opened
        │
        ▼
GitHub Service
  - Validates webhook signature (HMAC-SHA256)
  - Publishes: engineering.pr.opened (internal Kafka topic)
        │
        ▼
Workflow Service
  - Consumes: engineering.pr.opened
  - Creates ReviewJob in PostgreSQL (status: CREATED)
  - Publishes: engineering.review.created
```

---

# Workflow 4 — Context & Memory Bundle (Context Service)

**Triggered by:** `engineering.review.created`

**Handled by:** Context Service (3 phases internally)

```
Phase 1 — Context Collection (deterministic)
  - Fetch PR diff from GitHub API
  - Fetch PR description and linked issues (e.g., 'Fixes #45') via GitHub API
  - Fetch list of changed files
  - Clone/checkout latest commit
  - Read indexed code metadata from PostgreSQL
  - Read git history (last 20 commits)
  - Store partial result in Redis: bundle:{reviewJobId}:context

Phase 2 — Memory Retrieval (deterministic)
  - Vector search in Qdrant for similar docs (ADRs, coding standards, similar PRs)
  - Graph query in Neo4j for affected services and their relationships
  - Store partial result in Redis: bundle:{reviewJobId}:memory

Phase 3 — Bundle Aggregation (barrier pattern)
  - Both Phase 1 and Phase 2 run in parallel async tasks
  - When both Redis keys exist → assemble ContextBundle
  - Publish: engineering.context.bundle.ready
  - Redis TTL on bundle keys: 30 minutes
```

Output: `ContextBundle` (ReviewContext + MemoryBundle combined)

---

# Workflow 5 — Tool Execution (Tool Service)

**Triggered by:** `engineering.context.bundle.ready`

**Handled by:** Tool Service

```
Tool Service:
  1. Reads ContextBundle reference from event
  2. Fetches changed files list from Redis bundle
  3. Executes tools in parallel (isolated Docker sidecar):
     - Semgrep (static analysis)
     - Secret Scanner (truffleHog / gitleaks)
     - Dependency Scanner (safety / npm audit)
     - Linter (ruff / eslint)
     - Test Coverage diff
  4. Stores ToolResults in Redis: tools:{reviewJobId}
  5. Publishes: engineering.tools.completed
```

Output: `ToolResults`

---

# Workflow 6 — AI Review (AI Review Service)

**Triggered by:** `engineering.tools.completed`

**Handled by:** AI Review Service

```
Step 1 — PR Triage Router (100% deterministic, zero LLM cost)
  Reads: changed file types, diff size, keywords
  Decides which agents to run:
    - Docs-only PR → Skip Architecture and Testing agents
    - Config-only PR → Skip Testing agent
    - All source code changed → Run all 3 agents

Step 2 — Agent Orchestration (parallel execution)
  Agents run simultaneously with full ContextBundle + ToolResults:
    - Security Agent: vulnerabilities, secrets, dep risks, auth issues
    - Architecture Agent: layer violations, design consistency, best practices
    - Testing Agent: missing tests, coverage impact, test quality

Step 3 — Consensus Agent
  Inputs: all agent findings
  - Merges findings from all agents
  - Removes duplicates
  - Ranks by severity (CRITICAL > HIGH > MEDIUM > LOW > INFO)
  - Assigns confidence score (0.0 - 1.0)
  - Generates review summary

Step 4 — Publish
  Stores Findings in PostgreSQL
  Stores AgentExecutions metadata (tokens, latency, model) in PostgreSQL
  Publishes: engineering.review.completed
```

Output: `FinalReview` (summary + ranked findings + risk score)

---

# Workflow 7 — Review Published (GitHub Service)

**Triggered by:** `engineering.review.completed`

**Handled by:** GitHub Service

```
GitHub Service:
  1. Reads FinalReview from Postgres
  2. Posts inline comments for each finding (mapped to file + line)
  3. Posts PR summary comment with:
     - Overall risk score
     - Finding counts by severity
     - Evidence references
     - Suggested improvements
  4. Sets GitHub PR label (e.g., "risk:high")
  5. Publishes: engineering.review.published
```

---

# Workflow 8 — Notification (Notification Service)

**Triggered by:** `engineering.review.published`

**Handled by:** Notification Service

```
Sends notifications to:
  - PR author (email or GitHub notification)
  - Repository owner (if configured)
```

---

# Workflow 9 — Developer Feedback

Developer may:
- Accept suggestion
- Reject suggestion
- Modify suggestion
- Ignore suggestion

**GitHub Service** detects reaction events via GitHub webhooks.

Publishes: `engineering.feedback.received`

**AI Review Service** consumes this event and stores `HumanFeedback` in PostgreSQL.

Feedback is used for future evaluation and platform improvement.

---

# Workflow 10 — Pull Request Closed (Without Merge)

```
GitHub Service receives: pull_request.closed (merged: false)
  - Updates PullRequest status → CLOSED in PostgreSQL
  - Updates ReviewJob status → CLOSED in PostgreSQL
  - Does NOT trigger re-indexing
  - Does NOT modify Neo4j or Qdrant
```

Repository knowledge is unchanged.

---

# Workflow 11 — Pull Request Merged

```
GitHub Service receives: pull_request.closed (merged: true)
  - Updates PullRequest status → MERGED in PostgreSQL
  - Publishes: engineering.pr.merged

Indexing Service:
  - Consumes: engineering.pr.merged
  - Performs incremental re-index (only changed files)
  - Updates metadata in PostgreSQL (new SHA)
  - Updates Neo4j relationships
  - Updates Qdrant embeddings
  - Publishes: engineering.repository.indexed
```

Repository returns to `READY` state.

---

# Workflow 12 — Nightly Reconciliation (Indexing Service)

The Indexing Service includes a scheduled cron job that runs nightly:

```
1. For each READY repository:
   a. Fetch current HEAD SHA from GitHub API
   b. Compare with lastIndexedSha stored in PostgreSQL
   c. If different → trigger full re-index for that repository
   d. Update lastIndexedAt timestamp
```

This catches drift caused by force-pushes, direct commits to main, or branch deletions.

---

# Failure Handling

| Failure | Handling |
|---|---|
| GitHub Webhook not received | GitHub retries automatically |
| Indexing Service fails | Retries 3 times → DLT → Repository marked `FAILED` |
| Context Service fails | Retries 3 times → DLT → ReviewJob marked `FAILED` |
| Tool Service fails | Retries 3 times → DLT → Review continues without tool results (degraded mode) |
| One AI Agent fails | Remaining agents continue, consensus runs on available findings |
| All agents fail | ReviewJob marked `FAILED` → manual retry available |
| GitHub review publish fails | Retries 3 times → DLT → Notification sent to admin |

---

# Design Decisions

1. Long-running work is always asynchronous (Kafka).
2. Context Service manages both context and memory internally (no separate Memory Service).
3. Context and memory retrieval run in parallel inside Context Service.
4. The barrier pattern (Redis) ensures Context Service only emits one unified event.
5. Repository knowledge changes only after merged Pull Requests.
6. Nightly reconciliation catches drift that incremental updates miss.
7. Tool Service failure does not block AI review — agents run in degraded mode.
