"""Grid state-space search algorithms (BFS, DFS, UCS, Greedy, A*) — Phase 2."""

from __future__ import annotations

import heapq
import time
from collections import deque

from robert.models import (
    NEIGHBOR_DELTAS,
    CellType,
    Coord,
    GridMap,
    SearchAlgorithm,
    SearchResult,
)

# Reversed neighbor deltas for LIFO stack push in DFS so pops remain UP, RIGHT, DOWN, LEFT.
_REVERSED_DELTAS: tuple[Coord, ...] = tuple(reversed(NEIGHBOR_DELTAS))


def manhattan_distance(a: Coord, b: Coord) -> int:
    """Return L1 Manhattan distance between two grid coordinates."""
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def _reconstruct_path(came_from: dict[Coord, Coord | None], goal: Coord) -> tuple[Coord, ...]:
    """Reconstruct path from start to goal using parent pointers."""
    path: list[Coord] = []
    curr: Coord | None = goal
    while curr is not None:
        path.append(curr)
        curr = came_from[curr]
    path.reverse()
    return tuple(path)


def _path_cost(grid: GridMap, path: tuple[Coord, ...]) -> int:
    """Return sum of entry costs for all cells entered after the start cell."""
    cells = grid.cells
    slow = CellType.SLOW
    slow_cost = grid.slow_cost
    normal_cost = grid.normal_cost
    return sum(slow_cost if cells[r][c] is slow else normal_cost for r, c in path[1:])


def _bfs(grid: GridMap, start: Coord, goal: Coord) -> tuple[bool, tuple[Coord, ...], int, int]:
    rows = grid.rows
    cols = grid.cols
    cells = grid.cells
    obstacle = CellType.OBSTACLE
    queue: deque[Coord] = deque([start])
    came_from: dict[Coord, Coord | None] = {start: None}
    expanded = 0

    while queue:
        current = queue.popleft()
        if current == goal:
            path = _reconstruct_path(came_from, goal)
            return True, path, _path_cost(grid, path), expanded
        expanded += 1
        r, c = current
        for dr, dc in NEIGHBOR_DELTAS:
            nr = r + dr
            nc = c + dc
            if 0 <= nr < rows and 0 <= nc < cols and cells[nr][nc] is not obstacle:
                nxt = (nr, nc)
                if nxt not in came_from:
                    came_from[nxt] = current
                    queue.append(nxt)

    return False, (), 0, expanded


def _dfs(grid: GridMap, start: Coord, goal: Coord) -> tuple[bool, tuple[Coord, ...], int, int]:
    rows = grid.rows
    cols = grid.cols
    cells = grid.cells
    obstacle = CellType.OBSTACLE
    stack: list[tuple[Coord, Coord | None]] = [(start, None)]
    explored: set[Coord] = set()
    came_from: dict[Coord, Coord | None] = {}
    expanded = 0

    while stack:
        current, parent = stack.pop()
        if current in explored:
            continue
        came_from[current] = parent
        if current == goal:
            path = _reconstruct_path(came_from, goal)
            return True, path, _path_cost(grid, path), expanded
        explored.add(current)
        expanded += 1
        r, c = current
        for dr, dc in _REVERSED_DELTAS:
            nr = r + dr
            nc = c + dc
            if 0 <= nr < rows and 0 <= nc < cols and cells[nr][nc] is not obstacle:
                nxt = (nr, nc)
                if nxt not in explored:
                    stack.append((nxt, current))

    return False, (), 0, expanded


def _ucs(grid: GridMap, start: Coord, goal: Coord) -> tuple[bool, tuple[Coord, ...], int, int]:
    rows = grid.rows
    cols = grid.cols
    cells = grid.cells
    obstacle = CellType.OBSTACLE
    slow = CellType.SLOW
    normal_cost = grid.normal_cost
    slow_cost = grid.slow_cost

    counter = 0
    heap: list[tuple[int, int, Coord]] = [(0, counter, start)]
    best_g: dict[Coord, int] = {start: 0}
    came_from: dict[Coord, Coord | None] = {start: None}
    expanded = 0

    while heap:
        g, _, current = heapq.heappop(heap)
        if g > best_g.get(current, -1):
            continue
        if current == goal:
            path = _reconstruct_path(came_from, goal)
            return True, path, g, expanded
        expanded += 1
        r, c = current
        for dr, dc in NEIGHBOR_DELTAS:
            nr = r + dr
            nc = c + dc
            if 0 <= nr < rows and 0 <= nc < cols:
                ctype = cells[nr][nc]
                if ctype is obstacle:
                    continue
                ng = g + (slow_cost if ctype is slow else normal_cost)
                nxt = (nr, nc)
                prev = best_g.get(nxt)
                if prev is None or ng < prev:
                    best_g[nxt] = ng
                    came_from[nxt] = current
                    counter += 1
                    heapq.heappush(heap, (ng, counter, nxt))

    return False, (), 0, expanded


