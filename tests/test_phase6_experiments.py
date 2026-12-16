"""Phase 6 acceptance tests: deterministic seeded experiments and outputs."""

from __future__ import annotations

from pathlib import Path

import pytest

from robert.experiments import run_experiments


@pytest.mark.phase6
def test_experiments_generate_required_artifacts(tmp_path: Path) -> None:
    run_experiments(output_dir=tmp_path, seed=42)
    expected = [
        "exp1_search.csv",
        "exp1_search.json",
        "exp1_summary.md",
        "exp2_csp.csv",
        "exp2_csp.json",
        "exp2_summary.md",
    ]
    for filename in expected:
        target = tmp_path / filename
        assert target.exists(), f"Missing generated artifact: {filename}"
        assert target.stat().st_size > 0
