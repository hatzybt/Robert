---
name: robert-phase-executor
description: >-
  Execute a single deferrable Robert phase work package (Phase 2 through Phase 6)
  from its spec and workflow runbook, using TDD and strict verification gates.
---

# Robert Phase Executor

Use this skill when assigned to implement any Phase 2–6 work package in OpenCode or Antigravity.

## Procedure
1. **Read Contracts First**:
   - Read `docs/workflows/phase-<N>-*.md`.
   - Read the corresponding `specs/0<N>-*.md` and `specs/00-master-requirements.md`.
   - Read `src/robert/models.py` to confirm exact types and helper methods.
2. **Branch Hygiene** (when working on a team branch):
   - Create or switch to `feat/phase-<N>-<short-name>` from `main`.
3. **Implement Within Owned Files**:
   - Only edit files listed under "Owned Files" in the phase workflow.
   - Preserve all public function signatures expected by downstream phases and tests.
4. **Expand & Run Tests**:
   - Run `.venv/bin/pytest -m phase<N> -v` and ensure every assertion passes (add edge-case tests for full coverage).
   - Also run `.venv/bin/pytest -m phase1 -v` to ensure zero regression.
5. **Run Full Quality Gates**:
   ```bash
   .venv/bin/ruff format src tests scripts
   .venv/bin/ruff check src tests scripts
   .venv/bin/mypy --strict src tests scripts
   .venv/bin/python scripts/check_forbidden_imports.py
   ```
6. **Update CI Marker Filter** (if merging to `main`):
   - Include `phase<N>` in `.github/workflows/ci.yml` pytest command (e.g., `-m "phase1 or phase2"`).
