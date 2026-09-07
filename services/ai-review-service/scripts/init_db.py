import asyncio
import logging
from sqlalchemy import text
from src.core.config import settings
from src.infrastructure.database.models import Base
from src.infrastructure.database.session import engine

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("init_db")

async def init_db():
    """
    Initializes the database schema 'ai_svc' and creates all required tables.
    """
    if not engine:
        logger.error("DATABASE_URL is not set or invalid in .env! Cannot initialize database.")
        return

    logger.info("Connecting to database...")
    async with engine.begin() as conn:
        logger.info("Ensuring schema 'ai_svc' exists...")
        await conn.execute(text("CREATE SCHEMA IF NOT EXISTS ai_svc;"))
        
        logger.info("Creating all tables in schema 'ai_svc'...")
        await conn.run_sync(Base.metadata.create_all)
        
    logger.info("Database schema and tables initialized successfully!")

if __name__ == "__main__":
    asyncio.run(init_db())
