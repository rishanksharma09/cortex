# 04-end-to-end-workflow.md

# End-to-End Workflow

> Version: MVP 1.0

---

# Purpose

This document describes the complete lifecycle of a repository from onboarding to AI review and knowledge updates.

The workflow is intentionally event-driven to ensure scalability, resiliency, and loose coupling between services.

---

# Workflow Overview

```text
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
Review Workflow
        │
        ▼
AI Review Published
        │
        ▼
Developer Feedback
        │
        ▼
PR Closed / Merged
        │
        ▼
Knowledge Updated
```

---

# Workflow 1 — Repository Onboarding

## Step 1

User logs into the platform using GitHub OAuth.

Output

* Organization
* User
* Access Token

---

## Step 2

User installs the GitHub App.

GitHub grants

* Repository access
* Webhook permissions

---

## Step 3

User selects repositories.

Selected repositories enter

Status

Pending

---

# Workflow 2 — Repository Indexing

Triggered by

Repository Connected

---

## Indexing Service

1. Clone repository
2. Checkout default branch
3. Parse source code
4. Build AST metadata
5. Build dependency graph
6. Build call graph
7. Read documentation
8. Generate embeddings
9. Build Knowledge Graph
10. Store metadata

Repository Status

Ready

---

# Workflow 3 — Pull Request Opened

GitHub emits

PR Opened

↓

GitHub Webhook Service

↓

Workflow Service

↓

Create Review Job

↓

Publish

PR_CREATED

to Kafka

---

# Workflow 4 — Context Preparation

Context Service consumes

PR_CREATED

Responsibilities

* Fetch PR diff
* Fetch changed files
* Clone latest commit
* Read indexed metadata
* Read git history
* Ask Memory Service
* Build Review Context

Output

ReviewContext

---

# Workflow 5 — Engineering Memory Retrieval

Memory Service retrieves

* Coding standards
* ADRs
* Similar merged PRs
* Historical incidents
* Documentation
* API references

Output

Memory Bundle

---

# Workflow 6 — Tool Execution

Tool Service executes

* Semgrep
* Secret Scanner
* Dependency Scanner
* Linter
* Test Coverage

Output

Tool Results

---

# Workflow 7 — AI Review

Agent Orchestrator receives

* Review Context
* Memory Bundle
* Tool Results

Executes

Security Agent

Architecture Agent

Testing Agent

Parallel execution.

Each agent returns Findings.

---

# Workflow 8 — Consensus

Consensus Service

* merges findings
* removes duplicates
* ranks severity
* generates review summary
* assigns confidence score

Output

Final Review Report

---

# Workflow 9 — Publish Review

GitHub Review Service

Publishes

* Inline comments
* Summary
* Risk score
* Suggested improvements

Back to GitHub.

---

# Workflow 10 — Developer Feedback

Developer may

* Accept suggestion
* Reject suggestion
* Modify suggestion
* Ignore suggestion

Feedback stored for future evaluation.

---

# Workflow 11 — Pull Request Closed

If Closed without Merge

Update

* Review history
* Feedback history

Do NOT modify repository knowledge.

---

# Workflow 12 — Pull Request Merged

Publish

PR_MERGED

Indexing Service performs incremental indexing.

Updates

* Metadata
* Knowledge Graph
* Embeddings
* Engineering Memory

Repository returns to Ready state.

---

# Failure Handling

Webhook Failure

Retry from GitHub.

---

Indexing Failure

Retry job from Workflow Service.

---

Agent Failure

Retry individual agent.

Continue if other agents succeed.

---

Consensus Failure

Mark Review Job Failed.

Allow manual retry.

---

# Design Decisions

* Long-running work is asynchronous.
* Repository indexing is separate from review execution.
* Context collection is deterministic.
* AI only performs reasoning.
* Repository knowledge changes only after merged Pull Requests.
