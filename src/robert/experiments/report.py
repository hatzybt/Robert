"""Markdown summary tables and chart generator — Phase 6."""

from __future__ import annotations

from pathlib import Path
from typing import Any


def write_markdown_summary(
    exp1_rows: list[dict[str, Any]],
    exp2_rows: list[dict[str, Any]],
    output_dir: Path,
) -> None:
    """Write Markdown summary tables and charts to output_dir."""
    raise NotImplementedError("Implemented in Phase 6 (see specs/06-experiments-and-report.md).")
