import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI
import uvicorn
from src.infrastructure.kafka.consumer import start_kafka_consumer, stop_kafka_consumer
from src.infrastructure.kafka.publisher import stop_producer
from src.api.routes import router as reviews_router

import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)

class EndpointFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        return record.args and len(record.args) >= 3 and record.args[2] != "/metrics"

logging.getLogger("uvicorn.access").addFilter(EndpointFilter())

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Start the background task for the Kafka consumer
    consumer_task = asyncio.create_task(start_kafka_consumer())
    yield
    # Stop the consumer loop gracefully on shutdown
    await stop_kafka_consumer()
    # Stop the producer/publisher gracefully on shutdown
    await stop_producer()
    try:
        await consumer_task
    except asyncio.CancelledError:
        pass

app = FastAPI(title="AI Review Service", lifespan=lifespan)
app.include_router(reviews_router)

@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "ai-review-service"}


if __name__ == "__main__":
    uvicorn.run("src.main:app", host="0.0.0.0", port=8007, reload=True)
