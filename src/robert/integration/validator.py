"""Schedule validation checks matching Figure 1 — Phase 4."""

from __future__ import annotations

from robert.models import RoundTripResult, Scenario, ScheduleResult, ValidationCheck


def validate_schedule(
    scenario: Scenario,
    round_trips: dict[str, RoundTripResult],
    schedule: ScheduleResult,
) -> tuple[ValidationCheck, ...]:
    """Return the 4 explicit validation checks for a SimulationResult."""
    raise NotImplementedError("Implemented in Phase 4 (see specs/04-integration-and-api.md).")
