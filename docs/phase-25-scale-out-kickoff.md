# Phase 25 — measured growth and scale-out program

**Kickoff date:** 2026-12-12  
**Status:** Started — architecture inventory and evidence baseline documented; no infrastructure changes authorized or made.  
**Primary environment:** staging for experiments; production telemetry only for passive observation.  
**Incremental monthly spending authorization:** no additional spend is approved yet; the operator is open to a costed proposal and must explicitly approve any increase before it is incurred.  
**Long-term aspiration:** support a million-plus concurrent-user product; this is an architecture objective, not a current capacity claim.

## 1. Operating constraints and decision rules

1. The operator has now explicitly authorized a bounded production pilot and/or production load test in principle. This is not blanket authorization for an unbounded run: first document and agree audience, workload, hard traffic/user caps, monitoring, rollback, operator coverage, and a cost ceiling. No production load test or pilot traffic begins until that run plan is finalized and confirmed. Destructive tests, database changes, schema migrations, and broad launch still require separate explicit approval.
2. Do not inspect, export, request, or modify Railway variables or secret values. Use existing safe service metrics, health endpoints, deployment metadata, and operator-supplied evidence.
3. No additional paid service, plan upgrade, external load generator, observability product, or recurring spend. Existing project baseline spend is not an authorization to increase it.
4. Do not change API/Worker replica counts, pool sizes, Redis topology, database topology, regions, or service architecture merely to pursue a target number. Require a named bottleneck, an expected benefit, a rollback plan, and staging evidence first.
5. Keep production on main and staging on staging. All load and recovery tests stay on staging and use narrowly scoped test data.
6. Every capacity statement must identify the workload, topology, duration, data shape, generator, account pool, deployment SHA, and telemetry gaps. VUs, accounts, sockets, active senders, and unique humans are separate quantities.
7. A phase gate may be marked complete only with a dated evidence record, code/deployment SHA where relevant, reproducible commands, outcome, and explicit limitations.

## 2. Starting architecture inventory (2026-12-12)

| Layer | Current known design | Phase 25 treatment |
|---|---|---|
| Web frontend | Next.js frontend deployed through Vercel; public landing/editorial pages and authenticated application routes | Observe request volume, bandwidth, cache behavior, build/deploy provenance, and frontend performance; no plan upgrade |
| API | Node.js/Express + Socket.IO, currently two Railway API replicas in each environment | Keep stateless HTTP handlers; measure each replica separately; prove drain/reconnect/failover before increasing scale |
| Realtime | WebSocket-only Socket.IO transport with Redis adapter and per-replica diagnostics | Measure passive connections separately from active senders, room fan-out, event rate, reconnect bursts, and adapter behavior |
| Database | PostgreSQL with Prisma; API pool size 10 per staging API process in the Phase 23 validated profile; Worker pool 3 | Budget connections across all replicas and jobs; use query/pool evidence before read replicas, partitioning, or indexes |
| Cache/pub-sub | Redis shared by API, Socket.IO adapter, and Worker paths | Measure command latency, Pub/Sub fan-out, client count, memory, reconnect and backpressure; do not shard without evidence |
| Background work | Separate Worker service | Keep asynchronous work off request paths; measure queue age/depth, retries, idempotency and dead-letter behavior where applicable |
| Media | Cloudflare Worker and R2 object storage | Measure delivery/cache hit/egress and keep post-image authorization independent from profile-image public-by-URL behavior |
| Hosting/billing | Railway Hobby for API/Worker/Postgres/Redis; Vercel frontend; Cloudflare Worker/R2 | Existing bill is the baseline only; no new service or spend authorized |

This inventory is based on the current repository and prior staging/production operational evidence. It is not a live audit of provider settings or environment variables. Confirm provider plan limits and current service topology in the dashboards before any future change; do not infer limits from old screenshots or snapshots.

## 3. Validated capacity evidence carried forward

### HTTP feed-read profile

Two comparable 1,250-VU staging runs passed with 25 shared authenticated test accounts:

| Run | Requests | Throughput | p95 | p99 | HTTP failures |
|---|---:|---:|---:|---:|---:|
| #48441265015 | 837,443 | 449.9 req/s | 53.63 ms | 86.66 ms | 0% |
| #48450454186 | 804,791 | 431.76 req/s | 140.32 ms | 211.83 ms | 0% |

These are two runs of the specific read-only feed scenario. The 25-account pool was reused across VUs. They do not represent 1,250 unique users, a mixed workload, or 1,250 sockets.

### Realtime and mixed profile

