# Spec 01 — Domain Models & Scenario Contracts (Phase 1)

## 1. Purpose
This specification defines the frozen domain types in `src/robert/models.py` and the JSON loader/serializer/mutators in `src/robert/scenario.py`. All downstream phases (Phases 2–6) MUST use these exact types and invariants.

## 2. Coordinate & Grid Semantics
- **REQ-P1-001 (Coordinate System)**: `Coord = tuple[int, int]` represents `(row, col)` with `(0, 0)` at the top-left corner (`0 <= row < rows`, `0 <= col < cols`).
- **REQ-P1-002 (Movement & Neighbor Order)**: Robots move 1 cell at a time horizontally or vertically (4-connected). `GridMap.neighbors(coord)` MUST yield passable neighbors in exact deterministic order: `UP (-1, 0)`, `RIGHT (0, +1)`, `DOWN (+1, 0)`, `LEFT (0, -1)`.
- **REQ-P1-003 (Cell Types & Entry Costs)**:
  - `CellType.NORMAL ("normal")`: Passable, entry cost = `grid.normal_cost` (default `1`).
  - `CellType.SLOW ("slow")`: Passable, entry cost = `grid.slow_cost` (default `5`).
  - `CellType.OBSTACLE ("obstacle")`: Impassable.
  - `CellType.DEPOT ("depot")`: Passable, entry cost = `grid.normal_cost` (`1`). Starting at depot incurs `0` initial cost.
  - `CellType.PICKUP ("pickup")`: Passable, entry cost = `grid.normal_cost` (`1`). A robot MAY pass through other pickup cells on its way to a target (e.g., A* passes through `B` on the way to `A` in Figure 2).
- **REQ-P1-004 (Positive Costs)**: `normal_cost` and `slow_cost` MUST be strictly positive integers (`>= 1`).

## 3. Domain Models (`src/robert/models.py`)
All domain and result models MUST be frozen dataclasses (`@dataclass(frozen=True)`) using only Python standard library types.

- `GridMap`: `rows: int`, `cols: int`, `cells: tuple[tuple[CellType, ...], ...]`, `depot: Coord`, `pickups: dict[str, Coord]`, `normal_cost: int = 1`, `slow_cost: int = 5`.
  - Validates `rows > 0`, `cols > 0`, `len(cells) == rows`, every row has `len(row) == cols`, `depot` is in bounds and passable, every pickup coordinate is in bounds and passable, and `normal_cost >= 1`, `slow_cost >= 1`.
- `TimeSlot`: `slot_id: int`, `duration: int` (`slot_id >= 1`, `duration >= 1`).
- `Robot`: `robot_id: str`, `available_slots: tuple[int, ...]` (non-empty `robot_id`).
- `Task`: `task_id: str`, `pickup_id: str`, `exact_slot: int | None = None`, `deadline_slot: int | None = None`, `after_tasks: tuple[str, ...] = ()`, `eligible_robots: tuple[str, ...] | None = None`.
- `Scenario`: `name: str`, `description: str`, `grid: GridMap`, `slots: tuple[TimeSlot, ...]`, `robots: tuple[Robot, ...]`, `tasks: tuple[Task, ...]`.
  - Validates unique `slot_id`, `robot_id`, `task_id`; every `task.pickup_id` exists in `grid.pickups`; all referenced slot IDs exist in `slots`; all `eligible_robots` exist in `robots`; all `after_tasks` exist in `tasks` and form a DAG (no self-loops or cycles).

## 4. Golden Reference: 5×5 Course Example (`scenarios/course_example.json`)
- **Grid**: `5` rows × `5` cols.
  - Depot `S`: `(0, 0)`
  - Pickups: `A: (0, 4)`, `B: (2, 4)`, `C: (4, 0)`, `D: (4, 4)`
  - Slow cells (`5` min): `(0, 2)`, `(0, 3)`
  - Obstacles: `(1, 1)`, `(1, 2)`, `(1, 3)`, `(3, 1)`, `(3, 2)`, `(3, 3)`
  - All other cells: `NORMAL` (`1` min)
- **Slots**: `1 -> 16 min`, `2 -> 12 min`, `3 -> 16 min`
- **Robots**: `R1` (slots `1, 2, 3`), `R2` (slots `1, 2, 3`)
- **Tasks**:
  - `A`: pickup `A`, `exact_slot=1`
  - `B`: pickup `B`, `after_tasks=("A",)`
  - `C`: pickup `C`, `eligible_robots=("R2",)`
  - `D`: pickup `D`, `deadline_slot=2`
- **Golden Search & Round-Trip Truth Table**:
  - `A`: BFS = `4` moves / `12` min; A* = `8` moves / `8` min outward, `8` min return, `16` min round trip.
  - `B`: A* = `6` moves / `6` min outward, `6` min return, `12` min round trip.
  - `C`: A* = `4` moves / `4` min outward, `4` min return, `8` min round trip.
  - `D`: A* = `8` moves / `8` min outward, `8` min return, `16` min round trip.

## 5. Scenario Loader & Mutators (`src/robert/scenario.py`)
- **REQ-P1-005 (JSON Round-Trip)**: `scenario_to_dict` and `scenario_from_dict` MUST round-trip any valid `Scenario` without data loss.
- **REQ-P1-006 (Immutable Mutations)**: `with_slot_duration`, `with_cell_type`, and `with_robot_availability` MUST return a new validated `Scenario` without mutating the input `Scenario`.
