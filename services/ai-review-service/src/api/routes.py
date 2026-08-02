import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from pydantic import BaseModel, Field

from src.api.dependencies import get_db
from src.infrastructure.database.models import ReviewReport, ReviewFinding, AgentExecution, HumanFeedback
from src.infrastructure.database.repository import create_human_feedback

router = APIRouter(prefix="/reviews", tags=["reviews"])

# ---------------------------------------------------------
# PYDANTIC RESPONSE/REQUEST SCHEMAS
# ---------------------------------------------------------

class FindingResponse(BaseModel):
    id: uuid.UUID
    agent_type: str
    severity: str
    confidence: float
    file: str
    line: Optional[int] = None
    recommendation: str
    evidence: List[dict]

    class Config:
        from_attributes = True

class AgentExecutionResponse(BaseModel):
    agent_type: str
    model: str
    provider: str
    tokens_input: int
    tokens_output: int
    latency_ms: int
    status: str

    class Config:
        from_attributes = True

class ReviewReportResponse(BaseModel):
    id: uuid.UUID
    review_job_id: uuid.UUID
    risk_score: int
    summary: str
    created_at: str
    findings: List[FindingResponse]
    agent_executions: List[AgentExecutionResponse]

    class Config:
        from_attributes = True

class FeedbackRequest(BaseModel):
    user_id: uuid.UUID = Field(..., description="UUID of the developer submitting feedback")
    action: str = Field(..., description="ACCEPTED, REJECTED, MODIFIED, or IGNORED")
    comment: Optional[str] = Field(None, description="Optional developer comments")

# ---------------------------------------------------------
# API ROUTES
# ---------------------------------------------------------

@router.get("/{job_id}", response_model=ReviewReportResponse)
async def get_review_report(job_id: str, db: AsyncSession = Depends(get_db)):
    """
    Retrieves the complete code review report (metadata, inline findings, agent metrics) for a job.
    """
    try:
        job_uuid = uuid.UUID(job_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid job_id format. Must be a valid UUID."
        )

    # Query report, eager loading related findings and agent executions
    stmt = (
        select(ReviewReport)
        .options(
            selectinload(ReviewReport.findings),
            selectinload(ReviewReport.agent_executions)
        )
        .where(ReviewReport.review_job_id == job_uuid)
    )
    
    result = await db.execute(stmt)
    report = result.scalars().first()

    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No review report found for job ID: {job_id}"
        )

    created_at_str = report.created_at.isoformat() if report.created_at else ""

    return ReviewReportResponse(
        id=report.id,
        review_job_id=report.review_job_id,
        risk_score=report.risk_score,
        summary=report.summary,
        created_at=created_at_str,
        findings=[FindingResponse.model_validate(f) for f in report.findings],
        agent_executions=[AgentExecutionResponse.model_validate(e) for e in report.agent_executions]
    )

@router.post("/findings/{finding_id}/feedback", status_code=status.HTTP_201_CREATED)
async def log_human_feedback(
    finding_id: str,
    payload: FeedbackRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Allows developers to submit accept/reject feedback actions on specific code findings.
    """
    try:
        finding_uuid = uuid.UUID(finding_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid finding_id format. Must be a valid UUID."
        )

    action_upper = payload.action.upper()
    if action_upper not in ["ACCEPTED", "REJECTED", "MODIFIED", "IGNORED"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid feedback action. Must be ACCEPTED, REJECTED, MODIFIED, or IGNORED."
        )

    # Check if finding exists
    stmt = select(ReviewFinding).where(ReviewFinding.id == finding_uuid)
    result = await db.execute(stmt)
    finding = result.scalars().first()
    if not finding:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No finding found for ID: {finding_id}"
        )

    try:
        await create_human_feedback(
            db=db,
            finding_id=finding_id,
            user_id=str(payload.user_id),
            action=action_upper,
            comment=payload.comment
        )
        return {"status": "success", "message": "Feedback registered successfully"}
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error registering feedback: {str(e)}"
        )
