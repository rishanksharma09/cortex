import tempfile
import unittest
from pathlib import Path
from src.domain.chunker import (
    chunk_markdown,
    classify_file,
    discover_and_chunk_repository,
)


class TestChunker(unittest.TestCase):
    def test_classify_file(self):
        self.assertEqual(classify_file("docs/adr/001-auth.md"), "adr")
        self.assertEqual(classify_file("README.md"), "readme")
        self.assertEqual(classify_file("ARCHITECTURE.md"), "contributing")
        self.assertEqual(classify_file("docs/setup.md"), "docs")
        self.assertEqual(classify_file("services/api/package.json"), "config")
        self.assertIsNone(classify_file("package-lock.json"))
        self.assertIsNone(classify_file("src/index.ts"))
        self.assertIsNone(classify_file("a/b/c/d/package.json"))

    def test_chunk_markdown_respects_headings_and_fences(self):
        md = (
            "# Auth\n"
            "Intro paragraph.\n\n"
            "## JWT Rules\n"
            "Always use RS256.\n\n"
            "```bash\n"
            "# Not a heading comment\n"
            "echo hello\n"
            "```\n\n"
            "## Rotation\n"
            "Rotate every 30 days.\n"
        )
        chunks = chunk_markdown(md, "default", max_chars=2400, overlap_chars=200)
        headings = [h for h, _ in chunks]
        self.assertEqual(
            headings,
            ["Auth", "Auth > JWT Rules", "Auth > Rotation"],
        )
        self.assertIn("# Not a heading comment", chunks[1][1])

    def test_chunk_markdown_splits_long_section_with_overlap(self):
        long_body = "# Big\n" + "\n\n".join(f"Paragraph {i} " + ("x" * 120) for i in range(10))
        chunks = chunk_markdown(long_body, "default", max_chars=400, overlap_chars=80)
        self.assertGreater(len(chunks), 2)
        for heading, text in chunks:
            self.assertEqual(heading, "Big")
            self.assertLessEqual(len(text), 400)

    def test_discover_and_chunk_repository_priority_and_ignores(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "node_modules" / "pkg").mkdir(parents=True)
            (root / "node_modules" / "pkg" / "README.md").write_text("# Ignore me", encoding="utf-8")
            (root / "docs" / "adr").mkdir(parents=True)
            (root / "docs" / "adr" / "001-rs256.md").write_text("# RS256\nUse RS256 only.", encoding="utf-8")
            (root / "README.md").write_text("# Demo\nHello world.", encoding="utf-8")
            (root / "package.json").write_text('{"name":"demo"}', encoding="utf-8")
            (root / "package-lock.json").write_text("{}", encoding="utf-8")
            (root / "src").mkdir()
            (root / "src" / "main.py").write_text("print('hi')", encoding="utf-8")

            chunks, files_processed = discover_and_chunk_repository(
                repo_dir=str(root),
                repository_id="12345",
                sha="abc123def",
            )
            self.assertEqual(files_processed, 3)
            self.assertEqual(len(chunks), 3)
            # ADR should be prioritized before README and config
            self.assertEqual(chunks[0].kind, "adr")
            self.assertEqual(chunks[1].kind, "readme")
            self.assertEqual(chunks[2].kind, "config")
            self.assertEqual(chunks[0].sha, "abc123def")
            self.assertIn("File: docs/adr/001-rs256.md", chunks[0].text)

    def test_discover_respects_max_chunks(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "docs").mkdir()
            for i in range(5):
                (root / "docs" / f"doc{i}.md").write_text(f"# Doc {i}\nContent {i}.", encoding="utf-8")

            chunks, _ = discover_and_chunk_repository(
                repo_dir=str(root),
                repository_id="99",
                sha="deadbeef",
                max_chunks=2,
            )
            self.assertEqual(len(chunks), 2)


if __name__ == "__main__":
    unittest.main()

