-- PostgreSQL initialization script
-- Creates one schema per service to enforce database ownership boundaries

-- Each service connects to its own schema:
-- auth-service    → search_path=auth
-- workflow-service → search_path=workflow
-- github-service  → search_path=github_svc
-- ai-review-service → search_path=ai_review

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS workflow;
CREATE SCHEMA IF NOT EXISTS github_svc;
CREATE SCHEMA IF NOT EXISTS ai_review;

-- Grant schema ownership to the cortex user
GRANT ALL ON SCHEMA auth TO cortex;
GRANT ALL ON SCHEMA workflow TO cortex;
GRANT ALL ON SCHEMA github_svc TO cortex;
GRANT ALL ON SCHEMA ai_review TO cortex;
