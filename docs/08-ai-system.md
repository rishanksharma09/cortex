# 08-ai-system.md

# AI System

> Version: MVP v1.0

---

# Purpose

The AI System is responsible for reviewing Pull Requests using multiple specialized AI agents.

Unlike traditional AI code review tools, the platform combines repository context, engineering memory, deterministic static analysis, and multiple AI agents to produce evidence-backed reviews.

All AI reasoning lives inside the **AI Review Service** — a single deployable service containing the Triage Router, Agent Orchestrator, all agents, and the Consensus Agent.

---

# AI Workflow

```
engineering.tools.completed (Kafka)
        │
        ▼
AI Review Service
        │
        ▼
┌───────────────────────────────────┐
│         PR Triage Router          │
│  (Deterministic — zero LLM cost)  │
│  Reads: file types, diff size     │
│  Output: list of agents to run    │
└────────────────┬──────────────────┘
                 │
     ┌───────────┼───────────┐
     ▼           ▼           ▼
┌─────────┐ ┌─────────┐ ┌─────────┐
│Security │ │  Arch   │ │ Testing │   (parallel execution)
│  Agent  │ │  Agent  │ │  Agent  │
└────┬────┘ └────┬────┘ └────┬────┘
     └───────────┼───────────┘
                 ▼
      ┌─────────────────────┐
      │   Consensus Agent   │
      │ merge, dedupe, rank │
      └──────────┬──────────┘
                 │
                 ▼
        Publish: engineering.review.completed
```

---

# PR Triage Router

The Triage Router runs before any LLM call. It is 100% deterministic and costs nothing.

**Purpose:** Prevent unnecessary agent invocations. A README typo fix should not trigger the Architecture and Testing agents.

```python
class PRTriageRouter:
    def route(self, changed_files: list[str]) -> list[AgentType]:
        agents = []

        non_doc_files = [f for f in changed_files
                         if not f.endswith(('.md', '.txt', '.rst', '.png', '.jpg'))]

        # Security: always run if any code files changed
        if non_doc_files:
            agents.append(AgentType.SECURITY)

        # Architecture: only for structural code changes
        arch_patterns = ['.py', '.ts', '.js', '.go', 'Dockerfile',
                         'docker-compose', 'requirements.txt', 'package.json']
        if any(f for f in non_doc_files if any(p in f for p in arch_patterns)):
            agents.append(AgentType.ARCHITECTURE)

        # Testing: only if source files changed (not test files themselves)
        source_files = [f for f in non_doc_files if 'test' not in f.lower()]
        if source_files:
            agents.append(AgentType.TESTING)

        return agents
```

**Cost reduction: ~40-60% on typical repositories.**

---

# Agent Inputs

Every agent receives the same full input package:

```python
@dataclass
class AgentInput:
    review_job_id: str
    context_bundle: ContextBundle   # git diff, changed files, git history, metadata
    memory_bundle: MemoryBundle     # ADRs, coding standards, similar PRs, graph context
    tool_results: ToolResults       # Semgrep, secret scan, dep scan, lint, coverage
```

Agents do not fetch data. All data is prepared deterministically before agents run.

---

# Agent Responsibilities

## Security Agent

**Checks:**
- Security vulnerabilities (OWASP Top 10)
- Exposed secrets or credentials
- Risky dependency upgrades (known CVEs)
- Authentication and authorization issues
- Injection risks (SQL, command, path traversal)
- Insecure configurations

**Key inputs used:** `semgrepFindings`, `secretScanResults`, `dependencyScanResults`, `gitDiff`

---

## Architecture Agent

**Checks:**
- Layer violations (e.g., domain code importing from infra layer)
- Service coupling issues (tight coupling between services)
- Design consistency with existing patterns in the codebase
- Adherence to ADRs from the memory bundle
- Circular dependencies
- API contract consistency

**Key inputs used:** `graphContext`, `architectureDecisions`, `callGraph`, `dependencyGraph`

---

## Testing Agent

**Checks:**
- Missing unit tests for new functions/methods
- Coverage impact of the change
- Test quality (assertions, edge cases)
- Missing integration tests for new API endpoints
- Test naming consistency with existing conventions

**Key inputs used:** `coverageReport`, `changedFiles`, `gitDiff`, `codingStandards`

---

## Consensus Agent

**Inputs:** All findings from Security, Architecture, and Testing agents.

**Responsibilities:**
1. Merge all findings into a single list
2. Deduplicate findings that refer to the same issue
3. Rank findings by severity: `CRITICAL > HIGH > MEDIUM > LOW > INFO`
4. Assign a confidence score (0.0 - 1.0) to each finding
5. Generate an overall review summary (2-3 sentences)
6. Calculate an overall risk score (0 - 100)
7. Map each finding to specific file + line number for inline GitHub comments

**Output:** `FinalReview`

---

