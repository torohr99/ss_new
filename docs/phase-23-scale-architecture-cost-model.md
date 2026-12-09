# Phase 23.8 — Higher-scale architecture and cost model

**Status:** design baseline drafted; cost scenarios require actual billing-period usage.  
**Last updated:** 2026-12-09  
**Environment:** staging evidence only; no production stress testing.

## 1. Measured starting point

The current test topology is a two-replica Node/Express + Socket.IO API, PostgreSQL, Redis, and a separate media/worker service. Railway Hobby currently has a $5 monthly minimum/usage credit and the project's observed per-replica ceiling has been 8 vCPU / 8 GB RAM. Confirm current plan limits in the Railway dashboard before changing topology.

Validated workload evidence:

- Feed: 250 VUs, 25 shared test accounts; Stage B passed 91,313 requests at 94.83 req/s, p95 114.94ms, p99 174.81ms, zero HTTP failures.
- Passive realtime: 250 authenticated sockets, 250 stable through a 10-minute hold, zero disconnects/reconnects.
- Active Game Hub: 10 room sockets, one sender account, 20 messages/10 minutes; all 20 delivered exactly once to all room sockets and persisted exactly once.
- Feed-only 1,000-VU: one pass at p95 109.14ms / p99 180.20ms; a previous 1,000-VU run failed p95 at 3.874s. Repeatability is not established.
- The Stage B operator reported Railway resource metrics were healthy and comparable to prior runs, but exact per-service peak values for that run were not supplied. Do not infer or fill those values. The Dec 9 1,000-VU repeat showed a replica-level backlog (293 vs 3.5 average in-flight HTTP requests) while process CPU and event-loop delay remained similar; pool-wait telemetry is required before selecting a database or replica scaling response.

These are bounded synthetic workloads. They are not a measured capacity curve for 25k–1M concurrent connections.

## 2. Architecture direction by scale band

| Planning band | Architecture direction | Required evidence before advancing |
|---|---|---|
| Current / validated baseline | Two API replicas; shared PostgreSQL; Redis adapter; separate worker/media service; CDN/edge for static/media assets | Complete repeatable 1,000-VU feed and controlled replica-restart recovery |
| 1k–5k concurrent sockets (planning only) | Keep API/socket tier stateless; verify connection draining and reconnect behavior; tune load-balancer/Socket.IO transport and Redis adapter only from measured bottlenecks; reserve capacity for reconnect bursts | Dedicated socket ramp/hold, cross-replica room fanout, reconnect storm, Redis adapter latency and memory telemetry |
| 5k–25k sockets (planning only) | Separate realtime gateway deployment from REST API if CPU/event-loop isolation or connection density warrants it; add queue/backpressure for fanout and notifications; measure Redis pub/sub throughput | Mixed HTTP + socket + active room senders; per-node FD/event-loop/network limits; pub/sub throughput and failover |
| 25k–50k sockets (planning only) | Partition realtime gateways by region or room hash where needed; consider Redis sharding/managed pub-sub alternatives; isolate hot rooms; introduce explicit room/message rate controls | Load tests with representative room-size distribution, hot-room skew, regional latency, and failure/recovery |
| 100k+ sockets (planning only) | Dedicated horizontally scaled realtime fleet; partition rooms and pub/sub; database read replicas/caching for read-heavy workloads; durable queue for asynchronous fanout; multi-AZ/region design and operational ownership | Multi-node soak, partition/failover, data consistency, backpressure, reconnect storms, measured cost per active connection |
| 1M sockets (architecture target only) | Multi-region connection edge, partitioned room ownership, distributed pub/sub/event backbone, durable async processing, explicit data partitioning and failure isolation; likely evaluate specialist realtime infrastructure if operating cost/complexity favors it | Dedicated architecture proof-of-concept, capacity tests at each intermediate tier, regional failover, quantified cost and operational staffing |

The bands are design targets, not promised capacities. Do not infer that adding replicas scales connections linearly: Redis fanout, room skew, event-loop time, network bandwidth, file descriptors, database reads/writes, and reconnect behavior can dominate.

## 3. Component scaling order

1. **API and realtime:** preserve stateless request handlers; measure HTTP and socket workloads separately and together. Consider separate API and realtime process pools only when shared event-loop/CPU pressure is demonstrated.
2. **Socket.IO adapter / Redis:** measure publish latency, message fanout, memory, network, and behavior during Redis reconnect. A healthy passive-socket run does not prove high-rate pub/sub capacity.
3. **PostgreSQL:** use query-level timings and pool wait telemetry. Add indexes, caching, read replicas, or partitioning only for a measured query or connection bottleneck. Avoid increasing Prisma pool sizes blindly; connection count multiplies across replicas.
4. **Worker/media:** keep media processing and asynchronous jobs off the latency-sensitive API path. Measure queue depth, processing time, retries, and backpressure.
5. **Network and edge:** measure outbound bandwidth and CDN cache hit rate. Keep internal service traffic on private networking where supported; do not assume public egress is free.
6. **Operations:** configure resource/usage alerts, rate limits, connection caps, graceful drain, and tested rollback before adding capacity.

