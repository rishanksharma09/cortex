import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional
from aiokafka import AIOKafkaProducer
from src.core.config import settings

logger = logging.getLogger(settings.SERVICE_NAME)

_producer: Optional[AIOKafkaProducer] = None


async def start_producer() -> None:
    """Starts the shared Kafka producer."""
    global _producer
    if _producer is None:
        logger.info("Connecting indexing-service Kafka producer to %s...", settings.KAFKA_BROKERS)
        _producer = AIOKafkaProducer(
            bootstrap_servers=settings.KAFKA_BROKERS,
            value_serializer=lambda v: json.dumps(v).encode("utf-8"),
        )
        await _producer.start()
        logger.info("Kafka producer connected successfully")


async def stop_producer() -> None:
    """Stops the shared Kafka producer gracefully."""
    global _producer
    if _producer is not None:
        await _producer.stop()
        _producer = None
        logger.info("Kafka producer stopped")


async def get_producer() -> AIOKafkaProducer:
    global _producer
    if _producer is None:
        await start_producer()
    return _producer


async def publish_repository_indexed(
    repo_id: str,
    status: Literal["COMPLETED", "FAILED"],
    last_indexed_sha: Optional[str] = None,
) -> None:
    """
    Publishes 'engineering.repository.indexed' matching workflow-service's
    RepositoryIndexedSchema ({ repoId, status: 'COMPLETED' | 'FAILED', lastIndexedSha? }).
    """
    producer = await get_producer()
    topic = "engineering.repository.indexed"

    payload: dict = {
        "eventId": str(uuid.uuid4()),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": 1,
        "repoId": str(repo_id),
        "status": status,
    }
    if last_indexed_sha:
        payload["lastIndexedSha"] = last_indexed_sha

    key_bytes = str(repo_id).encode("utf-8")
    await producer.send_and_wait(topic, value=payload, key=key_bytes)
    logger.info(
        "Published '%s' event for repoId=%s (status=%s)",
        topic,
        repo_id,
        status,
    )

