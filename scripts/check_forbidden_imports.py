"""AST-based import guard enforcing REQ-P0-001 (no external search/CSP libraries)."""

from __future__ import annotations

import ast
import sys
from pathlib import Path

PROTECTED_DIRS = (
    Path("src/robert/planning"),
    Path("src/robert/scheduling"),
)

ALLOWED_TOP_LEVEL_MODULES = frozenset(sys.stdlib_module_names) | {"robert", "__future__"}


def find_forbidden_imports(repo_root: Path) -> list[str]:
    """Return a list of human-readable violations for protected directories."""
    violations: list[str] = []
    for rel_dir in PROTECTED_DIRS:
        target_dir = repo_root / rel_dir
        if not target_dir.exists():
            continue
        for py_file in sorted(target_dir.rglob("*.py")):
            source = py_file.read_text(encoding="utf-8")
            tree = ast.parse(source, filename=str(py_file))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top_level = alias.name.split(".", maxsplit=1)[0]
                        if top_level not in ALLOWED_TOP_LEVEL_MODULES:
                            violations.append(
                                f"{py_file.relative_to(repo_root).as_posix()}:{node.lineno}: "
                                f"forbidden import '{alias.name}'"
                            )
                elif isinstance(node, ast.ImportFrom):
                    if node.level > 0:
                        continue
                    if node.module is None:
                        continue
                    top_level = node.module.split(".", maxsplit=1)[0]
                    if top_level not in ALLOWED_TOP_LEVEL_MODULES:
                        violations.append(
                            f"{py_file.relative_to(repo_root).as_posix()}:{node.lineno}: "
                            f"forbidden import from '{node.module}'"
                        )
    return violations


def main() -> int:
    """CLI entry point for CI and local verification."""
    repo_root = Path(__file__).resolve().parent.parent
    violations = find_forbidden_imports(repo_root)
    if violations:
        print("Forbidden imports detected in protected core modules:", file=sys.stderr)
        for item in violations:
            print(f"  - {item}", file=sys.stderr)
        return 1
    print("Import guard passed: planning/ and scheduling/ use only stdlib + robert.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