## 4. Railway cost model

Railway bills usage by resource consumption and plan minimum. The official pricing guide currently lists indicative rates of **$10/GB-month RAM**, **$20/vCPU-month CPU**, **$0.05/GB egress**, and **$0.15/GB volume storage**. Hobby has a $5 monthly minimum with $5 of included usage; charges can exceed the minimum when usage does. See [Railway pricing](https://railway.com/pricing), [usage-based cost guide](https://railway.com/guides/usage-based-vs-fixed-pricing-2026), and [Railway billing FAQ](https://docs.railway.com/pricing/faqs).

For each service and billing period, estimate:

`Monthly resource cost ≈ (average RAM GB × $10) + (average CPU vCPU × $20) + (billable public egress GB × $0.05) + (volume GB × $0.15)`

Apply the plan's included usage/minimum and any applicable plan-specific terms after summing the service usage. The formula is a planning approximation; use the workspace invoice/usage page or `railway usage` as the source of truth.

| Service | Current topology | Cost inputs still needed |
|---|---|---|
| API | 2 replicas | Average RAM/CPU per replica over a full billing period; egress |
| PostgreSQL | 1 staging / 1 production service | Average RAM/CPU, volume size, backup/storage and any read replica cost |
| Redis | 1 staging / 1 production service | Average RAM/CPU, egress, persistence/volume |
| Worker/media | Separate worker service | Average RAM/CPU, media/network egress, storage |
| Frontend | Vercel | Plan/invocation/bandwidth usage from Vercel billing |
| Media edge | Cloudflare Worker/R2 | Requests, CPU, storage, operations, egress under current plan |

Do not multiply a 10-minute peak snapshot by 30 days. Capture average usage and actual billing-period estimates from the dashboard. Record staging and production separately. The current Hobby $5 minimum is not the total operating cost.

## 5. Scale decision gates

- **Before 1,250 VUs:** resolve the per-replica in-flight request backlog with staging-only Prisma pool wait/busy telemetry, then obtain two comparable 1,000-VU passes after the two p95 failures; inspect runner and Railway metrics.
- **Before increasing persistent sockets:** demonstrate a controlled replica restart, client reconnect, room rejoin, and exactly-once message behavior under bounded load.
- **Before separating API/realtime fleets:** show event-loop or CPU contention in the shared deployment.
- **Before increasing Redis topology:** show pub/sub throughput, latency, or memory limits under active fanout.
- **Before database scaling:** correlate route latency with query duration/pool waits and show the database is the limiting resource.
- **Before 25k/50k/100k tiers:** run intermediate representative mixed workloads with room-size skew, active senders, reconnect bursts, and recovery.
- **Before million-scale architecture commitment:** validate intermediate tiers, regional/failure assumptions, operational ownership, and cost per concurrent connection.

## 6. Known gaps to close

- Repeatability remains open: one 1,000-VU pass and two p95 failures (3.874s and 3.610s); latest per-replica diagnostics show severe in-flight request imbalance.
- Complete a staging-only API replica restart/reconnect exercise.
- Capture exact Stage B Railway per-service peak CPU/RAM and runner host telemetry in future artifacts.
- Capture actual billing-period averages and egress before publishing monthly cost scenarios.
- Define expected room-size distributions, messages/second per active sender, read/write ratios, and peak geographic distribution from product analytics.


## Dec 9, 2026 — replica backlog investigation update

Run #48345544964 demonstrated 1,000 VUs / 25 shared accounts, 394,811 requests at 234.83 req/s, zero HTTP failures, zero failed functional checks, p95 3.610s and p99 3.890s. The generator remained healthy. Per-replica runtime samples showed similar average process CPU (62.1% vs 60.3%), event-loop utilization (19.5% vs 16.4%), and event-loop delay p95 (~20.8ms), but average in-flight HTTP requests were 293 on the slow replica versus 3.5 on its peer. Feed median duration was 3.11s versus 20ms. This points to a per-replica queue/backlog, with Prisma pool acquisition a leading but unconfirmed hypothesis. The Prisma pool sampler was disabled during the run; enable it only on staging for the next bounded diagnostic window. No pool-size, index, API replica, Redis, or database-tier change is approved until the pool wait evidence is captured.
