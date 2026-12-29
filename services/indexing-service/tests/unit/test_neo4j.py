import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from src.domain.schemas import ImportEdge, ParsedFile
from src.infrastructure.neo4j.client import query_file_graph, sync_repository_graph


class _FakeAsyncResult:
    def __init__(self, rows):
        self._rows = rows

    async def single(self):
        return self._rows[0] if self._rows else None

    def __aiter__(self):
        self._idx = 0
        return self

    async def __anext__(self):
        if self._idx >= len(self._rows):
            raise StopAsyncIteration
        row = self._rows[self._idx]
        self._idx += 1
        return row


class _FakeSession:
    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def run(self, query, **kwargs):
        self.calls.append((query, kwargs))
        if self._responses:
            return self._responses.pop(0)
        return _FakeAsyncResult([])


class TestNeo4jClient(unittest.IsolatedAsyncioTestCase):
    @patch("src.infrastructure.neo4j.client.get_neo4j_driver")
    async def test_sync_repository_graph(self, mock_get_driver):
        fake_session = _FakeSession([
            _FakeAsyncResult([]),  # MERGE repo
            _FakeAsyncResult([]),  # UNWIND files
            _FakeAsyncResult([]),  # DELETE old edges
            _FakeAsyncResult([]),  # UNWIND new edges
            _FakeAsyncResult([{"deleted": 2}]),  # DELETE stale nodes
        ])
        fake_driver = MagicMock()
        fake_driver.session.return_value = fake_session
        mock_get_driver.return_value = fake_driver

        files = [
            ParsedFile(repository_id="123", path="src/a.ts", language="typescript", sha="s1"),
            ParsedFile(repository_id="123", path="src/b.ts", language="typescript", sha="s1"),
        ]
        edges = [ImportEdge(source="src/b.ts", target="src/a.ts")]

        files_n, edges_n, stale_n = await sync_repository_graph("123", "owner/repo", "s1", files, edges)

        self.assertEqual((files_n, edges_n, stale_n), (2, 1, 2))
        self.assertEqual(len(fake_session.calls), 5)
        for _, kwargs in fake_session.calls:
            self.assertEqual(kwargs.get("repositoryId"), "123")

    @patch("src.infrastructure.neo4j.client.get_neo4j_driver")
    async def test_query_file_graph(self, mock_get_driver):
        fake_session = _FakeSession([
            _FakeAsyncResult([{"total": 3, "items": ["src/routes/billing.ts", "src/routes/orders.ts"]}]),
            _FakeAsyncResult([{"path": "tests/auth.test.ts"}]),
            _FakeAsyncResult([{"path": "src/utils/crypto.ts"}]),
        ])
        fake_driver = MagicMock()
        fake_driver.session.return_value = fake_session
        mock_get_driver.return_value = fake_driver

        ctx = await query_file_graph("123", ["./src/auth/jwt.ts"], limit=2)

        self.assertEqual(ctx.impactedFiles, ["src/routes/billing.ts", "src/routes/orders.ts"])
        self.assertEqual(ctx.totalImpactedCount, 3)
        self.assertEqual(ctx.relatedTests, ["tests/auth.test.ts"])
        self.assertEqual(ctx.dependencies, ["src/utils/crypto.ts"])
        self.assertFalse(ctx.degraded)
        self.assertEqual(fake_session.calls[0][1]["paths"], ["src/auth/jwt.ts"])

    async def test_query_file_graph_empty_changed_files(self):
        ctx = await query_file_graph("123", [])
        self.assertEqual(ctx.impactedFiles, [])
        self.assertEqual(ctx.totalImpactedCount, 0)


if __name__ == "__main__":
    unittest.main()

