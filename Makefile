# Makefile for Cortex — AI Engineering Platform

.PHONY: help dev infra proto init test lint logs clean

# Default target
help:
	@echo ""
	@echo "  Cortex — AI Engineering Platform"
	@echo ""
	@echo "  Usage: make <command>"
	@echo ""
	@echo "  Commands:"
	@echo "    dev      Start the full platform (all services + infra)"
	@echo "    infra    Start infrastructure only (DBs, Kafka, Jaeger)"
	@echo "    init     Initialize Kafka topics, DB schemas, Neo4j, Qdrant"
	@echo "    proto    Regenerate gRPC stubs from .proto files"
	@echo "    test     Run all service tests"
	@echo "    lint     Lint all services"
	@echo "    logs     Tail logs from all services"
	@echo "    clean    Stop and remove all containers and volumes"
	@echo ""

# Start the full platform
dev:
	docker compose -f infra/docker-compose.yml up --build

# Start only infrastructure (use when developing a single service locally)
infra:
	docker compose -f infra/docker-compose.infra.yml up -d

# Stop infrastructure
infra-down:
	docker compose -f infra/docker-compose.infra.yml down

# Stop infrastructure and wipe all data (fresh start)
infra-clean:
	docker compose -f infra/docker-compose.infra.yml down -v

# Initialize all infrastructure resources after first boot
init:
	@echo "Creating Kafka topics..."
	bash infra/kafka/topics.sh
	@echo "Initializing Qdrant collections..."
	bash infra/qdrant/init_collections.sh
	@echo "Applying Neo4j constraints..."
	cat infra/neo4j/constraints.cypher | docker exec -i cortex-neo4j cypher-shell -u neo4j -p cortex
	@echo "Done. Platform is ready."

# Regenerate gRPC Python stubs from .proto files
proto:
	@echo "Generating gRPC stubs from shared/proto/..."
	python -m grpc_tools.protoc \
		-I shared/proto \
		--python_out=shared/proto/generated \
		--grpc_python_out=shared/proto/generated \
		shared/proto/auth.proto \
		shared/proto/workflow.proto
	@echo "Stubs generated in shared/proto/generated/"

# Run tests across all services
test:
	@for service in services/*/; do \
		echo "Testing $$service..."; \
		$(MAKE) -C $$service test 2>/dev/null || true; \
	done

# Lint all services
lint:
	@for service in services/*/; do \
		echo "Linting $$service..."; \
		$(MAKE) -C $$service lint 2>/dev/null || true; \
	done

# Tail logs from all running services
logs:
	docker compose -f infra/docker-compose.yml logs -f

# Stop everything and remove containers + volumes
clean:
	docker compose -f infra/docker-compose.yml down -v
	docker compose -f infra/docker-compose.infra.yml down -v
