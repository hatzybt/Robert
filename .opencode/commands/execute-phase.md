---
description: Execute a deferrable Robert phase work package (2, 3, 4, 5, or 6)
---

Execute Phase $ARGUMENTS for the Robert project.

1. Read `docs/workflows/phase-$ARGUMENTS-*.md` and the corresponding specification in `specs/`.
2. Load the `robert-phase-executor` skill.
3. Implement all requirements for Phase $ARGUMENTS$ within its owned files only.
4. Run all quality gates (`ruff`, `mypy --strict`, `scripts/check_forbidden_imports.py`, and `pytest -m "phase1 or phase$ARGUMENTS"`).
5. Summarize what was implemented and the exact command outputs.
