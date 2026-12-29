from typing import List, Optional, Any
from pydantic import BaseModel, Field

# ---------------------------------------------------------
# INPUT SCHEMAS (Data read from Redis)
# ---------------------------------------------------------

class MemoryDoc(BaseModel):
    """A single repository doc/ADR chunk returned by indexing-service."""
    id: str = ""
    score: float = 0.0
    path: str
    heading: str = ""
    kind: str = "docs"
    sha: str = ""
    text: str


class GraphContext(BaseModel):
    """AST dependency graph context (blast radius, deps, related tests) from Neo4j."""
    impactedFiles: List[str] = Field(default_factory=list)
    totalImpactedCount: int = 0
    dependencies: List[str] = Field(default_factory=list)
    relatedTests: List[str] = Field(default_factory=list)
    degraded: bool = False
    reason: Optional[str] = None


class ImpactedFileCode(BaseModel):
    """Live source code for an impacted caller file fetched by context-service."""
    path: str
    content: str
    truncated: bool = False


class PrSummaryDoc(BaseModel):
    """A past merged PR summary retrieved from Qdrant pull_request_summaries."""
    id: str = ""
    score: float = 0.0
    prNumber: int = 0
    title: str = ""
    author: str = ""
    mergedSha: str = ""
    files: List[str] = Field(default_factory=list)
    summary: str = ""


class MemoryBundle(BaseModel):
    """RAG memory + past PR summaries + AST dependency graph attached by context-service."""
    docs: List[MemoryDoc] = Field(default_factory=list)
    pr_summaries: List[PrSummaryDoc] = Field(default_factory=list)
    graph: Optional[GraphContext] = None
    impacted_files_code: List[ImpactedFileCode] = Field(default_factory=list)
    degraded: bool = False
    reason: Optional[str] = None


class ContextBundle(BaseModel):
    """
    Data fetched from Redis: `bundle:{jobId}:full`
    The Context Service (or GitHub service in V0) populates this.
    """
    files: List[str] = Field(default_factory=list, description="List of files changed in the PR")
    git_diff: str = Field(default="", description="The raw git diff of the PR")
    memory_bundle: Optional[MemoryBundle] = Field(
        default=None,
        description="Optional repository documentation/ADR memory retrieved via RAG"
    )

class SemgrepFindingExtra(BaseModel):
    message: str
    severity: str

class SemgrepFinding(BaseModel):
    check_id: str
    path: str
    start: dict
    end: dict
    extra: SemgrepFindingExtra

class ToolResults(BaseModel):
    """
    Data fetched from Redis: `tools:results:{jobId}`
    The Tool Service writes the exact output of `semgrep --json` here.
    """
    errors: List[Any] = Field(default_factory=list)
    results: List[SemgrepFinding] = Field(default_factory=list)

# ---------------------------------------------------------
# OUTPUT SCHEMAS (Data pushed to LLM generation & PostgreSQL)
# ---------------------------------------------------------

class FindingEvidence(BaseModel):
    type: str = Field(..., description="e.g., SEMGREP_FINDING, SIMILAR_INCIDENT, CODE_SMELL")
    description: str = Field(..., description="Human readable explanation of the evidence")
    file: Optional[str] = Field(default=None, description="The specific file this applies to")
    line: Optional[int] = Field(default=None, description="The line number this applies to")

class ReviewFinding(BaseModel):
    findingId: str = Field(..., description="A unique ID (uuid) for this finding")
    file: str = Field(..., description="The file path where the issue was found")
    line: Optional[int] = Field(default=None, description="The line number where the issue was found")
    severity: str = Field(..., description="CRITICAL, HIGH, MEDIUM, LOW, or INFO")
    confidence: float = Field(..., description="Score from 0.0 to 1.0")
    recommendation: str = Field(..., description="Actionable fix or advice for the developer")
    evidence: List[FindingEvidence] = Field(default_factory=list, description="Proof backing up this claim")

class FinalReview(BaseModel):
    summary: str = Field(..., description="A 2-3 sentence overarching summary of the PR health")
    risk_score: int = Field(..., description="An overall risk score from 0 (perfect) to 100 (critical)")
    findings: List[ReviewFinding] = Field(default_factory=list, description="The curated list of deduplicated findings")

# ---------------------------------------------------------
# AGENT STATE SCHEMA (Used internally by LangGraph)
# ---------------------------------------------------------

class AgentState(BaseModel):
    """
    The shared state passed around in the LangGraph orchestration.
    """
    job_id: str
    context_bundle: ContextBundle
    tool_results: ToolResults
    
    # Internal arrays for parallel agents to append their drafts to
    security_drafts: List[dict] = Field(default_factory=list)
    architecture_drafts: List[dict] = Field(default_factory=list)
    testing_drafts: List[dict] = Field(default_factory=list)
    
    # Final consolidated review generated by the Consensus Agent
    final_review: Optional[FinalReview] = Field(default=None)
