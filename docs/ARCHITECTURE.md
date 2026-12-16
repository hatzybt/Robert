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

## Module Boundaries & Team Ownership

| Package | Phase | Responsibility | External Deps Allowed? |
| :--- | :---: | :--- | :---: |
| `src/robert/models.py`, `scenario.py` | 1 | Frozen dataclasses, JSON I/O, mutators | Stdlib only |
| `src/robert/planning/` | 2 | BFS, DFS, UCS, Greedy, A*, round-trip router | **Stdlib + `robert` ONLY** |
| `src/robert/scheduling/` | 3 | CSP formulation, BT, MRV, FC, MAC (AC-3) | **Stdlib + `robert` ONLY** |
| `src/robert/integration/` | 4 | Pipeline orchestration + 4 validation checks | Stdlib + `robert` |
| `src/robert/api/` | 4 | FastAPI REST endpoints & static serving | FastAPI, Pydantic, Uvicorn |
| `src/robert/web/static/` | 5 | Interactive HTML/CSS/SVG/JS simulator | Zero-build vanilla web |
| `src/robert/experiments/` | 6 | Seeded benchmarks, CSV/JSON/MD & charts | Stdlib + optional Matplotlib |
