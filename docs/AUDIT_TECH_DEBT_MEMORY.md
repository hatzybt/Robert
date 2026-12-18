# Technical Debt & Memory/Resource Leak Audit

**Branch:** `refactor/tech-debt-memory-audit`  
**Scope:** End-to-end audit of `src/robert/` (domain core, path planning, CSP scheduling, integration engine, FastAPI REST API, Vercel Blob client, and zero-build web UI) and `index.py`.

---

## 1. Memory Leaks & Unbounded Resource Vectors

| ID | Severity | Component | Finding & Root Cause | Remediation |
| :--- | :---: | :--- | :--- | :--- |
| **MEM-01** | High | `src/robert/api/scenario_store.py` | **Unclosed `HTTPError` socket & unbounded error/response reads**: `urllib.error.HTTPError` wraps an active `http.client.HTTPResponse` socket outside `with urlopen(...)`. Failing Blob requests (`401`/`403`/`404`/`5xx`) never called `exc.close()` and called unbounded `exc.read()`, leaking file descriptors until GC and risking large heap spikes. | Added `_read_bounded()` (`2 MiB` max payload, `4 KiB` max error body) and guaranteed `exc.close()` inside `finally:` on every `HTTPError`. |
| **MEM-02** | High | `src/robert/api/app.py` | **Unbounded HTTP request bodies & scenario collection sizes**: REST endpoints accepted arbitrarily large JSON bodies, grids (`rows × cols`), and task/slot/robot arrays. A single oversized payload could allocate millions of `GridMap` cells or exponential CSP domains and OOM a 1 GB serverless worker. | Added `_BoundedBodyRoute` (`512 KiB` streaming cap on `/api/*` returning `413` without root ASGI middleware) and `_precheck_raw_scenario_bounds` (`100×100` max grid, `64` tasks/pickups/slots, `32` robots returning `422`). Domain models and CLI remain unconstrained. |
| **MEM-03** | Medium | `index.py`, `src/robert/api/scenario_store.py` | **Unbounded ephemeral `/tmp` growth on Vercel fallback**: When `BLOB_READ_WRITE_TOKEN` is unset on Vercel, custom scenarios write to `/tmp/robert-custom-scenarios` with no file count limit across warm container invocations (`512 MiB` `/tmp` ceiling). | Added `max_scenarios` quota enforcement (`64` files in `index.py`, raising `ScenarioQuotaError` -> HTTP `507` on new creations while still permitting updates/deletes). |
| **MEM-04** | Medium | `src/robert/web/static/modules/state.js`, `recompute.js`, `persistence.js` | **Dangling `debounceTimer` across navigation & teardown**: `scheduleDebouncedRecompute()` timers (`180 ms`) were not cleared during `loadScenarioByName()`, immediate `recompute()`, or `pagehide`, allowing stale closures to fire after scenario switches or unload. | Centralized `clearDebounceTimer()` and invoked it on `recompute()`, `loadScenarioByName()`, `abortAllRequests()`, and `pagehide`. |
| **MEM-05** | Medium | `src/robert/web/static/modules/interactions.js`, `grid.js` | **Detached SVG DOM subtree retention during active drag**: `state.drag.sourceEl` held direct references to `<svg>` `<g>` nodes that were detached whenever an in-flight `recompute()` executed `els.gridSvg.innerHTML = ""`. | Replaced DOM node retention with logical coordinates/identifiers (`sourceCoord`, `sourcePinKind`, `previewCell`) and re-applied drag styling/preview cleanly in `renderGrid()`. |

---

## 2. Technical Debt Remediations

