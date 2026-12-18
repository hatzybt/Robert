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

---

## 2. Algorithm Implementation & Pseudocode (30%)

### 2.1 Module 1 — Grid Search & Round-Trip Routing (`src/robert/planning/`)

**Shared Conventions (Normative across all 5 search algorithms)**:
- **Neighbor order**: `NEIGHBORS(grid, (r, c))` yields passable in-bounds cells in deterministic order `UP (-1, 0)`, `RIGHT (0, +1)`, `DOWN (+1, 0)`, `LEFT (0, -1)`.
- **Expansion count**: `expanded` increments by `1` *only* when a non-goal state is popped from the frontier and its successors are generated.
- **Timing**: `runtime_ms` measures pure search execution via `perf_counter_ns()`, excluding map loading and visualization.
- **Heuristic**: `H(n, goal) = (|n.row - goal.row| + |n.col - goal.col|) * grid.min_move_cost()`.

#### 2.1.1 Entry Point & Path Reconstruction
```text
function FIND_PATH(grid, start, goal, algorithm):
    t0 ← PERF_COUNTER_NS()
    if not grid.IS_PASSABLE(start) or not grid.IS_PASSABLE(goal) then
        return SearchResult(found=False, path=[], moves=0, cost=0, expanded=0, time=ELAPSED_MS(t0))
    if start == goal then
        return SearchResult(found=True, path=[start], moves=0, cost=0, expanded=0, time=ELAPSED_MS(t0))

    (found, path, cost, expanded) ← DISPATCH(algorithm, grid, start, goal)
    moves ← (LENGTH(path) - 1) if found else 0
    return SearchResult(found, path, moves, cost, expanded, time=ELAPSED_MS(t0))

function RECONSTRUCT_PATH(came_from, goal):
    path ← []
    curr ← goal
    while curr ≠ None do
        APPEND(path, curr)
        curr ← came_from[curr]
    REVERSE(path)
    return path
```

#### 2.1.2 Breadth-First Search (BFS)
```text
function BFS(grid, start, goal):
    queue ← FIFO_QUEUE([start])
    came_from ← { start: None }
    expanded ← 0

    while queue is not empty do
        current ← POP_LEFT(queue)
        if current == goal then
            path ← RECONSTRUCT_PATH(came_from, goal)
            return (True, path, SUM(grid.ENTRY_COST(c) for c in path[1:]), expanded)
        expanded ← expanded + 1
        for each nxt in grid.NEIGHBORS(current) do
            if nxt not in came_from then
                came_from[nxt] ← current
                PUSH_RIGHT(queue, nxt)

    return (False, [], 0, expanded)
```

#### 2.1.3 Depth-First Search (DFS — Cycle-Safe Graph Search)
```text
function DFS(grid, start, goal):
    stack ← LIFO_STACK([(start, None)])
    explored ← EMPTY_SET()
    came_from ← {}
    expanded ← 0

    while stack is not empty do
        (current, parent) ← POP(stack)
        if current in explored then
            continue
        came_from[current] ← parent
        if current == goal then
            path ← RECONSTRUCT_PATH(came_from, goal)
            return (True, path, SUM(grid.ENTRY_COST(c) for c in path[1:]), expanded)
        ADD(explored, current)
        expanded ← expanded + 1
        for each nxt in REVERSED(grid.NEIGHBORS(current)) do   // reversed so UP pops first
            if nxt not in explored then
                PUSH(stack, (nxt, current))

    return (False, [], 0, expanded)
```

#### 2.1.4 Uniform-Cost Search (UCS)
```text
function UCS(grid, start, goal):
    counter ← 0
    heap ← MIN_HEAP([(0, counter, start)])                     // (g_cost, tie_counter, state)
    best_g ← { start: 0 }
    came_from ← { start: None }
    expanded ← 0

    while heap is not empty do
        (g, _, current) ← POP_MIN(heap)
        if g > best_g[current] then
            continue                                           // skip stale heap entry
        if current == goal then
            path ← RECONSTRUCT_PATH(came_from, goal)
            return (True, path, g, expanded)
        expanded ← expanded + 1
        for each nxt in grid.NEIGHBORS(current) do
            ng ← g + grid.ENTRY_COST(nxt)
            if nxt not in best_g or ng < best_g[nxt] then
                best_g[nxt] ← ng
                came_from[nxt] ← current
                counter ← counter + 1
                PUSH_MIN(heap, (ng, counter, nxt))

    return (False, [], 0, expanded)
```

