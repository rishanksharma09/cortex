import uuid
import enum
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Float, ForeignKey, DateTime, Enum as SQLEnum
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from .session import Base

# ---------------------------------------------------------
# DATABASE ENUMS
# ---------------------------------------------------------

class AgentType(str, enum.Enum):
    SECURITY = "SECURITY"
    ARCHITECTURE = "ARCHITECTURE"
    TESTING = "TESTING"
    CONSENSUS = "CONSENSUS"

class SeverityType(str, enum.Enum):
    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    INFO = "INFO"

class ExecutionStatus(str, enum.Enum):
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    SKIPPED = "SKIPPED"

class FeedbackAction(str, enum.Enum):
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    MODIFIED = "MODIFIED"
    IGNORED = "IGNORED"

# ---------------------------------------------------------
# DATABASE MODELS (Schema: ai_svc)
# ---------------------------------------------------------

class ReviewReport(Base):
    """
    Metadata for the final code review generated for a PR/Job.
    """
    __tablename__ = "review_reports"
    __table_args__ = {"schema": "ai_svc"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    review_job_id = Column(UUID(as_uuid=True), unique=True, nullable=False, index=True)
    risk_score = Column(Integer, nullable=False)
    summary = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    findings = relationship("ReviewFinding", back_populates="review_report", cascade="all, delete-orphan")
    agent_executions = relationship("AgentExecution", back_populates="review_report", cascade="all, delete-orphan")

class ReviewFinding(Base):
    """
    Individual code issues raised by specialized agents.
    """
    __tablename__ = "findings"
    __table_args__ = {"schema": "ai_svc"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    review_report_id = Column(UUID(as_uuid=True), ForeignKey("ai_svc.review_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    agent_type = Column(SQLEnum(AgentType, schema="ai_svc", name="agent_type_enum"), nullable=False, index=True)
    severity = Column(SQLEnum(SeverityType, schema="ai_svc", name="severity_type_enum"), nullable=False, index=True)
    confidence = Column(Float, nullable=False)
    file = Column(String, nullable=False)
    line = Column(Integer, nullable=True)
    recommendation = Column(String, nullable=False)
    evidence = Column(JSONB, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    review_report = relationship("ReviewReport", back_populates="findings")
    feedbacks = relationship("HumanFeedback", back_populates="finding", cascade="all, delete-orphan")

class AgentExecution(Base):
    """
    Telemetry and performance metrics for individual AI agents.
    """
    __tablename__ = "agent_executions"
    __table_args__ = {"schema": "ai_svc"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    review_report_id = Column(UUID(as_uuid=True), ForeignKey("ai_svc.review_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    agent_type = Column(SQLEnum(AgentType, schema="ai_svc", name="agent_type_enum"), nullable=False)
    model = Column(String, nullable=False)
    provider = Column(String, nullable=False)
    tokens_input = Column(Integer, nullable=False)
    tokens_output = Column(Integer, nullable=False)
    latency_ms = Column(Integer, nullable=False)
    status = Column(SQLEnum(ExecutionStatus, schema="ai_svc", name="execution_status_enum"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    review_report = relationship("ReviewReport", back_populates="agent_executions")

class HumanFeedback(Base):
    """
    Developer interaction logs for code findings.
    """
    __tablename__ = "feedback"
    __table_args__ = {"schema": "ai_svc"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    finding_id = Column(UUID(as_uuid=True), ForeignKey("ai_svc.findings.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    action = Column(SQLEnum(FeedbackAction, schema="ai_svc", name="feedback_action_enum"), nullable=False)
    comment = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    # Relationships
    finding = relationship("ReviewFinding", back_populates="feedbacks")
