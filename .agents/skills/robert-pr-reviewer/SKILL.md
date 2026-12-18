---
name: robert-pr-reviewer
description: >-
  Review a team pull request or phase implementation in Robert against normative
  specs, import guards, type safety, and course grading rubric requirements.
---

# Robert PR Reviewer

Use this skill when reviewing a PR or auditing a completed phase before merging to `main`.

## Review Checklist
1. **Scope & Frozen Contracts**: Reject any breaking change to existing public signatures in `src/robert/models.py` or `src/robert/scenario.py`, or any regression in Phase 1 tests. Additive immutable mutators and custom-scenario helpers in `src/robert/scenario.py` are allowed when matching `specs/01-domain-models-and-scenarios.md` (`REQ-P1-007`, `REQ-P1-008`).
2. **Import Guard**: Run `python scripts/check_forbidden_imports.py` (with `.venv` activated).
3. **Static Analysis**: Run `ruff check src tests scripts`, `ruff format --check src tests scripts`, and `mypy --strict src tests scripts`.
4. **Tests**: Run `pytest -m <applicable_phases> -v` and confirm no skipped or weakened assertions.
5. **Spec Alignment**: Check every `REQ-P*-*` requirement in the corresponding `specs/*.md` file, including:
   - Golden-fixture API protection (`403` on overwrite/delete) and `scenarios/custom/` isolation (`REQ-P4-003`).
   - UI immediate live recomputation, visible error banners, assigned-slot robot availability toggle, and full Map/Cost/Depot/Pickup/Robot/Slot/Task editing (`REQ-P5-003`..`REQ-P5-006`).
   - Experiment 2 `exp2_calls_backtracks.svg` plotting both calls and backtracks (`REQ-P6-004`).
