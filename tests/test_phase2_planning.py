"""Phase 2 acceptance tests: Module 1 path planning (BFS, DFS, UCS, Greedy, A*)."""

from __future__ import annotations

import pytest

from robert.models import CellType, Scenario, SearchAlgorithm
from robert.planning import compute_all_round_trips, find_path
from robert.scenario import with_cell_type


@pytest.mark.phase2
def test_course_example_bfs_vs_astar_to_a(course_example_scenario: Scenario) -> None:
    grid = course_example_scenario.grid
    bfs = find_path(grid, grid.depot, grid.pickups["A"], SearchAlgorithm.BFS)
    astar = find_path(grid, grid.depot, grid.pickups["A"], SearchAlgorithm.ASTAR)
    ucs = find_path(grid, grid.depot, grid.pickups["A"], SearchAlgorithm.UCS)

    assert bfs.found is True
    assert bfs.moves == 4
    assert bfs.total_cost == 12

    assert astar.found is True
    assert astar.moves == 8
    assert astar.total_cost == 8
    assert ucs.total_cost == astar.total_cost == 8


@pytest.mark.phase2
def test_course_example_round_trips(course_example_scenario: Scenario) -> None:
    trips = compute_all_round_trips(course_example_scenario, algorithm=SearchAlgorithm.ASTAR)
    assert trips["A"].round_trip_cost == 16
    assert trips["B"].round_trip_cost == 12
    assert trips["C"].round_trip_cost == 8
    assert trips["D"].round_trip_cost == 16


@pytest.mark.phase2
@pytest.mark.parametrize("algo", list(SearchAlgorithm))
def test_start_equals_goal(course_example_scenario: Scenario, algo: SearchAlgorithm) -> None:
    grid = course_example_scenario.grid
    res = find_path(grid, grid.depot, grid.depot, algo)
    assert res.found is True
    assert res.path == (grid.depot,)
    assert res.moves == 0
    assert res.total_cost == 0
    assert res.expanded_nodes == 0


@pytest.mark.phase2
@pytest.mark.parametrize("algo", list(SearchAlgorithm))
def test_unreachable_destination(course_example_scenario: Scenario, algo: SearchAlgorithm) -> None:
    blocked = with_cell_type(course_example_scenario, (0, 1), CellType.OBSTACLE)
    blocked = with_cell_type(blocked, (1, 0), CellType.OBSTACLE)
    res = find_path(blocked.grid, blocked.grid.depot, blocked.grid.pickups["A"], algo)
    assert res.found is False
    assert res.path == ()
    assert res.moves == 0
    assert res.total_cost == 0
