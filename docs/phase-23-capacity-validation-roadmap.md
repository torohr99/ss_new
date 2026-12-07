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
| 23.1 Generator qualification | Prove the load generator can deliver the workload and expose synchronized host/process telemetry | 25-VU local/GitHub, 100-VU, 250-VU, and 500-VU GitHub feed runs passed with substantial generator headroom. Sanitized 250- and 500-VU artifacts verified; staging credentials rotated and exposed artifact deleted. Provisionally qualified through 500 VUs for feed reads only. |
| 23.2 Repeatable feed baseline | Establish a large-fixture staging baseline and progressive capacity curve | 250- and 500-VU large-fixture baselines passed. At 500 VUs: 204,137 requests, 178.72 req/s, p95 171.58ms, p99 257.79ms, zero HTTP failures, 510,330 checks passed. Runner had substantial headroom; reported Railway memory remained low, with API CPU mostly around 1.4 vCPU and PostgreSQL peak 0.4 vCPU. 1,000-VU profile added for next controlled run. | Run 500 VUs with synchronized generator/Railway metrics; review before 1,000 |
| 23.3 High-load latency investigation | Explain any material latency rise or tail-latency regression using app timing, generator, ingress/network, DB/pool, and queue evidence | At 500 VUs, Express p95 increased to 112.21ms from 33.69ms at 250 VUs, while client-minus-app residual p95 decreased to 62.29ms from 88.26ms. The added latency is occurring more inside the Express lifecycle, but current timing does not isolate the handler/query/queue responsible. No clear saturation was reported. Historical 1,500-VU high-latency result remains unexplained. | Revisit only if a higher tier produces a measurable latency or saturation signal |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | 250 and 500 VUs passed. Next: 1,000 VUs (12-minute ramp, 15-minute hold); inspect latency and per-replica resource headroom before any extended run. | Progress sequentially; then consider an extended 1,000-VU hold |
| 23.5 Mixed workload and realtime | Combine feed, activity, authentication, chat, and Socket.IO connections/events | Not started | Report connected sockets separately from active senders and HTTP VUs; verify cross-replica delivery/reconnect behavior |
| 23.6 Infrastructure scaling | Evaluate API replicas, PostgreSQL pooling/query behavior, Redis, Worker throughput, and cost | Not started | Scale only the measured bottleneck; retain before/after baselines and cost estimates |
| 23.7 Failure and recovery | Test replica loss and controlled dependency interruptions under bounded load | Not started | Demonstrate recovery, reconnect behavior, error budgets, and no data corruption |
| 23.8 Higher-scale architecture | Design for 25k–50k, 100k+, and an eventual 1M-connection architecture | Not started | Architecture and cost model only; projections must be labeled as projections, not measured capacity |
| 23.9 Capacity closeout | Publish validated limits, operational thresholds, and next constraints | Not started | Certify only the highest repeatably tested workload and exact topology |

## Current safeguards

1. The staging load-test and JWT credentials exposed by the earlier 100-VU artifact were rotated; the exposed artifact was deleted.
2. The workflow sanitizer is merged on `main`. The 500-VU artifact was inspected: `k6-summary.json` is valid JSON and contains no `setup_data`.
3. All Phase 23 load and failure testing remains staging-only.
4. Preserve the Phase 22 synthetic fixture until all Phase 23 tests that depend on it are complete.

## Next execution sequence

1. Run the manually dispatched 1,000-VU staging feed profile (12-minute ramp, 15-minute hold, 30-second ramp-down) using the existing 25-account pool.
2. Capture synchronized Railway metrics for each API replica separately, PostgreSQL, Redis, and Worker. Record UTC start/end and any restarts.
3. Review p50/p90/p95/p99, request rate, errors/checks, interrupted iterations, generator CPU/RSS/network/file descriptors, and app-duration trends before authorizing an extended 1,000-VU hold.
4. If app-duration p95 rises materially above the 500-VU result or API/DB CPU becomes persistently high, pause progression and run a targeted diagnostic repeat with sampled feed diagnostics enabled on staging.
5. Do not run mixed-workload or failure tests concurrently with the 1,000-VU baseline, and do not change replicas, pools, indexes, Redis, or Worker settings without evidence.

## Explicit limits of current evidence

The 500-VU result is a feed-read workload using 25 shared staging accounts. It does not demonstrate 500 unique users, persistent connections, active senders, writes, mixed journeys, or production capacity. The prior Phase 22 results at 1,000/2,000 VUs remain historical observations with their original generator/fixture qualifications; they do not replace the forthcoming Phase 23 1,000-VU run. No available evidence proves 1M concurrent users.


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
