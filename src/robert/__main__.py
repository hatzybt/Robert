"""CLI entry point for Robert."""

from __future__ import annotations

import argparse
import contextlib
import sys
from pathlib import Path

from robert import __version__


def build_parser() -> argparse.ArgumentParser:
    """Construct the top-level CLI argument parser."""
    parser = argparse.ArgumentParser(
        prog="robert",
        description="Robert — Intelligent Warehouse Robot Management System",
    )
    parser.add_argument("--version", action="version", version=f"robert {__version__}")
    subparsers = parser.add_subparsers(dest="command")

    serve_cmd = subparsers.add_parser("serve", help="Start the FastAPI web simulator")
    serve_cmd.add_argument("--host", default="127.0.0.1")
    serve_cmd.add_argument("--port", type=int, default=8000)

    sim_cmd = subparsers.add_parser("simulate", help="Run CLI simulation on a scenario JSON")
    sim_cmd.add_argument("scenario_path", type=Path)
    sim_cmd.add_argument("--solver", default="bt_mrv_fc")

    exp_cmd = subparsers.add_parser("experiments", help="Run Phase 6 benchmarks")
    exp_cmd.add_argument("--output-dir", type=Path, default=Path("results/generated"))
    exp_cmd.add_argument("--seed", type=int, default=42)

    return parser


def _configure_stdio_utf8() -> None:
    """Ensure stdout/stderr can emit UTF-8 safely on Windows legacy consoles."""
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            with contextlib.suppress(AttributeError, OSError, ValueError):
                reconfigure(encoding="utf-8", errors="replace")


def main(argv: list[str] | None = None) -> int:
    """CLI main entry point."""
    _configure_stdio_utf8()
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command is None:
        parser.print_help()
        return 0
    if args.command == "serve":
        import uvicorn

        from robert.api import create_app

        uvicorn.run(create_app(), host=args.host, port=args.port)
        return 0
    if args.command == "simulate":
        from robert.integration import run_simulation
        from robert.models import CSPSolverType
        from robert.scenario import load_scenario

        scenario = load_scenario(args.scenario_path)
        result = run_simulation(scenario, csp_solver=CSPSolverType(args.solver))
        print(f"Scenario: {result.scenario_name}")
        print("Round Trips (A*):")
        for tid, rt in result.round_trips.items():
            status = f"{rt.round_trip_cost} min" if rt.reachable else "UNREACHABLE"
            print(f"  - Task {tid} -> {rt.pickup_id}: {status}")
            out_path = (
                " -> ".join(f"({r},{c})" for r, c in rt.outward.path)
                if rt.outward.found
                else "NO PATH"
            )
            ret_path = (
                " -> ".join(f"({r},{c})" for r, c in rt.return_leg.path)
                if rt.return_leg.found
                else "NO PATH"
            )
            print(
                f"      outward: moves={rt.outward.moves}, cost={rt.outward.total_cost} min, "
                f"expanded={rt.outward.expanded_nodes}, time={rt.outward.runtime_ms:.3f} ms, "
                f"path={out_path}"
            )
            print(
                f"      return:  moves={rt.return_leg.moves}, cost={rt.return_leg.total_cost} min, "
                f"expanded={rt.return_leg.expanded_nodes}, time={rt.return_leg.runtime_ms:.3f} ms, "
                f"path={ret_path}"
            )
        if result.schedule is not None:
            print(
                f"Schedule Status: {result.schedule.status.value.upper()} "
                f"(solver={result.schedule.solver.value}, "
                f"calls={result.schedule.recursive_calls}, "
                f"backtracks={result.schedule.backtracks})"
            )
            if result.schedule.reason:
                print(f"  Reason: {result.schedule.reason}")
            for a in result.schedule.assignments:
                print(
                    f"  - Task {a.task_id}: {a.robot_id} in Slot {a.slot_id} "
                    f"({a.round_trip_cost} min)"
                )
        print("Validations:")
        for check in result.validations:
            tag = "OK" if check.passed else "FAIL"
            print(f"  [{tag}] {check.label}: {check.detail}")
        return 0
    if args.command == "experiments":
        from robert.experiments import run_experiments

        run_experiments(output_dir=args.output_dir, seed=args.seed)
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
