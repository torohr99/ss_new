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
| 23.1 Generator qualification | Prove the load generator can deliver the workload and expose synchronized host/process telemetry | 25-VU local and GitHub runs passed; 100-VU GitHub run passed with substantial headroom. 50-VU evidence not separately reviewed. Provisional qualification through 100 VUs for feed reads only. | Sanitized artifact workflow, exposed staging credentials rotated, affected artifact deleted; then clean verification run |
| 23.2 Repeatable feed baseline | Establish a large-fixture staging baseline and progressive capacity curve | Protocol documented. 100-VU evidence is a reference point; 250-VU profile is being added. No 250-VU baseline run yet. | Run 250 VUs with synchronized generator/Railway metrics; review before 500 |
| 23.3 High-load latency investigation | Explain any material latency rise or tail-latency regression using app timing, generator, ingress/network, DB/pool, and queue evidence | Not started; wait for 23.2 baseline observations | Identify the first limiting resource before changing code or service settings |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | Not started | Progress 250 → 500 → 1,000 VUs only after each preceding tier passes; then consider an extended 1,000-VU hold |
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
