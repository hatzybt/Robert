"""Benchmark runner for Experiment 1 (Search) and Experiment 2 (CSP) — Phase 6."""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

from robert.experiments.generator import generate_csp_instance, generate_search_instance
from robert.experiments.report import write_markdown_summary
from robert.models import CSPSolverType, Scenario, SearchAlgorithm
from robert.planning import compute_all_round_trips, find_path
from robert.scenario import DEFAULT_SCENARIOS_DIR, load_scenario
from robert.scheduling import solve_schedule


def _write_csv(path: Path, fieldnames: list[str], rows: list[dict[str, Any]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def run_experiments(output_dir: Path, seed: int = 42) -> None:
    """Execute Experiment 1 and Experiment 2 benchmarks and write all outputs."""
    output_dir.mkdir(parents=True, exist_ok=True)

    # Experiment 1: General Search across 10x10, 20x20, 50x50
    exp1_configs: list[tuple[int, bool, float, bool]] = [
        (10, True, 0.15, True),
        (10, False, 0.15, True),
        (10, False, 0.30, True),
        (10, False, 0.20, False),
        (20, True, 0.15, True),
        (20, False, 0.15, True),
        (20, False, 0.30, True),
        (20, False, 0.20, False),
        (50, True, 0.15, True),
        (50, False, 0.15, True),
        (50, False, 0.30, True),
        (50, False, 0.20, False),
    ]

    exp1_rows: list[dict[str, Any]] = []
    for idx, (size, uniform_cost, density, reachable) in enumerate(exp1_configs):
        grid = generate_search_instance(
            rows=size,
            cols=size,
            obstacle_density=density,
            uniform_cost=uniform_cost,
            reachable=reachable,
            seed=seed + idx,
        )
        cost_mode = "uniform" if uniform_cost else "non_uniform"
        reach_tag = "reach" if reachable else "unreach"
        instance_id = f"grid_{size}x{size}_{cost_mode}_d{int(density * 100)}_{reach_tag}"
        goal = grid.pickups["P"]
        for algo in SearchAlgorithm:
            res = find_path(grid, grid.depot, goal, algo)
            exp1_rows.append(
                {
                    "instance_id": instance_id,
                    "grid_size": f"{size}x{size}",
                    "cost_mode": cost_mode,
                    "obstacle_density": density,
                    "reachable_expected": reachable,
                    "algorithm": algo.value,
                    "path_found": res.found,
                    "moves": res.moves,
                    "cost": res.total_cost,
                    "expanded_nodes": res.expanded_nodes,
                    "runtime_ms": round(res.runtime_ms, 4),
                }
            )

    # Experiment 2: CSP Solving (golden + seeded feasible/infeasible scaling)
    csp_scenarios: list[tuple[str, Scenario]] = []
    course_path = DEFAULT_SCENARIOS_DIR / "course_example.json"
    infeasible_path = DEFAULT_SCENARIOS_DIR / "infeasible_slot1_15min.json"
    if course_path.exists():
        csp_scenarios.append(("feasible", load_scenario(course_path)))
    if infeasible_path.exists():
        csp_scenarios.append(("infeasible", load_scenario(infeasible_path)))

    csp_configs: list[tuple[int, int, int, bool]] = [
        (6, 2, 4, True),
        (8, 3, 4, True),
        (12, 4, 5, True),
        (5, 2, 3, False),
        (8, 3, 3, False),
        (10, 3, 4, False),
    ]
    for idx, (n_tasks, n_robots, n_slots, feas) in enumerate(csp_configs):
        scenario = generate_csp_instance(
            num_tasks=n_tasks,
            num_robots=n_robots,
            num_slots=n_slots,
            feasible_expected=feas,
            seed=seed + 100 + idx,
        )
        csp_scenarios.append(("feasible" if feas else "infeasible", scenario))

    exp2_rows: list[dict[str, Any]] = []
    for expected_status, scenario in csp_scenarios:
        round_trips = compute_all_round_trips(scenario, algorithm=SearchAlgorithm.ASTAR)
        for solver in CSPSolverType:
            csp_res = solve_schedule(scenario, round_trips, solver=solver, timeout_seconds=2.0)
            exp2_rows.append(
                {
                    "instance_id": scenario.name,
                    "num_tasks": len(scenario.tasks),
                    "num_robots": len(scenario.robots),
                    "num_slots": len(scenario.slots),
                    "expected_status": expected_status,
                    "method": solver.value,
                    "status": csp_res.status.value,
                    "recursive_calls": csp_res.recursive_calls,
                    "backtracks": csp_res.backtracks,
                    "runtime_ms": round(csp_res.runtime_ms, 4),
                }
            )

    exp1_fields = [
        "instance_id",
        "grid_size",
        "cost_mode",
        "obstacle_density",
        "reachable_expected",
        "algorithm",
        "path_found",
        "moves",
        "cost",
        "expanded_nodes",
        "runtime_ms",
    ]
    exp2_fields = [
        "instance_id",
        "num_tasks",
        "num_robots",
        "num_slots",
        "expected_status",
        "method",
        "status",
        "recursive_calls",
        "backtracks",
        "runtime_ms",
    ]

    _write_csv(output_dir / "exp1_search.csv", exp1_fields, exp1_rows)
    (output_dir / "exp1_search.json").write_text(
        json.dumps(exp1_rows, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    _write_csv(output_dir / "exp2_csp.csv", exp2_fields, exp2_rows)
    (output_dir / "exp2_csp.json").write_text(
        json.dumps(exp2_rows, indent=2) + "\n", encoding="utf-8", newline="\n"
    )

    write_markdown_summary(exp1_rows, exp2_rows, output_dir)
