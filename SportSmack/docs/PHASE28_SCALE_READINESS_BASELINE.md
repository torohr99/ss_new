# Scale-readiness baseline — supplemental architecture reference

**Purpose:** Supplemental architecture reference for the beta and controlled-growth program. This is not Phase 28; Phase 28 is account-backed game progression and save persistence. This phase reuses the accepted Phase 1–24 evidence and current code inspection. It does not claim new capacity, run another load test, provision infrastructure, or change production.

## Executive decision

SportSmack does not need to build a million-concurrent-user architecture before it can launch to a controlled public audience. The sensible sequence is:

1. Launch and operate the existing product reliably at a measured, affordable scale.
2. Scale the components that measurements show are approaching limits.
3. Defer dedicated realtime infrastructure, Redis Cluster, database read replicas, multi-region deployment, and sharding until a specific bottleneck and approved budget justify them.

The one-million-concurrent figure remains a long-range engineering target, not a launch gate or current capacity claim. One million registered accounts, one million monthly visitors, one million concurrent sessions, and one million actively sending messages are materially different workloads.

**Initial product scope:** existing social feeds, profiles/friends, sports scores/news/teams, fantasy football, bracket challenges, media, notifications, moderation, and existing Game Hub chat. New arcade/playable games are excluded from this scale-readiness scope and initial mobile release. Existing Game Hub chat remains included.

## 1. Current topology and request/data ownership

### Hosting and runtime

- Web frontend: Vercel.
- API: Node.js/Express on Railway; later accepted deployment baseline has two API replicas.
- Background processing: separate Railway Worker service, coordinated by a Redis lease/lock.
- Durable application data: PostgreSQL through Prisma.
- Shared cache, rate-limit coordination, worker lock, and Socket.IO cross-replica adapter: Redis/ioredis.
- Media: Cloudflare media/object storage paths; encrypted database backup artifacts are stored offsite in R2.
- Sports data: ESPN provider integration behind backend services; external provider availability and rate limits are dependencies, not part of the SportSmack uptime SLO.
- Current deployment is single-region. No independent realtime gateway, Redis Cluster, PostgreSQL read replica, or multi-region application tier is part of the verified baseline.

### API entry points

The Express server mounts these route groups under `/api`:

- `/api` — index/health and shared entry routes.
- `/api/auth` — authentication and account access.
- `/api/users` — profiles, friends, and user-facing account operations.
- `/api/moderation` and `/api/admin/moderation` — user reports and administrator moderation.
- `/api/admin/metrics` — authenticated administrator process-local metrics snapshot.
- `/api/teams` and `/api/sports` — teams, sports schedules/scores/news data.
- `/api/posts` — social posts and related interactions.
- `/api/media` — media lifecycle/access.
- `/api/search` — search.
- `/api/fantasy` — fantasy league operations.
- `/api/ai` — AI-backed features.
- `/api/gamecast` — gamecast-related API functionality.

The route modules own domain behavior; PostgreSQL/Prisma remains the durable source of truth. Redis is shared infrastructure/cache/coordination, not the authoritative store for user, league, or message history.

### Realtime

- Socket.IO is attached to the API process and configured for WebSocket-only transport because the current Railway ingress does not provide sticky sessions.
- The standard Socket.IO Redis adapter coordinates broadcasts across API replicas.
- Chat sockets authenticate using the existing `smack_auth` cookie and look up the user in PostgreSQL.
- The chat handler joins game rooms using the `game_<league>_<gameId>` naming pattern.
- Fantasy has a separate Socket.IO handler. The existing cross-replica delivery and 1,000-connection soak remain accepted evidence; no new realtime topology is introduced in Phase 28.
- PostgreSQL remains the durable chat-history source. Socket fan-out is not a substitute for persisted history.

### Background processing

The separate Worker currently coordinates a single active worker using a Redis lock (90-second lease, renewed every 30 seconds). Inspected work includes:
- live-game processing;
- fantasy scheduling;
- pending chat-report moderation (batch size 25, polled every 30 seconds);
- Redis Socket.IO emitter use for realtime events.

This is a lock-coordinated worker, not yet a general durable queue system with independently observable queue depth, age, retries, and dead-letter handling. That distinction matters before increasing worker replicas.

## 2. Accepted performance and reliability evidence

