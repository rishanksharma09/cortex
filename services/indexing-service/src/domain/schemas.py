from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


DocKind = Literal["adr", "readme", "contributing", "docs", "config"]


class DocumentChunk(BaseModel):
    """A single chunk extracted from repository documentation or config."""

    repository_id: str
    path: str
    heading: str
    kind: DocKind
    chunk_index: int
    sha: str
    text: str


class ParsedFile(BaseModel):
    """File-level metadata extracted from AST parsing (no raw source stored)."""

    repository_id: str
    path: str
    language: Literal["python", "typescript", "javascript"]
    is_test: bool = False
    symbols: List[str] = Field(default_factory=list)
    sha: str


class ImportEdge(BaseModel):
    """Directed internal file dependency: source imports target."""

    source: str
    target: str


class GraphContext(BaseModel):
    """Blast radius and dependency graph context for changed PR files."""

    impactedFiles: List[str] = Field(default_factory=list)
    totalImpactedCount: int = 0
    dependencies: List[str] = Field(default_factory=list)
    relatedTests: List[str] = Field(default_factory=list)
    degraded: bool = False
    reason: Optional[str] = None


class RepositoryConnectedEvent(BaseModel):
    """Matches payload published by github-service to 'engineering.repository.connected'."""

    installationId: str
    repoId: str
    fullName: str
    repoName: Optional[str] = None
    timestamp: Optional[str] = None

    @field_validator("installationId", "repoId", mode="before")
    @classmethod
    def coerce_id_to_str(cls, value: object) -> str:
        text = str(value).strip()
        if not text.isdigit():
            raise ValueError(f"Expected numeric ID, got: {value!r}")
        return text

    @field_validator("fullName")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        parts = value.strip().split("/")
        if len(parts) != 2 or not all(parts):
            raise ValueError(f"Expected 'owner/repo' format, got: {value!r}")
        return value.strip()


class PrMergedEvent(BaseModel):
    """Matches payload published by github-service to 'engineering.pr.merged'."""

    eventId: Optional[str] = None
    timestamp: Optional[str] = None
    version: Optional[int] = None
    repoId: str
    repoFullName: str
    prNumber: int = Field(..., gt=0)
    mergedSha: str = ""
    installationId: str
    prTitle: Optional[str] = None
    prBody: Optional[str] = None
    author: Optional[str] = None
    baseBranch: Optional[str] = None
    headBranch: Optional[str] = None

    @field_validator("installationId", "repoId", mode="before")
    @classmethod
    def coerce_id_to_str(cls, value: object) -> str:
        text = str(value).strip()
        if not text.isdigit():
            raise ValueError(f"Expected numeric ID, got: {value!r}")
        return text

    @field_validator("repoFullName")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        parts = value.strip().split("/")
        if len(parts) != 2 or not all(parts):
            raise ValueError(f"Expected 'owner/repo' format, got: {value!r}")
        return value.strip()


class IndexRequest(BaseModel):
    """Manual indexing trigger via POST /index."""

    repoId: str = Field(..., description="GitHub repository numeric ID")
    installationId: str = Field(..., description="GitHub App installation numeric ID")
    fullName: str = Field(..., description="Repository full name in 'owner/repo' format")

    @field_validator("repoId", "installationId", mode="before")
    @classmethod
    def coerce_id_to_str(cls, value: object) -> str:
        text = str(value).strip()
        if not text.isdigit():
            raise ValueError(f"Expected numeric ID, got: {value!r}")
        return text

    @field_validator("fullName")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        parts = value.strip().split("/")
        if len(parts) != 2 or not all(parts):
            raise ValueError(f"Expected 'owner/repo' format, got: {value!r}")
        return value.strip()


class IndexResult(BaseModel):
    """Result of indexing a single repository."""

    repoId: str
    fullName: str
    status: Literal["COMPLETED", "FAILED"]
    lastIndexedSha: Optional[str] = None
    filesProcessed: int = 0
    chunksIndexed: int = 0
    staleDeleted: int = 0
    codeFilesIndexed: int = 0
    importEdgesIndexed: int = 0
    staleFilesDeleted: int = 0
    graphDegraded: bool = False
    graphError: Optional[str] = None
    error: Optional[str] = None


class MemoryQueryRequest(BaseModel):
    """Semantic search + dependency graph request for RAG retrieval (used by context-service)."""

    repoId: str = Field(..., description="GitHub repository numeric ID to scope search to")
    queryText: str = Field(..., min_length=1, max_length=8000)
    changedFiles: List[str] = Field(default_factory=list, description="PR changed file paths for graph lookup")
    limit: int = Field(default=6, ge=1, le=20)
    prLimit: int = Field(default=3, ge=0, le=10)
    graphLimit: int = Field(default=25, ge=1, le=50)
    scoreThreshold: float = Field(default=0.35, ge=0.0, le=1.0)
    kinds: Optional[List[DocKind]] = Field(default=None)

    @field_validator("repoId", mode="before")
    @classmethod
    def coerce_repo_id(cls, value: object) -> str:
        text = str(value).strip()
        if not text.isdigit():
            raise ValueError(f"Expected numeric repoId, got: {value!r}")
        return text


class MemoryDocResult(BaseModel):
    """A single document chunk returned from Qdrant semantic search."""

    id: str
    score: float
    path: str
    heading: str
    kind: str
    sha: str
    text: str


class PrSummaryResult(BaseModel):
    """A single merged PR summary returned from Qdrant pull_request_summaries."""

    id: str
    score: float
    prNumber: int
    title: str = ""
    author: str = ""
    mergedSha: str = ""
    files: List[str] = Field(default_factory=list)
    summary: str = ""


class MemoryQueryResponse(BaseModel):
    """Response from POST /memory/query."""

    repoId: str
    docs: List[MemoryDocResult] = Field(default_factory=list)
    prSummaries: List[PrSummaryResult] = Field(default_factory=list)
    graph: GraphContext = Field(default_factory=GraphContext)
    degraded: bool = False
    reason: Optional[str] = None