- Run #48327446138: 250 authenticated passive sockets held for 10 minutes with zero disconnects.
- Run #48431092053: planned staging API scale 2→1→2 during a 250-socket hold; 250/250 remained healthy with zero reported connection errors, unexpected disconnects, or reconnects. This is graceful scale behavior, not abrupt crash failover.
- Run #48327446138 Stage B mixed profile: 250 HTTP VUs generated 91,313 requests at 94.83 req/s, p95 114.94 ms / p99 174.81 ms, zero HTTP failures; 250 passive sockets; and 10 active Game Hub room sockets with one sender and 20 messages. Each message reached all room sockets exactly once and persisted once.

These are separate bounded experiments and must not be summed into a single concurrent-user claim.

### Historical operating-cost reference

The recorded Railway usage for 2026-11-05 through 2026-12-05 was $6.56 production and $2.97 staging ($9.53 combined), with no backup usage charge in that period. This is historical usage, not a forecast or an approved budget. The operator has clarified that $0/month is not necessarily an absolute ceiling. No additional recurring spend is approved yet: any forecasted overage, plan upgrade, paid tool, or recurring service must be costed and presented for explicit approval before execution. Historical spend of $9.53 combined is context only, not a forecast or an approved budget.

## 4. Phase 25 workstreams and gates

| Workstream | Objective | First deliverables | Exit evidence |
|---|---|---|---|
| 25.1 Demand and workload definition | Define what "concurrent" means for SportSmack | Metric dictionary for DAU/WAU/MAU, peak authenticated sessions, HTTP RPS by route, active sockets, active senders, room-size distribution, messages/sec, media bytes, queue age, and geography | Instrumentation tested for correctness, bounded cardinality, privacy, and overhead; real-user metrics reported separately from synthetic tests |
| 25.2 Runtime observability | Identify which layer saturates first | Per-replica API CPU/RAM/event-loop/in-flight requests; route latency/error rate; pool acquisition wait and DB connections; Redis command/PubSub health; Worker queue age/retries; media/cache/egress | Correlated timestamped telemetry across generator, API replicas, DB, Redis, Worker, and edge; missing data explicitly labeled unknown |
| 25.3 Scale triggers and guardrails | Avoid reactive or unbounded scale-out | Initial trigger matrix tied to SLOs, sustained duration, headroom, budget, and rollback | Each trigger has owner, action, spend impact, maximum scale, and rollback; no automatic paid scale-up until a specific budget is approved |
| 25.4 API horizontal scaling | Establish safe stateless API scale-out | Replica budget model including per-process Prisma/Redis clients, rate limits, load-balancer distribution, graceful drain, deployment rollout | Staging scale-out/in with representative mixed traffic, per-replica distribution, DB/Redis connection headroom, and recovery evidence |
| 25.5 Realtime scaling | Separate connection density from active fan-out | Socket lifecycle, room ownership, sender rates, fan-out amplification, reconnect-storm and adapter telemetry | Intermediate socket tiers with representative room-size skew, active senders, cross-node exactly-once behavior, reconnect and failure recovery |
| 25.6 Data and cache scaling | Keep PostgreSQL and Redis safe as traffic grows | Connection budget, query inventory, read/write ratios, hot-key and Pub/Sub model, consistency/invalidation requirements | Measured bottleneck and query plans before read replicas, partitioning, cache changes, Redis sharding or managed messaging |
| 25.7 Async and media scaling | Isolate slow/variable work from request latency | Worker queue inventory, retry/idempotency/backpressure model, media bandwidth/cache metrics | Bounded queues, retry/dead-letter behavior, throughput and recovery evidence, cost per operation |
| 25.8 Growth-tier validation | Build a defensible capacity curve | Repeatable staging workload profiles, distributed generator qualification, representative synthetic identities/data | Tier-by-tier HTTP, socket, active-sender, mixed, and failure tests; results and cost per workload; no linear extrapolation |
| 25.9 Regional and partitioning strategy | Plan beyond a single region | Data residency/consistency, room partitioning, regional routing, failover and staffing tradeoffs | Architecture decision records and a costed proof-of-concept only after intermediate single-region gates |

## 5. Proposed measurement sequence

1. Reconcile existing metrics and instrumentation gaps without changing infrastructure.
2. Define realistic product workload mixes from observed or explicitly approved assumptions: read/write ratio, feed refresh cadence, post/comment rate, active sender percentage, room-size distribution, media usage, and peak-time concentration.
3. Verify the generator can sustain each profile and capture its own CPU, memory, sockets, file descriptors, network and event-loop delay.
4. Repeat the existing validated baseline only when needed to detect regression; do not rerun high-volume tests merely to create activity.
5. For a new tier, begin with a short staging-only validation, inspect every layer, then extend duration only after the preceding gate passes.
6. Test HTTP, passive sockets, active senders, and mixed journeys independently before combining them.
7. At each tier, test controlled scale-in/out, single-instance failure, dependency interruption, reconnect, room rejoin, exactly-once delivery, and persisted history where authorized.
8. Stop increasing load when the generator, provider limit, DB/Redis headroom, latency/error SLO, or spend guardrail is reached.

