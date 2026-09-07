import logging
from collections.abc import AsyncGenerator
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import declarative_base
from ...core.config import settings

logger = logging.getLogger(settings.SERVICE_NAME)

engine = (
    create_async_engine(
        settings.async_database_url,
        echo=False,
        pool_pre_ping=True,
    )
    if settings.async_database_url
    else None
)

async_session_factory = (
    async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    if engine
    else None
)

Base = declarative_base()

async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """
    Asynchronous generator to yield a database session.
    Handles commit on success, rollback on exception, and session closing.
    """
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception as e:
            logger.error(f"Database transaction error: {e}", exc_info=True)
            await session.rollback()
            raise
        finally:
            await session.close()
