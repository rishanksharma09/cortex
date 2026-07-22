from typing import List, Optional, Any
from pydantic import BaseModel, Field

# ---------------------------------------------------------
# INPUT SCHEMAS (Data read from Redis)
# ---------------------------------------------------------

class ContextBundle(BaseModel):
    """
    Data fetched from Redis: `bundle:{jobId}:full`
    The Context Service (or GitHub service in V0) populates this.
    """
    files: List[str] = Field(default_factory=list, description="List of files changed in the PR")
    git_diff: str = Field(default="", description="The raw git diff of the PR")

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
    severity: str = Field(..., description="CRITICAL, HIGH, MEDIUM, LOW, or INFO")
    confidence: float = Field(..., description="Score from 0.0 to 1.0")
    recommendation: str = Field(..., description="Actionable fix or advice for the developer")
    evidence: List[FindingEvidence] = Field(default_factory=list, description="Proof backing up this claim")

class FinalReview(BaseModel):
    summary: str = Field(..., description="A 2-3 sentence overarching summary of the PR health")
    risk_score: int = Field(..., description="An overall risk score from 0 (perfect) to 100 (critical)")
    findings: List[ReviewFinding] = Field(default_factory=list, description="The curated list of deduplicated findings")
