# Spec 05 — Zero-Build Web Simulator UI (Phase 5)

## 1. Purpose
Provide an interactive, zero-build browser simulator under `src/robert/web/static/` (`index.html`, `styles.css`, `app.js`) served directly by FastAPI, matching the layout and live demonstration workflow in Figure 1 and *Integration — How the Product Works (Live demonstration sequence)* of `docs/reference/Chapter 3 Project.docx`.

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
- **REQ-P5-003 (Interactive Map, Cost, Depot & Pickup Editor)**:
  - Provide controls to resize the warehouse grid (`rows × cols`, e.g. `2..30`) safely without breaking depot or pickup coordinates (clamping/repositioning anchors or surfacing a clear validation error).
  - Provide editable movement-cost inputs (`normal_cost`, `slow_cost`, positive integers) that trigger immediate recalculation.
  - Provide direct drag-and-drop manipulation on the floor plan (with full keyboard grab/move/drop accessibility): dragging Depot `S` and pickups directly between cells, clicking or click-and-dragging empty cells to paint terrain, dragging a `+ Pickup` palette chip onto any free cell to auto-create a pickup, and revealing a contextual pickup delete dropzone while dragging an existing pickup.
  - Provide draggable `Probe start` and `Probe goal` palette chips (plus an inline custom `(start, goal)` probe bar with `Start = Goal` and `Exit probe`) wired to `POST /api/plan` so arbitrary coordinate pairs — including `start == goal` — can be tested in the UI.
- **REQ-P5-004 (Full Robot, Slot & Task CRUD + Assigned-Slot Availability Toggle)**:
  - Support adding and deleting robots (guarding against removing the last robot or an exclusively required robot with clear inline error feedback).
  - Every `(robot, slot)` cell in the timetable MUST expose a dedicated availability toggle **even when a task is currently assigned to that cell** (separate from clicking the task card to animate its round trip), so Live Demo Step 4 works on busy slots (e.g. Slots 1 & 2).
  - Support adding and deleting time slots, and editing slot durations with immediate debounced `input` + `change` recomputation.
  - Support adding, deleting, and editing tasks: `task_id`, `pickup_id`, `exact_slot`, `deadline_slot`, `after_tasks` (execution precedence with cycle validation), and `eligible_robots` (selecting which/how many robots are eligible while enforcing single-robot-once assignment).
- **REQ-P5-005 (Immediate Live Recomputation, Visible Errors & Server-Side Persistence)**:
  - Every map, cost, depot, pickup, robot, slot, or task edit MUST trigger immediate (debounced for numeric/text inputs) recomputation with zero page reload required.
  - Validation or API errors (`400`/`403`/`409`/`422`/network) MUST render in a visible inline error banner (never silent `console.error`-only failure).
  - Provide **Save**, **Save As**, and **Delete** custom scenario controls wired to `POST/PUT/DELETE /api/scenarios/{name}` that refresh the scenario selector immediately without reloading (built-in golden scenarios display a read-only indicator and guide the user to `Save As`), plus **Import JSON** and **Export JSON** buttons.
- **REQ-P5-006 (Worked-Demo Table, Route Details, Algorithm Transparency, Timeout & Animation UX)**:
  - Render a **Tasks & Round-Trip Summary** table (matching the Worked Demonstration table in the brief) showing every task's constraints (`exact_slot`, `deadline_slot`, `after_tasks`, `eligible_robots`), `Outward`, `Return`, `Round trip`, and `Feasible slots` — remaining visible even when the schedule status is `PROVED INFEASIBLE`.
  - Display explicit outward and return route coordinate sequences plus return-leg metrics (`moves`, `cost`, `expanded`, `runtime`) in the Route Planner panel.
  - When the Route Planner algorithm is switched away from `A*`, explicitly indicate that the CSP scheduler uses `A*` round trips OR provide a toggle (`Use selected algorithm for scheduling`) so left and right panels never silently disagree.
  - Timeout input MUST support millisecond / sub-second precision (`ms` or `step="any"` seconds) so `TIMEOUT` vs. `PROVED INFEASIBLE` can be demonstrated interactively.
  - Round-trip animation MUST show an active slot/robot/task badge (e.g. `Slot 1 · R1 · Task A`) during single-task and Demo Step 2 tour playback.

## 3. Live Demonstration Sequence Support
The UI MUST cleanly support all 4 live demo steps from *Integration — How the Product Works (Live demonstration sequence)* of `docs/reference/Chapter 3 Project.docx`:
1. Load `course_example` and compute routes + feasible schedule.
2. Click any assigned slot task to visualize its round trip on the grid.
3. Edit Slot 1 duration from `16` to `15` and recompute -> displays `PROVED INFEASIBLE` with explanation.
4. Restore Slot 1 to `16`, toggle a grid obstacle or robot availability, and recompute dynamically.
