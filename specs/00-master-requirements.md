# Spec 00 — Master Requirements & Architecture Guardrails

The key words `MUST`, `MUST NOT`, `REQUIRED`, `SHALL`, `SHALL NOT`, `SHOULD`, `SHOULD NOT`, `MAY`, and `OPTIONAL` in all `specs/*.md` documents are to be interpreted as described in RFC 2119.

## 1. Project Goal
`Robert` is an Intelligent Warehouse Robot Management System simulator written in Python (`>=3.11`). It integrates:
1. **Module 1 — Grid Path Planning**: Classical state-space search algorithms (`BFS`, `DFS`, `UCS`, `Greedy Best-First Search`, `A*`) operating on 2D weighted grids with obstacles.
2. **Module 2 — CSP Task Scheduling**: Finite-domain constraint satisfaction solvers (`Backtracking`, `Backtracking + MRV`, `Backtracking + MRV + Forward Checking`, and optional `MAC (AC-3)`) assigning pickup tasks to `(robot_id, slot_id)` pairs.
3. **Integration & Live Web Simulator**: End-to-end pipeline computing A* round-trip travel times, feeding them into the CSP scheduler, validating all operational constraints, and serving a zero-build FastAPI web dashboard.
4. **Experimental Benchmarking & Report Pipeline**: Reproducible, seeded experiments comparing all search and CSP methods with automated CSV/JSON/Markdown tables and charts.

## 2. Course Grading Rubric Traceability

| Criterion | Weight | Primary Spec & Artifact Coverage |
| :--- | :---: | :--- |
| Problem formulation | 20% | `specs/01-domain-models-and-scenarios.md`, `specs/02-path-planning.md`, `specs/03-csp-scheduling.md`, `docs/report/REPORT_TEMPLATE.md` |
| Algorithm implementation and correctness | 30% | `src/robert/planning/`, `src/robert/scheduling/`, `tests/test_phase2_planning.py`, `tests/test_phase3_scheduling.py` |
| Experimental comparison | 25% | `specs/06-experiments-and-report.md`, `src/robert/experiments/`, `results/generated/` |
| Analysis and discussion | 15% | `docs/report/REPORT_TEMPLATE.md` (tradeoffs, heuristic overhead, infeasibility vs timeout) |
| Working demonstration and presentation | 10% | `specs/04-integration-and-api.md`, `specs/05-web-simulator-ui.md`, `src/robert/api/`, `src/robert/web/static/` |

## 3. Non-Negotiable Engineering Rules

- **REQ-P0-001 (No External Search/CSP Libraries)**: Modules under `src/robert/planning/` and `src/robert/scheduling/` MUST ONLY import from the Python standard library (`sys.stdlib_module_names`) and internal `robert` modules. Third-party graph, optimization, or constraint-solving libraries (`networkx`, `ortools`, `scipy`, `igraph`, `pulp`, `z3`, `python-constraint`, `simpleai`, `pathfinding`, `cvxpy`, `sympy`, etc.) MUST NOT be imported. Enforced automatically by `scripts/check_forbidden_imports.py`.
- **REQ-P0-002 (No Hard-Coded Maps, Routes, or Schedules)**: Algorithms MUST derive states, successors, path costs, heuristics, CSP variables, domains, and constraints dynamically from `Scenario` / `GridMap` inputs.
- **REQ-P0-003 (Deterministic Execution)**: Tie-breaking in neighbor expansion, priority queues, variable selection, and domain value ordering MUST be 100% deterministic.
- **REQ-P0-004 (Strict Static Typing & Linting)**: All Python code in `src/`, `tests/`, and `scripts/` MUST pass `mypy --strict`, `ruff check`, and `ruff format --check` with zero errors.
- **REQ-P0-005 (Pure Domain Core)**: `src/robert/models.py`, `src/robert/scenario.py`, `src/robert/planning/`, and `src/robert/scheduling/` MUST remain decoupled from FastAPI, Pydantic, and Matplotlib.
- **REQ-P0-006 (Timeout vs Proved Infeasibility)**: The CSP scheduler MUST distinguish `ScheduleStatus.INFEASIBLE` (complete search exhausted all possibilities) from `ScheduleStatus.TIMEOUT` (time budget exceeded).
- **Phase 1 Contract Policy**: Existing public signatures in `src/robert/models.py` and `src/robert/scenario.py` MUST remain backward-compatible so Phase 1 tests never break. Additive immutable scenario mutators and custom-scenario storage helpers in `src/robert/scenario.py` are permitted as governed by `specs/01-domain-models-and-scenarios.md` (`REQ-P1-007`, `REQ-P1-008`).

## 4. Explicit Out-of-Scope Boundaries
Per the course project brief (`docs/reference/Chapter 3 Project.docx`, *Integration — How the Product Works / Scope assumption*):
- Pickup and unloading time at stations is `0` minutes.
- Robot movement is deterministic (no stochastic delays).
- Multi-robot physical collision avoidance on grid cells is outside required scope.
- Physical robot hardware control is outside scope.
- Globally optimal scheduling (minimizing makespan) is outside required scope; returning any feasible assignment (or proving infeasibility) satisfies Module 2.

## 5. Phase Dependency & Parallelization Matrix

| Phase | Scope | Depends On | Can Run In Parallel With |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Domain models, scenario loader, fixtures, stubs, CI | — | — (Frozen First) |
| **Phase 2** | Module 1: Path Planning (`planning/`) | Phase 1 | Phase 3, Phase 5 (UI shell) |
| **Phase 3** | Module 2: CSP Scheduling (`scheduling/`) | Phase 1 | Phase 2, Phase 5 (UI shell) |
| **Phase 4** | Integration Engine & FastAPI REST API (`integration/`, `api/`) | Phase 2, Phase 3 | Phase 6 (benchmarks) |
| **Phase 5** | Zero-Build Web Simulator UI (`web/static/`) | Phase 4 (for live wiring; UI shell can start after Phase 1) | Phase 6 |
| **Phase 6** | Seeded Experiments, Charts & Report Tables (`experiments/`, `docs/report/`) | Phase 2, Phase 3 | Phase 4, Phase 5 |
| **Phase 7** | Spec Compliance Remediation: Interactive Scenario Editor, Custom Save API, Diagnostics & Chart Fixes | Phases 1–6 | — |
