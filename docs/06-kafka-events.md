# 06-kafka-events.md

# Kafka Event Design

> Version: MVP 1.0

---

# Purpose

Kafka is the backbone of all asynchronous communication.

Every significant workflow publishes an event.

Services communicate through events rather than direct dependencies.

---

# Topic Naming Convention

```
engineering.<domain>.<event>
```

Example: `engineering.review.created`

---

# Complete Topic List

## engineering.repository.connected

**Producer:** GitHub Service

**Consumers:** Indexing Service

**Trigger:** User connects a repository via the dashboard.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "repositoryId": "uuid",
  "organizationId": "uuid",
  "githubRepositoryId": 123456,
  "defaultBranch": "main",
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.repository.indexed

**Producer:** Indexing Service

**Consumers:** Workflow Service, Notification Service

**Trigger:** Indexing Service finishes indexing a repository.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "repositoryId": "uuid",
  "status": "SUCCESS | FAILED",
  "lastIndexedSha": "abc123",
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.review.created

**Producer:** Workflow Service

**Consumers:** Context Service

**Trigger:** A new Pull Request is opened on GitHub and a Review Job is created.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "reviewJobId": "uuid",
  "pullRequestId": "uuid",
  "repositoryId": "uuid",
  "githubPRNumber": 42,
  "headSha": "abc123",
  "baseSha": "def456",
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.context.bundle.ready

**Producer:** Context Service (after both context and memory phases complete)

**Consumers:** Tool Service

**Trigger:** Context Service has assembled the full ReviewContext + MemoryBundle.

**Note:** This replaces the old `context.ready` + `memory.ready` separate events. Context Service now manages both internally using a Redis barrier and emits a single unified event.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "reviewJobId": "uuid",
  "repositoryId": "uuid",
  "bundleRef": "redis:bundle:{reviewJobId}",
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.tools.completed

**Producer:** Tool Service

**Consumers:** AI Review Service

**Trigger:** Tool Service finishes all static analysis for a Review Job.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "reviewJobId": "uuid",
  "toolResultsRef": "redis:tools:{reviewJobId}",
  "semgrepFindings": 3,
  "secretsFound": 0,
  "dependencyIssues": 1,
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.review.completed

**Producer:** AI Review Service (after Consensus Agent finishes)

**Consumers:** GitHub Service

**Trigger:** All selected agents have run and the Consensus Agent has produced the final review.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "reviewJobId": "uuid",
  "pullRequestId": "uuid",
  "riskScore": 74,
  "findingsCount": 5,
  "reviewRef": "postgres:findings:{reviewJobId}",
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.review.published

**Producer:** GitHub Service

**Consumers:** Notification Service

**Trigger:** GitHub Service has successfully posted the review to GitHub.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "reviewJobId": "uuid",
  "pullRequestId": "uuid",
  "githubReviewId": 987654,
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.feedback.received

**Producer:** GitHub Service (when developer reacts to a review comment)

**Consumers:** AI Review Service

**Trigger:** Developer accepts, rejects, or dismisses an AI suggestion.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "findingId": "uuid",
  "reviewJobId": "uuid",
  "action": "ACCEPTED | REJECTED | MODIFIED | IGNORED",
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

## engineering.pr.merged

**Producer:** GitHub Service

**Consumers:** Indexing Service

**Trigger:** A Pull Request is merged on GitHub.

**Payload:**
```json
{
  "eventId": "uuid",
  "timestamp": "ISO8601",
  "version": 1,
  "repositoryId": "uuid",
  "pullRequestId": "uuid",
  "mergedSha": "abc123",
  "traceContext": { "traceId": "...", "spanId": "..." }
}
```

---

# Dead Letter Topics

Every topic has a corresponding Dead Letter Topic (DLT) for failed events.

| Topic | DLT |
|---|---|
| `engineering.review.created` | `engineering.review.created.dlt` |
| `engineering.context.bundle.ready` | `engineering.context.bundle.ready.dlt` |
| `engineering.tools.completed` | `engineering.tools.completed.dlt` |
| `engineering.review.completed` | `engineering.review.completed.dlt` |
| `engineering.repository.connected` | `engineering.repository.connected.dlt` |
| `engineering.pr.merged` | `engineering.pr.merged.dlt` |

DLTs are used for:
- Malformed events
- Repeated consumer failures (after 3 retries)
- Manual inspection and replay

---

# Retry Strategy

```
Consumer processes event
    │
    ▼
Failure
    │
    ▼
Retry (attempt 1, delay: 1s)
    │
    ▼
Retry (attempt 2, delay: 5s)
    │
    ▼
Retry (attempt 3, delay: 30s)
    │
    ▼
Publish to Dead Letter Topic
    │
    ▼
Workflow Service marks ReviewJob as FAILED
```

---

# Delivery Guarantees

**At-least-once delivery.**

Every consumer must be idempotent.

Idempotency is achieved by:
- Checking if a ReviewJob already has a `COMPLETED` context before rebuilding
- Using `eventId` as a deduplication key stored in Redis (TTL: 24h)

---

# Consumer Groups

Each service owns exactly one consumer group.

| Consumer Group | Service |
|---|---|
| `context-service-group` | Context Service |
| `indexing-service-group` | Indexing Service |
| `tool-service-group` | Tool Service |
| `ai-review-service-group` | AI Review Service |
| `github-service-group` | GitHub Service |
| `workflow-service-group` | Workflow Service |
| `notification-service-group` | Notification Service |

This allows each service to scale independently.

---

# Event Ordering

Ordering is guaranteed per Review Job.

**Partition Key:** `reviewJobId`

All events for the same Review Job are processed in the same partition, ensuring correct order.

---

# Event Versioning

Every event contains a `version` field.

When the event schema changes:

- Old consumers continue reading `version: 1`
- New consumers handle `version: 2`
- No breaking changes to existing consumers

---

# Trace Context

Every event payload includes a `traceContext` object:

```json
"traceContext": {
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "spanId": "00f067aa0ba902b7",
  "traceFlags": "01"
}
```

Every consumer extracts this and continues the distributed trace.

This allows a single PR review to be traced end-to-end from GitHub Webhook → GitHub Review Published in Jaeger.

---

# Design Principles

* Events represent facts that already happened.
* Events are immutable.
* Producers never know who consumes an event.
* Consumers are idempotent.
* Every long-running workflow is event-driven.
* Synchronous communication uses gRPC only for fast queries.
* Every event carries trace context.

---

# Future Topics

Reserved for later platform versions:

* `engineering.incident.created`
* `engineering.deployment.completed`
* `engineering.architecture.changed`
* `engineering.release.created`
* `engineering.analytics.updated`
