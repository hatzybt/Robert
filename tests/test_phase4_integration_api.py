"""Phase 4 acceptance tests: integration engine, FastAPI REST API, and CLI."""

from __future__ import annotations

import copy
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from robert.__main__ import main as cli_main
from robert.api import create_app
from robert.integration import run_simulation
from robert.models import CSPSolverType, Scenario, ScheduleStatus, SearchAlgorithm
from robert.scenario import scenario_from_dict, scenario_to_dict


@pytest.mark.phase4
def test_end_to_end_simulation_feasible(course_example_scenario: Scenario) -> None:
    sim = run_simulation(
        course_example_scenario,
        path_algorithm=SearchAlgorithm.ASTAR,
        csp_solver=CSPSolverType.BT_MRV_FC,
    )
    assert sim.schedule is not None
    assert sim.schedule.status is ScheduleStatus.FEASIBLE
    assert len(sim.validations) == 4
    assert all(check.passed for check in sim.validations)


@pytest.mark.phase4
def test_end_to_end_simulation_infeasible(infeasible_slot1_scenario: Scenario) -> None:
    sim = run_simulation(infeasible_slot1_scenario)
    assert sim.schedule is not None
    assert sim.schedule.status is ScheduleStatus.INFEASIBLE
    assert not all(check.passed for check in sim.validations)


@pytest.mark.phase4
@pytest.mark.parametrize(
    "mutate",
    [
        lambda payload: payload.pop("grid"),
        lambda payload: payload.__setitem__("name", None),
        lambda payload: payload.__setitem__("slots", None),
        lambda payload: payload["grid"].__setitem__("pickups", []),
        lambda payload: payload["grid"].__setitem__("cells", "invalid"),
        lambda payload: payload["grid"].__setitem__("depot", [0]),
        lambda payload: payload["grid"].__setitem__("depot", [0, "0"]),
        lambda payload: payload["robots"].__setitem__(0, {"robot_id": "R1"}),
        lambda payload: payload["tasks"].__setitem__(0, None),
        lambda payload: payload["tasks"][0].__setitem__("after_tasks", None),
        lambda payload: payload["tasks"][0].__setitem__("eligible_robots", "R1"),
    ],
)
def test_malformed_scenario_payload_returns_422(
    course_example_scenario: Scenario,
    mutate: Callable[[dict[str, Any]], None],
) -> None:
    client = TestClient(create_app())
    payload = scenario_to_dict(course_example_scenario)
    mutate(payload)
    response = client.post("/api/simulate", json={"scenario": payload})
    assert response.status_code == 422
    assert "Invalid scenario" in response.json()["detail"]


@pytest.mark.phase4
def test_valid_scenario_payload_still_parses(course_example_scenario: Scenario) -> None:
    payload = scenario_to_dict(course_example_scenario)
    parsed = scenario_from_dict(copy.deepcopy(payload))
    assert parsed.name == course_example_scenario.name
    assert parsed.tasks == course_example_scenario.tasks

    # Empty description and omitted optional after_tasks must round-trip cleanly (REQ-P1-005).
    minimal_payload = copy.deepcopy(payload)
    minimal_payload["description"] = ""
    minimal_payload["tasks"][0].pop("after_tasks", None)
    parsed_min = scenario_from_dict(minimal_payload)
    assert parsed_min.description == ""
    assert parsed_min.tasks[0].after_tasks == ()


