# Phase 23.3 — Direct Prisma connection-pool diagnostics

**Status:** staging implementation proposed; run only after the PR is merged and the staging API deploys it  
**Scope:** staging API only; no production changes  
**Purpose:** directly determine whether Prisma is queueing feed queries while waiting for a pool connection

## Why this diagnostic is needed

The existing 1,000-VU evidence shows a large gap between application-observed Prisma-call wall time (roughly 150–200 ms in the supplied diagnostic samples) and PostgreSQL statement execution means (generally below 1 ms for the high-call statements). The existing `Slow Prisma query` logger only reports SQL events at 500 ms or more, so finding no matching log lines does not rule out Prisma pool waiting.

Prisma 5.22 supports the `metrics` preview feature. It exposes:
- `prisma_client_queries_wait`: current number of Prisma queries waiting for a pool connection
- `prisma_pool_connections_open`, `busy`, and `idle`
- `prisma_client_queries_wait_histogram_ms`: observed pool-wait duration distribution
- Prisma client and datasource query-duration histograms

These metrics provide direct evidence of pool queueing without logging SQL text, parameters, user IDs, or request payloads. The preview feature is available in the Prisma version range currently used by this repository; Prisma later deprecated it, so this is intentionally a bounded diagnostic rather than a long-term observability dependency.

## Safety and runtime behavior

- The sampler is inert by default.
- It starts only when all three conditions match exactly:
  - `PRISMA_POOL_DIAGNOSTICS_ENABLED=true`
  - `RAILWAY_PROJECT_NAME=SportSmack-Staging`
  - `NODE_ENV=staging`
- Set the enable flag on the **staging API service only**, not the Worker, production API, or any other service.
- Each API replica emits one allow-listed JSON record every 10 seconds. The record includes its replica ID.
- Histogram and counter values are emitted as deltas for each 10-second window; gauges are current values.
- No HTTP endpoint is added. No SQL text, query parameters, credentials, user identifiers, or content is logged.
- The sampler's timer is unreferenced and does not keep the process alive.
- No migration, dependency change, database setting, pool-size change, or production configuration is included.

## One-run diagnostic procedure

After this PR is merged into `staging` and the staging API is deployed:

1. In Railway, open the **staging API service** and add `PRISMA_POOL_DIAGNOSTICS_ENABLED=true`. Do not change `DATABASE_URL`, `connection_limit`, or `pool_timeout`.
2. Redeploy the staging API. Confirm that both API replicas emit `prisma_pool_diagnostics` records and that the replica IDs are distinct. If no records appear, verify the exact three guards above; do not start the load test until both replicas are reporting.
3. Keep the existing bounded feed diagnostics configuration in place (`FEED_DIAGNOSTICS_SLOW_MS=10000`, `FEED_DIAGNOSTICS_SAMPLE_EVERY=500`). Do not enable more verbose sampling.
4. Run **one** 1,000-VU staging feed diagnostic using the already-qualified GitHub Actions runner and the existing 25-account pool. Use the same workload and fixture as the prior 1,000-VU run. This is a diagnostic run, not a capacity pass; the existing p95 threshold remains enforced.
5. During analysis, compare both API replicas independently:
   - A nonzero `prisma_client_queries_wait` gauge during load is direct evidence of queries queued for a pool connection at that sample instant.
   - A positive per-window `prisma_client_queries_wait_histogram_ms` count shows that pool waiting occurred during that interval, even if the instantaneous gauge is zero at the 10-second sample.
   - Compare pool busy/open/idle gauges and wait-histogram deltas with feed operation wall times and k6 p95/p99.
   - If wait counts and wait duration remain zero while feed Prisma-call wall times are high, do **not** increase the pool. Move to Prisma engine/client scheduling or per-replica application scheduling as the next investigation.
6. After collecting the artifact and Railway logs, remove `PRISMA_POOL_DIAGNOSTICS_ENABLED` from the staging API service and redeploy. The feature remains inert when disabled.

## Decision gates

- **Pool queue confirmed:** only then design a controlled one-variable pool-size experiment, first calculating the total connection budget across both API replicas, Worker processes, and operational connections. Do not apply the change to production.
- **Pool queue not observed:** do not tune pool size. Investigate replica scheduling/event-loop delay and the difference between Prisma operation wall time and datasource execution duration.
- **Metrics unavailable or either replica missing:** mark the diagnostic inconclusive; do not infer zero wait and do not proceed to higher VU tiers.

## Phase 23 efficiency rule

Do not repeat the 25-, 100-, 250-, or 750-VU tests merely to reconfirm already-passing results. Do not run every intermediate tier. The next test is the single instrumented 1,000-VU diagnostic because that is the tier with the unresolved p95 failure. Once its cause is isolated and the fix (if any) is validated, repeat only the highest relevant passing tier and the 1,000-VU gate. Keep all tests staging-only and retain the synthetic fixture until Phase 23 is complete.