No new load tier is approved by this kickoff document. Each higher tier requires a written run plan and operator approval, even if the test uses staging.

## 6. Initial scale-trigger framework (proposed, not activated)

Use the Phase 23 objectives as starting SLOs, not as automatic scale commands:

- API availability objective: 99.9%.
- Normal API/feed latency objective: p95 ≤500 ms and p99 ≤1,000 ms.
- API 5xx objective: below 0.5% over the defined rolling window.
- PostgreSQL connections: investigate above 80% of configured maximum; correlate with pool wait and query latency.
- Prisma pool acquisition: investigate p95 wait above 50 ms or a persistent queue.
- Socket unexpected disconnects: investigate above 5% of connected clients in five minutes; measure reconnect p95.
- Redis: dependency failures, Pub/Sub latency, client count, memory, evictions and reconnects.
- Worker: oldest-job age, queue depth, retry rate and dead-letter count.
- Cost: compare actual billable usage to the approved budget; under the current policy, any expected incremental recurring spend above $0 is a stop-and-ask condition.

A threshold breach should first trigger diagnosis and load shedding/rate limiting where appropriate. It must not silently increase paid resources. Autoscaling, if ever introduced, must have explicit min/max bounds, cooldown, budget enforcement, and a tested manual override/rollback.

## 7. Architecture decisions — initial records

### ADR-25-001: Keep REST API and Socket.IO co-located for now

**Decision:** retain the current API + Socket.IO process topology until telemetry shows event-loop/CPU or connection-density interference.  
**Reason:** existing tests prove bounded workloads, but do not show a current need for a separate realtime fleet. Premature service separation adds deployment, networking, authentication, observability and cost complexity.  
**Revisit when:** mixed tests show persistent resource contention, uneven replica distribution, or an unacceptable failure blast radius.

### ADR-25-002: Preserve PostgreSQL and Redis topology until measured

**Decision:** no read replica, database partitioning, Redis sharding, or managed Pub/Sub migration in the kickoff.  
**Reason:** Phase 23 feed tests passed with the current staging pool adjustment; the available evidence does not identify a current DB/Redis saturation limit for the validated workload.  
**Revisit when:** query-level timing, pool waits, connection budgets, Pub/Sub latency, memory, or recovery evidence demonstrates a specific bottleneck.

### ADR-25-003: No automatic paid scale-out under the $0 incremental ceiling

**Decision:** no new paid resource or automatic scale-up that can create incremental recurring spend.  
**Reason:** explicit operator budget constraint.  
**Revisit when:** operator explicitly changes the budget and approves a costed capacity plan.

## 8. Risks and unresolved inputs

- Real DAU/MAU, peak authenticated sessions, active-sender share, room-size distribution, geographic distribution, media bandwidth, and product growth curve are not yet measured.
- Existing load tests use a 25-account shared pool; future tests need representative identity/data isolation and account lifecycle controls.
- 250 passive sockets and a 10-socket active Game Hub test do not establish high-rate realtime fan-out capacity.
- Existing Railway metrics snapshots and a single historical billing period are insufficient for a reliable monthly scale cost forecast.
- The current Hobby/Vercel/Cloudflare setup is not a certified million-concurrency architecture. Multi-region, data partitioning, operational staffing, and provider fit remain future design work.
- No capacity estimate for 25k, 50k, 100k, or 1M concurrent users/connections is currently supported.

## 9. Change and evidence log

| Date | Change | Evidence / reference | Decision |
|---|---|---|---|
| 2026-12-12 | Phase 25 kickoff; current architecture, Phase 23 workload evidence, budget constraints, workstreams and initial ADRs recorded | Phase 23 roadmap; runs #48441265015, #48450454186, #48327446138, #48431092053 | Documentation-only kickoff; no infrastructure or production change |

## 10. Phase 25 completion criteria

Phase 25 is not complete until the platform has a demand-based workload model, tested and privacy-safe instrumentation, explicit capacity and spend guardrails, repeatable tiered HTTP/realtime/mixed tests, validated scale-in/out and failure recovery, measured cost per workload tier, and documented regional/partitioning decisions. A million-user claim requires representative multi-region proof and cannot be inferred from the existing 1,250-VU feed tests.


## 11. Source-level observability audit — 2026-12-12

This is a read-only source review of the staging branch; it does not inspect provider settings, environment-variable values, or production data.