@pytest.mark.phase4
def test_fastapi_endpoints(
    course_example_scenario: Scenario,
    infeasible_slot1_scenario: Scenario,
) -> None:
    client = TestClient(create_app())

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    health_alias = client.get("/health")
    assert health_alias.status_code == 200
    assert health_alias.json()["status"] == "ok"

    favicon = client.get("/favicon.ico")
    assert favicon.status_code == 200

    scenarios = client.get("/api/scenarios")
    assert scenarios.status_code == 200
    assert "course_example" in scenarios.json()["scenarios"]

    detail = client.get("/api/scenarios/course_example")
    assert detail.status_code == 200
    assert detail.json()["name"] == "course_example"

    missing = client.get("/api/scenarios/does_not_exist")
    assert missing.status_code == 404

    sim_resp = client.post(
        "/api/simulate",
        json={
            "scenario": scenario_to_dict(course_example_scenario),
            "path_algorithm": "astar",
            "csp_solver": "bt_mrv_fc",
            "timeout_seconds": None,
        },
    )
    assert sim_resp.status_code == 200
    payload = sim_resp.json()
    assert payload["schedule"]["status"] == "feasible"
    assert len(payload["validations"]) == 4

    # /api/plan by task_id and by coords
    plan_task = client.post(
        "/api/plan",
        json={
            "scenario": scenario_to_dict(course_example_scenario),
            "task_id": "A",
            "algorithm": "astar",
        },
    )
    assert plan_task.status_code == 200
    assert plan_task.json()["round_trip_cost"] == 16

    plan_coords = client.post(
        "/api/plan",
        json={
            "scenario": scenario_to_dict(course_example_scenario),
            "start": [0, 0],
            "goal": [0, 4],
            "algorithm": "bfs",
        },
    )
    assert plan_coords.status_code == 200
    assert plan_coords.json()["outward"]["moves"] == 4
    assert plan_coords.json()["outward"]["total_cost"] == 12

    # /api/compare-search
    cmp_search = client.post(
        "/api/compare-search",
        json={"scenario": scenario_to_dict(course_example_scenario), "task_id": "A"},
    )
    assert cmp_search.status_code == 200
    by_algo = {r["algorithm"]: r for r in cmp_search.json()["results"]}
    assert len(by_algo) == 5
    assert by_algo["bfs"]["total_cost"] == 12
    assert by_algo["astar"]["total_cost"] == 8
    assert by_algo["ucs"]["total_cost"] == 8

    # /api/compare-csp
    cmp_csp_feas = client.post(
        "/api/compare-csp",
        json={"scenario": scenario_to_dict(course_example_scenario)},
    )
    assert cmp_csp_feas.status_code == 200
    assert all(r["status"] == "feasible" for r in cmp_csp_feas.json()["results"])

    cmp_csp_inf = client.post(
        "/api/compare-csp",
        json={"scenario": scenario_to_dict(infeasible_slot1_scenario)},
    )
    assert cmp_csp_inf.status_code == 200
    assert all(r["status"] == "infeasible" for r in cmp_csp_inf.json()["results"])

    # Invalid payload -> 422
    bad_payload = client.post("/api/simulate", json={"scenario": {"name": ""}})
    assert bad_payload.status_code == 422

    # Negative timeout -> 422
    neg_sim = client.post(
        "/api/simulate",
        json={"scenario": scenario_to_dict(course_example_scenario), "timeout_seconds": -1.0},
    )
    assert neg_sim.status_code == 422
    neg_cmp = client.post(
        "/api/compare-csp",
        json={"scenario": scenario_to_dict(course_example_scenario), "timeout_seconds": -1.0},
    )
    assert neg_cmp.status_code == 422

    # Non-finite timeouts rejected by _validate_timeout
    from fastapi import HTTPException

    from robert.api.app import _validate_timeout

    for bad_timeout in (float("nan"), float("inf"), float("-inf")):
        with pytest.raises(HTTPException) as exc_info:
            _validate_timeout(bad_timeout)
        assert exc_info.value.status_code == 422


@pytest.mark.phase4
def test_cli_simulate_command(scenarios_dir: Path) -> None:
    exit_code = cli_main(["simulate", str(scenarios_dir / "course_example.json")])
    assert exit_code == 0


@pytest.mark.phase4
def test_cli_help_handles_stream_without_reconfigure(monkeypatch: pytest.MonkeyPatch) -> None:
    import io
    import sys

    buffer = io.StringIO()
    monkeypatch.setattr(sys, "stdout", buffer)
    monkeypatch.setattr(sys, "stderr", io.StringIO())
    exit_code = cli_main([])
    assert exit_code == 0
    assert "Robert" in buffer.getvalue()


