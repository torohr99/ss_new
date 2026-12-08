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


## 2026-12-08 — Phase 23.5 run #48066445732 pool observations

The PR #66 startup-status fix was deployed to staging at `a76407e82e96a8a7dad55b602ffd79c683875f1a`. The sampler emitted records from both API replicas during the mixed HTTP + passive-socket test. Each replica reported three open Prisma pool connections.

Across the supplied 10-second samples, the pool periodically reached 3 busy / 0 idle connections. Instantaneous `prisma_client_queries_wait` was usually zero, with brief samples of 1, 2, 4, and 8 waiting queries. The sampled query-wait histogram means were generally approximately 0.1–3.4ms. Most observations fell in the 0–1ms and 1–5ms buckets; some windows had observations in the 10–50ms bucket, and a small number in the 50–100ms and 100–500ms buckets. No supplied sample had any observation above 500ms; the 1,000ms-and-higher buckets were zero. Three observations in one window fell in the 100–500ms bucket. This is intermittent pool contention, not evidence of a sustained queue.

Prisma client and datasource query-duration histogram means in the supplied samples were generally a few milliseconds. Operator-reported PostgreSQL peak utilization was 0.2 vCPU / 144MB; Redis was 0.0 vCPU / 10MB. The pool data therefore does not justify increasing `connection_limit`, changing `pool_timeout`, adding API replicas, or scaling PostgreSQL. Keep the current pool configuration and revisit only if a repeatable latency regression coincides with sustained wait counts or materially elevated wait histograms.

**Operational cleanup:** remove `PRISMA_POOL_DIAGNOSTICS_ENABLED` from the staging API service and redeploy after this bounded capture. Keep `SPORTSMACK_DEPLOYMENT_ENV=staging` only as the non-secret staging identity marker if desired; the sampler remains disabled unless the explicit opt-in flag is also present. Do not set the marker or opt-in flag in production.
