# 11-multi-tenancy-and-git-integration.md

# Multi-Tenancy and GitHub Integration Logic

This document explains the architectural decisions, database models, security designs, and lifecycle flows of the Cortex Engineering Platform. It is written from a foundational level to serve as a guide for understanding how our web application integrates securely with GitHub.

---

## 1. What is Cortex? (The Core Scope)
Cortex is a **Web Application that reviews Pull Requests (PRs) automatically**. 

* It is **NOT** a code editor (like VS Code or Cursor). Developers do not write code inside Cortex.
* Developers write code locally, push their changes to GitHub, and open a Pull Request.
* Cortex intercepts this PR event, analyzes it, and posts reviews directly back onto the GitHub PR screen.
* The Cortex website (the dashboard) is only used by developers to view overall repository stats, trace historical findings, and manage settings.

---

## 2. The GitHub App Concept (The Bridge)
Because Cortex needs to read code from GitHub and write reviews back, we need a secure way to bridge our web app with GitHub’s servers. To do this, we use a **GitHub App**.

### The Discord/Slack Bot Analogy
Think of a GitHub App exactly like a **Discord Bot**:
1. We code the Cortex backend server.
2. We register a "Cortex Bot" on GitHub's developer portal.
3. When a company (e.g., Google) wants to use Cortex, their admin installs our bot onto their GitHub account.
4. During installation, the admin chooses exactly which repositories (e.g. `google/tensorflow`) the bot is allowed to access.
5. GitHub now trusts our website and lets us read code and write PR comments for those selected repositories.

---

## 3. Database Design: Users vs. Organizations
In our database, we keep `User` and `Organization` as separate models. 

```
┌──────────────────┐
│   Organization   │  ◄── holds GitHub App keys, Billing, Repositories
└────────┬─────────┘
         │ 1
         │
         │ has many
         ▼
┌──────────────────┐
│       User       │  ◄── holds Developer profile (name, credentials)
└────────┬─────────┘
         │ 1
         │
         │ has many
         ▼
┌──────────────────┐
│   RefreshToken   │  ◄── holds hashed secure login sessions
└──────────────────┘
```

We separate them for three reasons:
1. **Multi-Tenancy (Teams):** Multiple users (like Alex and Bob) can belong to the same Organization (Google). By separating them, we avoid duplicating company configuration data on every user's row.
2. **Single Source of Truth:** If Google reinstall our GitHub App and gets a new credentials token, we update it **once** in the `Organization` table. It instantly applies to all 500 Google developers.
3. **Data Ownership:** Repositories, analysis history, and metrics belong to the *company* (Organization), not the individual developers. If Alex leaves the company and we delete his `User` row, the company’s codebase logs remain safe.

---

## 4. The Two-Step Lifecycle

Because every `User` in our schema must be linked to an `Organization` (`organizationId` is required), data is populated in two distinct phases:

### Phase 1: User Signs In for the First Time
1. Developer logs in via GitHub OAuth.
2. Cortex checks if their organization (e.g., `google`) exists in the `Organization` table.
3. If it does not exist, we create the `Organization` row with `githubInstallationId = null` (because the manager hasn't connected repositories yet).
4. We then create the `User` row and link it to the Organization.
5. The developer can now access the empty dashboard.

### Phase 2: Connecting the Repositories
1. The admin clicks "Connect Repositories" on the dashboard.
2. They authorize our GitHub App on GitHub and select their repositories.
3. GitHub sends a webhook containing the generated `installationId`.
4. Cortex updates the existing `Organization` row, changing `githubInstallationId` from `null` to the active ID.

---

## 5. Security & Access Control: Who sees what?
Cortex scopes all dashboard data to the user's organization. 

* **The Gateway Check:** When a user requests data, the API Gateway inspects their JWT token to find their `orgId` (e.g. `google-uuid`).
* **Database Query Scoping:** Every query is strictly filtered:
  ```typescript
  prisma.reviewJob.findMany({ where: { organizationId: orgId } })
  ```
  A developer from Netflix (`netflix-uuid`) can never see Google's stats because their queries are restricted to Netflix's ID.
* **Collaboration Checks via GitHub:** We use GitHub as the single source of truth for repository access. When a user logs in, we fetch their accessible repositories from GitHub and only display the ones that are *both* connected to Cortex and readable by that specific user on GitHub. This automatically handles private repository permissions.

---

## 6. Preventing Duplicates
If multiple admins try to connect the same repository, duplicates are blocked at three levels:

1. **GitHub Level:** GitHub only allows one installation of our App per account. Clicking it again just prompts the user to "Configure" (edit) the existing one.
2. **Database Level:** We enforce `@unique` constraints on keys like `githubOrgId` and `githubRepoId`. PostgreSQL physically rejects duplicate rows.
3. **Idempotent Webhooks:** When receiving configuration updates from GitHub, we use **Upsert** queries. If a repository already exists, we update its name; if it is new, we create it.

---

## 7. PostgreSQL Schema Isolation
To keep the architecture secure while sharing a single database instance on Neon, we use separate **Postgres Schemas**:

```
PostgreSQL Database
  ├── auth schema (Accessible only by auth_user credentials)
  │     └── tables: users, organizations, refresh_tokens
  │
  └── workflow schema (Accessible only by workflow_user credentials)
        └── tables: review_jobs, job_events
```

Each service connects using distinct credentials restricted to its schema:
* `DATABASE_URL` for Auth Service ends with `?schema=auth`.
* Even if the Auth Service is compromised, the Postgres engine blocks it from reading tables in the `workflow` schema, limiting the blast radius of any security breach.

---

## 8. MVP vs. Post-MVP Evolution
To maintain speed during the MVP phase, we enforce some simplifications that can easily be upgraded later:

* **User to Org Relationship:**
  * *MVP:* 1-to-Many (A user belongs to exactly one organization).
  * *Post-MVP:* Many-to-Many (Developers can belong to multiple workspaces). This is achieved by removing `organizationId` from `User` and adding a `UserOrganization` join table.
