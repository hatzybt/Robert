# Spec 02 — Module 1: Robot Path Planning (Phase 2)

## 1. Purpose
Implement classical grid path planning in `src/robert/planning/algorithms.py` and round-trip routing in `src/robert/planning/router.py` without any external search/graph libraries.

## 2. Required Interface (`src/robert/planning/`)
- `find_path(grid: GridMap, start: Coord, goal: Coord, algorithm: SearchAlgorithm) -> SearchResult`
- `manhattan_distance(a: Coord, b: Coord) -> int`
- `compute_round_trip(grid: GridMap, task: Task, algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR) -> RoundTripResult`
- `compute_all_round_trips(scenario: Scenario, algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR) -> dict[str, RoundTripResult]`

## 3. Normative Search Rules
- **REQ-P2-001 (State Space from Grid)**: States MUST be `Coord` values derived dynamically from `GridMap.in_bounds`, `GridMap.is_passable`, `GridMap.neighbors`, and `GridMap.entry_cost`.
- **REQ-P2-002 (Start == Goal)**: When `start == goal` (and `start` is passable), `find_path` MUST return `SearchResult(algorithm=algorithm, start=start, goal=goal, found=True, path=(start,), moves=0, total_cost=0, expanded_nodes=0, runtime_ms=...)`.
- **REQ-P2-003 (Unreachable Goal)**: When no path exists (or `start` or `goal` is impassable), `find_path` MUST return `found=False, path=(), moves=0, total_cost=0`.
- **REQ-P2-004 (Uniform Expansion Count Convention)**: `expanded_nodes` MUST increment by `1` ONLY when a non-goal node is popped from the frontier and its successors are generated.
- **REQ-P2-005 (Uniform Timing Convention)**: `runtime_ms` MUST measure pure search execution using `time.perf_counter_ns()` converted to milliseconds (`(end_ns - start_ns) / 1_000_000.0`).
- **REQ-P2-006 (Required Algorithms)**:
  1. `BFS`: FIFO queue (`collections.deque`), graph search with `explored` set, goal test on generation or pop (while honoring REQ-P2-002 & REQ-P2-004). Minimizes `moves`.
  2. `DFS`: LIFO stack (`list`), cycle-safe graph search with `explored` set; push neighbors in reverse order so `UP` is popped first.
  3. `UCS`: Min-heap (`heapq`) keyed by `(g_cost, counter, coord)` with `best_g` dictionary; goal test on pop so optimality is guaranteed.
  4. `GREEDY`: Min-heap (`heapq`) keyed by `(h_cost, counter, coord)` with `explored` set.
  5. `ASTAR`: Min-heap (`heapq`) keyed by `(g_cost + h_cost, h_cost, counter, coord)` with `best_g` dictionary; goal test on pop. Heuristic MUST be `h(n) = manhattan_distance(n, goal) * grid.min_move_cost()`, which is admissible and consistent for all positive-cost grids.
- **REQ-P2-007 (Explicit Round-Trip Computation)**: `compute_round_trip` MUST run `find_path(grid, grid.depot, pickup_coord, algorithm)` for the outward leg AND `find_path(grid, pickup_coord, grid.depot, algorithm)` for the return leg. If either leg has `found=False`, `reachable=False` and `round_trip_cost=0`. Otherwise `round_trip_cost = outward.total_cost + return_leg.total_cost`.
- **REQ-P2-008 (Complete Route & Return-Leg Visibility)**: Both `SearchResult.path` (explicit coordinate sequence) and full outward + return-leg metrics (`moves`, `total_cost`, `expanded_nodes`, `runtime_ms`) MUST be surfaced in simulator UI and CLI (`robert simulate`) outputs. Arbitrary `(start, goal)` planning — including `start == goal` — MUST be accessible via both the REST API (`/api/plan`) and the Web UI.

## 4. Acceptance Invariants
- On `course_example.json` to pickup `A`:
  - `BFS`: `found=True, moves=4, total_cost=12`.
  - `ASTAR`: `found=True, moves=8, total_cost=8`.
  - `UCS`: `found=True, total_cost=8`.
- On any valid grid with positive costs, `UCS.total_cost == ASTAR.total_cost` (and `UCS.found == ASTAR.found`).
- Every returned `path` MUST start at `start`, end at `goal`, contain only passable in-bounds 4-adjacent coordinates, and have `total_cost == sum(grid.entry_cost(c) for c in path[1:])`.
