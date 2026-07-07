# 07-communication-contracts.md

# Communication Contracts

> Version: MVP v1.0

---

# Purpose

This document defines how services communicate inside the Cortex Engineering Platform.

The platform uses three communication mechanisms:

| Mechanism | Used For |
|---|---|
| REST | Frontend ↔ API Gateway only |
| gRPC | Fast synchronous service-to-service queries |
| Kafka | All asynchronous events and long-running workflows |

---

# Communication Principles

## 1. REST — External Boundary Only

Only the frontend communicates with the platform using REST.

```
Frontend (Next.js)
      │
  REST (HTTPS)
      │
  API Gateway
```

REST is **never** used for service-to-service communication.

---

## 2. gRPC — Fast Synchronous Queries Only

gRPC is used when a service needs an immediate response and the call is fast (sub-second database reads, token validation).

```
API Gateway  →  Auth Service.ValidateToken()
API Gateway  →  Workflow Service.GetReviewJob()
```

gRPC is **never** used for heavy work (indexing, context building, AI).

---

## 3. Kafka — All Async Work

Kafka is used for everything that happened (facts) and everything that takes more than a few milliseconds.

```
Workflow Service  →publish→  engineering.review.created
Context Service   →publish→  engineering.context.bundle.ready
Tool Service      →publish→  engineering.tools.completed
AI Review Service →publish→  engineering.review.completed
```

Kafka is **never** used to ask a question — only to announce facts.

---

## 4. Services Never Share Databases

Every service owns its own data. Cross-service data access goes through APIs only.

✅ Correct:
```
Workflow Service
    │
    │ gRPC: GetReviewContext()
    ▼
Context Service
    │
    ▼
Redis (owned by Context Service)
```

❌ Wrong:
```
Workflow Service
    │
    ▼
Redis (bypasses Context Service)
```

---

# Communication Matrix

| From | To | Protocol | Call / Topic |
|---|---|---|---|
| Frontend | API Gateway | REST | `/api/v1/*` |
| API Gateway | Auth Service | gRPC | `ValidateToken()` |
| API Gateway | Workflow Service | gRPC | `GetReviewJob()`, `ListReviewJobs()` |
| GitHub Service | Kafka | Publish | `engineering.repository.connected` |
| GitHub Service | Kafka | Publish | `engineering.pr.opened` |
| GitHub Service | Kafka | Publish | `engineering.pr.merged` |
| GitHub Service | Kafka | Publish | `engineering.review.published` |
| GitHub Service | Kafka | Publish | `engineering.feedback.received` |
| Workflow Service | Kafka | Publish | `engineering.review.created` |
| Context Service | Kafka | Consume | `engineering.review.created` |
| Context Service | Kafka | Publish | `engineering.context.bundle.ready` |
| Indexing Service | Kafka | Consume | `engineering.repository.connected` |
| Indexing Service | Kafka | Consume | `engineering.pr.merged` |
| Indexing Service | Kafka | Publish | `engineering.repository.indexed` |
| Tool Service | Kafka | Consume | `engineering.context.bundle.ready` |
| Tool Service | Kafka | Publish | `engineering.tools.completed` |
| AI Review Service | Kafka | Consume | `engineering.tools.completed` |
| AI Review Service | Kafka | Publish | `engineering.review.completed` |
| AI Review Service | Kafka | Consume | `engineering.feedback.received` |
| GitHub Service | Kafka | Consume | `engineering.review.completed` |
| Notification Service | Kafka | Consume | `engineering.review.published` |
| Notification Service | Kafka | Consume | `engineering.repository.indexed` |
| GitHub Service | GitHub API | REST | External API calls |

---

# REST API — API Gateway

Base URL: `/api/v1`

All requests must include a valid JWT in the `Authorization: Bearer <token>` header except the auth endpoints.

---

## Authentication Endpoints

**POST** `/auth/github/login`
> Redirects user to GitHub OAuth.

**GET** `/auth/github/callback`
> Processes GitHub OAuth callback. Returns JWT.

**GET** `/auth/me`
> Returns authenticated user profile.

**POST** `/auth/logout`
> Invalidates session.

---

## Repository Endpoints

**GET** `/repositories`
> Returns all repositories for the authenticated organization.

**POST** `/repositories/connect`
> Connects a GitHub repository to the platform.

**GET** `/repositories/:id`
> Returns repository details and indexing status.

**POST** `/repositories/:id/reindex`
> Manually triggers a full repository re-index.

---

## Review Endpoints

**GET** `/reviews`
> Returns all Review Jobs for the authenticated organization. Supports pagination.

**GET** `/reviews/:id`
> Returns full Review Job details including findings.

**POST** `/reviews/:id/retry`
> Retries a failed Review Job.

---

## Health Endpoints

**GET** `/health`
> Returns platform health status. Used by load balancers.

**GET** `/metrics`
> Returns Prometheus metrics.

---

# gRPC Services

Internal communication only. All gRPC services require a valid service-account JWT in the `authorization` metadata header.

---

## Auth Service

```protobuf
service AuthService {
  rpc ValidateToken(ValidateTokenRequest) returns (ValidateTokenResponse);
  rpc GetUser(GetUserRequest) returns (GetUserResponse);
}
```

Timeout: **3 seconds**

---

## Workflow Service

```protobuf
service WorkflowService {
  rpc CreateReviewJob(CreateReviewJobRequest) returns (CreateReviewJobResponse);
  rpc UpdateReviewStatus(UpdateReviewStatusRequest) returns (UpdateReviewStatusResponse);
  rpc GetReviewJob(GetReviewJobRequest) returns (GetReviewJobResponse);
  rpc ListReviewJobs(ListReviewJobsRequest) returns (ListReviewJobsResponse);
}
```

