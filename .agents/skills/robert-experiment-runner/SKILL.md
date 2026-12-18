---
name: robert-experiment-runner
description: >-
  Run Robert's deterministic Phase 6 benchmarks for Experiment 1 (search) and
  Experiment 2 (CSP), validate outputs, and generate report tables and charts.
---

# Robert Experiment Runner

Use this skill when running or updating Phase 6 experiments and report artifacts.

## Procedure
1. Ensure Phase 2 and Phase 3 pass (with `.venv` activated):
   ```bash
   pytest -m "phase1 or phase2 or phase3" -v
   ```
2. Run the experiment pipeline cleanly (no UI or visualization overhead during search/CSP timing):
   ```bash
   python -m robert experiments --output-dir results/generated
   ```
3. Verify generated files in `results/generated/`:
   - `exp1_search.csv`, `exp1_search.json`, `exp1_summary.md`
   - `exp2_csp.csv`, `exp2_csp.json`, `exp2_summary.md`
   - Charts (`exp1_*.png`/`.svg`, `exp2_*.png`/`.svg`)
4. Cross-check that Experiment 1 includes `10x10`, `20x20`, `50x50` grids, uniform and non-uniform costs, varying obstacle densities, and unreachable cases.
5. Cross-check that Experiment 2 includes both feasible and proved-infeasible instances across `BACKTRACKING`, `BT_MRV`, `BT_MRV_FC`, and `MAC_AC3`, and that `exp2_calls_backtracks.svg` (or `.png`) visually plots **both** recursive calls and backtracks (`REQ-P6-004`).
