import asyncio
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from src.api.routes import router as indexing_router
from src.core.config import settings
from src.infrastructure.kafka.consumer import start_kafka_consumer, stop_kafka_consumer
from src.infrastructure.kafka.publisher import stop_producer
from src.infrastructure.neo4j.client import close_neo4j_driver, ensure_constraints
from src.infrastructure.qdrant.client import close_qdrant_client, ensure_collection

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(settings.SERVICE_NAME)


class EndpointFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        return not (record.args and len(record.args) >= 3 and record.args[2] == "/metrics")


logging.getLogger("uvicorn.access").addFilter(EndpointFilter())


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await ensure_collection()
    except Exception as exc:
        logger.warning("Qdrant initialization deferred (will retry on first index): %s", exc)

    try:
        await ensure_constraints()
    except Exception as exc:
        logger.warning("Neo4j initialization deferred (will retry on first index): %s", exc)

    consumer_task = asyncio.create_task(start_kafka_consumer())
    yield
    await stop_kafka_consumer()
    await stop_producer()
    await close_qdrant_client()
    await close_neo4j_driver()
    try:
        await consumer_task
    except asyncio.CancelledError:
        pass


app = FastAPI(title="Cortex Indexing Service", lifespan=lifespan)
app.include_router(indexing_router)


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": settings.SERVICE_NAME,
        "configured": {
            "github": settings.is_github_configured,
            "embeddings": settings.is_embeddings_configured,
            "qdrant": settings.is_qdrant_configured,
            "neo4j": settings.is_neo4j_configured,
        },
    }
