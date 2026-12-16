"""Round-trip warehouse routing helpers — Phase 2."""

from __future__ import annotations

from robert.models import GridMap, RoundTripResult, Scenario, SearchAlgorithm, Task


def compute_round_trip(
    grid: GridMap,
    task: Task,
    algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR,
) -> RoundTripResult:
    """Compute outward (depot->pickup) and return (pickup->depot) routes for a task."""
    raise NotImplementedError("Implemented in Phase 2 (see specs/02-path-planning.md).")


def compute_all_round_trips(
    scenario: Scenario,
    algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR,
) -> dict[str, RoundTripResult]:
    """Compute round-trip routes for all tasks in a Scenario keyed by task_id."""
    raise NotImplementedError("Implemented in Phase 2 (see specs/02-path-planning.md).")
