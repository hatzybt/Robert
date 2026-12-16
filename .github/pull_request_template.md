## Summary
- Phase / Module:
- Spec requirements addressed (`REQ-P*-*`):

## Verification Checklist
- [ ] `src/robert/models.py` and `src/robert/scenario.py` were NOT modified (unless approved spec change)
- [ ] `.venv/bin/ruff check src tests scripts` passes
- [ ] `.venv/bin/ruff format --check src tests scripts` passes
- [ ] `.venv/bin/mypy --strict src tests scripts` passes
- [ ] `.venv/bin/python scripts/check_forbidden_imports.py` passes
- [ ] `.venv/bin/pytest -m <applicable_phases> -v` passes
