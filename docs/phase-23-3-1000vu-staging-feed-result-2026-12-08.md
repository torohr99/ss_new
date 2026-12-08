# Phase 23.3 — 1,000-VU staging feed result

**Date:** 2026-12-08 UTC  
**Workflow run:** [#47967817318](https://github.com/torohr99/ss_new/actions/runs/47967817318)  
**Target:** staging API and staging frontend only  
**Workload:** 1,000 HTTP VUs; 12-minute ramp, 15-minute hold, 30-second rampdown; 25 shared staging load-test accounts

## Result

**PASS — all configured k6 thresholds passed.**

| Metric | Result |
|---|---:|
| HTTP requests | 610,899 |
| Average HTTP request rate | 363.03/s |
| Iterations | 305,437 |
| Interrupted iterations | 0 |
| HTTP failures | 0 |
| Checks passed | 1,527,235 / 1,527,235 |
| HTTP p50 | 85.19 ms |
| HTTP p90 | 98.43 ms |
| HTTP p95 | 109.14 ms |
| HTTP p99 | 180.20 ms |
| HTTP maximum | 1.54 s |
| Express request-duration p95 | 25.02 ms |
| Feed waiting-time p95 | 106.95 ms |
| Client-minus-app residual p95 | 84.00 ms |
| k6 exit code | 0 |

The earlier 1,000-VU run (run #47898237924) had an HTTP p95 of approximately 3.87 seconds and failed the p95 threshold. This newer instrumented run did not reproduce that latency regression. The results are substantially better and demonstrate that the prior failure is not a stable characterization of the current staging deployment.

## Generator qualification

The workflow captured 1,682 synchronized runner telemetry samples:

| Runner metric | Result |
|---|---:|
| Host CPU average / max | 10.53% / 41.13% |
| Available memory average / min | 14,580 MB / 14,330 MB |
| k6 CPU average / max (one-core normalized) | 40.75% / 97.87% |
| k6 RSS max | 780 MB |
| k6 open file descriptors max | 1,008 |
| File descriptor limit | 65,536 |
| Host CPU count | 4 |

There was no evidence of host-wide CPU or memory saturation. The k6 process approached one full core at peak, so generator CPU should be monitored for higher tiers. The runner did not hit its file descriptor limit.

## Interpretation and limitations

- This is a successful 1,000-VU read-only feed workload using 25 reused test accounts, not 1,000 unique users.
- It does not test concurrent post creation, likes, comments, chat senders, authentication churn, or a mixed workload.
- It does not prove 1,000 persistent Socket.IO connections in this particular run; separate Phase 22 testing already demonstrated 1,000 persistent connections in its own test.
- It does not establish production capacity or million-user capacity.
- Do not scale API, PostgreSQL, Redis, Worker, or Prisma pools based on the earlier failed run alone.

## Prisma pool diagnostic follow-up

The Railway excerpts supplied alongside this run show `feed_diagnostics` records from both API replicas, not `prisma_pool_diagnostics` records. The feed samples show low per-request feed timings (mostly single-digit to low-tens of milliseconds). They are useful corroborating evidence but do not establish whether Prisma pool waits occurred.

Retrieve one or more `prisma_pool_diagnostics` records from each replica for the test interval and inspect:
- `gauges.prisma_client_queries_wait`
- `histograms.prisma_client_queries_wait_histogram_ms.count` and `sum`
- `gauges.prisma_pool_connections_open`, `busy`, and `idle`

If the records were not retained or emitted, mark the pool-specific diagnostic inconclusive. Do not infer zero wait from missing records. Given the strong passing end-to-end result, avoid another 1,000-VU test solely for this metric unless the pool decision genuinely depends on it.

## Updated Phase 23 sequence

1. Record this as the current 1,000-VU feed baseline.
2. Complete or explicitly close the pool-wait investigation based on actual Prisma metrics.
3. Proceed to one representative mixed HTTP + Socket.IO workload with a separately stated number of persistent connections and active senders.
4. Run targeted failure/recovery tests under load.
5. Model the infrastructure, scaling topology, and costs for materially larger populations.
6. Certify only the highest workload actually validated with repeatable evidence.

The goal is to avoid redundant VU ladders. Higher HTTP-only tiers are not the next priority until the workload mix and resource envelope are understood.
