# 12-github-service-implementation.md

# GitHub Service Implementation Guide

> **Version:** MVP 1.0

This document outlines the specific logic, endpoints, database interactions, and event streaming requirements needed to fully implement the **GitHub Service**.

---

## 1. Overview & Responsibilities
The GitHub Service is the bridge between the Cortex platform and GitHub. Its primary responsibilities are:
1. Receiving and validating incoming webhooks from GitHub.
2. Translating GitHub events into internal Kafka events for downstream services.
3. Consuming internal review completion events and posting the results back to GitHub via their REST API.
4. Managing the state of Pull Requests in the database.

---

## 2. REST API Endpoints (Inbound)

### `POST /webhooks/github`
The single entry point for all GitHub App webhook events.
- **Security Validation:** 
  - Must read the `X-Hub-Signature-256` header.
  - Must compute the HMAC-SHA256 hash of the raw request body using the platform's configured `GITHUB_WEBHOOK_SECRET`.
  - Must perform a constant-time string comparison to validate the signature. Returns `401 Unauthorized` if invalid.
- **Event Routing:** Reads the `X-GitHub-Event` header and routes the payload to the specific handler function:
  - `installation` -> Handle App installation/uninstallation.
  - `installation_repositories` -> Handle repository additions/removals.
  - `pull_request` -> Handle PR lifecycle events.
  - `pull_request_review_comment` & `issue_comment` -> Handle developer feedback.

### `GET /health`
- Standard health check endpoint ensuring the FastAPI server is running and can connect to PostgreSQL and Kafka.

---

## 3. Kafka Producers (Outbound Events)

The service acts as a publisher for the following Kafka topics:

| Topic | Trigger Condition | Payload Highlights |
|-------|-------------------|--------------------|
| `engineering.repository.connected` | Webhook `installation_repositories` (action: `added`) | `repoId`, `installationId`, `orgId` |
| `engineering.pr.opened` | Webhook `pull_request` (action: `opened`, `reopened`, `synchronize`) | `prNumber`, `repoId`, `commitSha`, `branchName` |
| `engineering.pr.merged` | Webhook `pull_request` (action: `closed` AND `merged`: true) | `prNumber`, `repoId`, `commitSha` |
| `engineering.feedback.received` | Webhook `issue_comment` or `review_comment` | `commentId`, `prNumber`, `repoId`, `feedbackText`, `sentiment` |

---

## 4. Kafka Consumers (Inbound Events)

The service must run background consumer loops (e.g., via `aiokafka`) to listen for events from the AI Review Service.

### Topic: `engineering.review.completed`
**Execution Logic:**
1. Parse the completed review payload containing the overall summary and specific inline findings.
2. Retrieve the `installationId` for the repository from the database.
3. Authenticate with GitHub (see section 6).
4. Make a `POST` request to the GitHub API to create a Pull Request Review.
5. Map the AI findings to specific file paths (`path`) and line numbers (`line`) to format them as inline comments.

---

## 5. Database Interactions

The GitHub Service exclusively owns the `pull_requests` table in PostgreSQL.

- **On PR Opened:** Insert a new row containing `pr_id`, `repo_id`, `author`, `title`, `base_branch`, `head_branch`, and `status = 'OPEN'`.
- **On PR Synchronize:** Update the `latest_commit_sha`.
- **On PR Closed/Merged:** Update the `status` to `CLOSED` or `MERGED`.

*Note: The GitHub Service does NOT store the review jobs or the AI findings. Those are owned by the Workflow Service and AI Review Service respectively.*

---

## 6. GitHub API Integration (Outbound REST)

To act on behalf of the user, the service must talk back to GitHub.

### Authentication Flow
1. Sign a JWT locally using the GitHub App's Private Key (`.pem` file).
2. Exchange the JWT for an **Installation Access Token** by calling `POST /app/installations/{installation_id}/access_tokens`.
3. Use this short-lived token (expires in 1 hour) in the `Authorization: Bearer <token>` header for all subsequent API calls.

### Key GitHub API Calls
- **Post PR Review:** `POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews`
  - Used to publish the Consensus Agent's final report.
- **Fetch PR Diffs (Optional but recommended):** `GET /repos/{owner}/{repo}/pulls/{pull_number}.diff`
  - Sometimes required to validate line numbers before posting inline comments to prevent GitHub API rejection errors.

---

## 7. Required Environment Variables

To implement this service, the environment must contain:
- `GITHUB_APP_ID`: The ID of the GitHub App.
- `GITHUB_WEBHOOK_SECRET`: Used for webhook signature validation.
- `GITHUB_PRIVATE_KEY`: The PEM-encoded private key for generating JWTs.
- `KAFKA_BROKER_URL`: Connection string for the Kafka cluster.
- `DATABASE_URL`: PostgreSQL connection string.
