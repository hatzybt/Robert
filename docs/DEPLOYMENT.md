# Deploying Robert to Vercel

Robert is a FastAPI application with a zero-build web UI and JSON scenario fixtures. Vercel runs the entire app as a single Python Function (`index.py`) on Python 3.12, serving both the REST API and the static UI.

## Current production deployment

| Item | Value |
| :--- | :--- |
| Live URL | <https://bobbyplaining.vercel.app> |
| Vercel project | `hatzybt/bobbyplaining` |
| Production branch | `main` (Git auto-deploy) |
| Function region / runtime | `iad1` / Python 3.12, `maxDuration: 60` |
| Custom scenario storage | Vercel Blob store `robert-scenarios` (private) via `BLOB_READ_WRITE_TOKEN` |
| Deployment protection | Vercel Authentication disabled (public demo access) |

The current live deployment was promoted from the `feat/vercel-deployment` branch via the Vercel CLI. After that branch is merged into `main`, subsequent pushes to `main` deploy automatically through the Git integration.

## Deployment files

| File | Purpose |
| :--- | :--- |
| `index.py` | Vercel entrypoint. Adds `src/` to `sys.path`, exports `app`, and selects custom-scenario storage (Blob on Vercel, local `scenarios/custom/` locally). |
| `vercel.json` | Configures the `index.py` function (`maxDuration: 60`) and excludes dev/test artifacts from the bundle. |
| `.python-version` | Pins Python `3.12` (Vercel's default supported version). |
| `.vercelignore` | Prevents `.venv/`, tests, docs, caches, and local custom scenarios from being uploaded. |
| `pyproject.toml` | Declares runtime dependencies and `[tool.vercel] entrypoint = "index:app"`. |
| `src/robert/api/scenario_store.py` | Stdlib-only Vercel Blob REST client for persistent custom scenarios. |

Built-in scenario fixtures (`scenarios/*.json`) and static assets (`src/robert/web/static/`) are bundled with the function automatically.

## Deploy

### Vercel CLI

```bash
npx vercel@latest login     # first time only
npx vercel@latest           # first deploy creates/links the project (production)
npx vercel@latest --prod    # redeploy to production
```

> The first deployment of a new Vercel project goes to production even without `--prod`.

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

## Custom scenario persistence (Vercel Blob)

Vercel's deployment filesystem is read-only except for `/tmp`. Robert therefore supports two custom-scenario backends:

1. **Vercel Blob** — used automatically on Vercel when `BLOB_READ_WRITE_TOKEN` (or `VERCEL_BLOB_READ_WRITE_TOKEN`) is set. Scenarios are stored under `robert/scenarios/<name>.json` and persist across invocations and instances.
2. **`/tmp/robert-custom-scenarios`** — fallback when no token is configured. Writes succeed, but data is ephemeral per function instance and disappears on cold start or redeploy.

Local runs (`robert serve`) continue to use `scenarios/custom/` on disk.

### Create a Blob store and connect it

Using the Vercel CLI (from the linked project directory):

```bash
npx vercel@latest link
npx vercel@latest blob create-store robert-scenarios --access private --yes
```

This connects the store to the project and adds `BLOB_READ_WRITE_TOKEN` for all environments. If you create the store from the Vercel dashboard instead, make sure to select **Add a read-write token env var to this connection**; then redeploy.

Redeploy after connecting the store so the environment variable is available:

```bash
npx vercel@latest --prod
```

### Environment variables

| Variable | Required | Description |
| :--- | :---: | :--- |
| `BLOB_READ_WRITE_TOKEN` | Optional | Enables Blob storage for custom scenarios on Vercel. Expected format: `vercel_blob_rw_<store_id>_<secret>`. |
| `VERCEL_BLOB_READ_WRITE_TOKEN` | Optional | Fallback name if `BLOB_READ_WRITE_TOKEN` is not set. |
| `ROBERT_BLOB_ACCESS` | Optional | `private` (default) or `public`. Must match the Blob store's access mode. Set to `public` only if your store was created as public. |
| `VERCEL_BLOB_API_URL` | Optional | Overrides the Blob API base URL (`https://vercel.com/api/blob` by default); useful for local mock/emulator testing. |

Built-in scenarios (`course_example`, `infeasible_slot1_15min`, `multi_aisle_8x8`) remain read-only golden fixtures in every environment and cannot be created, overwritten, or deleted through the API (`403`).

## Function limits and timeout guard

- `vercel.json` sets `maxDuration: 60` seconds for `index.py`.
- On Vercel (`VERCEL` environment variable present), requests to `/api/simulate` and `/api/compare-csp` with explicit `timeout_seconds > 45` are rejected with HTTP `422`.
- If `timeout_seconds` is omitted on Vercel, the solver uses a `45` second budget so it returns a clean `TIMEOUT` schedule result before the platform terminates the function.
- Local behavior is unchanged: omitted timeouts remain unbounded and larger explicit timeouts are accepted.
- Keep scenarios modest for interactive serverless use. The bundled fixtures solve in milliseconds; very large custom grids or repeated `/api/compare-csp` runs across all CSP solvers are the most expensive endpoints.

## Troubleshooting

| Symptom | Likely cause / fix |
| :--- | :--- |
| `502` from `/api/scenarios*` | Blob API failure. Check `BLOB_READ_WRITE_TOKEN` format/validity and Vercel runtime logs. |
| `403` "Vercel Blob access denied" | Invalid or missing token, or `ROBERT_BLOB_ACCESS` does not match the store's public/private mode. |
| Custom scenarios disappear after a while | `BLOB_READ_WRITE_TOKEN` is not set on the deployment, so the app is using ephemeral `/tmp`. |
| `422` "timeout_seconds must be <= 45 on Vercel" | Lower `timeout_seconds` to `<= 45`, or omit it to use the default Vercel budget. |
| `404` on a custom scenario that was just saved | A different function instance served the request while writes were going to `/tmp`; connect Vercel Blob for shared persistence. |
| UI files missing / 404 under `/static` | Verify `src/robert/web/static/` is present in the deployment bundle (it is included by default; check `vercel.json` `excludeFiles` and `.vercelignore` if customized). |
