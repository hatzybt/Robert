# Phase 2 — Module 1: Robot Path Planning

## Prerequisites
- Phase 1 complete (`pytest -m phase1` passes).
- Read `specs/00-master-requirements.md` and `specs/02-path-planning.md`.

## Recommended OpenCode Agent
`@pathfinding-engineer`

## Owned Files
- `src/robert/planning/__init__.py`
- `src/robert/planning/algorithms.py`
- `src/robert/planning/router.py`
- `tests/test_phase2_planning.py`

Do NOT modify `src/robert/models.py`, `src/robert/scenario.py`, or `src/robert/scheduling/`.

## Implementation Tasks
1. Implement `manhattan_distance(a: Coord, b: Coord) -> int`.
2. Implement `find_path(grid: GridMap, start: Coord, goal: Coord, algorithm: SearchAlgorithm) -> SearchResult` supporting all 5 algorithms:
   - `BFS`, `DFS`, `UCS`, `GREEDY`, `ASTAR`.
   - Follow exact `UP, RIGHT, DOWN, LEFT` neighbor order (`grid.neighbors(coord)`).
   - Follow uniform `expanded_nodes` (REQ-P2-004) and `perf_counter_ns` timing (REQ-P2-005).
   - Use `h(n) = manhattan_distance(n, goal) * grid.min_move_cost()` for `GREEDY` and `ASTAR`.
3. Implement `compute_round_trip` and `compute_all_round_trips` in `src/robert/planning/router.py`.
4. Expand `tests/test_phase2_planning.py` with edge cases (start==goal, unreachable, weighted terrain, UCS==ASTAR cost, path legality).

## Acceptance Gates
```bash
.venv/bin/ruff format src tests scripts
.venv/bin/ruff check src tests scripts
.venv/bin/mypy --strict src tests scripts
.venv/bin/python scripts/check_forbidden_imports.py
.venv/bin/pytest -m "phase1 or phase2" -v
```
