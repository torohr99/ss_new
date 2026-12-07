# Phase 23 — capacity validation and scale-readiness roadmap

**Environment:** staging for all load and failure tests  
**Production load tests:** prohibited  
**Principle:** report measured capacity by workload and topology; do not extrapolate a small feed test into a total-user or 1M-concurrency claim.

## Measurement rules

Keep these quantities distinct:

- **HTTP VUs:** concurrent k6 virtual users executing the configured scenario.
- **Accounts:** authenticated test accounts; the current staging pool has 25 provisioned accounts, reused across VUs.
- **Request rate:** completed HTTP requests per second.
- **Persistent connections:** concurrent Socket.IO/WebSocket connections.
- **Active senders:** clients actively emitting events or messages.
- **Unique people:** not represented by VUs or the current synthetic account pool.

Every result must include the exact script/commit, staging deployment SHA, fixture revision, UTC window, workload shape, k6 summary, generator telemetry, per-replica/API and dependency metrics, and missing telemetry. Missing metrics are unknown, not zero.

## Phase status

| Workstream | Objective | Current status | Exit gate |
|---|---|---|---|
| 23.1 Generator qualification | Prove the load generator can deliver the workload and expose synchronized host/process telemetry | 25-VU local/GitHub, 100-VU, 250-VU, 500-VU, and 1,000-VU GitHub feed runs completed with synchronized telemetry. The 1,000-VU runner sustained the full profile without host saturation; k6 CPU averaged 24.97% of one core and peaked at 81.99%, RSS peaked at 676.5 MB, and file descriptors reached 1,008. Provisionally qualified through 1,000 VUs for this feed scenario, pending confirmation of runner open-file limits before going higher. |
| 23.2 Repeatable feed baseline | Establish a large-fixture staging baseline and progressive capacity curve | 250- and 500-VU large-fixture baselines passed. The 1,000-VU run completed 381,213 requests at 226.80 req/s with zero HTTP failures, 953,020 passing checks, and no interrupted iterations, but failed the p95 gate: 3,874ms against a 2,000ms limit (p99 4,110ms passed). The next action is diagnosis, not higher load. | Run 500 VUs with synchronized generator/Railway metrics; review before 1,000 |
| 23.3 High-load latency investigation | Explain any material latency rise or tail-latency regression using app timing, generator, ingress/network, DB/pool, and queue evidence | The 1,000-VU run localizes the failure inside Express: application request p95 3,846ms, client-minus-app residual p95 32ms, HTTP waiting p95 3,873ms, response receiving p95 1.88ms. One-minute buckets show p95 rising from ~251ms at 546 VUs to ~518ms at 630, ~1,390ms at 713, ~1,770ms at 796, and ~2,853ms at 879; during the 1,000-VU hold it remains ~3,300–4,200ms. Operator-reported Railway peaks: API 449MB combined (individual peak readings 295/152MB) and 1.8 vCPU combined (individual peaks 0.96/0.95), PostgreSQL 144MB/0.5 vCPU, Redis 11MB/0.0 vCPU, Worker 72MB/0.0 vCPU. Generator host CPU averaged 6.47% and peaked 29.07%; available memory minimum 14.4GB; k6 CPU averaged 24.97% of one core and peaked 81.99%; RSS peaked 676.5MB; file descriptors peaked 1,008. This points to application-side queueing or time waiting for a downstream operation, but does not identify the exact handler, Prisma pool wait, query, or queue. The historic 1,500-VU result remains separately qualified. | Revisit only if a higher tier produces a measurable latency or saturation signal |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | 250 and 500 VUs passed; 1,000 VUs failed the p95 threshold. Pause progression. Add a 750-VU diagnostic tier (10-minute ramp, 10-minute hold) and investigate the 1,000-VU run's existing feed diagnostics before rerunning 1,000 VUs. | Progress sequentially; then consider an extended 1,000-VU hold |
| 23.5 Mixed workload and realtime | Combine feed, activity, authentication, chat, and Socket.IO connections/events | Not started | Report connected sockets separately from active senders and HTTP VUs; verify cross-replica delivery/reconnect behavior |
| 23.6 Infrastructure scaling | Evaluate API replicas, PostgreSQL pooling/query behavior, Redis, Worker throughput, and cost | Not started | Scale only the measured bottleneck; retain before/after baselines and cost estimates |
| 23.7 Failure and recovery | Test replica loss and controlled dependency interruptions under bounded load | Not started | Demonstrate recovery, reconnect behavior, error budgets, and no data corruption |
| 23.8 Higher-scale architecture | Design for 25k–50k, 100k+, and an eventual 1M-connection architecture | Not started | Architecture and cost model only; projections must be labeled as projections, not measured capacity |
| 23.9 Capacity closeout | Publish validated limits, operational thresholds, and next constraints | Not started | Certify only the highest repeatably tested workload and exact topology |

