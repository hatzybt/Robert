"""Phase 3 acceptance tests: Module 2 CSP scheduling solvers."""

from __future__ import annotations

import pytest

from robert.models import (
    CSPSolverType,
    RoundTripResult,
    Scenario,
    ScheduleStatus,
    SearchAlgorithm,
    SearchResult,
)
from robert.scheduling import solve_schedule


def _golden_round_trips(scenario: Scenario) -> dict[str, RoundTripResult]:
    """Construct synthetic golden round-trip costs (A=16, B=12, C=8, D=16) for Phase 3 isolation."""
    costs = {"A": 16, "B": 12, "C": 8, "D": 16}
    result: dict[str, RoundTripResult] = {}
    for task in scenario.tasks:
        one_way = costs[task.task_id] // 2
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
            round_trip_cost=costs[task.task_id],
        )
    return result


@pytest.mark.phase3
@pytest.mark.parametrize("solver", list(CSPSolverType))
def test_course_example_feasible(course_example_scenario: Scenario, solver: CSPSolverType) -> None:
    trips = _golden_round_trips(course_example_scenario)
    res = solve_schedule(course_example_scenario, trips, solver=solver)
    assert res.status is ScheduleStatus.FEASIBLE
    assert len(res.assignments) == 4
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
def test_timeout_distinguished_from_infeasible(
    course_example_scenario: Scenario, solver: CSPSolverType
) -> None:
    trips = _golden_round_trips(course_example_scenario)
    res = solve_schedule(course_example_scenario, trips, solver=solver, timeout_seconds=0.0)
    assert res.status is ScheduleStatus.TIMEOUT
