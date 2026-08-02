import unittest
from unittest.mock import patch, AsyncMock
import asyncio
from src.infrastructure.redis.redis_client import get_context_bundle, get_tool_results
from src.domain.schemas import ContextBundle, ToolResults

class TestRedisClient(unittest.TestCase):
    def setUp(self):
        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)

    def tearDown(self):
        self.loop.close()

    @patch("src.infrastructure.redis.redis_client.redis_client")
    def test_get_context_bundle_success(self, mock_redis):
        # Setup mock behavior
        mock_data = '{"files": ["src/app.py"], "git_diff": "some-diff"}'
        mock_redis.get = AsyncMock(return_value=mock_data)

        result = self.loop.run_until_complete(get_context_bundle("job-123"))

        mock_redis.get.assert_called_once_with("bundle:job-123:full")
        self.assertIsNotNone(result)
        self.assertEqual(result.files, ["src/app.py"])
        self.assertEqual(result.git_diff, "some-diff")

    @patch("src.infrastructure.redis.redis_client.redis_client")
    def test_get_context_bundle_not_found(self, mock_redis):
        mock_redis.get = AsyncMock(return_value=None)

        result = self.loop.run_until_complete(get_context_bundle("job-123"))

        mock_redis.get.assert_called_once_with("bundle:job-123:full")
        self.assertIsNone(result)

    @patch("src.infrastructure.redis.redis_client.redis_client")
    def test_get_tool_results_success(self, mock_redis):
        mock_data = '{"errors": [], "results": []}'
        mock_redis.get = AsyncMock(return_value=mock_data)

        result = self.loop.run_until_complete(get_tool_results("job-123"))

        mock_redis.get.assert_called_once_with("tools:job-123")
        self.assertIsNotNone(result)
        self.assertEqual(result.errors, [])
        self.assertEqual(result.results, [])

if __name__ == "__main__":
    unittest.main()
