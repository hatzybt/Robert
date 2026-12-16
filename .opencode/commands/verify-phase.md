---
description: Run full verification gates for one or more Robert phases
---

Run full verification for Phase $ARGUMENTS (with `.venv` activated):
1. `ruff check src tests scripts`
2. `ruff format --check src tests scripts`
3. `mypy --strict src tests scripts`
4. `python scripts/check_forbidden_imports.py`
5. `pytest -m "phase$ARGUMENTS" -v`
Report exact pass/fail status for each gate.
