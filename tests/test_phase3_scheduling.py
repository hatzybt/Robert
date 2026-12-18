"""Phase 3 acceptance tests: Module 2 CSP scheduling solvers."""

from __future__ import annotations

from dataclasses import replace

import pytest

from robert.models import (
    AssignmentValue,
    CSPSolverType,
    Robot,
    RoundTripResult,
    Scenario,
    ScheduleStatus,
    SearchAlgorithm,
    SearchResult,
    Task,
    TimeSlot,
)
from robert.planning import compute_all_round_trips
from robert.scheduling import build_csp_problem, solve_schedule


def _golden_round_trips(scenario: Scenario) -> dict[str, RoundTripResult]:
    """Construct synthetic golden round-trip costs (A=16, B=12, C=8, D=16) for Phase 3 isolation."""
    costs = {"A": 16, "B": 12, "C": 8, "D": 16}
    result: dict[str, RoundTripResult] = {}
    for task in scenario.tasks:
        one_way = costs.get(task.task_id, 4) // 2
        coord_goal = scenario.grid.pickups[task.pickup_id]
        outward = SearchResult(
            algorithm=SearchAlgorithm.ASTAR,
            start=scenario.grid.depot,
            goal=coord_goal,
            found=True,
            path=(scenario.grid.depot, coord_goal),
            moves=one_way,
            total_cost=one_way,
            expanded_nodes=1,
            runtime_ms=0.01,
        )
        ret = SearchResult(
            algorithm=SearchAlgorithm.ASTAR,
            start=coord_goal,
            goal=scenario.grid.depot,
            found=True,
            path=(coord_goal, scenario.grid.depot),
            moves=one_way,
            total_cost=one_way,
            expanded_nodes=1,
            runtime_ms=0.01,
        )
        result[task.task_id] = RoundTripResult(
            task_id=task.task_id,
            pickup_id=task.pickup_id,
            algorithm=SearchAlgorithm.ASTAR,
            outward=outward,
            return_leg=ret,
            reachable=True,
            round_trip_cost=costs.get(task.task_id, 4),
        )
    return result


@pytest.mark.phase3
def test_build_csp_problem_unary_pruning_and_ordering(
    course_example_scenario: Scenario,
) -> None:
    trips = _golden_round_trips(course_example_scenario)
    problem = build_csp_problem(course_example_scenario, trips)
    assert problem.variables == ("A", "B", "C", "D")
    # Task A: exact_slot=1
    assert problem.domains["A"] == [
        AssignmentValue(slot_id=1, robot_id="R1"),
        AssignmentValue(slot_id=1, robot_id="R2"),
    ]
    # Task C: eligible_robots=("R2",)
    assert all(v.robot_id == "R2" for v in problem.domains["C"])
    # Task D: deadline_slot=2 and round_trip=16 > slot 2 (12), so only slot 1 remains
    assert problem.domains["D"] == [
        AssignmentValue(slot_id=1, robot_id="R1"),
        AssignmentValue(slot_id=1, robot_id="R2"),
    ]


@pytest.mark.phase3
@pytest.mark.parametrize("solver", list(CSPSolverType))
def test_course_example_feasible(course_example_scenario: Scenario, solver: CSPSolverType) -> None:
    trips = _golden_round_trips(course_example_scenario)
    res = solve_schedule(course_example_scenario, trips, solver=solver)
    assert res.status is ScheduleStatus.FEASIBLE
    assert len(res.assignments) == 4
    assert res.recursive_calls >= 1
    assert res.backtracks >= 0
    assert res.runtime_ms >= 0.0
    by_task = {a.task_id: a for a in res.assignments}
    assert by_task["A"].slot_id == 1
    assert by_task["B"].slot_id > by_task["A"].slot_id
    assert by_task["C"].robot_id == "R2"
    assert by_task["D"].slot_id <= 2
    assert len({(a.robot_id, a.slot_id) for a in res.assignments}) == 4


@pytest.mark.phase3
@pytest.mark.parametrize("solver", list(CSPSolverType))
def test_slot1_15min_proved_infeasible(
    infeasible_slot1_scenario: Scenario, solver: CSPSolverType
) -> None:
    trips = _golden_round_trips(infeasible_slot1_scenario)
    res = solve_schedule(infeasible_slot1_scenario, trips, solver=solver)
    assert res.status is ScheduleStatus.INFEASIBLE
    assert res.assignments == ()