| ID | Component | Finding | Remediation |
| :--- | :--- | :--- | :--- |
| **TD-01** | `src/robert/web/static/` | **2,763-line monolithic `app.js` IIFE**: Mixed state management, fetch helpers, SVG floor-plan geometry, animation loop, pointer/keyboard drag-and-drop, timetable/comparison rendering, task CRUD, and persistence in one file. | Decomposed into a strict 5-level acyclic zero-build ES module graph (`app.js` + `modules/{state,api,grid,animation,renderers,recompute,task-editor,interactions,persistence}.js`) loaded via `<script type="module">`. |
| **TD-02** | `src/robert/web/static/modules/recompute.js`, `interactions.js` | **Inconsistent UI mutation rollback & abort race**: Only task-editor and JSON-import edits rolled back `state.scenario` on failed `recompute()`, while map/robot/slot edits left dirty UI state; furthermore, aborted (`AbortError`) requests returned `false`, risking erroneous rollback during rapid edits. | Added `mutateScenarioWithRollback()` and tri-state `recompute()` return (`true` = ok, `null` = superseded/aborted, `false` = failed) so genuine errors roll back cleanly while superseded requests never clobber newer edits. |
| **TD-03** | `src/robert/web/static/modules/recompute.js`, `app.js` | **Duplicate API recompute on `input` + `change`**: Numeric inputs (`timeout`, `normal_cost`, `slow_cost`, `slot_duration`) bound both debounced `input` and immediate `change`, firing a second identical API request on blur after the debounce had already completed. | Added `computeSubmissionKey()` + `recomputeIfChanged()` to skip duplicate submissions when state already matches the latest submitted payload while still flushing pending debounces immediately on `change`. |
| **TD-04** | `src/robert/api/app.py`, `scenario_store.py` | **Duplicated custom-scenario dispatch branches**: Four `if store is None:` helpers duplicated built-in protection and CRUD dispatch between local disk and `CustomScenarioStore`. | Implemented `FilesystemScenarioStore` conforming to `CustomScenarioStore` and unified `app.py` on a single storage protocol. |
| **TD-05** | `src/robert/scheduling/`, `src/robert/integration/`, `src/robert/api/app.py` | **Redundant `CSPProblem` construction**: `/api/simulate` built `CSPProblem` twice (once in `solve_schedule`, once in `compute_feasible_slots`), and `/api/compare-csp` built it 4 times (once per solver). | Added backward-compatible optional `*, problem: CSPProblem | None = None` to `solve_schedule` and `compute_feasible_slots`, plus `run_simulation_with_feasible_slots()`, building `CSPProblem` once per request. |
| **TD-06** | `src/robert/scenario.py`, `src/robert/api/app.py` | **Unused `BUILTIN_SCENARIO_NAMES` & runtime `STATIC_DIR.mkdir`**: `_builtin_names()` re-globbed disk on every call despite `BUILTIN_SCENARIO_NAMES`, and `create_app()` mutated the package directory via `STATIC_DIR.mkdir(...)`. | Reused `BUILTIN_SCENARIO_NAMES` when `scenarios_dir is None` and replaced `STATIC_DIR.mkdir(...)` with a read-only `if STATIC_DIR.is_dir():` guard. |

---

## 3. Frozen Contract & Quality Gate Verification

- **Phase 1 Contracts**: All existing public signatures in `src/robert/models.py` and `src/robert/scenario.py` remain 100% unchanged.
- **Zero-External-Solver Rule**: `python scripts/check_forbidden_imports.py` passes (`planning/` and `scheduling/` import only Python stdlib + `robert.*`).
- **Automated Regression Coverage**:
  - `test_api_enforces_request_body_and_scenario_dimension_limits` (`tests/test_phase4_integration_api.py`)
  - `test_vercel_blob_closes_http_error_socket_and_bounds_response` (`tests/test_vercel_deploy.py`)
  - `test_ephemeral_filesystem_store_enforces_quota` (`tests/test_vercel_deploy.py`)
  - `_collect_static_js_bundle` acyclic ES module import/export graph validator (`tests/test_phase5_web_simulator.py`)
  - `test_memory_stability_create_app_and_simulation` (`tracemalloc` heap-retention guard in `tests/test_phase4_integration_api.py`)

---

## 4. Follow-On Serverless Bottlenecks (Addressed in Stacked Vercel Branch)

1. **`/api/compare-csp` cumulative timeout budget**: Running 4 solvers sequentially with `45s` each (`180s` worst-case) can exceed Vercel's `maxDuration: 60` (`504`).
2. **Static asset & built-in scenario edge caching**: Explicit `[tool.vercel.fastapi.static] cdn = true`, `Cache-Control` headers, and in-memory `lru_cache` for built-in golden fixtures.
3. **Vercel Blob round-trip overhead**: Reducing 4 HTTPS round-trips + full-prefix listing per scenario save down to 1–2 targeted requests with TLS connection reuse.
4. **Frontend API call coalescing & trace-identical solver hot loops**: Reusing `/api/simulate` `round_trips` instead of firing parallel `/api/plan` requests on default A* edits and tour playback, plus constant-time `frozenset` lookups in CSP inner loops.
