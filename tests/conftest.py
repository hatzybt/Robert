"""Shared pytest fixtures for Robert phase suites."""

from __future__ import annotations

from pathlib import Path

import pytest

from robert.models import Scenario
from robert.scenario import DEFAULT_SCENARIOS_DIR, load_scenario


@pytest.fixture
def repo_root() -> Path:
    """Return the repository root path."""
    return Path(__file__).resolve().parent.parent


@pytest.fixture
def scenarios_dir() -> Path:
    """Return the built-in scenarios directory."""
    return DEFAULT_SCENARIOS_DIR


@pytest.fixture
def course_example_scenario(scenarios_dir: Path) -> Scenario:
    """Load the golden 5x5 course example scenario."""
    return load_scenario(scenarios_dir / "course_example.json")


@pytest.fixture
def infeasible_slot1_scenario(scenarios_dir: Path) -> Scenario:
    """Load the Slot 1 = 15 min infeasible variant of the course example."""
    return load_scenario(scenarios_dir / "infeasible_slot1_15min.json")