| Component | Existing implementation | Gap / Phase 25 action |
|---|---|---|
| API request metrics | Process-local counters for total requests, 5xx count, status-code counts, requests taking at least 500 ms, total/average duration and process memory | Counters reset on process restart; average latency is not p50/p95/p99; there is no route-level dimension or cross-replica aggregation in this module. The admin metrics endpoint is protected and returns one process snapshot. Design a safe aggregation/reporting path before relying on these counters for SLOs. |
| API runtime / sockets | Per-replica log snapshots at roughly 60-second intervals when traffic or pressure exists: active sockets, cumulative and interval connects/disconnects, active HTTP requests, event-loop delay p50/p95/max, event-loop utilization, process CPU, RSS and heap | Useful per-replica diagnostic foundation. Need durable time-series retention/correlation and alert ownership; keep logs low-cardinality and free of user/socket identifiers. |
| Prisma pool | Optional per-replica counters, gauges and wait/duration histograms every 10 seconds; source requires explicit staging guard conditions and a supported Prisma metrics API | It is intentionally not always on. Preserve staging-only gating; do not enable production diagnostics or inspect/change environment variables as part of this kickoff. Include connection budget and missing-sample reporting in future run artifacts. |
| Worker | Single-active-worker lock with renewal; runs live-game processing, fantasy scheduling and pending chat-report processing; chat report work is polled every 30 seconds | Source review did not identify a unified queue-age/depth/retry/dead-letter metrics surface. Inventory each scheduler's own state and expose bounded operational metrics before treating worker lag as measurable. |
| Redis | Shared command client, Socket.IO publisher/subscriber clients, Worker command/emitter clients, Redis-backed rate-limit stores and worker lock | Need per-role client counts, command latency, Pub/Sub publish/fanout, reconnects, memory and eviction telemetry correlated to the same UTC window. |
| PostgreSQL | Prisma query timing logs at a 500 ms threshold; Prisma pool diagnostics are optional/staging guarded; application uses pooled connections | Need query-class/route correlation without SQL parameters or personal data, pool-wait percentiles, connection-budget accounting across API/Worker/admin/migration clients, and measured plans for hot queries. |
| Admin metrics access | GET /api/admin/metrics requires authentication and ADMIN role; response is a single process-local snapshot | This endpoint is not an unauthenticated public telemetry feed and does not aggregate both API replicas. A moderator account is not a prerequisite for ordinary Phase 25 source review, but will be needed for the UI moderation test. |

### Immediate 25.1 implementation order

1. Define a metric dictionary and source/owner for every metric before adding more counters.
2. Decide how to aggregate per-replica logs and process-local snapshots using existing no-cost platform capabilities; document retention and alert limitations.
3. Add route labels only from a fixed allowlist (not arbitrary URL paths), and never log user IDs, emails, tokens, message/post content, SQL parameters or raw IP addresses.
4. Add worker and Redis health/lag metrics only where the underlying scheduler/queue semantics support an accurate measurement; do not invent a queue depth for timer-driven work.
5. Add tests for bounded cardinality, reset behavior, replica attribution, and zero sensitive-data logging.
6. Validate the overhead under the existing staging baseline before considering any higher load tier.

No instrumentation code, provider configuration, or service topology was changed by this audit.


## 12. Phase 25.1 implementation update — 2026-12-12

The first bounded API metrics increment is implemented on branch `phase25-1-api-metrics-contract`:

- Replaced average-only latency visibility with a fixed, process-local latency histogram using 10, 25, 50, 100, 250, 500, 1,000, 2,500, 5,000 ms and +Inf buckets.
- Exposes p50/p95/p99 **upper-bound estimates** derived from those buckets; values above 5,000 ms are reported as an overflow (`null` percentile bound), not fabricated as an exact quantile.
- Adds a replica identifier from the existing Railway/Render runtime identity, with a local fallback.
- Retains process-local request/error/status/slow-request counters and memory snapshot.
- Adds tests for histogram bucket accumulation, percentile-bound semantics, invalid-duration normalization, bounded status labels, empty snapshots and replica attribution.
- Adds `npm run test:metrics` to backend CI.

Privacy/cardinality properties: no request URL, route, user ID, email, token, IP, post/comment/message content or SQL data is captured by this metrics module. Histogram dimensions are fixed; status-code keys are bounded by HTTP status values. The counters reset on process restart and remain per-replica; this is not a durable cross-replica time series.

**Validation status:** superseded by the merged PR #119. Backend/frontend/Worker CI and staging smoke passed; the staging API was subsequently deployed successfully at merge commit 25147fded534e52df8a925f8f7c838767111f455. No production deployment, provider setting, environment variable, or infrastructure topology was changed.

