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
from robert.api.scenario_store import (  # noqa: E402
    FilesystemScenarioStore,
    blob_store_from_env,
)

EPHEMERAL_TMP_MAX_SCENARIOS = 64

# On Vercel, persist custom scenarios in Vercel Blob when BLOB_READ_WRITE_TOKEN
# is configured. Without it, fall back to /tmp (capped to prevent unbounded
# ephemeral disk growth across warm serverless invocations). Local runs keep
# using scenarios/custom/ unchanged.
if os.environ.get("VERCEL"):
    _blob_store = blob_store_from_env()
    app = (
        create_app(custom_store=_blob_store)
        if _blob_store is not None
        else create_app(
            custom_store=FilesystemScenarioStore(
                custom_dir=Path("/tmp/robert-custom-scenarios"),
                max_scenarios=EPHEMERAL_TMP_MAX_SCENARIOS,
            )
        )
    )
else:
    app = create_app()
