"""Frozen domain models and result contracts for Robert (Phase 1)."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any

Coord = tuple[int, int]

# Deterministic 4-connected neighbor deltas: UP, RIGHT, DOWN, LEFT (REQ-P1-002).
NEIGHBOR_DELTAS: tuple[Coord, ...] = ((-1, 0), (0, 1), (1, 0), (0, -1))


class CellType(StrEnum):
    """Warehouse grid cell types."""

    NORMAL = "normal"
    SLOW = "slow"
    OBSTACLE = "obstacle"
    DEPOT = "depot"
    PICKUP = "pickup"


class SearchAlgorithm(StrEnum):
    """Supported Module 1 path planning algorithms."""

    BFS = "bfs"
    DFS = "dfs"
    UCS = "ucs"
    GREEDY = "greedy"
    ASTAR = "astar"


class CSPSolverType(StrEnum):
    """Supported Module 2 CSP scheduling solvers."""

    BACKTRACKING = "backtracking"
    BT_MRV = "bt_mrv"
    BT_MRV_FC = "bt_mrv_fc"
    MAC_AC3 = "mac_ac3"


class ScheduleStatus(StrEnum):
    """Terminal status of a CSP scheduling run."""

    FEASIBLE = "feasible"
    INFEASIBLE = "infeasible"
    TIMEOUT = "timeout"


@dataclass(frozen=True)
class GridMap:
    """2D weighted warehouse grid with a single depot and named pickup locations."""

    rows: int
    cols: int
    cells: tuple[tuple[CellType, ...], ...]
    depot: Coord
    pickups: dict[str, Coord]
    normal_cost: int = 1
    slow_cost: int = 5

    def __post_init__(self) -> None:
        if self.rows <= 0 or self.cols <= 0:
            raise ValueError(f"Grid dimensions must be positive, got {self.rows}x{self.cols}.")
        if self.normal_cost <= 0 or self.slow_cost <= 0:
            raise ValueError(
                f"Movement costs must be positive, got normal={self.normal_cost}, "
                f"slow={self.slow_cost}."
            )
        if len(self.cells) != self.rows:
            raise ValueError(f"Expected {self.rows} rows, got {len(self.cells)}.")
        for r, row in enumerate(self.cells):
            if len(row) != self.cols:
                raise ValueError(f"Row {r} has length {len(row)}, expected {self.cols}.")

        if not self.in_bounds(self.depot):
            raise ValueError(f"Depot coordinate {self.depot} is out of bounds.")
        if not self.is_passable(self.depot):
            raise ValueError(f"Depot coordinate {self.depot} cannot be an obstacle.")

        if not self.pickups:
            raise ValueError("GridMap must define at least one pickup location.")
        for pickup_id, coord in self.pickups.items():
            if not pickup_id:
                raise ValueError("Pickup ID must be non-empty.")
            if not self.in_bounds(coord):
                raise ValueError(f"Pickup '{pickup_id}' at {coord} is out of bounds.")
            if not self.is_passable(coord):
                raise ValueError(f"Pickup '{pickup_id}' at {coord} cannot be an obstacle.")

    def in_bounds(self, coord: Coord) -> bool:
        """Return True if (row, col) lies within the grid."""
        r, c = coord
        return 0 <= r < self.rows and 0 <= c < self.cols

    def cell_type(self, coord: Coord) -> CellType:
        """Return the CellType at coord."""
        if not self.in_bounds(coord):
            raise IndexError(f"Coordinate {coord} is out of bounds.")
        r, c = coord
        return self.cells[r][c]

    def is_passable(self, coord: Coord) -> bool:
        """Return True if coord is in bounds and not an obstacle."""
        return self.in_bounds(coord) and self.cell_type(coord) is not CellType.OBSTACLE

    def entry_cost(self, coord: Coord) -> int:
        """Return the positive cost to enter coord."""
        ctype = self.cell_type(coord)
        if ctype is CellType.OBSTACLE:
            raise ValueError(f"Obstacle cell {coord} has no entry cost.")
        if ctype is CellType.SLOW:
            return self.slow_cost
        return self.normal_cost

    def min_move_cost(self) -> int:
        """Return the minimum positive per-step cost on this grid."""
        return min(self.normal_cost, self.slow_cost)

    def neighbors(self, coord: Coord) -> tuple[Coord, ...]:
        """Return passable 4-connected neighbors in deterministic UP, RIGHT, DOWN, LEFT order."""
        r, c = coord
        result: list[Coord] = []
        for dr, dc in NEIGHBOR_DELTAS:
            nxt = (r + dr, c + dc)
            if self.is_passable(nxt):
                result.append(nxt)
        return tuple(result)


@dataclass(frozen=True)
class TimeSlot:
    """Discrete planning time slot with positive duration in minutes."""

    slot_id: int
    duration: int

    def __post_init__(self) -> None:
        if self.slot_id <= 0:
            raise ValueError(f"slot_id must be positive, got {self.slot_id}.")
        if self.duration <= 0:
            raise ValueError(f"slot duration must be positive, got {self.duration}.")


@dataclass(frozen=True)
class Robot:
    """Warehouse mobile robot and its available slot IDs."""

    robot_id: str
    available_slots: tuple[int, ...]

    def __post_init__(self) -> None:
        if not self.robot_id:
            raise ValueError("robot_id must be non-empty.")


@dataclass(frozen=True)
class Task:
    """Pickup task with optional time-window, precedence, and robot-eligibility constraints."""

    task_id: str
    pickup_id: str
    exact_slot: int | None = None
    deadline_slot: int | None = None
    after_tasks: tuple[str, ...] = ()
    eligible_robots: tuple[str, ...] | None = None

    def __post_init__(self) -> None:
        if not self.task_id:
            raise ValueError("task_id must be non-empty.")
        if not self.pickup_id:
            raise ValueError("pickup_id must be non-empty.")
        if self.exact_slot is not None and self.exact_slot <= 0:
            raise ValueError(f"exact_slot must be positive, got {self.exact_slot}.")
        if self.deadline_slot is not None and self.deadline_slot <= 0:
            raise ValueError(f"deadline_slot must be positive, got {self.deadline_slot}.")


@dataclass(frozen=True)
class Scenario:
    """Complete warehouse planning & scheduling scenario."""

    name: str
    description: str
    grid: GridMap
    slots: tuple[TimeSlot, ...]
    robots: tuple[Robot, ...]
    tasks: tuple[Task, ...]

    def __post_init__(self) -> None:
        if not self.name:
            raise ValueError("Scenario name must be non-empty.")
        if not self.slots:
            raise ValueError("Scenario must define at least one TimeSlot.")
        if not self.robots:
            raise ValueError("Scenario must define at least one Robot.")
        if not self.tasks:
            raise ValueError("Scenario must define at least one Task.")

        slot_ids = [s.slot_id for s in self.slots]
        if len(set(slot_ids)) != len(slot_ids):
            raise ValueError("Duplicate slot_id found in Scenario.slots.")
        valid_slots = set(slot_ids)

        robot_ids = [r.robot_id for r in self.robots]
        if len(set(robot_ids)) != len(robot_ids):
            raise ValueError("Duplicate robot_id found in Scenario.robots.")
        valid_robots = set(robot_ids)

        for robot in self.robots:
            for sid in robot.available_slots:
                if sid not in valid_slots:
                    raise ValueError(f"Robot '{robot.robot_id}' references unknown slot_id {sid}.")

        task_ids = [t.task_id for t in self.tasks]
        if len(set(task_ids)) != len(task_ids):
            raise ValueError("Duplicate task_id found in Scenario.tasks.")
        valid_tasks = set(task_ids)

        for task in self.tasks:
            if task.pickup_id not in self.grid.pickups:
                raise ValueError(
                    f"Task '{task.task_id}' references unknown pickup '{task.pickup_id}'."
                )
            if task.exact_slot is not None and task.exact_slot not in valid_slots:
                raise ValueError(
                    f"Task '{task.task_id}' references unknown exact_slot {task.exact_slot}."
                )
            if task.deadline_slot is not None and task.deadline_slot not in valid_slots:
                raise ValueError(
                    f"Task '{task.task_id}' references unknown deadline_slot {task.deadline_slot}."
                )
            if task.eligible_robots is not None:
                for rid in task.eligible_robots:
                    if rid not in valid_robots:
                        raise ValueError(f"Task '{task.task_id}' references unknown robot '{rid}'.")
            for dep in task.after_tasks:
                if dep not in valid_tasks:
                    raise ValueError(
                        f"Task '{task.task_id}' has after_tasks reference to unknown task '{dep}'."
                    )
                if dep == task.task_id:
                    raise ValueError(f"Task '{task.task_id}' cannot depend on itself.")

        self._validate_precedence_acyclic()

    def _validate_precedence_acyclic(self) -> None:
        """Ensure task precedence constraints form a DAG (no cycles)."""
        deps: dict[str, tuple[str, ...]] = {t.task_id: t.after_tasks for t in self.tasks}
        visiting: set[str] = set()
        visited: set[str] = set()

        def dfs(tid: str) -> None:
            if tid in visited:
                return
            if tid in visiting:
                raise ValueError(f"Cyclic precedence constraint detected involving task '{tid}'.")
            visiting.add(tid)
            for prev_tid in deps[tid]:
                dfs(prev_tid)
            visiting.remove(tid)
            visited.add(tid)

        for tid in deps:
            dfs(tid)

    def slot_map(self) -> dict[int, TimeSlot]:
        """Return a mapping from slot_id to TimeSlot."""
        return {s.slot_id: s for s in self.slots}

    def robot_map(self) -> dict[str, Robot]:
        """Return a mapping from robot_id to Robot."""
        return {r.robot_id: r for r in self.robots}

    def task_map(self) -> dict[str, Task]:
        """Return a mapping from task_id to Task."""
        return {t.task_id: t for t in self.tasks}


@dataclass(frozen=True)
class SearchResult:
    """Result of a single one-way grid path search."""

    algorithm: SearchAlgorithm
    start: Coord
    goal: Coord
    found: bool
    path: tuple[Coord, ...]
    moves: int
    total_cost: int
    expanded_nodes: int
    runtime_ms: float

    def to_dict(self) -> dict[str, Any]:
        """Convert to a JSON-serializable dictionary."""
        return {
            "algorithm": self.algorithm.value,
            "start": list(self.start),
            "goal": list(self.goal),
            "found": self.found,
            "path": [list(c) for c in self.path],
            "moves": self.moves,
            "total_cost": self.total_cost,
            "expanded_nodes": self.expanded_nodes,
            "runtime_ms": self.runtime_ms,
        }


@dataclass(frozen=True)
class RoundTripResult:
    """Outward + return path planning result for a task."""

    task_id: str
    pickup_id: str
    algorithm: SearchAlgorithm
    outward: SearchResult
    return_leg: SearchResult
    reachable: bool
    round_trip_cost: int

    def to_dict(self) -> dict[str, Any]:
        """Convert to a JSON-serializable dictionary."""
        return {
            "task_id": self.task_id,
            "pickup_id": self.pickup_id,
            "algorithm": self.algorithm.value,
            "outward": self.outward.to_dict(),
            "return_leg": self.return_leg.to_dict(),
            "reachable": self.reachable,
            "round_trip_cost": self.round_trip_cost,
        }


@dataclass(frozen=True, order=True)
class AssignmentValue:
    """A candidate (robot_id, slot_id) value in a task's CSP domain."""

    slot_id: int
    robot_id: str

    def to_dict(self) -> dict[str, Any]:
        """Convert to a JSON-serializable dictionary."""
        return {"robot_id": self.robot_id, "slot_id": self.slot_id}


