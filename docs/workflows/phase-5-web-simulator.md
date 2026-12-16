# Phase 5 — Zero-Build Web Simulator UI

## Prerequisites
- Phase 4 complete (or build static UI shell against `specs/04-integration-and-api.md` and wire once Phase 4 is ready).
- Read `specs/05-web-simulator-ui.md`.

## Recommended OpenCode Agent
`@simulator-engineer`

## Owned Files
- `src/robert/web/static/index.html`
- `src/robert/web/static/styles.css`
- `src/robert/web/static/app.js`
- `tests/test_phase5_web_simulator.py`

## Implementation Tasks
1. Build zero-build HTML/CSS/SVG/JS two-panel dashboard matching Figure 1:
   - Left: Route Planner (algorithm selector, task selector, clickable grid editor, outward/return path overlay, Play/Pause robot animation, metrics + Compare All 5 drawer).
   - Right: Task Scheduler (solver selector, timeout control, Feasible/Infeasible/Timeout banner, Robot × Slot matrix with editable durations & robot availability toggles, click-task-to-animate, 4-item Validation checklist).
2. Add Live Demo preset controls reproducing all 4 live demonstration steps (PDF page 4).
3. Verify `tests/test_phase5_web_simulator.py` passes.

## Acceptance Gates
```bash
.venv/bin/ruff format src tests scripts
.venv/bin/ruff check src tests scripts
.venv/bin/mypy --strict src tests scripts
.venv/bin/pytest -m "phase1 or phase2 or phase3 or phase4 or phase5" -v
```
