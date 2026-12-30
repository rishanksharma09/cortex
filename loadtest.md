# Cortex Load Test & Benchmark Results

All metrics below were measured directly against the local Docker Compose deployment of Cortex (`api-gateway` on port `8000` and live end-to-end pipeline runs). No synthetic or estimated figures are included.

**Environment**
- Deployment: Local Docker Compose (single container per service)
- Load generator: `autocannon`
- Date: `2026-12-30`

---

## 1. API Gateway — Baseline Throughput (`GET /api/v1/health`)

Run after moving `/api/v1/health` above `globalRateLimiter` (standard practice for health probes).

- **Command:** `npx autocannon -c 50 -d 30 http://localhost:8000/api/v1/health`
- **Duration:** `30.1s` (30 samples)
- **Concurrency:** `50` connections
- **Total Requests:** `40k` requests (`42.2 MB` read)
- **Success Rate:** `100%` (`2xx` — zero non-2xx responses)

| Metric | 2.5% / 1% | Median (50%) | Average | 97.5% | p99 | Stdev | Max / Min |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Latency** | `23 ms` | `33 ms` | `36.95 ms` | `66 ms` | `74 ms` | `22.87 ms` | Max `1,388 ms` |
| **Req/Sec** | `601` | `1,330` | `1,335.54` | `1,669` | — | `249.48` | Min `601` |
| **Bytes/Sec** | `633 kB` | `1.40 MB` | `1.41 MB` | `1.76 MB` | — | `263 kB` | Min `633 kB` |

---

## 2. API Gateway — Redis Rate Limiter Burst Test (`GET /api/v1/health`)

Run *before* exempting `/api/v1/health` from `globalRateLimiter` (`30 req/min` per IP backed by Redis `ratelimit:global:`).

- **Command:** `npx autocannon -c 50 -d 30 http://localhost:8000/api/v1/health`
- **Duration:** `30.2s` (30 samples)
- **Concurrency:** `50` connections
- **Total Requests:** `37,949` (`44.7 MB` read)
- **Allowed (`2xx`):** `30` (exact 30 req/min limit enforced)
- **Throttled (`non-2xx` / `429`):** `37,919` (`99.92%` of excess burst blocked cleanly with zero errors/crashes)

| Metric | 2.5% / 1% | Median (50%) | Average | 97.5% | p99 | Stdev | Max / Min |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Latency** | `27 ms` | `37 ms` | `39.16 ms` | `62 ms` | `72 ms` | `24.03 ms` | Max `1,242 ms` |
| **Req/Sec** | `432` | `1,293` | `1,264.97` | `1,511` | — | `195.76` | Min `432` |
| **Bytes/Sec** | `508 kB` | `1.52 MB` | `1.49 MB` | `1.78 MB` | — | `231 kB` | Min `508 kB` |

---

## 3. Observed End-to-End PR Review Runs (`rishanksharma09/test-cortex-repo`)

