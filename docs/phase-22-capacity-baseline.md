# Phase 22 — Capacity Baseline and Horizontal Scaling

**Status:** 22.1 in progress  
**Working branch:** `phase-22-capacity-baseline`  
**Baseline source commit:** `757fbc4c5693d4c7ac580afd418b2ffa31e35933`  
**Scope:** Staging-first performance investigation and controlled optimization. No production infrastructure changes without separate validation.

## Objectives

1. Explain the historical 3,000-VU / 2-minute feed-test failure (p95 8.34 s).
2. Preserve the successful staging baselines: 1,000 VUs / 30 minutes (p95 85.56 ms, zero failed requests/checks on the clean run) and 2,000 VUs / 5 minutes (p95 514.73 ms, zero failed requests/checks).
3. Identify the actual limiting resource or code path before changing replica counts, plan, database, or Redis.
4. Build repeatable observability and controlled test procedures for 3k, 5k, and 10k VU validation.

## Current infrastructure baseline (2026-11-30)

| Resource | Production | Staging |
|---|---:|---:|
| API replicas | 2 | 2 |
| Worker replicas | 1 | 1 |
| API per-replica configured ceiling | 8 vCPU / 8 GB RAM | 8 vCPU / 8 GB RAM |
| Highest recently observed API memory | 184 MB | 219 MB |
| Recently observed API CPU | near 0 outside tests | up to 0.12 vCPU |
| PostgreSQL volume used | 247.01 MB / 5 GB | 173.97 MB / 5 GB |
| Redis volume used | 51.73 MB / 5 GB | 154.6 MB / 5 GB |

Railway deployment identifiers supplied by the operator:
- Production API deployment ID: `c6de9451-67a2-4ec2-805f-1363b63c33f7`
- Staging API deployment ID: `5df913fa-bcdf-4402-85ec-31d4d74438a5`

These are Railway deployment IDs, not Git commit SHAs. Verify the source commit displayed in each deployment before treating it as the code revision.

Current plan: Railway Hobby. Official pricing currently advertises up to 48 vCPU / 48 GB RAM per service, up to 5 replicas at 8 vCPU / 8 GB per replica in the headline summary, while its feature comparison lists up to 6 replicas. Confirm the actual service/workspace limits in the dashboard before planning around a maximum. Hobby volume size is 5 GB per volume. Railway advertises 3,000 read IOPS and 3,000 write IOPS for volumes. Limits are platform ceilings, not performance guarantees.

## Known successful load-test evidence

- 500 VUs / 5 minutes: 71,159 requests; zero HTTP failures; p95 205.17 ms.
- 1,000 VUs / 30 minutes (clean run): 862,450 requests; zero HTTP failures; 2,156,096 checks, zero failed; p95 85.56 ms.
- 2,000 VUs / 5 minutes: 270,659 requests; zero HTTP failures; 676,635 checks, zero failed; p95 514.73 ms.
- Historical 3,000 VUs / 2 minutes: p95 8.34 seconds; failed target.

These are k6 virtual-user tests, not counts of persistent connected users. Keep workload mix and test scripts/version consistent when comparing results.

## 22.1 — Read-only baseline audit

### A. Record Railway metrics during tests

For each API replica, Worker, PostgreSQL, and Redis, capture:
- CPU and memory time series (not just idle/current values).
- Network ingress/egress.
- Restart count, deployment events, and health status.
- PostgreSQL active/idle connections, max connections, CPU/memory, query latency, locks, temporary files, and storage.
- Redis memory, connected clients, ops/sec, command latency, evictions, and CPU.
- API request rate, status distribution, endpoint latency percentiles, and slow-query events.

Capture metrics over the exact same test window and timestamp them against k6 output. A 2-replica aggregate can hide one saturated replica; inspect each replica separately.

### B. Audit application hot paths

Prioritize:
- `SportSmack/backend/routes/posts.js`: global and social feed routes fetch friendship/block graphs on every request, construct allowed-user sets, fetch posts, then separately group likes and comments.
- `SportSmack/backend/lib/prisma.js`: slow Prisma query warning threshold currently 500 ms; review whether query duration and endpoint-level measurements can be correlated safely without logging parameters or personal data.
- `SportSmack/backend/lib/redis.js`, `redisOptions.js`, Socket.IO adapter and chat handler: inventory connections per process, retries, pub/sub, room fan-out, reconnect behavior.
- `SportSmack/backend/worker.js`: inventory Redis and Prisma connections and background-job scheduling/locking.
- Feed/social/friendship/block indexes in `prisma/schema.prisma` and migrations; validate with query plans on staging data.

