"""CSP formulation, unary pruning, and binary constraint helpers — Phase 3."""

from __future__ import annotations

from dataclasses import dataclass

from robert.models import AssignmentValue, RoundTripResult, Scenario


@dataclass(frozen=True)
class CSPProblem:
    """Finite-domain CSP representation of a warehouse scheduling instance."""

    variables: tuple[str, ...]
    domains: dict[str, list[AssignmentValue]]
    precedence_before: dict[str, tuple[str, ...]]
    precedence_after: dict[str, tuple[str, ...]]


def build_csp_problem(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
) -> CSPProblem:
    """Construct variables, unary-pruned sorted domains, and binary precedence links."""
    raise NotImplementedError("Implemented in Phase 3 (see specs/03-csp-scheduling.md).")
