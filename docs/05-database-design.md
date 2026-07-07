# 05-database-design.md

# Database Design

> Version: MVP 1.0

---

# Purpose

Define the storage strategy for all platform components.

Different databases are used according to access patterns rather than forcing everything into a single datastore.

---

# Storage Overview

| Database   | Purpose                   |
| ---------- | ------------------------- |
| PostgreSQL | Platform metadata         |
| Redis      | Cache & temporary state   |
| Neo4j      | Engineering relationships |
| Qdrant     | Semantic retrieval        |

---

# PostgreSQL

Stores transactional platform data.

---

## Organizations

Fields

* id
* name
* githubInstallationId
* createdAt

---

## Users

Fields

* id
* organizationId
* githubId
* email
* role

---

## Repositories

Fields

* id
* organizationId
* githubRepositoryId
* defaultBranch
* indexingStatus

---

## Pull Requests

Fields

* id
* repositoryId
* githubNumber
* title
* author
* status

---

## Review Jobs

Fields

* id
* pullRequestId
* status
* startedAt
* completedAt

---

## Agent Executions

Fields

* id
* reviewJobId
* agent
* model
* latency
* tokens
* status

---

## Findings

Fields

* id
* reviewJobId
* severity
* confidence
* recommendation
* evidence
* agent

---

## Feedback

Fields

* id
* findingId
* action

Actions

* Accepted
* Rejected
* Modified
* Ignored

---

# Redis

Used only for temporary information.

Examples

* Cached Review Context
* Cached GitHub API responses
* Session data
* Rate limits
* Active workflows

Redis should never be considered the source of truth.

---

# Neo4j

Stores engineering relationships.

Examples

Repository

↓

contains

↓

Service

↓

calls

↓

Service

---

Service

↓

publishes

↓

Event

↓

consumed_by

↓

Service

---

Developer

↓

owns

↓

Repository

---

Incident

↓

affected

↓

Service

---

ADR

↓

related_to

↓

Service

---

# Qdrant

Stores embeddings for

* README
* ADRs
* Documentation
* Coding Standards
* API Docs
* Past merged PR summaries
* Incident summaries

Metadata includes

* repositoryId
* documentType
* source
* version

---

# Indexing Strategy

PostgreSQL

Index

* repositoryId
* reviewJobId
* pullRequestId

---

Neo4j

Index

* Service
* File
* Repository

---

Qdrant

Filter by

* repository
* document type
* version

---

Redis

TTL

5–30 minutes depending on cache type.

---

# Design Principles

* PostgreSQL stores business data.
* Neo4j stores relationships.
* Qdrant stores semantic knowledge.
* Redis stores temporary data.
* GitHub remains the source of truth for repository state.
