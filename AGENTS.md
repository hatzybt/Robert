# AGENTS.md — Robert Project Instructions

Welcome to **Robert** (Intelligent Warehouse Robot Management System). This file is read by **OpenCode**, **Antigravity (AGY)**, and team contributors.

## 1. Architecture & Source of Truth
- **Normative Specifications**: `specs/00-master-requirements.md` through `specs/06-experiments-and-report.md`. Never guess or contradict a spec.
- **Frozen Phase 1 Contracts**: Existing public signatures in `src/robert/models.py` and `src/robert/scenario.py` are frozen — do NOT alter them or break Phase 1 tests. Additive immutable scenario mutators and custom-scenario helpers in `src/robert/scenario.py` are permitted as specified in `specs/01-domain-models-and-scenarios.md` (`REQ-P1-007`, `REQ-P1-008`).
- **Deferrable Phase Workflows**: `docs/workflows/phase-*.md` define self-contained work packages for Phases 2–7.
- **Deployment**: Hosted on Vercel at https://bobbyplaining.vercel.app via `index.py`; see `docs/DEPLOYMENT.md` for Blob storage, environment variables, and timeout guards.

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
- `scenarios/` — Golden read-only JSON fixtures (`course_example.json`, `infeasible_slot1_15min.json`, additional built-in maps) and `scenarios/custom/` for user-saved custom scenarios
- `src/robert/models.py`, `scenario.py` — Phase 1 frozen domain models & loader (plus additive mutators/custom storage per `REQ-P1-007`, `REQ-P1-008`)
- `src/robert/planning/` — Phase 2: BFS, DFS, UCS, Greedy, A*, round-trip router
- `src/robert/scheduling/` — Phase 3: CSP formulation, BT, BT+MRV, BT+MRV+FC, MAC (AC-3)
- `src/robert/integration/` — Phase 4: End-to-end simulator & 4-check validator
- `src/robert/api/` — Phase 4/7: FastAPI REST server + custom scenario storage (`scenario_store.py` supports local filesystem and Vercel Blob REST)
- `src/robert/web/static/` — Phase 5: Zero-build HTML/CSS/SVG/JS simulator UI
- `src/robert/experiments/` — Phase 6: Seeded benchmarks, CSV/JSON/Markdown & charts
- `index.py`, `vercel.json`, `.python-version`, `.vercelignore` — Vercel Python function entrypoint and deployment config (live demo: https://bobbyplaining.vercel.app)
- `.agents/skills/` — Portable skills (discovered by both OpenCode and Antigravity)
- `.opencode/` — OpenCode agents & `/execute-phase`, `/verify-phase`, `/audit-spec`, `/prepare-pr` commands
- `docs/workflows/` — Deferrable phase runbooks for OpenCode, Antigravity, or teammates
- `docs/DEPLOYMENT.md`, `docs/ARCHITECTURE.md` — Vercel deployment guide (Blob storage, limits, troubleshooting) and architecture/deployment topology
