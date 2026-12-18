"""Phase 5 acceptance tests: zero-build web simulator UI and live demo workflow."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from robert.api import create_app


@pytest.mark.phase5
def test_web_ui_serves_index_and_static_assets() -> None:
    client = TestClient(create_app())

    root = client.get("/")
    assert root.status_code == 200
    assert "text/html" in root.headers["content-type"]
    assert "Route planner" in root.text
    assert "Task scheduler" in root.text
    assert "skip-link" in root.text
    assert 'name="theme-color"' in root.text
    assert "/static/styles.css" in root.text
    assert "/static/app.js" in root.text
    assert "demo-step-1" in root.text
    assert "demo-step-4" in root.text
    assert "scenario-status" in root.text

    css = client.get("/static/styles.css")
    assert css.status_code == 200
    assert "text/css" in css.headers["content-type"]
    assert "--surface" in css.text
    assert "focus-visible" in css.text
    assert "prefers-reduced-motion" in css.text
    assert "transition: all" not in css.text
    assert "backdrop-filter" not in css.text
    assert ".btn:disabled" in css.text
    assert ".scenario-status" in css.text

    js = client.get("/static/app.js")
    assert js.status_code == 200
    assert "javascript" in js.headers["content-type"]
    assert "/api/simulate" in js.text
    assert "/api/plan" in js.text
    assert "/api/compare-search" in js.text
    assert "/api/compare-csp" in js.text
    assert "URLSearchParams" in js.text
    assert "AbortController" in js.text
    assert "pagehide" in js.text
    assert "closest(" in js.text
    assert "const startTime = performance.now()" not in js.text
    assert "Math.max(0, now - startTime)" in js.text
    assert "escapeHtml" in js.text
    assert "parseTimeoutSeconds" in js.text
    assert "renderScenarioStatus" in js.text
    assert "task-editor" in js.text or "task-editor" in root.text
    assert "Task editor" in root.text
    assert "saveTaskEditor" in js.text
    assert "deleteTaskEditorTask" in js.text
    assert "taskEditorHasPrecedenceCycle" in js.text


@pytest.mark.phase5
def test_live_demo_4_step_api_sequence() -> None:
    client = TestClient(create_app())

    # Step 1: Load course_example
    scenario: dict[str, Any] = client.get("/api/scenarios/course_example").json()
    sim1 = client.post(
        "/api/simulate",
        json={"scenario": scenario, "path_algorithm": "astar", "csp_solver": "bt_mrv_fc"},
    )
    assert sim1.status_code == 200
    assert sim1.json()["schedule"]["status"] == "feasible"
    assert all(chk["passed"] for chk in sim1.json()["validations"])

    # Step 2: Plan individual task route for animation
    plan_a = client.post(
        "/api/plan",
        json={"scenario": scenario, "task_id": "A", "algorithm": "astar"},
    )
    assert plan_a.status_code == 200
    assert plan_a.json()["round_trip_cost"] == 16
    assert len(plan_a.json()["outward"]["path"]) > 1

    # Step 3: Change Slot 1 from 16 -> 15 min => proved infeasible
    scenario["slots"][0]["duration"] = 15
    sim3 = client.post(
        "/api/simulate",
        json={"scenario": scenario, "path_algorithm": "astar", "csp_solver": "bt_mrv_fc"},
    )
    assert sim3.status_code == 200
    assert sim3.json()["schedule"]["status"] == "infeasible"

    # Step 4: Restore Slot 1 -> 16 min and add obstacle at (2, 2) => dynamic recompute
    scenario["slots"][0]["duration"] = 16
    scenario["grid"]["cells"][2][2] = "obstacle"
    sim4 = client.post(
        "/api/simulate",
        json={"scenario": scenario, "path_algorithm": "astar", "csp_solver": "bt_mrv_fc"},
    )
    assert sim4.status_code == 200
    assert sim4.json()["schedule"]["status"] in {"feasible", "infeasible"}


@pytest.mark.phase5
def test_task_editor_changes_recompute_route_and_schedule() -> None:
    client = TestClient(create_app())
    scenario: dict[str, Any] = client.get("/api/scenarios/course_example").json()

    scenario["tasks"].append(
        {
            "task_id": "E",
            "pickup_id": "D",
            "exact_slot": 3,
            "deadline_slot": None,
            "after_tasks": ["A"],
            "eligible_robots": ["R1"],
        }
    )
    with_task = client.post(
        "/api/simulate",
        json={"scenario": scenario, "path_algorithm": "astar", "csp_solver": "bt_mrv_fc"},
    )
    assert with_task.status_code == 200
    assert "E" in with_task.json()["round_trips"]

    scenario["tasks"] = [task for task in scenario["tasks"] if task["task_id"] != "E"]
    without_task = client.post(
        "/api/simulate",
        json={"scenario": scenario, "path_algorithm": "astar", "csp_solver": "bt_mrv_fc"},
    )
    assert without_task.status_code == 200
    assert "E" not in without_task.json()["round_trips"]
