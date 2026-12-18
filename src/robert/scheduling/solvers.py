"""CSP solvers (Backtracking, BT+MRV, BT+MRV+FC, MAC+AC3) — Phase 3."""

from __future__ import annotations

import math
import time
from collections import deque

from robert.models import (
    AssignmentValue,
    CSPSolverType,
    RoundTripResult,
    Scenario,
    ScheduleResult,
    ScheduleStatus,
    TaskAssignment,
)
from robert.scheduling.csp import CSPProblem, build_csp_problem, is_consistent_pair


class _SearchTimeoutError(Exception):
    """Raised internally when elapsed wall time exceeds timeout_seconds."""


def _select_mrv_variable(
    unassigned: list[str],
    domains: dict[str, list[AssignmentValue]],
) -> str:
    """Select the smallest raw domain with task-ID tie-breaking."""
    return min(unassigned, key=lambda task_id: (len(domains[task_id]), task_id))


def _check_timeout(deadline: float | None) -> None:
    if deadline is not None and time.perf_counter() >= deadline:
        raise _SearchTimeoutError


def _is_consistent_with_assignment(
    var: str,
    val: AssignmentValue,
    assignment: dict[str, AssignmentValue],
    problem: CSPProblem,
) -> bool:
    for other, other_val in assignment.items():
        if not is_consistent_pair(var, val, other, other_val, problem):
            return False
    return True


def _revise(
    xi: str,
    xj: str,
    domains: dict[str, list[AssignmentValue]],
    problem: CSPProblem,
    removed: list[tuple[str, list[AssignmentValue]]],
) -> bool:
    """Remove values from domains[xi] that have no consistent support in domains[xj]."""
    pruned: list[AssignmentValue] = []
    kept: list[AssignmentValue] = []
    xj_domain = domains[xj]
    for vi in domains[xi]:
        if any(is_consistent_pair(xi, vi, xj, vj, problem) for vj in xj_domain):
            kept.append(vi)
        else:
            pruned.append(vi)
    if pruned:
        domains[xi] = kept
        removed.append((xi, pruned))
        return True
    return False


def _ac3(
    domains: dict[str, list[AssignmentValue]],
    queue: deque[tuple[str, str]],
    problem: CSPProblem,
    deadline: float | None,
) -> tuple[bool, list[tuple[str, list[AssignmentValue]]]]:
    """Enforce arc consistency on queue, returning (ok, rollback_log)."""
    removed: list[tuple[str, list[AssignmentValue]]] = []
    in_queue: set[tuple[str, str]] = set(queue)
    while queue:
        _check_timeout(deadline)
        xi, xj = queue.popleft()
        in_queue.discard((xi, xj))
        if _revise(xi, xj, domains, problem, removed):
            if not domains[xi]:
                return False, removed
            for xk in problem.variables:
                if xk != xi and xk != xj:
                    arc = (xk, xi)
                    if arc not in in_queue:
                        in_queue.add(arc)
                        queue.append(arc)
    return True, removed


def _restore_removed(
    domains: dict[str, list[AssignmentValue]],
    removed: list[tuple[str, list[AssignmentValue]]],
) -> None:
    """Restore pruned values and re-sort affected domains deterministically."""
    touched: set[str] = set()
    for var, vals in reversed(removed):
        domains[var].extend(vals)
        touched.add(var)
    for var in touched:
        domains[var].sort()


