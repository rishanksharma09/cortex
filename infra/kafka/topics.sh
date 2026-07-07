#!/bin/bash
# Create all Kafka topics for the Cortex platform
# Run this after Kafka is running: make init

KAFKA_BROKER="${KAFKA_BROKERS:-localhost:9092}"
PARTITIONS=3
REPLICATION=1

topics=(
  "engineering.repository.connected"
  "engineering.repository.indexed"
  "engineering.pr.opened"
  "engineering.pr.merged"
  "engineering.review.created"
  "engineering.context.bundle.ready"
  "engineering.tools.completed"
  "engineering.review.completed"
  "engineering.review.published"
  "engineering.feedback.received"

  # Dead Letter Topics
  "engineering.repository.connected.dlt"
  "engineering.review.created.dlt"
  "engineering.context.bundle.ready.dlt"
  "engineering.tools.completed.dlt"
  "engineering.review.completed.dlt"
  "engineering.pr.merged.dlt"
)

for topic in "${topics[@]}"; do
  echo "Creating topic: $topic"
  docker exec cortex-kafka kafka-topics.sh \
    --bootstrap-server "$KAFKA_BROKER" \
    --create \
    --topic "$topic" \
    --partitions $PARTITIONS \
    --replication-factor $REPLICATION \
    --if-not-exists
done

echo ""
echo "All Kafka topics created successfully."
