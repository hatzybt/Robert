"""Vercel serverless entrypoint for the Robert FastAPI app."""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
SRC_DIR = ROOT_DIR / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from robert.api import create_app  # noqa: E402
from robert.api.scenario_store import blob_store_from_env  # noqa: E402

# On Vercel, persist custom scenarios in Vercel Blob when BLOB_READ_WRITE_TOKEN
# is configured. Without it, fall back to /tmp (the only writable directory in
# the serverless runtime, though ephemeral per function instance). Local runs
# keep using scenarios/custom/ unchanged.
if os.environ.get("VERCEL"):
    _blob_store = blob_store_from_env()
    app = (
        create_app(custom_store=_blob_store)
        if _blob_store is not None
        else create_app(custom_scenarios_dir=Path("/tmp/robert-custom-scenarios"))
    )
else:
    app = create_app()
