import uuid
import logging
from typing import List, Dict, Any, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from .models import (
    ReviewReport,
    ReviewFinding,
    AgentExecution,
    HumanFeedback,
    AgentType,
    SeverityType,
    ExecutionStatus,
    FeedbackAction
)

logger = logging.getLogger("ai-review-service")

async def create_review_report(
    db: AsyncSession,
    review_job_id: str,
    risk_score: int,
    summary: str
) -> ReviewReport:
    """
    Creates and persists a new ReviewReport in the database.
    If a report already exists for this review_job_id, it is deleted first to enforce idempotency.
    """
    job_uuid = uuid.UUID(review_job_id)
    
    # Query for any existing report for this job ID
    stmt = select(ReviewReport).where(ReviewReport.review_job_id == job_uuid)
    result = await db.execute(stmt)
    existing_report = result.scalars().first()
    
    if existing_report:
        logger.info(f"ReviewReport already exists for job {review_job_id}. Deleting existing report to overwrite.")
        await db.delete(existing_report)
        await db.flush()  # Enforce deletion cascade before adding the new record

    report = ReviewReport(
        review_job_id=job_uuid,
        risk_score=risk_score,
        summary=summary
    )
    db.add(report)
    await db.flush()  # Populate report.id for foreign key constraints
    return report

async def add_review_findings(
    db: AsyncSession,
    review_report_id: uuid.UUID,
    findings: List[Dict[str, Any]]
) -> List[ReviewFinding]:
    """
    Saves a list of ReviewFindings linked to a ReviewReport.
    """
    db_findings = []
    for f in findings:
        agent_type = AgentType(f["agent_type"].upper()) if isinstance(f.get("agent_type"), str) else f.get("agent_type")
        severity = SeverityType(f["severity"].upper()) if isinstance(f.get("severity"), str) else f.get("severity")
        
        # Safely extract list of evidence
        evidence = f.get("evidence", [])
        if not isinstance(evidence, list):
            evidence = []
            
        db_finding = ReviewFinding(
            review_report_id=review_report_id,
            agent_type=agent_type,
            severity=severity,
            confidence=f.get("confidence", 1.0),
            file=f.get("file", "unknown"),
            line=f.get("line"),
            recommendation=f.get("recommendation", ""),
            evidence=evidence
        )
        db.add(db_finding)
        db_findings.append(db_finding)
        
    await db.flush()
    return db_findings

async def add_agent_executions(
    db: AsyncSession,
    review_report_id: uuid.UUID,
    executions: List[Dict[str, Any]]
) -> List[AgentExecution]:
    """
    Saves a list of AgentExecution telemetry logs linked to a ReviewReport.
    """
    db_execs = []
    for ex in executions:
        agent_type = AgentType(ex["agent_type"].upper()) if isinstance(ex.get("agent_type"), str) else ex.get("agent_type")
        status = ExecutionStatus(ex["status"].upper()) if isinstance(ex.get("status"), str) else ex.get("status")
        
        db_ex = AgentExecution(
            review_report_id=review_report_id,
            agent_type=agent_type,
            model=ex.get("model", "unknown"),
            provider=ex.get("provider", "unknown"),
            tokens_input=ex.get("tokens_input", 0),
            tokens_output=ex.get("tokens_output", 0),
            latency_ms=ex.get("latency_ms", 0),
            status=status
        )
        db.add(db_ex)
        db_execs.append(db_ex)
        
    await db.flush()
    return db_execs

async def create_human_feedback(
    db: AsyncSession,
    finding_id: str,
    user_id: str,
    action: str,
    comment: Optional[str] = None
) -> HumanFeedback:
    """
    Saves a developer interaction log for a specific code finding.
    """
    feedback = HumanFeedback(
        finding_id=uuid.UUID(finding_id),
        user_id=uuid.UUID(user_id),
        action=FeedbackAction(action.upper()),
        comment=comment
    )
    db.add(feedback)
    await db.flush()
    return feedback
