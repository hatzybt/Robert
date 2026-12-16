"""CSP solvers (Backtracking, BT+MRV, BT+MRV+FC, MAC+AC3) — Phase 3."""

from __future__ import annotations

from robert.models import CSPSolverType, RoundTripResult, Scenario, ScheduleResult


def solve_schedule(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
    solver: CSPSolverType = CSPSolverType.BT_MRV_FC,
    timeout_seconds: float | None = None,
) -> ScheduleResult:
    """Solve the task scheduling CSP with the selected solver and optional timeout."""
    raise NotImplementedError("Implemented in Phase 3 (see specs/03-csp-scheduling.md).")