# RAG — Retrieval Augmented Generation

The platform uses RAG so agents receive only relevant context, not the entire codebase.

Context Service retrieves relevant documents before agents run:

| Source | What is retrieved |
|---|---|
| Qdrant (vector search) | Similar past PRs, ADRs, coding standards, API docs |
| Neo4j (graph query) | Affected services, their owners, related incidents, API relationships |
| PostgreSQL | Repository metadata, recent review history |

Only relevant documents (top-K by cosine similarity) are included in the agent prompt.

**Context Window Budget per Agent:**
- Git diff + changed files: ~40% of context window
- Memory bundle (RAG results): ~30% of context window
- Tool results: ~20% of context window
- System prompt + instructions: ~10% of context window

---

# Agent Implementation (LangGraph)

Agents are implemented using LangGraph for structured, stateful execution.

```python
from langgraph.graph import StateGraph

class SecurityAgentState(TypedDict):
    input: AgentInput
    findings: list[Finding]
    reasoning_steps: list[str]

def build_security_agent_graph():
    graph = StateGraph(SecurityAgentState)

    graph.add_node("analyze_semgrep", analyze_semgrep_findings)
    graph.add_node("analyze_secrets", analyze_secret_scan)
    graph.add_node("analyze_dependencies", analyze_dependency_risks)
    graph.add_node("synthesize", synthesize_security_findings)

    graph.add_edge("analyze_semgrep", "analyze_secrets")
    graph.add_edge("analyze_secrets", "analyze_dependencies")
    graph.add_edge("analyze_dependencies", "synthesize")

    return graph.compile()
```

---

# Evidence Requirements

Every finding **must** include evidence. Unsupported recommendations are not allowed.

```json
{
  "findingId": "uuid",
  "severity": "HIGH",
  "confidence": 0.89,
  "recommendation": "SQL query is built using string concatenation. Use parameterized queries.",
  "evidence": [
    {
      "type": "SEMGREP_FINDING",
      "rule": "python.django.security.injection.sql",
      "file": "src/users/repository.py",
      "line": 47
    },
    {
      "type": "SIMILAR_INCIDENT",
      "description": "SQLi incident in 2023 caused by identical pattern in payments service",
      "source": "incident-2023-04-12"
    }
  ]
}
```

---

# AI Model Configuration

The platform supports multiple LLM providers. The model is configurable per agent.

```yaml
# config/ai.yaml
agents:
  security:
    provider: "google"
    model: "gemini-2.0-flash"
    temperature: 0.1
  architecture:
    provider: "anthropic"
    model: "claude-3-5-sonnet"
    temperature: 0.1
  testing:
    provider: "openai"
    model: "gpt-4o"
    temperature: 0.1
  consensus:
    provider: "google"
    model: "gemini-2.0-flash"
    temperature: 0.0
```

Temperature is kept very low (0.0 - 0.1) for all review agents to ensure deterministic, consistent outputs.

---

# Feedback Loop

Developers can:
- Accept — finding was correct and useful
- Reject — finding was wrong or irrelevant
- Modify — finding was partially correct
- Ignore — no action taken

Feedback is stored in `HumanFeedback` table in PostgreSQL.

Future use:
- Fine-tune prompt quality based on rejection patterns
- Adjust confidence scoring thresholds
- Track false positive rate per agent

---

# Observability

Every AI agent execution records:

| Metric | Stored In |
|---|---|
| `tokens_input` | PostgreSQL (AgentExecutions) |
| `tokens_output` | PostgreSQL (AgentExecutions) |
| `latency_ms` | PostgreSQL (AgentExecutions) |
| `model_used` | PostgreSQL (AgentExecutions) |
| `agent_type` | PostgreSQL (AgentExecutions) |
| `findings_count` | PostgreSQL (AgentExecutions) |
| LLM span trace | Jaeger (via OpenTelemetry) |

Grafana dashboards track:
- LLM cost per review (tokens × price)
- Average agent latency
- Agent acceptance rate by type
- Triage Router decision distribution

---

# Design Principles

1. AI only performs reasoning — never raw data collection.
2. Context is deterministic — prepared before agents run.
3. Retrieval is separated from reasoning (RAG pipeline, not ad-hoc).
4. Every recommendation must include evidence.
5. Humans always make the final decision.
6. Triage Router runs before any LLM call to control cost.
7. Agents run in parallel — never sequentially.
8. Temperature is near zero — reviews must be consistent, not creative.
9. Context window budget is enforced — agents never receive irrelevant data.

---

# Future Agent Additions

The AI Review Service is designed to accept new agents without refactoring.

Future agents:
- Performance Agent (memory leaks, N+1 queries, algorithmic complexity)
- Documentation Agent (missing docstrings, outdated comments)
- Accessibility Agent (for frontend code changes)
- Cost Optimization Agent (cloud resource usage patterns)