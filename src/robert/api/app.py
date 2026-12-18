"""FastAPI application factory and REST endpoints — Phase 4 & Phase 7."""

from __future__ import annotations

import math
import mimetypes
import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from robert import __version__
from robert.api.scenario_store import CustomScenarioStore, VercelBlobError
from robert.integration import run_simulation
from robert.models import CSPSolverType, Scenario, SearchAlgorithm
from robert.planning import compute_all_round_trips, compute_round_trip, find_path
from robert.scenario import (
    DEFAULT_SCENARIOS_DIR,
    _validate_scenario_name,
    delete_custom_scenario,
    list_all_scenarios,
    list_builtin_scenarios,
    load_scenario,
    load_scenario_by_name,
    save_custom_scenario,
    scenario_from_dict,
    scenario_to_dict,
)
from robert.scheduling import compute_feasible_slots, solve_schedule

STATIC_DIR = Path(__file__).resolve().parent.parent / "web" / "static"
VERCEL_MAX_TIMEOUT_SECONDS = 45.0

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


class PlanRequest(BaseModel):
    """Request payload for /api/plan."""

    scenario: dict[str, Any]
    task_id: str | None = None
    start: tuple[int, int] | None = None
    goal: tuple[int, int] | None = None
    algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR


class SimulateRequest(BaseModel):
    """Request payload for /api/simulate."""

    scenario: dict[str, Any]
    path_algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR
    csp_solver: CSPSolverType = CSPSolverType.BT_MRV_FC
    timeout_seconds: float | None = None


class CompareSearchRequest(BaseModel):
    """Request payload for /api/compare-search."""

    scenario: dict[str, Any]
    task_id: str


class CompareCSPRequest(BaseModel):
    """Request payload for /api/compare-csp."""

    scenario: dict[str, Any]
    path_algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR
    timeout_seconds: float | None = None


class CreateScenarioRequest(BaseModel):
    """Request payload for POST /api/scenarios."""

    name: str
    scenario: dict[str, Any]


class UpdateScenarioRequest(BaseModel):
    """Request payload for PUT /api/scenarios/{name}."""

    scenario: dict[str, Any]


def _parse_scenario(raw: dict[str, Any]) -> Scenario:
    try:
        return scenario_from_dict(raw)
    except (KeyError, ValueError, TypeError, IndexError, AttributeError) as exc:
        raise HTTPException(status_code=422, detail=f"Invalid scenario: {exc}") from exc


def _on_vercel() -> bool:
    return bool(os.environ.get("VERCEL"))


def _validate_timeout(timeout_seconds: float | None) -> None:
    if timeout_seconds is not None and (not math.isfinite(timeout_seconds) or timeout_seconds < 0):
        raise HTTPException(
            status_code=422,
            detail="timeout_seconds must be a finite non-negative number.",
        )
    if (
        timeout_seconds is not None
        and _on_vercel()
        and timeout_seconds > VERCEL_MAX_TIMEOUT_SECONDS
    ):
        raise HTTPException(
            status_code=422,
            detail=(
                f"timeout_seconds must be <= {VERCEL_MAX_TIMEOUT_SECONDS:g} on Vercel "
                "(function maxDuration is 60s)."
            ),
        )


def _effective_timeout(timeout_seconds: float | None) -> float | None:
    if _on_vercel() and timeout_seconds is None:
        return VERCEL_MAX_TIMEOUT_SECONDS
    return timeout_seconds


def _dirs_from_request(request: Request) -> tuple[Path | None, Path | None]:
    scenarios_dir: Path | None = getattr(request.app.state, "scenarios_dir", None)
    custom_dir: Path | None = getattr(request.app.state, "custom_scenarios_dir", None)
    return scenarios_dir, custom_dir


def _store_from_request(request: Request) -> CustomScenarioStore | None:
    store: CustomScenarioStore | None = getattr(request.app.state, "custom_store", None)
    return store


def _builtin_dir(scenarios_dir: Path | None) -> Path:
    return scenarios_dir if scenarios_dir is not None else DEFAULT_SCENARIOS_DIR


def _list_scenario_items(request: Request) -> list[dict[str, Any]]:
    scenarios_dir, custom_dir = _dirs_from_request(request)
    store = _store_from_request(request)
    if store is None:
        return list_all_scenarios(scenarios_dir=scenarios_dir, custom_dir=custom_dir)

    builtin_names = list_builtin_scenarios(_builtin_dir(scenarios_dir))
    builtin_set = set(builtin_names)
    items: list[dict[str, Any]] = [
        {"name": name, "source": "builtin", "readonly": True} for name in builtin_names
    ]
    for name in store.list_names():
        if name not in builtin_set:
            items.append({"name": name, "source": "custom", "readonly": False})
    return items