## Current safeguards

1. The staging load-test and JWT credentials exposed by the earlier 100-VU artifact were rotated; the exposed artifact was deleted.
2. The workflow sanitizer is merged on `main`. The 500- and 1,000-VU artifacts were inspected; their summaries are valid JSON and contain no `setup_data`.
3. All Phase 23 load and failure testing remains staging-only.
4. Preserve the Phase 22 synthetic fixture until all Phase 23 tests that depend on it are complete.
5. Do not raise VUs above 1,000 or change pools, indexes, replicas, Redis, or Worker settings until the 1,000-VU application-side latency is diagnosed.

## Next execution sequence

1. Inspect Railway API logs for `feed_diagnostics` events during 2026-12-07 19:05:20–19:33:50 UTC. Sample both replicas and both feed types. Compare `socialGraphDurationMs`, `friendshipQueryDurationMs`, `blockQueryDurationMs`, `postFetchDurationMs`, `countAggregationDurationMs`, `likeCountQueryDurationMs`, `commentCountQueryDurationMs`, and `requestDurationMs`. These measurements include Prisma pool acquisition time; slow query execution versus pool wait still needs database-side correlation.
2. Capture PostgreSQL active/idle sessions and wait events during a diagnostic run; take before/after `pg_stat_statements` snapshots so calls and execution time can be attributed to that run.
3. If the original diagnostic logs are unavailable or too noisy, temporarily set staging API `FEED_DIAGNOSTICS_SLOW_MS=10000` and `FEED_DIAGNOSTICS_SAMPLE_EVERY=500`, redeploy staging, and run the new 750-VU diagnostic profile (10-minute ramp, 10-minute hold, 30-second ramp-down). This suppresses routine 250ms slow-event logging while sampling one feed response per 500 requests per process. Restore both variables to their prior/default state after the test.
4. Confirm GitHub runner `ulimit -n` before testing above 1,000 VUs; the 1,000-VU process reached 1,008 open descriptors.
5. Use the per-operation evidence to decide whether the bottleneck is Prisma pool wait, a particular query, CPU/event-loop work, or another Express middleware/queue. Make one narrowly scoped staging change only after the cause is supported.
6. Re-run 1,000 VUs after the change. Do not progress to 1,250/1,500/2,000 until the 1,000-VU p95 gate passes and a repeat confirms it.
7. Do not run mixed-workload or failure tests concurrently with feed diagnostics.

## Explicit limits of current evidence

The 1,000-VU result is a feed-read workload using 25 shared staging accounts. It does not demonstrate 1,000 unique users, persistent connections, active senders, writes, mixed journeys, or production capacity. A VU test can complete with all HTTP requests and checks passing while still failing its latency SLO. The Phase 22 historical 1,000/2,000-VU results remain separate because their fixture, script, and generator conditions differ. No available evidence proves 1M concurrent users.


## 2026-12-07 — Phase 23.2 250-VU baseline

