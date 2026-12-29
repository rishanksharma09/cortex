import asyncio
import json
import logging
from typing import Optional
from aiokafka import AIOKafkaConsumer
from pydantic import ValidationError
from src.core.config import settings
from src.domain.pipeline import handle_pr_merged_pipeline, index_repository
from src.domain.schemas import PrMergedEvent, RepositoryConnectedEvent

logger = logging.getLogger(settings.SERVICE_NAME)

_consumer: Optional[AIOKafkaConsumer] = None
_running = False


async def handle_repository_connected(raw_payload: dict) -> None:
    """Validates and handles an 'engineering.repository.connected' event."""
    try:
        event = RepositoryConnectedEvent.model_validate(raw_payload)
    except ValidationError as exc:
        logger.error("Invalid 'engineering.repository.connected' payload: %s", exc)
        return

    await index_repository(
        repo_id=event.repoId,
        installation_id=event.installationId,
        full_name=event.fullName,
        publish_event=True,
    )


async def handle_pr_merged(raw_payload: dict) -> None:
    """Validates and handles an 'engineering.pr.merged' event."""
    try:
        event = PrMergedEvent.model_validate(raw_payload)
    except ValidationError as exc:
        logger.error("Invalid 'engineering.pr.merged' payload: %s", exc)
        return

    await handle_pr_merged_pipeline(event)


async def start_kafka_consumer() -> None:
    """Starts the Kafka consumer loop for repository indexing and merge events."""
    global _consumer, _running
    if _running:
        logger.warning("Kafka consumer is already running")
        return

    topics = ("engineering.repository.connected", "engineering.pr.merged")
    logger.info("Starting Kafka consumer on brokers: %s for topics %s...", settings.KAFKA_BROKERS, topics)
    _consumer = AIOKafkaConsumer(
        *topics,
        bootstrap_servers=settings.KAFKA_BROKERS,
        group_id=settings.KAFKA_GROUP_ID,
        value_deserializer=lambda m: json.loads(m.decode("utf-8")),
        auto_offset_reset="latest",
    )

    try:
        await _consumer.start()
        _running = True
        logger.info("Indexing Kafka consumer listening on %s...", topics)

        async for msg in _consumer:
            if not _running:
                break
            try:
                if msg.topic == "engineering.repository.connected":
                    await handle_repository_connected(msg.value)
                elif msg.topic == "engineering.pr.merged":
                    await handle_pr_merged(msg.value)
                else:
                    logger.warning("Received message on unhandled topic: %s", msg.topic)
            except Exception as exc:
                logger.error("Error processing Kafka message on %s: %s", msg.topic, exc, exc_info=True)
    except asyncio.CancelledError:
        logger.info("Indexing Kafka consumer loop cancelled")
    except Exception as exc:
        logger.critical("Indexing Kafka consumer error: %s", exc, exc_info=True)
    finally:
        await stop_kafka_consumer()


async def stop_kafka_consumer() -> None:
    """Stops the Kafka consumer gracefully."""
    global _consumer, _running
    _running = False
    if _consumer is not None:
        try:
            await _consumer.stop()
        except Exception as exc:
            logger.error("Error stopping Kafka consumer: %s", exc)
        _consumer = None
        logger.info("Indexing Kafka consumer stopped")
