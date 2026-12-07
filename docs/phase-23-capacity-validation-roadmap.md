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
| 23.1 Generator qualification | Prove the load generator can deliver the workload and expose synchronized host/process telemetry | 25-VU local/GitHub, 100-VU, and 250-VU GitHub feed runs passed with substantial generator headroom. 250-VU sanitized artifact verified; staging credentials rotated and exposed artifact deleted. Provisionally qualified through 250 VUs for feed reads only. |
| 23.2 Repeatable feed baseline | Establish a large-fixture staging baseline and progressive capacity curve | 250-VU large-fixture baseline passed: 91,207 requests, 94.68 req/s, p95 118.99ms, p99 178.42ms, zero HTTP failures, 228,005 checks passed. Runner and reported Railway resources had substantial headroom. 500-VU profile being added. | Run 500 VUs with synchronized generator/Railway metrics; review before 1,000 |
| 23.3 High-load latency investigation | Explain any material latency rise or tail-latency regression using app timing, generator, ingress/network, DB/pool, and queue evidence | Initial 250-VU observations show Express p95 33.69ms and client-minus-app residual p95 88.26ms; no bottleneck or saturation identified. Historical 1,500-VU high-latency result remains unexplained and is not reproduced at 250 VUs. | Revisit only if a higher tier produces a measurable latency or saturation signal |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | 250 VUs passed. Next: 500 VUs, then 1,000 VUs only after reviewing the 500-VU run and generator/service headroom. | Progress sequentially; then consider an extended 1,000-VU hold |
| 23.5 Mixed workload and realtime | Combine feed, activity, authentication, chat, and Socket.IO connections/events | Not started | Report connected sockets separately from active senders and HTTP VUs; verify cross-replica delivery/reconnect behavior |
| 23.6 Infrastructure scaling | Evaluate API replicas, PostgreSQL pooling/query behavior, Redis, Worker throughput, and cost | Not started | Scale only the measured bottleneck; retain before/after baselines and cost estimates |
| 23.7 Failure and recovery | Test replica loss and controlled dependency interruptions under bounded load | Not started | Demonstrate recovery, reconnect behavior, error budgets, and no data corruption |
| 23.8 Higher-scale architecture | Design for 25k–50k, 100k+, and an eventual 1M-connection architecture | Not started | Architecture and cost model only; projections must be labeled as projections, not measured capacity |
| 23.9 Capacity closeout | Publish validated limits, operational thresholds, and next constraints | Not started | Certify only the highest repeatably tested workload and exact topology |

## Immediate gates

1. Treat the 2026-12-07 100-VU artifact as sensitive because k6 `setup_data` contained the staging load-test secret and authenticated test-account cookies.
2. Delete the affected GitHub Actions artifact for run `47870374245`.
3. Rotate the staging API `LOAD_TEST_SECRET` and the matching GitHub `staging-load-test` environment secret `SPORTSMACK_LOAD_TEST_SECRET` to the same new random value (at least 32 characters).
4. Rotate staging API `JWT_SECRET` to invalidate the exposed session cookies. This will log out existing staging sessions; do not change production secrets.
5. Verify the workflow's summary-sanitization fix is on `main`, then run a low-load smoke and inspect the artifact to confirm `setup_data` is absent before any higher tier.
6. Preserve the Phase 22 synthetic fixture until all Phase 23 tests that depend on it are complete.

## Next execution sequence

1. Complete the security cleanup and low-load artifact-sanitization verification.
2. Run the manually dispatched 250-VU staging feed profile (5-minute ramp, 10-minute hold, 30-second ramp-down) using the 25-account pool. Capture the same synchronized GitHub runner telemetry and Railway metrics used for the 100-VU test.
3. Review p50/p90/p95/p99, request rate, errors/checks, dropped iterations, generator CPU/RSS/network/file descriptors, and each Railway service/replica before authorizing 500 VUs.
4. Do not run 500/1,000 VUs, Socket.IO mixed-load tests, failure tests, or production tests concurrently with the 250-VU run.
5. Do not alter replicas, connection pools, indexes, Redis configuration, or Worker settings unless the measured baseline identifies a bottleneck.

## Explicit limits of current evidence

The 100-VU result is a feed-read workload using 25 shared staging accounts. It does not demonstrate 100 unique users, persistent connections, active senders, writes, mixed journeys, or production capacity. The prior Phase 22 results at 1,000/2,000 VUs remain historical observations with their original generator/fixture qualifications; they do not certify the current generator for 1,000 VUs. No available evidence proves 1M concurrent users.


## 2026-12-07 — Phase 23.2 250-VU baseline

GitHub Actions run [47878651794](https://github.com/torohr99/ss_new/actions/runs/47878651794) completed successfully on staging. The 250-VU profile (5-minute ramp, 10-minute hold, 30-second ramp-down) reached all 250 VUs and produced 91,207 HTTP requests at 94.68 req/s. All responses were HTTP 200; 228,005/228,005 checks passed; zero iterations were interrupted. HTTP p50/p90/p95/p99 were 98.24/111.14/118.99/178.42ms; maximum 1.38s. Express application p95 was 33.69ms; client-minus-app residual p95 was 88.26ms.

GitHub runner telemetry: 963 samples; host CPU average 3.31%, peak 21.85%; available memory minimum 14.94GB; k6 process CPU average 11.56%, peak 24.98% of one core; k6 RSS peak 217.5MB. Operator-reported Railway peaks: API replicas combined 237MB/0.8 vCPU, PostgreSQL 144MB/0.2 vCPU, Redis 11MB/0.0 vCPU, Worker 71MB/0.0 vCPU. API replica metrics were supplied as combined values, so per-replica balance remains to be recorded.

The 250-VU sanitized artifact was downloaded and inspected; its summary contains no `setup_data`. The summary JSON had a trailing literal backslash-n due to the sanitizer's write operation, which caused the machine-readable assessment to mark the run incomplete even though the k6 log and raw metrics show a pass. A workflow patch corrects the serialization. The summary's threshold flags and HTTP-failure pass/fail counters remain internally inconsistent; retain the raw evidence and use k6's successful exit, human-readable threshold log, and raw request metric points.

**Decision:** 250-VU read-only feed baseline passed on the GitHub-hosted runner. This is 250 concurrent k6 VUs over 25 shared staging accounts, not 250 unique users, persistent sockets, active chat senders, or production users. No application or infrastructure changes are justified. Next tier: 500 VUs, after the workflow patch passes CI.
