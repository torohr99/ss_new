# SportSmack scale program — continuation from Phases 1–24

**Purpose:** Continue from completed foundational work; do not repeat accepted tests.  
**Scope:** Social network, sports scores/news/teams, fantasy football, bracket challenges, profiles/friends, notifications, media, and Game Hub chat. **New arcade/gameplay feature work is excluded** from this scale target and the first mobile release.  
**Tracking:** [Issue #212](https://github.com/torohr99/ss_new/issues/212)

## 1. What is already implemented and should be reused

The saved Phase 1–24 records and repository documents show the following existing work:

- Centralized Prisma client and PostgreSQL-backed authoritative state.
- Shared Redis, Redis-backed rate limiting/cache, Socket.IO Redis adapter, and Redis distributed worker lock.
- HttpOnly `smack_auth` cookie authentication; no JWT in browser localStorage.
- API and Worker separated operationally, with worker lock coordination.
- Two API replicas in production and staging in the later Phase 22–25 deployment baseline.
- Socket.IO WebSocket-only transport for Railway's non-sticky load balancing.
- Per-replica Socket.IO connection/event-loop diagnostics.
- Cross-replica authenticated Game Hub message delivery and persisted chat history integration test.
- 1,000 persistent Socket.IO connections held for 30 minutes in staging, all active at hold end with zero connection errors, reconnects, or unexpected disconnects.
- Feed indexing, Redis cache stampede protection, bounded concurrency on selected external calls, request timeouts, health checks, security hardening, and CI.
- Backup/restore, media delivery/deletion, account lifecycle, privacy, moderation, and operational runbooks hardened in later phases.

Do not re-run the completed 1,000-connection soak, basic health checks, restore exercise, or earlier 100/250-VU acceptance tests merely to regenerate evidence. Reuse the original run IDs, reports, and acceptance docs.

## 2. Evidence boundary — why one million concurrent users is not yet established

Historical Phase 22 records include:
- 1,000 VUs / 30 minutes: p95 85.56 ms, zero failed requests/checks on a clean run.
- 2,000 VUs / 5 minutes: p95 514.73 ms, zero failed requests/checks.
- 3,000 VUs / 2 minutes: p95 8.34 seconds; failed latency target.
- Separate 500-VU run: p95 2.95 seconds, p99 6.25 seconds.
- Separate 1,500-VU run: p95 16.09 seconds, p99 18.14 seconds, zero HTTP failures.
- 1,000 persistent WebSocket connections / 30 minutes: passed, as described above.
- Later Phase 23–25 tests added valuable 250-VU mixed/soak, passive socket, active Game Hub message, recovery, and two-replica evidence.

These are distinct scripts, fixture sizes, durations, and workload mixes. Do not combine them into a synthetic capacity curve. In particular:
- VUs are not equivalent to persistent concurrent users.
- A read-heavy feed workload is not equivalent to a million concurrent authenticated sockets.
- Zero HTTP errors does not mean latency objectives passed.
- The 1,000-socket test does not validate a million-socket Redis pub/sub topology.
- The 250-VU mixed run is later evidence for its defined mix, not a million-concurrency proof.

**Conclusion:** The platform has important scale-enabling foundations and has passed meaningful staging tiers. It is not yet evidenced for one million simultaneous active users or one million concurrent WebSocket connections.

## 3. Remaining work — only material gaps

### Workstream A — Define the actual one-million-concurrent target

Clarify and document whether the target means:
1. one million authenticated users with active HTTP sessions over a time window;
2. one million simultaneously connected clients, most mostly idle;
3. one million concurrently active clients generating requests; or
4. a mixed population, e.g. concurrent web/app sessions plus a smaller active Game Hub socket subset.

Model peak request rate, active sockets, messages/sec, read/write mix, feed fan-out, provider calls, media egress, and seasonal spikes. Define user-visible SLOs and cost ceilings. This is modeling, not a repeat load test.

### Workstream B — Remove current single-service ceilings

The present deployment is a two-replica API plus a single PostgreSQL service and Redis service in one region. The code uses Redis pub/sub for Socket.IO cross-replica coordination. At million-socket scale, Redis connection/memory/bandwidth/pub-sub fanout and network topology become first-order architecture constraints.

Design and implement in staging, with benchmark evidence:
- Dedicated horizontally scalable realtime gateway tier, separated from ordinary REST/API CPU and memory budgets.
- Socket admission controls, connection quotas, heartbeat/reconnect jitter, backpressure, and room fan-out controls.
- Redis topology and pub/sub capacity plan; test whether one Redis instance is viable, and plan sharding/partitioned realtime channels or a managed horizontally scalable broker if not.
- Explicit connection and message budgets per replica, Redis node, and region.
- Graceful drain/rebalance during deploys and node loss; client reconnect/resubscribe without message duplication.
- Durable message history remains in PostgreSQL; ephemeral fanout is not the source of truth.

### Workstream C — Database scale beyond a single writer

Reuse existing query/index/pool work. Do not repeat the old feed profiling unless code/schema/workload changes materially.

- Build connection-budget math for API, realtime, worker, migration, and operator connections.
- Evaluate managed PostgreSQL high availability, read replicas, PgBouncer/transaction pooling compatibility with Prisma, and regional read placement.
- Identify write-hot tables and transaction contention for posts, reactions, chat persistence, fantasy scoring/transactions, and notification state.
- Add read replicas only after routing consistency-sensitive reads correctly.
- Partition/archive only after table growth and query evidence justify it.
- Keep user, league, privacy, moderation, and ownership invariants on authoritative writes.

### Workstream D — Feed and social graph scale

The earlier feed query/index/cache work remains. Focus on the next scale class:
- Bounded fan-out-on-read versus fan-out-on-write/hybrid design.
- Precomputed feed inboxes or candidate sets for high-degree users and hot teams, with privacy/block invalidation.
- Cursor pagination and bounded result sizes across all feed endpoints.
- Cache invalidation/versioning for friendship, block, post privacy, deletion, and moderation changes.
- Rate limiting and abuse protection that remain correct across API replicas.
- Load distribution for hot posts, teams, and live events.

### Workstream E — Durable asynchronous processing

Extend existing Worker/outbox foundations rather than replacing them:
- Durable queue/broker for feed fanout, notifications, sports data refresh, media lifecycle, and other non-interactive work.
- Idempotent consumers, retries, dead-letter queues, backpressure, queue-age SLOs, and replay controls.
- Separate worker pools by workload priority so sports refresh or media processing cannot starve user-facing work.

### Workstream F — Global delivery and regional resilience

- CDN/cache static assets, images, public sports data, and safe read-only content.
- Keep private/authenticated user content access-controlled; do not public-cache it.
- Multi-region active/active or active/passive API/realtime topology only with explicit session, data-consistency, and failover design.
- PostgreSQL replication/failover and Redis regional strategy must be designed together.
- Defer multi-region deployment until the infrastructure plan and budget are approved; current hobby plan and one-region deployment are not the target topology.

## 4. Phased execution from current state

| Continuation | Focus | Deliverable / gate |
|---|---|---|
| 24.1 | Consolidate Phase 1–24 evidence and target definition | Signed workload model, SLOs, exact prior test evidence, no duplicate test runs |
| 24.2 | Realtime million-connection architecture | Realtime gateway/broker design, per-node budgets, failure/reconnect model |
| 24.3 | Database and Redis horizontal architecture | Connection budgets, Postgres HA/read-scale plan, Redis sharding/broker decision |
| 24.4 | Feed/social graph and durable queue architecture | Hybrid feed design, privacy-safe invalidation, queue topology |
| 24.5 | Staging implementation and component-level benchmarks | Only tests that validate new architecture or materially new tiers |
| 24.6 | Progressive mixed-load and resilience gates | Test sockets, message throughput, REST, feeds, fantasy, sports data, and media together |
| 24.7 | Regional scale and production canary | Approved paid infrastructure, rollout/rollback, incident drills, cost acceptance |

This continues the existing Phase 23/24 intent; it does not restart the project at a generic inventory phase.

## 5. New testing policy

Prior tests remain accepted evidence. New tests must answer a specific unresolved question or validate a material architecture change. Each test must state:
- the gap it addresses;
- exact workload and concurrency semantics;
- what prior result it reuses;
- what changes since the prior test;
- generator capacity, service metrics, stop thresholds, and cost;
- success criteria and report location.

Avoid retesting completed lower tiers without a code/topology change or a reproducibility concern.

## 6. Initial engineering priorities

1. Complete the one-million-concurrent workload definition and cost envelope.
2. Design the dedicated realtime tier and Redis/pub-sub scaling path; current single-region, two-API-replica topology is not sufficient evidence.
3. Design PostgreSQL HA/read scaling and connection pooling around the existing Prisma implementation.
4. Design the hybrid social-feed architecture and durable queue extensions.
5. Build mobile against the same API/domain model, without arcade/gameplay features.
6. Stage only the components whose architecture is materially new; do not repeat already-passed tests.
