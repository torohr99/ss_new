# Phase 23.3 — Prisma pool diagnostics

## Purpose

Use Prisma's metrics API to observe pool occupancy, query waiting, and query-wait histograms on each staging API replica. This is a diagnostic only; it does not alter pool sizing or database behavior.

## Explicit staging opt-in

The sampler requires both exact environment variables:

- `PRISMA_POOL_DIAGNOSTICS_ENABLED=true`
- `SPORTSMACK_DEPLOYMENT_ENV=staging`

The staging API intentionally uses `NODE_ENV=production` to retain production-mode runtime behavior. Do not change `NODE_ENV` to enable this diagnostic. The sampler does not depend on a Railway project-name variable; the Railway project name is configured at the project level in this service.

Set `SPORTSMACK_DEPLOYMENT_ENV=staging` only on the staging API service. Do not set it on production. Remove `PRISMA_POOL_DIAGNOSTICS_ENABLED` after the bounded diagnostic window.

## Expected logs

At startup, each API replica should emit one JSON record with `event: "prisma_pool_diagnostics_status"`:

- `status: "started"` — sampler active.
- `status: "disabled"` — record lists only unmet guard names, never environment values.
- `status: "unavailable"` — Prisma metrics API unavailable.

When started, the sampler takes an immediate sample and then samples every 10 seconds. Records use `event: "prisma_pool_diagnostics"` and include a replica ID, counters, current gauges, and per-interval histograms. Errors emit `event: "prisma_pool_diagnostics_error"`.

Relevant fields:

- `gauges.prisma_client_queries_wait`
- `gauges.prisma_pool_connections_open`
- `gauges.prisma_pool_connections_busy`
- `gauges.prisma_pool_connections_idle`
- `histograms.prisma_client_queries_wait_histogram_ms`

Treat missing metrics as unavailable/inconclusive, not as zero.

## 2026-12-08 — missing telemetry and corrected staging guard

For run #47967817318, the operator found neither sampler records nor sampler error records. The supplied logs were feed diagnostics only. The pool result is inconclusive, not evidence of zero pool waiting.

The original guard incorrectly assumed `NODE_ENV=staging` and a `RAILWAY_PROJECT_NAME` environment variable. The actual staging service correctly uses `NODE_ENV=production`, and the Railway project name is configured at project level rather than exposed as that environment variable. The sampler now uses an explicit app-level deployment marker, `SPORTSMACK_DEPLOYMENT_ENV=staging`, alongside the temporary opt-in flag. Tests cover the actual staging configuration with `NODE_ENV=production`.

No repeat 1,000-VU run is planned solely to recover missing telemetry. Do not change pool size, API replicas, PostgreSQL, Redis, or Worker resources without evidence.


## 2026-12-08 — sampler startup verified on both staging replicas

After deployment of PR #66 and configuration of `SPORTSMACK_DEPLOYMENT_ENV=staging`, both staging API replicas emitted `status: started` records and repeated 10-second diagnostic samples. The staging service retained `NODE_ENV=production`; this is expected.

The supplied idle-window samples consistently showed:

- one open pool connection, also reported as one idle connection
- zero busy pool connections
- zero active and waiting Prisma client queries
- zero query counters and no query-wait histogram observations

This confirms that the sampler is running on both replicas. Because these were idle windows, the values do not characterize pool behavior under concurrent feed traffic. Keep the sampler enabled only for the planned Phase 23.5 Stage A mixed run, then remove `PRISMA_POOL_DIAGNOSTICS_ENABLED` and redeploy the staging API. Keep `SPORTSMACK_DEPLOYMENT_ENV=staging` on staging.