def _greedy(grid: GridMap, start: Coord, goal: Coord) -> tuple[bool, tuple[Coord, ...], int, int]:
    rows = grid.rows
    cols = grid.cols
    cells = grid.cells
    obstacle = CellType.OBSTACLE
    min_cost = grid.min_move_cost()
    gr, gc = goal

    counter = 0
    h0 = (abs(start[0] - gr) + abs(start[1] - gc)) * min_cost
    heap: list[tuple[int, int, Coord]] = [(h0, counter, start)]
    explored: set[Coord] = set()
    came_from: dict[Coord, Coord | None] = {start: None}
    expanded = 0

    while heap:
        _, _, current = heapq.heappop(heap)
        if current in explored:
            continue
        if current == goal:
            path = _reconstruct_path(came_from, goal)
            return True, path, _path_cost(grid, path), expanded
        explored.add(current)
        expanded += 1
        r, c = current
        for dr, dc in NEIGHBOR_DELTAS:
            nr = r + dr
            nc = c + dc
            if 0 <= nr < rows and 0 <= nc < cols and cells[nr][nc] is not obstacle:
                nxt = (nr, nc)
                if nxt not in explored and nxt not in came_from:
                    came_from[nxt] = current
                    counter += 1
                    h = (abs(nr - gr) + abs(nc - gc)) * min_cost
                    heapq.heappush(heap, (h, counter, nxt))

    return False, (), 0, expanded


def _astar(grid: GridMap, start: Coord, goal: Coord) -> tuple[bool, tuple[Coord, ...], int, int]:
    rows = grid.rows
    cols = grid.cols
    cells = grid.cells
    obstacle = CellType.OBSTACLE
    slow = CellType.SLOW
    normal_cost = grid.normal_cost
    slow_cost = grid.slow_cost
    min_cost = grid.min_move_cost()
    gr, gc = goal

    counter = 0
    h0 = (abs(start[0] - gr) + abs(start[1] - gc)) * min_cost
    heap: list[tuple[int, int, int, Coord]] = [(h0, h0, counter, start)]
    best_g: dict[Coord, int] = {start: 0}
    came_from: dict[Coord, Coord | None] = {start: None}
    expanded = 0

    while heap:
        f, h, _, current = heapq.heappop(heap)
        g = f - h
        if g > best_g.get(current, -1):
            continue
        if current == goal:
            path = _reconstruct_path(came_from, goal)
            return True, path, g, expanded
        expanded += 1
        r, c = current
        for dr, dc in NEIGHBOR_DELTAS:
            nr = r + dr
            nc = c + dc
            if 0 <= nr < rows and 0 <= nc < cols:
                ctype = cells[nr][nc]
                if ctype is obstacle:
                    continue
                ng = g + (slow_cost if ctype is slow else normal_cost)
                nxt = (nr, nc)
                prev = best_g.get(nxt)
                if prev is None or ng < prev:
                    best_g[nxt] = ng
                    came_from[nxt] = current
                    nh = (abs(nr - gr) + abs(nc - gc)) * min_cost
                    counter += 1
                    heapq.heappush(heap, (ng + nh, nh, counter, nxt))

    return False, (), 0, expanded


def find_path(
    grid: GridMap,
    start: Coord,
    goal: Coord,
    algorithm: SearchAlgorithm,
) -> SearchResult:
    """Find a one-way path from start to goal on grid using the chosen algorithm."""
    t0 = time.perf_counter_ns()

    if not grid.is_passable(start) or not grid.is_passable(goal):
        elapsed_ms = (time.perf_counter_ns() - t0) / 1_000_000.0
        return SearchResult(
            algorithm=algorithm,
            start=start,
            goal=goal,
            found=False,
            path=(),
            moves=0,
            total_cost=0,
            expanded_nodes=0,
            runtime_ms=elapsed_ms,
        )

    if start == goal:
        elapsed_ms = (time.perf_counter_ns() - t0) / 1_000_000.0
        return SearchResult(
            algorithm=algorithm,
            start=start,
            goal=goal,
            found=True,
            path=(start,),
            moves=0,
            total_cost=0,
            expanded_nodes=0,
            runtime_ms=elapsed_ms,
        )

    if algorithm is SearchAlgorithm.BFS:
        found, path, total_cost, expanded = _bfs(grid, start, goal)
    elif algorithm is SearchAlgorithm.DFS:
        found, path, total_cost, expanded = _dfs(grid, start, goal)
    elif algorithm is SearchAlgorithm.UCS:
        found, path, total_cost, expanded = _ucs(grid, start, goal)
    elif algorithm is SearchAlgorithm.GREEDY:
        found, path, total_cost, expanded = _greedy(grid, start, goal)
    elif algorithm is SearchAlgorithm.ASTAR:
        found, path, total_cost, expanded = _astar(grid, start, goal)
    else:
        raise ValueError(f"Unsupported search algorithm: {algorithm!r}")

    elapsed_ms = (time.perf_counter_ns() - t0) / 1_000_000.0
    moves = len(path) - 1 if found else 0
    return SearchResult(
        algorithm=algorithm,
        start=start,
        goal=goal,
        found=found,
        path=path,
        moves=moves,
        total_cost=total_cost,
        expanded_nodes=expanded,
        runtime_ms=elapsed_ms,
    )
