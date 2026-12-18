"""CSP formulation, unary pruning, and binary constraint helpers — Phase 3."""

from __future__ import annotations

from dataclasses import dataclass, field

from robert.models import AssignmentValue, RoundTripResult, Scenario


@dataclass(frozen=True)
class CSPProblem:
    """Finite-domain CSP representation of a warehouse scheduling instance."""

    variables: tuple[str, ...]
    domains: dict[str, list[AssignmentValue]]
    precedence_before: dict[str, tuple[str, ...]]
    precedence_after: dict[str, tuple[str, ...]]
    precedence_before_sets: dict[str, frozenset[str]] = field(default_factory=dict)


def build_csp_problem(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
) -> CSPProblem:
    """Construct variables, unary-pruned sorted domains, and binary precedence links."""
    variables = tuple(sorted(task.task_id for task in scenario.tasks))
    task_map = scenario.task_map()
    robot_avail_sets: dict[str, frozenset[int]] = {
        robot.robot_id: frozenset(robot.available_slots) for robot in scenario.robots
    }

    domains: dict[str, list[AssignmentValue]] = {}
    for tid in variables:
        task = task_map[tid]
        rt = round_trips.get(tid)
        if rt is None or not rt.reachable:
            domains[tid] = []
            continue

        eligible_set = frozenset(task.eligible_robots) if task.eligible_robots is not None else None
        rt_cost = rt.round_trip_cost
        exact_slot = task.exact_slot
        deadline_slot = task.deadline_slot

        candidates: list[AssignmentValue] = []
        for slot in scenario.slots:
            sid = slot.slot_id
            if rt_cost > slot.duration:
                continue
            if exact_slot is not None and sid != exact_slot:
                continue
            if deadline_slot is not None and sid > deadline_slot:
                continue
            for robot in scenario.robots:
                rid = robot.robot_id
                if sid not in robot_avail_sets[rid]:
                    continue
                if eligible_set is not None and rid not in eligible_set:
                    continue
                candidates.append(AssignmentValue(slot_id=sid, robot_id=rid))

        candidates.sort()
        domains[tid] = candidates

    precedence_before: dict[str, tuple[str, ...]] = {
        tid: tuple(sorted(task_map[tid].after_tasks)) for tid in variables
    }
    precedence_before_sets: dict[str, frozenset[str]] = {
        tid: frozenset(deps) for tid, deps in precedence_before.items()
    }
    after_lists: dict[str, list[str]] = {tid: [] for tid in variables}
    for tid, deps in precedence_before.items():
        for dep in deps:
            if dep in after_lists:
                after_lists[dep].append(tid)
    precedence_after: dict[str, tuple[str, ...]] = {
        tid: tuple(sorted(after_lists[tid])) for tid in variables
    }

    return CSPProblem(
        variables=variables,
        domains=domains,
        precedence_before=precedence_before,
        precedence_after=precedence_after,
        precedence_before_sets=precedence_before_sets,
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

    # No robot can execute two tasks in the same time slot (compare ints before strings).
    if v1.slot_id == v2.slot_id and v1.robot_id == v2.robot_id:
        return False

    # Precedence: if t1 must execute after t2, then slot(t1) > slot(t2).
    before_sets = problem.precedence_before_sets
    if before_sets:
        if t2 in before_sets[t1] and v1.slot_id <= v2.slot_id:
            return False
        return not (t1 in before_sets[t2] and v2.slot_id <= v1.slot_id)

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
