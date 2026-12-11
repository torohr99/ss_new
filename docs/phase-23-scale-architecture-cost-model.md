# Phase 23.8 — Higher-scale architecture and cost model

**Status:** design baseline with actual Railway billing-period baseline; high-scale scenarios remain projections.  
**Last updated:** 2026-12-10  
**Environment:** staging evidence only; no production stress testing.

## 1. Measured starting point

The current test topology is a two-replica Node/Express + Socket.IO API, PostgreSQL, Redis, and a separate media/worker service. Railway Hobby currently has a $5 monthly minimum/usage credit and the project's observed per-replica ceiling has been 8 vCPU / 8 GB RAM. Confirm current plan limits in the Railway dashboard before changing topology.

Validated workload evidence:

- Feed: 250 VUs, 25 shared test accounts; Stage B passed 91,313 requests at 94.83 req/s, p95 114.94ms, p99 174.81ms, zero HTTP failures.
- Passive realtime: run #48327446138 held 250 authenticated sockets for 10 minutes with zero disconnects. The later recovery exercise #48425392275 held 250 active sockets at the end but recorded 944 transport-close disconnects/reconnections during ramp and hold (all recovered; p95 recovery 1.512s). Treat these as different workloads: steady-state soak versus planned scale/redeploy churn.
- Active Game Hub: 10 room sockets, one sender account, 20 messages/10 minutes; all 20 delivered exactly once to all room sockets and persisted exactly once.
- Feed-only 1,000-VU: two post-pool-adjustment passes (#48378754977: p95 120.95ms / p99 188.93ms; #48394610999: p95 160.21ms / p99 312.20ms), each with zero HTTP failures and zero failed checks. Two earlier pre-adjustment p95 failures (3.874s and 3.610s) remain documented; repeatability is now established for the post-adjustment 1,000-VU read-only feed profile.
- Run #48355714751 confirmed pool contention with both API replicas at 3/3 busy connections, waiting-query gauges peaking at 790/399, average Prisma acquisition waits of 110ms/31ms, and datasource execution averages of 1.21ms/1.07ms. The staging API-only pool adjustment to 10 was then tested in run #48378754977: 608,099 requests at 361.26 req/s, p95 120.95ms / p99 188.93ms, zero HTTP failures/check failures. Both pools reached 10/10 busy, but waiting-query gauges peaked at only 3/6 and mean acquisition waits fell to ~0.144ms/0.113ms. Feed diagnostic p95 was 25.36ms / 20.65ms across replicas, and active request maxima were 22/17. PostgreSQL's post-run snapshot was 23/100 connections, 100% cache hit, no blocked queries/deadlocks/temp files; three-hour CPU peak was ~0.707 vCPU and RAM peak ~185MB. The first post-adjustment pass strongly supports the pool change; a second comparable pass is required.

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

- **1,250-VU feed-read gate:** passed twice after the staging-only API pool adjustment (10 connections per API process; Worker remains 3), with 25 shared test accounts. This validates only the exact read-only profile.
- **Before increasing persistent sockets:** demonstrate abrupt single-replica failure, client reconnect, room rejoin, and exactly-once message behavior under bounded load. The completed 2→1→2 scale-only test is graceful scale behavior, not crash failover.
- **Before separating API/realtime fleets:** show event-loop or CPU contention in the shared deployment.
- **Before increasing Redis topology:** show pub/sub throughput, latency, or memory limits under active fanout.
- **Before database scaling:** correlate route latency with query duration/pool waits and show the database is the limiting resource.
- **Before 25k/50k/100k tiers:** run intermediate representative mixed workloads with room-size skew, active senders, reconnect bursts, and recovery.
- **Before million-scale architecture commitment:** validate intermediate tiers, regional/failure assumptions, operational ownership, and cost per concurrent connection.

## 6. Known gaps to close

- Repeatability at 1,000 VUs is established by two post-adjustment passes; the two pre-adjustment p95 failures remain historical evidence. Pool contention is resolved for this workload, with low acquisition waits and balanced feed/runtime samples.
- The staging-only API scale-in/out exercise without redeploy is complete: run #48431092053 held 250 sockets through 2→1→2 with zero disconnects/reconnects/errors. Railway SSH now provides a supported way to target one deployment instance (`--deployment-instance <id>`); the remaining operator step is to enumerate IDs, verify the On Failure restart policy, then conduct a controlled SIGKILL-to-PID-1 test against one staging instance while holding bounded socket traffic. This is not a service-wide restart.
- Capture exact Stage B Railway per-service peak CPU/RAM and runner host telemetry in future artifacts.
- Capture actual billing-period averages and egress before publishing monthly cost scenarios.
- Define expected room-size distributions, messages/second per active sender, read/write ratios, and peak geographic distribution from product analytics.


## Dec 9, 2026 — replica backlog investigation update

Run #48345544964 demonstrated 1,000 VUs / 25 shared accounts, 394,811 requests at 234.83 req/s, zero HTTP failures, zero failed functional checks, p95 3.610s and p99 3.890s. The generator remained healthy. Per-replica runtime samples showed similar average process CPU (62.1% vs 60.3%), event-loop utilization (19.5% vs 16.4%), and event-loop delay p95 (~20.8ms), but average in-flight HTTP requests were 293 on the slow replica versus 3.5 on its peer. Feed median duration was 3.11s versus 20ms. This points to a per-replica queue/backlog, with Prisma pool acquisition a leading but unconfirmed hypothesis. The Prisma pool sampler was disabled during the run; enable it only on staging for the next bounded diagnostic window. No pool-size, index, API replica, Redis, or database-tier change is approved until the pool wait evidence is captured.


## Dec 9, 2026 — 1,000-VU pass and measured pool contention

Run [#48355714751](https://github.com/torohr99/ss_new/actions/runs/48355714751) passed the 1,000-VU feed thresholds: 566,199 requests, 336.68 req/s, p95 1.07s, p99 2.03s, zero HTTP failures, 1,415,485 successful checks, and no interrupted iterations. The profile used 25 shared accounts, a 12-minute ramp, and a 15-minute hold. Generator host CPU averaged 8.87% (max 33.16%); k6 CPU averaged 34.56% of one core (max 87.9%), with 780.8MB maximum RSS.

Prisma diagnostics prove pool contention: each API replica's pool was limited to 3 and reached 3 busy connections. Waiting-query gauges peaked at 790 and 399; mean wait was approximately 110ms and 31.4ms, compared with datasource execution means of 1.21ms and 1.07ms. PostgreSQL post-run stats showed 9/100 connections, 100% cache hit, no blocked queries/deadlocks/temp files; two-hour CPU peak was ~0.664 vCPU and memory peak ~146MB.

Runtime diagnostics showed active HTTP requests averaging 87.4 (max443) on one replica versus 13.4 (max103) on the other, while CPU, event-loop utilization, and event-loop delay were similar. Pool contention is the confirmed bottleneck; request distribution remains a separate issue to reassess after the pool adjustment.

**Next experiment:** staging API DATABASE_URL only: change connection_limit=3 to connection_limit=10, preserve pool_timeout=20 and all other parameters, leave Worker at 3, and leave production unchanged. Two API replicas plus Worker then have a nominal 23-connection application pool budget against PostgreSQL's 100-connection maximum. Re-run the same 1,000-VU profile and monitor database CPU/connections, pool waits, and per-replica request distribution.


## Dec 9, 2026 — post-pool 1,000-VU validation

The first identical 1,000-VU feed run after the staging API pool change (10 connections per API process; Worker remains 3) passed: run [#48378754977](https://github.com/torohr99/ss_new/actions/runs/48378754977), 25 shared accounts, 12-minute ramp, 15-minute hold, 608,099 requests at 361.26 req/s, p95 120.95ms / p99 188.93ms, zero HTTP failures, and zero failed checks. Relative to run #48355714751, p95 improved ~89% and p99 ~91%.

Both API pools reached 10 open/busy connections, but maximum waiting-query gauges were only 3/6 and mean acquisition waits were ~0.144ms/0.113ms. The 501 feed samples showed p95 feed duration of 25.36ms and 20.65ms across replicas; sampled active HTTP request maxima were 22 and 17. PostgreSQL post-run stats showed 23/100 connections, 100% cache hit, and no blocked queries/deadlocks/temp files. This is strong first-pass validation of the pool change, not yet repeatability certification.

**Next gate:** repeat the same 1,000-VU profile once more under the unchanged staging configuration. If it passes, proceed to the bounded staging replica-restart/reconnect exercise. Do not move to 1,250 VUs or change production/Worker/database/Redis topology before those gates.


## Dec 9, 2026 — second post-pool 1,000-VU pass

Run [#48394610999](https://github.com/torohr99/ss_new/actions/runs/48394610999) passed the identical 1,000-VU profile: 606,269 requests at 360.21 req/s, p95 160.21ms / p99 312.20ms, zero HTTP failures, 1,515,660 successful checks, and zero interrupted iterations. This is the second comparable pass after the staging API pool increased to 10 per replica; Worker remains 3 and production remains unchanged.

Railway diagnostics returned 420 pool samples, 501 feed samples, and 52 runtime samples. Both API pools reached 10 busy/open connections; waiting-query gauges peaked at 31/19 and histogram mean wait was ~0.52ms/0.53ms. Feed medians were 14.73ms/15.62ms across replicas. Runtime active-request maxima were 29/22; event-loop delay p95 maxima were ~30–34ms. No API error-level logs were returned. Three-hour metrics maxima: API ~5.11 vCPU / 0.695GB, PostgreSQL ~0.734 vCPU / 0.186GB, Worker ~0.039 vCPU / 0.172GB, Redis ~0.0068 vCPU / 0.0146GB. Post-run PostgreSQL stats were 23/100 connections, 100% cache hit, and no blocked queries/deadlocks/temp files.

**Decision:** repeatability is established for the measured 1,000-VU and 1,250-VU read-only feed profiles (two passing runs at each tier). Planned 250-socket scale-only 2→1→2 recovery also passed. No 25k–1M socket capacity is demonstrated.


## Dec 9, 2026 — Phase 23.7 planned recovery evidence

Run [#48425392275](https://github.com/torohr99/ss_new/actions/runs/48425392275) passed both the 250-socket recovery hold and Game Hub rejoin/fanout/persistence job. During the hold, the operator changed the staging API from 2 replicas to 1, redeployed, restored 2 replicas, and redeployed again; all replicas were reported healthy. At hold end all 250 sockets were active and no connection remained unrecovered, but 944 transport-close disconnects and 944 successful reconnections were recorded (recovery p95 1.512s). The log does not timestamp each disconnect against the operator actions, so not all 944 can be attributed to the scale/redeploy sequence. The Game Hub test verified cross-replica exactly-once fanout and persisted history after reconnect.

This is planned scale/redeploy recovery evidence, not an abrupt single-replica crash test. Railway documents staged scale changes that do not require a full redeploy and gracefully drain removed replicas; a clean scale-only 2→1→2 run remains useful to isolate that behavior. Railway's dashboard and ordinary `railway restart` action are service-deployment scoped, but Railway SSH supports `railway ssh --deployment-instance <instance-id>` to enter one selected replica. The public API's `deployment.instances` field can enumerate instance IDs/statuses. This is targeted container access, not a restart button: a carefully scoped staging drill can inspect PID 1 and terminate it inside exactly one selected instance, allowing Railway's On Failure policy to restart that replica while its sibling serves traffic. Existing CI process-supervisor lifecycle tests provide process-level evidence but not live replica failover proof. Before the drill, verify restart policy and instance mapping, keep a bounded 250-socket hold active, inspect the selected container with read-only `ps`, and only after pre-test confirmation send SIGKILL to PID 1 through the pinned SSH connection. Verify sibling continuity, replacement health, and client recovery. Never use a service-wide restart as a substitute. The integration test left one uniquely marked staging message for cleanup: `PHASE22_SOCKET_INTEGRATION_4726ae47-54c9-4135-ad00-9fd2bafb2c89`.


## Dec 9, 2026 — seven-day staging resource baseline (provisional)

Railway service metrics were sampled over the trailing 168 hours at a 300-second sampling interval (2,017 samples per service). These are **staging-only** averages, not a complete billing-period invoice and not production costs.

| Staging service | Average CPU (vCPU) | Average RAM (GB) | Average RX metric (GB/sample) | Average TX metric (GB/sample) |
|---|---:|---:|---:|---:|
| API (both replicas combined) | 0.05363 | 0.26721 | 0.002132 | 0.004535 |
| PostgreSQL | 0.00924 | 0.13474 | 0.000000312 | 0.000000381 |
| Redis | 0.00208 | 0.01159 | 0.000000008 | 0.000000006 |
| Worker | 0.00192 | 0.15449 | 0.002127 | 0.0000803 |
| **Total** | **0.06687** | **0.56804** | **0.004259** | **0.004616** |

At the published planning rates of $20/vCPU-month and $10/GB-month, linearizing these seven-day average CPU/RAM values to a 30-day month gives an estimated **$7.02/month for staging compute and memory only**, before included usage credits/minimums, volume/storage, backups, and billable public egress. This is a directional run-rate, not an invoice estimate. The network metrics sum to roughly 8.59GB RX and 9.31GB TX across the 2,017 samples, but the service-level RX/TX metrics do not isolate billable public egress from private/inter-service traffic; do not apply the public egress rate to these totals without a billing-page breakdown.

The 168-hour window is a useful provisional baseline, but it does not replace full billing-period averages. Capture the current billing-cycle usage breakdown for both production and staging, including billable public egress, volume/storage, backups, and actual spend. The connected Railway actions available here expose service metrics and database statistics, but not the account's invoice/usage ledger. No Railway variables were inspected.


## Dec 9, 2026 — Phase 23.7 scale-only recovery evidence

Run [#48431092053](https://github.com/torohr99/ss_new/actions/runs/48431092053) completed the 250-socket recovery workflow while the operator scaled the staging API 2→1→2 during the 10-minute hold without redeploy. The operator reported both configurations healthy. The socket artifact recorded 250/250 active at hold end, zero connection errors, zero unexpected disconnects, zero reconnect attempts, and zero unrecovered connections. Connect p95 was 136ms and event-loop-delay p95 21.04ms. The Game Hub integration passed unauthenticated-socket rejection, cross-replica exactly-once delivery, and persisted history after reconnect. This validates planned scale-in/out for this bounded passive-socket workload; it does not test abrupt replica crash or dependency failure. The exact staging cleanup marker is `PHASE22_SOCKET_INTEGRATION_0a4eadc5-6804-4ca8-adc8-d20c8d397c98`.

The earlier run [#48425392275](https://github.com/torohr99/ss_new/actions/runs/48425392275) included redeploys after each scale change and recorded 944 transport-close disconnects, all recovered (p95 recovery 1.512s). Keep these two recovery profiles separate; do not average or merge their reconnect metrics.


## Dec 10, 2026 — 1,250-VU repeatability and actual billing baseline

Two identical 1,250-VU staging feed-read profiles have now passed:
- [Run #48441265015](https://github.com/torohr99/ss_new/actions/runs/48441265015): 837,443 requests, 449.91 req/s, p95 53.63ms / p99 86.66ms, zero HTTP failures, 2,093,595 checks passed, zero interrupted iterations.
- [Run #48450454186](https://github.com/torohr99/ss_new/actions/runs/48450454186): 804,791 requests, 431.76 req/s, p95 140.32ms / p99 211.83ms, zero HTTP failures, 2,011,965 checks passed, zero interrupted iterations.

Both used 25 shared staging accounts, a 15-minute ramp, 15-minute hold, and 30-second ramp-down. This is repeatable capacity for this read-only feed profile only; it does not demonstrate 1,250 unique people, persistent sockets, active senders, mixed traffic at 1,250, or production capacity. See the detailed Phase 23 roadmap for generator and Railway correlation, including the known sanitized-summary threshold inconsistency.

### Actual Railway usage dollars: Nov 5–Dec 5, 2026

| Category | Production | Staging | Combined |
|---|---:|---:|---:|
| CPU | $0.1456 | $0.1256 | $0.2712 |
| Memory | $6.1862 | $2.6387 | $8.8249 |
| Egress | $0.1862 | $0.1783 | $0.3644 |
| Volume | $0.0405 | $0.0322 | $0.0727 |
| Backups | $0.0000 | $0.0000 | $0.0000 |
| **Total** | **$6.5585** | **$2.9748** | **$9.5332** |

Workspace-level usage was $9.7600; approximately $0.2268 is outside the two named projects and remains unallocated. Memory accounts for ~92.6% of the SportSmack project usage total. Treat these as actual historical usage charges, not a scale-out forecast.

Cloudflare Billable Usage and overage were reported as $0.00. Workers is on Free; R2 is listed as Paid but has a free monthly Standard allowance and free egress. The operator believes the Images plan is priced at $5 per 30-day cycle per 100,000 original images stored, but expects the January 10, 2027 invoice/charge to remain $0 because SportSmack is not expected to store a meaningful volume of Cloudflare Images in the coming month. Record $0 as the operator's forecast for the next cycle, not as a verified subscription price or guaranteed invoice outcome. The exact account mapping of 'Images Stream Basic' and whether a minimum fixed commitment applies remain unverified; delivery and transformation charges, if any, are separate. Reconcile against the actual invoice/charge after renewal. Vercel paid-plan charges are $0 per operator report.

**Cost implication:** optimize memory footprint and idle service sizing before CPU. Do not linearly extrapolate this low-traffic billing period to a million-concurrency architecture. The model must separately include API/realtime replicas, Redis/pub-sub, database read/write topology, queue/worker capacity, media storage/delivery, public egress, backups, observability, and regional redundancy.
## 2026-12-10 — recovery and cost-model evidence update

Run #48616047878 added live staging recovery evidence: the supervised API child process was terminated on one specifically selected API replica; the supervisor restarted the API process, the sibling replica remained active, and 131/131 client reconnects succeeded with zero unrecovered sockets (250/250 active at hold end). Railway retained the same deployment-instance ID, so this was a process restart within the instance, not proof of a new container instance. The same date's authorized in-place staging Redis restart resulted in Redis snapshot save/shutdown/restart and both API replicas reconnecting. An authorized staging PostgreSQL restart completed a clean shutdown/checkpoint and restarted from the existing data directory; both API replicas logged transient Prisma E57P01 errors as PostgreSQL terminated existing connections. A post-restart API/database smoke check remains necessary before treating dependency recovery as fully accepted.

These drills do not change the measured feed capacity or cost baseline. They add bounded resilience evidence only. Current Railway actual usage remains $6.5585 production and $2.9748 staging for 2026-11-05 through 2026-12-05; this is historical usage, not a scale projection. Cloudflare Billable Usage/overage was reported as $0 by the operator, but the fixed subscription/invoice remains unverified until the January 10, 2027 renewal invoice. Vercel paid-plan spend is $0 per operator report.

The Phase 23.7 Game Hub verification in run #48616047878 left exact marker `PHASE22_SOCKET_INTEGRATION_b41d7847-833d-42d3-bf0d-0c17fe54a6fe`; remove only that single message with an exact-match staging cleanup and verify matched=1/deleted=1/remaining=0. The same workflow reported five high-severity npm audit findings from its production dependency install; investigate the affected dependency paths separately, without force-upgrading.

## 2026-12-11 — closeout verification update

The exact Game Hub test message from run #48616047878 was removed in staging with `matched=1, deleted=1, remaining=0`. The operator's subsequent `GET /health` returned HTTP success and `status=OK`; however, source inspection confirms `/health` is liveness-only. `GET /api/status` is the dependency readiness endpoint and performs bounded PostgreSQL `SELECT 1` and Redis `PING` checks. A successful `/health` response alone must not be recorded as proof that PostgreSQL and Redis recovered at the application layer. Await `/api/status` showing all three status fields OK, plus a harmless authenticated read.

PR #91 documentation checks all passed and the PR was merged into staging as `e1837bd74189d9673014d900ef6288ab4c0e35dd`. The five high-severity findings from the production dependency install still need a package-level audit; no automatic force-upgrade is authorized. Cloudflare invoice verification remains pending the January 10, 2027 renewal.