#### 2.1.5 Greedy Best-First Search
```text
function GREEDY_BEST_FIRST(grid, start, goal):
    min_cost ← grid.MIN_MOVE_COST()
    counter ← 0
    h0 ← MANHATTAN(start, goal) * min_cost
    heap ← MIN_HEAP([(h0, counter, start)])                    // (h_cost, tie_counter, state)
    explored ← EMPTY_SET()
    came_from ← { start: None }
    expanded ← 0

    while heap is not empty do
        (_, _, current) ← POP_MIN(heap)
        if current in explored then
            continue
        if current == goal then
            path ← RECONSTRUCT_PATH(came_from, goal)
            return (True, path, SUM(grid.ENTRY_COST(c) for c in path[1:]), expanded)
        ADD(explored, current)
        expanded ← expanded + 1
        for each nxt in grid.NEIGHBORS(current) do
            if nxt not in explored and nxt not in came_from then
                came_from[nxt] ← current
                counter ← counter + 1
                h ← MANHATTAN(nxt, goal) * min_cost
                PUSH_MIN(heap, (h, counter, nxt))

    return (False, [], 0, expanded)
```

#### 2.1.6 A\* Search
```text
function A_STAR(grid, start, goal):
    min_cost ← grid.MIN_MOVE_COST()
    counter ← 0
    h0 ← MANHATTAN(start, goal) * min_cost
    heap ← MIN_HEAP([(h0, h0, counter, start)])                // (f_cost, h_cost, tie_counter, state)
    best_g ← { start: 0 }
    came_from ← { start: None }
    expanded ← 0

    while heap is not empty do
        (f, h, _, current) ← POP_MIN(heap)
        g ← f - h
        if g > best_g[current] then
            continue                                           // skip stale heap entry
        if current == goal then
            path ← RECONSTRUCT_PATH(came_from, goal)
            return (True, path, g, expanded)
        expanded ← expanded + 1
        for each nxt in grid.NEIGHBORS(current) do
            ng ← g + grid.ENTRY_COST(nxt)
            if nxt not in best_g or ng < best_g[nxt] then
                best_g[nxt] ← ng
                came_from[nxt] ← current
                nh ← MANHATTAN(nxt, goal) * min_cost
                counter ← counter + 1
                PUSH_MIN(heap, (ng + nh, nh, counter, nxt))

    return (False, [], 0, expanded)
```

#### 2.1.7 Round-Trip Routing (`src/robert/planning/router.py`)
```text
function COMPUTE_ROUND_TRIP(grid, task, algorithm = ASTAR):
    pickup ← grid.pickups[task.pickup_id]
    outward ← FIND_PATH(grid, grid.depot, pickup, algorithm)
    return_leg ← FIND_PATH(grid, pickup, grid.depot, algorithm)
    reachable ← outward.found and return_leg.found
    round_trip_cost ← (outward.total_cost + return_leg.total_cost) if reachable else 0
    return RoundTripResult(task.task_id, task.pickup_id, algorithm, outward, return_leg, reachable, round_trip_cost)
```

---

### 2.2 Module 2 — CSP Task Scheduling Solvers (`src/robert/scheduling/`)

#### 2.2.1 CSP Formulation, Unary Pruning & Binary Consistency (`csp.py`)
```text
function BUILD_CSP_PROBLEM(scenario, round_trips):
    variables ← SORT(task.task_id for task in scenario.tasks)
    domains ← {}
    for each tid in variables do
        task ← scenario.task_map[tid]
        rt ← round_trips[tid]
        if rt == None or not rt.reachable then
            domains[tid] ← []
            continue
        candidates ← []
        for each slot in scenario.slots do
            if rt.round_trip_cost > slot.duration then continue
            if task.exact_slot ≠ None and slot.slot_id ≠ task.exact_slot then continue
            if task.deadline_slot ≠ None and slot.slot_id > task.deadline_slot then continue
            for each robot in scenario.robots do
                if slot.slot_id not in robot.available_slots then continue
                if task.eligible_robots ≠ None and robot.robot_id not in task.eligible_robots then continue
                APPEND(candidates, (slot.slot_id, robot.robot_id))
        domains[tid] ← SORT(candidates)                        // deterministic (slot_id, robot_id) order
    return CSPProblem(variables, domains, precedence_before, precedence_after)

function IS_CONSISTENT_PAIR(t1, v1, t2, v2, problem):
    if t1 == t2 then return (v1 == v2)
    if v1.robot_id == v2.robot_id and v1.slot_id == v2.slot_id then
        return False                                           // robot double-booking prohibited
    if t2 in problem.precedence_before[t1] and not (v1.slot_id > v2.slot_id) then
        return False
    if t1 in problem.precedence_before[t2] and not (v2.slot_id > v1.slot_id) then
        return False
    return True
```

