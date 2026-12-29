import tempfile
import unittest
from pathlib import Path
from src.domain.ast_parser import (
    is_test_file,
    normalize_repo_path,
    parse_repository_graph,
)


class TestAstParser(unittest.TestCase):
    def test_normalize_repo_path_and_is_test_file(self):
        self.assertEqual(normalize_repo_path("./src\\auth\\jwt.ts"), "src/auth/jwt.ts")
        self.assertEqual(normalize_repo_path("b/src/main.py"), "src/main.py")
        self.assertTrue(is_test_file("tests/test_auth.py"))
        self.assertTrue(is_test_file("src/auth/jwt.test.ts"))
        self.assertTrue(is_test_file("src/__tests__/billing.spec.tsx"))
        self.assertFalse(is_test_file("src/auth/jwt.ts"))

    def test_parse_typescript_and_javascript_imports_and_symbols(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "src" / "auth").mkdir(parents=True)
            (root / "src" / "routes").mkdir(parents=True)
            (root / "tests").mkdir(parents=True)
            (root / "node_modules" / "express").mkdir(parents=True)

            (root / "node_modules" / "express" / "index.js").write_text(
                "module.exports = {};", encoding="utf-8"
            )
            (root / "src" / "auth" / "jwt.ts").write_text(
                "export interface TokenPayload { userId: string }\n"
                "export function signToken(id: string) { return id; }\n"
                "export const verifyToken = (t: string) => t;\n",
                encoding="utf-8",
            )
            (root / "src" / "auth" / "index.ts").write_text(
                "export * from './jwt';\n",
                encoding="utf-8",
            )
            # Uses ESM `.js` import extension pointing to `.ts` file + external package
            (root / "src" / "routes" / "billing.ts").write_text(
                "import express from 'express';\n"
                "import { verifyToken } from '../auth/jwt.js';\n"
                "export class BillingRouter {}\n",
                encoding="utf-8",
            )
            # Imports via directory barrel index.ts
            (root / "tests" / "auth.test.ts").write_text(
                "import { signToken } from '../src/auth';\n"
                "describe('auth', () => {});\n",
                encoding="utf-8",
            )

            files, edges = parse_repository_graph(str(root), "123", "sha1")
            file_map = {f.path: f for f in files}

            self.assertEqual(
                set(file_map.keys()),
                {
                    "src/auth/jwt.ts",
                    "src/auth/index.ts",
                    "src/routes/billing.ts",
                    "tests/auth.test.ts",
                },
            )
            self.assertEqual(file_map["src/auth/jwt.ts"].language, "typescript")
            self.assertFalse(file_map["src/auth/jwt.ts"].is_test)
            self.assertTrue(file_map["tests/auth.test.ts"].is_test)
            self.assertIn("TokenPayload", file_map["src/auth/jwt.ts"].symbols)
            self.assertIn("signToken", file_map["src/auth/jwt.ts"].symbols)
            self.assertIn("verifyToken", file_map["src/auth/jwt.ts"].symbols)
            self.assertIn("BillingRouter", file_map["src/routes/billing.ts"].symbols)

            edge_pairs = {(e.source, e.target) for e in edges}
            self.assertEqual(
                edge_pairs,
                {
                    ("src/auth/index.ts", "src/auth/jwt.ts"),
                    ("src/routes/billing.ts", "src/auth/jwt.ts"),
                    ("tests/auth.test.ts", "src/auth/index.ts"),
                },
            )

    def test_parse_python_imports_and_symbols(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "src" / "core").mkdir(parents=True)
            (root / "src" / "api").mkdir(parents=True)
            (root / "tests").mkdir(parents=True)

            (root / "src" / "__init__.py").write_text("", encoding="utf-8")
            (root / "src" / "core" / "__init__.py").write_text("", encoding="utf-8")
            (root / "src" / "core" / "config.py").write_text(
                "class Settings:\n    pass\n\ndef load_settings():\n    return Settings()\n",
                encoding="utf-8",
            )
            (root / "src" / "api" / "routes.py").write_text(
                "import os\n"
                "from fastapi import APIRouter\n"
                "from ..core.config import Settings\n"
                "from src.core import config\n"
                "def get_health():\n    return {'ok': True}\n",
                encoding="utf-8",
            )
            (root / "tests" / "test_routes.py").write_text(
                "from core.config import load_settings\n"
                "def test_ok():\n    assert load_settings()\n",
                encoding="utf-8",
            )

            files, edges = parse_repository_graph(str(root), "456", "sha2")
            file_map = {f.path: f for f in files}

            self.assertIn("Settings", file_map["src/core/config.py"].symbols)
            self.assertIn("load_settings", file_map["src/core/config.py"].symbols)
            self.assertIn("get_health", file_map["src/api/routes.py"].symbols)
            self.assertTrue(file_map["tests/test_routes.py"].is_test)

            edge_pairs = {(e.source, e.target) for e in edges}
            self.assertIn(("src/api/routes.py", "src/core/config.py"), edge_pairs)
            self.assertIn(("tests/test_routes.py", "src/core/config.py"), edge_pairs)
            # External packages must never become nodes or edges
            self.assertNotIn("fastapi", file_map)
            self.assertNotIn("os", file_map)


if __name__ == "__main__":
    unittest.main()

