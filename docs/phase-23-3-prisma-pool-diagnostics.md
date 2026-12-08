# Phase 23.3 — Direct Prisma connection-pool diagnostics

**Status:** implemented on staging; 1,000-VU diagnostic feed run passed; per-replica Prisma metric records still need confirmation  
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


## 2026-12-08 — 1,000-VU diagnostic outcome

The instrumented staging run completed successfully:

- GitHub Actions run: [#47967817318](https://github.com/torohr99/ss_new/actions/runs/47967817318)
- Profile: 1,000 VUs, 12-minute ramp, 15-minute hold, 30-second rampdown
- Accounts: 25 staging load-test accounts reused by the VUs
- HTTP requests: 610,899; average 363.03 requests/second
- Iterations: 305,437; zero interrupted
- HTTP failures: zero
- Checks: 1,527,235 passed; zero failed
- HTTP p95: 109.14 ms; p99: 180.20 ms
- Express request-duration p95: 25.02 ms
- Feed waiting-time p95: 106.95 ms
- Client-minus-app residual p95: 84.00 ms
- k6 exit code: 0; all configured thresholds passed

Runner telemetry (1,682 samples) showed host CPU averaging 10.53% and peaking at 41.13%; available memory averaged 14,580 MB and bottomed at 14,330 MB. The k6 process averaged 40.75% of one core and peaked at 97.87% of one core; RSS peaked at 780 MB and open file descriptors peaked at 1,008 (runner limit 65,536). Host-wide CPU and memory saturation were not observed. The k6 process itself is becoming a more relevant limit to monitor as load increases.

This is a successful 1,000-VU **read-only feed workload** result, not a 1,000-unique-user result, not a mixed workload, and not proof of million-user capacity.

### Important log distinction

The Railway snippets supplied for this run contain `event: "feed_diagnostics"`, not `event: "prisma_pool_diagnostics"`. They demonstrate that both API replicas handled sampled feed requests with low application timings (the supplied samples are mostly approximately 3–20 ms, with one at 33.93 ms). They do **not** expose Prisma pool gauges or wait histograms.

To complete the pool investigation, capture at least one `prisma_pool_diagnostics` JSON record from each replica during the test. Each record should contain `counters`, `gauges`, and `histograms`; compare `prisma_client_queries_wait` and `prisma_client_queries_wait_histogram_ms` specifically. If those records were not emitted, the sampler result is inconclusive and must not be described as zero pool waiting.

### Revised decision

The earlier 1,000-VU latency failure is not reproduced in this run. Do not change pool size, API replicas, PostgreSQL, Redis, or Worker resources based on the earlier failure alone. First inspect the per-replica Prisma metric records. If pool waiting is negligible, close this investigation without tuning the pool and proceed to the next representative workload gate. If waiting is material, perform one controlled pool experiment with an explicit PostgreSQL connection budget.

### Efficient next steps

1. Preserve this passing 1,000-VU result as the current staging feed capacity baseline.
2. Confirm both per-replica `prisma_pool_diagnostics` records from the run; do not repeat the 1,000-VU test just to obtain them if the existing Railway log retention still contains them.
3. If the pool data is inconclusive, do one targeted diagnostic run only if the missing data materially blocks the pool decision. Otherwise proceed without pool tuning.
4. Move to a mixed workload that combines feed requests with a measured number of persistent Socket.IO connections and active chat senders. Do not simply increase HTTP VUs and call that a general user-capacity test.
5. After mixed-workload and failure/recovery gates, perform cost and architecture modelling for larger connection populations.


## 2026-12-08 — no Prisma sampler records found

The operator checked the staging API logs for both `prisma_pool_diagnostics` and `prisma_pool_diagnostics_error`; neither event was present. The supplied records from the run were feed diagnostics only. The Prisma-pool result is therefore **inconclusive**, not evidence of zero pool waiting.

Code review found that the sampler returned silently whenever any of its three staging guards did not match. It also waited for the first 10-second interval before emitting a sample. A follow-up change now emits a low-risk startup status record that identifies only the names of unmet guards (never their values), reports an unavailable Prisma metrics API explicitly, and takes its first sample immediately when enabled.

No repeat 1,000-VU run is planned solely to recover this missing telemetry. Keep the current passing 1,000-VU feed result and proceed to the mixed-workload test. If a later pool-specific decision genuinely requires the missing evidence, first verify the startup status event on both replicas; only then consider a short, bounded staging diagnostic.
