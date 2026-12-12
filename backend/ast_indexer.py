import os
import re
from pathlib import Path
from typing import List, Dict
import tree_sitter_python as tspython
from tree_sitter import Language, Parser
from models import SymbolNode

PY_LANGUAGE = Language(tspython.language())

JS_TS_EXTS = (".js", ".jsx", ".ts", ".tsx", ".mjs")
CPP_EXTS = (".c", ".cpp", ".cc", ".cxx", ".h", ".hpp")
GO_EXTS = (".go",)
RUST_EXTS = (".rs",)
JAVA_EXTS = (".java",)

SKIP_DIRS = {
    "venv", ".venv", "__pycache__", "node_modules", "dist", "build",
    ".next", "target", "vendor", ".git", "out"
}

JS_SYMBOL_RE = re.compile(
    r"^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>)",
    re.MULTILINE,
)
GO_SYMBOL_RE = re.compile(
    r"^(?:func\s+(?:\([^)]+\)\s*)?([A-Za-z_]\w*)\s*\(|type\s+([A-Za-z_]\w*)\s+(?:struct|interface)\b)",
    re.MULTILINE,
)
RUST_SYMBOL_RE = re.compile(
    r"^(?:pub(?:\([^)]+\))?\s+)?(?:async\s+)?(?:fn\s+([A-Za-z_]\w*)|struct\s+([A-Za-z_]\w*)|enum\s+([A-Za-z_]\w*)|impl(?:<[^>]+>)?\s+([A-Za-z_]\w*))",
    re.MULTILINE,
)
JAVA_SYMBOL_RE = re.compile(
    r"^\s*(?:public|private|protected)?\s*(?:static\s+|final\s+|abstract\s+)*(?:class|interface|enum)\s+([A-Za-z_]\w*)|^\s*(?:public|private|protected)\s+(?:static\s+)?[\w<>\[\],\s]+\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*\{",
    re.MULTILINE,
)
CPP_SYMBOL_RE = re.compile(
    r"^\s*(?:class|struct)\s+([A-Za-z_]\w*)\s*[:{]|^\s*(?:[\w:*&<>]+\s+)+([A-Za-z_]\w*)\s*\([^;{}]*\)\s*(?:const\s*)?\{",
    re.MULTILINE,
)


class ASTIndexer:
    def __init__(self, repo_dir: str):
        self.repo_dir = Path(repo_dir)
        self.parser = Parser(PY_LANGUAGE)

    def detect_language(self) -> str:
        counts = {"python": 0, "javascript": 0, "cpp": 0, "go": 0, "rust": 0, "java": 0}
        for root, dirs, files in os.walk(self.repo_dir):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in SKIP_DIRS]
            for file in files:
                if file.endswith(".py"):
                    counts["python"] += 1
                elif file.endswith(JS_TS_EXTS):
                    counts["javascript"] += 1
                elif file.endswith(CPP_EXTS):
                    counts["cpp"] += 1
                elif file.endswith(GO_EXTS):
                    counts["go"] += 1
                elif file.endswith(RUST_EXTS):
                    counts["rust"] += 1
                elif file.endswith(JAVA_EXTS):
                    counts["java"] += 1
        best_lang, best_count = max(counts.items(), key=lambda kv: kv[1])
        return best_lang if best_count > 0 else "python"

    def index_repository(self) -> List[SymbolNode]:
        symbols: List[SymbolNode] = []
        for root, dirs, files in os.walk(self.repo_dir):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in SKIP_DIRS]
            for file in files:
                full_path = Path(root) / file
                rel_path = str(full_path.relative_to(self.repo_dir))
                if file.endswith(".py"):
                    symbols.extend(self._parse_python_file(full_path, rel_path))
                elif file.endswith(JS_TS_EXTS):
                    symbols.extend(self._parse_regex_file(full_path, rel_path, JS_SYMBOL_RE, class_group_indices=(1,)))
                elif file.endswith(GO_EXTS):
                    symbols.extend(self._parse_regex_file(full_path, rel_path, GO_SYMBOL_RE, class_group_indices=(1,)))
                elif file.endswith(RUST_EXTS):
                    symbols.extend(self._parse_regex_file(full_path, rel_path, RUST_SYMBOL_RE, class_group_indices=(1, 2, 3)))
                elif file.endswith(JAVA_EXTS):
                    symbols.extend(self._parse_regex_file(full_path, rel_path, JAVA_SYMBOL_RE, class_group_indices=(0,)))
                elif file.endswith(CPP_EXTS):
                    symbols.extend(self._parse_regex_file(full_path, rel_path, CPP_SYMBOL_RE, class_group_indices=(0,)))
        return symbols

    def _parse_python_file(self, full_path: Path, rel_path: str) -> List[SymbolNode]:
        source_bytes = full_path.read_bytes()
        tree = self.parser.parse(source_bytes)
        lines = source_bytes.decode("utf-8", errors="replace").splitlines()
        nodes: List[SymbolNode] = []

        def walk(node):
            if node.type in ("function_definition", "class_definition"):
                name_node = node.child_by_field_name("name")
                if name_node:
                    name = source_bytes[name_node.start_byte : name_node.end_byte].decode("utf-8")
                    start_line = node.start_point[0] + 1
                    end_line = node.end_point[0] + 1
                    signature = lines[start_line - 1].strip() if start_line <= len(lines) else name
                    nodes.append(
                        SymbolNode(
                            name=name,
                            kind="class" if node.type == "class_definition" else "function",
                            file_path=rel_path,
                            start_line=start_line,
                            end_line=end_line,
                            signature=signature,
                        )
                    )
            for child in node.children:
                walk(child)

        walk(tree.root_node)
        return nodes

    def _parse_regex_file(
        self, full_path: Path, rel_path: str, pattern: re.Pattern, class_group_indices: tuple
    ) -> List[SymbolNode]:
        text = full_path.read_text(encoding="utf-8", errors="replace")
        lines = text.splitlines()
        nodes: List[SymbolNode] = []
        for match in pattern.finditer(text):
            groups = match.groups()
            name = None
            kind = "function"
            for idx, val in enumerate(groups):
                if val:
                    name = val
                    if idx in class_group_indices:
                        kind = "class"
                    break
            if not name or name in ("if", "for", "while", "switch", "return", "catch"):
                continue
            start_line = text[: match.start()].count("\n") + 1
            signature = lines[start_line - 1].strip() if start_line <= len(lines) else name
            nodes.append(
                SymbolNode(
                    name=name,
                    kind=kind,
                    file_path=rel_path,
                    start_line=start_line,
                    end_line=min(len(lines), start_line + 15),
                    signature=signature,
                )
            )
        return nodes

    def read_files(self, rel_paths: List[str]) -> Dict[str, str]:
        contents: Dict[str, str] = {}
        for rel_path in rel_paths:
            target = (self.repo_dir / rel_path).resolve()
            if self.repo_dir.resolve() in target.parents and target.is_file():
                contents[rel_path] = target.read_text(encoding="utf-8", errors="replace")
        return contents
