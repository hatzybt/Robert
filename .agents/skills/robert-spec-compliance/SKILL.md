---
name: robert-spec-compliance
description: >-
  Enforce Robert's normative RFC 2119 specifications, frozen Phase 1 contracts,
  and zero-external-solver rules before and after implementing any code change.
---

# Robert Spec Compliance

Use this skill whenever designing, implementing, or reviewing any module in Robert.

## Procedure
1. Read `specs/00-master-requirements.md`, the relevant phase specs (`specs/01-*.md` through `specs/06-*.md`), and verify traceability against `docs/reference/Chapter 3 Project.docx` (no unverified section-number citations; all live-demo and scenario-editing capabilities covered).
2. Verify Phase 1 contract compliance: existing public signatures in `src/robert/models.py` and `src/robert/scenario.py` MUST NOT be altered or broken; additive immutable scenario mutators and custom-scenario helpers in `src/robert/scenario.py` are allowed only as defined in `specs/01-domain-models-and-scenarios.md` (`REQ-P1-007`, `REQ-P1-008`).
3. Verify that `src/robert/planning/` and `src/robert/scheduling/` do not import any third-party packages (only Python stdlib + `robert`).
4. Verify key cross-module compliance invariants:
   - Golden scenario immutability: `scenarios/course_example.json` and `scenarios/infeasible_slot1_15min.json` are protected from API overwrite/delete (`403`); custom scenarios live under `scenarios/custom/` (`REQ-P1-008`, `REQ-P4-003`).
   - Actionable infeasibility diagnostics (`REQ-P3-008`) and feasible-slot introspection (`REQ-P3-009`).
   - Web UI live recomputation, visible error banners, assigned-slot robot availability toggle, and full Map/Cost/Depot/Pickup/Robot/Slot/Task CRUD (`REQ-P5-003`..`REQ-P5-006`).
   - Experiment 2 `exp2_calls_backtracks.svg` plots both recursive calls and backtracks (`REQ-P6-004`).
5. Run the automated import guard and static checks (with `.venv` activated):
   ```bash
   python scripts/check_forbidden_imports.py
   mypy --strict src tests scripts
   ruff check src tests scripts
   ruff format --check src tests scripts
   ```
6. Report any requirement ID (`REQ-P*-*`) that is unmet or partially met.
