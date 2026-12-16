---
name: robert-pr-reviewer
description: >-
  Review a team pull request or phase implementation in Robert against normative
  specs, import guards, type safety, and course grading rubric requirements.
---

# Robert PR Reviewer

Use this skill when reviewing a PR or auditing a completed phase before merging to `main`.

## Review Checklist
1. **Scope & Frozen Contracts**: Did the PR modify `src/robert/models.py` or `src/robert/scenario.py`? If yes, reject unless an explicit spec amendment was approved.
2. **Import Guard**: Run `.venv/bin/python scripts/check_forbidden_imports.py`.
3. **Static Analysis**: Run `.venv/bin/ruff check src tests scripts`, `.venv/bin/ruff format --check src tests scripts`, and `.venv/bin/mypy --strict src tests scripts`.
4. **Tests**: Run `.venv/bin/pytest -m <applicable_phases> -v` and confirm no skipped or weakened assertions.
5. **Spec Alignment**: Check every `REQ-P*-*` requirement in the corresponding `specs/*.md` file.
