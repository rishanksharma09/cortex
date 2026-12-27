import os
import re
from pathlib import Path
from typing import List, Optional, Tuple
from src.domain.schemas import DocKind, DocumentChunk

IGNORED_DIRS = frozenset({
    ".git",
    "node_modules",
    "dist",
    "build",
    ".next",
    ".venv",
    "venv",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    "coverage",
    "target",
    "vendor",
    "out",
})

DOC_EXTENSIONS = frozenset({".md", ".mdx", ".rst"})

CONFIG_FILENAMES = frozenset({
    "package.json",
    "pyproject.toml",
    "requirements.txt",
    "dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    "tsconfig.json",
    "go.mod",
    "cargo.toml",
    "makefile",
})

LOCK_FILENAMES = frozenset({
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "cargo.lock",
    "go.sum",
})

HEADING_RE = re.compile(r"^(#{1,3})\s+(.+?)\s*$")
FENCE_RE = re.compile(r"^\s*(```|~~~)")


def classify_file(rel_path: str) -> Optional[DocKind]:
    """Determines whether a relative repository path should be indexed and returns its kind."""
    normalized = rel_path.replace("\\", "/")
    path_lower = normalized.lower()
    parts = path_lower.split("/")
    filename = parts[-1]

    if filename in LOCK_FILENAMES:
        return None

    ext = Path(filename).suffix

    if ext in DOC_EXTENSIONS:
        dir_parts = set(parts[:-1])
        if dir_parts.intersection({"adr", "adrs", "decisions"}) or "adr" in filename:
            return "adr"
        if filename.startswith("readme"):
            return "readme"
        if any(
            filename.startswith(prefix)
            for prefix in ("contributing", "architecture", "coding_standards", "coding-standards", "security")
        ):
            return "contributing"
        return "docs"

    if filename in CONFIG_FILENAMES:
        # Index root or first/second-level service configs; skip deeply nested fixtures/tests.
        if len(parts) <= 3:
            return "config"

    return None


def _split_long_text(text: str, max_chars: int, overlap_chars: int) -> List[str]:
    """Splits text larger than max_chars on paragraph/line boundaries with overlap."""
    stripped = text.strip()
    if not stripped:
        return []
    if len(stripped) <= max_chars:
        return [stripped]

    safe_overlap = max(0, min(overlap_chars, max_chars // 3))
    chunks: List[str] = []
    start = 0
    total = len(stripped)

    while start < total:
        end = min(start + max_chars, total)
        if end < total:
            # Prefer paragraph boundary, then newline, then whitespace.
            split_at = stripped.rfind("\n\n", start + max_chars // 2, end)
            if split_at == -1:
                split_at = stripped.rfind("\n", start + max_chars // 2, end)
            if split_at == -1:
                split_at = stripped.rfind(" ", start + max_chars // 2, end)
            if split_at != -1 and split_at > start:
                end = split_at

        piece = stripped[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= total:
            break

        next_start = max(end - safe_overlap, start + 1)
        start = next_start

    return chunks


def chunk_markdown(content: str, default_heading: str, max_chars: int, overlap_chars: int) -> List[Tuple[str, str]]:
    """
    Splits Markdown into (heading_path, text) tuples while respecting fenced code blocks
    and enforcing max_chars with overlap.
    """
    sections: List[Tuple[str, List[str]]] = []
    heading_stack: List[Tuple[int, str]] = []
    current_heading = default_heading
    current_lines: List[str] = []
    in_fence = False

    def flush_section() -> None:
        if current_lines:
            body = "\n".join(current_lines).strip()
            if body:
                sections.append((current_heading, [body]))

    for line in content.splitlines():
        if FENCE_RE.match(line):
            in_fence = not in_fence
            current_lines.append(line)
            continue

        if not in_fence:
            match = HEADING_RE.match(line)
            if match:
                flush_section()
                current_lines = []
                level = len(match.group(1))
                title = match.group(2).strip()
                while heading_stack and heading_stack[-1][0] >= level:
                    heading_stack.pop()
                heading_stack.append((level, title))
                current_heading = " > ".join(h for _, h in heading_stack)
                current_lines.append(line)
                continue

        current_lines.append(line)

    flush_section()

    if not sections and content.strip():
        sections.append((default_heading, [content.strip()]))

    results: List[Tuple[str, str]] = []
    for heading, parts in sections:
        section_text = "\n".join(parts).strip()
        for piece in _split_long_text(section_text, max_chars, overlap_chars):
            results.append((heading, piece))

    return results


def discover_and_chunk_repository(
    repo_dir: str,
    repository_id: str,
    sha: str,
    max_file_bytes: int = 204_800,
    max_chunk_chars: int = 2400,
    chunk_overlap_chars: int = 250,
    max_chunks: int = 500,
) -> Tuple[List[DocumentChunk], int]:
    """
    Walks a cloned repository, selects docs/ADRs/key config files, and returns
    (chunks, files_processed).
    """
    root = Path(repo_dir).resolve()
    chunks: List[DocumentChunk] = []
    files_processed = 0

    candidates: List[Tuple[str, Path, DocKind]] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in IGNORED_DIRS)
        for filename in sorted(filenames):
            full_path = Path(dirpath) / filename
            if full_path.is_symlink():
                continue
            rel_path = full_path.relative_to(root).as_posix()
            kind = classify_file(rel_path)
            if kind is not None:
                candidates.append((rel_path, full_path, kind))

    # Index highest-signal documents first so max_chunks preserves ADRs/READMEs.
    priority = {"adr": 0, "contributing": 1, "readme": 2, "docs": 3, "config": 4}
    candidates.sort(key=lambda item: (priority[item[2]], item[0]))

    for rel_path, full_path, kind in candidates:
        if len(chunks) >= max_chunks:
            break

        try:
            if full_path.stat().st_size > max_file_bytes:
                continue
            raw_bytes = full_path.read_bytes()
            if b"\x00" in raw_bytes:
                continue
            content = raw_bytes.decode("utf-8")
        except (OSError, UnicodeDecodeError):
            continue

        if not content.strip():
            continue

        if kind == "config":
            pieces = _split_long_text(content, max_chunk_chars, chunk_overlap_chars)
            section_pairs = [(Path(rel_path).name, piece) for piece in pieces]
        else:
            section_pairs = chunk_markdown(
                content=content,
                default_heading=Path(rel_path).stem,
                max_chars=max_chunk_chars,
                overlap_chars=chunk_overlap_chars,
            )

        if not section_pairs:
            continue

        files_processed += 1
        for chunk_index, (heading, piece) in enumerate(section_pairs):
            if len(chunks) >= max_chunks:
                break
            enriched_text = f"File: {rel_path}\nSection: {heading}\n\n{piece}"
            chunks.append(
                DocumentChunk(
                    repository_id=repository_id,
                    path=rel_path,
                    heading=heading,
                    kind=kind,
                    chunk_index=chunk_index,
                    sha=sha,
                    text=enriched_text,
                )
            )

    return chunks, files_processed

