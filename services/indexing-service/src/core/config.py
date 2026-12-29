from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    SERVICE_NAME: str = "indexing-service"
    LOG_LEVEL: str = "INFO"
    PORT: int = 8006

    # Kafka configuration
    KAFKA_BROKERS: str = "localhost:9092"
    KAFKA_GROUP_ID: str = "indexing-service-group"

    # GitHub App credentials (for shallow cloning private/public repos)
    GITHUB_APP_ID: str = ""
    GITHUB_PRIVATE_KEY: str = ""

    # Google Gemini embedding configuration
    GOOGLE_API_KEY: str = ""
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-001"
    EMBEDDING_DIMENSION: int = 768
    EMBEDDING_BATCH_SIZE: int = 50

    # Qdrant configuration
    QDRANT_URL: str = ""
    QDRANT_API_KEY: str = ""
    QDRANT_DOCS_COLLECTION: str = "repository_documents"
    QDRANT_PR_SUMMARIES_COLLECTION: str = "pull_request_summaries"
    QDRANT_TIMEOUT_SECONDS: float = 15.0

    # Neo4j configuration (AST dependency graph)
    NEO4J_URI: str = ""
    NEO4J_USER: str = "neo4j"
    NEO4J_PASSWORD: str = ""
    NEO4J_DATABASE: str = "neo4j"
    NEO4J_TIMEOUT_SECONDS: float = 10.0

    # Repository cloning & chunking limits
    CLONE_BASE_DIR: str = "/tmp/cortex-repos"
    CLONE_TIMEOUT_SECONDS: int = 120
    MAX_FILE_BYTES: int = 204_800  # 200 KB
    MAX_CHUNK_CHARS: int = 2400
    CHUNK_OVERLAP_CHARS: int = 250
    MAX_CHUNKS_PER_REPO: int = 500
    MAX_CODE_FILES_PER_REPO: int = 1000
    MAX_SYMBOLS_PER_FILE: int = 50
    MAX_GRAPH_RESULTS: int = 25

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def normalized_github_private_key(self) -> str:
        """Converts escaped literal '\\n' sequences from .env strings into real newlines."""
        return self.GITHUB_PRIVATE_KEY.replace("\\n", "\n")

    @property
    def is_github_configured(self) -> bool:
        return bool(self.GITHUB_APP_ID.strip() and self.GITHUB_PRIVATE_KEY.strip())

    @property
    def is_embeddings_configured(self) -> bool:
        return bool(self.GOOGLE_API_KEY.strip())

    @property
    def is_qdrant_configured(self) -> bool:
        return bool(self.QDRANT_URL.strip())

    @property
    def is_neo4j_configured(self) -> bool:
        return bool(self.NEO4J_URI.strip() and self.NEO4J_USER.strip() and self.NEO4J_PASSWORD.strip())


settings = Settings()

