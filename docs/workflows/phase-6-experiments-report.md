# Phase 6 — Seeded Experiments, Charts & Report Pipeline

## Prerequisites
- Phase 2 and Phase 3 complete.
- Read `specs/06-experiments-and-report.md` and `docs/report/REPORT_TEMPLATE.md`.

## Recommended OpenCode Agent
`@experiment-analyst`

## Owned Files
- `src/robert/experiments/__init__.py`
- `src/robert/experiments/generator.py`
- `src/robert/experiments/runner.py`
- `src/robert/experiments/report.py`
- `docs/report/REPORT_TEMPLATE.md`
- `tests/test_phase6_experiments.py`

## Implementation Tasks
1. Implement deterministic seeded generators for Experiment 1 (`10x10`, `20x20`, `50x50`, uniform/non-uniform costs, obstacle densities, unreachable cases) and Experiment 2 (scaling feasible & proved-infeasible CSP instances).
2. Implement `run_experiments(output_dir: Path, seed: int = 42)` producing CSV, JSON, Markdown summary tables, and charts (`.png`/`.svg`).
3. Populate `docs/report/REPORT_TEMPLATE.md` with generated results and analysis.
4. Verify `tests/test_phase6_experiments.py` passes.

## Acceptance Gates
```bash
.venv/bin/ruff format src tests scripts
.venv/bin/ruff check src tests scripts
.venv/bin/mypy --strict src tests scripts
.venv/bin/python scripts/check_forbidden_imports.py
.venv/bin/pytest -v
```
