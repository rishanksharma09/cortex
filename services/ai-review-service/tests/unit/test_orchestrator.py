import unittest
from unittest.mock import patch, MagicMock
import asyncio
import os

# Set dummy key so instantiation of LLM doesn't fail
os.environ["GOOGLE_API_KEY"] = "mock_key"

from src.domain.schemas import ContextBundle, ToolResults, FinalReview, ReviewFinding
from src.domain.orchestrator import run_review_workflow

class TestOrchestrator(unittest.TestCase):
    def setUp(self):
        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)

    def tearDown(self):
        self.loop.close()

    @patch("langchain_google_genai.chat_models.ChatGoogleGenerativeAI.with_structured_output")
    def test_run_workflow_with_all_agents(self, mock_with_structured):
        # Setup the mock for with_structured_output on the ChatGoogleGenerativeAI class
        mock_structured_llm = MagicMock()
        mock_with_structured.return_value = mock_structured_llm

        call_count = 0
        def mock_invoke(input_val, **kwargs):
            nonlocal call_count
            call_count += 1
            if call_count <= 3:
                # Security, Architecture, and Testing agents expect a list of ReviewFindings (wrapped in RootModel)
                mock_root = MagicMock()
                mock_root.root = [
                    ReviewFinding(
                        findingId=f"finding-{call_count}",
                        file="src/main.py",
                        line=10,
                        severity="HIGH",
                        confidence=0.9,
                        recommendation=f"Recommendation {call_count}",
                        evidence=[]
                    )
                ]
                return mock_root
            else:
                # Consensus agent expects a FinalReview directly
                return FinalReview(
                    summary="All issues integrated successfully",
                    risk_score=45,
                    findings=[
                        ReviewFinding(
                            findingId="finding-1",
                            file="src/main.py",
                            line=10,
                            severity="HIGH",
                            confidence=0.9,
                            recommendation="Recommendation 1",
                            evidence=[]
                        )
                    ]
                )

        # Set the side_effect directly on mock_structured_llm, as it gets called directly as a callable
        mock_structured_llm.side_effect = mock_invoke

        context = ContextBundle(files=["src/main.py"], git_diff="diff --git a/src/main.py b/src/main.py")
        tools = ToolResults(errors=[], results=[])

        state = self.loop.run_until_complete(
            run_review_workflow("job-123", context, tools)
        )
        final_review = state.final_review

        # 3 agents + 1 consensus = 4 total invocations
        self.assertEqual(call_count, 4)
        self.assertEqual(final_review.summary, "All issues integrated successfully")
        self.assertEqual(final_review.risk_score, 45)
        self.assertEqual(len(final_review.findings), 1)

    def test_run_workflow_docs_only(self):
        context = ContextBundle(files=["README.md"], git_diff="")
        tools = ToolResults(errors=[], results=[])

        state = self.loop.run_until_complete(
            run_review_workflow("job-123", context, tools)
        )
        final_review = state.final_review

        # Assert correct skip values
        self.assertIn("No review generated because the PR contains only documentation", final_review.summary)
        self.assertEqual(final_review.risk_score, 0)
        self.assertEqual(final_review.findings, [])

    @patch("langchain_google_genai.chat_models.ChatGoogleGenerativeAI.with_structured_output")
    def test_run_workflow_partial_agents(self, mock_with_structured):
        # Setup the mock for with_structured_output on the ChatGoogleGenerativeAI class
        mock_structured_llm = MagicMock()
        mock_with_structured.return_value = mock_structured_llm

        call_count = 0
        def mock_invoke(input_val, **kwargs):
            nonlocal call_count
            call_count += 1
            if call_count <= 2:
                # Expect 2 agents: Security and Architecture
                mock_root = MagicMock()
                mock_root.root = [
                    ReviewFinding(
                        findingId=f"finding-{call_count}",
                        file="test_main.py",
                        line=12,
                        severity="HIGH",
                        confidence=0.9,
                        recommendation=f"Recommendation {call_count}",
                        evidence=[]
                    )
                ]
                return mock_root
            else:
                # Consensus agent
                return FinalReview(
                    summary="Partial issues integrated successfully",
                    risk_score=30,
                    findings=[
                        ReviewFinding(
                            findingId="finding-1",
                            file="test_main.py",
                            line=12,
                            severity="HIGH",
                            confidence=0.9,
                            recommendation="Recommendation 1",
                            evidence=[]
                        )
                    ]
                )

        mock_structured_llm.side_effect = mock_invoke

        # test_main.py has "test" in its name, which will skip the TESTING agent but run SECURITY and ARCHITECTURE
        context = ContextBundle(files=["test_main.py"], git_diff="diff --git a/test_main.py b/test_main.py")
        tools = ToolResults(errors=[], results=[])

        state = self.loop.run_until_complete(
            run_review_workflow("job-123", context, tools)
        )
        final_review = state.final_review

        # 2 agents + 1 consensus = 3 total invocations
        self.assertEqual(call_count, 3)
        self.assertEqual(final_review.summary, "Partial issues integrated successfully")
        self.assertEqual(final_review.risk_score, 30)

if __name__ == "__main__":
    unittest.main()