Timeout: **5 seconds**

---

# Common DTOs

## Repository
```json
{
  "repositoryId": "uuid",
  "organizationId": "uuid",
  "name": "my-repo",
  "language": "Python",
  "defaultBranch": "main",
  "indexingStatus": "READY | PENDING | INDEXING | FAILED",
  "lastIndexedAt": "ISO8601"
}
```

## ReviewJob
```json
{
  "reviewJobId": "uuid",
  "pullRequestId": "uuid",
  "repositoryId": "uuid",
  "status": "CREATED | RUNNING | COMPLETED | FAILED",
  "startedAt": "ISO8601",
  "completedAt": "ISO8601"
}
```

## ContextBundle
```json
{
  "reviewJobId": "uuid",
  "repositoryId": "uuid",
  "changedFiles": ["src/auth.py", "src/models.py"],
  "gitDiff": "...",
  "dependencies": [],
  "gitHistory": [],
  "metadata": {},
  "memoryBundle": {
    "documents": [],
    "similarPullRequests": [],
    "architectureDecisions": [],
    "codingStandards": [],
    "graphContext": {}
  }
}
```

## ToolResults
```json
{
  "reviewJobId": "uuid",
  "semgrep": [],
  "secretScan": [],
  "dependencyScan": [],
  "lint": {},
  "coverage": {}
}
```

## ReviewFinding
```json
{
  "findingId": "uuid",
  "reviewJobId": "uuid",
  "agentType": "SECURITY | ARCHITECTURE | TESTING",
  "severity": "CRITICAL | HIGH | MEDIUM | LOW | INFO",
  "confidence": 0.92,
  "file": "src/auth.py",
  "line": 42,
  "recommendation": "...",
  "evidence": []
}
```

## FinalReview
```json
{
  "reviewJobId": "uuid",
  "summary": "...",
  "riskScore": 74,
  "findings": [],
  "agentsRun": ["SECURITY", "ARCHITECTURE", "TESTING"],
  "confidence": 0.91,
  "totalTokensUsed": 12400
}
```

---

# GitHub Webhooks

GitHub sends events to the **GitHub Service**:

```
POST /webhooks/github
```

Supported events:

| Event | Action |
|---|---|
| `pull_request` | opened, synchronize, closed |
| `push` | direct push to main (for reconciliation) |
| `installation` | created, deleted |
| `pull_request_review_comment` | created (for feedback capture) |

All webhook payloads are verified using HMAC-SHA256 signature before processing.

---

# Inter-Service Authentication

## External (Frontend → API Gateway)

GitHub OAuth → JWT issued by Auth Service → sent as `Authorization: Bearer <token>` in every request.

## Internal (Service → Service gRPC)

Each service is issued a **service-account JWT** at startup (signed by Auth Service's private key).

Every gRPC client includes this token in metadata:
```
authorization: Bearer <service-account-jwt>
```

Every gRPC server validates:
1. Token is valid (not expired, correct signature)
2. Caller service is in the allowlist for this method

---

# Timeout Policy

| Call Type | Timeout |
|---|---|
| REST (frontend) | 30 seconds |
| gRPC — Auth Service | 3 seconds |
| gRPC — Workflow Service | 5 seconds |
| LLM call (per agent) | 120 seconds |
| Repository Indexing | No timeout (async) |
| Full Review Pipeline | No timeout (async) |

> All heavy work is asynchronous. Timeouts only apply to synchronous gRPC calls.

---

# Idempotency

Every event consumer is idempotent.

Idempotency implemented via:
- `eventId` stored in Redis with TTL 24h
- If `eventId` seen before → skip processing, ack the message

Every Review Job has a `reviewJobId` — duplicate events for the same job never create duplicate reviews.

---

# Error Codes

## REST

| Code | Meaning |
|---|---|
| 200 | Success |
| 201 | Created |
| 400 | Bad Request |
| 401 | Unauthorized |
| 403 | Forbidden |
| 404 | Not Found |
| 409 | Conflict |
| 429 | Rate Limited |
| 500 | Internal Error |

## gRPC

- `OK`
- `INVALID_ARGUMENT`
- `NOT_FOUND`
- `DEADLINE_EXCEEDED`
- `UNAUTHENTICATED`
- `PERMISSION_DENIED`
- `INTERNAL`
- `UNAVAILABLE`

---

# API Versioning

| Protocol | Strategy |
|---|---|
| REST | URL versioning: `/api/v1`, `/api/v2` |
| gRPC | Proto package versioning: `cortex.v1`, `cortex.v2` |
| Kafka | `version` field in every event payload |

---

# Design Decisions

**Why REST only at the boundary?**
Frontend requirements are simple CRUD operations. REST is the simplest choice for browser clients.

**Why gRPC internally?**
Binary serialization, strong typing via protobufs, lower latency than REST. Perfect for fast synchronous queries between services.

**Why Kafka for everything else?**
Reliable at-least-once delivery, replay capability, consumer group scaling, decoupled producers and consumers. Perfect for long-running workflows.

**Why not WebSockets for real-time review status?**
Implemented as a future improvement using Server-Sent Events from the API Gateway. Not needed for MVP.

---

# Future Improvements

- Streaming review progress using Server-Sent Events (SSE)
- mTLS for internal gRPC communication (replace JWT service accounts)
- API Gateway request caching for `GET /reviews/:id`
- Distributed rate limiting using Redis
- Public API for third-party integrations (`/api/v1/public/`)