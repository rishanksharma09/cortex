from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    SERVICE_NAME: str = "ai-review-service"
    LOG_LEVEL: str = "INFO"
    
    # Redis configuration
    REDIS_URL: str = "redis://localhost:6379"
    
    # Kafka configuration
    KAFKA_BROKERS: str = "localhost:9092"
    
    # Database configuration (leave empty if not using PostgreSQL or configure via .env)
    DATABASE_URL: str = ""
    
    # LLM configuration
    GOOGLE_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"

    @property
    def async_database_url(self) -> str:
        if not self.DATABASE_URL:
            return ""
        url = self.DATABASE_URL
        if url.startswith("postgresql://"):
            url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        # Convert sslmode to ssl for asyncpg compatibility
        url = url.replace("sslmode=require", "ssl=require").replace("sslmode=prefer", "ssl=prefer")
        if "?" in url:
            base, query = url.split("?", 1)
            params = [
                p for p in query.split("&") 
                if not p.startswith("schema=") and not p.startswith("channel_binding=")
            ]
            url = base + ("?" + "&".join(params) if params else "")
        return url

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()
