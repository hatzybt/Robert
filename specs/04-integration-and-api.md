# Spec 04 — Integration Engine & FastAPI REST API (Phase 4)

## 1. Purpose
Connect Module 1 (Path Planning) and Module 2 (CSP Scheduling) in `src/robert/integration/`, validate schedules, and expose the simulator REST API in `src/robert/api/app.py` and CLI entry point in `src/robert/__main__.py`.

## 2. Integration Engine (`src/robert/integration/`)
- **REQ-P4-001 (Dynamic End-to-End Pipeline)**:
  `run_simulation(scenario: Scenario, path_algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR, csp_solver: CSPSolverType = CSPSolverType.BT_MRV_FC, timeout_seconds: float | None = None) -> SimulationResult`
  MUST:
  1. Compute round trips dynamically for all tasks in `scenario` using `compute_all_round_trips(scenario, algorithm=path_algorithm)`.
  2. Solve the CSP dynamically using `solve_schedule(scenario, round_trips, solver=csp_solver, timeout_seconds=timeout_seconds)`.
  3. Validate the schedule using `validate_schedule(scenario, round_trips, schedule)`.
  4. Return a `SimulationResult` containing `scenario_name`, `round_trips`, `schedule`, and `validations`.
- **REQ-P4-002 (Four Explicit Validation Checks)**:
  `validate_schedule(scenario: Scenario, round_trips: dict[str, RoundTripResult], schedule: ScheduleResult) -> tuple[ValidationCheck, ...]`
  MUST return 4 named `ValidationCheck` items matching Figure 1:
  1. `all_tasks_assigned_once`: `"All tasks assigned once"`
  2. `no_robot_slot_conflict`: `"No robot assigned twice in a slot"`
  3. `deadlines_and_capabilities_satisfied`: `"Deadlines and capabilities satisfied"`
  4. `round_trips_fit_slots`: `"Round trips fit within slot durations"`
  When `schedule.status != ScheduleStatus.FEASIBLE`, all 4 checks (or applicable checks) MUST reflect non-feasible status cleanly without crashing.

## 3. FastAPI REST API (`src/robert/api/app.py`)
`create_app() -> FastAPI` MUST expose:
- `GET /`: Serves `src/robert/web/static/index.html`.
- `GET /static/...`: Serves static CSS/JS assets from `src/robert/web/static/`.
- `GET /api/health`: Returns `{"status": "ok", "version": "0.1.0"}`.
- `GET /api/scenarios`: Returns `{"scenarios": list_builtin_scenarios()}`.
- `GET /api/scenarios/{name}`: Returns full Scenario JSON or `404` if not found.
- `POST /api/plan`: Accepts `{ "scenario": <ScenarioDict>, "task_id": str, "algorithm": SearchAlgorithm }` (or optional `start`/`goal` coords); returns outward + return `SearchResult` and `RoundTripResult`.
- `POST /api/simulate`: Accepts `{ "scenario": <ScenarioDict>, "path_algorithm": "astar", "csp_solver": "bt_mrv_fc", "timeout_seconds": float | null }`; returns serialized `SimulationResult`.
- `POST /api/compare-search`: Accepts `{ "scenario": <ScenarioDict>, "task_id": str }`; runs all 5 `SearchAlgorithm`s on outward trip and returns comparison list.
- `POST /api/compare-csp`: Accepts `{ "scenario": <ScenarioDict>, "timeout_seconds": float | null }`; computes A* round trips once and runs all 4 `CSPSolverType`s, returning comparison list.

Invalid scenario payloads MUST return HTTP `422` or `400` with a clear JSON error message.

- **REQ-P4-003 (Custom Scenario Persistence API & Golden Protection)**:
  - `GET /api/scenarios`: MUST continue returning `"scenarios": list[str]` (all available built-in + custom scenario names) AND include `"items": [{"name": str, "source": "builtin" | "custom", "readonly": bool}, ...]`.
  - `GET /api/scenarios/{name}`: MUST resolve built-in fixtures first, then `scenarios/custom/{name}.json` (`400` on invalid/path-traversal name, `404` if neither exists).
  - `POST /api/scenarios`: accepts `{"name": str, "scenario": <ScenarioDict>}`, validates the payload via `scenario_from_dict`, rejects invalid names (`400`), rejects collisions with protected built-in golden names (`403`) or existing custom names (`409`), writes `scenarios/custom/{name}.json`, and returns HTTP `201` with metadata and the saved scenario.
  - `PUT /api/scenarios/{name}`: creates or updates `scenarios/custom/{name}.json`; returns `403` if `{name}` is a protected built-in golden fixture, and `400`/`422` on invalid name or scenario payload.
  - `DELETE /api/scenarios/{name}`: deletes `scenarios/custom/{name}.json`; returns `403` if `{name}` is a protected built-in golden fixture and `404` if not found.
- **REQ-P4-004 (Extended Simulation & CLI Outputs)**:
  - `POST /api/simulate` response MUST include `"feasible_slots": dict[str, list[int]]` (from `REQ-P3-009`) alongside `scenario_name`, `round_trips`, `schedule`, and `validations`.
  - `robert simulate <scenario_path>` CLI MUST print outward and return route coordinates (or `"NO PATH"`), moves, cost, expanded nodes, and runtime in addition to round-trip totals, timetable, and validation checks.

## 4. CLI Entry Point (`src/robert/__main__.py`)
- `robert serve [--host 127.0.0.1] [--port 8000]`: Starts Uvicorn serving `create_app()`.
- `robert simulate <scenario_path> [--solver bt_mrv_fc]`: Prints routes, timetable, and validation checks to stdout.
- `robert experiments [--output-dir results/generated]`: Runs Phase 6 experiments (delegating to `robert.experiments`).
