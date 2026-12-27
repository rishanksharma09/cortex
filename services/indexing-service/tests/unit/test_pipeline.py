import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from src.core.exceptions import EmbeddingError
from src.domain.pipeline import index_repository
from src.domain.schemas import DocumentChunk


class TestIndexingPipeline(unittest.IsolatedAsyncioTestCase):
    @patch("src.domain.pipeline.publish_repository_indexed", new_callable=AsyncMock)
    @patch("src.domain.pipeline.cleanup_clone_dir")
    @patch("src.domain.pipeline.upsert_and_prune_documents", new_callable=AsyncMock)
    @patch("src.domain.pipeline.embed_texts", new_callable=AsyncMock)
    @patch("src.domain.pipeline.ensure_collection", new_callable=AsyncMock)
    @patch("src.domain.pipeline.discover_and_chunk_repository")
    @patch("src.domain.pipeline.shallow_clone_repository", new_callable=AsyncMock)
    async def test_index_repository_success(
        self,
        mock_clone,
        mock_chunk,
        mock_ensure,
        mock_embed,
        mock_upsert,
        mock_cleanup,
        mock_publish,
    ):
        mock_clone.return_value = ("/tmp/fake-clone", "abc12345")
        chunk = DocumentChunk(
            repository_id="1334993050",
            path="README.md",
            heading="Overview",
            kind="readme",
            chunk_index=0,
            sha="abc12345",
            text="File: README.md\nSection: Overview\n\nHello",
        )
        mock_chunk.return_value = ([chunk], 1)
        mock_embed.return_value = [[0.1] * 768]
        mock_upsert.return_value = (1, 2)

        result = await index_repository("1334993050", "999", "owner/repo")

        self.assertEqual(result.status, "COMPLETED")
        self.assertEqual(result.lastIndexedSha, "abc12345")
        self.assertEqual(result.filesProcessed, 1)
        self.assertEqual(result.chunksIndexed, 1)
        self.assertEqual(result.staleDeleted, 2)
        mock_ensure.assert_awaited_once()
        mock_embed.assert_awaited_once_with([chunk.text], task_type="RETRIEVAL_DOCUMENT")
        mock_upsert.assert_awaited_once()
        mock_cleanup.assert_called_once_with("/tmp/fake-clone")
        mock_publish.assert_awaited_once_with(
            repo_id="1334993050",
            status="COMPLETED",
            last_indexed_sha="abc12345",
        )

    @patch("src.domain.pipeline.publish_repository_indexed", new_callable=AsyncMock)
    @patch("src.domain.pipeline.cleanup_clone_dir")
    @patch("src.domain.pipeline.embed_texts", new_callable=AsyncMock)
    @patch("src.domain.pipeline.ensure_collection", new_callable=AsyncMock)
    @patch("src.domain.pipeline.discover_and_chunk_repository")
    @patch("src.domain.pipeline.shallow_clone_repository", new_callable=AsyncMock)
    async def test_index_repository_failure_cleans_up_and_publishes_failed(
        self,
        mock_clone,
        mock_chunk,
        mock_ensure,
        mock_embed,
        mock_cleanup,
        mock_publish,
    ):
        mock_clone.return_value = ("/tmp/fake-clone-2", "def67890")
        chunk = DocumentChunk(
            repository_id="1334993050",
            path="README.md",
            heading="Overview",
            kind="readme",
            chunk_index=0,
            sha="def67890",
            text="hello",
        )
        mock_chunk.return_value = ([chunk], 1)
        mock_embed.side_effect = EmbeddingError("quota exceeded")

        result = await index_repository("1334993050", "999", "owner/repo")

        self.assertEqual(result.status, "FAILED")
        self.assertIn("quota exceeded", result.error or "")
        mock_cleanup.assert_called_once_with("/tmp/fake-clone-2")
        mock_publish.assert_awaited_once_with(
            repo_id="1334993050",
            status="FAILED",
            last_indexed_sha="def67890",
        )


if __name__ == "__main__":
    unittest.main()

