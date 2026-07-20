# Multi-Agent AI Review Service Architecture

Since this is the core of Cortex, we want to move past a simple "send prompt to GPT" approach and build a true **Multi-Agent System**. By specializing the AI into different "personas" (agents), the quality of the code review increases dramatically, and false positives are heavily reduced.

We will build this using **Python (FastAPI)** and **LangGraph** (the industry standard for orchestrating multiple AI agents).

## The AI Agents (The Code Review Team)

We will create a virtual "Review Team" consisting of 4 distinct AI agents.

### 1. The Security Agent 🛡️
- **Input:** Code Diff + Semgrep Vulnerabilities
- **Goal:** Focuses strictly on security vulnerabilities. It reads the Semgrep output, checks for SQL injections, XSS, exposed secrets, and insecure dependencies.
- **Tools:** 
  - `search_cve_database`: Checks if any newly imported libraries in the PR have known security vulnerabilities (CVEs).
- **Output:** A list of drafted security comments.

### 2. The Clean Code Agent 🧹
- **Input:** Code Diff
- **Goal:** Focuses purely on maintainability. It looks for DRY violations, bad variable naming, missing types, massive functions, and SOLID principle violations.
- **Tools:**
  - `search_documentation`: Uses a web search API (like Tavily) to quickly look up the official documentation for any new libraries introduced in the PR to ensure the developer is using the latest best practices.
- **Output:** A list of drafted code-style comments.

### 3. The Logic & Bug Hunter Agent 🐛
- **Input:** Code Diff + PR Metadata (Issues)
- **Goal:** Ignores style and security; focuses purely on execution. Are there off-by-one errors? Unhandled promise rejections? Missing null checks? Does the code actually solve the GitHub issue?
- **Tools:**
  - `search_repository`: If the PR changes a function signature (e.g. `getUser(id)` -> `getUser(id, role)`), the agent uses this tool to search the entire codebase to see if the developer forgot to update other files calling that function.
  - `run_code_sandbox`: A secure Python/Node sandbox tool allowing the agent to run and test complex math or regex introduced in the PR to see if it actually works.
- **Output:** A list of drafted logic bug comments.

### 4. The Senior Tech Lead (Orchestrator) 🧑‍💻
- **Input:** The combined drafts from Agents 1, 2, and 3.
- **Goal:** AI agents often generate false positives or overlap (e.g., both the Security and Bug agent flag the same line). The Tech Lead agent reads all the drafts, deletes the garbage/false positives, consolidates duplicates, and ensures the tone is helpful and senior-level.
- **Tools:**
  - `fetch_jira_ticket`: If the PR title mentions a Jira ticket (e.g. `Fix PROJ-123`), the Orchestrator fetches the original ticket requirements and verifies if the finalized comments align with the business requirements.
- **Output:** The final, curated JSON array of comments to post to GitHub.

---

## How They Communicate (The Workflow)

We will use **LangGraph** to manage the communication between these agents. LangGraph uses a "State Graph", meaning all agents share a single dictionary of data (the State) that gets updated as they work.

```mermaid
graph TD
    A[Kafka Event Received] --> B[Fetch Code & Semgrep from Redis]
    B --> C{Parallel Review Phase}
    
    C --> D[Security Agent]
    C --> E[Clean Code Agent]
    C --> F[Logic Agent]
    
    D --> G{Consolidation Phase}
    E --> G
    F --> G
    
    G --> H[Senior Tech Lead Agent]
    H --> I[Final JSON Output]
    I --> J[Post to GitHub API]
```

1. **State Initialization:** The service fetches the Code Diff and Semgrep results from Redis and initializes the shared "State".
2. **Parallel Execution:** The Security, Clean Code, and Logic agents run at the exact same time. They each append their drafted comments to the `draft_comments` array in the State.
3. **Consolidation:** Once all three are finished, the Senior Tech Lead agent runs. It reads the `draft_comments` array, curates it, and outputs the `final_comments` array.
4. **Action:** The system loops over `final_comments` and posts them to GitHub.

---

## The Tech Stack

To build this beautifully, we will use:

1. **FastAPI (Python):** The web server and Kafka runner.
2. **LangGraph:** To wire the agents together and run them in parallel.
3. **LangChain/Google GenAI SDK:** To communicate with Google Gemini models.
4. **Pydantic:** This is crucial. We will use Pydantic to *force* the LLM to output valid JSON with actionable fixes. By defining a strict schema, we guarantee the AI doesn't just complain, but actually provides the solution:
   ```python
   class ReviewComment(BaseModel):
       path: str
       line: int
       issue_description: str
       suggested_code_fix: str # The LLM MUST provide the correct code here
   ```

---

## Open Questions

> [!IMPORTANT]
> **1. LLM Provider (Resolved):** We will use Google Gemini via its API since it offers a generous free tier while maintaining excellent reasoning capabilities.
> 
> **2. Database:** We currently use Redis for caching. LangGraph has a built-in memory system (Checkpointers). Should we store the agent thought-process logs in a Postgres database later, or just keep it stateless for now?
