"""Round-trip warehouse routing helpers — Phase 2."""

from __future__ import annotations

from robert.models import GridMap, RoundTripResult, Scenario, SearchAlgorithm, Task
from robert.planning.algorithms import find_path


def compute_round_trip(
    grid: GridMap,
    task: Task,
    algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR,
) -> RoundTripResult:
    """Compute outward (depot->pickup) and return (pickup->depot) routes for a task."""
    pickup_coord = grid.pickups[task.pickup_id]
    outward = find_path(grid, grid.depot, pickup_coord, algorithm)
    return_leg = find_path(grid, pickup_coord, grid.depot, algorithm)
    reachable = outward.found and return_leg.found
    round_trip_cost = (outward.total_cost + return_leg.total_cost) if reachable else 0
    return RoundTripResult(
        task_id=task.task_id,
        pickup_id=task.pickup_id,
        algorithm=algorithm,
        outward=outward,
        return_leg=return_leg,
        reachable=reachable,
        round_trip_cost=round_trip_cost,
    )


def compute_all_round_trips(
    scenario: Scenario,
    algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR,
) -> dict[str, RoundTripResult]:
    """Compute round-trip routes for all tasks in a Scenario keyed by task_id."""
    return {
        task.task_id: compute_round_trip(scenario.grid, task, algorithm) for task in scenario.tasks
    }
