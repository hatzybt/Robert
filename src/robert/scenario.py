"""Scenario JSON loader, serializer, and immutable mutation helpers (Phase 1)."""

from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

from robert.models import CellType, Coord, GridMap, Robot, Scenario, Task, TimeSlot

DEFAULT_SCENARIOS_DIR = Path(__file__).resolve().parent.parent.parent / "scenarios"


def _require_dict(raw: Any, label: str) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError(f"{label} must be a JSON object.")
    return raw


def _require_list(raw: Any, label: str) -> list[Any]:
    if not isinstance(raw, list):
        raise ValueError(f"{label} must be a JSON array.")
    return raw


def _require_string(raw: Any, label: str) -> str:
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(f"{label} must be a non-empty string.")
    return raw


def _parse_int(raw: Any, label: str) -> int:
    if isinstance(raw, bool) or not isinstance(raw, int):
        raise ValueError(f"{label} must be an integer.")
    return raw


def _parse_optional_int(raw: Any, label: str) -> int | None:
    if raw is None:
        return None
    return _parse_int(raw, label)


def _parse_coord(raw: Any, label: str) -> Coord:
    if not isinstance(raw, list | tuple) or len(raw) != 2:
        raise ValueError(f"Expected 2-element coordinate for {label}, got {raw!r}.")
    r = _parse_int(raw[0], f"{label}[0]")
    c = _parse_int(raw[1], f"{label}[1]")
    return (r, c)


def scenario_from_dict(data: dict[str, Any]) -> Scenario:
    """Parse and validate a Scenario from a JSON-compatible dictionary."""
    if not isinstance(data, dict):
        raise ValueError("Scenario must be a JSON object.")
    for key in ("name", "grid", "slots", "robots", "tasks"):
        if key not in data:
            raise ValueError(f"Missing required field '{key}'.")

    name = _require_string(data["name"], "name")
    raw_desc = data.get("description")
    if raw_desc is None:
        description = ""
    elif isinstance(raw_desc, str):
        description = raw_desc
    else:
        raise ValueError("description must be a string.")

    grid_raw = _require_dict(data["grid"], "grid")
    for key in ("rows", "cols", "cells", "depot", "pickups"):
        if key not in grid_raw:
            raise ValueError(f"Missing required grid field '{key}'.")

    rows = _parse_int(grid_raw["rows"], "grid.rows")
    cols = _parse_int(grid_raw["cols"], "grid.cols")
    cells_raw = _require_list(grid_raw["cells"], "grid.cells")
    parsed_cells: list[tuple[CellType, ...]] = []
    for row_idx, row_raw in enumerate(cells_raw):
        row = _require_list(row_raw, f"grid.cells[{row_idx}]")
        parsed_row: list[CellType] = []
        for col_idx, cell_raw in enumerate(row):
            if not isinstance(cell_raw, str):
                raise ValueError(f"grid.cells[{row_idx}][{col_idx}] must be a cell type string.")
            try:
                parsed_row.append(CellType(cell_raw))
            except ValueError as exc:
                raise ValueError(
                    f"Invalid grid cell type '{cell_raw}' at grid.cells[{row_idx}][{col_idx}]"
                ) from exc
        parsed_cells.append(tuple(parsed_row))

    depot = _parse_coord(grid_raw["depot"], "grid.depot")
    pickups_raw = _require_dict(grid_raw["pickups"], "grid.pickups")
    pickups: dict[str, Coord] = {}
    for pickup_id, coord_raw in pickups_raw.items():
        if not isinstance(pickup_id, str) or not pickup_id:
            raise ValueError("grid.pickups keys must be non-empty strings.")
        pickups[pickup_id] = _parse_coord(coord_raw, f"grid.pickups[{pickup_id}]")

    grid = GridMap(
        rows=rows,
        cols=cols,
        cells=tuple(parsed_cells),
        depot=depot,
        pickups=pickups,
        normal_cost=_parse_int(grid_raw.get("normal_cost", 1), "grid.normal_cost"),
        slow_cost=_parse_int(grid_raw.get("slow_cost", 5), "grid.slow_cost"),
    )

    slots_raw = _require_list(data["slots"], "slots")
    slots: list[TimeSlot] = []
    for slot_idx, slot_raw in enumerate(slots_raw):
        slot = _require_dict(slot_raw, f"slots[{slot_idx}]")
        if "slot_id" not in slot or "duration" not in slot:
            raise ValueError(f"slots[{slot_idx}] requires 'slot_id' and 'duration'.")
        slots.append(
            TimeSlot(
                slot_id=_parse_int(slot["slot_id"], f"slots[{slot_idx}].slot_id"),
                duration=_parse_int(slot["duration"], f"slots[{slot_idx}].duration"),
            )
        )

    robots_raw = _require_list(data["robots"], "robots")
    robots: list[Robot] = []
    for robot_idx, robot_raw in enumerate(robots_raw):
        robot = _require_dict(robot_raw, f"robots[{robot_idx}]")
        if "robot_id" not in robot or "available_slots" not in robot:
            raise ValueError(f"robots[{robot_idx}] requires 'robot_id' and 'available_slots'.")
        available_raw = _require_list(
            robot["available_slots"], f"robots[{robot_idx}].available_slots"
        )
        robots.append(
            Robot(
                robot_id=_require_string(robot["robot_id"], f"robots[{robot_idx}].robot_id"),
                available_slots=tuple(
                    _parse_int(slot_id, f"robots[{robot_idx}].available_slots[{slot_idx}]")
                    for slot_idx, slot_id in enumerate(available_raw)
                ),
            )
        )

    tasks_raw = _require_list(data["tasks"], "tasks")
    tasks: list[Task] = []
    for task_idx, task_raw in enumerate(tasks_raw):
        task = _require_dict(task_raw, f"tasks[{task_idx}]")
        if "task_id" not in task or "pickup_id" not in task:
            raise ValueError(f"tasks[{task_idx}] requires 'task_id' and 'pickup_id'.")

        after_raw = task.get("after_tasks", [])
        after_list = _require_list(after_raw, f"tasks[{task_idx}].after_tasks")
        eligible_raw = task.get("eligible_robots")
        eligible_list = (
            _require_list(eligible_raw, f"tasks[{task_idx}].eligible_robots")
            if eligible_raw is not None
            else None
        )

        tasks.append(
            Task(
                task_id=_require_string(task["task_id"], f"tasks[{task_idx}].task_id"),
                pickup_id=_require_string(task["pickup_id"], f"tasks[{task_idx}].pickup_id"),
                exact_slot=_parse_optional_int(
                    task.get("exact_slot"), f"tasks[{task_idx}].exact_slot"
                ),
                deadline_slot=_parse_optional_int(
                    task.get("deadline_slot"), f"tasks[{task_idx}].deadline_slot"
                ),
                after_tasks=tuple(
                    _require_string(dep, f"tasks[{task_idx}].after_tasks[{dep_idx}]")
                    for dep_idx, dep in enumerate(after_list)
                ),
                eligible_robots=(
                    tuple(
                        _require_string(
                            robot_id,
                            f"tasks[{task_idx}].eligible_robots[{robot_idx}]",
                        )
                        for robot_idx, robot_id in enumerate(eligible_list)
                    )
                    if eligible_list is not None
                    else None
                ),
            )
        )

    return Scenario(
        name=name,
        description=description,
        grid=grid,
        slots=tuple(slots),
        robots=tuple(robots),
        tasks=tuple(tasks),
    )


