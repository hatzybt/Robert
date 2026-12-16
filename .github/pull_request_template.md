## Summary
- Phase / Module:
- Spec requirements addressed (`REQ-P*-*`):

## Verification Checklist
- [ ] `src/robert/models.py` and `src/robert/scenario.py` were NOT modified (unless approved spec change)
- [ ] `ruff check src tests scripts` passes
- [ ] `ruff format --check src tests scripts` passes
- [ ] `mypy --strict src tests scripts` passes
- [ ] `python scripts/check_forbidden_imports.py` passes
- [ ] `pytest -m <applicable_phases> -v` passes
