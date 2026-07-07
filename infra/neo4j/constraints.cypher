// Neo4j constraints and indexes
// Run this after Neo4j is running: make init

// ─── Uniqueness Constraints ────────────────────────────────────────────────────
CREATE CONSTRAINT repo_id IF NOT EXISTS
  FOR (r:Repository) REQUIRE r.repositoryId IS UNIQUE;

CREATE CONSTRAINT service_id IF NOT EXISTS
  FOR (s:Service) REQUIRE s.serviceId IS UNIQUE;

CREATE CONSTRAINT file_path IF NOT EXISTS
  FOR (f:File) REQUIRE (f.repositoryId, f.path) IS UNIQUE;

CREATE CONSTRAINT developer_username IF NOT EXISTS
  FOR (d:Developer) REQUIRE d.githubUsername IS UNIQUE;

// ─── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX repo_org IF NOT EXISTS
  FOR (r:Repository) ON (r.organizationId);

CREATE INDEX service_repo IF NOT EXISTS
  FOR (s:Service) ON (s.repositoryId);

CREATE INDEX file_repo IF NOT EXISTS
  FOR (f:File) ON (f.repositoryId);

CREATE INDEX node_freshness IF NOT EXISTS
  FOR (n:Service) ON (n.lastVerifiedAt);
