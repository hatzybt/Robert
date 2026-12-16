"""Deterministic seeded instance generators for Experiment 1 & Experiment 2 — Phase 6."""

from __future__ import annotations

from robert.models import GridMap, Scenario


def generate_search_instance(
    rows: int,
    cols: int,
    obstacle_density: float,
    uniform_cost: bool,
    reachable: bool,
    seed: int,
) -> GridMap:
    """Generate a deterministic grid map for Experiment 1."""
    raise NotImplementedError("Implemented in Phase 6 (see specs/06-experiments-and-report.md).")


def generate_csp_instance(
    num_tasks: int,
    num_robots: int,
    num_slots: int,
    feasible_expected: bool,
    seed: int,
) -> Scenario:
    """Generate a deterministic scheduling Scenario for Experiment 2."""
    raise NotImplementedError("Implemented in Phase 6 (see specs/06-experiments-and-report.md).")
