# 06-kafka-events.md

# Kafka Event Design

> Version: MVP 1.0

---

# Purpose

Kafka is the backbone of asynchronous communication.

Every significant workflow publishes an event.

Services communicate through events rather than direct dependencies.

---

# Topic Naming Convention

engineering.<domain>.<event>

Example

engineering.review.created

---

# Topics

## engineering.repository.connected

Producer

GitHub Integration

Consumers

* Indexing Service

---

## engineering.repository.indexed

Producer

Indexing Service

Consumers

* Workflow Service
* Notification Service

---

## engineering.review.created

Producer

Workflow Service

Consumers

* Context Service

---

## engineering.context.ready

Producer

Context Service

Consumers

* Agent Orchestrator

---

## engineering.memory.ready

Producer

Memory Service

Consumers

* Agent Orchestrator

---

## engineering.tools.completed

Producer

Tool Service

Consumers

* Agent Orchestrator

---

## engineering.agent.completed

Producer

Each AI Agent

Consumers

* Consensus Service

---

## engineering.review.completed

Producer

Consensus Service

Consumers

* GitHub Review Service

---

## engineering.review.published

Producer

GitHub Review Service

Consumers

* Analytics
* Notification Service

---

## engineering.feedback.received

Producer

GitHub Review Service

Consumers

* Feedback Processor

---

## engineering.pr.merged

Producer

GitHub Webhook Service

Consumers

* Indexing Service

---

# Event Payload

Example

engineering.review.created

```json
{
  "eventId": "...",
  "timestamp": "...",
  "repositoryId": "...",
  "pullRequestId": "...",
  "reviewJobId": "...",
  "version": 1
}
```

---

# Delivery Guarantees

Preferred

At-least-once delivery.

Consumers must therefore be idempotent.

---

# Retry Strategy

Consumer failure

↓

Retry

↓

Retry

↓

Retry

↓

Dead Letter Topic

---

# Dead Letter Topics

Example

engineering.review.created.dlt

Used for

* malformed events
* repeated failures
* manual inspection

---

# Consumer Groups

Each service owns its own consumer group.

Examples

* context-service-group
* indexing-service-group
* orchestrator-group
* github-review-group

This allows horizontal scaling.

---

# Ordering

Ordering is required only within the same Review Job.

Partition Key

reviewJobId

This guarantees all events for a review are processed in order.

---

# Event Versioning

Every event contains

version

Future schema changes create

version 2

without breaking older consumers.

---

# Design Principles

* Events represent facts that already happened.
* Events are immutable.
* Producers never know who consumes an event.
* Consumers are idempotent.
* Every long-running workflow is event-driven.
* Synchronous communication should use gRPC instead of Kafka.

---

# Future Topics

These are reserved for later platform versions.

* engineering.incident.created
* engineering.deployment.completed
* engineering.architecture.changed
* engineering.release.created
* engineering.alert.generated
* engineering.analytics.updated
