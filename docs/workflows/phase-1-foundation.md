# Phase 1 — Foundation, Contracts, Fixtures & CI (COMPLETE)

## Status
**COMPLETE** — Frozen baseline for Phases 2–6.

## Owned Files (Frozen)
- `pyproject.toml`
- `scripts/check_forbidden_imports.py`
- `src/robert/__init__.py`
- `src/robert/models.py`
- `src/robert/scenario.py`
- `scenarios/course_example.json`
- `scenarios/infeasible_slot1_15min.json`
- `tests/conftest.py`
- `tests/test_phase1_foundation.py`

## Verification
```bash
.venv/bin/ruff check src tests scripts
.venv/bin/ruff format --check src tests scripts
.venv/bin/mypy --strict src tests scripts
.venv/bin/python scripts/check_forbidden_imports.py
.venv/bin/pytest -m phase1 -v
```
