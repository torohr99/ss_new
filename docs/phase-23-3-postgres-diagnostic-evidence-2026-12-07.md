# Phase 23.3 — PostgreSQL diagnostic evidence addendum (2026-12-07)

**Environment:** staging only  
**Purpose:** record the operator-supplied PostgreSQL snapshots and the earlier feed-diagnostic samples.  
**Important limitation:** the exact load-test run ID/profile and UTC start/end for the PostgreSQL before/during/after snapshots were not included with the evidence. Do not attribute the snapshots to a particular VU tier until correlated with the matching k6 run.

## Findings from the original 1,000-VU feed log samples

The supplied `feed_diagnostics` records have `sampleEvery: null` and `thresholdMs: 250`. They therefore represent the original slow-threshold logging configuration, not the later bounded-sampling configuration (`FEED_DIAGNOSTICS_SLOW_MS=10000`, `FEED_DIAGNOSTICS_SAMPLE_EVERY=500`).

Across the supplied global/social examples:

- Full feed handler duration is approximately 517–573 ms.
- Social-graph stage is approximately 178–203 ms.
- Friendship and block Prisma-call wall times are approximately 177–199 ms.
- Post fetch is approximately 183–196 ms.
- Like and comment groupBy Prisma-call wall times are approximately 147–185 ms.
- The post-fetch and count-aggregation stages are sequential in the route; the like/comment groupBy calls are concurrent with each other.
- The route's per-operation timers surround Prisma calls. They measure application-observed wall time, not PostgreSQL executor time alone; they can include connection acquisition, query transit, result transfer, and client processing.

The consistent 150–200 ms wall times across several distinct Prisma calls are not explained by the PostgreSQL execution-time averages supplied below. This raises application-side wait/Prisma-client/connection-pool acquisition as a hypothesis, but does not prove it. The logs also show that neither the social-graph stage nor the posts/count stage alone explains the whole request; both contribute.

## PostgreSQL before/after snapshots

The operator supplied cumulative `pg_stat_statements` snapshots before and after a diagnostic test. The following high-call query IDs increased substantially:

| queryid | Calls before | Calls after | Call delta | Mean before | Mean after | Max after |
|---|---:|---:|---:|---:|---:|---:|
| 7466804775919128434 | 3,106,681 | 3,388,727 | 282,046 | 0.02 ms | 0.02 ms | 24.92 ms |
| 8741848257171004634 | 3,106,681 | 3,388,727 | 282,046 | 0.02 ms | 0.02 ms | 15.43 ms |
| -425283430791019253 | 358,233 | 493,558 | 135,325 | 0.16 ms | 0.15 ms | 21.09 ms |
| 5057917374636338796 | 968,626 | 1,250,672 | 282,046 | 0.04 ms | 0.04 ms | 9.45 ms |
| 2295358802139310087 | 968,626 | 1,250,672 | 282,046 | 0.04 ms | 0.03 ms | 10.70 ms |
| 1088047622147206401 | 968,626 | 1,250,672 | 282,046 | 0.03 ms | 0.03 ms | 23.51 ms |
| 3040442928736642115 | 968,626 | 1,250,672 | 282,046 | 0.03 ms | 0.03 ms | 8.58 ms |
| -7272906161883021040 | 358,235 | 493,560 | 135,325 | 0.06 ms | 0.05 ms | 14.69 ms |

These are cumulative extension statistics, not a per-run trace. The call deltas are useful, but unrelated staging traffic could contribute during the interval. The listed mean/max execution times remain far below the 150–200 ms application-observed Prisma-call wall times. A single older query with a 637.76 ms maximum was already present before the test and did not gain calls in the supplied after snapshot; it should not be attributed to this run.

## PostgreSQL session snapshot during hold

At the supplied instant during the hold:

| State | Wait event type | Wait event | Sessions |
|---|---|---|---:|
| idle | Client | ClientRead | 7 |
| active | none | none | 1 |
| idle | none | none | 1 |

This point-in-time sample shows one active database session and no reported wait event on that active session. It does not establish that there were no short-lived bursts, connection acquisition queues, locks, or I/O waits at other points in the hold. It does not look like sustained PostgreSQL executor saturation at the sampled instant.

## Current diagnosis

**No evidence currently justifies increasing PostgreSQL resources, adding indexes, or changing API replica count.** The observed database execution means and the one active-session sample do not support PostgreSQL CPU saturation or a sustained SQL lock wait as the primary explanation.

The leading investigation target remains the gap between Prisma-call wall time (roughly 150–200 ms in the original 1,000-VU logs) and PostgreSQL execution time (generally below 1 ms mean for the high-call statements). Candidate explanations include Prisma pool acquisition/queueing, Prisma engine/client scheduling, and application-side concurrency. These are hypotheses until directly measured.

Do not increase `connection_limit` yet. A larger pool can simply move queueing into PostgreSQL, increase database concurrency, and exhaust the shared connection budget when API replicas and the Worker are included.

## Required next evidence

1. Identify the exact GitHub Actions run ID/profile and UTC window corresponding to the before/during/after PostgreSQL snapshots.
2. Provide the matching 750-VU (or other diagnostic-tier) k6 artifact summary and assessment, including p95/p99, request rate, HTTP failures, checks, and generator telemetry.
3. From the redeployed staging API, collect a small sample of `feed_diagnostics` events with `diagnosticReason: "periodic_sample"`, `sampleEvery: 500`, and `thresholdMs: 10000`. These should be distinguishable from the older records above, which have `sampleEvery: null` and `thresholdMs: 250`.
4. During a subsequent bounded hold, take several `pg_stat_activity` snapshots (not just one) at roughly 10–15 second intervals, recording active/idle sessions and wait events. Capture total connection count as well.
5. Safely inspect only the non-secret PostgreSQL URL pool parameters on the staging API (for example, `connection_limit` and `pool_timeout`); do not print or share the URL, hostname, username, or password.
6. If the evidence still points to connection acquisition, add explicit pool-wait instrumentation or a controlled, one-variable staging experiment with a documented database connection budget before considering any pool-size change.

Keep the retained Phase 22 fixture. Keep all tests staging-only. Do not proceed above 1,000 VUs until the 1,000-VU latency gate is met and repeated.
