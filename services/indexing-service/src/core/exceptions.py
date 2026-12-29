class IndexingError(Exception):
    """Base error for indexing-service failures."""


class GitCloneError(IndexingError):
    """Raised when minting a GitHub token or cloning a repository fails."""


class EmbeddingError(IndexingError):
    """Raised when generating embeddings fails or returns an invalid dimension."""


class VectorStoreError(IndexingError):
    """Raised when Qdrant operations fail."""


class GraphStoreError(IndexingError):
    """Raised when Neo4j graph operations fail."""

