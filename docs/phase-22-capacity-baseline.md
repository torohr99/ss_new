# Phase 22 — Capacity Baseline and Horizontal Scaling

**Status:** 22.1 and 22.2 complete; 22.3 in progress  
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

### Source audit and implementation

- The API uses WebSocket-only Socket.IO transport and the `@socket.io/redis-adapter` with dedicated Redis publisher/subscriber clients. Keep this topology unchanged until measurements identify a limitation.
- Chat authentication middleware runs first and loads the user once. The fantasy middleware checks `socket.user` and skips its own authentication/database lookup when chat middleware has already authenticated the socket; there is not currently a duplicate per-connection user lookup.
- The `join_game` handler previously joined the room before checking the league and loading game/history state. Room membership now occurs only after that processing succeeds, preventing rejected/failed joins from remaining in a broadcast room.
- New `lib/socketDiagnostics.js` records active connections, cumulative connects/disconnects, replica identity, event-loop delay percentiles/max, RSS, and heap usage. It emits one low-cardinality operational summary per minute while connections or connection activity exist; it does not log user IDs, usernames, socket IDs, cookies, tokens, or message content.
- Each socket receives a `server_info` event containing only its API replica ID. This is already exposed in the HTTP `X-Replica-ID` response header and allows the staging harness to count connected sockets per replica.
- `tests/socketDiagnostics.js` covers active connection accounting, replica identity, and privacy-safe logging. `tests/chatRoomMembership.js` verifies unsupported leagues and failed game-history retrieval never add a socket to a room, while a successfully processed join does.
- `scripts/phase22SocketLoad.js` is a Node/socket.io-client persistent-connection harness. It is hard-restricted to the exact staging API host and staging frontend origin, authenticates through the real `smack_auth` cookie, and reports connection success, unexpected disconnects, per-replica distribution, connect latency, generator event-loop delay, and generator memory. It does not join rooms or send messages.

### Execution sequence

Run persistent connections in stages: 100 (3-minute hold), 250 (3-minute hold), 500 (5-minute hold), 1,000 (5-minute hold), then a 1,000-connection / 30-minute soak. Increase only after inspecting the preceding result. The load generator's own RSS and event-loop delay must be reviewed so it is not mistaken for API capacity.

After connection capacity is characterized, separately test authorized room joins, cross-replica message fan-out, reconnect recovery, and persistence. Room tests must identify clients on distinct replicas using `server_info`, verify exactly one broadcast per recipient, and compare the persisted message after reconnect. Do not mix expensive ESPN/game-join work into the pure connection-capacity run.

Initial pass criteria: at least 99% connection success, no unexpected sustained disconnects, no API restarts or Redis/database errors, and successful cross-replica delivery with no missing/duplicate events. Capture each API replica separately, plus Redis Pub/Sub and generator metrics. No Railway pool, replica, Redis, or plan changes are justified until a measured bottleneck appears.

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


## 22.1 — Operator measurements received (2026-11-30)

### PostgreSQL staging snapshot

- `max_connections = 100`.
- `pg_stat_activity`: 14 total rows: 8 with `state IS NULL` (background processes), 5 idle, and 1 active.
- The six ordinary client sessions are well below the configured ceiling at idle.
- All eight null-state rows had no database/application name in the grouped output; the six ordinary sessions were associated with database `railway`.
- Earlier top-20 index-stat output showed zero scans for the listed indexes. This is not evidence that indexes are unused until the statistics reset time and representative workload are known.
- Still required: `pg_stat_database.stats_reset`, table/index sizes, and query plans from representative staging feed queries.

### Redis staging snapshot

- Redis 8.2.11, standalone, uptime approximately 11.8 days.
- `used_memory=7.12 MB`; historical peak approximately 19.53 MB; `maxmemory=0`, policy `noeviction`.
- 9 connected clients, 2 Pub/Sub clients, 0 blocked clients.
- 0 evicted keys, 0 rejected connections, 0 slowlog entries, and `LATENCY LATEST` returned no recorded events.
- RDB persistence is enabled with `save 60 1`; AOF is disabled. Redis reports 14,501 RDB saves and 14,495 forks. Over the reported uptime this averages roughly one save per 70 seconds. This deserves observation during load testing, but is not proof of a bottleneck. Do not change persistence policy without an explicit durability/latency decision.
- The empty latency result is not a guarantee that all commands are fast; Redis latency-monitor configuration and the slow-log threshold affect what is recorded.

