# 07-communication-contracts.md

# Communication Contracts

> Version: MVP v1.0

---

# Purpose

This document defines how services communicate inside the Engineering Intelligence Platform.

The platform intentionally supports multiple communication mechanisms because different interactions have different requirements.

The communication mechanisms are:

- REST APIs
- gRPC
- Kafka
- GitHub Webhooks

Each communication type serves a different purpose.

---

# Communication Principles

## 1. Use REST for External Clients

Only the frontend communicates using REST.

```
Frontend
      │
 REST API
      │
API Gateway
```

REST is never used for service-to-service communication.

---

## 2. Use gRPC for Internal Synchronous Calls

When one service immediately needs a response from another service, use gRPC.

Example

```
Workflow Service

↓

Context Service
```

The Workflow Service cannot continue until the Context Service returns the Review Context.

---

## 3. Use Kafka for Asynchronous Events

Kafka is used whenever something **happened**.

Examples

- Pull Request Created
- Repository Indexed
- Review Completed

Kafka is never used to ask questions.

---

## 4. Services Never Access Another Service's Database

Every service owns its data.

Correct

```
Workflow

↓

gRPC

↓

Memory Service

↓

Neo4j
```

Wrong

```
Workflow

↓

Neo4j
```

---

# Communication Matrix

| From | To | Protocol |
|------|----|----------|
| Frontend | API Gateway | REST |
| API Gateway | GitHub Service | gRPC |
| API Gateway | Workflow Service | gRPC |
| Workflow Service | Kafka | Publish |
| GitHub Service | Kafka | Publish |
| Kafka | Context Service | Consume |
| Context Service | Memory Service | gRPC |
| Context Service | Tool Service | gRPC |
| Context Service | AI Review Service | gRPC |
| AI Review Service | Memory Service | gRPC |
| AI Review Service | Tool Service | gRPC |
| AI Review Service | Agent Runtime | Internal |
| GitHub Service | GitHub API | REST |

---

# REST APIs

REST exists only between the frontend and API Gateway.

Base URL

```
/api/v1
```

---

## Authentication

POST

```
/auth/github/login
```

Redirects user to GitHub OAuth.

---

GET

```
/auth/github/callback
```

Processes GitHub OAuth callback.

---

GET

```
/auth/me
```

Returns authenticated user.

---

POST

```
/auth/logout
```

Destroys session.

---

# Repository APIs

GET

```
/repositories
```

Returns all repositories.

---

POST

```
/repositories/connect
```

Connect repository.

---

GET

```
/repositories/:id
```

Repository details.

---

POST

```
/repositories/:id/reindex
```

Triggers repository indexing.

---

# Review APIs

GET

```
/reviews
```

Returns Review Jobs.

---

GET

```
/reviews/:id
```

Returns Review Details.

---

POST

```
/reviews/:id/retry
```

Retries failed review.

---

# Health APIs

GET

```
/health
```

Returns platform status.

---

GET

```
/metrics
```

Prometheus metrics.

---

# gRPC Services

Internal communication only.

---

## Workflow Service

Methods

```
CreateReviewJob()

UpdateReviewStatus()

GetReviewJob()
```

---

## Context Service

Methods

```
BuildReviewContext()

GetRepositoryMetadata()

GetGitHistory()
```

Returns

```
ReviewContext
```

---

## Memory Service

Methods

```
RetrieveMemory()

RetrieveDocuments()

RetrieveGraphContext()

RetrieveSimilarPRs()
```

Returns

```
MemoryBundle
```

---

## Tool Service

Methods

```
RunSemgrep()

RunSecretScan()

RunDependencyScan()

RunCoverage()

RunLint()
```

Returns

```
ToolResults
```

---

## AI Review Service

Methods

```
ReviewPullRequest()

RunConsensus()

GenerateReviewSummary()
```

Returns

```
FinalReview
```

---

# Common DTOs

---

## Repository

```json
{
  "repositoryId":"",
  "name":"",
  "language":"",
  "defaultBranch":""
}
```

---

## ReviewContext

```json
{
  "reviewJobId":"",
  "repositoryId":"",
  "changedFiles":[],
  "gitDiff":"",
  "dependencies":[],
  "gitHistory":[],
  "metadata":{}
}
```

---

## MemoryBundle

```json
{
  "documents":[],
  "similarPullRequests":[],
  "architectureDecisions":[],
  "codingStandards":[],
  "incidents":[]
}
```

---

## ToolResults

```json
{
  "semgrep":[],
  "dependencyScan":[],
  "coverage":{},
  "lint":{}
}
```

---

## ReviewFinding

```json
{
  "severity":"HIGH",
  "confidence":0.92,
  "recommendation":"",
  "evidence":[]
}
```

---

## FinalReview

```json
{
  "summary":"",
  "riskScore":82,
  "findings":[],
  "confidence":0.91
}
```

---

# GitHub Webhooks

GitHub sends events to

```
POST

/webhooks/github
```

Supported events

- Pull Request Opened
- Pull Request Updated
- Pull Request Closed
- Pull Request Merged
- Push
- Installation Created

Webhook signatures are verified before processing.

---

# Authentication

External

GitHub OAuth

Internal

gRPC service authentication using JWT or mTLS (future).

---

# Timeouts

REST

30 seconds

---

gRPC

5 seconds

---

AI Review

10 minutes

---

Repository Indexing

No timeout.

Runs asynchronously.

---

# Idempotency

Every Review Job contains

```
reviewJobId
```

Repeated events for the same Review Job should never create duplicate reviews.

Consumers must be idempotent.

---

# Error Codes

REST

| Code | Meaning |
|------|---------|
|200|Success|
|201|Created|
|400|Bad Request|
|401|Unauthorized|
|403|Forbidden|
|404|Not Found|
|409|Conflict|
|429|Rate Limited|
|500|Internal Error|

---

gRPC

- OK
- INVALID_ARGUMENT
- NOT_FOUND
- DEADLINE_EXCEEDED
- INTERNAL
- UNAVAILABLE

---

# Versioning

REST

```
/api/v1
```

gRPC

Proto versioning.

Kafka

Event version field.

---

# Design Decisions

Why REST?

Simple frontend integration.

---

Why gRPC?

Fast binary communication between services.

---

Why Kafka?

Reliable asynchronous event processing.

---

Why not GraphQL?

The frontend requirements are simple.

The platform is service-oriented rather than client-query-oriented.

---

# Future Improvements

- Streaming review progress using Server-Sent Events or WebSockets.
- mTLS for internal gRPC communication.
- API Gateway request caching.
- Distributed rate limiting.
- Public API for third-party integrations.

---

# Guiding Principle

Every communication mechanism has a clearly defined purpose.

- REST → User interactions.
- gRPC → Service-to-service requests.
- Kafka → Events.
- GitHub Webhooks → External triggers.

Keeping these responsibilities separate makes the platform easier to scale, test, and evolve.