#### 2.2.2 Solver Entry Point & Timeout vs. Proved Infeasibility (`solvers.py`)
```text
function SOLVE_SCHEDULE(scenario, round_trips, solver, timeout_seconds):
    require timeout_seconds == None or (IS_FINITE(timeout_seconds) and timeout_seconds >= 0)
    t0 ← PERF_COUNTER_NS()
    deadline ← (PERF_COUNTER() + timeout_seconds) if timeout_seconds ≠ None else None
    recursive_calls ← 0; backtracks ← 0

    try:
        CHECK_TIMEOUT(deadline)                                // raises SearchTimeoutError if exceeded
        problem ← BUILD_CSP_PROBLEM(scenario, round_trips)
        if any domain in problem.domains is empty then
            return ScheduleResult(status=INFEASIBLE, assignments=[], calls=0, backtracks=0, time=ELAPSED_MS(t0))

        solved ← RUN_SOLVER(solver, problem, deadline)
    catch SearchTimeoutError:
        return ScheduleResult(status=TIMEOUT, assignments=[], calls=recursive_calls, backtracks=backtracks, time=ELAPSED_MS(t0))

    if not solved then
        return ScheduleResult(status=INFEASIBLE, assignments=[], calls=recursive_calls, backtracks=backtracks, time=ELAPSED_MS(t0))
    return ScheduleResult(status=FEASIBLE, assignments=BUILD_ASSIGNMENTS(assignment), calls=recursive_calls, backtracks=backtracks, time=ELAPSED_MS(t0))
```

#### 2.2.3 Plain Backtracking (`BACKTRACKING`)
```text
function SOLVE_BT(idx):
    CHECK_TIMEOUT(deadline)
    recursive_calls ← recursive_calls + 1
    if idx == LENGTH(variables) then return True
    var ← variables[idx]
    for each val in domains[var] do
        CHECK_TIMEOUT(deadline)
        if IS_CONSISTENT_WITH_ASSIGNMENT(var, val, assignment, problem) then
            assignment[var] ← val
            if SOLVE_BT(idx + 1) then return True
            DELETE(assignment, var)
        backtracks ← backtracks + 1
    return False
```

#### 2.2.4 Backtracking + MRV (`BT_MRV`)
```text
function SOLVE_BT_MRV():
    CHECK_TIMEOUT(deadline)
    recursive_calls ← recursive_calls + 1
    unassigned ← [v for v in variables if v not in assignment]
    if unassigned is empty then return True

    var ← ARGMIN_{v in unassigned} (LEGAL_VALUE_COUNT(v, assignment), v)
    for each val in domains[var] do
        CHECK_TIMEOUT(deadline)
        if IS_CONSISTENT_WITH_ASSIGNMENT(var, val, assignment, problem) then
            assignment[var] ← val
            if SOLVE_BT_MRV() then return True
            DELETE(assignment, var)
        backtracks ← backtracks + 1
    return False
```

#### 2.2.5 Backtracking + MRV + Forward Checking (`BT_MRV_FC`)
```text
function SOLVE_BT_MRV_FC():
    CHECK_TIMEOUT(deadline)
    recursive_calls ← recursive_calls + 1
    unassigned ← [v for v in variables if v not in assignment]
    if unassigned is empty then return True

    var ← ARGMIN_{v in unassigned} (LENGTH(domains[v]), v)
    for each val in COPY(domains[var]) do
        CHECK_TIMEOUT(deadline)
        if not IS_CONSISTENT_WITH_ASSIGNMENT(var, val, assignment, problem) then
            backtracks ← backtracks + 1; continue

        assignment[var] ← val
        removed ← []; wipeout ← False
        for each other in unassigned with other ≠ var do
            (kept, pruned) ← PARTITION(domains[other], λ oval: IS_CONSISTENT_PAIR(var, val, other, oval, problem))
            if pruned is not empty then
                domains[other] ← kept
                APPEND(removed, (other, pruned))
            if domains[other] is empty then
                wipeout ← True; break

        if not wipeout and SOLVE_BT_MRV_FC() then return True
        RESTORE_AND_SORT(domains, removed)
        DELETE(assignment, var)
        backtracks ← backtracks + 1
    return False
```

