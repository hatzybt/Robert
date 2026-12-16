# Phase 4 — Integration Engine & FastAPI REST API

## Prerequisites
- Phase 2 and Phase 3 complete (`pytest -m "phase1 or phase2 or phase3"` passes).
- Read `specs/04-integration-and-api.md`.

## Recommended OpenCode Agent
`@simulator-engineer`

## Owned Files
- `src/robert/integration/__init__.py`
- `src/robert/integration/engine.py`
- `src/robert/integration/validator.py`
- `src/robert/api/__init__.py`
- `src/robert/api/app.py`
- `src/robert/__main__.py`
- `tests/test_phase4_integration_api.py`

## Implementation Tasks
1. Implement `validate_schedule` returning the 4 explicit `ValidationCheck` items (REQ-P4-002).
2. Implement `run_simulation` in `src/robert/integration/engine.py` wiring `compute_all_round_trips` -> `solve_schedule` -> `validate_schedule`.
3. Implement `create_app()` in `src/robert/api/app.py` with all REST endpoints (`/api/health`, `/api/scenarios`, `/api/scenarios/{name}`, `/api/plan`, `/api/simulate`, `/api/compare-search`, `/api/compare-csp`) and static serving of `src/robert/web/static/`.
4. Implement CLI subcommands (`serve`, `simulate`, `experiments`) in `src/robert/__main__.py`.
5. Verify `tests/test_phase4_integration_api.py` passes completely.

## Acceptance Gates
```bash
.venv/bin/ruff format src tests scripts
.venv/bin/ruff check src tests scripts
.venv/bin/mypy --strict src tests scripts
.venv/bin/python scripts/check_forbidden_imports.py
.venv/bin/pytest -m "phase1 or phase2 or phase3 or phase4" -v
```
