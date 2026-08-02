import unittest
from unittest.mock import MagicMock
import asyncio
from src.infrastructure.database.session import engine, async_session_factory, Base, get_db_session

class TestDatabaseSession(unittest.TestCase):
    def test_session_configuration(self):
        # Assert database config elements are successfully instantiated
        self.assertIsNotNone(engine)
        self.assertIsNotNone(async_session_factory)
        self.assertIsNotNone(Base)

    def test_get_db_session_is_generator(self):
        # Assert get_db_session is an async generator
        gen = get_db_session()
        self.assertTrue(asyncio.iscoroutinefunction(gen.__anext__) or hasattr(gen, "__anext__"))

if __name__ == "__main__":
    unittest.main()
