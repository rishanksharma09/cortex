# 01-domain-model.md

# Domain Model

> Version: 1.0 (MVP)

---

# Purpose

This document defines the core business entities of the Engineering Intelligence Platform.

Every microservice, API, database schema, Kafka event and AI workflow revolves around these entities.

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

### Attributes

* organizationId
* name
* githubInstallationId
* createdAt

### Relationships

Organization

* owns many Repositories
* owns many Users

---

## User

Represents a platform user.

### Attributes

* userId
* githubId
* email
* role
* organizationId

Roles

* Admin
* Maintainer
* Developer
* Viewer

---

## Repository

Represents a connected GitHub repository.

### Attributes

* repositoryId
* githubRepositoryId
* name
* defaultBranch
* language
* indexingStatus

States

* Pending
* Indexing
* Ready
* Failed

Relationships

Repository

* contains Pull Requests
* contains Code Entities
* contains Architecture Documents
* contains Knowledge Documents

---

## Pull Request

Represents a GitHub Pull Request.

### Attributes

* pullRequestId
* repositoryId
* githubNumber
* title
* author
* baseBranch
* headBranch
* status

Status

* Open
* Closed
* Merged

---

## Review Job

Every PR creates exactly one Review Job.

### Attributes

* reviewJobId
* pullRequestId
* status
* startedAt
* completedAt

Status

* Created
* Running
* Waiting
* Completed
* Failed

---

## Agent Execution

Represents one AI agent execution.

### Attributes

* executionId
* reviewJobId
* agentType
* model
* tokens
* latency
* status

Relationships

Review Job

↓

contains many

↓

Agent Executions

---

## Finding

A Finding is a recommendation produced by an AI agent.

Examples

* Security Issue
* Architecture Violation
* Missing Tests

Attributes

* findingId
* severity
* confidence
* evidence
* recommendation
* agent

Severity

* Critical
* High
* Medium
* Low
* Informational

---

## Human Feedback

Represents developer feedback on AI output.

States

* Accepted
* Rejected
* Modified
* Ignored

This entity allows the platform to improve over time.

---

## Knowledge Document

Represents any document that contributes to engineering knowledge.

Examples

* README
* ADR
* Wiki
* API Documentation
* Coding Standards

Stored in the Vector Database.

---

## Code Entity

Represents source code components.

Examples

* Package
* Module
* Class
* Interface
* Method
* Function

Stored as metadata.

---

## Service

Represents a logical service inside the repository.

Examples

* Payment Service
* Auth Service
* Notification Service

Relationships

Service

* calls other Services
* exposes APIs
* publishes Events
* consumes Events

Stored in Neo4j.

---

## Incident

Represents historical production incidents.

Contains

* title
* root cause
* affected services
* resolution

Future versions will integrate with incident management systems.

---

## Architecture Decision (ADR)

Represents engineering decisions.

Contains

* decision
* rationale
* alternatives
* related services

Stored as searchable engineering knowledge.

---

# Aggregate Relationships

Organization

↓

Repositories

↓

Pull Requests

↓

Review Jobs

↓

Agent Executions

↓

Findings

↓

Developer Feedback

---

# Knowledge Layer

Repository

↓

Code Entities

↓

Knowledge Documents

↓

Knowledge Graph

↓

Vector Database

↓

Context Service

↓

AI Agents

---

# Domain Rules

1. Every Pull Request creates exactly one Review Job.

2. Every Review Job contains one or more Agent Executions.

3. Every Agent Execution produces zero or more Findings.

4. Findings are merged by the Consensus Service.

5. Human Feedback is stored independently from Findings.

6. Only merged Pull Requests modify repository knowledge.

7. Closed or rejected Pull Requests only update review history.

---

# Future Entities

These are intentionally excluded from the MVP.

* Deployment
* Build
* Release
* Jira Ticket
* Slack Conversation
* Kubernetes Cluster
* Production Metrics
* Alert
* Runbook
* Cost Analytics

These will become first-class entities in future versions.
