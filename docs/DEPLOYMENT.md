# Deploying Robert to Vercel

Robert is a FastAPI application with a zero-build ES-module web UI and JSON scenario fixtures. Vercel serves static assets from its Edge CDN and runs the REST API as a single Python Function (`index.py`) on Python 3.12.

## Current production deployment

| Item | Value |
| :--- | :--- |
| Live URL | <https://bobbyplaining.vercel.app> |
| Vercel project | `hatzybt/bobbyplaining` |
| Production branch | `main` (Git auto-deploy) |
| Function region / runtime | `iad1` / Python 3.12, `maxDuration: 60` |
| Static UI delivery | Vercel Edge CDN (`[tool.vercel.fastapi.static] cdn = true`) + Edge `Cache-Control` |
| Custom scenario storage | Vercel Blob store `robert-scenarios` (private) via `BLOB_READ_WRITE_TOKEN` |
| Deployment protection | Vercel Authentication disabled (public demo access) |

## Deployment files

| File | Purpose |
| :--- | :--- |
| `index.py` | Vercel entrypoint. Adds `src/` to `sys.path`, exports `app`, and selects custom-scenario storage (Blob on Vercel, or 64-scenario capped `/tmp` fallback). |
| `vercel.json` | Configures `index.py` (`maxDuration: 60`, dev/test bundle exclusions) and Edge CDN `Cache-Control` headers for `/static/*` and `/favicon.ico`. |
| `.python-version` | Pins Python `3.12` (Vercel's default supported version). |
| `.vercelignore` | Prevents `.venv/`, tests, docs, caches, and local custom scenarios from being uploaded. |
| `pyproject.toml` | Declares runtime dependencies, `[tool.vercel] entrypoint = "index:app"`, and `[tool.vercel.fastapi.static] cdn = true`. |
| `src/robert/api/scenario_store.py` | Unified `CustomScenarioStore` implementations: `FilesystemScenarioStore` and stdlib-only `VercelBlobScenarioStore` with keep-alive TLS pooling. |

Built-in scenario fixtures (`scenarios/*.json`) and static assets (`src/robert/web/static/`, `src/robert/web/static/modules/`) are bundled automatically.

## Deploy

### Vercel CLI

```bash
npx vercel@latest login     # first time only
npx vercel@latest           # first deploy creates/links the project
npx vercel@latest --prod    # redeploy to production
```

### Git integration

1. Push the repository to GitHub, GitLab, or Bitbucket.
2. Import it at <https://vercel.com/new> with the repository root as the project root.
3. Vercel auto-detects FastAPI from `pyproject.toml`; keep the default build settings.
4. Deploy.

### Local Vercel-style testing

```bash
npx vercel@latest dev
```

Regular local development is unchanged:

```bash
source .venv/bin/activate
robert serve
```

## Vercel runtime optimizations

1. **Edge CDN static offload & caching**:
   - `[tool.vercel.fastapi.static] cdn = true` promotes `/static/*` (CSS and all zero-build ES module `.js` files) directly to Vercel's Edge CDN without invoking the Python function. No root ASGI middleware is attached to `FastAPI`, preserving automatic CDN promotion.
   - `GET /`, `GET /favicon.ico`, and read-only built-in `GET /api/scenarios/{builtin}` emit `s-maxage` + `stale-while-revalidate` Edge `Cache-Control` headers (plus in-process `functools.lru_cache` on parsed built-in fixtures).
   - Mutable endpoints (`GET /api/scenarios`, custom `GET/POST/PUT/DELETE /api/scenarios/{custom}`) emit `Cache-Control: no-store`.
2. **Coalesced frontend invocations**:
   - `recompute()` reuses `round_trips` returned by `POST /api/simulate` whenever the Route Planner and Scheduler share the same routing algorithm (`A*` by default), eliminating parallel `POST /api/plan` calls.
   - `recomputeRouteOnly()` serves task switches, timetable card clicks, and Demo Step 2 multi-task tours from client memory in `0 ms` with zero network requests (or calls only `POST /api/plan` in probe/mixed-algorithm modes).
3. **1–2 call Vercel Blob CRUD & keep-alive TLS**:
   - `PUT /api/scenarios/{name}` (`Save` / `Save As`) writes in **1** Blob `PUT` call (`x-allow-overwrite: 1`) and returns the validated `Scenario` without re-downloading.
   - `POST /api/scenarios` checks existence using an exact-pathname `prefix` query (`limit=10`) rather than listing all blobs, and consecutive Blob requests reuse keep-alive TLS sockets.

## Custom scenario persistence (Vercel Blob)

Vercel's deployment filesystem is read-only except for `/tmp`. Robert supports two custom-scenario backends through `CustomScenarioStore`:

1. **Vercel Blob** — used automatically on Vercel when `BLOB_READ_WRITE_TOKEN` (or `VERCEL_BLOB_READ_WRITE_TOKEN`) is set. Scenarios are stored under `robert/scenarios/<name>.json` and persist across invocations and instances.
2. **`/tmp/robert-custom-scenarios` (capped at 64 scenarios)** — fallback when no token is configured. Data is ephemeral per function instance and capped at `64` files (`507 Insufficient Storage` when full) to prevent unbounded `/tmp` growth.

Local runs (`robert serve`) continue to use `scenarios/custom/` on disk without an artificial cap.

### Create a Blob store and connect it

```bash
npx vercel@latest link
npx vercel@latest blob create-store robert-scenarios --access private --yes
npx vercel@latest --prod
```

### Environment variables

| Variable | Required | Description |
| :--- | :---: | :--- |
| `BLOB_READ_WRITE_TOKEN` | Optional | Enables Blob storage for custom scenarios on Vercel (`vercel_blob_rw_<store_id>_<secret>`). |
| `VERCEL_BLOB_READ_WRITE_TOKEN` | Optional | Fallback name if `BLOB_READ_WRITE_TOKEN` is not set. |
| `ROBERT_BLOB_ACCESS` | Optional | `private` (default) or `public`. Must match the Blob store's access mode. |
| `VERCEL_BLOB_API_URL` | Optional | Overrides the Blob API base URL (`https://vercel.com/api/blob` by default). |

Built-in scenarios (`course_example`, `infeasible_slot1_15min`, `multi_aisle_8x8`) remain read-only golden fixtures in every environment (`403` on overwrite/delete).

## Function limits, payload bounds, and timeout guard

- `vercel.json` sets `maxDuration: 60` seconds for `index.py`.
- API requests are bounded at the HTTP layer (`512 KiB` max body -> `413`; `100×100` max grid, `64` max tasks/pickups/slots, `32` max robots -> `422`) to prevent serverless memory exhaustion while leaving domain models and local CLI benchmarks unconstrained.
- On Vercel (`VERCEL` environment variable present):
  - Explicit `timeout_seconds > 45` on `/api/simulate` or `/api/compare-csp` is rejected with HTTP `422`.
  - `/api/simulate` defaults omitted `timeout_seconds` to `45` seconds.
  - `/api/compare-csp` enforces a **shared** `<= 45` second wall-clock budget across all 4 CSP solvers using dynamic water-filling and executes fast propagation solvers (`BT+MRV+FC`, `MAC (AC-3)`, `BT+MRV`) before plain `Backtracking` (returning results in canonical enum order) so slow solvers never starve fast solvers or trigger a platform `504` timeout.
- Local behavior is unchanged: omitted timeouts remain unbounded and larger explicit timeouts are accepted.

## Troubleshooting

| Symptom | Likely cause / fix |
| :--- | :--- |
| `502` from `/api/scenarios*` | Blob API failure. Check `BLOB_READ_WRITE_TOKEN` format/validity and Vercel runtime logs. |
| `403` "Vercel Blob access denied" | Invalid or missing token, or `ROBERT_BLOB_ACCESS` does not match the store's public/private mode. |
| `413` "Request body exceeds maximum size" | Request JSON exceeds `512 KiB`; shrink grid or scenario payload. |
| `507` "Custom scenario limit (64) reached" | Deployment is using ephemeral `/tmp` without Blob configured; delete unused custom scenarios or connect Vercel Blob. |
| `422` "timeout_seconds must be <= 45 on Vercel" | Lower `timeout_seconds` to `<= 45`, or omit it to use the default Vercel budget. |
| UI files missing / 404 under `/static` | Verify `src/robert/web/static/` and `src/robert/web/static/modules/` are present in the deployment bundle. |
