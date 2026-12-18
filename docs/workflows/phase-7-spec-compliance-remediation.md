# Phase 7 — Spec Compliance Remediation & Interactive Scenario Editor

## Prerequisites
- Phases 1–6 complete and passing all quality gates.
- Read `specs/00-master-requirements.md`, `specs/01-domain-models-and-scenarios.md` (`REQ-P1-007`, `REQ-P1-008`), `specs/02-path-planning.md` (`REQ-P2-008`), `specs/03-csp-scheduling.md` (`REQ-P3-008`, `REQ-P3-009`), `specs/04-integration-and-api.md` (`REQ-P4-003`, `REQ-P4-004`), `specs/05-web-simulator-ui.md` (`REQ-P5-003`–`REQ-P5-006`), and `specs/06-experiments-and-report.md` (`REQ-P6-004`).

## Recommended OpenCode Agents
`@simulator-engineer`, `@csp-engineer`, `@experiment-analyst`, `@spec-auditor`

## Owned Files
- `src/robert/scenario.py` (additive immutable mutators & custom scenario storage only; existing public signatures MUST remain untouched)
- `scenarios/multi_aisle_8x8.json` (new built-in multi-map fixture)
- `scenarios/custom/.gitkeep` (and `.gitignore` entry for user-created `scenarios/custom/*.json` if desired)
- `src/robert/scheduling/csp.py`, `src/robert/scheduling/solvers.py`, `src/robert/scheduling/__init__.py`
- `src/robert/integration/engine.py`
- `src/robert/api/app.py`
- `src/robert/__main__.py`
- `src/robert/web/static/index.html`, `src/robert/web/static/styles.css`, `src/robert/web/static/app.js`
- `src/robert/experiments/report.py`
- `tests/` (unit, API, UI, and regression tests for all Phase 7 requirements)

## Implementation Tasks
1. **Additive Scenario CRUD & Multi-Map Storage (`REQ-P1-007`, `REQ-P1-008`)**:
   - Add immutable mutators in `src/robert/scenario.py`: `with_grid_size`, `with_move_costs`, `with_depot`, `with_pickup`, `without_pickup`, `with_robot`, `without_robot`, `with_slot`, `without_slot`, `with_task`, `without_task`.
   - Add `CUSTOM_SCENARIOS_DIR = DEFAULT_SCENARIOS_DIR / "custom"`, `BUILTIN_SCENARIO_NAMES`, `list_all_scenarios()`, `load_scenario_by_name()`, `save_custom_scenario()`, and `delete_custom_scenario()` with path-traversal and golden-fixture protection.
   - Add `scenarios/multi_aisle_8x8.json` (weighted terrain, multiple tasks) to demonstrate multi-map support.
2. **CSP Diagnostics & Feasible-Slot Introspection (`REQ-P3-008`, `REQ-P3-009`)**:
   - Upgrade unary-pruning infeasibility `reason` in `src/robert/scheduling/solvers.py` to name the failing task(s) and concrete violated constraint(s) (e.g., on `infeasible_slot1_15min.json`: Task `A` requires `16` min and is restricted to Slot `1` (`15` min)).
   - Implement and export `compute_feasible_slots(scenario, round_trips) -> dict[str, tuple[int, ...]]`.
3. **Custom Scenario Persistence API & CLI Route Output (`REQ-P4-003`, `REQ-P4-004`, `REQ-P2-008`)**:
   - Extend `GET /api/scenarios` to include `"items"` (`name`, `source`, `readonly`) while preserving `"scenarios"`.
   - Update `GET /api/scenarios/{name}` to resolve built-ins then `scenarios/custom/{name}.json`.
   - Implement `POST /api/scenarios`, `PUT /api/scenarios/{name}`, and `DELETE /api/scenarios/{name}` with `403` protection for built-in golden fixtures.
   - Include `"feasible_slots"` in `POST /api/simulate` responses.
   - Print explicit outward/return route coordinates, moves, cost, expanded nodes, and runtime in `robert simulate`.
4. **Interactive Web Simulator Editor & Live UX (`REQ-P5-003`–`REQ-P5-006`)**:
   - Add grid resize (`rows × cols`), movement cost (`normal_cost`, `slow_cost`), grid edit mode (`Terrain cycle`, `Move Depot S`, `Place/Move Pickup`, `Delete Pickup`), and custom `(start, goal)` route-probe controls (supporting `start == goal`).
   - Add Robot CRUD (add/delete), Slot CRUD (add/delete + live debounced `input` duration editing), Task CRUD (add/delete/edit `pickup_id`, `exact_slot`, `deadline_slot`, `after_tasks`, `eligible_robots`), and a dedicated availability toggle on **every** `(robot, slot)` cell including assigned cells.
   - Add visible inline error banner for API/validation failures, **Save / Save As / Delete** custom scenario controls wired to the persistence API (updating the dropdown immediately without reload), and **Import / Export JSON**.
   - Add the **Tasks & Round-Trip Summary** table (constraints, outward, return, round trip, feasible slots), explicit route coordinate display + return-leg metrics, scheduler algorithm transparency, millisecond/sub-second timeout input, and active `Slot · Robot · Task` animation badge.
5. **Experiment 2 Paired Chart Fix (`REQ-P6-004`)**:
   - Update `src/robert/experiments/report.py` so `exp2_calls_backtracks.svg` visually plots **both** `Recursive Calls` and `Backtracks` (grouped/paired bars with legend), then regenerate `results/generated/`.
6. **Tests & Regression Coverage**:
   - Add comprehensive tests covering every new mutator, golden-fixture `403` protection, custom scenario round-trip CRUD, actionable infeasibility reason, `compute_feasible_slots`, CLI output, UI DOM/API contracts, and `exp2_calls_backtracks.svg` content.

## Acceptance Gates
```bash
python scripts/check_forbidden_imports.py
ruff format --check src tests scripts
ruff check src tests scripts
mypy --strict src tests scripts
pytest -v
```
