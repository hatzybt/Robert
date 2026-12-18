"""Phase 6 acceptance tests: deterministic seeded experiments and outputs."""

from __future__ import annotations

import csv
import json
import xml.etree.ElementTree as ET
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
        "exp1_expanded_nodes.svg",
        "exp1_runtime.svg",
        "exp2_calls_backtracks.svg",
        "exp2_runtime.svg",
    ]
    for filename in expected:
        target = tmp_path / filename
        assert target.exists(), f"Missing generated artifact: {filename}"
        assert target.stat().st_size > 0
        assert b"\r\n" not in target.read_bytes(), f"CRLF detected in {filename}"
        if filename.endswith(".svg"):
            ET.parse(target)

    with (tmp_path / "exp1_search.csv").open(encoding="utf-8") as handle:
        exp1_rows = list(csv.DictReader(handle))
    assert {r["grid_size"] for r in exp1_rows} == {"10x10", "20x20", "50x50"}
    assert {r["cost_mode"] for r in exp1_rows} == {"uniform", "non_uniform"}
    assert any(r["reachable_expected"] == "False" for r in exp1_rows)

    # UCS and A* must agree on optimal cost for every reachable instance
    by_inst: dict[str, dict[str, int]] = {}
    for r in exp1_rows:
        if r["reachable_expected"] == "True":
            by_inst.setdefault(r["instance_id"], {})[r["algorithm"]] = int(r["cost"])
    for inst_id, costs in by_inst.items():
        assert costs["ucs"] == costs["astar"], f"Cost mismatch on {inst_id}: {costs}"

    with (tmp_path / "exp2_csp.csv").open(encoding="utf-8") as handle:
        exp2_rows = list(csv.DictReader(handle))
    assert {r["expected_status"] for r in exp2_rows} == {"feasible", "infeasible"}
    for r in exp2_rows:
        assert r["status"] == r["expected_status"]


@pytest.mark.phase6
def test_experiments_deterministic_reproducibility(tmp_path: Path) -> None:
    run_a = tmp_path / "run_a"
    run_b = tmp_path / "run_b"
    run_experiments(output_dir=run_a, seed=42)
    run_experiments(output_dir=run_b, seed=42)

    exp1_a = json.loads((run_a / "exp1_search.json").read_text(encoding="utf-8"))
    exp1_b = json.loads((run_b / "exp1_search.json").read_text(encoding="utf-8"))
    for row_a, row_b in zip(exp1_a, exp1_b, strict=True):
        row_a.pop("runtime_ms")
        row_b.pop("runtime_ms")
    assert exp1_a == exp1_b

    exp2_a = json.loads((run_a / "exp2_csp.json").read_text(encoding="utf-8"))
    exp2_b = json.loads((run_b / "exp2_csp.json").read_text(encoding="utf-8"))
    for row_a, row_b in zip(exp2_a, exp2_b, strict=True):
        row_a.pop("runtime_ms")
        row_b.pop("runtime_ms")
    assert exp2_a == exp2_b
