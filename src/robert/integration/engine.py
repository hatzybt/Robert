"""End-to-end simulation pipeline connecting Module 1 and Module 2 — Phase 4."""

from __future__ import annotations

from robert.integration.validator import validate_schedule
from robert.models import CSPSolverType, Scenario, SearchAlgorithm, SimulationResult
from robert.planning import compute_all_round_trips
from robert.scheduling import CSPProblem, build_csp_problem, compute_feasible_slots, solve_schedule


def run_simulation(
    scenario: Scenario,
    path_algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR,
    csp_solver: CSPSolverType = CSPSolverType.BT_MRV_FC,
    timeout_seconds: float | None = None,
    *,
    problem: CSPProblem | None = None,
) -> SimulationResult:
    """Compute round trips, solve schedule, and validate all constraints."""
    round_trips = compute_all_round_trips(scenario, algorithm=path_algorithm)
    schedule = solve_schedule(
        scenario,
        round_trips,
        solver=csp_solver,
        timeout_seconds=timeout_seconds,
        problem=problem,
    )
    validations = validate_schedule(scenario, round_trips, schedule)
    return SimulationResult(
        scenario_name=scenario.name,
        round_trips=round_trips,
        schedule=schedule,
        validations=validations,
    )


def run_simulation_with_feasible_slots(
    scenario: Scenario,
    path_algorithm: SearchAlgorithm = SearchAlgorithm.ASTAR,
    csp_solver: CSPSolverType = CSPSolverType.BT_MRV_FC,
    timeout_seconds: float | None = None,
) -> tuple[SimulationResult, dict[str, tuple[int, ...]]]:
    """Run simulation and compute feasible slots sharing a single CSPProblem build."""
    round_trips = compute_all_round_trips(scenario, algorithm=path_algorithm)
    problem = build_csp_problem(scenario, round_trips)
    schedule = solve_schedule(
        scenario,
        round_trips,
        solver=csp_solver,
        timeout_seconds=timeout_seconds,
        problem=problem,
    )
    validations = validate_schedule(scenario, round_trips, schedule)
    result = SimulationResult(
        scenario_name=scenario.name,
        round_trips=round_trips,
        schedule=schedule,
        validations=validations,
    )
    feasible_slots = compute_feasible_slots(scenario, round_trips, problem=problem)
    return result, feasible_slots