@dataclass(frozen=True)
class TaskAssignment:
    """Concrete assignment of a task to a robot and time slot."""

    task_id: str
    robot_id: str
    slot_id: int
    round_trip_cost: int

    def to_dict(self) -> dict[str, Any]:
        """Convert to a JSON-serializable dictionary."""
        return {
            "task_id": self.task_id,
            "robot_id": self.robot_id,
            "slot_id": self.slot_id,
            "round_trip_cost": self.round_trip_cost,
        }


@dataclass(frozen=True)
class ScheduleResult:
    """Result of running a Module 2 CSP scheduling solver."""

    solver: CSPSolverType
    status: ScheduleStatus
    assignments: tuple[TaskAssignment, ...]
    recursive_calls: int
    backtracks: int
    runtime_ms: float
    reason: str = ""

    def to_dict(self) -> dict[str, Any]:
        """Convert to a JSON-serializable dictionary."""
        return {
            "solver": self.solver.value,
            "status": self.status.value,
            "assignments": [a.to_dict() for a in self.assignments],
            "recursive_calls": self.recursive_calls,
            "backtracks": self.backtracks,
            "runtime_ms": self.runtime_ms,
            "reason": self.reason,
        }


@dataclass(frozen=True)
class ValidationCheck:
    """Single named validation check displayed in the simulator UI."""

    key: str
    label: str
    passed: bool
    detail: str = ""

    def to_dict(self) -> dict[str, Any]:
        """Convert to a JSON-serializable dictionary."""
        return {
            "key": self.key,
            "label": self.label,
            "passed": self.passed,
            "detail": self.detail,
        }


@dataclass(frozen=True)
class SimulationResult:
    """Complete integrated output from path planning, CSP scheduling, and validation."""

    scenario_name: str
    round_trips: dict[str, RoundTripResult] = field(default_factory=dict)
    schedule: ScheduleResult | None = None
    validations: tuple[ValidationCheck, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        """Convert to a JSON-serializable dictionary."""
        return {
            "scenario_name": self.scenario_name,
            "round_trips": {k: v.to_dict() for k, v in self.round_trips.items()},
            "schedule": self.schedule.to_dict() if self.schedule is not None else None,
            "validations": [v.to_dict() for v in self.validations],
        }