def scenario_to_dict(scenario: Scenario) -> dict[str, Any]:
    """Serialize a Scenario to a JSON-compatible dictionary."""
    return {
        "name": scenario.name,
        "description": scenario.description,
        "grid": {
            "rows": scenario.grid.rows,
            "cols": scenario.grid.cols,
            "normal_cost": scenario.grid.normal_cost,
            "slow_cost": scenario.grid.slow_cost,
            "depot": list(scenario.grid.depot),
            "pickups": {pid: list(coord) for pid, coord in scenario.grid.pickups.items()},
            "cells": [[cell.value for cell in row] for row in scenario.grid.cells],
        },
        "slots": [{"slot_id": s.slot_id, "duration": s.duration} for s in scenario.slots],
        "robots": [
            {"robot_id": r.robot_id, "available_slots": list(r.available_slots)}
            for r in scenario.robots
        ],
        "tasks": [
            {
                "task_id": t.task_id,
                "pickup_id": t.pickup_id,
                "exact_slot": t.exact_slot,
                "deadline_slot": t.deadline_slot,
                "after_tasks": list(t.after_tasks),
                "eligible_robots": (
                    list(t.eligible_robots) if t.eligible_robots is not None else None
                ),
            }
            for t in scenario.tasks
        ],
    }


def load_scenario(path: Path) -> Scenario:
    """Load and validate a Scenario from a JSON file."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"Scenario file {path} must contain a JSON object.")
    return scenario_from_dict(raw)


def save_scenario(scenario: Scenario, path: Path) -> None:
    """Write a Scenario to a formatted JSON file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(scenario_to_dict(scenario), indent=2) + "\n", encoding="utf-8")


def list_builtin_scenarios(scenarios_dir: Path | None = None) -> list[str]:
    """Return sorted stems of built-in scenario JSON files."""
    target = scenarios_dir if scenarios_dir is not None else DEFAULT_SCENARIOS_DIR
    if not target.exists():
        return []
    return sorted(p.stem for p in target.glob("*.json"))


def with_slot_duration(scenario: Scenario, slot_id: int, new_duration: int) -> Scenario:
    """Return a new Scenario with one slot's duration updated."""
    found = False
    updated_slots: list[TimeSlot] = []
    for slot in scenario.slots:
        if slot.slot_id == slot_id:
            updated_slots.append(TimeSlot(slot_id=slot_id, duration=new_duration))
            found = True
        else:
            updated_slots.append(slot)
    if not found:
        raise ValueError(f"Unknown slot_id {slot_id}.")
    return replace(scenario, slots=tuple(updated_slots))


def with_cell_type(scenario: Scenario, coord: Coord, new_type: CellType) -> Scenario:
    """Return a new Scenario with a single grid cell updated."""
    if not scenario.grid.in_bounds(coord):
        raise IndexError(f"Coordinate {coord} is out of bounds.")
    r_target, c_target = coord
    rows = [list(row) for row in scenario.grid.cells]
    rows[r_target][c_target] = new_type
    new_grid = replace(
        scenario.grid,
        cells=tuple(tuple(row) for row in rows),
    )
    return replace(scenario, grid=new_grid)


def with_robot_availability(
    scenario: Scenario, robot_id: str, available_slots: tuple[int, ...]
) -> Scenario:
    """Return a new Scenario with one robot's available_slots updated."""
    found = False
    updated_robots: list[Robot] = []
    for robot in scenario.robots:
        if robot.robot_id == robot_id:
            updated_robots.append(Robot(robot_id=robot_id, available_slots=available_slots))
            found = True
        else:
            updated_robots.append(robot)
    if not found:
        raise ValueError(f"Unknown robot_id '{robot_id}'.")
    return replace(scenario, robots=tuple(updated_robots))
