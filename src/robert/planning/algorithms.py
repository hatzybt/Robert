"""Grid state-space search algorithms (BFS, DFS, UCS, Greedy, A*) — Phase 2."""

from __future__ import annotations

from robert.models import Coord, GridMap, SearchAlgorithm, SearchResult


def manhattan_distance(a: Coord, b: Coord) -> int:
    """Return L1 Manhattan distance between two grid coordinates."""
    raise NotImplementedError("Implemented in Phase 2 (see specs/02-path-planning.md).")


def find_path(
    grid: GridMap,
    start: Coord,
    goal: Coord,
    algorithm: SearchAlgorithm,
) -> SearchResult:
    """Find a one-way path from start to goal on grid using the chosen algorithm."""
    raise NotImplementedError("Implemented in Phase 2 (see specs/02-path-planning.md).")
