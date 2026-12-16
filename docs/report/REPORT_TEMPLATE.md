# Course Project Report — Intelligent Warehouse Robot Management System (`Robert`)

## 1. Problem Formulation (20%)

### 1.1 Module 1 — Robot Path Planning (State-Space Search)
- **State representation**: `(row, col)` grid coordinate derived from `GridMap`.
- **Initial state**: Depot `S` (or pickup coordinate on return leg).
- **Actions & Transition model**: 4-connected deterministic moves (`UP, RIGHT, DOWN, LEFT`) into passable cells.
- **Goal test**: `state == goal`.
- **Path cost**: Sum of entered cell costs (`normal = 1`, `slow = 5`; `0` initial cost at start).
- **Heuristic (Greedy / A*)**: `h(n) = manhattan_distance(n, goal) * min(normal_cost, slow_cost)` — admissible and consistent for all positive-cost grids.

### 1.2 Module 2 — Robot Task Scheduling (Finite-Domain CSP)
- **Variables**: Pickup tasks `T = {t_1, ..., t_n}`.
- **Domains**: `(robot_id, slot_id)` pairs pruned by unary constraints (availability, eligibility, round-trip fit, exact slot, deadline).
- **Constraints**:
  - Unary: slot duration `>= round_trip_cost(task)`, robot availability, eligibility, exact/deadline slot.
  - Binary: no robot double-booked in the same slot; precedence `slot(t_after) > slot(t_before)`.

## 2. Algorithm Implementation & Pseudocode (30%)

### 2.1 Module 1 — Grid Search Algorithms (`src/robert/planning/algorithms.py`)
- **BFS**: FIFO queue (`collections.deque`) with `came_from` visited map; minimizes number of moves.
- **DFS**: LIFO stack (`list`) with cycle-safe `explored` set and reversed neighbor push so `UP` pops first.
- **UCS**: Min-heap `(g_cost, counter, coord)` with `best_g` relaxation; optimal for positive costs.
- **Greedy Best-First**: Min-heap `(h_cost, counter, coord)` with `explored` set; fast but non-optimal.
- **A\***: Min-heap `(g_cost + h_cost, h_cost, counter, coord)` with `best_g` relaxation and admissible Manhattan heuristic.

### 2.2 Module 2 — CSP Scheduling Solvers (`src/robert/scheduling/solvers.py`)
- **Backtracking**: Fixed `task_id` order, pairwise consistency check against assigned tasks.
- **BT + MRV**: Dynamic Minimum Remaining Values (`min(unassigned, key=(legal_count, task_id))`).
- **BT + MRV + FC**: MRV + Forward Checking pruning inconsistent neighbor values with rollback on backtrack.
- **MAC (AC-3)**: MRV + Maintaining Arc Consistency via AC-3 queue propagation and domain restoration.

## 3. Experimental Comparison (25%)

Reproducible benchmark command (`seed = 42`):
```bash
.venv/bin/python -m robert experiments --output-dir results/generated --seed 42
```

### 3.1 Experiment 1 — General Search
Aggregate across 12 instances (`10x10`, `20x20`, `50x50` with uniform/non-uniform costs, obstacle densities `0.15`/`0.30`, and 3 unreachable cases; 60 runs total):

| Algorithm | Found / Total | Avg Moves (found) | Avg Cost (found) | Avg Expanded | Avg Time (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| BFS | 9/12 | 51.33 | 87.33 | 800.2 | 1.854 |
| DFS | 9/12 | 163.56 | 308.44 | 353.4 | 1.006 |
| UCS | 9/12 | 52.89 | 62.22 | 798.5 | 3.236 |
| Greedy | 9/12 | 58.00 | 100.22 | 249.6 | 0.756 |
| A* | 9/12 | 52.89 | 62.22 | 395.4 | 1.599 |

Generated charts: `results/generated/exp1_expanded_nodes.svg`, `results/generated/exp1_runtime.svg`.

### 3.2 Experiment 2 — CSP Solving
Aggregate across 8 instances (golden feasible & infeasible + 6 seeded instances scaling up to 12 tasks, 4 robots, 5 slots; 32 runs total):

| Method | Feasible | Infeasible | Timeout | Avg Calls | Avg Backtracks | Avg Time (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Backtracking | 4 | 4 | 0 | 12.9 | 35.1 | 0.188 |
| Backtracking + MRV | 4 | 4 | 0 | 9.0 | 23.9 | 0.472 |
| Backtracking + MRV + FC | 4 | 4 | 0 | 7.1 | 4.4 | 0.238 |
| MAC (AC-3) | 4 | 4 | 0 | 5.4 | 2.5 | 1.291 |

Generated charts: `results/generated/exp2_calls_backtracks.svg`, `results/generated/exp2_runtime.svg`.

## 4. Analysis & Discussion (15%)
- **BFS vs UCS/A\***: BFS achieved the lowest average moves (`51.33`) on reachable maps, but paid higher weighted terrain cost (`87.33`) compared to UCS and A* (`62.22`).
- **A\* vs UCS**: Both guaranteed identical optimal costs on every reachable map, while A* expanded ~50% fewer nodes (`395.4` vs `798.5`) thanks to the admissible Manhattan heuristic.
- **Greedy vs A\***: Greedy expanded the fewest nodes (`249.6`) and ran fastest (`0.756 ms`), but produced suboptimal weighted paths (`100.22` avg cost).
- **CSP Heuristic & Propagation Tradeoff**: MRV + Forward Checking reduced average backtracks from `35.1` (plain BT) to `4.4` with near-baseline runtime (`0.238 ms` vs `0.188 ms` for plain BT, and fastest among heuristic solvers). MAC (AC-3) shrank the search tree even further (`5.4` calls, `2.5` backtracks), yet had the highest wall-clock time (`1.291 ms`) because heuristic and AC-3 queue propagation overhead outweighs pruning savings on small or lightly constrained instances.
- **Timeout vs Proved Infeasibility**: Distinguishing `ScheduleStatus.TIMEOUT` from `ScheduleStatus.INFEASIBLE` ensures warehouse managers never mistake an aborted search for a mathematical proof that no schedule exists.

## 5. Working Demonstration Summary (10%)
- Course example (`course_example.json`): feasible timetable with A* round trips (`A:16, B:12, C:8, D:16`).
- Infeasible variant (`infeasible_slot1_15min.json`): Slot 1 reduced to 15 min -> proved infeasible.
- Dynamic obstacle & robot availability recomputation.