@pytest.mark.phase4
def test_memory_stability_create_app_and_simulation(course_example_scenario: Scenario) -> None:
    import gc
    import tracemalloc

    from robert.planning import compute_all_round_trips, find_path
    from robert.scheduling import solve_schedule

    sc_dict = scenario_to_dict(course_example_scenario)
    rts = compute_all_round_trips(course_example_scenario)

    # Warm up lazy caches (FastAPI/Pydantic/regex/TestClient) before taking baseline snapshot.
    app_warm = create_app()
    with TestClient(app_warm) as client:
        assert client.post("/api/simulate", json={"scenario": sc_dict}).status_code == 200
    for algo in SearchAlgorithm:
        find_path(
            course_example_scenario.grid,
            course_example_scenario.grid.depot,
            course_example_scenario.grid.pickups["A"],
            algo,
        )
    for solver in CSPSolverType:
        solve_schedule(course_example_scenario, rts, solver=solver)
    del app_warm
    gc.collect()

    was_tracing = tracemalloc.is_tracing()
    if not was_tracing:
        tracemalloc.start()
    try:
        snap1 = tracemalloc.take_snapshot()
        with TestClient(create_app()) as client:
            for _ in range(50):
                app = create_app()
                del app
                for algo in SearchAlgorithm:
                    find_path(
                        course_example_scenario.grid,
                        course_example_scenario.grid.depot,
                        course_example_scenario.grid.pickups["A"],
                        algo,
                    )
                for solver in CSPSolverType:
                    solve_schedule(course_example_scenario, rts, solver=solver)
                resp = client.post("/api/simulate", json={"scenario": sc_dict})
                assert resp.status_code == 200
        gc.collect()
        snap2 = tracemalloc.take_snapshot()
    finally:
        if not was_tracing:
            tracemalloc.stop()

    diffs = snap2.compare_to(snap1, "filename")
    robert_diff = sum(
        stat.size_diff
        for stat in diffs
        if "robert" in stat.traceback[0].filename and "tests" not in stat.traceback[0].filename
    )
    total_diff = sum(stat.size_diff for stat in diffs)

    assert robert_diff < 64 * 1024, f"Unexpected heap retention in robert: {robert_diff} B"
    assert total_diff < 256 * 1024, f"Unexpected total heap growth: {total_diff} B"


@pytest.mark.phase4
def test_api_enforces_request_body_and_scenario_dimension_limits(
    course_example_scenario: Scenario,
) -> None:
    from robert.api.app import (
        MAX_API_GRID_DIM,
        MAX_API_TASKS,
        MAX_REQUEST_BODY_BYTES,
    )

    client = TestClient(create_app())
    base = scenario_to_dict(course_example_scenario)

    # 1. Oversized request body (> 512 KB) is rejected with HTTP 413 before JSON parsing.
    huge_payload = '{"padding":"' + ("x" * (MAX_REQUEST_BODY_BYTES + 1024)) + '"}'
    oversized_resp = client.post(
        "/api/simulate",
        content=huge_payload.encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    assert oversized_resp.status_code == 413

    # 2. Oversized grid dimensions (> 100) are rejected with HTTP 422.
    too_wide = copy.deepcopy(base)
    too_wide["grid"]["rows"] = MAX_API_GRID_DIM + 1
    grid_resp = client.post("/api/simulate", json={"scenario": too_wide})
    assert grid_resp.status_code == 422
    assert "Invalid scenario" in grid_resp.json()["detail"]

    # 3. Oversized task list (> 64) is rejected with HTTP 422.
    too_many_tasks = copy.deepcopy(base)
    too_many_tasks["tasks"] = [
        {"task_id": f"T{i}", "pickup_id": "A"} for i in range(MAX_API_TASKS + 1)
    ]
    tasks_resp = client.post("/api/simulate", json={"scenario": too_many_tasks})
    assert tasks_resp.status_code == 422
    assert "Invalid scenario" in tasks_resp.json()["detail"]
