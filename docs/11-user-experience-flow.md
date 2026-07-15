# 11-user-experience-flow.md

# User Experience & Service Mapping

This document maps the end-to-end User Experience (UX) to the specific microservices responsible for delivering that experience. This helps bridge the gap between "what the user sees" and "what the backend does."

---

## 1. Developer Onboarding (Login & Setup)

**The Experience:**
A developer or engineering manager visits the Cortex website. They click "Login with GitHub" and authorize the Cortex GitHub App to access their repositories. They are redirected to their dashboard.

**Services Involved:**
1. **Frontend:** Renders the landing page and login button.
2. **API Gateway:** Proxies the authentication request.
3. **Auth Service:** Initiates the OAuth flow, exchanges the GitHub code for a token, creates the user/organization in PostgreSQL, and issues a JWT for session management.

---

## 2. Repository Connection & Initial Indexing

**The Experience:**
From the dashboard, the user selects a specific repository to enable for AI Code Review. The UI shows a loading state saying "Building Knowledge Base...". Behind the scenes, the system reads all the code, READMEs, and architecture docs to "learn" how the company writes code.

**Services Involved:**
1. **GitHub Service:** Receives the `installation` or `repository` webhook from GitHub and publishes `engineering.repository.connected` to Kafka.
2. **Indexing Service:** Hears the event, clones the entire repository, parses the Abstract Syntax Trees (ASTs), generates vector embeddings, and writes the entire knowledge graph to **Neo4j** and **Qdrant**.
3. **Notification Service:** Optionally emails the user when indexing is 100% complete.

---

## 3. The Code Review Loop (The Core Value)

**The Experience:**
A developer finishes a feature and opens a Pull Request on GitHub. They switch over to Slack. Two minutes later, they get a GitHub notification. The Cortex AI has posted a highly detailed, human-like code review directly on their PR. It points out a security flaw, suggests an architectural improvement based on the company's internal ADRs, and approves the rest of the code.

**Services Involved (The Domino Effect):**
1. **GitHub Service:** Receives the `pull_request` webhook from GitHub and publishes the event to Kafka.
2. **Workflow Service:** Creates a `ReviewJob` in the database to track the state (CREATED -> RUNNING -> COMPLETED) and kicks off the pipeline.
3. **Context Service:** Gathers the PR diff from GitHub, and queries the **Indexing Service's** databases (Neo4j/Qdrant) to pull relevant historical memory and architectural context.
4. **Tool Service:** Runs deterministic security scanners (Semgrep) and linters on the changed files.
5. **AI Review Service:** Takes the diff, the historical context, and the tool results, orchestrates multiple LLM Agents (Security, Architecture, Testing), and reaches a final consensus review.
6. **GitHub Service:** Takes the final AI text and makes a REST API call to GitHub to post the comment on the Pull Request.
7. **Notification Service:** Emails the developer a summary of the review.

---

## 4. Dashboard Monitoring (Manager View)

**The Experience:**
An engineering manager logs into the Cortex web dashboard. They see a list of all active Pull Requests across their team, the risk score assigned to each PR by the AI, and a list of open security vulnerabilities the AI found this week.

**Services Involved:**
1. **Frontend:** Requests the dashboard data.
2. **API Gateway:** Validates the manager's JWT and routes the API calls.
3. **Workflow Service:** Serves the list of active/completed `ReviewJobs`.
4. **AI Review Service:** Serves the actual `findings` (security alerts, code smells) stored in PostgreSQL.

---

## 5. The Feedback Loop (Continuous Learning)

**The Experience:**
The developer disagrees with a piece of AI feedback on GitHub. They reply to the AI's comment: *"Actually, this is intentional because of legacy constraint X."* The AI automatically records this feedback so it doesn't make the same mistake on future PRs.

**Services Involved:**
1. **GitHub Service:** Receives a `issue_comment` webhook from GitHub containing the developer's reply.
2. **AI Review Service:** Analyzes the feedback, stores it in the `feedback` database table, and uses it to fine-tune future context retrieval.