Do not assume the feed is the bottleneck solely from source inspection. Use observed query counts, EXPLAIN (ANALYZE, BUFFERS) on representative staging queries, and load-test traces.

### C. Connection budget

Calculate maximum possible PostgreSQL connections as:
- API replica count × Prisma pool limit per API process
- plus Worker replica count × Prisma pool limit per Worker process
- plus migration/admin/monitoring connections and any additional Prisma clients.

The known DATABASE_URL pool parameters include `connection_limit=3&pool_timeout=20` from the earlier connection-exhaustion fix. Verify both API and Worker use the intended values. Check actual PostgreSQL max_connections and active connections before raising any pool limit.

Inventory Redis clients similarly, including API command client, Socket.IO pub/sub clients, Worker command client, and Worker emitter client. Do not increase replicas without recalculating both database and Redis connection budgets.

### D. Explain the 3,000-VU cliff

Compare the original 3k test script, scenario mix, duration, thresholds, and k6 generator resource/network conditions against the successful 2k run. Determine whether the cliff coincided with:
- PostgreSQL connection waits, slow queries, locks, or I/O saturation;
- Redis latency or connection pressure;
- one API replica receiving disproportionate traffic;
- CPU/event-loop saturation or garbage collection;
- k6 host CPU/network/connection limits;
- third-party ESPN/API calls or background jobs.

Do not rerun 3k until the relevant metrics and test-generator health can be captured.

## 22.2 — Database and API optimization

Potential areas, subject to evidence:
- Reduce repeated social-graph reads with safe short-lived caching or a maintained graph representation.
- Preserve block/privacy semantics in every cache key and invalidation path.
- Optimize feed query plans and indexes based on representative EXPLAIN results.
- Reduce count aggregation and duplicate database round trips where measurable.
- Preserve cursor pagination and authorization behavior.
- Add low-overhead endpoint/query instrumentation with bounded cardinality and no sensitive payload logging.

Every change must have regression tests for privacy, blocking, friendship changes, feed pagination, likes/comments, and authorization.

## 22.3 — Socket.IO scaling

Measure connections per replica, event loop delay, room membership, publish/subscribe throughput, reconnect rates, fan-out, and duplicate delivery. Validate cross-replica delivery, reconnect recovery, and chat persistence before and after changes.

## 22.4 — Infrastructure scaling

Only after evidence identifies a platform resource bottleneck:
- Tune API/Worker replica counts and per-replica ceilings in staging.
- Recalculate PostgreSQL connection budget before adding API replicas.
- Check Railway plan limits and database/Redis service constraints.
- Evaluate pooling, read replicas, or a higher plan only when metrics justify them.
- Review usage alerts and hard limits before expensive tests. A hard limit can stop workloads.

## 22.5 — Progressive capacity validation

Run staged tests in order: 3k, 5k, 10k VUs, using the dedicated staging load-test accounts and bypass configuration. Start with short validation, then extend duration after stability is demonstrated. Capture per-replica and database/Redis metrics for each run.

Proposed target: p95 < 2 seconds, HTTP failure rate < 1%, no sustained database connection exhaustion, no Redis instability, no unexpected restarts, and no privacy/auth regressions. Document workload profile and generator capacity with every result.

## 22.6 — Larger-scale architecture

Design (not prematurely deploy) a path to 25k–50k, 100k+, and eventually 1M concurrent connected users. Evaluate distributed caching, read replicas, queue-based fan-out, partitioning, service separation, regional topology, and cost/operational tradeoffs. Do not claim a capacity tier until validated under a representative workload.

## Guardrails

- Staging first; no production load tests without explicit planning and approval.
- No production database resets, `db push`, or `migrate dev`.
- No broad cache that can leak private posts, activity, or blocked-user data.
- No increasing pool sizes or replicas without connection-budget calculations.
- Preserve the current successful 1k/30m and 2k/5m baselines.
- Record code SHA, test script SHA, k6 version, VU profile, duration, thresholds, and resource graphs for each result.
