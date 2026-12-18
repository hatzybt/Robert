"""FastAPI application factory and REST endpoints — Phase 4 & Phase 7."""

from __future__ import annotations

import math
import mimetypes
import os
from collections.abc import Callable, Coroutine
from pathlib import Path
from typing import Any

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.routing import APIRoute
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.types import Message

from robert import __version__
from robert.api.scenario_store import (
    CustomScenarioStore,
    FilesystemScenarioStore,
    ScenarioQuotaError,
    VercelBlobError,
)
from robert.integration import run_simulation_with_feasible_slots
from robert.models import CSPSolverType, Scenario, SearchAlgorithm
from robert.planning import compute_all_round_trips, compute_round_trip, find_path
from robert.scenario import (
    DEFAULT_SCENARIOS_DIR,
    _validate_scenario_name,
    list_builtin_scenarios,
    load_scenario,
    scenario_from_dict,
    scenario_to_dict,
)
from robert.scheduling import build_csp_problem, solve_schedule

STATIC_DIR = Path(__file__).resolve().parent.parent / "web" / "static"
VERCEL_MAX_TIMEOUT_SECONDS = 45.0

# API-layer resource bounds (domain models and CLI remain unconstrained).
MAX_REQUEST_BODY_BYTES = 512 * 1024
MAX_API_GRID_DIM = 100
MAX_API_PICKUPS = 64
MAX_API_SLOTS = 64
MAX_API_ROBOTS = 32
MAX_API_TASKS = 64

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


