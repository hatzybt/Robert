---
description: Run all pre-PR checks and summarize changes for team review
---

Load `robert-pr-reviewer` and run all checks (`ruff`, `mypy --strict`, `scripts/check_forbidden_imports.py`, `pytest`), then `git status` and `git diff --stat` to prepare a clean PR summary.
