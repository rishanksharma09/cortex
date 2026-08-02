import unittest
from unittest.mock import AsyncMock, MagicMock, patch
import asyncio
import uuid
from fastapi.testclient import TestClient
from src.main import app
from src.api.dependencies import get_db
from src.infrastructure.database.models import ReviewReport, ReviewFinding

class TestApiRoutes(unittest.TestCase):
    def setUp(self):
        self.db = AsyncMock()
        
        # Override the database dependency in FastAPI
        app.dependency_overrides[get_db] = lambda: self.db
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    @patch("src.api.routes.select")
    def test_get_review_report_not_found(self, mock_select):
        job_id = str(uuid.uuid4())
        
        # Mock DB execute result to be empty
        mock_result = MagicMock()
        mock_result.scalars.return_value.first.return_value = None
        self.db.execute = AsyncMock(return_value=mock_result)

        response = self.client.get(f"/reviews/{job_id}")

        self.assertEqual(response.status_code, 404)
        self.assertIn("No review report found", response.json()["detail"])

    @patch("src.api.routes.select")
    def test_get_review_report_success(self, mock_select):
        job_id = str(uuid.uuid4())
        
        # Mock existing report
        mock_report = MagicMock()
        mock_report.id = uuid.uuid4()
        mock_report.review_job_id = uuid.UUID(job_id)
        mock_report.risk_score = 65
        mock_report.summary = "A good PR"
        mock_report.created_at = MagicMock()
        mock_report.created_at.isoformat.return_value = "2026-08-02T12:00:00Z"
        
        # Mock findings and executions lists
        mock_report.findings = []
        mock_report.agent_executions = []

        mock_result = MagicMock()
        mock_result.scalars.return_value.first.return_value = mock_report
        self.db.execute = AsyncMock(return_value=mock_result)

        response = self.client.get(f"/reviews/{job_id}")

        self.assertEqual(response.status_code, 200)
        json_data = response.json()
        self.assertEqual(json_data["risk_score"], 65)
        self.assertEqual(json_data["summary"], "A good PR")
        self.assertEqual(json_data["review_job_id"], job_id)

    @patch("src.api.routes.select")
    def test_log_human_feedback_not_found(self, mock_select):
        finding_id = str(uuid.uuid4())
        
        mock_result = MagicMock()
        mock_result.scalars.return_value.first.return_value = None
        self.db.execute = AsyncMock(return_value=mock_result)

        payload = {
            "user_id": str(uuid.uuid4()),
            "action": "accepted",
            "comment": "Good job"
        }

        response = self.client.post(f"/reviews/findings/{finding_id}/feedback", json=payload)
        self.assertEqual(response.status_code, 404)

    @patch("src.api.routes.create_human_feedback")
    @patch("src.api.routes.select")
    def test_log_human_feedback_success(self, mock_select, mock_create_feedback):
        finding_id = str(uuid.uuid4())
        user_id = str(uuid.uuid4())
        
        # Mock finding exists
        mock_finding = MagicMock()
        mock_result = MagicMock()
        mock_result.scalars.return_value.first.return_value = mock_finding
        self.db.execute = AsyncMock(return_value=mock_result)

        # Mock feedback creation helper
        mock_create_feedback.return_value = AsyncMock()

        payload = {
            "user_id": user_id,
            "action": "rejected",
            "comment": "False positive"
        }

        response = self.client.post(f"/reviews/findings/{finding_id}/feedback", json=payload)
        
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "success")
        mock_create_feedback.assert_called_once_with(
            db=self.db,
            finding_id=finding_id,
            user_id=user_id,
            action="REJECTED",
            comment="False positive"
        )

if __name__ == "__main__":
    unittest.main()