def _load_scenario_for_request(name: str, request: Request) -> Scenario:
    scenarios_dir, custom_dir = _dirs_from_request(request)
    store = _store_from_request(request)
    if store is None:
        return load_scenario_by_name(name, scenarios_dir=scenarios_dir, custom_dir=custom_dir)

    clean = _validate_scenario_name(name)
    builtin_path = _builtin_dir(scenarios_dir) / f"{clean}.json"
    if builtin_path.exists():
        return load_scenario(builtin_path)
    return store.load(clean)


def _save_custom_for_request(
    name: str,
    scenario: Scenario,
    request: Request,
    *,
    overwrite: bool,
) -> None:
    scenarios_dir, custom_dir = _dirs_from_request(request)
    store = _store_from_request(request)
    if store is None:
        save_custom_scenario(
            name,
            scenario,
            overwrite=overwrite,
            scenarios_dir=scenarios_dir,
            custom_dir=custom_dir,
        )
        return

    clean = _validate_scenario_name(name)
    if clean in set(list_builtin_scenarios(_builtin_dir(scenarios_dir))):
        raise PermissionError(
            f"Built-in scenario '{clean}' is read-only. Save under a new custom name."
        )
    store.save(clean, scenario, overwrite=overwrite)


def _delete_custom_for_request(name: str, request: Request) -> None:
    scenarios_dir, custom_dir = _dirs_from_request(request)
    store = _store_from_request(request)
    if store is None:
        delete_custom_scenario(name, scenarios_dir=scenarios_dir, custom_dir=custom_dir)
        return

    clean = _validate_scenario_name(name)
    if clean in set(list_builtin_scenarios(_builtin_dir(scenarios_dir))):
        raise PermissionError(f"Built-in scenario '{clean}' is read-only and cannot be deleted.")
    store.delete(clean)


_router = APIRouter()


@_router.get("/")
def index() -> Response:
    """Serve the zero-build web simulator index page."""
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return HTMLResponse(
        "<html><body><h1>Robert Simulator API</h1>"
        "<p>Web UI will be served here once Phase 5 is implemented.</p></body></html>"
    )


@_router.get("/favicon.ico")
def favicon() -> Response:
    """Serve an inline SVG favicon."""
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
        '<rect width="32" height="32" rx="6" fill="#0f2744"/>'
        '<text x="16" y="22" text-anchor="middle" font-family="sans-serif" '
        'font-size="18" font-weight="bold" fill="#ffffff">R</text>'
        "</svg>"
    )
    return Response(content=svg, media_type="image/svg+xml")


@_router.get("/health")
@_router.get("/api/health")
def health() -> dict[str, str]:
    """Return service health and version metadata."""
    return {"status": "ok", "version": __version__}


@_router.get("/api/scenarios")
def get_scenarios(request: Request) -> dict[str, Any]:
    """List built-in and custom scenario names with read-only metadata."""
    try:
        items = _list_scenario_items(request)
    except VercelBlobError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "scenarios": [str(item["name"]) for item in items],
        "items": items,
    }


@_router.get("/api/scenarios/{name}")
def get_scenario_detail(name: str, request: Request) -> dict[str, Any]:
    """Return a single built-in or custom scenario payload."""
    try:
        scenario = _load_scenario_for_request(name, request)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except VercelBlobError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return scenario_to_dict(scenario)


@_router.post("/api/scenarios", status_code=201)
def create_custom_scenario(req: CreateScenarioRequest, request: Request) -> dict[str, Any]:
    """Create a new custom scenario under scenarios/custom/ or configured storage backend."""
    scenario = _parse_scenario(req.scenario)
    try:
        _save_custom_for_request(req.name, scenario, request, overwrite=False)
        saved = _load_scenario_for_request(req.name, request)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except VercelBlobError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "name": saved.name,
        "source": "custom",
        "readonly": False,
        "scenario": scenario_to_dict(saved),
    }


