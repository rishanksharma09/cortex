# 08-ai-system.md

# AI System

> Version: MVP v1.0

---

# Purpose

The AI System is responsible for reviewing Pull Requests using multiple specialized AI agents.

Unlike traditional AI code review tools, the platform combines repository context, engineering memory, deterministic analysis, and multiple AI agents to produce evidence-backed reviews.

---

# AI Workflow

```
Pull Request

↓

Context Service

↓

Memory Service

↓

Tool Service

↓

AI Review Service

↓

Agent Runtime

↓

Security Agent

Architecture Agent

Testing Agent

↓

Consensus Agent

↓

Final Review
```

---

# Components

## Context

Provides:

- Changed files
- Git diff
- Dependency graph
- Call graph
- Git history
- Impact analysis

---

## Memory

Provides:

- Similar PRs
- Coding standards
- ADRs
- Documentation
- Historical incidents

---

## Tool Results

Provides deterministic analysis.

Examples:

- Semgrep
- Secret Scan
- Dependency Scan
- Test Coverage
- Lint Results

---

## Agent Runtime

Responsible for executing AI agents.

Current agents:

- Security Agent
- Architecture Agent
- Testing Agent
- Consensus Agent

---

## Agent Responsibilities

### Security Agent

Checks:

- Security vulnerabilities
- Secrets
- Dependency risks
- Authentication issues

---

### Architecture Agent

Checks:

- Layer violations
- Dependency issues
- Design consistency
- Best practices

---

### Testing Agent

Checks:

- Missing tests
- Coverage impact
- Test quality

---

### Consensus Agent

Combines findings from all agents into a single engineering review.

---

# RAG

The platform uses Retrieval Augmented Generation.

Knowledge is retrieved from:

- Qdrant
- Neo4j
- Documentation
- Past Pull Requests
- Coding Standards

Only relevant information is sent to the LLM.

---

# Knowledge Graph

Stores relationships like:

- Service → Service
- Class → Class
- API → Service
- Service → Owner
- Incident → Service

Implemented using Neo4j.

---

# AI Models

The platform should support multiple providers.

Examples:

- Gemini
- OpenAI
- Claude

The model should be configurable.

---

# Feedback Loop

Developers can

- Accept
- Reject
- Modify

AI suggestions.

This feedback is stored for future evaluation.

---

# Design Principles

- AI only performs reasoning.
- Context is deterministic.
- Retrieval is separated from reasoning.
- Every recommendation should include evidence.
- Humans always make the final decision.

---

# Future Improvements

- Performance Agent
- Documentation Agent
- Accessibility Agent
- Cost Optimization Agent
- Deployment Advisor
- Incident Analysis