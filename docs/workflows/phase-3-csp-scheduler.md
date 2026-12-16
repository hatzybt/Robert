# Phase 3 — Module 2: CSP Task Scheduling

## Prerequisites
- Phase 1 complete (`pytest -m phase1` passes).
- Read `specs/00-master-requirements.md` and `specs/03-csp-scheduling.md`.

## Recommended OpenCode Agent
`@csp-engineer`

## Owned Files
- `src/robert/scheduling/__init__.py`
- `src/robert/scheduling/csp.py`
- `src/robert/scheduling/solvers.py`
- `tests/test_phase3_scheduling.py`

Do NOT modify `src/robert/models.py`, `src/robert/scenario.py`, or `src/robert/planning/`.

## Implementation Tasks
1. Implement `CSPProblem` and `build_csp_problem(scenario, round_trips)` in `src/robert/scheduling/csp.py` with full unary pruning (REQ-P3-002) and deterministic `(slot_id, robot_id)` domain ordering.
2. Implement all 4 solvers in `src/robert/scheduling/solvers.py`:
   - `BACKTRACKING`
   - `BT_MRV`
   - `BT_MRV_FC`
   - `MAC_AC3`
3. Enforce timeout handling (`ScheduleStatus.TIMEOUT`) vs complete-search exhaustion (`ScheduleStatus.INFEASIBLE`).
4. Track `recursive_calls`, `backtracks`, and `runtime_ms` uniformly across all 4 solvers.
5. Verify `tests/test_phase3_scheduling.py` (course example feasible, Slot 1=15min proved infeasible, timeout distinction, cross-solver equivalence).

## Acceptance Gates
```bash
.venv/bin/ruff format src tests scripts
.venv/bin/ruff check src tests scripts
.venv/bin/mypy --strict src tests scripts
.venv/bin/python scripts/check_forbidden_imports.py
.venv/bin/pytest -m "phase1 or phase3" -v
```
