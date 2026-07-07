#!/bin/bash
# Initialize Qdrant vector collections for Cortex
# Run this after Qdrant is running: make init

QDRANT_URL="${QDRANT_URL:-http://localhost:6333}"

echo "Creating Qdrant collections..."

# repository_documents — READMEs, ADRs, wikis, coding standards, API docs
curl -s -X PUT "$QDRANT_URL/collections/repository_documents" \
  -H "Content-Type: application/json" \
  -d '{
    "vectors": {
      "size": 768,
      "distance": "Cosine"
    }
  }'
echo " → repository_documents created"

# pull_request_summaries — summaries of merged PRs
curl -s -X PUT "$QDRANT_URL/collections/pull_request_summaries" \
  -H "Content-Type: application/json" \
  -d '{
    "vectors": {
      "size": 768,
      "distance": "Cosine"
    }
  }'
echo " → pull_request_summaries created"

# incident_summaries — historical incident reports
curl -s -X PUT "$QDRANT_URL/collections/incident_summaries" \
  -H "Content-Type: application/json" \
  -d '{
    "vectors": {
      "size": 768,
      "distance": "Cosine"
    }
  }'
echo " → incident_summaries created"

echo ""
echo "All Qdrant collections initialized."
