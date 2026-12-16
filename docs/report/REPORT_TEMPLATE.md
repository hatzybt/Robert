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
*(Include concise pseudocode and implementation notes for BFS, DFS, UCS, Greedy, A*, Backtracking, BT+MRV, BT+MRV+FC, and MAC+AC-3.)*

## 3. Experimental Comparison (25%)

### 3.1 Experiment 1 — General Search
*(Insert generated table from `results/generated/exp1_summary.md` and charts `exp1_expanded_nodes.*`, `exp1_runtime.*`.)*

| Algorithm | Path Found | Moves | Cost | Expanded | Time (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| BFS | — | — | — | — | — |
| DFS | — | — | — | — | — |
| UCS | — | — | — | — | — |
| Greedy | — | — | — | — | — |
| A* | — | — | — | — | — |

### 3.2 Experiment 2 — CSP Solving
*(Insert generated table from `results/generated/exp2_summary.md` and charts `exp2_calls_backtracks.*`, `exp2_runtime.*`.)*

| Method | Status | Calls | Backtracks | Time (ms) |
| :--- | :---: | :---: | :---: | :---: |
| Backtracking | — | — | — | — |
| Backtracking + MRV | — | — | — | — |
| Backtracking + MRV + FC | — | — | — | — |
| MAC (AC-3) | — | — | — | — |

## 4. Analysis & Discussion (15%)
- Why BFS minimizes moves while UCS/A* minimize travel cost on weighted terrain.
- Why A* expands fewer nodes than UCS while preserving optimality.
- Why stronger CSP heuristics/propagation (MRV, FC, AC-3) drastically reduce recursive calls and backtracks on constrained/infeasible instances, yet can incur higher wall-clock overhead on tiny/easy instances.
- Importance of distinguishing `TIMEOUT` from `PROVED INFEASIBLE`.

## 5. Working Demonstration Summary (10%)
- Course example (`course_example.json`): feasible timetable with A* round trips (`A:16, B:12, C:8, D:16`).
- Infeasible variant (`infeasible_slot1_15min.json`): Slot 1 reduced to 15 min -> proved infeasible.
- Dynamic obstacle & robot availability recomputation.
