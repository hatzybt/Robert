---
name: robert-spec-compliance
description: >-
  Enforce Robert's normative RFC 2119 specifications, frozen Phase 1 contracts,
  and zero-external-solver rules before and after implementing any code change.
---

# Robert Spec Compliance

Use this skill whenever designing, implementing, or reviewing any module in Robert.

## Procedure
1. Read `specs/00-master-requirements.md` and the specific phase spec (`specs/01-*.md` through `specs/06-*.md`).
2. Verify that `src/robert/models.py` and `src/robert/scenario.py` signatures are NOT modified in Phases 2–6.
3. Verify that `src/robert/planning/` and `src/robert/scheduling/` do not import any third-party packages (only Python stdlib + `robert`).
4. Run the automated import guard and static checks:
   ```bash
   .venv/bin/python scripts/check_forbidden_imports.py
   .venv/bin/mypy --strict src tests scripts
   .venv/bin/ruff check src tests scripts
   .venv/bin/ruff format --check src tests scripts
   ```
5. Report any requirement ID (`REQ-P*-*`) that is unmet or partially met.
