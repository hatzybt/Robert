# Robert Architecture

## Data Flow

```mermaid
flowchart LR
    S["Scenario JSON<br/>(models.py / scenario.py)"] --> P["Module 1: Path Planner<br/>(planning/)"]
    P -->|"A* round-trip costs"| C["Module 2: CSP Scheduler<br/>(scheduling/)"]
    C -->|"TaskAssignment[] / Status"| V["Validator & Engine<br/>(integration/)"]
    V -->|"SimulationResult"| API["FastAPI REST API<br/>(api/app.py)"]
    API --> UI["Zero-Build Web UI<br/>(web/static/)"]
    P --> EXP["Experiment Runner<br/>(experiments/)"]
    C --> EXP
```

## Deployment Topology (Vercel)

Live deployment: <https://bobbyplaining.vercel.app> (Vercel project `hatzybt/bobbyplaining`).

```mermaid
flowchart LR
    B["Browser"] -->|HTTPS| F["Vercel Function<br/>(index.py -> robert.api.create_app)"]
    F -->|serves| S["Bundled zero-build UI<br/>(web/static/)"]
    F -->|reads| G["Bundled read-only fixtures<br/>(scenarios/*.json)"]
    F -->|custom CRUD on Vercel| BL["Vercel Blob<br/>(robert/scenarios/&lt;name&gt;.json)"]
    F -.->|local dev only| L["scenarios/custom/<br/>(filesystem)"]
```

- `index.py` is the Vercel Python entrypoint (`[tool.vercel] entrypoint = "index:app"`); Vercel runs it as a single FastAPI serverless function with `maxDuration: 60`.
- Custom scenario persistence uses `src/robert/api/scenario_store.py`: Vercel Blob REST when `BLOB_READ_WRITE_TOKEN` is configured on Vercel, `/tmp` fallback when not, and local `scenarios/custom/` during local runs.
- On Vercel, CSP timeout requests are capped/defaulted to `45` seconds so solvers return a clean `TIMEOUT` result before the platform timeout.
- Full deployment, Blob setup, environment variables, and troubleshooting: [DEPLOYMENT.md](./DEPLOYMENT.md).

## Module Boundaries & Team Ownership

| Package | Phase | Responsibility | External Deps Allowed? |
| :--- | :---: | :--- | :---: |
| `src/robert/models.py`, `scenario.py` | 1 | Frozen dataclasses, JSON I/O, mutators | Stdlib only |
| `src/robert/planning/` | 2 | BFS, DFS, UCS, Greedy, A*, round-trip router | **Stdlib + `robert` ONLY** |
| `src/robert/scheduling/` | 3 | CSP formulation, BT, MRV, FC, MAC (AC-3) | **Stdlib + `robert` ONLY** |
| `src/robert/integration/` | 4 | Pipeline orchestration + 4 validation checks | Stdlib + `robert` |
| `src/robert/api/` | 4/7 | FastAPI REST endpoints, static serving, pluggable custom scenario storage (`scenario_store.py`) | FastAPI, Pydantic, Uvicorn, stdlib REST |
| `src/robert/web/static/` | 5 | Interactive HTML/CSS/SVG/JS simulator | Zero-build vanilla web |
| `src/robert/experiments/` | 6 | Seeded benchmarks, CSV/JSON/MD & charts | Stdlib + optional Matplotlib |
| `index.py`, `vercel.json`, `.python-version`, `.vercelignore` | Deploy | Vercel Python function entrypoint and project configuration | Vercel Python runtime |