Reuse the complete evidence register in [PHASE23_24_ACCEPTED_EVIDENCE.md](PHASE23_24_ACCEPTED_EVIDENCE.md). In brief:

- Phase 22: a 1,000-VU / 30-minute feed run passed at p95 85.56 ms; a separate 2,000-VU / 5-minute run passed at p95 514.73 ms. Other 500-, 1,500-, and 3,000-VU runs had significant tail-latency failures.
- Phase 22: a separate 1,000-persistent-Socket.IO-connection / 30-minute soak passed, including cross-replica delivery/history checks.
- Phase 23: two 1,250-VU feed-read runs passed with 804,791 requests, 431.76 RPS, p95 140.32 ms, p99 211.83 ms, and zero request failures for that workload.
- Phase 23: separate 250-passive-socket and 250-socket API-failure/recovery exercises passed their defined checks.
- Phase 24: encrypted offsite backup and isolated restore validation passed for the then-defined launch/operations scope.

These results are not one capacity curve. VUs are not persistent sockets; read-heavy feed traffic is not equivalent to active users posting, using fantasy, or sending chat. Phase 24 GO was production launch/operations acceptance, not one-million-concurrent acceptance.

## 3. Practical workload model

Treat the following as explicit planning profiles, not measured capacity promises.

| Profile | Intended use | Workload shape | Decision |
|---|---|---|---|
| Pilot | Existing 25-person pilot | Normal browsing, social writes, fantasy/bracket use, small Game Hub chat rooms | Already aligned with the current pilot cap; retain existing deployment and monitor |
| Initial public rollout | First controlled public cohort | 100–250 concurrent web/app sessions; read-heavy feed/sports browsing; a smaller subset actively posting, using fantasy, or connected to Game Hub | Validate once against a representative staging mix before broad promotion; expand in steps |
| Growth | Sustained adoption beyond initial cohort | Derive concurrency, RPS, socket count, writes, media egress, and provider calls from observed production usage | Scale the specific constrained component; do not prebuild every distributed subsystem |
| Million-plus target | Long-range ambition | Define the exact mix of idle sessions, active HTTP users, persistent sockets, messages/sec, feed reads/writes, fantasy transactions, and media delivery first | Requires a separate architecture and cost case; not a current launch gate |

For any new load test, record at minimum:
- concurrent virtual users and persistent socket count separately;
- arrival/ramp rate, hold duration, and think time;
- request mix (feed, profile, team/sports, post/comment/reaction, fantasy/bracket, auth);
- active chat room count, connected clients per room, and messages/sec;
- fixture sizes, cache warm/cold state, and external-provider behavior;
- per-replica CPU/memory, API p50/p95/p99, errors, DB connections/slow queries, Redis memory/latency, socket disconnects, and test-generator saturation.

Do not include the excluded playable games in this workload. Existing Game Hub chat is a separate realtime workload.

## 4. Provisional user-facing service objectives

These are proposed operating targets for the initial public rollout, not claims that have already been measured. They should be ratified against the actual pilot experience and hosting plan.

| Signal | Initial target | Measurement notes |
|---|---|---|
| First-party API availability | ≥99.5% monthly | Exclude planned maintenance only if communicated; separate provider-caused feature degradation |
| First-party API latency | p95 ≤500 ms; p99 ≤1,500 ms | Exclude long-running AI and external-provider calls; report them separately |
| First-party API server errors | <1% over a rolling 15-minute window | Alert on sustained breach, not one isolated request |
| Health/dependency status | `/health` responds; `/api/status` accurately reports Postgres/Redis | Liveness and dependency readiness are different signals |
| Game Hub chat | No sustained disconnect/reconnect loop; p95 in-room delivery ≤1 second under agreed test mix | Measure gateway delivery separately from durable history persistence |
| Recovery | Restore normal service after a failed API replica without operator data repair | Use existing staging recovery evidence; set a measured RTO before production incident promises |
| Backups | Daily encrypted offsite backup with a periodically verified isolated restore | Existing Phase 24 evidence is accepted; do not repeat absent a material change |

## 5. Existing instrumentation and the actual gaps

### Already present in code

