import unittest
from unittest.mock import AsyncMock, MagicMock, patch
import asyncio
import json
from src.infrastructure.kafka.publisher import publish_review_completed
from src.infrastructure.kafka.consumer import handle_tools_completed, handle_feedback_received

class TestKafkaIntegration(unittest.TestCase):
    def setUp(self):
        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)

    def tearDown(self):
        self.loop.close()

    @patch("src.infrastructure.kafka.publisher.get_producer")
    async def async_test_publish_review_completed(self, mock_get_producer):
        mock_producer = AsyncMock()
        mock_get_producer.return_value = mock_producer

        await publish_review_completed(
            job_id="job-123",
            repo_id="repo-456",
            pr_number=12,
            risk_score=75,
            findings_count=3
        )

        # Verify send_and_wait was called
        mock_producer.send_and_wait.assert_called_once()
        args, kwargs = mock_producer.send_and_wait.call_args
        topic = args[0]
        value = kwargs["value"]
        key = kwargs["key"]

        self.assertEqual(topic, "engineering.review.completed")
        self.assertEqual(value["jobId"], "job-123")
        self.assertEqual(value["repoId"], "repo-456")
        self.assertEqual(value["prNumber"], 12)
        self.assertEqual(value["riskScore"], 75)
        self.assertEqual(value["findingsCount"], 3)
        self.assertEqual(key, b"repo-456")

    @patch("src.infrastructure.kafka.consumer.publish_review_completed")
    @patch("src.infrastructure.kafka.consumer.async_session_factory")
    @patch("src.infrastructure.kafka.consumer.run_review_workflow")
    @patch("src.infrastructure.kafka.consumer.get_tool_results")
    @patch("src.infrastructure.kafka.consumer.get_context_bundle")
    async def async_test_handle_tools_completed(
        self,
        mock_get_context,
        mock_get_tools,
        mock_run_workflow,
        mock_session_factory,
        mock_publish
    ):
        # Mock Redis returns
        mock_get_context.return_value = MagicMock()
        mock_get_tools.return_value = MagicMock()

        # Mock orchestrator workflow return state
        mock_state = MagicMock()
        mock_state.security_drafts = [{"id": "draft-1"}]
        mock_state.final_review.risk_score = 45
        mock_state.final_review.summary = "PR summary"
        mock_state.final_review.findings = []
        mock_run_workflow.return_value = mock_state

        # Mock database session
        mock_session = AsyncMock()
        # Set synchronous methods as MagicMocks to prevent await warnings
        mock_session.add = MagicMock()
        mock_session.__aenter__.return_value = mock_session
        mock_session_factory.return_value = mock_session

        payload = {
            "jobId": "job-123",
            "repoId": "repo-456",
            "prNumber": 12
        }

        with patch("src.infrastructure.kafka.consumer.create_review_report") as mock_create_report, \
             patch("src.infrastructure.kafka.consumer.add_review_findings") as mock_add_findings, \
             patch("src.infrastructure.kafka.consumer.add_agent_executions") as mock_add_execs:
             
            mock_report = MagicMock()
            mock_report.id = "report-id-123"
            mock_create_report.return_value = mock_report

            await handle_tools_completed(payload)

            # Assertions
            mock_get_context.assert_called_once_with("job-123")
            mock_get_tools.assert_called_once_with("job-123")
            mock_run_workflow.assert_called_once()
            mock_create_report.assert_called_once_with(
                db=mock_session,
                review_job_id="job-123",
                risk_score=45,
                summary="PR summary"
            )
            mock_add_findings.assert_called_once()
            mock_add_execs.assert_called_once()
            mock_session.commit.assert_called_once()
            mock_publish.assert_called_once_with(
                job_id="job-123",
                repo_id="repo-456",
                pr_number=12,
                risk_score=45,
                findings_count=0
            )

    @patch("src.infrastructure.kafka.consumer.async_session_factory")
    async def async_test_handle_feedback_received(self, mock_session_factory):
        # Mock database session
        mock_session = AsyncMock()
        mock_session.__aenter__.return_value = mock_session
        mock_session_factory.return_value = mock_session

        payload = {
            "findingId": "00000000-0000-0000-0000-000000000001",
            "userId": "00000000-0000-0000-0000-000000000002",
            "action": "accepted",
            "comment": "Nice catch"
        }

        with patch("src.infrastructure.kafka.consumer.create_human_feedback") as mock_create_feedback:
            await handle_feedback_received(payload)

            mock_create_feedback.assert_called_once_with(
                db=mock_session,
                finding_id="00000000-0000-0000-0000-000000000001",
                user_id="00000000-0000-0000-0000-000000000002",
                action="accepted",
                comment="Nice catch"
            )
            mock_session.commit.assert_called_once()

    def test_publish_review_completed(self):
        self.loop.run_until_complete(self.async_test_publish_review_completed())

    def test_handle_tools_completed(self):
        self.loop.run_until_complete(self.async_test_handle_tools_completed())

    def test_handle_feedback_received(self):
        self.loop.run_until_complete(self.async_test_handle_feedback_received())

if __name__ == "__main__":
    unittest.main()