#### 2.2.6 Maintaining Arc Consistency with AC-3 (`MAC_AC3`)
```text
function REVISE(Xi, Xj, domains, problem, removed):
    (kept, pruned) ← PARTITION(domains[Xi], λ vi: exists vj in domains[Xj] with IS_CONSISTENT_PAIR(Xi, vi, Xj, vj, problem))
    if pruned is not empty then
        domains[Xi] ← kept
        APPEND(removed, (Xi, pruned))
        return True
    return False

function AC3(domains, queue, problem, deadline):
    removed ← []
    in_queue ← SET(queue)
    while queue is not empty do
        CHECK_TIMEOUT(deadline)
        (Xi, Xj) ← POP_LEFT(queue)
        REMOVE(in_queue, (Xi, Xj))
        if REVISE(Xi, Xj, domains, problem, removed) then
            if domains[Xi] is empty then return (False, removed)
            for each Xk in problem.variables with Xk ≠ Xi and Xk ≠ Xj do
                if (Xk, Xi) not in in_queue then
                    ADD(in_queue, (Xk, Xi))
                    PUSH_RIGHT(queue, (Xk, Xi))
    return (True, removed)

function SOLVE_MAC_AC3():
    // Initial pass before recursion runs AC3 over all ordered pairs (Xi, Xj), Xi ≠ Xj
    CHECK_TIMEOUT(deadline)
    recursive_calls ← recursive_calls + 1
    unassigned ← [v for v in variables if v not in assignment]
    if unassigned is empty then return True

    var ← ARGMIN_{v in unassigned} (LENGTH(domains[v]), v)
    for each val in COPY(domains[var]) do
        CHECK_TIMEOUT(deadline)
        if not IS_CONSISTENT_WITH_ASSIGNMENT(var, val, assignment, problem) then
            backtracks ← backtracks + 1; continue

        old_domain ← domains[var]
        domains[var] ← [val]
        assignment[var] ← val
        queue ← FIFO_QUEUE([(other, var) for other in unassigned if other ≠ var])
        (ok, removed) ← AC3(domains, queue, problem, deadline)
        if ok and SOLVE_MAC_AC3() then return True

        RESTORE_AND_SORT(domains, removed)
        domains[var] ← old_domain
        DELETE(assignment, var)
        backtracks ← backtracks + 1
    return False
```

---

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

#### 3.1.1 Per-Grid-Size Scaling Summary (Mean over 4 instances per size)

| Grid Size | Algorithm | Mean Expanded | Mean Time (ms) |
| :---: | :--- | :---: | :---: |
| 10x10 | BFS | 81.2 | 0.172 |
| 10x10 | DFS | 45.5 | 0.120 |
| 10x10 | UCS | 80.8 | 0.245 |
| 10x10 | Greedy | 36.0 | 0.099 |
| 10x10 | A* | 50.8 | 0.178 |
| 20x20 | BFS | 314.5 | 0.690 |
| 20x20 | DFS | 140.0 | 0.403 |
| 20x20 | UCS | 313.0 | 1.059 |
| 20x20 | Greedy | 119.8 | 0.346 |
| 20x20 | A* | 187.5 | 0.681 |
| 50x50 | BFS | 2004.8 | 4.701 |
| 50x50 | DFS | 874.8 | 2.495 |
| 50x50 | UCS | 2001.8 | 8.404 |
| 50x50 | Greedy | 593.0 | 1.824 |
| 50x50 | A* | 948.0 | 3.936 |

#### 3.1.2 Detailed `10×10` Grid Results

