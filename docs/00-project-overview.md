# Cortex — AI Engineering Platform

> Version: 1.0 (MVP)
>
> Status: In Development
>
> Author: Rishank Sharma

---

# Project Overview

## Vision

Build an **AI-native Engineering Platform** that understands an organization's software ecosystem and assists developers throughout the software development lifecycle.

Unlike existing AI code review tools that only analyze code diffs, this platform continuously builds an understanding of the repository, software architecture, engineering documentation, historical pull requests, and developer feedback to provide evidence-backed engineering recommendations.

The first application built on top of this platform is an intelligent Pull Request Review system.

---

# Problem Statement

Modern AI coding assistants are excellent at understanding code syntax and generating code.

However, they lack understanding of an organization's engineering knowledge.

Today an AI reviewer typically sees:

- Changed files
- Git diff
- Limited surrounding context

It does **not** understand:

- Architecture decisions
- Service dependencies
- Historical production incidents
- Previous engineering discussions
- Internal coding standards
- Team-specific conventions
- Organizational knowledge

As a result, reviews are often generic and disconnected from the team's actual engineering practices.

---

# Our Solution

Instead of treating every Pull Request as an isolated task, the platform continuously builds an engineering knowledge base of the repository.

When a developer opens a Pull Request, specialized AI agents combine:

- Repository Context
- Organizational Memory
- Static Analysis Results
- Architecture Knowledge
- Historical Engineering Decisions

to generate evidence-backed code reviews.

The objective is not simply to detect bugs.

The objective is to help developers make better engineering decisions.

---

# Design Philosophy

The system follows five core principles.

## 1. AI should reason, not collect data.

LLMs are expensive.

Deterministic systems should collect data.

AI should only reason over prepared information.

Therefore:

- Context Collection → Deterministic
- Static Analysis → Deterministic
- AI Review → Intelligent

## 2. Everything is Event Driven

Every important action produces an event.

Examples:

- Repository Connected
- Repository Indexed
- Pull Request Opened
- Review Started
- Security Analysis Completed
- Review Published
- Pull Request Merged

This allows independent services to react without direct coupling.

## 3. Every Service Owns One Responsibility

Each microservice performs one well-defined task.

GitHub Service — Handles all GitHub interactions (webhooks, API, review publishing).

Workflow Service — Tracks review job lifecycle.

Context Service — Prepares review context and retrieves engineering knowledge.

Tool Service — Runs deterministic static analysis tools.

AI Review Service — Orchestrates AI agents and produces the final review.

No service performs multiple unrelated responsibilities.

## 4. AI is only one component.

The platform is not "an LLM."

It is an engineering platform.

AI is one layer within a much larger architecture.

## 5. Humans remain in control.

AI recommendations are advisory.

Developers always make the final decision.

The system learns from human feedback.

---

# MVP Scope

The MVP focuses on one workflow: **GitHub Pull Request Review.**

Supported capabilities:

✓ GitHub Integration (Webhooks + API + Review Publishing)

✓ Repository Indexing

✓ Context & Memory Retrieval

✓ Static Analysis (Semgrep, Secret Scan, Dependency Scan)

✓ Security Review Agent

✓ Architecture Review Agent

✓ Testing Review Agent

✓ Consensus Generation

✓ GitHub Review Publishing

Everything else is intentionally out of scope.

---

# What We Are NOT Building

The MVP is NOT:

❌ GitHub Copilot competitor

❌ AI IDE

❌ Chatbot

❌ Autonomous software engineer

❌ CI/CD platform

❌ Project management software

The platform focuses exclusively on engineering intelligence.

---

# High Level Workflow

Developer opens Pull Request

↓

GitHub Service (receives webhook)

↓

Workflow Service (creates Review Job)

↓

Context Service (builds Review Context + retrieves Memory)

↓

Tool Service (runs static analysis)

↓

AI Review Service (runs specialized agents + consensus)

↓

GitHub Service (publishes review)

↓

Developer Feedback

↓

Knowledge Updated

---

# The 9 Services

## 1. API Gateway
Routes external frontend traffic. Validates JWTs. Rate limits.

## 2. Auth Service
GitHub OAuth flow. Issues JWT tokens. Manages user sessions.

## 3. GitHub Service
Receives webhooks. Calls GitHub API. Publishes reviews back to GitHub.

## 4. Workflow Service
Creates and tracks Review Job state machine. Orchestrates retries.

## 5. Indexing Service
Clones repos. Parses AST. Builds knowledge graph. Generates embeddings. Runs nightly reconciliation.

## 6. Context Service
Builds ReviewContext (git diff, metadata, git history). Retrieves engineering memory (Qdrant + Neo4j). Aggregates everything into a review-ready bundle.

## 7. Tool Service
Executes Semgrep, Secret Scanner, Dependency Scanner, Linter, Coverage tools in isolation.

## 8. AI Review Service
PR Triage Router. Agent Orchestrator. Security Agent. Architecture Agent. Testing Agent. Consensus Agent.

## 9. Notification Service
Sends email/webhook notifications on review completion or failure.

---

# Technology Stack

| Concern | Technology |
|---|---|
| Backend Services | Python + FastAPI |
| Internal Communication | gRPC |
| Event Bus | Apache Kafka |
| Platform Database | PostgreSQL |
| Cache & Sessions | Redis |
| Knowledge Graph | Neo4j |
| Vector Database | Qdrant |
| Code Parsing | tree-sitter (Python + TypeScript for MVP) |
| AI Framework | LangGraph |
| LLM Providers | Gemini / OpenAI / Claude (configurable) |
| Containerization | Docker + Docker Compose |
| Orchestration (Future) | Kubernetes |
| Observability | OpenTelemetry + Prometheus + Grafana + Jaeger |

---

# Non Functional Goals

- High Availability
- Horizontal Scalability
- Loose Coupling
- Observability (Distributed Tracing from Day 1)
- Security (Service Account JWTs for inter-service auth)
- Fault Tolerance (Dead Letter Topics, retries)
- Extensibility

---

# Success Metrics

- Average Review Latency (end-to-end)
- AI Suggestion Acceptance Rate
- False Positive Rate
- LLM Cost per Review
- Context Retrieval Latency
- Developer Satisfaction

---

# Future Roadmap

**Version 2**
- Incident Analysis
- Deployment Advisor
- Refactoring Assistant

**Version 3**
- Jira Integration
- Slack Integration
- Sentry Integration
- CI/CD Intelligence

**Version 4**
- Autonomous Engineering Workflows
- Engineering Analytics Dashboard
- Architecture Drift Detection

---

# Guiding Principle

The platform is not designed to replace engineers.

It is designed to augment engineering teams by continuously learning from organizational knowledge and providing explainable, evidence-backed engineering recommendations.

The long-term vision is to become an Engineering Intelligence Platform rather than a code review tool.
