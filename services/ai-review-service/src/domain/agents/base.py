from typing import Optional
from ..schemas import MemoryBundle

MAX_MEMORY_CONTEXT_CHARS = 10_000


def format_memory_context(memory_bundle: Optional[MemoryBundle]) -> str:
    """
    Formats retrieved repository docs/ADRs into a clean prompt block for AI agents.
    Returns a safe fallback message when no docs were retrieved.
    """
    if not memory_bundle or not memory_bundle.docs:
        return "No repository documentation or ADR memory available for this PR."

    blocks = []
    total_chars = 0

    for idx, doc in enumerate(memory_bundle.docs, start=1):
        heading = f" > {doc.heading}" if doc.heading else ""
        header = (
            f"[Doc {idx}] {doc.path}{heading} "
            f"(kind={doc.kind}, relevance={doc.score:.2f})"
        )
        block = f"{header}\n{doc.text.strip()}"

        if total_chars + len(block) > MAX_MEMORY_CONTEXT_CHARS and blocks:
            break

        blocks.append(block)
        total_chars += len(block)

    return "\n\n---\n\n".join(blocks)

