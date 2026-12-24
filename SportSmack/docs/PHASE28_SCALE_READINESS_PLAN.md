# Phase 28 — Million-Plus-User Scale Readiness Foundation

**Status:** Planning baseline opened 2026-12-24  
**Branch:** `phase28-scale-readiness-foundation`  
**Tracking:** [Issue #212](https://github.com/torohr99/ss_new/issues/212)

## Objective

Evolve SportSmack from a pilot-ready monolith into a measured, horizontally scalable platform that can progress toward million-plus registered users and high concurrent activity. “Million-plus users” is a long-term design and validation target, not a current capacity claim. Registered users, monthly active users, daily active users, and simultaneous active sessions must be modeled separately.

## Current known architecture

- Next.js frontend hosted on Vercel.
- Node.js API and background Worker hosted on Railway.
- PostgreSQL for durable relational state.
- Redis for cache and shared ephemeral state.
- Socket.IO for Game Hub / realtime interactions.
- Cloudflare media Worker and R2 for user media.
- External ESPN endpoints for sports schedules, scores, team details, and news.
- k6 load tests and GitHub Actions workflows for repeatable staging tests.

The first step is to validate this inventory against the current `main` branch and live staging topology. Keep the existing architecture until measurements show a concrete bottleneck.

## Guardrails

1. All architecture changes and capacity tests begin in staging.
2. No production load tests, production database changes, schema migrations, or production data mutations without explicit authorization.
3. Never read, print, change, or request Railway environment variables, secrets, tokens, or credentials as part of this work.
4. Preserve shared fantasy/bracket league ownership-transfer rules and account deletion guarantees.
5. Do not add ad tracking or behavioral analytics. Any operational telemetry must be privacy-minimized and disclosed appropriately.
6. Avoid premature microservices, sharding, multi-region deployments, or paid infrastructure expansion before benchmark evidence and a cost model justify them.
7. Every load test must have a defined workload, stop conditions, budget ceiling, cleanup plan, and report.

## Phase 28 workstreams

### 28.1 Architecture and workload inventory

- Map frontend routes to API endpoints and backend service modules.
- Map primary entities, high-volume tables, foreign keys, indexes, write paths, and retention/deletion behavior.
- Trace feed reads/writes, comments/reactions, team/news refresh, fantasy/bracket transactions, game state/progress, Game Hub sockets, notifications, and media upload/delete.
- Identify synchronous work on request paths versus worker/background processing.
- Document external-provider dependencies, rate limits, caching, timeouts, and graceful degradation.
- Produce a system context diagram, request/data-flow diagrams, and service ownership map.

### 28.2 Workload model

Define separate scenarios for:
- Registered users, MAU, DAU, peak concurrent sessions, and peak concurrent Game Hub sockets.
- Read/write ratios and peak request rates for feeds, profiles, teams, scores, schedules, news, fantasy, brackets, games, and notifications.
- Feed fan-out, post/comment/reaction bursts, and hot-team / hot-game traffic.
- Media upload/download mix and object-storage/CDN egress.
- Game-session state writes, reconnects, and persistence frequency.
- Seasonal peaks (NFL Sundays, playoffs, March Madness, major live events).

Do not use “one million users” as a single load-test number. Derive concurrency and throughput from explicit activity assumptions and model multiple peak profiles.

### 28.3 Observability and SLO baseline

Collect operationally necessary, privacy-minimized metrics:
- API request volume, p50/p95/p99 latency, error rate, saturation, and route-level breakdown.
- PostgreSQL connection-pool use, query latency, slow queries, locks, transaction duration, storage growth, and backup/restore time.
- Redis memory, hit/miss ratio, evictions, latency, hot keys, and connection count.
- Worker queue depth/age, processing duration, retries, dead-letter count, and idempotency conflicts.
- Socket connections, room fan-out, message delivery latency, reconnects, and disconnects.
- External sports provider latency, error rate, rate limiting, and cache effectiveness.
- Cost by service and workload tier.

Establish proposed SLOs only after baseline measurement. The final SLO document must specify user-visible availability, latency, error-budget policy, recovery objectives (RTO/RPO), alert thresholds, and named operator coverage.

### 28.4 Staging benchmark harness

- Reuse and extend the existing k6 scripts and workflows.
- Separate traffic generation from the system under test; use distributed generators when one generator becomes the bottleneck.
- Generate representative fixtures and realistic hot-key / hot-room distributions.
- Test warm and cold caches, steady-state load, burst traffic, ramp-up, soak, scale-out/in, and controlled dependency failures.
- Record infrastructure utilization alongside request metrics.
- Include mixed workloads; do not infer social/realtime capacity from a read-only feed test.

### 28.5 Deliverables and exit criteria

Phase 28 is complete when the repository contains:
- Current architecture and dependency diagrams.
- Data ownership / hot-table inventory and retention notes.
- Workload assumptions with registered/active/concurrent user distinctions.
- Baseline staging benchmark report with reproducible run commands and artifacts.
- SLO/RTO/RPO and operational stop-condition proposal.
- Cost model for each tested tier and cost per 1,000 active users / concurrent sessions.
- Bottleneck-ranked remediation backlog with evidence and acceptance tests.

## Subsequent phase sequence

| Phase | Focus | Gate |
|---|---|---|
| 29 | Stateless API and horizontally scalable realtime | Multi-replica auth, socket broadcasts, room membership, reconnect and graceful shutdown verified |
| 30 | PostgreSQL, Redis, and feed data paths | Query/pool/cache bottlenecks measured and remediated; no unbounded fan-out |
| 31 | Durable asynchronous processing and provider resilience | Idempotent queues, retries, dead-letter handling, backpressure, graceful provider degradation |
| 32 | Progressive staging capacity tiers | Mixed workload tiers, failure/recovery tests, reproducible reports and cost model |
| 33 | Controlled production scaling | Only after staging gates: canary, autoscaling, alerting, rollback, capacity buffer and incident drills |
| 34+ | Evidence-driven advanced scale | Read replicas, partitioning, sharding, multi-region or service decomposition only when justified |

## Known evidence boundary

Previous project records include successful staging tests up to 250 VUs for a 60-minute mixed/read workload and a separate historical read-only run at 1,250 VUs. These are useful data points, but neither proves million-user capacity, a million concurrent sessions, or full mixed-workload readiness. New reports must preserve the exact workload, run duration, traffic mix, and environment.

## Immediate next actions

1. Inventory current source tree, migrations, indexes, routes, worker jobs, sockets, and k6 scripts.
2. Compare documented architecture with actual staging service topology (without reading secret values).
3. Produce the first endpoint/data-flow map and workload assumptions.
4. Run no new load test until the workload profile, test budget, stop thresholds, and generator capacity are documented.
5. Rank the first three bottlenecks for a focused Phase 29–31 implementation plan.