GitHub Actions run [47878651794](https://github.com/torohr99/ss_new/actions/runs/47878651794) completed successfully on staging. The 250-VU profile (5-minute ramp, 10-minute hold, 30-second ramp-down) reached all 250 VUs and produced 91,207 HTTP requests at 94.68 req/s. All responses were HTTP 200; 228,005/228,005 checks passed; zero iterations were interrupted. HTTP p50/p90/p95/p99 were 98.24/111.14/118.99/178.42ms; maximum 1.38s. Express application p95 was 33.69ms; client-minus-app residual p95 was 88.26ms.

GitHub runner telemetry: 963 samples; host CPU average 3.31%, peak 21.85%; available memory minimum 14.94GB; k6 process CPU average 11.56%, peak 24.98% of one core; k6 RSS peak 217.5MB. Operator-reported Railway peaks: API replicas combined 237MB/0.8 vCPU, PostgreSQL 144MB/0.2 vCPU, Redis 11MB/0.0 vCPU, Worker 71MB/0.0 vCPU. API replica metrics were supplied as combined values, so per-replica balance remains to be recorded.

The 250-VU sanitized artifact was downloaded and inspected; its summary contains no `setup_data`. The summary JSON had a trailing literal backslash-n due to the sanitizer's write operation, which caused the machine-readable assessment to mark the run incomplete even though the k6 log and raw metrics show a pass. A workflow patch corrects the serialization. The summary's threshold flags and HTTP-failure pass/fail counters remain internally inconsistent; retain the raw evidence and use k6's successful exit, human-readable threshold log, and raw request metric points.

**Decision:** 250-VU read-only feed baseline passed on the GitHub-hosted runner. This is 250 concurrent k6 VUs over 25 shared staging accounts, not 250 unique users, persistent sockets, active chat senders, or production users. No application or infrastructure changes are justified. Next tier: 500 VUs, after the workflow patch passes CI.


## 2026-12-07 — Phase 23.2 500-VU baseline passed

GitHub Actions run [47891649313](https://github.com/torohr99/ss_new/actions/runs/47891649313) passed with 500 VUs, 25 shared staging accounts, an 8-minute ramp and 10-minute hold. It completed 204,137 HTTP requests at 178.72 req/s, with zero HTTP failures, 510,330/510,330 checks passing, and no interrupted iterations. HTTP p50/p90/p95/p99 were 84.64/141.40/171.58/257.79 ms; maximum 1.345 s. Express application p95 was 112.21 ms and client-minus-app residual p95 was 62.29 ms.

Runner telemetry (1,142 samples): host CPU averaged 4.06%, peaked at 13.07%; available memory never fell below 14.78 GB; k6 CPU averaged 16.07% of one core and peaked at 34.97%; k6 RSS peaked at 376.9 MB; file descriptors peaked at 508. The sanitized summary is valid JSON and contains no `setup_data`.

Operator-reported Railway peaks: API memory 254 MB combined (replica peaks 128/126 MB); API CPU 2.5 vCPU combined peak reported, with individual replica peaks 1.16/0.80 vCPU and later sustained observation around 1.4 vCPU; PostgreSQL 144 MB/0.4 vCPU; Redis 11 MB/0.0 vCPU; Worker 123 MB peak (mostly around 70 MB)/0.0 vCPU. CPU peaks were not confirmed to be simultaneous.

Throughput increased about 1.89x from the 250-VU result while VUs doubled. Overall p95 rose from 118.99 to 171.58 ms. Express p95 rose from 33.69 to 112.21 ms, while the outside-Express residual fell from 88.26 to 62.29 ms. This warrants monitoring and possible route/query-level diagnostics at the next tier, but does not yet identify a bottleneck or justify scaling.

**Decision:** 500-VU read-only feed baseline passed; generator qualification is provisionally extended through 500 VUs for this scenario. Next: manually run 1,000 VUs with a 12-minute ramp and 15-minute hold, then reassess before any longer hold or mixed workload.


## 2026-12-07 — Phase 23.2 1,000-VU latency-gate failure

**GitHub Actions run:** [47898237924](https://github.com/torohr99/ss_new/actions/runs/47898237924)  
**Artifact:** `phase23-1-staging-1000vu-47898237924` (sanitized; summary JSON valid; no `setup_data`)  
**Target:** staging API and frontend only  
**Profile:** 1,000 VUs; 25 shared staging accounts; 12-minute ramp; 15-minute hold; 30-second ramp-down  
**k6:** 2.2.0; `SportSmack/load-tests/api-feed-persistent-oss.js`

| Metric | Result |
|---|---:|
| Requests | 381,213 |
| Throughput | 226.80 req/s |
| HTTP p50 / p90 / p95 / p99 | 196.43 / 3,699.92 / 3,874.22 / 4,110 ms |
| Maximum HTTP duration | 5,142.90 ms |
| HTTP failures | 0 / 381,213 |
| Functional checks | 953,020 passed; 0 failed |
| Interrupted iterations | 0 |
| Express application p95 | 3,846.04 ms |
| Client-minus-app residual p95 | 32.42 ms |
| HTTP waiting p95 | 3,872.92 ms |
| Response receiving p95 | 1.88 ms |

Only `http_req_duration p(95)<2000` failed. The p99 threshold `p(99)<5000` passed at 4.11s, and the HTTP failure threshold passed at 0.00%. k6 exited 99 because of the p95 threshold. All feed requests returned HTTP 200 and every functional check passed.

### Latency progression during ramp

One-minute buckets from the raw k6 metric stream show p95 increasing with active VUs: about 251ms at 546 VUs, 518ms at 630, 1,390ms at 713, 1,770ms at 796, and 2,853ms at 879. At 1,000 VUs during the hold, p95 remained approximately 3,300–4,200ms. The application-duration p95 closely tracks HTTP p95; the client-minus-app residual remains about 31–34ms in the 1,000-VU hold. The bottleneck is therefore within the measured Express request lifecycle, not primarily the generator-to-service network or response download.

### Generator and Railway observations

Generator telemetry: 1,680 samples; host CPU average 6.47%, maximum 29.07%; available memory minimum 14,435MB; k6 process CPU average 24.97% of one core, maximum 81.99%; k6 RSS maximum 676.5MB; open file descriptors maximum 1,008. Network deltas: approximately 3.88GB received and 290MB sent. The generator did not show host CPU or memory saturation, but the open-file limit must be checked before going above 1,000 VUs.

Operator-reported Railway observations: API memory 449MB combined (individual peak readings 295MB and 152MB); API CPU 1.8 vCPU combined peak (individual peak readings 0.96 and 0.95 vCPU); PostgreSQL 144MB/0.5 vCPU; Redis 11MB/0.0 vCPU; Worker 72MB/0.0 vCPU. Peak timestamps were not provided, so individual maxima should not be assumed simultaneous. These observations do not show obvious CPU or memory exhaustion, but do not rule out internal queueing or connection-pool waits.

### Diagnosis status and decision

**The 1,000-VU feed baseline failed its p95 latency gate.** Do not certify 1,000 VUs and do not increase load yet. The measured latency is inside the Express lifecycle. Candidate causes include Prisma pool acquisition/waiting, slow query execution under concurrency, and application-side/event-loop queueing. The existing feed diagnostics record per-stage elapsed times, including Prisma operation wall time, but the corresponding Railway log records have not yet been correlated with the test. No pool, query, index, replica, Redis, Worker, or Railway plan change is justified yet.

Next: inspect the existing `feed_diagnostics` records for the test window. If those records cannot be used, use a bounded sampled diagnostic run at 750 VUs, with temporary staging-only diagnostic settings and before/after PostgreSQL snapshots. Fix only a measured bottleneck, then repeat 1,000 VUs before moving higher.