### Remaining 25.1 tasks

1. Inspect the deployed ADMIN-protected metrics endpoint from an authenticated staging session and confirm replica attribution and route-group values; confirm any displayed percentile values are labeled as histogram upper bounds.
2. Define a no-cost aggregation/retention path using existing Railway metrics/logs without accessing variables or adding a paid service.
3. Add cross-replica and restart-window interpretation to the runbook.
4. Measure metrics overhead on the existing staging profile using a bounded no-new-load test or ordinary traffic observation; request approval before any additional load tier.


### 25.1 follow-on — fixed route-group counters

The implementation now also records request counts by a fixed allowlist of HTTP method + API mount prefix (for example, `GET /api/posts`). Unknown methods are normalized to `OTHER`; unknown paths collapse to a bounded fallback group. Raw paths, path parameters, query strings, usernames, IDs, and content are never returned as metric labels. The group count is therefore bounded by the finite method and prefix lists. Tests explicitly pass fake numeric IDs and arbitrary suffixes and verify they never appear in the snapshot.

This is still process-local, cumulative since process start, and exposed only through the existing ADMIN-protected metrics endpoint. It does not yet provide rolling windows, cross-replica aggregation, durable retention, or SLO alerting.


## 13. Current 25.1 implementation scope and verification boundary

The PR now records both fixed latency buckets and fixed method/API-prefix request groups. The server passes only the request method and path to the metrics service; the service emits a finite set of normalized labels and never serializes the original path. The existing `GET /api/admin/metrics` route remains behind both authentication and ADMIN authorization. The new histogram/route-group values are process-local and cumulative since process start; there is no durable aggregation or time-window rollup.

A prior backend CI attempt failed during the PostgreSQL service-container readiness wait before dependency installation or the metrics test step. That was an infrastructure startup/runner cancellation, not a test assertion. A subsequent CI attempt passed on an earlier branch revision; the latest revision still requires its own full CI result before merge. No staging deployment has occurred for these metrics changes.


## 14. PR #119 merged and staging deployment — 2026-12-12

- PR #119 merged to staging at `25147fded534e52df8a925f8f7c838767111f455`.
- Backend, frontend, and Worker CI passed; staging smoke workflow passed.
- Railway staging API deployment `4da13e0c-49ff-425e-aacc-b6f116958717` completed successfully on the exact merge SHA. This was a staging-only deploy.
- Metrics expose a per-process latency histogram, p50/p95/p99 *upper-bound estimates*, fixed method/API-prefix route groups, status counts, and replica identity through the existing ADMIN-protected endpoint.
- No cross-replica aggregation, rolling time windows, durable retention, alerting, or exact quantiles are provided.
- No production service was deployed or load-tested.

### Remaining 25.1 operator validation

From an authenticated staging ADMIN session, inspect `/api/admin/metrics` and verify:
1. `replicaId` matches the response `X-Replica-ID`.
2. `routeGroups` includes only finite method/prefix labels and no raw IDs, query strings, emails, or arbitrary paths.
3. `latencyPercentileUpperBoundsMs` is understood as an upper-bound estimate from fixed histogram buckets, not an exact p95/p99.
4. The endpoint remains inaccessible to non-admin users.

No Railway variables or secret values should be opened for this check.


## 15. Follow-up instrumentation change — pilot administration route

The invitation-gate branch adds `/api/admin/invitations` to the fixed route-group allowlist and extends the metrics unit test with a fake invitation ID. The metric label remains `GET /api/admin/invitations`; the numeric ID is never exposed. This change will be validated with the branch CI and should be deployed to staging with the invitation feature so the instrumentation continues to cover new API mount points.


## 2026-12-12 — staging metrics and runtime status update

- PR #119 and the invitation route-group follow-up are merged to staging. The implementation exposes process-local fixed-bucket latency histograms, p50/p95/p99 upper-bound estimates, replica identity and fixed method/API-prefix route groups. It remains cumulative since process start; there is no cross-replica aggregation, durable retention, rolling window or alerting.
- PR #122 adds the fixed `/api/admin/invitations` route group without exposing invitation IDs.
- Railway staging health on 2026-12-12: API 2/2 replicas online; Worker, PostgreSQL and Redis online; zero active warnings/criticals, zero recent deployment failures, no pending environment work. The API /api/status returned HTTP 200 with database and Redis OK.
- Six-hour idle-window resource snapshots: API average memory about 0.181 GB (max 0.338 GB), PostgreSQL average about 0.078 GB (max 0.131 GB), Redis average about 0.024 GB, Worker average about 0.190 GB (max 0.398 GB). CPU averages were near zero. This is an idle observation only and is not a metrics-overhead benchmark or capacity result.

