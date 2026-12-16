"""Phase 1 acceptance tests: domain models, scenario loader, mutators, and import guard."""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

import pytest
from scripts.check_forbidden_imports import find_forbidden_imports

from robert.models import CellType, GridMap, Robot, Scenario, Task, TimeSlot
from robert.scenario import (
    list_builtin_scenarios,
    scenario_from_dict,
    scenario_to_dict,
    with_cell_type,
    with_robot_availability,
    with_slot_duration,
)


@pytest.mark.phase1
def test_course_example_loads_accurately(course_example_scenario: Scenario) -> None:
    s = course_example_scenario
    assert s.name == "course_example"
    assert s.grid.rows == 5
    assert s.grid.cols == 5
    assert s.grid.depot == (0, 0)
    assert s.grid.pickups == {"A": (0, 4), "B": (2, 4), "C": (4, 0), "D": (4, 4)}
    assert s.grid.entry_cost((0, 2)) == 5
    assert s.grid.entry_cost((0, 3)) == 5
    assert s.grid.entry_cost((0, 1)) == 1
    assert s.grid.entry_cost((2, 4)) == 1  # Pickup B is traversable
    assert not s.grid.is_passable((1, 1))
    assert not s.grid.is_passable((3, 3))
    assert len(s.slots) == 3
    assert s.slot_map()[1].duration == 16
    assert s.slot_map()[2].duration == 12
    assert s.slot_map()[3].duration == 16
    assert [r.robot_id for r in s.robots] == ["R1", "R2"]
    assert [t.task_id for t in s.tasks] == ["A", "B", "C", "D"]


@pytest.mark.phase1
def test_infeasible_variant_loads(infeasible_slot1_scenario: Scenario) -> None:
    assert infeasible_slot1_scenario.slot_map()[1].duration == 15
    assert "infeasible_slot1_15min" in list_builtin_scenarios()


@pytest.mark.phase1
def test_deterministic_neighbor_order(course_example_scenario: Scenario) -> None:
    grid = course_example_scenario.grid
    # From (2, 0): UP=(1,0), RIGHT=(2,1), DOWN=(3,0), LEFT=out_of_bounds
    assert grid.neighbors((2, 0)) == ((1, 0), (2, 1), (3, 0))
    # From (0, 0): RIGHT=(0,1), DOWN=(1,0)
    assert grid.neighbors((0, 0)) == ((0, 1), (1, 0))


@pytest.mark.phase1
def test_scenario_json_round_trip(course_example_scenario: Scenario) -> None:
    raw = scenario_to_dict(course_example_scenario)
    restored = scenario_from_dict(raw)
    assert restored == course_example_scenario


@pytest.mark.phase1
def test_immutable_mutation_helpers(course_example_scenario: Scenario) -> None:
    orig = course_example_scenario

    s_slot = with_slot_duration(orig, slot_id=1, new_duration=15)
    assert s_slot.slot_map()[1].duration == 15
    assert orig.slot_map()[1].duration == 16

    s_cell = with_cell_type(orig, (2, 2), CellType.OBSTACLE)
    assert not s_cell.grid.is_passable((2, 2))
    assert orig.grid.is_passable((2, 2))

    s_robot = with_robot_availability(orig, "R1", (1, 2))
    assert s_robot.robot_map()["R1"].available_slots == (1, 2)
    assert orig.robot_map()["R1"].available_slots == (1, 2, 3)


@pytest.mark.phase1
def test_validation_rejects_invalid_inputs(course_example_scenario: Scenario) -> None:
    with pytest.raises(ValueError, match="out of bounds"):
        GridMap(
            rows=2,
            cols=2,
            cells=((CellType.DEPOT, CellType.NORMAL), (CellType.NORMAL, CellType.PICKUP)),
            depot=(5, 0),
            pickups={"A": (1, 1)},
        )

    with pytest.raises(ValueError, match="positive"):
        TimeSlot(slot_id=1, duration=0)

    with pytest.raises(ValueError, match="unknown pickup"):
        replace(
            course_example_scenario,
            tasks=(Task(task_id="X", pickup_id="MISSING"),),
        )

    with pytest.raises(ValueError, match="Cyclic precedence"):
        replace(
            course_example_scenario,
            tasks=(
                Task(task_id="A", pickup_id="A", after_tasks=("B",)),
                Task(task_id="B", pickup_id="B", after_tasks=("A",)),
            ),
        )

    with pytest.raises(ValueError, match="Duplicate robot_id"):
        replace(
            course_example_scenario,
            robots=(
                Robot(robot_id="R1", available_slots=(1,)),
                Robot(robot_id="R1", available_slots=(2,)),
            ),
        )


@pytest.mark.phase1
def test_import_guard_clean(repo_root: Path) -> None:
    assert find_forbidden_imports(repo_root) == []


@pytest.mark.phase1
def test_import_guard_reports_posix_paths(tmp_path: Path) -> None:
    bad_file = tmp_path / "src" / "robert" / "planning" / "bad.py"
    bad_file.parent.mkdir(parents=True, exist_ok=True)
    bad_file.write_text("import numpy\n", encoding="utf-8")

    violations = find_forbidden_imports(tmp_path)
    assert len(violations) == 1
    assert violations[0].startswith("src/robert/planning/bad.py:")
    assert "\\" not in violations[0]