### Pool and deployment baseline

- Staging API and Worker `DATABASE_URL` both retain `connection_limit=3&pool_timeout=20`.
- With 2 API replicas and 1 Worker replica, the configured Prisma pool budget is approximately 9 connections, assuming one Prisma pool per process. Add migrations/admin/monitoring and other clients separately.
- Production API source commit: `757fbc4c5693d4c7ac580afd418b2ffa31e35933`.
- Staging API source commit: `7f478628dd04d29b87bc1cead02d304ea87bc9c5`.
- A GitHub compare of those refs reports the histories as diverged (2 commits ahead and 7 behind relative to their merge base), not a simple one-commit linear advance. Keep staging isolated; inspect its unique commits and ancestry before any branch synchronization. Do not merge or rebase staging as part of this audit.

### Initial source-level feed findings (hypotheses, not yet measured bottlenecks)

Review of `SportSmack/backend/routes/posts.js` on the Phase 22 branch shows that both global and social feed requests:
1. Fetch friendship and block relationships in two parallel Prisma operations.
2. Build the permitted user set in application memory.
3. Fetch the page of posts.
4. Run separate grouped-count queries for likes and comments on the returned page.

That is up to five Prisma database operations per feed request (two graph reads, one post query, and two count queries; the count queries run in parallel). The route calculates social-graph and post/count elapsed times, but those measurements are not currently emitted as structured diagnostics. The server already emits generic slow-API warnings at 1,500 ms and Prisma emits slow-query warnings at 500 ms, but the two logs are not correlated by request or feed stage.

Potential optimization candidates are therefore:
- Measure the graph-read stage separately from the post/count stage.
- Separate post retrieval time from likes/comments aggregation time.
- Inspect actual SQL plans and index use before changing query shape or indexes.
- Consider a bounded cache for graph reads only if measurements justify it and invalidation can preserve immediate block/privacy semantics.

No feed query, cache, index, pool, Redis, replica, or Railway resource change is approved by this audit alone.

## Remaining 22.1 exit criteria

1. Record `pg_stat_database.stats_reset` and confirm the meaning/time window of index statistics.
2. Capture representative staging feed SQL plans with `EXPLAIN (ANALYZE, BUFFERS)`.
3. Capture per-replica API and PostgreSQL/Redis metrics during a controlled 500- or 1,000-VU staging run; do not repeat 3k yet.
4. Correlate endpoint-level feed timing with SQL timing and k6 results.
5. Identify the first measured saturation point before changing infrastructure.


## Guardrails

- Staging first; no production load tests without explicit planning and approval.
- No production database resets, `db push`, or `migrate dev`.
- No broad cache that can leak private posts, activity, or blocked-user data.
- No increasing pool sizes or replicas without connection-budget calculations.
- Preserve the current successful 1k/30m and 2k/5m baselines.
- Record code SHA, test script SHA, k6 version, VU profile, duration, thresholds, and resource graphs for each result.


## 22.1 implementation: feed diagnostics

The feed routes now emit a structured warning only when an individual feed request
takes at least 250 ms (configurable with `FEED_DIAGNOSTICS_SLOW_MS`, accepted
range 50–10,000 ms). The event records feed type, request/replica identifiers,
social-graph duration, post-fetch duration, count-aggregation duration, total
duration, and result/relationship counts. It deliberately excludes user IDs,
post content, SQL, and request payloads.

This instrumentation does not change feed filtering, privacy rules, pagination,
query shape, or response JSON. It separates the post fetch from the two parallel
like/comment groupBy aggregations. Requests below the threshold produce no
additional feed log entries.

Validation: `npm run test:feed-diagnostics`. After staging deployment, run
representative authenticated global and social feed traffic and compare the
stage timings with Railway per-replica CPU/memory and PostgreSQL metrics. The
staging dataset currently contains only 4 posts, 1 friendship, 0 blocks, 1 like,
and 1 comment; query-plan and capacity conclusions must not be generalized to
production-scale data from this fixture.


