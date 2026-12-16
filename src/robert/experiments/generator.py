"""Deterministic seeded instance generators for Experiment 1 & Experiment 2 — Phase 6."""

from __future__ import annotations

import random

from robert.models import CellType, Coord, GridMap, Robot, Scenario, Task, TimeSlot


def generate_search_instance(
    rows: int,
    cols: int,
    obstacle_density: float,
    uniform_cost: bool,
    reachable: bool,
    seed: int,
) -> GridMap:
    """Generate a deterministic grid map for Experiment 1."""
    if rows < 3 or cols < 3:
        raise ValueError(f"Grid dimensions must be at least 3x3, got {rows}x{cols}.")
    if not (0.0 <= obstacle_density < 1.0):
        raise ValueError(f"obstacle_density must be in [0, 1), got {obstacle_density}.")

    rng = random.Random(seed)
    depot: Coord = (0, 0)
    pickup: Coord = (rows - 1, cols - 1)

    grid: list[list[CellType]] = [[CellType.NORMAL for _ in range(cols)] for _ in range(rows)]

    corridor: set[Coord] = set()
    if reachable:
        r, c = depot
        corridor.add((r, c))
        while (r, c) != pickup:
            options: list[Coord] = []
            if r < rows - 1:
                options.append((r + 1, c))
            if c < cols - 1:
                options.append((r, c + 1))
            r, c = rng.choice(options)
            corridor.add((r, c))

    for r in range(rows):
        for c in range(cols):
            coord = (r, c)
            if coord in (depot, pickup):
                continue
            if coord in corridor:
                if not uniform_cost and rng.random() < 0.30:
                    grid[r][c] = CellType.SLOW
                continue
            if rng.random() < obstacle_density:
                grid[r][c] = CellType.OBSTACLE
            elif not uniform_cost and rng.random() < 0.25:
                grid[r][c] = CellType.SLOW

    if not reachable:
        grid[rows - 2][cols - 1] = CellType.OBSTACLE
        grid[rows - 1][cols - 2] = CellType.OBSTACLE

    grid[depot[0]][depot[1]] = CellType.DEPOT
    grid[pickup[0]][pickup[1]] = CellType.PICKUP

    return GridMap(
        rows=rows,
        cols=cols,
        cells=tuple(tuple(row) for row in grid),
        depot=depot,
        pickups={"P": pickup},
        normal_cost=1,
        slow_cost=1 if uniform_cost else 5,
    )


