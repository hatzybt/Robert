"""Module 2 — Finite-Domain CSP Task Scheduling (Phase 3)."""

from robert.scheduling.csp import CSPProblem, build_csp_problem, compute_feasible_slots
from robert.scheduling.solvers import solve_schedule

__all__ = [
    "CSPProblem",
    "build_csp_problem",
    "compute_feasible_slots",
    "solve_schedule",
]
