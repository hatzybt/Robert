"""Phase 4 acceptance tests: integration engine and FastAPI REST API."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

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
def test_fastapi_endpoints(course_example_scenario: Scenario) -> None:
    client = TestClient(create_app())

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    scenarios = client.get("/api/scenarios")
    assert scenarios.status_code == 200
    assert "course_example" in scenarios.json()["scenarios"]

    detail = client.get("/api/scenarios/course_example")
    assert detail.status_code == 200
    assert detail.json()["name"] == "course_example"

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
