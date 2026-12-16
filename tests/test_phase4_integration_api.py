"""Phase 4 acceptance tests: integration engine, FastAPI REST API, and CLI."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from robert.__main__ import main as cli_main
from robert.api import create_app
from robert.integration import run_simulation
from robert.models import CSPSolverType, Scenario, ScheduleStatus, SearchAlgorithm
from robert.scenario import scenario_to_dict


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
