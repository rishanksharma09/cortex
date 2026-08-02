import unittest
from unittest.mock import AsyncMock, MagicMock, patch
import asyncio
import uuid
from src.infrastructure.database.repository import (
    create_review_report,
    add_review_findings,
    add_agent_executions,
    create_human_feedback
)
from src.infrastructure.database.models import AgentType, SeverityType, ExecutionStatus, FeedbackAction

class TestDatabaseRepository(unittest.TestCase):
    def setUp(self):
        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)
        self.db = AsyncMock()
        # Set synchronous methods as MagicMocks to prevent RuntimeWarnings in tests
        self.db.add = MagicMock()
        self.db.delete = MagicMock()

    def tearDown(self):
        self.loop.close()

    async def async_test_create_review_report_new(self):
        # Setup mock return value of select query
        mock_result = MagicMock()
        mock_result.scalars.return_value.first.return_value = None
        self.db.execute.return_value = mock_result

        job_id = str(uuid.uuid4())
        report = await create_review_report(self.db, job_id, 45, "PR looks good")

        self.assertEqual(report.risk_score, 45)
        self.assertEqual(report.summary, "PR looks good")
        self.assertEqual(report.review_job_id, uuid.UUID(job_id))
        self.db.add.assert_called_once_with(report)
        self.db.flush.assert_called_once()

    async def async_test_create_review_report_overwrite(self):
        # Setup mock return value of select query to return an existing report
        mock_existing = MagicMock()
        mock_result = MagicMock()
        mock_result.scalars.return_value.first.return_value = mock_existing
        self.db.execute.return_value = mock_result

        job_id = str(uuid.uuid4())
        report = await create_review_report(self.db, job_id, 80, "Needs fixes")

        # Verify old report was deleted
        self.db.delete.assert_called_once_with(mock_existing)
        self.assertEqual(report.risk_score, 80)
        self.db.add.assert_called_once_with(report)

    async def async_test_add_review_findings(self):
        report_id = uuid.uuid4()
        findings_payload = [
            {
                "agent_type": "security",
                "severity": "high",
                "confidence": 0.85,
                "file": "src/main.py",
                "line": 12,
                "recommendation": "Use parameterized queries",
                "evidence": [{"rule": "sqli"}]
            }
        ]

        findings = await add_review_findings(self.db, report_id, findings_payload)

        self.assertEqual(len(findings), 1)
        f = findings[0]
        self.assertEqual(f.review_report_id, report_id)
        self.assertEqual(f.agent_type, AgentType.SECURITY)
        self.assertEqual(f.severity, SeverityType.HIGH)
        self.assertEqual(f.confidence, 0.85)
        self.assertEqual(f.file, "src/main.py")
        self.assertEqual(f.line, 12)
        self.assertEqual(f.recommendation, "Use parameterized queries")
        self.assertEqual(f.evidence, [{"rule": "sqli"}])
        self.db.add.assert_called_once_with(f)

    async def async_test_add_agent_executions(self):
        report_id = uuid.uuid4()
        execs_payload = [
            {
                "agent_type": "security",
                "model": "gemini-1.5-flash",
                "provider": "google",
                "tokens_input": 500,
                "tokens_output": 200,
                "latency_ms": 1200,
                "status": "success"
            }
        ]

        execs = await add_agent_executions(self.db, report_id, execs_payload)

        self.assertEqual(len(execs), 1)
        ex = execs[0]
        self.assertEqual(ex.review_report_id, report_id)
        self.assertEqual(ex.agent_type, AgentType.SECURITY)
        self.assertEqual(ex.model, "gemini-1.5-flash")
        self.assertEqual(ex.provider, "google")
        self.assertEqual(ex.tokens_input, 500)
        self.assertEqual(ex.tokens_output, 200)
        self.assertEqual(ex.latency_ms, 1200)
        self.assertEqual(ex.status, ExecutionStatus.SUCCESS)
        self.db.add.assert_called_once_with(ex)

    async def async_test_create_human_feedback(self):
        finding_id = str(uuid.uuid4())
        user_id = str(uuid.uuid4())
        
        feedback = await create_human_feedback(self.db, finding_id, user_id, "accepted", "Looks correct")

        self.assertEqual(feedback.finding_id, uuid.UUID(finding_id))
        self.assertEqual(feedback.user_id, uuid.UUID(user_id))
        self.assertEqual(feedback.action, FeedbackAction.ACCEPTED)
        self.assertEqual(feedback.comment, "Looks correct")
        self.db.add.assert_called_once_with(feedback)

    # Wrap async functions for unittest
    def test_create_review_report_new(self):
        self.loop.run_until_complete(self.async_test_create_review_report_new())

    def test_create_review_report_overwrite(self):
        self.loop.run_until_complete(self.async_test_create_review_report_overwrite())

    def test_add_review_findings(self):
        self.loop.run_until_complete(self.async_test_add_review_findings())

    def test_add_agent_executions(self):
        self.loop.run_until_complete(self.async_test_add_agent_executions())

    def test_create_human_feedback(self):
        self.loop.run_until_complete(self.async_test_create_human_feedback())

if __name__ == "__main__":
    unittest.main()
