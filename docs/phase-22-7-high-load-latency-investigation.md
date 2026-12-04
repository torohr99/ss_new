# Phase 22.7 — High-load feed latency investigation

**Status:** planned / ready to execute  
**Branch:** `phase22-7-feed-latency-investigation`  
**Environment:** staging only  
**Production changes:** none authorized or included  
**Predecessor:** Phase 22.6 closeout (PR #35)

## Purpose and decision

The high-load HTTP feed latency issue remains open. The 500-VU and 1,500-VU staging tests breached the existing p95/p99 thresholds despite zero HTTP failures. The 1,500-VU test used the deliberately selected AWS c7i-flex.large generator (2 vCPU / 4 GiB); its output cannot be dismissed as a laptop-only test. The recorded API diagnostics included social-feed requests around 3.1 seconds, with a post fetch around 950 ms, social-graph work around 996 ms, and count aggregation around 1.14 seconds. These are evidence of slow server-side requests, but not yet a root-cause diagnosis.

Phase 22.7 is an evidence-gathering and architecture assessment phase. It must identify which operations dominate under a repeatable staging workload before any query, index, cache, pool, replica, Redis, or Railway changes are proposed. Do not treat the earlier small-data 1,000-VU result or the 1,000-connection Socket.IO soak as proof that the current HTTP feed workload passes.

## Code-path observations to validate, not assumptions

Review of the current `SportSmack/backend/routes/posts.js` shows:

1. Both global and social feed handlers fetch friendship and block relationships for every request.
2. The global feed builds an allowed-user set, excludes blocked users, and includes public posts; its post query combines `user_id` inclusion/exclusion and privacy-related predicates, sorts by descending post ID, and cursor-paginates.
3. The social feed filters posts to the current user plus accepted friends, removes forum posts, sorts by descending post ID, and cursor-paginates.
4. Each feed page fetches at most 15 posts, then performs separate Like and Comment `groupBy` queries in parallel for those post IDs.
5. The Prisma schema currently has `Post(user_id)`, `Post(user_id, id)`, `Post(created_at)`, `Like(post_id)`, and `Comment(post_id, created_at)` indexes, among others.

These observations identify profiling targets only. They do not prove that any particular query, index, or design is the bottleneck. In particular, do not remove relationship/privacy checks or change visibility semantics as a performance shortcut.

## Work plan

### 22.7.1 — Establish a clean, comparable staging baseline

- Confirm the deployed staging API commit SHA and that API, Worker, PostgreSQL, Redis, and frontend are healthy.
- Confirm the Phase 22.2 synthetic fixture is absent before testing. If realistic data is needed, recreate it only through the guarded fixture script against the staging project, then clean it up and verify the deletion counts. Never point fixture commands at production.
- Use the same feed script revision, 15-post page size, account count, ramp, duration, and test data for comparisons.
- Do not overlap HTTP feed tests with Socket.IO tests or deployments.
- Begin with the managed k6 plan's available 100-VU ceiling (if still available) as a low-cost diagnostic run. Do not provision another paid EC2 generator or purchase a higher k6 tier without reviewing the expected cost and obtaining operator approval.
- Record the exact test window, commit SHA, achieved VUs, requests/sec, p50/p90/p95/p99, failure rate, checks, and each Railway service's time-series metrics.

### 22.7.2 — Capture per-operation server evidence

- Keep the default `FEED_DIAGNOSTICS_SLOW_MS` threshold (250 ms) for the first controlled run. If the run produces too few diagnostic samples, temporarily lower it only for a short, bounded staging test; restore the variable to unset afterward and redeploy staging.
- Export the `feed_diagnostics` records for the exact run window, separating global and social feed records and grouping by API replica.
- Compare request duration with friendship query, block query, post fetch, like count, comment count, and social-graph durations. Do not add overlapping wall-clock timings as if they were sequential.
- Capture per-replica API CPU/memory and request metrics alongside PostgreSQL CPU, connections, waits, query statistics, temporary files, and Redis metrics.
- Take before/after snapshots of `pg_stat_statements` and compare deltas for the test window. Do not reset shared production or staging statistics just to make a report easier.
- Check whether latency is concentrated on one replica, one feed route, a particular query family, or a resource. Distinguish database execution time from Prisma/client/connection-pool wait time and network/response time.

### 22.7.3 — Inspect query plans using staging data

- Identify the exact SELECT statements behind the slow feed operations from safe Prisma/PostgreSQL query diagnostics. Do not log bind values, credentials, post text, user identifiers, or other personal data.
- Run read-only `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for representative feed SELECTs against staging only, using the same predicates and representative cardinalities. Capture planning time, execution time, rows examined/returned, sort method, buffer hits/reads, and loops.
- Inspect the friendship and block lookups, post-page selection, Like grouping, and Comment grouping separately.
- Compare the global and social feed plans. Check whether the planner uses the existing composite indexes, whether it scans/sorts a large candidate set to return 15 posts, and whether counts touch only the page's post IDs.
- Do not run write statements with `EXPLAIN ANALYZE`. Do not create/drop indexes or run schema migrations in this diagnostic subphase.

### 22.7.4 — Produce a root-cause decision record

For every suspected bottleneck, record:
- Evidence and exact test window.
- Affected route and operation.
- Whether it is CPU, SQL execution, connection-pool wait, network, or generator constrained.
- Query plan / pg_stat_statements evidence where relevant.
- Expected benefit, correctness/privacy risks, rollback approach, and a measurable acceptance test.

Rank only evidence-supported changes. Candidate areas may include feed query shape, page-limited count aggregation, relationship lookup strategy, cacheability of safe data, or database indexing—but no candidate is approved until measured evidence supports it. Any caching proposal must explicitly preserve post privacy, blocks, friendship changes, and invalidation correctness.

## Safety and stop conditions

- Staging API and staging database only. Never use production credentials, URLs, or data for this phase.
- Do not run Prisma `db push`, `migrate dev`, or destructive SQL. No schema changes are part of Phase 22.7's initial diagnostic scope.
- Do not raise Railway resource limits, change pool sizes, add replicas, change Redis topology, or change PostgreSQL settings during measurement.
- Do not expose test passwords, load-test secrets, database URLs, user IDs, post contents, or raw SQL bind values in logs or documentation.
- Stop a test if staging becomes unhealthy, HTTP failures reach 1%, p95 reaches 2 seconds, p99 reaches 5 seconds, a service restarts/OOMs, or database/Redis pressure appears. A threshold failure is a stop-and-investigate result.
- Do not run a higher-VU test until the generator has independently demonstrated sufficient CPU, memory, and network headroom.
- Keep production unchanged throughout Phases 22.7 and 22.8.

## Deliverables and exit criteria

Phase 22.7 is complete when:
1. A reproducible staging workload and exact deployment/data baseline are recorded.
2. Per-operation feed diagnostics are captured during that workload.
3. The dominant source(s) of latency are supported by server metrics and, where relevant, query-plan evidence—or the evidence clearly shows the bottleneck lies outside the database/application query path.
4. A ranked, risk-assessed Phase 22.8 optimization plan has measurable acceptance criteria.
5. No unsupported performance claims are made.

Phase 22.7 does **not** require a latency improvement or a production deployment. Those belong to Phase 22.8 and Phase 22.9 respectively.
