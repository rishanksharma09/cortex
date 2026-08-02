import unittest
from src.infrastructure.database.models import Base, ReviewReport, ReviewFinding, AgentExecution, HumanFeedback

class TestDatabaseModels(unittest.TestCase):
    def test_models_metadata(self):
        # Verify that all models are properly loaded and registered under Base metadata
        tables = Base.metadata.tables
        
        self.assertIn("ai_svc.review_reports", tables)
        self.assertIn("ai_svc.findings", tables)
        self.assertIn("ai_svc.agent_executions", tables)
        self.assertIn("ai_svc.feedback", tables)

    def test_review_report_columns(self):
        report_table = Base.metadata.tables["ai_svc.review_reports"]
        columns = report_table.columns
        
        self.assertIn("id", columns)
        self.assertIn("review_job_id", columns)
        self.assertIn("risk_score", columns)
        self.assertIn("summary", columns)
        self.assertIn("created_at", columns)

if __name__ == "__main__":
    unittest.main()