### Remaining operator validation

1. From a staging ADMIN browser session, inspect `GET /api/admin/metrics` and compare `replicaId` with the `X-Replica-ID` response header on each API replica. Verify route labels are finite and percentile values are labeled upper-bound estimates.
2. Verify non-ADMIN access is rejected. Do not share cookies or tokens.
3. Define a no-cost aggregation/retention strategy with replica and restart attribution; no paid observability or plan upgrade is authorized.
4. Inventory Redis client/command/PubSub metrics, Worker scheduler/lag metrics where semantically valid, PostgreSQL connection/pool waits and query classes without sensitive data.
5. Build representative workload mixes and generator qualification before requesting any new staging load tier. No additional tier is approved by this status update.


## 2026-12-12 — runtime diagnostic and Worker investigation

### Heap warning correction prepared

The API warning compared `process.memoryUsage().heapUsed` with `heapTotal`. `heapTotal` is V8's currently committed heap, not its maximum heap ceiling; a normal small heap can therefore report 90% usage while absolute heap use remains tiny. The correction compares `heapUsed` with `v8.getHeapStatistics().heap_size_limit` and logs the limit and ratio. It does not treat RSS or the Railway container memory limit as known; those require separate container telemetry. This change must pass CI and deploy to staging before the new warning semantics are accepted.

### Worker log findings

Read-only staging Worker logs on 2026-12-12 show three independent conditions:

1. **ESPN fantasy player seed:** the public ESPN Fantasy endpoint `lm-api-reads.fantasy.espn.com` returned HTTP 403 and an Akamai/EdgeSuite denial response. The code's error handler had been logging a truncated upstream response body, which is unnecessary and may expose provider HTML; the patch now logs only bounded HTTP status and error code. This is an upstream access denial, not a PostgreSQL/Redis failure. Do not add credentials or change provider access without a separate decision; retry/backoff and an alternate supported data source need evaluation.
2. **Optional Gemini analysis:** `GEMINI_API_KEY` is absent in staging. Live analysis was throwing/logging on each live-game processing cycle. The patch skips this optional feature with a single warning per Worker process. Poll generation already has a deterministic fallback when Gemini is absent.
3. **Automated poll persistence:** the Worker cannot find a database User with username `SportSmack`, required by `liveGameEngine.emitPoll` to persist generated polls. No seed/provisioning code for that system user was found in the inspected source. The patch caches the missing lookup and emits one warning rather than repeated errors. Automated polls remain unavailable until a deliberate system-account or data-model design is approved; do not create a user with an invented password or seed it in production.

### No-cost, operator-run cross-replica aggregation

The existing `GET /api/admin/metrics` endpoint returns cumulative, process-local snapshots and a `replicaId`. A zero-additional-cost interim approach is to poll the authenticated endpoint from the staging frontend browser, retain only the latest snapshot per distinct replica ID, and sum the disjoint per-replica counters/histogram buckets. Compute aggregate percentiles from the combined histogram, not by averaging replica percentiles. Keep each replica's `startedAt` and `uptimeSeconds`; discard comparisons across process restarts or non-overlapping windows. This is an operator-run diagnostic, not durable monitoring, alerting or an SLO system. No paid observability or new infrastructure is authorized.

The staging admin endpoint must be called on the Railway API origin (not the Vercel frontend origin) using a credentialed browser fetch from the signed-in staging frontend. Verify both replica IDs over repeated requests. Do not copy cookies or tokens into messages.


### Post-deployment follow-up — 2026-12-12

The first post-deploy Worker start waited for the prior Redis worker lock. The new process acquired the lock after approximately 50 seconds, then logged both `LiveGameEngine started` and `Fantasy scheduler started`, followed by `SportSmack worker ... started successfully`. This validates the graceful single-worker lock handoff for this deployment. Railway reports one running Worker replica and no active service warning/critical alerts.

The ESPN HTTP 403 was transient in the observed window: the subsequent retry successfully loaded 1,067 current-season and 1,090 previous-season players from the primary ESPN Fantasy endpoint. No further 403 appeared in the inspected post-deploy window. Keep the upstream-body logging fix, but classify this as a transient upstream edge denial rather than a persistent integration outage. Do not add credentials or change the provider request policy based on this single event.

After the Worker restart, the missing optional Gemini integration produced one warning, and missing `SportSmack` system account produced one warning; neither repeated per game. The AI live-analysis feature remains disabled in staging, while fallback poll generation works but cannot persist a chat poll until the system account is deliberately provisioned.


## 2026-12-13 — live cross-replica metrics observation

