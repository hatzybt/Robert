"""Scenario JSON loader, serializer, and immutable mutation helpers (Phase 1)."""

from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

from robert.models import CellType, Coord, GridMap, Robot, Scenario, Task, TimeSlot

DEFAULT_SCENARIOS_DIR = Path(__file__).resolve().parent.parent.parent / "scenarios"


def _parse_coord(raw: Any, label: str) -> Coord:
    if not isinstance(raw, list | tuple) or len(raw) != 2:
        raise ValueError(f"Expected 2-element coordinate for {label}, got {raw!r}.")
    r, c = raw
    if not isinstance(r, int) or not isinstance(c, int):
        raise ValueError(f"Coordinate {label} must contain integers, got {raw!r}.")
    return (r, c)


def scenario_from_dict(data: dict[str, Any]) -> Scenario:
    """Parse and validate a Scenario from a JSON-compatible dictionary."""
    grid_raw = data["grid"]
    rows = int(grid_raw["rows"])
    cols = int(grid_raw["cols"])
    cells = tuple(tuple(CellType(cell_str) for cell_str in row) for row in grid_raw["cells"])
    depot = _parse_coord(grid_raw["depot"], "grid.depot")
    pickups: dict[str, Coord] = {
        str(pid): _parse_coord(coord, f"grid.pickups[{pid}]")
        for pid, coord in grid_raw["pickups"].items()
    }
    grid = GridMap(
        rows=rows,
        cols=cols,
        cells=cells,
        depot=depot,
        pickups=pickups,
        normal_cost=int(grid_raw.get("normal_cost", 1)),
        slow_cost=int(grid_raw.get("slow_cost", 5)),
    )

    slots = tuple(
        TimeSlot(slot_id=int(s["slot_id"]), duration=int(s["duration"])) for s in data["slots"]
    )
    robots = tuple(
        Robot(
            robot_id=str(r["robot_id"]),
            available_slots=tuple(int(sid) for sid in r["available_slots"]),
        )
        for r in data["robots"]
    )
    tasks = tuple(
        Task(
            task_id=str(t["task_id"]),
            pickup_id=str(t["pickup_id"]),
            exact_slot=int(t["exact_slot"]) if t.get("exact_slot") is not None else None,
            deadline_slot=int(t["deadline_slot"]) if t.get("deadline_slot") is not None else None,
            after_tasks=tuple(str(dep) for dep in t.get("after_tasks", ())),
            eligible_robots=(
                tuple(str(rid) for rid in t["eligible_robots"])
                if t.get("eligible_robots") is not None
                else None
            ),
        )
        for t in data["tasks"]
    )

    return Scenario(
        name=str(data["name"]),
        description=str(data.get("description", "")),
        grid=grid,
        slots=slots,
        robots=robots,
        tasks=tasks,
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
