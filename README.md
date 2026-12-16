# Robert — Intelligent Warehouse Robot Management System

**Robert** is a Python simulator for warehouse robot path planning (Module 1: BFS, DFS, UCS, Greedy Best-First, A*) and finite-domain CSP task scheduling (Module 2: Backtracking, BT+MRV, BT+MRV+FC, MAC+AC-3), integrated with a zero-build FastAPI web dashboard and reproducible experimental benchmarking pipeline.

## Quickstart

```bash
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/pytest -m phase1 -v
```

Once Phase 4 & Phase 5 are implemented:
```bash
.venv/bin/python -m robert serve
```

## Architecture & Specifications

- **Normative Specs**: [specs/00-master-requirements.md](./specs/00-master-requirements.md) through [specs/06-experiments-and-report.md](./specs/06-experiments-and-report.md)
- **Architecture Overview**: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **Course Brief**: [docs/reference/Chapter 3 Project.docx](./docs/reference/Chapter%203%20Project.docx)
- **Report Template**: [docs/report/REPORT_TEMPLATE.md](./docs/report/REPORT_TEMPLATE.md)

## Deferrable Phase Workflows (OpenCode & Antigravity)

Phases 2–6 are packaged as contract-first work packages in [docs/workflows/](./docs/workflows/):
- **In OpenCode**: run `/execute-phase 2` (or `3`, `4`, `5`, `6`).
- **In Antigravity**: prompt `"Execute docs/workflows/phase-2-path-planning.md using robert-phase-executor"`.

## Team Branching & Quality Gates

1. Branch from `main`: `git checkout -b feat/phase-<N>-<short-name>`
2. Keep `src/robert/models.py` and `src/robert/scenario.py` frozen.
3. All PRs MUST pass:
   - `.venv/bin/ruff check src tests scripts`
   - `.venv/bin/ruff format --check src tests scripts`
   - `.venv/bin/mypy --strict src tests scripts`
   - `.venv/bin/python scripts/check_forbidden_imports.py`
   - `.venv/bin/pytest -m <completed_phases> -v`
