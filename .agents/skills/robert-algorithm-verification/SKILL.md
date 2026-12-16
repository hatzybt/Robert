---
name: robert-algorithm-verification
description: >-
  Verify mathematical and algorithmic correctness of Robert's Module 1 path
  planning and Module 2 CSP scheduling implementations against golden invariants.
---

# Robert Algorithm Verification

Use this skill after implementing or modifying `src/robert/planning/` or `src/robert/scheduling/`.

## Module 1 Checklist (Path Planning)
1. **Golden 5×5 Course Example**:
   - `BFS` to `A`: `4` moves, `12` min.
   - `ASTAR` to `A`: `8` moves, `8` min outward, `16` min round trip.
   - `ASTAR` round trips: `A=16`, `B=12`, `C=8`, `D=16`.
2. **Edge Cases**:
   - `start == goal` -> `found=True, path=(start,), moves=0, total_cost=0, expanded_nodes=0`.
   - Unreachable goal -> `found=False, path=(), moves=0, total_cost=0`.
3. **Optimality & Legality**:
   - `UCS.total_cost == ASTAR.total_cost` on all positive-cost maps.
   - Every path is contiguous 4-adjacent, in-bounds, obstacle-free, and `total_cost == sum(grid.entry_cost(c) for c in path[1:])`.

## Module 2 Checklist (CSP Scheduling)
1. **Golden 5×5 Course Example**:
   - All 4 solvers (`BACKTRACKING`, `BT_MRV`, `BT_MRV_FC`, `MAC_AC3`) return `FEASIBLE`.
2. **Infeasible Variant (`infeasible_slot1_15min.json`)**:
   - All 4 solvers return `INFEASIBLE` (proved infeasibility).
3. **Timeout Distinction**:
   - `timeout_seconds=0.0` (or tiny limit on hard instance) returns `ScheduleStatus.TIMEOUT`, never `INFEASIBLE`.
4. **Cross-Solver Equivalence**:
   - On any instance without timeout, all 4 solvers agree on `FEASIBLE` vs `INFEASIBLE`.
