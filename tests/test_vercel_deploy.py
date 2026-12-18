"""Vercel deployment tests: Blob scenario storage and serverless timeout guards."""

from __future__ import annotations

import json
from dataclasses import replace
from email.message import Message
from pathlib import Path
from typing import Any
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request

import pytest
from fastapi.testclient import TestClient

from robert.api import create_app, scenario_store
from robert.api.scenario_store import VercelBlobScenarioStore, blob_store_from_env
from robert.models import Scenario
from robert.scenario import scenario_to_dict

_TEST_TOKEN = "vercel_blob_rw_store123_secret"
_STORE_HOST = "https://store123.private.blob.vercel-storage.com/"
_API_BASE = "https://vercel.com/api/blob"


class _FakeResponse:
    def __init__(self, body: bytes) -> None:
        self._body = body

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        return None


class _FakeBlobServer:
    def __init__(self) -> None:
        self.blobs: dict[str, bytes] = {}
        self.requests: list[tuple[str, str, dict[str, str]]] = []

    def handle(self, request: Request, timeout: float = 0.0) -> _FakeResponse:
        del timeout
        url = request.full_url
        method = request.get_method()
        headers = {key.lower(): value for key, value in request.header_items()}
        self.requests.append((method, url, headers))

        if method == "GET" and url.startswith(f"{_API_BASE}?"):
            query = parse_qs(urlsplit(url).query)
            prefix = query.get("prefix", [""])[0]
            blobs = [
                {
                    "pathname": pathname,
                    "url": f"{_STORE_HOST}{pathname}",
                    "downloadUrl": f"{_STORE_HOST}{pathname}?download=1",
                    "size": len(content),
                }
                for pathname, content in self.blobs.items()
                if pathname.startswith(prefix)
            ]
            return _FakeResponse(json.dumps({"blobs": blobs, "hasMore": False}).encode("utf-8"))

        if method == "PUT" and url.startswith(f"{_API_BASE}/?"):
            query = parse_qs(urlsplit(url).query)
            pathname = query["pathname"][0]
            body = request.data
            assert isinstance(body, bytes)
            self.blobs[pathname] = body
            return _FakeResponse(
                json.dumps({"pathname": pathname, "url": f"{_STORE_HOST}{pathname}"}).encode(
                    "utf-8"
                )
            )

        if method == "POST" and url == f"{_API_BASE}/delete":
            body = request.data
            assert isinstance(body, bytes)
            data: dict[str, Any] = json.loads(body.decode("utf-8"))
            urls = data.get("urls", [])
            if isinstance(urls, list):
                for target in urls:
                    if isinstance(target, str):
                        pathname = target.removeprefix(_STORE_HOST)
                        self.blobs.pop(pathname, None)
            return _FakeResponse(b"{}")

        if method == "GET" and url.startswith(_STORE_HOST):
            pathname = urlsplit(url).path.lstrip("/")
            if pathname not in self.blobs:
                raise HTTPError(url, 404, "Not Found", Message(), None)
            return _FakeResponse(self.blobs[pathname])

        raise AssertionError(f"Unexpected fake Blob request: {method} {url}")


@pytest.fixture
def fake_blob_server(monkeypatch: pytest.MonkeyPatch) -> _FakeBlobServer:
    server = _FakeBlobServer()
    monkeypatch.setattr(scenario_store, "urlopen", server.handle)
    return server


@pytest.mark.phase7
def test_vercel_blob_store_crud_and_headers(
    fake_blob_server: _FakeBlobServer, course_example_scenario: Scenario
) -> None:
    store = VercelBlobScenarioStore(_TEST_TOKEN)
    assert store.list_names() == []

    store.save("my_custom_map", course_example_scenario, overwrite=False)
    assert store.list_names() == ["my_custom_map"]

    put_requests = [entry for entry in fake_blob_server.requests if entry[0] == "PUT"]
    assert len(put_requests) == 1
    _, put_url, put_headers = put_requests[0]
    assert "pathname=robert%2Fscenarios%2Fmy_custom_map.json" in put_url
    assert put_headers["authorization"] == f"Bearer {_TEST_TOKEN}"
    assert put_headers["x-vercel-blob-store-id"] == "store123"
    assert put_headers["x-vercel-blob-access"] == "private"
    assert put_headers["x-add-random-suffix"] == "0"
    assert put_headers["x-allow-overwrite"] == "0"

    loaded = store.load("my_custom_map")
    assert loaded == replace(course_example_scenario, name="my_custom_map")

    with pytest.raises(FileExistsError):
        store.save("my_custom_map", course_example_scenario, overwrite=False)

    store.save("my_custom_map", course_example_scenario, overwrite=True)
    latest_put = [entry for entry in fake_blob_server.requests if entry[0] == "PUT"][-1]
    assert latest_put[2]["x-allow-overwrite"] == "1"

    store.delete("my_custom_map")
    assert store.list_names() == []
    with pytest.raises(FileNotFoundError):
        store.load("my_custom_map")
    with pytest.raises(FileNotFoundError):
        store.delete("my_custom_map")


