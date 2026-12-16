# AGENTS.md — Robert Project Instructions

Welcome to **Robert** (Intelligent Warehouse Robot Management System). This file is read by **OpenCode**, **Antigravity (AGY)**, and team contributors.

## 1. Architecture & Source of Truth
- **Normative Specifications**: `specs/00-master-requirements.md` through `specs/06-experiments-and-report.md`. Never guess or contradict a spec.
- **Frozen Phase 1 Contracts**: `src/robert/models.py` and `src/robert/scenario.py` are frozen. Do NOT alter their public signatures or break Phase 1 tests when implementing Phases 2–6.
- **Deferrable Phase Workflows**: `docs/workflows/phase-*.md` define self-contained work packages for Phases 2–6.

## 2. Non-Negotiable Rules
1. **No External Search or CSP Libraries**: `src/robert/planning/` and `src/robert/scheduling/` MUST ONLY import Python stdlib modules and `robert.*`. Enforced by `python scripts/check_forbidden_imports.py`.
2. **No Hard-Coded Maps, Routes, or Schedules**: Derive everything from `Scenario` / `GridMap` inputs.
3. **Deterministic Execution**: Follow exact tie-breaking orders in `specs/02-path-planning.md` and `specs/03-csp-scheduling.md`.
4. **Strict Quality Gates**: With `.venv` activated (`.\.venv\Scripts\Activate.ps1` on Windows PowerShell or `source .venv/bin/activate` on Linux/macOS), every change MUST pass:
   - `ruff check src tests scripts`
   - `ruff format --check src tests scripts`
   - `mypy --strict src tests scripts`
   - `python scripts/check_forbidden_imports.py`
   - `pytest -m <completed_phases>`

## 3. Repository Map
- `specs/` — Normative RFC 2119 specifications
- `scenarios/` — Golden JSON fixtures (`course_example.json`, `infeasible_slot1_15min.json`)
- `src/robert/models.py`, `scenario.py` — Phase 1 frozen domain models & loader
- `src/robert/planning/` — Phase 2: BFS, DFS, UCS, Greedy, A*, round-trip router
- `src/robert/scheduling/` — Phase 3: CSP formulation, BT, BT+MRV, BT+MRV+FC, MAC (AC-3)
- `src/robert/integration/` — Phase 4: End-to-end simulator & 4-check validator
- `src/robert/api/` — Phase 4: FastAPI REST server
- `src/robert/web/static/` — Phase 5: Zero-build HTML/CSS/SVG/JS simulator UI
- `src/robert/experiments/` — Phase 6: Seeded benchmarks, CSV/JSON/Markdown & charts
- `.agents/skills/` — Portable skills (discovered by both OpenCode and Antigravity)
- `.opencode/` — OpenCode agents & `/execute-phase`, `/verify-phase`, `/audit-spec`, `/prepare-pr` commands
- `docs/workflows/` — Deferrable phase runbooks for OpenCode, Antigravity, or teammates