| Instance | Mode | Density | Algorithm | Found | Moves | Cost | Expanded | Time (ms) |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| `grid_10x10_uniform_d15_reach` | uniform | 0.15 | BFS | True | 18 | 18 | 88 | 0.205 |
| `grid_10x10_uniform_d15_reach` | uniform | 0.15 | DFS | True | 30 | 30 | 31 | 0.092 |
| `grid_10x10_uniform_d15_reach` | uniform | 0.15 | UCS | True | 18 | 18 | 88 | 0.279 |
| `grid_10x10_uniform_d15_reach` | uniform | 0.15 | Greedy | True | 20 | 20 | 20 | 0.068 |
| `grid_10x10_uniform_d15_reach` | uniform | 0.15 | A* | True | 18 | 18 | 25 | 0.092 |
| `grid_10x10_non_uniform_d15_reach` | non_uniform | 0.15 | BFS | True | 18 | 42 | 84 | 0.168 |
| `grid_10x10_non_uniform_d15_reach` | non_uniform | 0.15 | DFS | True | 18 | 42 | 20 | 0.053 |
| `grid_10x10_non_uniform_d15_reach` | non_uniform | 0.15 | UCS | True | 18 | 22 | 82 | 0.249 |
| `grid_10x10_non_uniform_d15_reach` | non_uniform | 0.15 | Greedy | True | 18 | 42 | 18 | 0.059 |
| `grid_10x10_non_uniform_d15_reach` | non_uniform | 0.15 | A* | True | 18 | 22 | 27 | 0.105 |
| `grid_10x10_non_uniform_d30_reach` | non_uniform | 0.30 | BFS | True | 18 | 38 | 71 | 0.156 |
| `grid_10x10_non_uniform_d30_reach` | non_uniform | 0.30 | DFS | True | 46 | 86 | 49 | 0.143 |
| `grid_10x10_non_uniform_d30_reach` | non_uniform | 0.30 | UCS | True | 18 | 34 | 71 | 0.210 |
| `grid_10x10_non_uniform_d30_reach` | non_uniform | 0.30 | Greedy | True | 22 | 46 | 24 | 0.076 |
| `grid_10x10_non_uniform_d30_reach` | non_uniform | 0.30 | A* | True | 18 | 34 | 69 | 0.225 |
| `grid_10x10_non_uniform_d20_unreach` | non_uniform | 0.20 | BFS | False | 0 | 0 | 82 | 0.158 |
| `grid_10x10_non_uniform_d20_unreach` | non_uniform | 0.20 | DFS | False | 0 | 0 | 82 | 0.192 |
| `grid_10x10_non_uniform_d20_unreach` | non_uniform | 0.20 | UCS | False | 0 | 0 | 82 | 0.241 |
| `grid_10x10_non_uniform_d20_unreach` | non_uniform | 0.20 | Greedy | False | 0 | 0 | 82 | 0.195 |
| `grid_10x10_non_uniform_d20_unreach` | non_uniform | 0.20 | A* | False | 0 | 0 | 82 | 0.290 |

#### 3.1.3 Detailed `20×20` Grid Results

| Instance | Mode | Density | Algorithm | Found | Moves | Cost | Expanded | Time (ms) |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| `grid_20x20_uniform_d15_reach` | uniform | 0.15 | BFS | True | 38 | 38 | 338 | 0.712 |
| `grid_20x20_uniform_d15_reach` | uniform | 0.15 | DFS | True | 58 | 58 | 61 | 0.170 |
| `grid_20x20_uniform_d15_reach` | uniform | 0.15 | UCS | True | 38 | 38 | 338 | 1.100 |
| `grid_20x20_uniform_d15_reach` | uniform | 0.15 | Greedy | True | 40 | 40 | 46 | 0.172 |
| `grid_20x20_uniform_d15_reach` | uniform | 0.15 | A* | True | 38 | 38 | 52 | 0.192 |
| `grid_20x20_non_uniform_d15_reach` | non_uniform | 0.15 | BFS | True | 38 | 86 | 336 | 0.687 |
| `grid_20x20_non_uniform_d15_reach` | non_uniform | 0.15 | DFS | True | 52 | 108 | 53 | 0.133 |
| `grid_20x20_non_uniform_d15_reach` | non_uniform | 0.15 | UCS | True | 38 | 46 | 336 | 1.077 |
| `grid_20x20_non_uniform_d15_reach` | non_uniform | 0.15 | Greedy | True | 38 | 86 | 41 | 0.130 |
| `grid_20x20_non_uniform_d15_reach` | non_uniform | 0.15 | A* | True | 38 | 46 | 156 | 0.613 |
| `grid_20x20_non_uniform_d30_reach` | non_uniform | 0.30 | BFS | True | 38 | 90 | 280 | 0.699 |
| `grid_20x20_non_uniform_d30_reach` | non_uniform | 0.30 | DFS | True | 86 | 178 | 142 | 0.443 |
| `grid_20x20_non_uniform_d30_reach` | non_uniform | 0.30 | UCS | True | 44 | 60 | 274 | 1.060 |
| `grid_20x20_non_uniform_d30_reach` | non_uniform | 0.30 | Greedy | True | 46 | 94 | 88 | 0.274 |
| `grid_20x20_non_uniform_d30_reach` | non_uniform | 0.30 | A* | True | 44 | 60 | 238 | 0.830 |
| `grid_20x20_non_uniform_d20_unreach` | non_uniform | 0.20 | BFS | False | 0 | 0 | 304 | 0.661 |
| `grid_20x20_non_uniform_d20_unreach` | non_uniform | 0.20 | DFS | False | 0 | 0 | 304 | 0.867 |
| `grid_20x20_non_uniform_d20_unreach` | non_uniform | 0.20 | UCS | False | 0 | 0 | 304 | 0.999 |
| `grid_20x20_non_uniform_d20_unreach` | non_uniform | 0.20 | Greedy | False | 0 | 0 | 304 | 0.807 |
| `grid_20x20_non_uniform_d20_unreach` | non_uniform | 0.20 | A* | False | 0 | 0 | 304 | 1.090 |

