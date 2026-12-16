"""Phase 2 acceptance tests: Module 1 path planning (BFS, DFS, UCS, Greedy, A*)."""

from __future__ import annotations

import pytest

from robert.models import CellType, Coord, GridMap, Scenario, SearchAlgorithm, SearchResult
from robert.planning import compute_all_round_trips, find_path, manhattan_distance
from robert.scenario import with_cell_type


def _assert_legal_path(grid: GridMap, res: SearchResult, start: Coord, goal: Coord) -> None:
    assert res.found is True
    assert res.path[0] == start
    assert res.path[-1] == goal
    assert res.moves == len(res.path) - 1
    assert res.expanded_nodes >= 0
    assert res.runtime_ms >= 0.0
    for idx, cell in enumerate(res.path):
        assert grid.is_passable(cell)
        if idx > 0:
            prev = res.path[idx - 1]
            assert abs(prev[0] - cell[0]) + abs(prev[1] - cell[1]) == 1
    assert res.total_cost == sum(grid.entry_cost(c) for c in res.path[1:])


@pytest.mark.phase2
def test_manhattan_distance() -> None:
    assert manhattan_distance((0, 0), (0, 0)) == 0
    assert manhattan_distance((0, 0), (2, 4)) == 6
    assert manhattan_distance((4, 3), (1, 0)) == 6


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
@pytest.mark.parametrize("algo", list(SearchAlgorithm))
def test_all_algorithms_legal_and_deterministic(
    course_example_scenario: Scenario, algo: SearchAlgorithm
) -> None:
    grid = course_example_scenario.grid
    for pid, goal in grid.pickups.items():
        r1 = find_path(grid, grid.depot, goal, algo)
        r2 = find_path(grid, grid.depot, goal, algo)
        _assert_legal_path(grid, r1, grid.depot, goal)
        assert r1.path == r2.path, f"Non-deterministic path for {algo} to {pid}"
        assert r1.expanded_nodes == r2.expanded_nodes


@pytest.mark.phase2
def test_weighted_terrain_ucs_equals_astar() -> None:
    cells = (
        (CellType.DEPOT, CellType.SLOW, CellType.SLOW, CellType.PICKUP),
        (CellType.NORMAL, CellType.OBSTACLE, CellType.SLOW, CellType.NORMAL),
        (CellType.NORMAL, CellType.NORMAL, CellType.NORMAL, CellType.NORMAL),
    )
    grid = GridMap(
        rows=3,
        cols=4,
        cells=cells,
        depot=(0, 0),
        pickups={"P": (0, 3)},
        normal_cost=1,
        slow_cost=5,
    )
    ucs = find_path(grid, grid.depot, grid.pickups["P"], SearchAlgorithm.UCS)
    astar = find_path(grid, grid.depot, grid.pickups["P"], SearchAlgorithm.ASTAR)
    _assert_legal_path(grid, ucs, grid.depot, grid.pickups["P"])
    _assert_legal_path(grid, astar, grid.depot, grid.pickups["P"])
    assert ucs.total_cost == astar.total_cost == 7
    assert astar.expanded_nodes <= ucs.expanded_nodes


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


@pytest.mark.phase2
@pytest.mark.parametrize("algo", list(SearchAlgorithm))
def test_impassable_start_or_goal(course_example_scenario: Scenario, algo: SearchAlgorithm) -> None:
    grid = course_example_scenario.grid
    res = find_path(grid, (1, 1), grid.pickups["A"], algo)
    assert res.found is False
    assert res.expanded_nodes == 0
