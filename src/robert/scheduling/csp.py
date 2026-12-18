"""CSP formulation, unary pruning, and binary constraint helpers — Phase 3."""

from __future__ import annotations

from dataclasses import dataclass

from robert.models import AssignmentValue, RoundTripResult, Scenario


@dataclass(frozen=True)
class CSPProblem:
    """Finite-domain CSP representation of a warehouse scheduling instance."""

    variables: tuple[str, ...]
    domains: dict[str, list[AssignmentValue]]
    precedence_before: dict[str, tuple[str, ...]]
    precedence_after: dict[str, tuple[str, ...]]


def build_csp_problem(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
) -> CSPProblem:
    """Construct variables, unary-pruned sorted domains, and binary precedence links."""
    variables = tuple(sorted(task.task_id for task in scenario.tasks))
    task_map = scenario.task_map()

    domains: dict[str, list[AssignmentValue]] = {}
    for tid in variables:
        task = task_map[tid]
        rt = round_trips.get(tid)
        if rt is None or not rt.reachable:
            domains[tid] = []
            continue

        candidates: list[AssignmentValue] = []
        for slot in scenario.slots:
            if rt.round_trip_cost > slot.duration:
                continue
            if task.exact_slot is not None and slot.slot_id != task.exact_slot:
                continue
            if task.deadline_slot is not None and slot.slot_id > task.deadline_slot:
                continue
            for robot in scenario.robots:
                if slot.slot_id not in robot.available_slots:
                    continue
                if task.eligible_robots is not None and robot.robot_id not in task.eligible_robots:
                    continue
                candidates.append(AssignmentValue(slot_id=slot.slot_id, robot_id=robot.robot_id))

        candidates.sort()
        domains[tid] = candidates

    precedence_before: dict[str, tuple[str, ...]] = {
        tid: tuple(sorted(task_map[tid].after_tasks)) for tid in variables
    }
    precedence_after: dict[str, tuple[str, ...]] = {
        tid: tuple(sorted(other.task_id for other in scenario.tasks if tid in other.after_tasks))
        for tid in variables
    }

    return CSPProblem(
        variables=variables,
        domains=domains,
        precedence_before=precedence_before,
        precedence_after=precedence_after,
    )


def is_consistent_pair(
    t1: str,
    v1: AssignmentValue,
    t2: str,
    v2: AssignmentValue,
    problem: CSPProblem,
) -> bool:
    """Return True if assigning t1=v1 and t2=v2 satisfies all binary constraints."""
    if t1 == t2:
        return v1 == v2

    # No robot can execute two tasks in the same time slot.
    if v1.robot_id == v2.robot_id and v1.slot_id == v2.slot_id:
        return False

    # Precedence: if t1 must execute after t2, then slot(t1) > slot(t2).
    if t2 in problem.precedence_before[t1] and not (v1.slot_id > v2.slot_id):
        return False
    if t1 in problem.precedence_before[t2]:
        return v2.slot_id > v1.slot_id

    return True


def compute_feasible_slots(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
    *,
    problem: CSPProblem | None = None,
) -> dict[str, tuple[int, ...]]:
    """Return sorted feasible slot IDs per task after unary pruning and precedence bounds."""
    resolved_problem = problem if problem is not None else build_csp_problem(scenario, round_trips)
    feasible: dict[str, list[int]] = {
        tid: sorted({val.slot_id for val in resolved_problem.domains[tid]})
        for tid in resolved_problem.variables
    }

    # Propagate strict precedence lower bounds in topological order (Scenario guarantees a DAG).
    visited: set[str] = set()
    order: list[str] = []

    def visit(tid: str) -> None:
        if tid in visited:
            return
        visited.add(tid)
        for dep in resolved_problem.precedence_before[tid]:
            visit(dep)
        order.append(tid)

    for tid in resolved_problem.variables:
        visit(tid)

    for tid in order:
        deps = resolved_problem.precedence_before[tid]
        if not deps:
            continue
        if any(not feasible[dep] for dep in deps):
            feasible[tid] = []
            continue
        min_dep_slot = max(feasible[dep][0] for dep in deps)
        feasible[tid] = [sid for sid in feasible[tid] if sid > min_dep_slot]

    return {tid: tuple(feasible[tid]) for tid in resolved_problem.variables}