#### 3.1.4 Detailed `50×50` Grid Results

| Instance | Mode | Density | Algorithm | Found | Moves | Cost | Expanded | Time (ms) |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| `grid_50x50_uniform_d15_reach` | uniform | 0.15 | BFS | True | 98 | 98 | 2142 | 5.066 |
| `grid_50x50_uniform_d15_reach` | uniform | 0.15 | DFS | True | 218 | 218 | 225 | 0.622 |
| `grid_50x50_uniform_d15_reach` | uniform | 0.15 | UCS | True | 98 | 98 | 2142 | 8.009 |
| `grid_50x50_uniform_d15_reach` | uniform | 0.15 | Greedy | True | 112 | 112 | 117 | 0.451 |
| `grid_50x50_uniform_d15_reach` | uniform | 0.15 | A* | True | 98 | 98 | 195 | 0.874 |
| `grid_50x50_non_uniform_d15_reach` | non_uniform | 0.15 | BFS | True | 98 | 194 | 2158 | 4.998 |
| `grid_50x50_non_uniform_d15_reach` | non_uniform | 0.15 | DFS | True | 248 | 512 | 267 | 0.771 |
| `grid_50x50_non_uniform_d15_reach` | non_uniform | 0.15 | UCS | True | 100 | 108 | 2149 | 11.648 |
| `grid_50x50_non_uniform_d15_reach` | non_uniform | 0.15 | Greedy | True | 102 | 210 | 107 | 0.440 |
| `grid_50x50_non_uniform_d15_reach` | non_uniform | 0.15 | A* | True | 100 | 108 | 243 | 1.278 |
| `grid_50x50_non_uniform_d30_reach` | non_uniform | 0.30 | BFS | True | 98 | 182 | 1746 | 4.124 |
| `grid_50x50_non_uniform_d30_reach` | non_uniform | 0.30 | DFS | True | 716 | 1544 | 1034 | 3.283 |
| `grid_50x50_non_uniform_d30_reach` | non_uniform | 0.30 | UCS | True | 104 | 136 | 1743 | 6.644 |
| `grid_50x50_non_uniform_d30_reach` | non_uniform | 0.30 | Greedy | True | 124 | 252 | 175 | 0.584 |
| `grid_50x50_non_uniform_d30_reach` | non_uniform | 0.30 | A* | True | 104 | 136 | 1381 | 5.433 |
| `grid_50x50_non_uniform_d20_unreach` | non_uniform | 0.20 | BFS | False | 0 | 0 | 1973 | 4.614 |
| `grid_50x50_non_uniform_d20_unreach` | non_uniform | 0.20 | DFS | False | 0 | 0 | 1973 | 5.306 |
| `grid_50x50_non_uniform_d20_unreach` | non_uniform | 0.20 | UCS | False | 0 | 0 | 1973 | 7.314 |
| `grid_50x50_non_uniform_d20_unreach` | non_uniform | 0.20 | Greedy | False | 0 | 0 | 1973 | 5.821 |
| `grid_50x50_non_uniform_d20_unreach` | non_uniform | 0.20 | A* | False | 0 | 0 | 1973 | 8.159 |

---

