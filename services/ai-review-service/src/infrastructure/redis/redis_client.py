import logging
from typing import Optional
from redis.asyncio import Redis
from ...core.config import settings
from ...domain.schemas import ContextBundle, ToolResults

logger = logging.getLogger(settings.SERVICE_NAME)

# Initialize the shared async Redis client instance
redis_client = Redis.from_url(
    settings.REDIS_URL, 
    decode_responses=True
)

async def get_context_bundle(job_id: str) -> Optional[ContextBundle]:
    """
    Fetches the full ContextBundle (git diff, files) from Redis for a given job ID.
    The key name aligns with the Context Service: `bundle:{jobId}:full`.
    """
    key = f"bundle:{job_id}:full"
    try:
        data = await redis_client.get(key)
        if not data:
            logger.warning(f"ContextBundle not found in Redis for key: {key}")
            return None
        return ContextBundle.model_validate_json(data)
    except Exception as e:
        logger.error(f"Error fetching ContextBundle from Redis: {e}", exc_info=True)
        raise

async def get_tool_results(job_id: str) -> Optional[ToolResults]:
    """
    Fetches the static analysis ToolResults from Redis for a given job ID.
    The key name aligns with the Tool Service: `tools:{jobId}`.
    """
    key = f"tools:{job_id}"
    try:
        data = await redis_client.get(key)
        if not data:
            logger.warning(f"ToolResults not found in Redis for key: {key}")
            return None
        return ToolResults.model_validate_json(data)
    except Exception as e:
        logger.error(f"Error fetching ToolResults from Redis: {e}", exc_info=True)
        raise

async def save_review_results(job_id: str, final_review_dict: dict) -> None:
    """
    Saves the final review results to Redis for easy retrieval by downstream services.
    Key: `review:{job_id}:final`
    """
    import json
    key = f"review:{job_id}:final"
    try:
        await redis_client.set(key, json.dumps(final_review_dict), ex=86400)
        logger.info(f"Saved review results to Redis for key {key}")
    except Exception as e:
        logger.error(f"Error saving review results to Redis for key {key}: {e}", exc_info=True)