The operator authenticated as staging account `trohr` (HTTP 200, role ADMIN) and ran the no-cost browser collector against the Railway staging API origin. The collector reached both API replicas:

| Replica | Process start (UTC) | Uptime at sample | Requests | Errors | p50 upper bound | p95 upper bound | p99 upper bound |
|---|---:|---:|---:|---:|---:|---:|---:|
| `f2a845c6-ddff-4aa3-bc7c-956450abd8d8` | 2026-12-12 23:19:11 | 398 s | 15 | 0 | 25 ms | 100 ms | 100 ms |
| `c074a7ef-d11b-4407-bd72-f2e504598886` | 2026-12-12 23:19:07 | 402 s | 14 | 0 | 25 ms | 250 ms | 250 ms |

The collector reported two distinct replicas, 29 combined requests and zero errors. This is a small operator-generated snapshot, not a representative load test. Replica percentile values must not be averaged; compute combined percentile bounds from summed histogram buckets. The collector output did not expand route-group and histogram bucket details in the shared console output, so route-group distribution and combined histogram percentiles remain to be captured explicitly. Metrics remain per-process, cumulative since process start, and non-durable; no historical retention or alerting has been added.

### Next Phase 25 acceptance

1. Capture the complete JSON for each replica snapshot (route groups and histogram buckets included) and calculate the combined percentiles from summed buckets.
2. Measure instrumentation overhead against the same staging workload with and without metrics enabled, using matched test conditions and no production traffic.
3. Define a no-cost reset/restart-aware snapshot procedure and operator runbook. Durable aggregation, rolling windows, SLOs and alerts remain future work unless a no-cost implementation is available.

## 2026-12-13 — staging Resend failure diagnostics

Staging HTTP logs show the invitation registration attempt returned HTTP 500 at 22:18:22 UTC, followed by HTTP 403 at 22:20:09 UTC. The runtime log for the first request contained only `RESEND_REQUEST_FAILED`. The registration flow deletes the newly created unverified user and revokes the consumed invitation after email delivery fails; a retry with that same invitation then correctly fails validation. PR #129 adds safe allowlisted Resend HTTP status and provider error-code metadata without logging provider messages, recipient addresses, payloads or credentials. It merged to staging as `0885dcae174437d504af3b2275b39e491cbcfe04`; deployment and live verification are pending at this documentation point. Provider-side deliverability/configuration remains unverified and may require operator action in Resend.


## 2026-12-13 — follow-up metrics and email transport findings

The next authenticated preview-origin collector run reached both replicas but sampled only three requests in total (two on one replica, one on the other), all HTTP 200, zero errors. The combined fixed-histogram bounds were p50 10 ms, p95 100 ms and p99 100 ms. All three were labeled `GET other`, despite the collector calling the admin metrics endpoint; investigate this route-label discrepancy before relying on route-group attribution. The sample is a connectivity smoke check only, not a representative latency baseline. The previous collector stopped as soon as it found two replica IDs; future sampling should continue for a fixed interval after both are found.

PR #131 merged as `96d508514dc0074bbc7dbd3953abb31ebf9f72bb` and deployed successfully to staging API deployment `6faecd9a-e585-4e7e-acc8-2cd5018a6e20`. Both API processes started; Redis connected on both. The new email diagnostic sequence logs a request-start marker, then either an HTTP response status or a bounded transport error code. A peer HTTP response is not by itself proof that Resend received the request. The next controlled registration attempt is required to distinguish a transport failure from an HTTP rejection.


## 2026-12-14 — metrics instrumentation and evidence status

- PR #133 merged and deployed to staging as `68983b05b86bea098c5a8b6a19f50e0588dcb963`. Request instrumentation now classifies using the query-free `req.originalUrl` (falling back to `req.path`), fixing the source-level route-group attribution defect for mounted admin routes such as `GET /api/admin/metrics`.
- The staging API deployment for the later email-provider change also contains this fix: Railway deployment `5e62c48d-35c9-4e55-9e14-d7b5ca6af080`, commit `99352c9ff945a0117812be59f3ab874b4ffedfc0`, branch `staging`, status SUCCESS; both API processes started and connected to Redis. This deployment did not change production.
- The earlier authenticated collector reached both replicas but stopped after only three requests. All three were labeled `GET other`; that sample is not valid latency evidence. The route-group code fix is deployed, but a post-fix live sample has **not** yet verified the label or produced representative percentiles.
- Next no-cost acceptance: while authenticated as staging ADMIN, collect for a fixed 20-second window (or at least 100 requests), retain the latest cumulative snapshot for each distinct replica throughout the entire window, verify `GET /api/admin/metrics` is assigned to the intended fixed route group, and aggregate counters/histogram bucket counts across replicas before calculating percentile upper bounds. Do not stop as soon as the second replica is seen. Record per-replica sample sizes, restart/replica IDs, errors, route groups and histogram buckets.
- Instrumentation overhead has not been quantified against a comparable instrumentation-off baseline. Metrics remain process-local/cumulative, reset on restart, and provide no durable history, rolling SLO windows or alerts. No paid observability or new spend is authorized.
- Existing capacity evidence remains workload-specific: two 1,250-VU read-only feed runs used 25 shared accounts; separate mixed workload used 250 HTTP VUs, 250 passive sockets and 10 active Game Hub sockets. Do not describe these as 1,250 unique users, 1,250 sockets, or a million-user capacity result.