@_router.put("/api/scenarios/{name}")
def update_custom_scenario(
    name: str, req: UpdateScenarioRequest, request: Request
) -> dict[str, Any]:
    """Create or update a custom scenario; built-in fixtures are read-only (403)."""
    scenario = _parse_scenario(req.scenario)
    try:
        _save_custom_for_request(name, scenario, request, overwrite=True)
        saved = _load_scenario_for_request(name, request)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except VercelBlobError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "name": saved.name,
        "source": "custom",
        "readonly": False,
        "scenario": scenario_to_dict(saved),
    }


@_router.delete("/api/scenarios/{name}")
def remove_custom_scenario(name: str, request: Request) -> dict[str, str]:
    """Delete a custom scenario; built-in fixtures are read-only (403)."""
    try:
        _delete_custom_for_request(name, request)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except VercelBlobError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"deleted": name}


@_router.post("/api/plan")
def plan_route(req: PlanRequest) -> dict[str, Any]:
    """Plan a round-trip route for a task or explicit start/goal coordinates."""
    scenario = _parse_scenario(req.scenario)
    if req.task_id is not None:
        task = scenario.task_map().get(req.task_id)
        if task is None:
            raise HTTPException(status_code=404, detail=f"Unknown task_id '{req.task_id}'.")
        rt = compute_round_trip(scenario.grid, task, algorithm=req.algorithm)
        return rt.to_dict()

    if req.start is not None and req.goal is not None:
        outward = find_path(scenario.grid, req.start, req.goal, req.algorithm)
        return_leg = find_path(scenario.grid, req.goal, req.start, req.algorithm)
        reachable = outward.found and return_leg.found
        return {
            "algorithm": req.algorithm.value,
            "outward": outward.to_dict(),
            "return_leg": return_leg.to_dict(),
            "reachable": reachable,
            "round_trip_cost": (outward.total_cost + return_leg.total_cost if reachable else 0),
        }

    raise HTTPException(
        status_code=422,
        detail="Provide either 'task_id' or both 'start' and 'goal' coordinates.",
    )


@_router.post("/api/simulate")
def simulate(req: SimulateRequest) -> dict[str, Any]:
    """Run the end-to-end path planning, CSP scheduling, and validation pipeline."""
    _validate_timeout(req.timeout_seconds)
    scenario = _parse_scenario(req.scenario)
    result = run_simulation(
        scenario,
        path_algorithm=req.path_algorithm,
        csp_solver=req.csp_solver,
        timeout_seconds=_effective_timeout(req.timeout_seconds),
    )
    payload = result.to_dict()
    feasible_slots = compute_feasible_slots(scenario, result.round_trips)
    payload["feasible_slots"] = {tid: list(slots) for tid, slots in feasible_slots.items()}
    return payload


@_router.post("/api/compare-search")
def compare_search(req: CompareSearchRequest) -> dict[str, Any]:
    """Compare all Module 1 search algorithms on a single task outward trip."""
    scenario = _parse_scenario(req.scenario)
    task = scenario.task_map().get(req.task_id)
    if task is None:
        raise HTTPException(status_code=404, detail=f"Unknown task_id '{req.task_id}'.")
    goal = scenario.grid.pickups[task.pickup_id]
    results = [
        find_path(scenario.grid, scenario.grid.depot, goal, algo).to_dict()
        for algo in SearchAlgorithm
    ]
    return {"task_id": req.task_id, "results": results}


@_router.post("/api/compare-csp")
def compare_csp(req: CompareCSPRequest) -> dict[str, Any]:
    """Compare all Module 2 CSP solvers on a scenario using the requested routing algorithm."""
    _validate_timeout(req.timeout_seconds)
    scenario = _parse_scenario(req.scenario)
    round_trips = compute_all_round_trips(scenario, algorithm=req.path_algorithm)
    effective_timeout = _effective_timeout(req.timeout_seconds)
    results = [
        solve_schedule(
            scenario,
            round_trips,
            solver=solver,
            timeout_seconds=effective_timeout,
        ).to_dict()
        for solver in CSPSolverType
    ]
    return {
        "round_trips": {k: v.to_dict() for k, v in round_trips.items()},
        "results": results,
    }


def create_app(
    scenarios_dir: Path | None = None,
    custom_scenarios_dir: Path | None = None,
    custom_store: CustomScenarioStore | None = None,
) -> FastAPI:
    """Create and configure the Robert FastAPI application."""
    app = FastAPI(title="Robert — Warehouse AI Search Simulator", version=__version__)
    app.state.scenarios_dir = scenarios_dir
    app.state.custom_scenarios_dir = custom_scenarios_dir
    app.state.custom_store = custom_store
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
    app.include_router(_router)
    return app
