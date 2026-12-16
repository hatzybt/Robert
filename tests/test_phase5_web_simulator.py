"""Phase 5 acceptance tests: zero-build web simulator UI."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from robert.api import create_app


@pytest.mark.phase5
def test_web_ui_serves_index_and_static_assets() -> None:
    client = TestClient(create_app())

    root = client.get("/")
    assert root.status_code == 200
    assert "text/html" in root.headers["content-type"]
    assert "Route planner" in root.text or "Route Planner" in root.text
    assert "Task scheduler" in root.text or "Task Scheduler" in root.text

    css = client.get("/static/styles.css")
    assert css.status_code == 200

    js = client.get("/static/app.js")
    assert js.status_code == 200
