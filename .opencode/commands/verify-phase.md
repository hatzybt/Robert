---
description: Run full verification gates for one or more Robert phases
---

Run full verification for Phase $ARGUMENTS:
1. `.venv/bin/ruff check src tests scripts`
2. `.venv/bin/ruff format --check src tests scripts`
3. `.venv/bin/mypy --strict src tests scripts`
4. `.venv/bin/python scripts/check_forbidden_imports.py`
5. `.venv/bin/pytest -m "phase$ARGUMENTS" -v`
Report exact pass/fail status for each gate.