def generate_csp_instance(
    num_tasks: int,
    num_robots: int,
    num_slots: int,
    feasible_expected: bool,
    seed: int,
) -> Scenario:
    """Generate a deterministic scheduling Scenario for Experiment 2."""
    if num_tasks <= 0 or num_robots <= 0 or num_slots <= 0:
        raise ValueError("num_tasks, num_robots, and num_slots must be positive.")
    if feasible_expected and num_tasks > num_robots * num_slots:
        raise ValueError(
            f"Cannot plant feasible schedule for {num_tasks} tasks in "
            f"{num_robots}x{num_slots} slots."
        )

    rng = random.Random(seed)
    grid_size = max(6, num_tasks + 2)
    cells: list[list[CellType]] = [
        [CellType.NORMAL for _ in range(grid_size)] for _ in range(grid_size)
    ]
    depot: Coord = (0, 0)
    cells[0][0] = CellType.DEPOT

    pickups: dict[str, Coord] = {}
    used_coords: set[Coord] = {depot}
    for idx in range(num_tasks):
        pid = f"P{idx + 1}"
        # Place pickups at varied Manhattan distances (2 to 8 => round trips 4 to 16)
        dist = 2 + (idx % 7)
        r = min(grid_size - 1, idx % dist + 1)
        c = min(grid_size - 1, max(1, dist - r))
        while (r, c) in used_coords:
            c = (c + 1) % grid_size
            if c == 0:
                r = (r + 1) % grid_size
        used_coords.add((r, c))
        pickups[pid] = (r, c)
        cells[r][c] = CellType.PICKUP

    grid = GridMap(
        rows=grid_size,
        cols=grid_size,
        cells=tuple(tuple(row) for row in cells),
        depot=depot,
        pickups=pickups,
        normal_cost=1,
        slow_cost=5,
    )

    robot_ids = [f"R{i + 1}" for i in range(num_robots)]
    slot_ids = list(range(1, num_slots + 1))

    if feasible_expected:
        all_cells = [(r_id, s_id) for s_id in slot_ids for r_id in robot_ids]
        rng.shuffle(all_cells)
        planted = {f"T{i + 1:02d}": all_cells[i] for i in range(num_tasks)}

        slot_max_rt: dict[int, int] = {s_id: 10 for s_id in slot_ids}
        for i in range(num_tasks):
            tid = f"T{i + 1:02d}"
            pid = f"P{i + 1}"
            pr, pc = pickups[pid]
            rt = 2 * (pr + pc)
            _, s_id = planted[tid]
            if rt > slot_max_rt[s_id]:
                slot_max_rt[s_id] = rt

        slots = tuple(
            TimeSlot(slot_id=s_id, duration=slot_max_rt[s_id] + rng.choice((0, 2, 4)))
            for s_id in slot_ids
        )

        robot_avail: dict[str, set[int]] = {r_id: set() for r_id in robot_ids}
        for r_id, s_id in planted.values():
            robot_avail[r_id].add(s_id)
        for r_id in robot_ids:
            for s_id in slot_ids:
                if rng.random() < 0.70:
                    robot_avail[r_id].add(s_id)

        robots = tuple(
            Robot(robot_id=r_id, available_slots=tuple(sorted(robot_avail[r_id])))
            for r_id in robot_ids
        )

        tasks_list: list[Task] = []
        task_names = sorted(planted.keys())
        for idx, tid in enumerate(task_names):
            pid = f"P{idx + 1}"
            p_robot, p_slot = planted[tid]
            earlier = [other for other in task_names[:idx] if planted[other][1] < p_slot]
            after_tasks: tuple[str, ...] = (
                (rng.choice(earlier),) if earlier and rng.random() < 0.40 else ()
            )
            eligible: tuple[str, ...] | None = None
            if num_robots >= 2 and rng.random() < 0.35:
                extras = [r for r in robot_ids if r != p_robot and rng.random() < 0.35]
                eligible = tuple(sorted([p_robot, *extras]))
            deadline_slot: int | None = None
            if p_slot < num_slots and rng.random() < 0.35:
                deadline_slot = rng.randint(p_slot, num_slots)
            tasks_list.append(
                Task(
                    task_id=tid,
                    pickup_id=pid,
                    exact_slot=None,
                    deadline_slot=deadline_slot,
                    after_tasks=after_tasks,
                    eligible_robots=eligible,
                )
            )

        return Scenario(
            name=f"seeded_feasible_t{num_tasks}_r{num_robots}_s{num_slots}",
            description="Deterministic seeded feasible CSP instance.",
            grid=grid,
            slots=slots,
            robots=robots,
            tasks=tuple(tasks_list),
        )

    # Infeasible instance with non-empty unary domains:
    # Force (num_robots + 1) tasks into Slot 1 while keeping Slot 1 duration large enough.
    max_rt = max(2 * (r + c) for r, c in pickups.values())
    slots = tuple(TimeSlot(slot_id=s_id, duration=max_rt + 4) for s_id in slot_ids)
    robots = tuple(Robot(robot_id=r_id, available_slots=tuple(slot_ids)) for r_id in robot_ids)
    crowd_count = min(num_tasks, num_robots + 1)
    tasks_inf: list[Task] = []
    for idx in range(num_tasks):
        tid = f"T{idx + 1:02d}"
        pid = f"P{idx + 1}"
        exact = 1 if idx < crowd_count else None
        tasks_inf.append(Task(task_id=tid, pickup_id=pid, exact_slot=exact))

    return Scenario(
        name=f"seeded_infeasible_t{num_tasks}_r{num_robots}_s{num_slots}",
        description="Deterministic seeded binary-infeasible CSP instance.",
        grid=grid,
        slots=slots,
        robots=robots,
        tasks=tuple(tasks_inf),
    )
