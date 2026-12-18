"""Phase 7 acceptance tests: spec compliance remediation (REQ-P1-007..REQ-P6-004)."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from robert.__main__ import main as cli_main
from robert.api import create_app
from robert.experiments import run_experiments
from robert.models import (
    CellType,
    CSPSolverType,
    Robot,
    Scenario,
    ScheduleStatus,
    SearchAlgorithm,
    Task,
    TimeSlot,
)
from robert.planning import compute_all_round_trips, find_path
from robert.scenario import (
    DEFAULT_SCENARIOS_DIR,
    delete_custom_scenario,
    list_all_scenarios,
    load_scenario,
    load_scenario_by_name,
    save_custom_scenario,
    scenario_to_dict,
    with_cell_type,
    with_depot,
    with_grid_size,
    with_move_costs,
    with_pickup,
    with_robot,
    with_slot,
    with_task,
    without_pickup,
    without_robot,
    without_slot,
    without_task,
)
from robert.scheduling import compute_feasible_slots, solve_schedule


@pytest.mark.phase7
def test_additive_scenario_mutators_immutable_and_validated(
    course_example_scenario: Scenario,
) -> None:
    orig = course_example_scenario

    # Grid resize (REQ-P1-007)
    grown = with_grid_size(orig, rows=7, cols=6)
    assert grown.grid.rows == 7
    assert grown.grid.cols == 6
    assert grown.grid.cell_type((6, 5)) is CellType.NORMAL
    assert orig.grid.rows == 5
    with pytest.raises(ValueError, match="out of bounds"):
        with_grid_size(orig, rows=3, cols=3)

    # Move costs
    costly = with_move_costs(orig, normal_cost=2, slow_cost=9)
    assert costly.grid.normal_cost == 2
    assert costly.grid.slow_cost == 9
    with pytest.raises(ValueError, match="positive"):
        with_move_costs(orig, normal_cost=0, slow_cost=5)

    # Depot move
    moved_depot = with_depot(orig, (2, 2))
    assert moved_depot.grid.depot == (2, 2)
    assert moved_depot.grid.cell_type((2, 2)) is CellType.DEPOT
    assert moved_depot.grid.cell_type((0, 0)) is CellType.NORMAL
    with pytest.raises(ValueError, match="collides"):
        with_depot(orig, (0, 4))

    # Pickup add, move, remove
    added_p = with_pickup(orig, "E", (2, 2))
    assert added_p.grid.pickups["E"] == (2, 2)
    assert added_p.grid.cell_type((2, 2)) is CellType.PICKUP
    moved_p = with_pickup(added_p, "E", (2, 1))
    assert moved_p.grid.pickups["E"] == (2, 1)
    assert moved_p.grid.cell_type((2, 2)) is CellType.NORMAL
    removed_p = without_pickup(moved_p, "E")
    assert "E" not in removed_p.grid.pickups
    with pytest.raises(ValueError, match="referenced by task"):
        without_pickup(orig, "A")

    # Robot add & remove (guarding exclusive eligibility on R2)
    added_r = with_robot(orig, Robot(robot_id="R3", available_slots=(1, 2, 3)))
    assert len(added_r.robots) == 3
    removed_r1 = without_robot(added_r, "R1")
    assert "R1" not in removed_r1.robot_map()
    with pytest.raises(ValueError, match="exclusively requires"):
        without_robot(orig, "R2")

    # Slot add & remove
    added_s = with_slot(orig, TimeSlot(slot_id=4, duration=20))
    assert 4 in added_s.slot_map()
    removed_s4 = without_slot(added_s, 4)
    assert 4 not in removed_s4.slot_map()
    with pytest.raises(ValueError, match="exact_slot"):
        without_slot(orig, 1)

    # Task add, update, remove
    new_task = Task(task_id="E", pickup_id="D", after_tasks=("A",), eligible_robots=("R1",))
    added_t = with_task(orig, new_task)
    assert "E" in added_t.task_map()
    removed_t = without_task(added_t, "A")
    assert "A" not in removed_t.task_map()
    assert "A" not in removed_t.task_map()["B"].after_tasks


@pytest.mark.phase7
def test_multi_aisle_8x8_fixture_loads_and_solves() -> None:
    path = DEFAULT_SCENARIOS_DIR / "multi_aisle_8x8.json"
    assert path.exists()
    scenario = load_scenario(path)
    assert scenario.grid.rows == 8
    assert scenario.grid.cols == 8

    # UCS and A* must agree on optimal cost for every pickup
    for pid, coord in scenario.grid.pickups.items():
        ucs = find_path(scenario.grid, scenario.grid.depot, coord, SearchAlgorithm.UCS)
        astar = find_path(scenario.grid, scenario.grid.depot, coord, SearchAlgorithm.ASTAR)
        assert ucs.found and astar.found, f"Pickup {pid} unreachable"
        assert ucs.total_cost == astar.total_cost

    rts = compute_all_round_trips(scenario, SearchAlgorithm.ASTAR)
    for solver in CSPSolverType:
        res = solve_schedule(scenario, rts, solver=solver, timeout_seconds=2.0)
        assert res.status is ScheduleStatus.FEASIBLE


@pytest.mark.phase7
def test_custom_scenario_storage_and_golden_protection(
    course_example_scenario: Scenario,
    tmp_path: Path,
) -> None:
    custom_dir = tmp_path / "custom"

    with pytest.raises(PermissionError, match="read-only"):
        save_custom_scenario("course_example", course_example_scenario, custom_dir=custom_dir)

    with pytest.raises(PermissionError, match="read-only"):
        delete_custom_scenario("course_example", custom_dir=custom_dir)

    with pytest.raises(ValueError, match="Invalid scenario name"):
        save_custom_scenario("../escape", course_example_scenario, custom_dir=custom_dir)

    saved_path = save_custom_scenario(
        "warehouse_v2", course_example_scenario, overwrite=False, custom_dir=custom_dir
    )
    assert saved_path.exists()

    with pytest.raises(FileExistsError):
        save_custom_scenario(
            "warehouse_v2", course_example_scenario, overwrite=False, custom_dir=custom_dir
        )

    items = list_all_scenarios(custom_dir=custom_dir)
    by_name = {i["name"]: i for i in items}
    assert by_name["course_example"]["readonly"] is True
    assert by_name["warehouse_v2"]["readonly"] is False
    assert by_name["warehouse_v2"]["source"] == "custom"

    loaded = load_scenario_by_name("warehouse_v2", custom_dir=custom_dir)
    assert loaded.name == "warehouse_v2"

    delete_custom_scenario("warehouse_v2", custom_dir=custom_dir)
    with pytest.raises(FileNotFoundError):
        load_scenario_by_name("warehouse_v2", custom_dir=custom_dir)


@pytest.mark.phase7
def test_csp_actionable_infeasibility_and_feasible_slots(
    course_example_scenario: Scenario,
    infeasible_slot1_scenario: Scenario,
) -> None:
    # REQ-P3-009: Worked Demonstration feasible slots on course_example
    feas_rts = compute_all_round_trips(course_example_scenario, SearchAlgorithm.ASTAR)
    assert compute_feasible_slots(course_example_scenario, feas_rts) == {
        "A": (1,),
        "B": (2, 3),
        "C": (1, 2, 3),
        "D": (1,),
    }

    # REQ-P3-008: Actionable infeasibility reason on infeasible_slot1_15min
    inf_rts = compute_all_round_trips(infeasible_slot1_scenario, SearchAlgorithm.ASTAR)
    res = solve_schedule(infeasible_slot1_scenario, inf_rts, solver=CSPSolverType.BT_MRV_FC)
    assert res.status is ScheduleStatus.INFEASIBLE
    assert "Task A" in res.reason
    assert "16" in res.reason
    assert "Slot 1" in res.reason
    assert "15" in res.reason

    # Unreachable pickup diagnostic
    blocked = with_cell_type(
        with_cell_type(course_example_scenario, (0, 3), CellType.OBSTACLE),
        (1, 4),
        CellType.OBSTACLE,
    )
    blocked_rts = compute_all_round_trips(blocked, SearchAlgorithm.ASTAR)
    blocked_res = solve_schedule(blocked, blocked_rts, solver=CSPSolverType.BT_MRV_FC)
    assert blocked_res.status is ScheduleStatus.INFEASIBLE
    assert "unreachable" in blocked_res.reason.lower()


@pytest.mark.phase7
def test_custom_scenario_rest_api_and_simulate_feasible_slots(
    course_example_scenario: Scenario,
    tmp_path: Path,
) -> None:
    app = create_app(custom_scenarios_dir=tmp_path / "custom")
    client = TestClient(app)

    # GET /api/scenarios returns backward-compatible "scenarios" + "items"
    listing = client.get("/api/scenarios")
    assert listing.status_code == 200
    body = listing.json()
    assert "course_example" in body["scenarios"]
    assert "multi_aisle_8x8" in body["scenarios"]
    assert any(i["name"] == "course_example" and i["readonly"] is True for i in body["items"])

    payload = scenario_to_dict(course_example_scenario)

    # Protected golden fixtures return 403 on POST/PUT/DELETE
    assert (
        client.post(
            "/api/scenarios", json={"name": "course_example", "scenario": payload}
        ).status_code
        == 403
    )
    assert (
        client.put("/api/scenarios/course_example", json={"scenario": payload}).status_code == 403
    )
    assert client.delete("/api/scenarios/course_example").status_code == 403

    # Create, fetch, update, delete custom scenario
    created = client.post("/api/scenarios", json={"name": "my_custom_map", "scenario": payload})
    assert created.status_code == 201
    assert created.json()["readonly"] is False

    # Duplicate POST returns 409
    dup = client.post("/api/scenarios", json={"name": "my_custom_map", "scenario": payload})
    assert dup.status_code == 409

    fetched = client.get("/api/scenarios/my_custom_map")
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "my_custom_map"

    updated = client.put("/api/scenarios/my_custom_map", json={"scenario": payload})
    assert updated.status_code == 200

    deleted = client.delete("/api/scenarios/my_custom_map")
    assert deleted.status_code == 200
    assert client.get("/api/scenarios/my_custom_map").status_code == 404

    # POST /api/simulate includes feasible_slots (REQ-P4-004)
    sim = client.post("/api/simulate", json={"scenario": payload})
    assert sim.status_code == 200
    assert sim.json()["feasible_slots"] == {"A": [1], "B": [2, 3], "C": [1, 2, 3], "D": [1]}

    # POST /api/plan supports start == goal (REQ-P2-008)
    same = client.post(
        "/api/plan",
        json={"scenario": payload, "start": [0, 0], "goal": [0, 0], "algorithm": "astar"},
    )
    assert same.status_code == 200
    assert same.json()["outward"]["moves"] == 0
    assert same.json()["round_trip_cost"] == 0

    # POST /api/compare-csp respects optional path_algorithm
    cmp_bfs = client.post(
        "/api/compare-csp",
        json={"scenario": payload, "path_algorithm": "bfs", "timeout_seconds": None},
    )
    assert cmp_bfs.status_code == 200
    assert cmp_bfs.json()["round_trips"]["A"]["round_trip_cost"] == 24
    assert all(r["status"] == "infeasible" for r in cmp_bfs.json()["results"])


@pytest.mark.phase7
def test_cli_simulate_prints_routes_and_metrics(capsys: pytest.CaptureFixture[str]) -> None:
    rc = cli_main(["simulate", str(DEFAULT_SCENARIOS_DIR / "course_example.json")])
    assert rc == 0
    out = capsys.readouterr().out
    assert "outward:" in out
    assert "return:" in out
    assert "expanded=" in out
    assert "path=(0,0)" in out

    rc_inf = cli_main(["simulate", str(DEFAULT_SCENARIOS_DIR / "infeasible_slot1_15min.json")])
    assert rc_inf == 0
    out_inf = capsys.readouterr().out
    assert "Reason: Task A requires 16 min and is restricted to Slot 1 (15 min)" in out_inf


@pytest.mark.phase7
def test_web_ui_phase7_editor_and_persistence_controls() -> None:
    from tests.test_phase5_web_simulator import _collect_static_js_bundle

    client = TestClient(create_app())
    html = client.get("/").text
    js = "\n".join(_collect_static_js_bundle(client).values())
    css = client.get("/static/styles.css").text

    for elem_id in (
        "save-scenario-btn",
        "save-as-btn",
        "delete-scenario-btn",
        "import-json-btn",
        "export-json-btn",
        "error-banner",
        "map-config-bar",
        "grid-rows-input",
        "grid-cols-input",
        "resize-grid-btn",
        "normal-cost-input",
        "slow-cost-input",
        "grid-palette",
        "add-pickup-btn",
        "pickup-delete-zone",
        "probe-start-chip",
        "probe-goal-chip",
        "probe-same-btn",
        "probe-exit-btn",
        "animation-badge",
        "route-details",
        "use-selected-algo-toggle",
        "add-robot-btn",
        "add-slot-btn",
        "tasks-summary",
    ):
        assert elem_id in html, f"Missing UI element id: {elem_id}"

    assert "slot-avail-toggle" in js
    assert "robot-delete-btn" in js
    assert "slot-delete-btn" in js
    assert "scheduleDebouncedRecompute" in js
    assert "focusedSlotId" in js
    assert "pointerdown" in js
    assert "touchmove" in js
    assert "pickup-delete-zone" in js
    assert "keyboardGrab" in js
    assert "nextPickupId" in js
    assert "gridGeometry" in js
    assert "touch-action: none" in css
    assert ".grid-stage" in css
    assert "-webkit-touch-callout: none" in css


@pytest.mark.phase7
def test_exp2_calls_backtracks_svg_plots_both_series(tmp_path: Path) -> None:
    run_experiments(output_dir=tmp_path, seed=42)
    svg_path = tmp_path / "exp2_calls_backtracks.svg"
    raw = svg_path.read_bytes()
    assert b"\r\n" not in raw
    ET.parse(svg_path)
    text = raw.decode("utf-8")
    assert "Recursive Calls" in text
    assert "Backtracks" in text