@pytest.mark.phase7
def test_vercel_blob_store_api_crud_and_builtin_protection(
    fake_blob_server: _FakeBlobServer, course_example_scenario: Scenario
) -> None:
    del fake_blob_server
    store = VercelBlobScenarioStore(_TEST_TOKEN)
    client = TestClient(create_app(custom_store=store))
    payload = scenario_to_dict(course_example_scenario)

    listing = client.get("/api/scenarios")
    assert listing.status_code == 200
    assert "course_example" in listing.json()["scenarios"]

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

    created = client.post("/api/scenarios", json={"name": "blob_map", "scenario": payload})
    assert created.status_code == 201
    assert created.json()["name"] == "blob_map"
    assert created.json()["readonly"] is False

    duplicate = client.post("/api/scenarios", json={"name": "blob_map", "scenario": payload})
    assert duplicate.status_code == 409

    items = client.get("/api/scenarios").json()["items"]
    assert any(
        item["name"] == "blob_map" and item["source"] == "custom" and item["readonly"] is False
        for item in items
    )

    fetched = client.get("/api/scenarios/blob_map")
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "blob_map"

    updated = client.put("/api/scenarios/blob_map", json={"scenario": payload})
    assert updated.status_code == 200

    deleted = client.delete("/api/scenarios/blob_map")
    assert deleted.status_code == 200
    assert client.get("/api/scenarios/blob_map").status_code == 404


@pytest.mark.phase7
def test_vercel_blob_store_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("BLOB_READ_WRITE_TOKEN", raising=False)
    monkeypatch.delenv("VERCEL_BLOB_READ_WRITE_TOKEN", raising=False)
    assert blob_store_from_env() is None

    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", _TEST_TOKEN)
    store = blob_store_from_env()
    assert store is not None
    assert isinstance(store, VercelBlobScenarioStore)

    with pytest.raises(ValueError):
        VercelBlobScenarioStore("not-a-valid-token")
    with pytest.raises(ValueError):
        VercelBlobScenarioStore(_TEST_TOKEN, access="invalid")


@pytest.mark.phase7
def test_vercel_timeout_guard_and_local_behavior(
    monkeypatch: pytest.MonkeyPatch, course_example_scenario: Scenario
) -> None:
    payload = scenario_to_dict(course_example_scenario)

    monkeypatch.setenv("VERCEL", "1")
    vercel_client = TestClient(create_app())

    sim_too_high = vercel_client.post(
        "/api/simulate", json={"scenario": payload, "timeout_seconds": 46.0}
    )
    assert sim_too_high.status_code == 422
    assert "45" in sim_too_high.json()["detail"]

    csp_too_high = vercel_client.post(
        "/api/compare-csp", json={"scenario": payload, "timeout_seconds": 60.0}
    )
    assert csp_too_high.status_code == 422

    omitted_timeout = vercel_client.post("/api/simulate", json={"scenario": payload})
    assert omitted_timeout.status_code == 200
    assert omitted_timeout.json()["schedule"]["status"] == "feasible"

    boundary_timeout = vercel_client.post(
        "/api/compare-csp", json={"scenario": payload, "timeout_seconds": 45.0}
    )
    assert boundary_timeout.status_code == 200

    monkeypatch.delenv("VERCEL", raising=False)
    local_client = TestClient(create_app())
    local_ok = local_client.post(
        "/api/simulate", json={"scenario": payload, "timeout_seconds": 300.0}
    )
    assert local_ok.status_code == 200


@pytest.mark.phase7
def test_vercel_blob_closes_http_error_socket_and_bounds_response(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import io

    closed = False

    class _TrackingErrorBody(io.BytesIO):
        def close(self) -> None:
            nonlocal closed
            closed = True
            super().close()

    def failing_urlopen(request: Request, timeout: float = 0.0) -> _FakeResponse:
        del timeout
        err_fp = _TrackingErrorBody(b"forbidden-" + (b"x" * 10_000))
        raise HTTPError(request.full_url, 403, "Forbidden", Message(), err_fp)

    monkeypatch.setattr(scenario_store, "urlopen", failing_urlopen)
    store = VercelBlobScenarioStore(_TEST_TOKEN)
    with pytest.raises(PermissionError, match="access denied"):
        store.list_names()
    assert closed is True, "HTTPError underlying stream/socket was not closed"

    def oversized_urlopen(request: Request, timeout: float = 0.0) -> _FakeResponse:
        del request, timeout
        return _FakeResponse(b"x" * (3 * 1024 * 1024))

    monkeypatch.setattr(scenario_store, "urlopen", oversized_urlopen)
    with pytest.raises(scenario_store.VercelBlobError, match="exceeded"):
        store.list_names()


@pytest.mark.phase7
def test_ephemeral_filesystem_store_enforces_quota(
    course_example_scenario: Scenario,
    tmp_path: Path,
) -> None:
    from robert.api.scenario_store import FilesystemScenarioStore

    store = FilesystemScenarioStore(custom_dir=tmp_path / "ephemeral", max_scenarios=2)
    client = TestClient(create_app(custom_store=store))
    payload = scenario_to_dict(course_example_scenario)

    assert (
        client.post("/api/scenarios", json={"name": "s1", "scenario": payload}).status_code == 201
    )
    assert (
        client.post("/api/scenarios", json={"name": "s2", "scenario": payload}).status_code == 201
    )

    # Third new custom scenario hits quota (507 Insufficient Storage).
    quota_hit = client.post("/api/scenarios", json={"name": "s3", "scenario": payload})
    assert quota_hit.status_code == 507

    # Updating an existing scenario still succeeds at the cap.
    assert client.put("/api/scenarios/s1", json={"scenario": payload}).status_code == 200

    # Deleting frees space for a new scenario.
    assert client.delete("/api/scenarios/s1").status_code == 200
    assert (
        client.post("/api/scenarios", json={"name": "s3", "scenario": payload}).status_code == 201
    )