@pytest.mark.phase3
@pytest.mark.parametrize("solver", list(CSPSolverType))
def test_binary_pigeonhole_infeasible_proved(
    course_example_scenario: Scenario, solver: CSPSolverType
) -> None:
    # 3 tasks all forced into Slot 1 with only 2 robots -> unary domains non-empty,
    # but binary no-double-booking makes it infeasible.
    pigeonhole = replace(
        course_example_scenario,
        slots=(TimeSlot(slot_id=1, duration=20),),
        robots=(
            Robot(robot_id="R1", available_slots=(1,)),
            Robot(robot_id="R2", available_slots=(1,)),
        ),
        tasks=(
            Task(task_id="A", pickup_id="A", exact_slot=1),
            Task(task_id="B", pickup_id="B", exact_slot=1),
            Task(task_id="C", pickup_id="C", exact_slot=1),
        ),
    )
    trips = _golden_round_trips(pigeonhole)
    res = solve_schedule(pigeonhole, trips, solver=solver)
    assert res.status is ScheduleStatus.INFEASIBLE
    assert res.assignments == ()


@pytest.mark.phase3
@pytest.mark.parametrize("solver", list(CSPSolverType))
def test_unreachable_task_is_infeasible(
    course_example_scenario: Scenario, solver: CSPSolverType
) -> None:
    trips = _golden_round_trips(course_example_scenario)
    trips["B"] = replace(trips["B"], reachable=False, round_trip_cost=0)
    res = solve_schedule(course_example_scenario, trips, solver=solver)
    assert res.status is ScheduleStatus.INFEASIBLE


@pytest.mark.phase3
@pytest.mark.parametrize("solver", list(CSPSolverType))
def test_timeout_distinguished_from_infeasible(
    course_example_scenario: Scenario, solver: CSPSolverType
) -> None:
    trips = _golden_round_trips(course_example_scenario)
    res = solve_schedule(course_example_scenario, trips, solver=solver, timeout_seconds=0.0)
    assert res.status is ScheduleStatus.TIMEOUT


@pytest.mark.phase3
def test_negative_timeout_raises(course_example_scenario: Scenario) -> None:
    trips = _golden_round_trips(course_example_scenario)
    for bad_timeout in (-0.1, float("nan"), float("inf"), float("-inf")):
        with pytest.raises(ValueError, match="non-negative"):
            solve_schedule(course_example_scenario, trips, timeout_seconds=bad_timeout)


@pytest.mark.phase3
@pytest.mark.parametrize("solver", list(CSPSolverType))
def test_with_real_astar_round_trips(
    course_example_scenario: Scenario,
    infeasible_slot1_scenario: Scenario,
    solver: CSPSolverType,
) -> None:
    feasible_trips = compute_all_round_trips(course_example_scenario, SearchAlgorithm.ASTAR)
    assert solve_schedule(course_example_scenario, feasible_trips, solver=solver).status is (
        ScheduleStatus.FEASIBLE
    )

    infeasible_trips = compute_all_round_trips(infeasible_slot1_scenario, SearchAlgorithm.ASTAR)
    assert solve_schedule(infeasible_slot1_scenario, infeasible_trips, solver=solver).status is (
        ScheduleStatus.INFEASIBLE
    )


@pytest.mark.phase3
def test_bt_mrv_selects_smallest_raw_domain_and_task_id_tie() -> None:
    from robert.scheduling.solvers import _select_mrv_variable

    value_a = AssignmentValue(slot_id=1, robot_id="R1")
    value_b = AssignmentValue(slot_id=1, robot_id="R2")
    domains = {
        "C": [value_a],
        "B": [value_a, value_b],
        "A": [value_a, value_b],
    }

    assert _select_mrv_variable(["C", "B", "A"], domains) == "C"
    assert _select_mrv_variable(["B", "A"], domains) == "A"


@pytest.mark.phase3
def test_ac3_deduplicates_queued_arcs(course_example_scenario: Scenario) -> None:
    from collections import deque

    from robert.scheduling.csp import build_csp_problem
    from robert.scheduling.solvers import _ac3

    trips = _golden_round_trips(course_example_scenario)
    problem = build_csp_problem(course_example_scenario, trips)
    domains = {var: list(vals) for var, vals in problem.domains.items()}
    init_queue: deque[tuple[str, str]] = deque(
        (xi, xj) for xi in problem.variables for xj in problem.variables if xi != xj
    )
    ok, _removed = _ac3(domains, init_queue, problem, deadline=None)
    assert ok is True
    assert len(init_queue) == 0
    assert all(len(vals) > 0 for vals in domains.values())
