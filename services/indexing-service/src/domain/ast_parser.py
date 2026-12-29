import logging
import os
import posixpath
from pathlib import Path, PurePosixPath
from typing import Dict, List, Literal, Optional, Set, Tuple

import tree_sitter_javascript as tsjs
import tree_sitter_python as tspython
import tree_sitter_typescript as tsts
from tree_sitter import Language, Node, Parser

from src.domain.chunker import IGNORED_DIRS
from src.domain.schemas import ImportEdge, ParsedFile

logger = logging.getLogger("indexing-service")

CodeLanguage = Literal["python", "typescript", "javascript"]

EXTENSION_TO_LANGUAGE: Dict[str, CodeLanguage] = {
    ".py": "python",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".mts": "typescript",
    ".cts": "typescript",
    ".js": "javascript",
    ".jsx": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
}

TS_JS_EXTENSIONS = (".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs")
JS_TO_TS_MAP = {
    ".js": (".ts", ".tsx", ".js", ".jsx"),
    ".jsx": (".tsx", ".ts", ".jsx", ".js"),
    ".mjs": (".mts", ".ts", ".mjs"),
    ".cjs": (".cts", ".ts", ".cjs"),
}

_PY_LANGUAGE = Language(tspython.language())
_TS_LANGUAGE = Language(tsts.language_typescript())
_TSX_LANGUAGE = Language(tsts.language_tsx())
_JS_LANGUAGE = Language(tsjs.language())


def _get_parser(rel_path: str, language: CodeLanguage) -> Parser:
    ext = Path(rel_path).suffix.lower()
    if language == "python":
        return Parser(_PY_LANGUAGE)
    if ext == ".tsx":
        return Parser(_TSX_LANGUAGE)
    if language == "typescript":
        return Parser(_TS_LANGUAGE)
    return Parser(_JS_LANGUAGE)


def normalize_repo_path(file_path: str) -> str:
    """Normalizes file paths to clean repo-relative POSIX form."""
    cleaned = file_path.strip().replace("\\", "/")
    while cleaned.startswith("./"):
        cleaned = cleaned[2:]
    if cleaned.startswith("b/"):
        cleaned = cleaned[2:]
    return cleaned.lstrip("/")


def is_test_file(rel_path: str) -> bool:
    """Heuristically identifies automated test files across Python and JS/TS repos."""
    normalized = normalize_repo_path(rel_path).lower()
    parts = normalized.split("/")
    filename = parts[-1]

    if any(p in {"test", "tests", "__tests__", "spec", "specs"} for p in parts[:-1]):
        return True
    if filename.startswith("test_") or filename.endswith("_test.py"):
        return True
    if ".test." in filename or ".spec." in filename:
        return True
    return False


def _node_text(node: Optional[Node], source: bytes) -> str:
    if node is None:
        return ""
    return source[node.start_byte : node.end_byte].decode("utf-8", errors="ignore")


def _strip_quotes(text: str) -> str:
    text = text.strip()
    if len(text) >= 2 and text[0] in {"'", '"', "`"} and text[-1] == text[0]:
        return text[1:-1]
    return text


def _extract_python_symbols_and_imports(
    root: Node,
    source: bytes,
    max_symbols: int,
) -> Tuple[List[str], List[Tuple[str, int, List[str]]]]:
    """
    Returns (symbols, imports) where each import tuple is:
      (module_path, relative_level, imported_names)
    """
    symbols: List[str] = []
    imports: List[Tuple[str, int, List[str]]] = []

    def add_symbol(name: str) -> None:
        if name and len(symbols) < max_symbols and name not in symbols:
            symbols.append(name)

    def handle_stmt(node: Node, top_level: bool) -> None:
        ntype = node.type

        if ntype in {"function_definition", "class_definition"} and top_level:
            name_node = node.child_by_field_name("name")
            add_symbol(_node_text(name_node, source))
            return

        if ntype == "decorated_definition" and top_level:
            for child in node.named_children:
                if child.type in {"function_definition", "class_definition"}:
                    name_node = child.child_by_field_name("name")
                    add_symbol(_node_text(name_node, source))
            return

        if ntype == "import_statement":
            for child in node.named_children:
                if child.type == "dotted_name":
                    imports.append((_node_text(child, source), 0, []))
                elif child.type == "aliased_import":
                    name_node = child.child_by_field_name("name")
                    mod = _node_text(name_node, source)
                    if mod:
                        imports.append((mod, 0, []))
            return

        if ntype == "import_from_statement":
            mod_node = node.child_by_field_name("module_name")
            level = 0
            module_name = ""
            if mod_node is not None:
                if mod_node.type == "relative_import":
                    raw = _node_text(mod_node, source)
                    stripped = raw.lstrip(".")
                    level = len(raw) - len(stripped)
                    module_name = stripped
                else:
                    module_name = _node_text(mod_node, source)

            imported_names: List[str] = []
            seen_import_kw = False
            for child in node.children:
                if child.type == "import":
                    seen_import_kw = True
                    continue
                if not seen_import_kw:
                    continue
                if child.type == "dotted_name":
                    imported_names.append(_node_text(child, source))
                elif child.type == "aliased_import":
                    name_node = child.child_by_field_name("name")
                    imported_names.append(_node_text(name_node, source))

            imports.append((module_name, level, imported_names))
            return

        # Recurse lightly into guarded blocks (e.g. `if TYPE_CHECKING:` or `try:`).
        if ntype in {"if_statement", "try_statement", "block", "elif_clause", "else_clause", "except_clause"}:
            for child in node.named_children:
                handle_stmt(child, top_level=False)

    for child in root.named_children:
        handle_stmt(child, top_level=True)

    return symbols, imports


