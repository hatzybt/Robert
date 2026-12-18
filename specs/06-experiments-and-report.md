# Spec 06 — Seeded Experiments, Charts & Report Pipeline (Phase 6)

## 1. Purpose
Provide reproducible, seeded experimental benchmarks for Module 1 (Experiment 1) and Module 2 (Experiment 2), plus automated CSV/JSON/Markdown table and chart generation in `src/robert/experiments/`.

## 2. Experiment 1 — General Search (`src/robert/experiments/`)
- **REQ-P6-001 (Grid Sizes & Factors)**:
  - MUST evaluate at least 3 grid sizes: `10x10`, `20x20`, and `50x50`.
  - MUST include uniform-cost maps (`slow_cost=1` or 0% slow cells) AND non-uniform maps (`normal_cost=1`, `slow_cost=5`).
  - MUST include multiple obstacle densities (e.g. `0.15` and `0.30`).
  - MUST include explicit unreachable start/goal instances.
- **REQ-P6-002 (Identical Instances & Metrics)**:
  - All 5 algorithms (`BFS`, `DFS`, `UCS`, `GREEDY`, `ASTAR`) MUST run on identical `(grid, start, goal)` instances.
  - Timing MUST exclude map generation and visualization.
  - Required output fields: `instance_id, grid_size, cost_mode, obstacle_density, reachable_expected, algorithm, path_found, moves, cost, expanded_nodes, runtime_ms`.

## 3. Experiment 2 — CSP Solving
- **REQ-P6-003 (Scaling & Feasibility)**:
  - MUST evaluate `BACKTRACKING`, `BT_MRV`, `BT_MRV_FC`, and `MAC_AC3` on identical CSP instances.
  - MUST scale numbers of tasks, robots, slots, and constraint tightness, including both **feasible** and **proved-infeasible** instances (with enough slots for feasible instances).
  - Required output fields: `instance_id, num_tasks, num_robots, num_slots, expected_status, method, status, recursive_calls, backtracks, runtime_ms`.

## 4. Deliverables & Report Generation
- **REQ-P6-004 (Generated Outputs)**:
  Writing to `results/generated/` (default):
  - `exp1_search.csv`, `exp1_search.json`, `exp1_summary.md`
  - `exp2_csp.csv`, `exp2_csp.json`, `exp2_summary.md`
  - Charts (`exp1_expanded_nodes.png`/`.svg`, `exp1_runtime.png`/`.svg`, `exp2_calls_backtracks.png`/`.svg`, `exp2_runtime.png`/`.svg`) using `matplotlib` if installed, or pure-Python SVG generation as fallback. `exp2_calls_backtracks.svg` (or `.png`) MUST visually plot **both** `Recursive Calls` and `Backtracks` (e.g., grouped/paired bars or side-by-side panels), not calls alone.
- **REQ-P6-005 (Report Template)**:
  `docs/report/REPORT_TEMPLATE.md` MUST contain structured sections for Problem Formulation, Pseudocode, Experiment 1 & 2 Tables/Figures, and Analysis & Discussion (including why heuristics do not always reduce wall-clock runtime on small or lightly constrained instances).
