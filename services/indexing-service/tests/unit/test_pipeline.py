import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from src.core.exceptions import EmbeddingError, GraphStoreError
from src.domain.pipeline import build_pr_summary_text, handle_pr_merged_pipeline, index_repository
from src.domain.schemas import DocumentChunk, ImportEdge, ParsedFile, PrMergedEvent


class TestIndexingPipeline(unittest.IsolatedAsyncioTestCase):
    @patch("src.domain.pipeline.settings")
    @patch("src.domain.pipeline.publish_repository_indexed", new_callable=AsyncMock)
    @patch("src.domain.pipeline.cleanup_clone_dir")
    @patch("src.domain.pipeline.sync_repository_graph", new_callable=AsyncMock)
    @patch("src.domain.pipeline.ensure_constraints", new_callable=AsyncMock)
    @patch("src.domain.pipeline.parse_repository_graph")
    @patch("src.domain.pipeline.upsert_and_prune_documents", new_callable=AsyncMock)
    @patch("src.domain.pipeline.embed_texts", new_callable=AsyncMock)
    @patch("src.domain.pipeline.ensure_collection", new_callable=AsyncMock)
    @patch("src.domain.pipeline.discover_and_chunk_repository")
    @patch("src.domain.pipeline.shallow_clone_repository", new_callable=AsyncMock)
    async def test_index_repository_success_docs_and_graph(
        self,
        mock_clone,
        mock_chunk,
        mock_ensure,
        mock_embed,
        mock_upsert,
        mock_parse_graph,
        mock_ensure_constraints,
        mock_sync_graph,
        mock_cleanup,
        mock_publish,
        mock_settings,
    ):
        mock_settings.is_qdrant_configured = True
        mock_settings.is_embeddings_configured = True
        mock_settings.is_neo4j_configured = True
        mock_settings.MAX_FILE_BYTES = 204800
        mock_settings.MAX_CHUNK_CHARS = 2400
        mock_settings.CHUNK_OVERLAP_CHARS = 250
        mock_settings.MAX_CHUNKS_PER_REPO = 500
        mock_settings.MAX_CODE_FILES_PER_REPO = 1000
        mock_settings.MAX_SYMBOLS_PER_FILE = 50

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
        mock_parse_graph.return_value = (
            [ParsedFile(repository_id="1334993050", path="src/a.py", language="python", sha="abc12345")],
            [ImportEdge(source="src/b.py", target="src/a.py")],
        )
        mock_sync_graph.return_value = (2, 1, 0)

        result = await index_repository("1334993050", "999", "owner/repo")

        self.assertEqual(result.status, "COMPLETED")
        self.assertEqual(result.lastIndexedSha, "abc12345")
        self.assertEqual(result.filesProcessed, 1)
        self.assertEqual(result.chunksIndexed, 1)
        self.assertEqual(result.staleDeleted, 2)
        self.assertEqual(result.codeFilesIndexed, 2)
        self.assertEqual(result.importEdgesIndexed, 1)
        self.assertFalse(result.graphDegraded)
        mock_ensure.assert_awaited_once()
        mock_ensure_constraints.assert_awaited_once()
        mock_sync_graph.assert_awaited_once()
        mock_cleanup.assert_called_once_with("/tmp/fake-clone")
        mock_publish.assert_awaited_once_with(
            repo_id="1334993050",
            status="COMPLETED",
            last_indexed_sha="abc12345",
        )

    @patch("src.domain.pipeline.settings")
    @patch("src.domain.pipeline.publish_repository_indexed", new_callable=AsyncMock)
    @patch("src.domain.pipeline.cleanup_clone_dir")
    @patch("src.domain.pipeline.sync_repository_graph", new_callable=AsyncMock)
    @patch("src.domain.pipeline.ensure_constraints", new_callable=AsyncMock)
    @patch("src.domain.pipeline.parse_repository_graph")
    @patch("src.domain.pipeline.upsert_and_prune_documents", new_callable=AsyncMock)
    @patch("src.domain.pipeline.embed_texts", new_callable=AsyncMock)
    @patch("src.domain.pipeline.ensure_collection", new_callable=AsyncMock)
    @patch("src.domain.pipeline.discover_and_chunk_repository")
    @patch("src.domain.pipeline.shallow_clone_repository", new_callable=AsyncMock)
    async def test_graph_failure_degrades_without_failing_docs(
        self,
        mock_clone,
        mock_chunk,
        mock_ensure,
        mock_embed,
        mock_upsert,
        mock_parse_graph,
        mock_ensure_constraints,
        mock_sync_graph,
        mock_cleanup,
        mock_publish,
        mock_settings,
    ):
        mock_settings.is_qdrant_configured = True
        mock_settings.is_embeddings_configured = True
        mock_settings.is_neo4j_configured = True
        mock_settings.MAX_FILE_BYTES = 204800
        mock_settings.MAX_CHUNK_CHARS = 2400
        mock_settings.CHUNK_OVERLAP_CHARS = 250
        mock_settings.MAX_CHUNKS_PER_REPO = 500
        mock_settings.MAX_CODE_FILES_PER_REPO = 1000
        mock_settings.MAX_SYMBOLS_PER_FILE = 50

        mock_clone.return_value = ("/tmp/fake-clone-g", "abc12345")
        mock_chunk.return_value = ([], 0)
        mock_upsert.return_value = (0, 0)
        mock_parse_graph.return_value = ([], [])
        mock_sync_graph.side_effect = GraphStoreError("neo4j down")

        result = await index_repository("1334993050", "999", "owner/repo")

        self.assertEqual(result.status, "COMPLETED")
        self.assertTrue(result.graphDegraded)
        self.assertIn("neo4j down", result.graphError or "")
        mock_cleanup.assert_called_once_with("/tmp/fake-clone-g")

    @patch("src.domain.pipeline.settings")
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
        mock_settings,
    ):
        mock_settings.is_qdrant_configured = True
        mock_settings.is_embeddings_configured = True
        mock_settings.MAX_FILE_BYTES = 204800
        mock_settings.MAX_CHUNK_CHARS = 2400
        mock_settings.CHUNK_OVERLAP_CHARS = 250
        mock_settings.MAX_CHUNKS_PER_REPO = 500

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

    @patch("src.domain.pipeline.settings")
    @patch("src.domain.pipeline.upsert_pr_summary", new_callable=AsyncMock)
    @patch("src.domain.pipeline.embed_texts", new_callable=AsyncMock)
    @patch("src.domain.pipeline.ensure_collection", new_callable=AsyncMock)
    @patch("src.domain.pipeline.fetch_pr_changed_files", new_callable=AsyncMock)
    @patch("src.domain.pipeline.index_repository", new_callable=AsyncMock)
    async def test_handle_pr_merged_pipeline(
        self,
        mock_index,
        mock_fetch_files,
        mock_ensure,
        mock_embed,
        mock_upsert_pr,
        mock_settings,
    ):
        mock_settings.is_qdrant_configured = True
        mock_settings.is_embeddings_configured = True
        mock_index.return_value = MagicMock(lastIndexedSha="abc12345")
        mock_fetch_files.return_value = ["docs/adr/001-auth.md", "src/auth/jwt.ts"]
        mock_embed.return_value = [[0.2] * 768]

        event = PrMergedEvent(
            repoId="1334993050",
            repoFullName="owner/repo",
            prNumber=12,
            mergedSha="abc12345def67890",
            installationId="999",
            prTitle="Update auth docs and jwt helper",
            prBody="Switch token expiry to 15m.",
            author="rishank",
            baseBranch="main",
            headBranch="feat/auth-docs",
        )

        text = build_pr_summary_text(event, ["src/auth/jwt.ts"])
        self.assertIn("Merged PR #12", text)
        self.assertIn("Switch token expiry to 15m.", text)

        await handle_pr_merged_pipeline(event)

        mock_index.assert_awaited_once_with(
            repo_id="1334993050",
            installation_id="999",
            full_name="owner/repo",
            publish_event=True,
        )
        mock_fetch_files.assert_awaited_once()
        mock_embed.assert_awaited_once()
        mock_upsert_pr.assert_awaited_once()
        kwargs = mock_upsert_pr.call_args.kwargs
        self.assertEqual(kwargs["pr_number"], 12)
        self.assertEqual(kwargs["repository_id"], "1334993050")
        self.assertEqual(kwargs["files"], ["docs/adr/001-auth.md", "src/auth/jwt.ts"])


if __name__ == "__main__":
    unittest.main()
