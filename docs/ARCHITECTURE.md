# Robert Architecture

## Data Flow

```mermaid
flowchart LR
    S["Scenario JSON<br/>(models.py / scenario.py)"] --> P["Module 1: Path Planner<br/>(planning/)"]
    P -->|"A* round-trip costs"| C["Module 2: CSP Scheduler<br/>(scheduling/)"]
    C -->|"TaskAssignment[] / Status"| V["Validator & Engine<br/>(integration/)"]
    V -->|"SimulationResult + Feasible Slots"| API["FastAPI REST API<br/>(api/app.py)"]
    API --> UI["Zero-Build ES Module UI<br/>(web/static/ + modules/)"]
    P --> EXP["Experiment Runner<br/>(experiments/)"]
    C --> EXP
```

## Deployment Topology (Vercel)

Live deployment: <https://bobbyplaining.vercel.app> (Vercel project `hatzybt/bobbyplaining`).

```mermaid
flowchart LR
    B["Browser"] -->|"/static/* (CSS + ES Modules)"| CDN["Vercel Edge CDN<br/>(StaticFiles CDN Promotion)"]
    B -->|"/ , /api/*"| EC["Vercel Edge Cache<br/>(s-maxage for HTML & Built-ins)"]
    EC -->|"Cache Miss / Dynamic POST"| F["Vercel Python Function<br/>(index.py -> robert.api.create_app)"]
    F -->|"lru_cache"| G["Bundled Golden Fixtures<br/>(scenarios/*.json)"]
    F -->|"1-2 call REST + Keep-Alive TLS"| BL["Vercel Blob<br/>(robert/scenarios/&lt;name&gt;.json)"]
    F -.->|"local dev"| L["scenarios/custom/<br/>(FilesystemScenarioStore)"]
```

- `/static/*` (`styles.css`, `app.js`, and `modules/*.js`) is promoted directly to Vercel's Edge CDN at build time via `[tool.vercel.fastapi.static] cdn = true`, avoiding serverless function invocations for static assets.
- `index.py` is the Vercel Python entrypoint (`[tool.vercel] entrypoint = "index:app"`), running with `maxDuration: 60` and streaming `512 KiB` / dimension API guards.
- Custom scenario persistence is unified behind `CustomScenarioStore` (`src/robert/api/scenario_store.py`): `VercelBlobScenarioStore` (1-call `PUT` updates, exact-prefix lookups, keep-alive TLS pool) on Vercel with `BLOB_READ_WRITE_TOKEN`, quota-capped `FilesystemScenarioStore` (`/tmp`, max 64) when unconfigured, and local `scenarios/custom/` during local runs.
- On Vercel, `/api/simulate` caps timeouts at `45s` and `/api/compare-csp` shares a single `45s` wall-clock budget across all 4 solvers (executing `BT+MRV+FC` and `MAC (AC-3)` before `Backtracking` while returning canonical enum order).
- Full deployment, Blob setup, caching, limits, and troubleshooting: [DEPLOYMENT.md](./DEPLOYMENT.md).

## Module Boundaries & Team Ownership

| Package | Phase | Responsibility | External Deps Allowed? |
| :--- | :---: | :--- | :---: |
| `src/robert/models.py`, `scenario.py` | 1 | Frozen dataclasses, JSON I/O, mutators | Stdlib only |
| `src/robert/planning/` | 2 | BFS, DFS, UCS, Greedy, A*, shared-pickup round-trip router | **Stdlib + `robert` ONLY** |
| `src/robert/scheduling/` | 3 | CSP formulation, BT, MRV, FC, MAC (AC-3) | **Stdlib + `robert` ONLY** |
| `src/robert/integration/` | 4 | Pipeline orchestration (single `CSPProblem` build) + 4 validation checks | Stdlib + `robert` |
| `src/robert/api/` | 4/7 | FastAPI REST endpoints, body/dimension guards, Edge cache headers, unified `CustomScenarioStore` | FastAPI, Pydantic, Uvicorn, stdlib HTTP/TLS |
| `src/robert/web/static/` | 5 | Zero-build HTML/CSS/SVG + acyclic ES module simulator (`app.js` + `modules/*.js`) | Zero-build vanilla web |
| `src/robert/experiments/` | 6 | Seeded benchmarks, CSV/JSON/MD & charts | Stdlib + optional Matplotlib |
| `index.py`, `vercel.json`, `.python-version`, `.vercelignore` | Deploy | Vercel Python function entrypoint, CDN caching, and project configuration | Vercel Python runtime |