**Phase 25 status estimate (2026-12-14): 40% complete.** Instrumentation, source-level route attribution, initial capacity tests and the initial scale-trigger/architecture documentation exist. Representative post-fix telemetry, instrumentation-overhead measurement, generator qualification, realistic mixed workload tiers, DB/Redis/Worker/media correlated telemetry, restart-aware aggregation/retention, and regional/partitioning decisions remain incomplete. No infrastructure scale-out or incremental spend is authorized.



## 2026-12-14 — fixed-window post-fix metrics acceptance

The operator completed the fixed-window authenticated staging collector after PR #133's route attribution fix. The shared console output reported:

- 100 total requests across both staging API replicas.
- 0 errors.
- Combined histogram upper bounds: p50 ≤10 ms, p95 ≤25 ms, p99 ≤100 ms.
- All 100 requests were attributed to the fixed group `GET /api/admin/metrics`; the prior `GET other` discrepancy is no longer present.

This closes the previously outstanding 100-request route-group/aggregate-histogram sample gate for this narrow metrics-endpoint workload. It is not a representative application workload, does not establish end-user API latency or capacity, and does not quantify the instrumentation overhead (the sampled route is itself the metrics endpoint). The console output did not include the per-replica request split or full individual snapshots, so preserve those as a follow-up if replica-specific rates are needed.

**Updated Phase 25 estimate: 45% complete.** Remaining work includes matched instrumentation-on/off overhead measurement, a restart-aware and no-cost retention procedure, representative mixed workload tiers, correlated DB/Redis/Worker/media telemetry, load-generator qualification, and additional scale-out decision gates. No paid monitoring, production load, topology change or incremental spend is authorized.


## 2026-12-15 — staging observability dashboard and low-load baseline

- Added a no-cost staging Railway Observability dashboard with per-replica API CPU and memory, PostgreSQL CPU and memory, Redis CPU and memory, Worker CPU and memory, API HTTP p95 total duration, and HTTP response-class counts. Existing generic CPU/memory dashboard cards were retained. No service, plan, paid monitoring provider, alert monitor, or infrastructure topology was added.
- Railway metrics schema confirms platform `railway.*` resource metrics are retained for 90 days; HTTP/log event sources are retained for 7 days on this workspace plan. This provides bounded historical resource context, but it is not a replacement for durable application-level SLO alerting or a long-term event archive.
- Read-only staging sample for the currently active API deployment `f2321506-bf02-4d46-9cf1-c238919313f5`, over 2026-12-15 15:20–16:27 UTC:
  - API replica `9ef66ba5`: mean memory approximately 117.1 MB; mean CPU approximately 0.073 cores.
  - API replica `b67b065b`: mean memory approximately 91.7 MB; mean CPU approximately 0.182 cores.
  - Railway HTTP total-duration p95 for the same interval: approximately 60 ms; 21 2xx and 30 4xx responses; no 5xx response class was returned in the interval.
- Read-only dependency snapshot: staging PostgreSQL had 7/500 connections (1 active, 6 idle), 100% cache-hit ratio, zero deadlocks, zero temporary files, and no blocked queries. Redis had 9 connected clients, about 5.5 MB used memory, about 1 operation/second at sampling time, zero rejected connections, and zero blocked clients. The staging environment reported API 2/2, Worker, PostgreSQL and Redis online, with no active warning/critical notifications or recent failed deployments.
- These are low-load/ordinary-traffic observations, not a controlled performance test. The p95 is Railway's edge-to-service HTTP total duration, not the application's Express-only request timer. The 4xx responses are not classified as server failures; their causes were not investigated in this sample. No instrumentation-on/off comparison has been performed.
- The dashboard has no alert monitors. Next Phase 25 gate remains a matched instrumentation overhead comparison and an approved representative mixed workload run with correlated API/DB/Redis/Worker/media evidence. No new load tier, production load, paid service, or incremental spend is authorized by this update.
