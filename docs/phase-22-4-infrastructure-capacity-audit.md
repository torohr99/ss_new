# Phase 22.3 completion and Phase 22.4 infrastructure capacity audit

Status: Phase 22.3 complete; Phase 22.4 audit complete; Phase 22.5 progressive staging capacity tests prepared.
Environment: staging only.
Production changes: none authorized or required by this phase.

## Phase 22.3 completion record

The following staging acceptance checks passed:

- Socket diagnostics and game-room membership regression tests: 5/5.
- 1,000 persistent Socket.IO connections held for 30 minutes: 1,000 active at ramp end after settling and at hold end; zero connection errors, reconnects, reconnect errors, or unexpected disconnects.
- A separate 1,000-connection / 10-minute run also ended with all 1,000 active and zero unexpected disconnects. It recorded one connection error and one reconnect attempt, but no reconnect error or unrecovered connection.
- Cross-replica Game Hub integration: authenticated clients connected to different API replicas; unauthenticated socket rejected; one message delivered exactly once across replicas; message remained in persisted chat history after receiver reconnect.
- No Railway application/service errors were reported during the connection soak tests.

The integration test message was not automatically deleted because the script requires explicit staging cleanup authorization. Its unique marker is:

`PHASE22_SOCKET_INTEGRATION_6bb3373b-3790-4b56-85e5-9d1cf9310087`

Remove only that message using the staging-only cleanup procedure documented in `phase-22-3-socket-integration.md`. Do not delete broad chat history or run cleanup against production.

Conclusion: Phase 22.3 is complete. The results establish a validated 1,000 persistent-connection staging tier for the tested workload and duration; they do not establish a 1,000-user product capacity guarantee or million-user capacity.

---

## Phase 22.4 objective

Establish measured infrastructure headroom and identify the first resource bottleneck before changing infrastructure. This phase is an audit, not an upgrade exercise.

Current architecture to measure:
- Two staging API replicas.
- One staging Worker.
- One staging PostgreSQL service.
- One staging Redis service using the Socket.IO Redis adapter.
- Existing configured Prisma pool budget: API and Worker each use `connection_limit=3`; with two API replicas and one Worker process, nominal application pool ceiling is approximately nine connections, excluding migrations, admin sessions, monitoring, and other clients.

Do not increase pool sizes, replica counts, service memory/CPU ceilings, Railway plan, Redis topology, or database topology simply to consume available headroom.

## Safety requirements

- Use staging only. No production load tests, failover tests, database maintenance, or configuration changes in this phase.
- Do not paste connection strings, passwords, tokens, or environment variable values into logs, tickets, or chat.
- Never run `prisma db push`, `prisma migrate dev`, database resets, or destructive SQL.
- SQL below is read-only. Run it against staging PostgreSQL.
- Redis commands below are observational. Do not run `FLUSHALL`, `FLUSHDB`, `CONFIG SET`, or persistence changes.
- Record UTC timestamps, staging deployment commit SHA, test profile, and dashboard time window with each measurement.
- Do not infer a bottleneck from a single short peak or cumulative counters without their reset/window context.

## Measurement A — baseline snapshot (idle staging)

Capture the following before a load test.

### Railway metrics

For each staging service (API, Worker, PostgreSQL, Redis), capture the preceding 30 minutes:
- CPU usage and peak per service; for API, capture each replica separately if Railway exposes per-replica metrics.
- Memory usage and peak per service.
- Restart/deploy count and any OOM, crash, or health-check events.
- Network ingress/egress where available.
- Volume usage for PostgreSQL and Redis (storage usage, not RAM).
- Current service limits and project/plan hard limits.

For PostgreSQL, also record active connections and CPU/memory metrics. For Redis, record memory, clients, command activity, and persistence/fork activity where exposed.

### PostgreSQL read-only snapshot

Run in the staging SQL console:

