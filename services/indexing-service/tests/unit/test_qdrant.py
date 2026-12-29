import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from src.domain.schemas import DocumentChunk
from src.infrastructure.qdrant.client import (
    build_point_id,
    build_pr_point_id,
    search_documents,
    search_pr_summaries,
    upsert_and_prune_documents,
    upsert_pr_summary,
)


class TestQdrantClient(unittest.IsolatedAsyncioTestCase):
    def test_build_point_id_is_deterministic_and_scoped(self):
        id1 = build_point_id("123", "docs/auth.md", 0)
        id2 = build_point_id("123", "docs/auth.md", 0)
        id3 = build_point_id("456", "docs/auth.md", 0)
        id4 = build_point_id("123", "docs/auth.md", 1)
        self.assertEqual(id1, id2)
        self.assertNotEqual(id1, id3)
        self.assertNotEqual(id1, id4)

    @patch("src.infrastructure.qdrant.client.get_qdrant_client")
    async def test_upsert_and_prune_documents(self, mock_get_client):
        fake_client = MagicMock()
        fake_client.upsert = AsyncMock()
        count_resp = MagicMock()
        count_resp.count = 1
        fake_client.count = AsyncMock(return_value=count_resp)
        fake_client.delete = AsyncMock()
        mock_get_client.return_value = fake_client

        chunk = DocumentChunk(
            repository_id="123",
            path="README.md",
            heading="Intro",
            kind="readme",
            chunk_index=0,
            sha="sha1",
            text="hello",
        )

        upserted, deleted = await upsert_and_prune_documents("123", [chunk], [[0.2] * 768])

        self.assertEqual(upserted, 1)
        self.assertEqual(deleted, 1)
        fake_client.upsert.assert_awaited_once()
        fake_client.count.assert_awaited_once()
        fake_client.delete.assert_awaited_once()

        # Verify repositoryId filter and must_not current IDs
        delete_selector = fake_client.delete.call_args.kwargs["points_selector"]
        self.assertEqual(delete_selector.filter.must[0].key, "repositoryId")
        self.assertEqual(delete_selector.filter.must[0].match.value, "123")
        self.assertEqual(
            delete_selector.filter.must_not[0].has_id,
            [build_point_id("123", "README.md", 0)],
        )

    @patch("src.infrastructure.qdrant.client.get_qdrant_client")
    async def test_search_documents_maps_results(self, mock_get_client):
        fake_hit = MagicMock()
        fake_hit.id = "pt-1"
        fake_hit.score = 0.88
        fake_hit.payload = {
            "path": "docs/auth.md",
            "heading": "JWT",
            "kind": "adr",
            "sha": "abc",
            "text": "Use RS256",
        }
        fake_response = MagicMock()
        fake_response.points = [fake_hit]

        fake_client = MagicMock()
        fake_client.query_points = AsyncMock(return_value=fake_response)
        mock_get_client.return_value = fake_client

        results = await search_documents("123", [0.1] * 768, limit=5, score_threshold=0.4, kinds=["adr"])

        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].path, "docs/auth.md")
        self.assertEqual(results[0].kind, "adr")
        self.assertAlmostEqual(results[0].score, 0.88)
        query_filter = fake_client.query_points.call_args.kwargs["query_filter"]
        self.assertEqual(len(query_filter.must), 2)

    def test_build_pr_point_id_is_deterministic(self):
        self.assertEqual(build_pr_point_id("123", 4), build_pr_point_id("123", 4))
        self.assertNotEqual(build_pr_point_id("123", 4), build_pr_point_id("123", 5))
        self.assertNotEqual(build_pr_point_id("123", 4), build_pr_point_id("456", 4))

    @patch("src.infrastructure.qdrant.client.get_qdrant_client")
    async def test_upsert_and_search_pr_summary(self, mock_get_client):
        fake_hit = MagicMock()
        fake_hit.id = build_pr_point_id("123", 7)
        fake_hit.score = 0.79
        fake_hit.payload = {
            "prNumber": 7,
            "title": "Switch JWT to RS256",
            "author": "alice",
            "mergedSha": "deadbeef",
            "files": ["src/auth/jwt.ts"],
            "summary": "Switched JWT signing to RS256.",
        }
        fake_response = MagicMock()
        fake_response.points = [fake_hit]

        fake_client = MagicMock()
        fake_client.upsert = AsyncMock()
        fake_client.query_points = AsyncMock(return_value=fake_response)
        mock_get_client.return_value = fake_client

        pt_id = await upsert_pr_summary(
            repository_id="123",
            pr_number=7,
            merged_sha="deadbeef",
            title="Switch JWT to RS256",
            author="alice",
            files=["src/auth/jwt.ts"],
            summary_text="Switched JWT signing to RS256.",
            vector=[0.1] * 768,
        )
        self.assertEqual(pt_id, build_pr_point_id("123", 7))
        fake_client.upsert.assert_awaited_once()

        hits = await search_pr_summaries("123", [0.1] * 768, limit=3, score_threshold=0.35)
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0].prNumber, 7)
        self.assertEqual(hits[0].title, "Switch JWT to RS256")
        self.assertEqual(hits[0].files, ["src/auth/jwt.ts"])


if __name__ == "__main__":
    unittest.main()