## 22.2 — Query statistics and representative data requirement (2026-11-30)

The staging `pg_stat_statements` extension was created successfully. The first query-level report shows:

| Statement class | Calls | Total execution | Mean | Maximum |
|---|---:|---:|---:|---:|
| Global/public post selection | 1,067,210 | 33,769.81 ms | 0.03 ms | 12.15 ms |
| Friendship graph lookup | 2,138,051 | 23,883.75 ms | 0.01 ms | 15.43 ms |
| Block graph lookup | 2,138,051 | 21,981.44 ms | 0.01 ms | 11.86 ms |
| Social post selection | 1,067,148 | 8,104.68 ms | 0.01 ms | 7.67 ms |
| Like aggregation | 3,670 | 96.52 ms | 0.03 ms | 0.83 ms |
| Comment aggregation | 3,670 | 93.43 ms | 0.03 ms | 0.92 ms |

These statistics are cumulative since the extension was enabled, not an isolated measurement of one k6 run. They show that the current feed SQL is inexpensive on the tiny staging dataset; they do not establish behavior with production-scale rows. The large call counts also reflect repeated requests, not slow individual executions. No index or query-shape change is justified from these measurements alone.

### 22.2 — Controlled synthetic feed fixture

A staging-only script is being added to create a recognizable, removable dataset:
- 1,000 synthetic users;
- 50,000 posts;
- 10,000 accepted friendships;
- 500 directed blocks;
- 250,000 likes;
- 50,000 comments.

All fixture users use the `ss22fixture_` username/email namespace and the reserved `.invalid` email domain. Fixture accounts have deliberately unusable password hashes. Cleanup identifies only this exact namespace, removes dependent likes/comments, friendships/blocks, posts, and then fixture users. It does not reset the database or touch existing application accounts/posts.

The script requires explicit staging target, hostname, and command-line confirmation. Before running it, the operator must copy the staging database URL into the shell and set the expected hostname from that URL; never use production connection details. It is not a migration and is not part of application startup/deployment.

After seeding, capture table counts and run representative `EXPLAIN (ANALYZE, BUFFERS)` queries for:
1. accepted friendships for one fixture user;
2. blocks where the fixture user is blocker or blocked;
3. global/public feed selection with privacy and forum filtering;
4. social feed selection for the fixture user's accepted graph;
5. grouped likes and comments for a 15-post page.

Record plans before considering indexes or query rewrites. Run a 500–1,000 VU staging test against this larger dataset and compare p50/p95/p99, feed diagnostics, PostgreSQL CPU/latency/connections, API replica CPU/memory, and Redis metrics. Do not run 3k/5k/10k until the representative-data baseline is stable and the k6 generator is measured.


## 22.2 — Completion record

The staging fixture was seeded with 1,000 synthetic users, 50,000 posts, 10,000 accepted friendships, 500 blocks, 250,000 likes, and 50,000 comments. Twenty-five authenticated load-test accounts were connected to 500 fixture friendships and 50 fixture blocks to exercise representative social graphs without making fixture accounts login-capable.

The 1,000-VU / 5-minute ramped staging feed test passed: 78,437 HTTP requests, 0% failures, 196,080 checks with 100% success, p95 1.29 seconds, p99 2.05 seconds, and max 3.86 seconds. API CPU peaked at 2.23 and 1.27 vCPU against 8-vCPU per-replica ceilings; API memory peaked at 289 and 286 MB. PostgreSQL peaked at 0.44 vCPU; Redis peaked at 0.01 vCPU. No resource saturation, connection exhaustion, or database/Redis errors were observed.

Slow social-feed diagnostics showed most measured handler time in social-graph/Prisma round trips rather than raw PostgreSQL execution. Representative SQL plans were fast (sub-millisecond for the individual graph/count plans and approximately 2.24 ms for the inspected social-feed plan). The plan's join-filter behavior is retained as a future measurement candidate, not changed without more evidence.

Conclusion: 22.2 is complete. No query/index, pool, Redis, replica, or Railway plan changes were warranted by the measured evidence. Preserve the fixture until the separate room-delivery tests are complete; remove it later only with the staging-only fixture cleanup command.
