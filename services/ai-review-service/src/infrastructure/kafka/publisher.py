import json
import logging
import uuid
from datetime import datetime, timezone
from aiokafka import AIOKafkaProducer
from src.core.config import settings

logger = logging.getLogger("ai-review-service")


_producer = None

async def start_producer():
    """Starts the Kafka producer."""
    global _producer
    if _producer is None:
        logger.info(f"Connecting to Kafka brokers at {settings.KAFKA_BROKERS}...")
        _producer = AIOKafkaProducer(
            bootstrap_servers=settings.KAFKA_BROKERS,
            value_serializer=lambda v: json.dumps(v).encode("utf-8")
        )
        await _producer.start()
        logger.info("Kafka producer connected successfully")

async def stop_producer():
    """Stops the Kafka producer."""
    global _producer
    if _producer is not None:
        logger.info("Stopping Kafka producer...")
        await _producer.stop()
        _producer = None
        logger.info("Kafka producer stopped")

async def get_producer() -> AIOKafkaProducer:
    """Gets the active Kafka producer, starting it if not already running."""
    global _producer
    if _producer is None:
        await start_producer()
    return _producer

async def publish_review_completed(
    job_id: str,
    repo_id: str,
    pr_number: int,
    risk_score: int,
    findings_count: int
):
    """
    Publishes an engineering.review.completed event to Kafka.
    Matches standard fields from workflow-service (jobId, repoId, prNumber, etc.)
    """
    producer = await get_producer()
    topic = "engineering.review.completed"
    
    payload = {
        "eventId": str(uuid.uuid4()),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": 1,
        "jobId": job_id,
        "repoId": str(repo_id),
        "prNumber": int(pr_number),
        "riskScore": int(risk_score),
        "findingsCount": int(findings_count),
        "reviewRef": f"postgres:findings:{job_id}"
    }
    
    try:
        key_bytes = str(repo_id).encode("utf-8") if repo_id else None
        await producer.send_and_wait(topic, value=payload, key=key_bytes)
        logger.info(f"Published engineering.review.completed event successfully for job {job_id}")
    except Exception as e:
        logger.error(f"Failed to publish engineering.review.completed event for job {job_id}: {e}", exc_info=True)
        raise