- Request start timing and `Server-Timing` / `X-App-Request-Duration-Ms` response headers.
- Request IDs and replica identity headers.
- Slow API request logging with hosting request metadata.
- Per-process request counts, 5xx counts, status-code counts, average duration, slow-request counts, and memory snapshot exposed at authenticated `/api/admin/metrics`.
- Per-replica Socket.IO active/total connection and disconnect counts, event-loop delay percentiles/max, and memory diagnostics.
- Slow Prisma query logging (500 ms threshold).
- `/health` liveness endpoint and `/api/status` PostgreSQL/Redis dependency check.
- Worker lock renewal/loss handling and graceful shutdown paths.

### Gaps that matter before increasing public traffic

1. **API latency percentiles:** current process-local metrics store average duration, not request histograms or p50/p95/p99. Counters reset on process restart and are not an aggregated cross-replica time series.
2. **Database:** slow query logs exist, but no verified aggregate view of pool utilization, wait time, connection saturation, lock waits, or transaction latency.
3. **Redis:** no verified application-level dashboard for command latency, memory, evictions, connection count, pub/sub throughput, or hot channels.
4. **Worker:** no general queue depth/age/retry/dead-letter metrics because the current worker is primarily lock-coordinated polling/scheduling.
5. **External sports provider:** no consolidated per-provider latency, error, throttling, cache freshness, and circuit-breaker dashboard is established by the inspected code.
6. **Media:** no joined operational view of upload failures, storage growth, delivery volume, and egress cost is established here.
7. **SLO alerting:** process diagnostics exist, but a documented end-to-end alert policy tied to the proposed SLOs is not yet demonstrated.

### Minimal instrumentation priority

Do not add a costly observability stack or broad user-tracking SDK. First use existing hosting logs/metrics and add only low-cardinality operational measures where needed:
- request duration histograms by route template and status class (never raw IDs or unbounded URL labels);
- Postgres pool/slow-query/connection saturation signals;
- Redis latency/memory/connection/eviction signals;
- worker run duration, last-success time, lock state, and backlog/age if durable queues are later added;
- sports-provider request latency/error/throttle/cache-age;
- socket count, connect/disconnect rate, room fan-out, message delivery latency, and per-replica event-loop delay;
- media operation failures and monthly storage/egress cost.

Do not record message bodies, private post content, tokens, email addresses, or other sensitive user payloads in metrics.

## 6. Ranked bottlenecks and decisions

| Priority | Risk / bottleneck | Current evidence | Action now |
|---|---|---|---|
| 1 | Lack of aggregated latency/health SLO view | Current API metrics are process-local averages; no cross-replica percentiles | Close observability gap before broad public rollout |
| 2 | Single Postgres writer and connection budget | PostgreSQL/Prisma is authoritative; one database service in current topology | Calculate connection budget and watch saturation; no read replica until measured |
| 3 | Single Redis service for cache, rate limits, worker lock, and Socket.IO adapter | Shared Redis is a dependency and scaling/failure domain | Monitor it; retain current adapter until measured bottleneck |
| 4 | REST and Socket.IO share API process/event loop | Socket diagnostics exist; no separate gateway | Keep current arrangement at pilot/early rollout; separate only if socket load degrades API SLOs |
| 5 | Worker has polling/scheduler responsibilities, not general queue observability | Single Redis lock and scheduled/polled work | Preserve one authoritative worker; do not add replicas without job partitioning/idempotency |
| 6 | Sports provider dependency | ESPN integration and cache paths exist | Cache/degrade gracefully; distinguish provider outage from core API outage |
| 7 | Global/regional scale | Single-region deployment | Defer multi-region until real audience and budget require it |

## 7. Launch decision and next actions

**Architecture baseline outcome:** the existing architecture, accepted tests, route/data ownership, realtime/worker topology, initial workload definitions, provisional SLOs, and instrumentation gaps are now consolidated. No new infrastructure is required to finish this baseline.

The minimum sensible path from here is:
1. Close the small operational metrics/SLO visibility gap using the existing stack.
2. Run one representative staging mixed-workload test for the initial public cohort only if that workload is not already covered by an equivalent accepted test. Reuse all prior lower-tier evidence.
3. Open a controlled public rollout with capacity and spending alerts; expand gradually based on real metrics.
4. Build a separate realtime gateway, Redis Cluster, PostgreSQL replicas, queues, or multiple regions only when the corresponding measured threshold is reached and the cost is approved.
5. Continue mobile app work as a parallel product stream, using secure native authentication and the same existing product APIs.

No production infrastructure, database schema, user data, Railway variables/secrets, or production deployment was changed as part of Phase 28.