class _BoundedBodyRoute(APIRoute):
    """Enforce MAX_REQUEST_BODY_BYTES on API routes without root ASGI middleware."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        original_handler = super().get_route_handler()

        async def custom_route_handler(request: Request) -> Response:
            content_length = request.headers.get("content-length")
            if content_length is not None:
                try:
                    declared_len = int(content_length)
                except ValueError as exc:
                    raise HTTPException(
                        status_code=400, detail="Invalid Content-Length header."
                    ) from exc
                if declared_len < 0:
                    raise HTTPException(status_code=400, detail="Invalid Content-Length header.")
                if declared_len > MAX_REQUEST_BODY_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail=(
                            f"Request body exceeds maximum size of {MAX_REQUEST_BODY_BYTES} bytes."
                        ),
                    )

            total = 0
            orig_receive = request.receive

            async def bounded_receive() -> Message:
                nonlocal total
                message = await orig_receive()
                if message.get("type") == "http.request":
                    chunk = message.get("body", b"")
                    if isinstance(chunk, bytes):
                        total += len(chunk)
                        if total > MAX_REQUEST_BODY_BYTES:
                            raise HTTPException(
                                status_code=413,
                                detail=(
                                    f"Request body exceeds maximum size of "
                                    f"{MAX_REQUEST_BODY_BYTES} bytes."
                                ),
                            )
                return message

            bounded_request = Request(request.scope, receive=bounded_receive)
            return await original_handler(bounded_request)

        return custom_route_handler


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


def _precheck_raw_scenario_bounds(raw: dict[str, Any]) -> None:
    """Reject oversized raw scenario collections before allocating GridMap/Scenario tuples."""
    grid_raw = raw.get("grid")
    if isinstance(grid_raw, dict):
        rows = grid_raw.get("rows")
        cols = grid_raw.get("cols")
        if isinstance(rows, int) and not isinstance(rows, bool) and rows > MAX_API_GRID_DIM:
            raise ValueError(f"grid.rows ({rows}) exceeds API limit of {MAX_API_GRID_DIM}.")
        if isinstance(cols, int) and not isinstance(cols, bool) and cols > MAX_API_GRID_DIM:
            raise ValueError(f"grid.cols ({cols}) exceeds API limit of {MAX_API_GRID_DIM}.")
        cells = grid_raw.get("cells")
        if isinstance(cells, list) and len(cells) > MAX_API_GRID_DIM:
            raise ValueError(
                f"grid.cells row count ({len(cells)}) exceeds API limit of {MAX_API_GRID_DIM}."
            )
        pickups = grid_raw.get("pickups")
        if isinstance(pickups, dict) and len(pickups) > MAX_API_PICKUPS:
            raise ValueError(
                f"grid.pickups count ({len(pickups)}) exceeds API limit of {MAX_API_PICKUPS}."
            )

    slots = raw.get("slots")
    if isinstance(slots, list) and len(slots) > MAX_API_SLOTS:
        raise ValueError(f"slots count ({len(slots)}) exceeds API limit of {MAX_API_SLOTS}.")

    robots = raw.get("robots")
    if isinstance(robots, list) and len(robots) > MAX_API_ROBOTS:
        raise ValueError(f"robots count ({len(robots)}) exceeds API limit of {MAX_API_ROBOTS}.")

    tasks = raw.get("tasks")
    if isinstance(tasks, list) and len(tasks) > MAX_API_TASKS:
        raise ValueError(f"tasks count ({len(tasks)}) exceeds API limit of {MAX_API_TASKS}.")


def _parse_scenario(raw: dict[str, Any]) -> Scenario:
    try:
        if isinstance(raw, dict):
            _precheck_raw_scenario_bounds(raw)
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


def _builtin_dir_from_request(request: Request) -> Path:
    scenarios_dir: Path | None = getattr(request.app.state, "scenarios_dir", None)
    return scenarios_dir if scenarios_dir is not None else DEFAULT_SCENARIOS_DIR


def _store_from_request(request: Request) -> CustomScenarioStore:
    store: CustomScenarioStore = request.app.state.custom_store
    return store


def _list_scenario_items(request: Request) -> list[dict[str, Any]]:
    builtin_names = list_builtin_scenarios(_builtin_dir_from_request(request))
    builtin_set = set(builtin_names)
    items: list[dict[str, Any]] = [
        {"name": name, "source": "builtin", "readonly": True} for name in builtin_names
    ]
    for name in _store_from_request(request).list_names():
        if name not in builtin_set:
            items.append({"name": name, "source": "custom", "readonly": False})
    return items


def _load_scenario_for_request(name: str, request: Request) -> Scenario:
    clean = _validate_scenario_name(name)
    builtin_path = _builtin_dir_from_request(request) / f"{clean}.json"
    if builtin_path.exists():
        return load_scenario(builtin_path)
    return _store_from_request(request).load(clean)


def _save_custom_for_request(
    name: str,
    scenario: Scenario,
    request: Request,
    *,
    overwrite: bool,
) -> None:
    clean = _validate_scenario_name(name)
    if clean in set(list_builtin_scenarios(_builtin_dir_from_request(request))):
        raise PermissionError(
            f"Built-in scenario '{clean}' is read-only. Save under a new custom name."
        )
    _store_from_request(request).save(clean, scenario, overwrite=overwrite)


def _delete_custom_for_request(name: str, request: Request) -> None:
    clean = _validate_scenario_name(name)
    if clean in set(list_builtin_scenarios(_builtin_dir_from_request(request))):
        raise PermissionError(f"Built-in scenario '{clean}' is read-only and cannot be deleted.")
    _store_from_request(request).delete(clean)


_web_router = APIRouter()
_api_router = APIRouter(route_class=_BoundedBodyRoute)


@_web_router.get("/")
def index() -> Response:
    """Serve the zero-build web simulator index page."""
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return HTMLResponse(
        "<html><body><h1>Robert Simulator API</h1>"
        "<p>Web UI will be served here once Phase 5 is implemented.</p></body></html>"
    )


@_web_router.get("/favicon.ico")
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


@_web_router.get("/health")
@_api_router.get("/api/health")
def health() -> dict[str, str]:
    """Return service health and version metadata."""
    return {"status": "ok", "version": __version__}


@_api_router.get("/api/scenarios")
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


@_api_router.get("/api/scenarios/{name}")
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


@_api_router.post("/api/scenarios", status_code=201)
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
    except ScenarioQuotaError as exc:
        raise HTTPException(status_code=507, detail=str(exc)) from exc
    except VercelBlobError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "name": saved.name,
        "source": "custom",
        "readonly": False,
        "scenario": scenario_to_dict(saved),
    }


@_api_router.put("/api/scenarios/{name}")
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
    except ScenarioQuotaError as exc:
        raise HTTPException(status_code=507, detail=str(exc)) from exc
    except VercelBlobError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "name": saved.name,
        "source": "custom",
        "readonly": False,
        "scenario": scenario_to_dict(saved),
    }


@_api_router.delete("/api/scenarios/{name}")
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


@_api_router.post("/api/plan")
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


@_api_router.post("/api/simulate")
def simulate(req: SimulateRequest) -> dict[str, Any]:
    """Run the end-to-end path planning, CSP scheduling, and validation pipeline."""
    _validate_timeout(req.timeout_seconds)
    scenario = _parse_scenario(req.scenario)
    result, feasible_slots = run_simulation_with_feasible_slots(
        scenario,
        path_algorithm=req.path_algorithm,
        csp_solver=req.csp_solver,
        timeout_seconds=_effective_timeout(req.timeout_seconds),
    )
    payload = result.to_dict()
    payload["feasible_slots"] = {tid: list(slots) for tid, slots in feasible_slots.items()}
    return payload


@_api_router.post("/api/compare-search")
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


@_api_router.post("/api/compare-csp")
def compare_csp(req: CompareCSPRequest) -> dict[str, Any]:
    """Compare all Module 2 CSP solvers on a scenario using the requested routing algorithm."""
    _validate_timeout(req.timeout_seconds)
    scenario = _parse_scenario(req.scenario)
    round_trips = compute_all_round_trips(scenario, algorithm=req.path_algorithm)
    problem = build_csp_problem(scenario, round_trips)
    effective_timeout = _effective_timeout(req.timeout_seconds)
    results = [
        solve_schedule(
            scenario,
            round_trips,
            solver=solver,
            timeout_seconds=effective_timeout,
            problem=problem,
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
    app.state.custom_store = (
        custom_store
        if custom_store is not None
        else FilesystemScenarioStore(custom_dir=custom_scenarios_dir)
    )
    if STATIC_DIR.is_dir():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
    app.include_router(_web_router)
    app.include_router(_api_router)
    return app
