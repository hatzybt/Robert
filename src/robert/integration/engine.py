"""End-to-end simulation pipeline connecting Module 1 and Module 2 — Phase 4."""

from __future__ import annotations

from robert.models import CSPSolverType, Scenario, SearchAlgorithm, SimulationResult


def run_simulation(
    scenario: Scenario,
    path_algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR,
    csp_solver: CSPSolverType = CSPSolverType.BT_MRV_FC,
    timeout_seconds: float | None = None,
) -> SimulationResult:
    """Compute round trips, solve schedule, and validate all constraints."""
    raise NotImplementedError("Implemented in Phase 4 (see specs/04-integration-and-api.md).")
