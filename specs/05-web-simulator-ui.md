# Spec 05 — Zero-Build Web Simulator UI (Phase 5)

## 1. Purpose
Provide an interactive, zero-build browser simulator under `src/robert/web/static/` (`index.html`, `styles.css`, `app.js`) served directly by FastAPI, matching the layout and live demonstration workflow in Figure 1 and Section 4 of the project brief.

## 2. Layout & Visual Requirements
- **REQ-P5-001 (Zero-Build Assets)**: MUST use vanilla HTML5, CSS3, and ES6+ JavaScript with zero Node/npm build step.
- **REQ-P5-002 (Two-Panel Dashboard — Figure 1)**:
  - **Header Bar**: Product title (`ROBERT — Warehouse AI Search Simulator`), built-in scenario dropdown (`course_example`, `infeasible_slot1_15min`), `Recompute` button, and quick-action **Live Demo** preset buttons.
  - **Left Panel — Route Planner**:
    - Algorithm selector (`BFS`, `DFS`, `UCS`, `Greedy`, `A*`) and Task selector (`A`, `B`, `C`, `D`, ...).
    - Interactive 2D Grid visualization:
      - Depot `S`, Pickups `A..D`, Normal cells (`1`), Slow cells (`5`, amber), Obstacles (dark slate).
      - Clicking a non-depot/non-pickup cell cycles `normal -> slow -> obstacle -> normal` and triggers dynamic recomputation.
      - Path overlay showing outward path and return path, plus a Play/Pause robot animation marker moving cell-by-cell.
    - Route metrics strip: `moves`, `one-way cost`, `round-trip cost`, `expanded nodes`, `runtime (ms)`, and `Compare All 5 Search Algorithms` drawer/table.
  - **Right Panel — Task Scheduler**:
    - Solver selector (`Backtracking`, `BT + MRV`, `BT + MRV + FC`, `MAC (AC-3)`), optional timeout input (`ms`/`s`), and `Compare All 4 Solvers` toggle.
    - Status banner: `FEASIBLE`, `PROVED INFEASIBLE`, or `TIMEOUT` (visually distinct colors and clear explanation when infeasible).
    - Timetable matrix (`Robots × Slots`):
      - Editable slot durations (e.g. changing Slot 1 from `16` to `15` min).
      - Toggleable robot slot availability.
      - Clicking an assigned task card in a slot plays that task's round-trip animation on the Route Planner grid.
    - **Validation** panel displaying the 4 explicit checks (`OK` / `FAIL`).

## 3. Live Demonstration Sequence Support
The UI MUST cleanly support all 4 live demo steps from Section 4 of the project brief:
1. Load `course_example` and compute routes + feasible schedule.
2. Click any assigned slot task to visualize its round trip on the grid.
3. Edit Slot 1 duration from `16` to `15` and recompute -> displays `PROVED INFEASIBLE` with explanation.
4. Restore Slot 1 to `16`, toggle a grid obstacle or robot availability, and recompute dynamically.
