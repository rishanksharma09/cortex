from typing import List, Optional
from ..schemas import GraphContext, ImpactedFileCode, MemoryBundle, PrSummaryDoc

MAX_MEMORY_CONTEXT_CHARS = 10_000
MAX_PR_SUMMARIES_CHARS = 4_000
MAX_CALLER_CODE_TOTAL_CHARS = 18_000


def _format_pr_summaries_section(pr_summaries: List[PrSummaryDoc]) -> Optional[str]:
    if not pr_summaries:
        return None

    blocks: List[str] = ["### SIMILAR PAST MERGED PRS (from Qdrant history)"]
    total_chars = 0

    for pr in pr_summaries:
        header = f"[PR #{pr.prNumber}] {pr.title} (by {pr.author or 'unknown'}, relevance={pr.score:.2f})"
        block = f"{header}\n{pr.summary.strip()}"
        if total_chars + len(block) > MAX_PR_SUMMARIES_CHARS and len(blocks) > 1:
            break
        blocks.append(block)
        total_chars += len(block)

    return "\n\n".join(blocks)


def _format_graph_section(graph: Optional[GraphContext]) -> Optional[str]:
    if not graph:
        return None

    has_any = bool(graph.impactedFiles or graph.dependencies or graph.relatedTests)
    if not has_any:
        return None

    lines: List[str] = ["### DEPENDENCY GRAPH & BLAST RADIUS (from Neo4j AST index)"]

    if graph.impactedFiles:
        extra = max(0, graph.totalImpactedCount - len(graph.impactedFiles))
        suffix = f" (+{extra} more)" if extra > 0 else ""
        lines.append(
            f"- Impacted caller files (import the changed file(s)){suffix}: "
            + ", ".join(graph.impactedFiles)
        )
    else:
        lines.append("- Impacted caller files: none detected")

    if graph.dependencies:
        lines.append("- Direct internal dependencies imported by changed file(s): " + ", ".join(graph.dependencies))

    if graph.relatedTests:
        lines.append("- Related test files importing changed file(s): " + ", ".join(graph.relatedTests))
    else:
        lines.append("- Related test files importing changed file(s): none detected")

    return "\n".join(lines)


def _format_caller_code_section(caller_files: List[ImpactedFileCode]) -> Optional[str]:
    if not caller_files:
        return None

    blocks: List[str] = ["### IMPACTED CALLER FILE CODE (live from GitHub at PR commit)"]
    total_chars = 0

    for item in caller_files:
        note = " [TRUNCATED]" if item.truncated else ""
        block = f"File: {item.path}{note}\n```\n{item.content.strip()}\n```"
        if total_chars + len(block) > MAX_CALLER_CODE_TOTAL_CHARS and len(blocks) > 1:
            break
        blocks.append(block)
        total_chars += len(block)

    return "\n\n".join(blocks)


def format_memory_context(memory_bundle: Optional[MemoryBundle]) -> str:
    """
    Formats retrieved repository docs/ADRs (Qdrant), AST dependency graph (Neo4j),
    and live impacted caller code into a clean bounded prompt block for AI agents.
    """
    if not memory_bundle:
        return "No repository documentation, ADR memory, or dependency graph available for this PR."

    sections: List[str] = []

    if memory_bundle.docs:
        doc_blocks: List[str] = []
        total_chars = 0
        for idx, doc in enumerate(memory_bundle.docs, start=1):
            heading = f" > {doc.heading}" if doc.heading else ""
            header = (
                f"[Doc {idx}] {doc.path}{heading} "
                f"(kind={doc.kind}, relevance={doc.score:.2f})"
            )
            block = f"{header}\n{doc.text.strip()}"
            if total_chars + len(block) > MAX_MEMORY_CONTEXT_CHARS and doc_blocks:
                break
            doc_blocks.append(block)
            total_chars += len(block)
        sections.append("\n\n---\n\n".join(doc_blocks))
    else:
        sections.append("No repository documentation or ADR memory available for this PR.")

    graph_section = _format_graph_section(memory_bundle.graph)
    if graph_section:
        sections.append(graph_section)

    pr_section = _format_pr_summaries_section(memory_bundle.pr_summaries)
    if pr_section:
        sections.append(pr_section)

    caller_section = _format_caller_code_section(memory_bundle.impacted_files_code)
    if caller_section:
        sections.append(caller_section)

    return "\n\n===\n\n".join(sections)