def _extract_ts_js_symbols_and_imports(
    root: Node,
    source: bytes,
    max_symbols: int,
) -> Tuple[List[str], List[str]]:
    """Returns (symbols, import_specifiers) for TypeScript / JavaScript files."""
    symbols: List[str] = []
    specifiers: List[str] = []

    def add_symbol(name: str) -> None:
        if name and len(symbols) < max_symbols and name not in symbols:
            symbols.append(name)

    def add_specifier(raw: str) -> None:
        cleaned = _strip_quotes(raw)
        if cleaned:
            specifiers.append(cleaned)

    def capture_declaration_symbols(node: Node) -> None:
        ntype = node.type
        if ntype in {
            "function_declaration",
            "generator_function_declaration",
            "class_declaration",
            "abstract_class_declaration",
            "interface_declaration",
            "type_alias_declaration",
            "enum_declaration",
        }:
            add_symbol(_node_text(node.child_by_field_name("name"), source))
        elif ntype == "lexical_declaration":
            for child in node.named_children:
                if child.type == "variable_declarator":
                    add_symbol(_node_text(child.child_by_field_name("name"), source))

    def walk(node: Node, top_level: bool) -> None:
        ntype = node.type

        if top_level:
            if ntype == "export_statement":
                src_node = node.child_by_field_name("source")
                if src_node is not None:
                    add_specifier(_node_text(src_node, source))
                decl = node.child_by_field_name("declaration")
                if decl is not None:
                    capture_declaration_symbols(decl)
            else:
                capture_declaration_symbols(node)

        if ntype == "import_statement":
            src_node = node.child_by_field_name("source")
            if src_node is not None:
                add_specifier(_node_text(src_node, source))
            return

        if ntype == "call_expression":
            fn_node = node.child_by_field_name("function")
            args_node = node.child_by_field_name("arguments")
            fn_name = _node_text(fn_node, source)
            if fn_name in {"require", "import"} and args_node is not None:
                for arg in args_node.named_children:
                    if arg.type in {"string", "template_string"}:
                        text = _node_text(arg, source)
                        if "${" not in text:
                            add_specifier(text)
                        break

        for child in node.named_children:
            walk(child, top_level=False)

    for child in root.named_children:
        walk(child, top_level=True)

    return symbols, specifiers


def _resolve_ts_js_import(
    source_path: str,
    specifier: str,
    all_files: Set[str],
) -> Optional[str]:
    """Resolves a relative (or root-relative) TS/JS import to an existing repo file."""
    if not (specifier.startswith("./") or specifier.startswith("../") or specifier.startswith("/")):
        return None

    if specifier.startswith("/"):
        base = specifier.lstrip("/")
    else:
        source_dir = posixpath.dirname(source_path)
        base = posixpath.normpath(posixpath.join(source_dir, specifier))

    if base.startswith(".."):
        return None

    # 1. Exact match (rare, e.g. explicit .ts import)
    if base in all_files:
        return base

    # 2. ESM TS convention: './foo.js' importing './foo.ts'
    base_ext = PurePosixPath(base).suffix.lower()
    if base_ext in JS_TO_TS_MAP:
        stem = base[: -len(base_ext)]
        for alt_ext in JS_TO_TS_MAP[base_ext]:
            candidate = stem + alt_ext
            if candidate in all_files:
                return candidate

    # 3. Extension probing: './foo' -> './foo.ts', './foo.tsx', etc.
    for ext in TS_JS_EXTENSIONS:
        candidate = base + ext
        if candidate in all_files:
            return candidate

    # 4. Directory index barrel: './foo' -> './foo/index.ts', etc.
    for ext in TS_JS_EXTENSIONS:
        candidate = f"{base}/index{ext}"
        if candidate in all_files:
            return candidate

    return None


def _probe_python_module(module_rel: str, all_files: Set[str]) -> Optional[str]:
    cleaned = module_rel.strip("/")
    if not cleaned:
        return None
    for candidate in (f"{cleaned}.py", f"{cleaned}/__init__.py"):
        if candidate in all_files:
            return candidate
    return None