```sql
SELECT now() AS captured_at,
       current_setting('max_connections') AS max_connections,
       current_setting('superuser_reserved_connections') AS superuser_reserved_connections;

SELECT datname, numbackends, xact_commit, xact_rollback,
       deadlocks, stats_reset
FROM pg_stat_database
WHERE datname = current_database();

SELECT COALESCE(state, '(background/other)') AS state,
       COALESCE(application_name, '(none)') AS application_name,
       count(*) AS connections
FROM pg_stat_activity
GROUP BY 1, 2
ORDER BY 1, 2;

SELECT count(*) FILTER (WHERE state = 'active') AS active,
       count(*) FILTER (WHERE state = 'idle') AS idle,
       count(*) FILTER (WHERE wait_event_type IS NOT NULL) AS waiting,
       count(*) AS total
FROM pg_stat_activity
WHERE backend_type = 'client backend';

SELECT count(*) AS blocked_sessions
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

Do not publish query text containing user data. For connection budgeting, compare the observed peak client sessions against `max_connections`, and separately account for the nominal Prisma pools, migrations, admin sessions, and monitoring.

### Redis read-only snapshot

Run these commands in the staging Redis console/CLI and record the relevant numeric fields only:

```text
INFO server
INFO clients
INFO memory
INFO stats
INFO commandstats
INFO persistence
INFO replication
SLOWLOG LEN
LATENCY LATEST
```

Record Redis version, uptime, connected/blocked clients, used and peak memory, maxmemory and eviction policy, evicted keys, rejected connections/calls, instantaneous ops/sec, Pub/Sub client count, RDB save/fork activity, AOF state, replication role, slowlog length, and latency events. Empty latency output means no events were recorded by the configured monitor; it is not proof that every command was fast.

## Measurement B — controlled workload observation

Do not rerun the 1,000-connection soak solely to create more load. Use the already completed 1,000-connection / 30-minute test as the workload result and collect any available matching Railway metrics from its historical time window.

For each API replica and for Worker, PostgreSQL, and Redis, capture metrics over the exact 30-minute test window:
- CPU average and peak.
- Memory average and peak.
- Restarts, OOMs, health-check failures, and error logs.
- PostgreSQL active/idle/waiting client sessions and maximum observed connections, if available.
- Redis CPU, memory, clients, ops/sec, Pub/Sub clients, rejected connections/calls, evictions, and persistence/fork activity.
- Network throughput where available.

If Railway historical metrics cannot be aligned to the test window, record that as unavailable. Do not repeat the test just to fill a missing chart unless the operator and test window can be prepared in advance.

Existing Phase 22.2 feed workload evidence remains a separate workload profile: 1,000 VUs for five minutes passed with 0% HTTP failures and p95 1.29 seconds; API CPU peaked at 2.23 and 1.27 vCPU, API memory at 289 and 286 MB, PostgreSQL CPU at 0.44 vCPU, and Redis CPU at 0.01 vCPU. Do not combine those feed figures with the Socket.IO soak as if they were simultaneous.

## Measurement C — connection budget and operational limits

Prepare a simple budget table:

| Consumer | Replica/process count | Pool limit per process | Nominal connections |
|---|---:|---:|---:|
| Staging API | 2 | 3 | 6 |
| Staging Worker | 1 | 3 | 3 |
| Total application pools | 3 | — | 9 |
| Migrations/admin/monitoring | measured separately | — | measured separately |

Confirm actual deployment process counts and pool settings before relying on this estimate. The pool budget is not a reason to raise the pool limit; first compare it to PostgreSQL's observed peak client connections and configured maximum.

Record the Railway account/project/service limits that apply to staging:
- Maximum replica count and per-replica CPU/memory limits.
- Project-level CPU/memory or usage limits.
- PostgreSQL connection/storage/compute constraints.
- Redis memory/connection/throughput constraints.
- Any spending alerts, hard caps, or service suspension behavior.

Use the current Railway dashboard/documentation rather than assuming plan limits have not changed.

## Decision rules

Do not scale unless the measurements show a repeatable constraint. Investigate before changing anything if any of these occur:

- API replica CPU remains above roughly 70% of its configured ceiling during representative sustained traffic, or one replica is persistently much hotter than the other.
- API/Worker memory approaches 80% of its limit, grows continuously, or causes restarts/OOM.
- PostgreSQL client connections repeatedly exceed 70% of `max_connections`, connection waits/timeouts appear, or database CPU/latency saturates.
- Redis memory approaches its configured limit, evictions/rejections occur, blocked clients rise, or command latency/CPU becomes sustained.
- A service restarts, fails health checks, or produces correlated errors under the measured workload.
- Network or volume throughput/limits are demonstrably reached.

These are investigation triggers, not automatic scaling commands. Determine whether the cause is workload shape, an inefficient query, connection churn, an application leak, a load-generator limitation, or a platform ceiling before selecting a remedy.

If no trigger is reached, record that no infrastructure change is justified and preserve the current configuration.

## Phase 22.4 deliverables and exit criteria

Return the following evidence for review:
1. Idle staging snapshot for API, Worker, PostgreSQL, and Redis.
2. Metrics aligned to the existing 1,000-connection / 30-minute soak, or a clear note for any unavailable historical metric.
3. PostgreSQL connection-budget comparison and actual peak connections.
4. Redis health/capacity snapshot.
5. Railway service/project limits and current alert/hard-cap settings.
6. A short conclusion: first measured bottleneck (if any), evidence, and lowest-risk next action.

Phase 22.4 is complete when the evidence is recorded and a justified decision is made to keep the current configuration or make a narrowly scoped staging-only adjustment. Any adjustment must be separately measured before production is considered. No production deployment is part of Phase 22.4.


---

## Phase 22.4 measured results and closeout — 2026-12-02

### Idle staging infrastructure snapshot

The operator captured the following Railway metrics over the preceding hour. No website activity or load test was run during the final 30 minutes of that window. These values are an idle/quiet baseline, not a workload peak and not a measurement from the Phase 22.3 1,000-connection soak.

| Service | Configured CPU limit | Displayed CPU peak | Configured memory limit | Displayed memory peak |
|---|---:|---:|---:|---:|
| Staging API replica 1 | 8 vCPU | 0 (dashboard display) | 8 GB | 98 MB |
| Staging API replica 2 | 8 vCPU | 0 (dashboard display) | 8 GB | 92 MB |
| Staging Worker | 8 vCPU | 0 (dashboard display) | 8 GB | 161 MB |
| Staging PostgreSQL | 8 vCPU | 0 (dashboard display) | 8 GB | 118 MB |
| Staging Redis | 8 vCPU | 0 (dashboard display) | 8 GB | 32 MB |

CPU values are recorded exactly as displayed by Railway. A displayed value of 0 may reflect rounding or sampling and must not be interpreted as literal zero CPU consumption.

Railway plan reported by the operator: Hobby ($5/month). Workspace usage and spending-limit monitoring remains with the operator and is intentionally not a gate for this capacity audit.

### PostgreSQL snapshot

Captured at 2026-12-02 09:54:54 (database-local timestamp):

- max_connections: 100; superuser_reserved_connections: 3.
- railway database numbackends: 5.
- Client sessions: 1 active and 4 idle (5 total).
- Additional pg_stat_activity rows classified as background/other: 8.
- blocked_sessions: 0.
- deadlocks: 0.
- The reported waiting count of 4 reflects wait_event_type being non-NULL; it is not evidence of four blocked SQL statements. The idle sessions may be waiting on normal client activity.

The observed five client sessions are 5% of max_connections at this idle capture. This is not a historical maximum during load.

### Redis snapshot

Captured during the same audit:

- Redis 8.2.11; standalone/master role; no connected replicas.
- connected_clients: 9; blocked_clients: 0; Pub/Sub clients: 2.
- used_memory: 6,272,232 bytes (approximately 5.98 MiB); RSS approximately 14.67 MiB; peak used memory approximately 19.53 MiB.
- maxmemory: 0 (no Redis-level maxmemory configured); policy: noeviction.
- evicted_keys: 0; rejected_connections: 0; evicted_clients: 0.
- Application command error/rejection counters were 0. INFO/SLOWLOG/LATENCY administrative-command rejected_calls counters are not application command failures.
- RDB persistence enabled; latest background save status OK; AOF disabled; no active save/rewrite at capture.

Redis maxmemory=0 means Redis itself has no configured maxmemory threshold; it does not mean the Railway service has unlimited host memory. The standalone topology and persistence policy are availability/recovery considerations for a later architecture/HA phase, not evidence of a current capacity bottleneck.

### Historical workload evidence and limitations

The previously completed 1,000-connection / 30-minute Socket.IO soak remains valid workload evidence: all 1,000 connections were active at the end of the hold, with no unexpected disconnects or reconnects in that run. However, matching historical Railway CPU/memory metrics for the exact soak window were not available for this closeout. The idle values above must not be substituted for those missing workload metrics.

The separate Phase 22.2 synthetic feed test remains its own workload profile: 1,000 VUs for five minutes, 0% HTTP failures, p95 1.29 seconds; API CPU peaks 2.23 and 1.27 vCPU, API memory peaks 289 and 286 MB, PostgreSQL CPU peak 0.44 vCPU, and Redis CPU peak 0.01 vCPU. Do not combine this with the Socket.IO soak.

### Phase 22.4 decision

No repeatable resource constraint has been demonstrated by the collected evidence. PostgreSQL connections, Redis clients/memory, and the idle Railway service readings show substantial headroom. No increase to pools, replicas, service limits, Redis settings, database settings, or Railway plan is justified by this audit.

Phase 22.4 is closed as a measurement-and-decision audit. The explicit limitation is that historical per-service metrics aligned to the 1,000-connection soak were unavailable. This does not invalidate the successful connection test; it limits conclusions about resource consumption during that test. Workspace usage/spending controls are monitored separately by the operator and were not changed.