### 3.2 Experiment 2 — CSP Solving
Aggregate across 8 instances (golden feasible & infeasible + 6 seeded instances scaling up to 12 tasks, 4 robots, 5 slots; 32 runs total):

| Method | Feasible | Infeasible | Timeout | Avg Calls | Avg Backtracks | Avg Time (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Backtracking | 4 | 4 | 0 | 12.9 | 35.1 | 0.188 |
| Backtracking + MRV | 4 | 4 | 0 | 9.0 | 23.9 | 0.472 |
| Backtracking + MRV + FC | 4 | 4 | 0 | 7.1 | 4.4 | 0.238 |
| MAC (AC-3) | 4 | 4 | 0 | 5.4 | 2.5 | 1.291 |

Generated charts: `results/generated/exp2_calls_backtracks.svg`, `results/generated/exp2_runtime.svg`.

#### 3.2.1 Detailed Per-Instance CSP Results

| Instance | Tasks | Robots | Slots | Expected | Method | Status | Calls | Backtracks | Time (ms) |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: |
| `course_example` | 4 | 2 | 3 | feasible | Backtracking | feasible | 6 | 6 | 0.102 |
| `course_example` | 4 | 2 | 3 | feasible | BT + MRV | feasible | 5 | 4 | 0.098 |
| `course_example` | 4 | 2 | 3 | feasible | BT + MRV + FC | feasible | 5 | 0 | 0.067 |
| `course_example` | 4 | 2 | 3 | feasible | MAC (AC-3) | feasible | 5 | 0 | 0.184 |
| `infeasible_slot1_15min` | 4 | 2 | 3 | infeasible | Backtracking | infeasible | 0 | 0 | 0.026 |
| `infeasible_slot1_15min` | 4 | 2 | 3 | infeasible | BT + MRV | infeasible | 0 | 0 | 0.021 |
| `infeasible_slot1_15min` | 4 | 2 | 3 | infeasible | BT + MRV + FC | infeasible | 0 | 0 | 0.020 |
| `infeasible_slot1_15min` | 4 | 2 | 3 | infeasible | MAC (AC-3) | infeasible | 0 | 0 | 0.019 |
| `seeded_feasible_t6_r2_s4` | 6 | 2 | 4 | feasible | Backtracking | feasible | 31 | 71 | 0.266 |
| `seeded_feasible_t6_r2_s4` | 6 | 2 | 4 | feasible | BT + MRV | feasible | 7 | 11 | 0.195 |
| `seeded_feasible_t6_r2_s4` | 6 | 2 | 4 | feasible | BT + MRV + FC | feasible | 7 | 0 | 0.110 |
| `seeded_feasible_t6_r2_s4` | 6 | 2 | 4 | feasible | MAC (AC-3) | feasible | 7 | 0 | 0.553 |
| `seeded_feasible_t8_r3_s4` | 8 | 3 | 4 | feasible | Backtracking | feasible | 9 | 20 | 0.237 |
| `seeded_feasible_t8_r3_s4` | 8 | 3 | 4 | feasible | BT + MRV | feasible | 10 | 32 | 0.605 |
| `seeded_feasible_t8_r3_s4` | 8 | 3 | 4 | feasible | BT + MRV + FC | feasible | 9 | 1 | 0.230 |
| `seeded_feasible_t8_r3_s4` | 8 | 3 | 4 | feasible | MAC (AC-3) | feasible | 9 | 0 | 1.486 |
| `seeded_feasible_t12_r4_s5` | 12 | 4 | 5 | feasible | Backtracking | feasible | 20 | 78 | 0.421 |
| `seeded_feasible_t12_r4_s5` | 12 | 4 | 5 | feasible | BT + MRV | feasible | 13 | 38 | 1.277 |
| `seeded_feasible_t12_r4_s5` | 12 | 4 | 5 | feasible | BT + MRV + FC | feasible | 13 | 0 | 0.644 |
| `seeded_feasible_t12_r4_s5` | 12 | 4 | 5 | feasible | MAC (AC-3) | feasible | 13 | 0 | 3.786 |
| `seeded_infeasible_t5_r2_s3` | 5 | 2 | 3 | infeasible | Backtracking | infeasible | 5 | 10 | 0.065 |
| `seeded_infeasible_t5_r2_s3` | 5 | 2 | 3 | infeasible | BT + MRV | infeasible | 5 | 10 | 0.102 |
| `seeded_infeasible_t5_r2_s3` | 5 | 2 | 3 | infeasible | BT + MRV + FC | infeasible | 3 | 4 | 0.077 |
| `seeded_infeasible_t5_r2_s3` | 5 | 2 | 3 | infeasible | MAC (AC-3) | infeasible | 1 | 2 | 0.187 |
| `seeded_infeasible_t8_r3_s3` | 8 | 3 | 3 | infeasible | Backtracking | infeasible | 16 | 48 | 0.172 |
| `seeded_infeasible_t8_r3_s3` | 8 | 3 | 3 | infeasible | BT + MRV | infeasible | 16 | 48 | 0.581 |
| `seeded_infeasible_t8_r3_s3` | 8 | 3 | 3 | infeasible | BT + MRV + FC | infeasible | 10 | 15 | 0.301 |
| `seeded_infeasible_t8_r3_s3` | 8 | 3 | 3 | infeasible | MAC (AC-3) | infeasible | 4 | 9 | 1.469 |
| `seeded_infeasible_t10_r3_s4` | 10 | 3 | 4 | infeasible | Backtracking | infeasible | 16 | 48 | 0.213 |
| `seeded_infeasible_t10_r3_s4` | 10 | 3 | 4 | infeasible | BT + MRV | infeasible | 16 | 48 | 0.896 |
| `seeded_infeasible_t10_r3_s4` | 10 | 3 | 4 | infeasible | BT + MRV + FC | infeasible | 10 | 15 | 0.456 |
| `seeded_infeasible_t10_r3_s4` | 10 | 3 | 4 | infeasible | MAC (AC-3) | infeasible | 4 | 9 | 2.641 |

---

## 4. Analysis & Discussion (15%)
- **BFS vs. UCS / A\***: BFS achieved the lowest average moves (`51.33`) on reachable maps, but paid higher weighted terrain cost (`87.33`) compared to UCS and A* (`62.22`). On `50×50 non_uniform d=0.15`, BFS took `98` moves at cost `194`, whereas UCS and A* took `100` moves at optimal cost `108` by routing around slow `5`-minute aisles.
- **A\* vs. UCS Scaling**: Both guaranteed identical optimal costs on every reachable map across all 3 grid sizes, while A* expanded dramatically fewer nodes as grid size grew — on `50×50 non_uniform d=0.15`, A* expanded `243` nodes (`1.278 ms`) versus UCS's `2,149` nodes (`11.648 ms`), an **88.7% reduction** in expansions.
- **Effect of Obstacle Density**: Higher obstacle density (`0.30`) narrowed A*'s advantage over UCS (`1,381` vs. `1,743` expansions on `50×50`) because dense obstacles force detours that weaken Manhattan heuristic tightness.
- **Unreachable Goals**: On unreachable maps, all 5 algorithms expanded the exact same reachable component (`82` nodes on `10×10`, `304` on `20×20`, `1,973` on `50×50`), showing that DFS and Greedy lose their speed advantage when exhaustive search is required to prove no path exists.
- **CSP Heuristic & Propagation Tradeoff**: On `seeded_feasible_t12_r4_s5`, `BT + MRV + FC` solved with `0` backtracks versus `78` for plain Backtracking. On `seeded_infeasible_t10_r3_s4`, `MAC (AC-3)` proved infeasibility in `4` calls / `9` backtracks versus `16` calls / `48` backtracks for plain BT and BT+MRV, yet had the highest wall-clock time (`2.641 ms` vs. `0.213 ms`) because AC-3 queue propagation overhead outweighs pruning savings on small or lightly constrained instances.
- **Timeout vs. Proved Infeasibility**: Distinguishing `ScheduleStatus.TIMEOUT` from `ScheduleStatus.INFEASIBLE` ensures warehouse managers never mistake an aborted search for a mathematical proof that no schedule exists.

## 5. Working Demonstration Summary (10%)
- **Live deployed demo (Vercel):** <https://bobbyplaining.vercel.app> — FastAPI serverless function serving the REST API and zero-build UI, with custom scenarios persisted in Vercel Blob.
- Course example (`course_example.json`): feasible timetable with A* round trips (`A:16, B:12, C:8, D:16`).
- Infeasible variant (`infeasible_slot1_15min.json`): Slot 1 reduced to 15 min -> proved infeasible.
- Dynamic obstacle & robot availability recomputation.
