# 03-system-architecture.md

# System Architecture

> MVP Version 1.0

---

# Architecture Goals

The architecture should be:

* Event driven
* Microservice based
* Loosely coupled
* Horizontally scalable
* Observable
* AI-native

---

# High-Level Architecture

Developer

↓

GitHub Pull Request

↓

GitHub Webhook Service

↓

API Gateway

↓

Workflow Service

↓

Kafka

↓

Context Service

↓

Memory Service

↓

Tool Service

↓

Agent Orchestrator

↓

Security Agent

Architecture Agent

Testing Agent

↓

Consensus Service

↓

GitHub Review Service

↓

GitHub

---

# Architectural Layers

## Platform Layer

Responsible for platform infrastructure.

Services

* API Gateway
* Auth Service
* Workflow Service
* Kafka
* Notification Service

---

## Knowledge Layer

Responsible for understanding the repository.

Services

* Indexing Service
* Context Service
* Memory Service

Storage

* PostgreSQL
* Neo4j
* Qdrant
* Redis

---

## Intelligence Layer

Responsible for AI reasoning.

Components

* Agent Orchestrator
* Security Agent
* Architecture Agent
* Testing Agent
* Consensus Service

---

## Execution Layer

Responsible for deterministic analysis.

Components

* GitHub Integration
* Static Analysis
* Secret Scanner
* Dependency Scanner
* Test Coverage

---

# Microservices

## API Gateway

Routes external traffic.

---

## Auth Service

Authentication and authorization.

---

## GitHub Webhook Service

Receives GitHub events.

Publishes Kafka events.

---

## Workflow Service

Creates Review Jobs.

Tracks lifecycle.

---

## Indexing Service

Runs when a repository is connected or when merged changes require re-indexing.

Responsibilities

* Clone repository
* Parse source code
* Build metadata
* Update knowledge graph
* Update embeddings

---

## Context Service

Builds a Review Context.

Collects

* Changed files
* Git diff
* Code metadata
* Dependency metadata
* Git history
* Memory references

No AI reasoning occurs here.

---

## Memory Service

Retrieves engineering knowledge.

Sources

* Vector Database
* Knowledge Graph
* Documentation
* ADRs

---

## Tool Service

Executes deterministic tools.

Examples

* Semgrep
* Linters
* Dependency scanners
* Coverage tools

---

## Agent Orchestrator

Coordinates AI agents.

Responsible for

* Scheduling
* Parallel execution
* Prompt assembly
* Context distribution

---

## Specialized Agents

Security Agent

Finds security risks.

Architecture Agent

Checks architectural consistency.

Testing Agent

Evaluates testing impact.

---

## Consensus Service

Combines all findings into one review.

Removes duplicates.

Ranks severity.

Produces the final report.

---

## GitHub Review Service

Publishes:

* Summary
* Inline comments
* Risk score
* Suggested fixes

---

# Communication Strategy

Asynchronous

Kafka

Used for:

* PR opened
* Review started
* Review completed
* Repository indexed

Synchronous

gRPC

Used for:

* Context retrieval
* Memory retrieval
* Tool execution

---

# Databases

PostgreSQL

Platform data.

Redis

Caching.

Neo4j

Engineering relationships.

Qdrant

Semantic retrieval.

---

# Design Principles

1. Every service has one responsibility.

2. AI never gathers raw data.

3. Deterministic systems prepare context.

4. AI reasons over prepared context.

5. All long-running workflows are asynchronous.

6. Human approval remains the final authority.

---

# Scalability

* Stateless services
* Horizontal worker scaling
* Kafka consumer groups
* Independent deployment of services
* Cached context retrieval

---

# Future Evolution

The architecture is designed so additional products reuse the same foundation.

Examples

* Incident Investigator
* Deployment Advisor
* Architecture Advisor
* Engineering Analytics

No major architectural redesign should be required to support these capabilities.