def solve_schedule(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
    solver: CSPSolverType = CSPSolverType.BT_MRV_FC,
    timeout_seconds: float | None = None,
) -> ScheduleResult:
    """Solve the task scheduling CSP with the selected solver and optional timeout."""
    if timeout_seconds is not None and (not math.isfinite(timeout_seconds) or timeout_seconds < 0):
        raise ValueError(
            f"timeout_seconds must be a finite non-negative number, got {timeout_seconds}."
        )

    t0_ns = time.perf_counter_ns()
    deadline = (time.perf_counter() + timeout_seconds) if timeout_seconds is not None else None

    recursive_calls = 0
    backtracks = 0

    def elapsed_ms() -> float:
        return (time.perf_counter_ns() - t0_ns) / 1_000_000.0

    try:
        _check_timeout(deadline)
        problem = build_csp_problem(scenario, round_trips)

        empty_vars = [v for v in problem.variables if not problem.domains[v]]
        if empty_vars:
            return ScheduleResult(
                solver=solver,
                status=ScheduleStatus.INFEASIBLE,
                assignments=(),
                recursive_calls=0,
                backtracks=0,
                runtime_ms=elapsed_ms(),
                reason=f"Unary pruning emptied domain(s) for task(s): {', '.join(empty_vars)}.",
            )

        assignment: dict[str, AssignmentValue] = {}
        domains = {var: list(vals) for var, vals in problem.domains.items()}

        def solve_bt(idx: int) -> bool:
            nonlocal recursive_calls, backtracks
            _check_timeout(deadline)
            recursive_calls += 1
            if idx == len(problem.variables):
                return True
            var = problem.variables[idx]
            for val in domains[var]:
                _check_timeout(deadline)
                if _is_consistent_with_assignment(var, val, assignment, problem):
                    assignment[var] = val
                    if solve_bt(idx + 1):
                        return True
                    del assignment[var]
                backtracks += 1
            return False

        def solve_bt_mrv() -> bool:
            nonlocal recursive_calls, backtracks
            _check_timeout(deadline)
            recursive_calls += 1
            unassigned = [v for v in problem.variables if v not in assignment]
            if not unassigned:
                return True

            var = _select_mrv_variable(unassigned, domains)
            for val in domains[var]:
                _check_timeout(deadline)
                if _is_consistent_with_assignment(var, val, assignment, problem):
                    assignment[var] = val
                    if solve_bt_mrv():
                        return True
                    del assignment[var]
                backtracks += 1
            return False

        def solve_bt_mrv_fc() -> bool:
            nonlocal recursive_calls, backtracks
            _check_timeout(deadline)
            recursive_calls += 1
            unassigned = [v for v in problem.variables if v not in assignment]
            if not unassigned:
                return True

            var = min(unassigned, key=lambda v: (len(domains[v]), v))
            for val in list(domains[var]):
                _check_timeout(deadline)
                if not _is_consistent_with_assignment(var, val, assignment, problem):
                    backtracks += 1
                    continue

                assignment[var] = val
                removed: list[tuple[str, list[AssignmentValue]]] = []
                wipeout = False
                for other in unassigned:
                    if other == var:
                        continue
                    kept: list[AssignmentValue] = []
                    pruned: list[AssignmentValue] = []
                    for oval in domains[other]:
                        if is_consistent_pair(var, val, other, oval, problem):
                            kept.append(oval)
                        else:
                            pruned.append(oval)
                    if pruned:
                        domains[other] = kept
                        removed.append((other, pruned))
                    if not domains[other]:
                        wipeout = True
                        break

                if not wipeout and solve_bt_mrv_fc():
                    return True

                _restore_removed(domains, removed)
                del assignment[var]
                backtracks += 1
            return False

        def solve_mac_ac3() -> bool:
            nonlocal recursive_calls, backtracks
            _check_timeout(deadline)
            recursive_calls += 1
            unassigned = [v for v in problem.variables if v not in assignment]
            if not unassigned:
                return True

            var = min(unassigned, key=lambda v: (len(domains[v]), v))
            for val in list(domains[var]):
                _check_timeout(deadline)
                if not _is_consistent_with_assignment(var, val, assignment, problem):
                    backtracks += 1
                    continue

                old_var_domain = domains[var]
                domains[var] = [val]
                assignment[var] = val
                queue: deque[tuple[str, str]] = deque(
                    (other, var) for other in unassigned if other != var
                )
                ok, removed = _ac3(domains, queue, problem, deadline)
                if ok and solve_mac_ac3():
                    return True

                _restore_removed(domains, removed)
                domains[var] = old_var_domain
                del assignment[var]
                backtracks += 1
            return False

        solved = False
        if solver is CSPSolverType.BACKTRACKING:
            solved = solve_bt(0)
        elif solver is CSPSolverType.BT_MRV:
            solved = solve_bt_mrv()
        elif solver is CSPSolverType.BT_MRV_FC:
            solved = solve_bt_mrv_fc()
        elif solver is CSPSolverType.MAC_AC3:
            init_queue: deque[tuple[str, str]] = deque(
                (xi, xj) for xi in problem.variables for xj in problem.variables if xi != xj
            )
            init_ok, _ = _ac3(domains, init_queue, problem, deadline)
            if not init_ok:
                return ScheduleResult(
                    solver=solver,
                    status=ScheduleStatus.INFEASIBLE,
                    assignments=(),
                    recursive_calls=0,
                    backtracks=0,
                    runtime_ms=elapsed_ms(),
                    reason="Initial AC-3 propagation proved infeasibility.",
                )
            solved = solve_mac_ac3()
        else:
            raise ValueError(f"Unsupported CSP solver: {solver!r}")

    except _SearchTimeoutError:
        return ScheduleResult(
            solver=solver,
            status=ScheduleStatus.TIMEOUT,
            assignments=(),
            recursive_calls=recursive_calls,
            backtracks=backtracks,
            runtime_ms=elapsed_ms(),
            reason="Search exceeded timeout budget.",
        )

    if not solved:
        return ScheduleResult(
            solver=solver,
            status=ScheduleStatus.INFEASIBLE,
            assignments=(),
            recursive_calls=recursive_calls,
            backtracks=backtracks,
            runtime_ms=elapsed_ms(),
            reason="Complete search proved no feasible schedule exists.",
        )

    assignments = tuple(
        TaskAssignment(
            task_id=tid,
            robot_id=assignment[tid].robot_id,
            slot_id=assignment[tid].slot_id,
            round_trip_cost=round_trips[tid].round_trip_cost,
        )
        for tid in problem.variables
    )
    return ScheduleResult(
        solver=solver,
        status=ScheduleStatus.FEASIBLE,
        assignments=assignments,
        recursive_calls=recursive_calls,
        backtracks=backtracks,
        runtime_ms=elapsed_ms(),
    )