def _resolve_python_import(
    source_path: str,
    module_name: str,
    level: int,
    imported_names: List[str],
    all_files: Set[str],
) -> List[str]:
    """Resolves a Python import statement to one or more internal repo files."""
    candidates_base: List[str] = []

    if level > 0:
        cur_dir = posixpath.dirname(source_path)
        for _ in range(level - 1):
            cur_dir = posixpath.dirname(cur_dir)
        mod_path = module_name.replace(".", "/") if module_name else ""
        base = posixpath.normpath(posixpath.join(cur_dir, mod_path)) if mod_path else cur_dir
        if base == ".":
            base = ""
        if not base.startswith(".."):
            candidates_base.append(base)
    else:
        if not module_name:
            return []
        mod_path = module_name.replace(".", "/")
        candidates_base.append(mod_path)
        # Support common `src/` package layouts (e.g. `from core.config import x`).
        if not mod_path.startswith("src/"):
            candidates_base.append(f"src/{mod_path}")

    resolved: List[str] = []
    for base in candidates_base:
        # First check if imported names point to submodules (e.g. `from app import routes`).
        sub_matches: List[str] = []
        for name in imported_names:
            if name == "*":
                continue
            sub_base = f"{base}/{name}" if base else name
            hit = _probe_python_module(sub_base, all_files)
            if hit:
                sub_matches.append(hit)

        if sub_matches:
            resolved.extend(sub_matches)
            break

        direct = _probe_python_module(base, all_files)
        if direct:
            resolved.append(direct)
            break

    return resolved


def parse_repository_graph(
    repo_dir: str,
    repository_id: str,
    sha: str,
    max_file_bytes: int = 204_800,
    max_code_files: int = 1000,
    max_symbols_per_file: int = 50,
) -> Tuple[List[ParsedFile], List[ImportEdge]]:
    """
    Walks a cloned repository, parses Python/TypeScript/JavaScript files with tree-sitter,
    resolves internal import edges, and returns (parsed_files, import_edges).
    """
    root = Path(repo_dir).resolve()
    discovered: List[Tuple[str, Path, CodeLanguage]] = []

    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in IGNORED_DIRS)
        for filename in sorted(filenames):
            full_path = Path(dirpath) / filename
            if full_path.is_symlink():
                continue
            ext = full_path.suffix.lower()
            language = EXTENSION_TO_LANGUAGE.get(ext)
            if language is None:
                continue
            rel_path = full_path.relative_to(root).as_posix()
            discovered.append((rel_path, full_path, language))

    discovered.sort(key=lambda item: item[0])
    if len(discovered) > max_code_files:
        logger.warning(
            "Repository %s has %d code files; capping AST indexing to %d",
            repository_id,
            len(discovered),
            max_code_files,
        )
        discovered = discovered[:max_code_files]

    all_paths: Set[str] = {rel_path for rel_path, _, _ in discovered}
    parsed_files: List[ParsedFile] = []
    raw_py_imports: Dict[str, List[Tuple[str, int, List[str]]]] = {}
    raw_ts_imports: Dict[str, List[str]] = {}

    for rel_path, full_path, language in discovered:
        try:
            if full_path.stat().st_size > max_file_bytes:
                continue
            raw_bytes = full_path.read_bytes()
            if b"\x00" in raw_bytes:
                continue
            parser = _get_parser(rel_path, language)
            tree = parser.parse(raw_bytes)
        except Exception as exc:
            logger.debug("Skipping unparseable file %s: %s", rel_path, exc)
            continue

        if language == "python":
            symbols, py_imports = _extract_python_symbols_and_imports(
                tree.root_node, raw_bytes, max_symbols_per_file
            )
            raw_py_imports[rel_path] = py_imports
        else:
            symbols, ts_imports = _extract_ts_js_symbols_and_imports(
                tree.root_node, raw_bytes, max_symbols_per_file
            )
            raw_ts_imports[rel_path] = ts_imports

        parsed_files.append(
            ParsedFile(
                repository_id=repository_id,
                path=rel_path,
                language=language,
                is_test=is_test_file(rel_path),
                symbols=symbols,
                sha=sha,
            )
        )

    edge_set: Set[Tuple[str, str]] = set()
    parsed_paths: Set[str] = {pf.path for pf in parsed_files}

    for source_path, imports in raw_py_imports.items():
        for module_name, level, imported_names in imports:
            targets = _resolve_python_import(source_path, module_name, level, imported_names, all_paths)
            for target in targets:
                if target != source_path and target in parsed_paths:
                    edge_set.add((source_path, target))

    for source_path, specifiers in raw_ts_imports.items():
        for spec in specifiers:
            target = _resolve_ts_js_import(source_path, spec, all_paths)
            if target and target != source_path and target in parsed_paths:
                edge_set.add((source_path, target))

    edges = [ImportEdge(source=src, target=dst) for src, dst in sorted(edge_set)]
    return parsed_files, edges