### PR #3 (`jobId: 5670d2b7-f940-46a6-80d2-2d325b71bb6a`) — Pipeline Baseline
- **Total Time (webhook → GitHub review posted):** `~47 s`
- **Stage Breakdown (from container logs):**
  - `github-service` (webhook verify + Neon upsert + Kafka publish): `~3.3 s`
  - `workflow-service` (job creation + Kafka publish): `~3.2 s`
  - `context-service` (PR diff + metadata + Redis bundle): `~1.9 s`
  - `tool-service` (download + Semgrep scan + cleanup): `~11.7 s`
  - `ai-review-service` (Gemini 2.5 Flash agents ~`4 s` + Neon save ~`11.6 s`): `~15.7 s`
  - `github-service` (fetch report + post review #`6514660437`): `~11.0 s`
- **Result:** Risk Score `85/100`, `3` inline GitHub diff comments (`0` fallback summary findings)

### PR #4 (`jobId: e70d34b9-b853-445d-b964-7464d19cf55a`) — With Docs RAG (Qdrant)
- **Total Time (`startedAt` → `updatedAt`):** `~36 s` (`17:22:01Z` → `17:22:37Z`)
- **Result:** Risk Score `95/100`, `6` findings citing `REPO_DOC` (`docs/security-standards.md`, `docs/adr/001-authentication.md`, `docs/adr/002-database-and-sql.md`, `docs/testing-guide.md`), `SEMGREP_FINDING`, and `MISSING_TEST`

### Cortex Self-Review — `rishanksharma09/cortex` PR #1 (`jobId: 3c101645-66fe-486a-b944-3999dc37f884`)
Full end-to-end dogfood test on Cortex itself modifying `services/github-service/src/infrastructure/kafka/kafka.client.ts` (renamed `producer` → `kafkaProducer`, added `eval()` + secret logging + untested helper).

- **GitHub Review ID:** `#6564229373` (`3` inline diff comments, `0` fallback summary items)
- **Risk Score:** `95/100` (`1 CRITICAL`, `2 HIGH`)
- **Context & Memory Retrieval (`context-service`):**
  - `docs=6` from Qdrant (`docsDegraded: false`)
  - `impactedFiles=5`, `dependencies=3` from Neo4j (`graphDegraded: false`)
  - `callerFilesFetched=5` live caller files fetched from GitHub at PR head SHA in `~1.3 s` (`17:52:15.291Z` → `17:52:16.580Z`)
- **Tool Scan (`tool-service`):** Semgrep scan + cleanup in `~8.6 s`
- **AI Review (`ai-review-service`):** Gemini `2.5 Flash` (auto-retried a transient HTTP `503 UNAVAILABLE` in `1.5s`) — `~17.6 s` agents + consensus, `~5.8 s` Neon save
- **GitHub Publish (`github-service`):** Fetched canonical report + posted 3 inline comments in `~12.4 s`
- **Findings verified live:**
  1. `CRITICAL · SECURITY` (line `57`): `SEMGREP_FINDING` (`eval()` code injection) + `CODE_SMELL` (`env.GITHUB_WEBHOOK_SECRET` logging)
  2. `HIGH · ARCHITECTURE` (line `12`): `DEPENDENCY_GRAPH` — flagged renaming `producer` → `kafkaProducer` breaking `installations.service.ts`, `pipeline.publisher.ts`, and `webhooks.service.ts`, quoting the exact broken import statement
  3. `HIGH · TESTING` (line `56`): `DEPENDENCY_GRAPH` — flagged new helper function without unit/integration tests
- **Operational note:** On cold startup before Kafka finished booting, `ai-review-service`'s consumer exited without retrying; restarting `cortex-ai-review-service` reconnected it and immediately consumed the queued `engineering.tools.completed` message.

---

## 4. `PRTriageRouter` — Deterministic LLM Call Reduction (`cortex` Git History)

Run directly against `services/ai-review-service/src/domain/router.py` across all real commits in `git log`.

- **Commits analyzed:** `43`
- **Specialist distribution (`0 / 1 / 2 / 3` agents):** `3` / `0` / `0` / `40`
- **Fully skipped (docs-only, 0 LLM calls incl. Consensus):** `3` (`7.0%`)
- **Specialist agent calls:** `120 / 129` (**`7.0%` saved**)
- **Total LLM calls (incl. Consensus):** `160 / 172` (**`7.0%` saved**)

*(Note: this repo is heavily backend-code dominated — `40/43` commits modified source files. Repositories with higher ratios of docs/config/test-only PRs skip a larger share of LLM calls.)*

---

## 5. Hybrid RAG + Graph Query Latency (`POST /memory/query`)

Live calls to `indexing-service` (`http://localhost:8006/memory/query`) combining **Gemini query embedding** + parallel **Qdrant** (`repository_documents` + `pull_request_summaries`) + **Neo4j** (1-hop `IMPORTS` blast-radius lookup).

- **Target repo:** `rishanksharma09/test-cortex-repo` (`repoId: 1334993050`)
- **Changed files passed:** `["src/auth/jwt.ts", "auth_service.py"]`
- **Sample count:** `15` queries (`docs=1`, `prs=0`, `impacted=1` returned on every query)

| Subset | Min | Median | Average | p95 | Max |
|---|---:|---:|---:|---:|---:|
| **All queries (`n=15`, incl. cold start)** | `426.2 ms` | `495.1 ms` | `719.5 ms` | `3,730.4 ms` | `3,730.4 ms` |
| **Warm queries (`n=14`, excl. 1st cold call)** | `426.2 ms` | `485.7 ms` | `504.4 ms` | `698.1 ms` | `698.1 ms` |

*(Includes the external Gemini embedding API round-trip; cold start on the first call was `3,730.4 ms`.)*

---

## 6. Real Repository Indexing (`rishanksharma09/cortex`)

Full end-to-end indexing of Cortex itself (`repoId: 1292510319`, `sha: fa80bfeb`) via `POST /index` into local **Qdrant** (`repository_documents`) and **Neo4j** (`File` / `IMPORTS` AST graph).

- **Total wall-clock time:** `276.2 s` (`~4.6 min`, `17:36:31Z` → `17:41:07Z`) — **mostly waiting on Gemini Free Tier quota** (`100` embeddings/min, auto-retried on HTTP `429`)
- **Non-rate-limited processing breakdown (from container logs):**
  - Shallow clone + Markdown discovery/chunking: `~2.9 s`
  - Qdrant upsert (`468` × `768`-dim vectors, 5 batches): `~0.3 s`
  - Neo4j AST parse + batch `UNWIND` sync: `~2.1 s`
- **Indexed artifacts (verified live in Qdrant & Neo4j):**
  - **Doc files processed:** `49`
  - **Doc chunks embedded & stored (Qdrant):** `468`
  - **Code files parsed with `tree-sitter` (Neo4j):** `230` (Python / TypeScript / JavaScript)
  - **Internal AST `IMPORTS` edges (Neo4j):** `323`
  - **Workflow status:** `COMPLETED` (`engineering.repository.indexed` published & consumed)

---

## 7. Real-Scale Query Benchmarks (`rishanksharma09/cortex`, `repoId: 1292510319`)

### Pure Local Neo4j 1-Hop Blast-Radius Query (`PROFILE`)
Query: `MATCH (caller:File {repositoryId:'1292510319'})-[:IMPORTS]->(f:File {repositoryId:'1292510319'}) WHERE f.path IN ['services/github-service/src/infrastructure/kafka/kafka.client.ts'] RETURN caller.path;`

- **Rows returned:** `5` exact callers (`webhooks.service.ts`, `pipeline.publisher.ts`, `pipeline.consumer.ts`, `installations.service.ts`, `server.ts`)
- **DB Hits:** `27` · **Memory:** `64 bytes` · **Runtime:** `SLOTTED`
- **Query time:** **`4 ms` warm** (`122 ms` cold query-plan compilation)

### Hybrid `POST /memory/query` (Gemini Embedding + Parallel Qdrant + Neo4j)
Run across `10` engineering queries against **`468` Qdrant chunks**, **`230` Neo4j files**, and **`323` AST `IMPORTS` edges** (every query returned `docs=6` plus real caller/dependency lists):

| Subset | Min | Median | Average | p95 | Max |
|---|---:|---:|---:|---:|---:|
| **All queries (`n=10`, incl. cold start)** | `424.9 ms` | `448.3 ms` | `574.7 ms` | `1,022.5 ms` | `1,022.5 ms` |
| **Warm queries (`n=9`)** | `424.9 ms` | `448.1 ms` | `525.0 ms` | `833.6 ms` | `833.6 ms` |

*(Second warm run on `test-cortex-repo` (`repoId: 1334993050`, `n=15`): min `422.2 ms`, median `499.1 ms`, avg `528.3 ms`, max `1,013.0 ms`.)*

---

## 8. Additional Benchmarks (Pending)

Record future measurements here:
- [ ] Diff-only vs RAG + AST Graph seeded bug detection comparison
- [ ] Sustained `api-gateway` load test (`-c 50 -d 120` / `-c 100 -d 30`)
