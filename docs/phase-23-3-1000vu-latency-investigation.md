# Phase 23.3 — 1,000-VU feed latency investigation

**Status:** Active; the 1,000-VU feed run failed its p95 latency gate.  
**Environment:** staging only.  
**Production load testing:** prohibited.

## Observed failure

GitHub Actions run [47898237924](https://github.com/torohr99/ss_new/actions/runs/47898237924), commit `317fe33e56498fae35125853859e856e32fd7ad3`, reached 1,000 VUs with 25 shared staging accounts, a 12-minute ramp, 15-minute hold, and 30-second ramp-down.

- 381,213 HTTP requests; 226.80 req/s.
- HTTP p50/p90/p95/p99: 196.43 / 3,699.92 / 3,874.22 / 4,110 ms.
- Maximum HTTP duration: 5,142.90 ms.
- HTTP failures: 0; all 953,020 checks passed; no interrupted iterations.
- p95 <2,000ms failed; p99 <5,000ms and HTTP failure rate <1% passed. k6 exit code 99.
- Express application request p95: 3,846.04ms.
- Client-minus-app residual p95: 32.42ms.
- HTTP waiting p95: 3,872.92ms; response receiving p95: 1.88ms.

The delay is inside the measured Express request lifecycle, not primarily in response download or the external client-to-service path.

## Concurrency knee

One-minute buckets from the raw k6 metric stream:

| Approximate active VUs | HTTP p95 |
|---:|---:|
| 546 | 251ms |
| 630 | 518ms |
| 713 | 1,390ms |
| 796 | 1,770ms |
| 879 | 2,853ms |
| 1,000 during hold | approximately 3,300–4,200ms |

The p95 remains elevated during the hold. This is consistent with internal queueing or waiting under concurrency, but it does not identify the queue or operation.

## Generator and service observations

The GitHub runner did not show host CPU or memory saturation: host CPU averaged 6.47% and peaked at 29.07%; available memory minimum was 14.4GB. k6 process CPU averaged 24.97% of one core and peaked at 81.99%; RSS peaked at 676.5MB. Open file descriptors peaked at 1,008. The runner's `ulimit -n` was not recorded in this run; the workflow now records it before any higher tier.

Operator-reported Railway peaks: API 449MB combined (individual memory peaks 295/152MB) and 1.8 vCPU combined (individual CPU peaks 0.96/0.95); PostgreSQL 144MB/0.5 vCPU; Redis 11MB/0.0 vCPU; Worker 72MB/0.0 vCPU. Individual peak timestamps were not supplied and may not be simultaneous.

These observations do not show obvious CPU or memory exhaustion. They do not rule out Prisma pool acquisition waits, database contention, application queueing, or event-loop work.

## Candidate causes — not yet conclusions

1. **Prisma pool acquisition/waiting.** Each global/social feed request performs multiple Prisma operations. The measured per-operation elapsed times wrap the Prisma call and therefore include connection acquisition plus query execution.
2. **Database execution/locking under concurrency.** PostgreSQL CPU is moderate, but CPU alone does not rule out lock waits, I/O waits, or connection contention.
3. **Application-side queueing/event-loop pressure.** The Express lifecycle dominates the delay, but the reported API CPU is not near the per-replica 8-vCPU ceiling.
4. **Diagnostic log volume.** The default 250ms slow-feed threshold may produce many log records once latency rises. The diagnostic records are written after response finish, but log I/O can still affect subsequent requests. Avoid changing the threshold until existing logs have been inspected.

## Investigation sequence

### A. Inspect the existing 1,000-VU logs first

Test window: 2026-12-07 19:05:20–19:33:50 UTC.

In Railway, inspect both API replicas' logs and filter for `feed_diagnostics`. Sample global and social events from early ramp, the 500–750-VU region, and the 1,000-VU hold. Compare:

- `durationMs` and `requestDurationMs`
- `socialGraphDurationMs`
- `friendshipQueryDurationMs` and `blockQueryDurationMs`
- `postFetchDurationMs`
- `countAggregationDurationMs`
- `likeCountQueryDurationMs` and `commentCountQueryDurationMs`
- `replicaId` and `feedType`

If the stage timings are individually small while total request time is large, investigate middleware, scheduling, and event-loop/queue delays. If one Prisma operation dominates, correlate that operation with database sessions and query statistics.

### B. Capture database evidence during the diagnostic run

Use a quiet staging window. Before and after the run, export the top relevant rows from `pg_stat_statements` with `queryid`, `calls`, `total_exec_time`, `mean_exec_time`, `max_exec_time`, and rows. Compare deltas rather than cumulative totals. During the hold, sample `pg_stat_activity` grouped by `state`, `wait_event_type`, and `wait_event`; record active/idle sessions and connection count. Do not reset extension statistics or change `max_connections`.

### C. If existing logs cannot isolate the stages, use bounded sampling

On the **staging API service only**, temporarily set:

- `FEED_DIAGNOSTICS_SLOW_MS=10000`
- `FEED_DIAGNOSTICS_SAMPLE_EVERY=500`

Redeploy staging. This suppresses routine 250ms slow-event logging and emits one periodic diagnostic sample per 500 feed responses per API process; events above 10 seconds remain logged. It is designed to limit diagnostic log volume while capturing stage timings. Restore both variables to their prior/default state after the test.

Run the new **750-VU diagnostic profile**: 10-minute ramp, 10-minute hold, 30-second ramp-down, 25 shared accounts. Capture per-replica Railway metrics and database session samples. Do not run other tests or deployments at the same time.

### D. Decide and change one thing at a time

Classify the dominant wait before changing anything:
- Prisma pool acquisition / pool timeout
- SQL execution, lock, or I/O wait
- app middleware / event-loop / scheduling
- logging or another measured source

Only then make a narrowly scoped staging change with regression tests. Do not increase pool size or API replicas until the database connection budget and observed active/idle/waiting sessions justify it. Do not add indexes or rewrite queries without query-plan evidence.

## Exit criteria

1. The dominant latency stage is supported by diagnostic and database evidence.
2. A single proposed fix has a focused regression test, including privacy/blocking/feed pagination.
3. A staging before/after comparison uses the same fixture, script, k6 version, and VU profile.
4. A 1,000-VU rerun meets p95 <2s, p99 <5s, HTTP failure rate <1%, all functional checks, and no sustained resource or connection exhaustion.
5. The 1,000-VU result is repeated before it is certified.

Do not progress to 1,250/1,500/2,000 VUs until the 1,000-VU gate passes. No production load tests and no 1M-user capacity claim.
