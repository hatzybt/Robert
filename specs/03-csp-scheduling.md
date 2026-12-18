# Spec 03 — Module 2: CSP Task Scheduling (Phase 3)

## 1. Purpose
Formulate and solve warehouse task scheduling as a finite-domain Constraint Satisfaction Problem (CSP) in `src/robert/scheduling/csp.py` and `src/robert/scheduling/solvers.py` without external CSP/optimization libraries.

## 2. Required Interface (`src/robert/scheduling/`)
- `build_csp_problem(scenario: Scenario, round_trips: dict[str, RoundTripResult]) -> CSPProblem`
- `solve_schedule(scenario: Scenario, round_trips: dict[str, RoundTripResult], solver: CSPSolverType = CSPSolverType.BT_MRV_FC, timeout_seconds: float | None = None) -> ScheduleResult`

## 3. CSP Formulation
- **REQ-P3-001 (Variables & Domains)**:
  - Each `Task` (`task_id`) is a CSP variable.
  - Each domain value is `AssignmentValue(robot_id: str, slot_id: int)`.
  - Initial candidate domain for every task is the Cartesian product of all `robots` × `slots`, sorted deterministically by `(slot_id, robot_id)`.
- **REQ-P3-002 (Unary Constraints — Pre-Search Pruning)**:
  A value `(r, s)` MUST be pruned from `task_id`'s domain if ANY of the following holds:
  1. `s not in robot(r).available_slots`
  2. `task.eligible_robots is not None and r not in task.eligible_robots`
  3. `not round_trips[task_id].reachable` OR `round_trips[task_id].round_trip_cost > slot(s).duration`
  4. `task.exact_slot is not None and s != task.exact_slot`
  5. `task.deadline_slot is not None and s > task.deadline_slot`
  If any variable's domain becomes empty after unary pruning, the solver MAY immediately return `ScheduleStatus.INFEASIBLE` (unless `timeout_seconds == 0.0` triggers before check — see REQ-P3-006).
- **REQ-P3-003 (Binary Constraints)**:
  For any two distinct tasks `t1, t2` assigned `(r1, s1)` and `(r2, s2)`:
  1. **No robot double-booking**: `not (r1 == r2 and s1 == s2)`.
  2. **Precedence**: If `t1 in task(t2).after_tasks`, then `s2 > s1`. If `t2 in task(t1).after_tasks`, then `s1 > s2`.

## 4. Required Solvers
- **REQ-P3-004 (Deterministic Ordering)**:
  - Unassigned variables in fixed order MUST be sorted ascending by `task_id`.
  - MRV variable selection MUST break ties by `task_id` ascending: `min(unassigned, key=lambda t: (len(domains[t]), t))`.
  - Domain values MUST be tried in sorted `(slot_id, robot_id)` order.
- **REQ-P3-005 (Four Solver Variants)**:
  1. `BACKTRACKING`: Standard backtracking with fixed variable order and consistency check against already-assigned variables.
  2. `BT_MRV`: Backtracking with Minimum Remaining Values (MRV) dynamic variable ordering.
  3. `BT_MRV_FC`: Backtracking + MRV + Forward Checking (prune inconsistent values from unassigned neighbors on assignment; backtrack immediately on domain wipeout; restore pruned values cleanly).
  4. `MAC_AC3`: Backtracking + MRV + Maintaining Arc Consistency via AC-3 queue propagation (initial AC-3 before search and AC-3 after each assignment).
- **REQ-P3-006 (Timeout vs Proved Infeasibility)**:
  - If `timeout_seconds is not None` and elapsed time exceeds `timeout_seconds`, search MUST abort and return `ScheduleStatus.TIMEOUT` with `assignments=()`.
  - Only when the complete search space is exhausted without finding a valid assignment MAY the solver return `ScheduleStatus.INFEASIBLE`.
- **REQ-P3-007 (Uniform Metrics)**:
  All 4 solvers MUST track `recursive_calls` (count of recursive search invocations), `backtracks` (count of failed value/branch attempts), and `runtime_ms` via `time.perf_counter_ns()`.
- **REQ-P3-008 (Actionable Infeasibility Diagnostics)**:
  When unary pruning empties one or more domains, `ScheduleResult.reason` MUST identify the failing task ID(s) AND the concrete violated constraint(s) (e.g., unreachable pickup, `round_trip_cost > slot.duration` for `exact_slot`/`deadline_slot`, or zero available eligible robots). On `infeasible_slot1_15min.json`, `reason` MUST clearly state that Task `A` requires `16` min and is restricted to Slot `1` (`15` min).
- **REQ-P3-009 (Feasible-Slot Introspection)**:
  `src/robert/scheduling/` MUST expose `compute_feasible_slots(scenario: Scenario, round_trips: dict[str, RoundTripResult]) -> dict[str, tuple[int, ...]]` returning each task's sorted feasible `slot_id`s derived from unary CSP pruning (matching the Worked Demonstration table, e.g., `A:(1,), B:(2,3), C:(1,2,3), D:(1,)` on `course_example.json`) so the API and UI can display feasible slots even when no global schedule exists.

## 5. Acceptance Invariants
- On `course_example.json` (with A* round trips `A:16, B:12, C:8, D:16`), all 4 solvers MUST return `ScheduleStatus.FEASIBLE` and valid `assignments`.
- On `infeasible_slot1_15min.json` (Slot 1 = 15 min), all 4 solvers MUST return `ScheduleStatus.INFEASIBLE`.
- On any instance without timeout, all 4 solvers MUST agree on `FEASIBLE` vs `INFEASIBLE`.
