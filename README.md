# Robert — Intelligent Warehouse Robot Management System

**Robert** is a cross-platform Python simulator (Windows 11, Linux, macOS) for warehouse robot path planning (Module 1: BFS, DFS, UCS, Greedy Best-First, A*) and finite-domain CSP task scheduling (Module 2: Backtracking, BT+MRV, BT+MRV+FC, MAC+AC-3), integrated with a zero-build FastAPI web dashboard and reproducible experimental benchmarking pipeline (Phases 1–7 implemented).

**Live demo:** https://bobbyplaining.vercel.app

## Quickstart

### Windows 11 (PowerShell)

**Prerequisite**: Python 3.11+ (from [python.org](https://www.python.org/downloads/) or `winget install Python.Python.3.12`). Prefer `py -3` rather than `python3` to avoid the Windows Store alias.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev]"
pytest -v
```

> **PowerShell note**: If script activation is blocked by Windows execution policy, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once. Alternatively, run tools directly without activating (e.g., `.\.venv\Scripts\python.exe -m pytest -v`) or use `.\.venv\Scripts\activate.bat` in Command Prompt.

### Linux / macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
pytest -v
```

## Running Robert (CLI & Web Simulator)

With `.venv` activated:

```bash
# Start the FastAPI web simulator at http://127.0.0.1:8000
robert serve
# (or: python -m robert serve)

# Run a CLI simulation on a scenario JSON
robert simulate scenarios/course_example.json

# Run Phase 6 deterministic benchmarks & generate tables/SVG charts
robert experiments --output-dir results/generated
```

## Deploying to Vercel

**Live deployment:** https://bobbyplaining.vercel.app (project `hatzybt/bobbyplaining`, private Blob store `robert-scenarios`).

The repository includes Vercel configuration: `index.py` (FastAPI entrypoint), `vercel.json`, `.python-version`, `.vercelignore`, and `[tool.vercel]` in `pyproject.toml`.

```bash
npx vercel@latest login
npx vercel@latest           # first deploy creates/links the project
npx vercel@latest --prod    # redeploy to production
```

To persist user-created scenarios across function instances, connect a private Vercel Blob store (adds `BLOB_READ_WRITE_TOKEN`):

```bash
npx vercel@latest link
npx vercel@latest blob create-store robert-scenarios --access private --yes
npx vercel@latest --prod
```

Without Blob, custom scenarios fall back to ephemeral `/tmp` storage. On Vercel, `timeout_seconds` is capped at `45` seconds (and defaults to `45` when omitted) to stay within the `60` second function `maxDuration`. The production branch `main` auto-deploys through the Git integration once changes are merged. See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for environment variables, limits, and troubleshooting.

## Windows 11 Compatibility Notes

- **Localhost binding**: `robert serve` binds to `127.0.0.1:8000` by default, avoiding Windows Defender Firewall prompts.
- **Line endings**: `.gitattributes` enforces LF line endings automatically across Git checkouts so `ruff format --check` and benchmark outputs stay deterministic on Windows.
- **Console encoding**: The CLI automatically configures UTF-8 stdio for Windows Terminal, PowerShell, and Command Prompt.
- **Static MIME types**: FastAPI explicitly registers `.js`, `.css`, and `.svg` MIME types to prevent Windows Registry `.js -> text/plain` issues in browsers.

## Architecture & Specifications

- **Normative Specs**: [specs/00-master-requirements.md](./specs/00-master-requirements.md) through [specs/06-experiments-and-report.md](./specs/06-experiments-and-report.md)
- **Architecture Overview**: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **Course Brief**: [docs/reference/Chapter 3 Project.docx](./docs/reference/Chapter%203%20Project.docx)
- **Report Template**: [docs/report/REPORT_TEMPLATE.md](./docs/report/REPORT_TEMPLATE.md)

## Deferrable Phase Workflows (OpenCode & Antigravity)

Phases 2–7 are packaged as contract-first work packages in [docs/workflows/](./docs/workflows/):
- **In OpenCode**: run `/execute-phase 2` (or `3`, `4`, `5`, `6`, `7`).
- **In Antigravity**: prompt `"Execute docs/workflows/phase-7-spec-compliance-remediation.md using robert-phase-executor"`.

## Team Branching & Quality Gates

1. Branch from `main`: `git checkout -b feat/<short-name>`
2. Keep `src/robert/models.py` and existing public signatures in `src/robert/scenario.py` frozen (additive immutable mutators follow `REQ-P1-007` / `REQ-P1-008`).
3. Activate `.venv` (`.\.venv\Scripts\Activate.ps1` on Windows PowerShell or `source .venv/bin/activate` on Linux/macOS), then verify all PRs pass:
   - `ruff check src tests scripts`
   - `ruff format --check src tests scripts`
   - `mypy --strict src tests scripts`
   - `python scripts/check_forbidden_imports.py`
   - `pytest -v`
