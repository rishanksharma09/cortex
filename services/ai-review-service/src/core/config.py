from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    SERVICE_NAME: str = "ai-review-service"
    LOG_LEVEL: str = "INFO"
    
    # Redis configuration
    REDIS_URL: str = "redis://localhost:6379"
    
    # Kafka configuration
    KAFKA_BROKERS: str = "localhost:9092"
    
    # Database configuration
    DATABASE_URL: str = "postgresql://ai_user:CortexAi#33@localhost:5432/cortex?schema=ai_svc"
    
    # LLM configuration
    GOOGLE_API_KEY: str = ""

    @property
    def async_database_url(self) -> str:
        url = self.DATABASE_URL
        if url.startswith("postgresql://"):
            url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        return url

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()
