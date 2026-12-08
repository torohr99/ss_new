# Phase 23.3 — 1,000-VU feed latency investigation

**Status:** Active; the 1,000-VU feed run failed its p95 latency gate.  
**Environment:** staging only.  
**Production load testing:** prohibited.

## Observed failure

GitHub Actions run [47949344077](https://github.com/torohr99/ss_new/actions/runs/47898237924), commit `317fe33e56498fae35125853859e856e32fd7ad3`, reached 1,000 VUs with 25 shared staging accounts, a 12-minute ramp, 15-minute hold, and 30-second ramp-down.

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


## Additional evidence from run 47949344077

The operator supplied sampled feed diagnostics from both API replicas and confirmed the staging API Prisma URL parameters (values only; no URL or credentials were shared):

- `connection_limit=3`
- `pool_timeout=20`

The run had the bounded diagnostic settings active: `FEED_DIAGNOSTICS_SLOW_MS=10000` and `FEED_DIAGNOSTICS_SAMPLE_EVERY=500`. Thus the supplied `feed_diagnostics` records are periodic samples, not ordinary 250ms slow-threshold events.

Representative samples show a strong per-replica contrast:

| Replica | Feed | Total feed duration | Friendship/block stage | Post fetch | Count aggregation |
|---|---|---:|---:|---:|---:|
| `c1bcdfb8…` | social | 13.9ms | 3.8ms | 5.4ms | 4.6ms |
| `b8667885…` | social | 1,277.67ms | 478.27ms | 426.26ms | 373.12ms |
| `c1bcdfb8…` | global | 30.25ms | 7.98ms | 19.55ms | 2.70ms |
| `b8667885…` | social | 1,206.48ms | 402.59ms | 417.20ms | 386.67ms |
| `b8667885…` | global | 990.28ms | 317.96ms | 339.21ms | 333.09ms |
| `c1bcdfb8…` | global | 8.30ms | 2.59ms | 4.25ms | 1.44ms |

Other supplied samples from replica `b8667885…` show approximately 550–1,035ms feed duration, while samples from `c1bcdfb8…` are mostly single-digit to tens of milliseconds. The slow samples affect both global and social feeds, and the time is distributed across multiple Prisma operations rather than isolated to one feed query.

This is strong evidence of database-call latency/queuing associated with one API replica, but it does **not yet prove** Prisma pool exhaustion. The per-operation timers wrap Prisma calls, so they include more than server-side SQL execution. A low `connection_limit` makes pool contention a leading hypothesis: with two API replicas, the configured API-side pool ceiling is six connections total, excluding the worker and other database clients. However, we need to distinguish pool acquisition delay from PostgreSQL execution/lock/I/O waits and uneven request distribution before changing that limit.

The API also already has a Prisma query event listener in `backend/lib/prisma.js` that emits a `Slow Prisma query` warning when Prisma reports a query duration of at least 500ms. The current warning contains the duration but does not explicitly add a replica identifier. Inspect those warnings for the same run window and correlate them with Railway's per-replica log source. Absence of a warning is not conclusive because several slow feed-stage measurements are below 500ms and Prisma's query-event duration is not the same measurement as the outer feed-operation timer.

### Revised next diagnostic step

The bounded feed sampling was already active during this run, so do **not** repeat the 750-VU test merely to enable those same settings. First inspect the existing `Slow Prisma query` warnings in the run window and, if available, obtain the database-side session/wait evidence captured during the run. The critical comparison is whether replica `b8667885…` had a materially higher rate of slow Prisma query events or whether its requests were queued before PostgreSQL execution.

For a controlled follow-up, collect these database snapshots during a 750-VU staging diagnostic run only if the existing evidence cannot distinguish the wait:

1. Sample `pg_stat_activity` during the hold, grouped by `state`, `wait_event_type`, and `wait_event`, with a separate total connection count.
2. Capture `pg_stat_statements` before and after the run and compare deltas for the feed-related statements; do not reset the extension.
3. Capture the same metrics per API replica and retain the runner's `runner-limits.txt`.

Do not change `connection_limit`, `pool_timeout`, API replica count, or PostgreSQL limits until these measurements identify the constrained resource. In particular, do not raise the pool limit simply because it is currently 3: that can transfer queueing to PostgreSQL and increase total database concurrency without fixing the underlying bottleneck.
