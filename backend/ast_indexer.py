import os
from pathlib import Path
from typing import List, Dict
import tree_sitter_python as tspython
from tree_sitter import Language, Parser
from models import SymbolNode

PY_LANGUAGE = Language(tspython.language())


class ASTIndexer:
    def __init__(self, repo_dir: str):
        self.repo_dir = Path(repo_dir)
        self.parser = Parser(PY_LANGUAGE)

    def index_repository(self) -> List[SymbolNode]:
        symbols: List[SymbolNode] = []
        for root, dirs, files in os.walk(self.repo_dir):
            dirs[:] = [
                d
                for d in dirs
                if not d.startswith(".")
                and d not in ("venv", ".venv", "__pycache__", "node_modules")
            ]
            for file in files:
                if file.endswith(".py"):
                    full_path = Path(root) / file
                    rel_path = str(full_path.relative_to(self.repo_dir))
                    symbols.extend(self._parse_file(full_path, rel_path))
        return symbols

    def _parse_file(self, full_path: Path, rel_path: str) -> List[SymbolNode]:
        source_bytes = full_path.read_bytes()
        tree = self.parser.parse(source_bytes)
        lines = source_bytes.decode("utf-8", errors="replace").splitlines()
        nodes: List[SymbolNode] = []

        def walk(node):
            if node.type in ("function_definition", "class_definition"):
                name_node = node.child_by_field_name("name")
                if name_node:
                    name = source_bytes[
                        name_node.start_byte : name_node.end_byte
                    ].decode("utf-8")
                    start_line = node.start_point[0] + 1
                    end_line = node.end_point[0] + 1
                    signature = (
                        lines[start_line - 1].strip()
                        if start_line <= len(lines)
                        else name
                    )
                    nodes.append(
                        SymbolNode(
                            name=name,
                            kind=(
                                "class"
                                if node.type == "class_definition"
                                else "function"
                            ),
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

    def read_files(self, rel_paths: List[str]) -> Dict[str, str]:
        contents: Dict[str, str] = {}
        for rel_path in rel_paths:
            target = (self.repo_dir / rel_path).resolve()
            if self.repo_dir.resolve() in target.parents and target.is_file():
                contents[rel_path] = target.read_text(
                    encoding="utf-8", errors="replace"
                )
        return contents
