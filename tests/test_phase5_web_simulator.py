"""Phase 5 acceptance tests: zero-build web simulator UI and live demo workflow."""

from __future__ import annotations

import posixpath
import re
from typing import Any

import pytest
from fastapi.testclient import TestClient

from robert.api import create_app

_IMPORT_RE = re.compile(
    r'import\s*\{([^}]+)\}\s*from\s*["\'](\.[^"\']+)["\']',
    re.MULTILINE,
)
_EXPORT_DECL_RE = re.compile(
    r"export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)"
)


def _collect_static_js_bundle(client: TestClient) -> dict[str, str]:
    """Traverse the ES module graph from /static/app.js and verify imports/exports."""
    modules: dict[str, str] = {}
    visiting: set[str] = set()

    def visit(url_path: str) -> None:
        assert url_path not in visiting, f"Circular ES module import involving {url_path}"
        if url_path in modules:
            return
        visiting.add(url_path)
        resp = client.get(url_path)
        assert resp.status_code == 200, f"Failed to fetch ES module {url_path}"
        assert "javascript" in resp.headers["content-type"]
        source = resp.text
        modules[url_path] = source

        base_dir = posixpath.dirname(url_path)
        for names_raw, rel_spec in _IMPORT_RE.findall(source):
            target_path = posixpath.normpath(posixpath.join(base_dir, rel_spec))
            visit(target_path)
            exported = set(_EXPORT_DECL_RE.findall(modules[target_path]))
            for item in names_raw.split(","):
                clean = item.strip().split(" as ")[0].strip()
                if clean:
                    assert clean in exported, (
                        f"{url_path} imports '{clean}' from {target_path}, "
                        f"but {target_path} only exports {sorted(exported)}"
                    )
        visiting.remove(url_path)

    visit("/static/app.js")
    return modules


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
    assert 'type="module"' in root.text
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

    modules = _collect_static_js_bundle(client)
    assert len(modules) >= 8
    js_bundle = "\n".join(modules.values())
    assert "/api/simulate" in js_bundle
    assert "/api/plan" in js_bundle
    assert "/api/compare-search" in js_bundle
    assert "/api/compare-csp" in js_bundle
    assert "URLSearchParams" in js_bundle
    assert "AbortController" in js_bundle
    assert "pagehide" in js_bundle
    assert "closest(" in js_bundle
    assert "const startTime = performance.now()" not in js_bundle
    assert "Math.max(0, now - startTime)" in js_bundle
    assert "escapeHtml" in js_bundle
    assert "parseTimeoutSeconds" in js_bundle
    assert "renderScenarioStatus" in js_bundle
    assert "clearDebounceTimer" in js_bundle
    assert "mutateScenarioWithRollback" in js_bundle
    assert "drag.sourceEl" not in js_bundle
    assert "task-editor" in js_bundle or "task-editor" in root.text
    assert "Task editor" in root.text
    assert "saveTaskEditor" in js_bundle
    assert "deleteTaskEditorTask" in js_bundle
    assert "taskEditorHasPrecedenceCycle" in js_bundle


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
