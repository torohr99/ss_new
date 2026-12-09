# SportSmack — Overall Platform Upgrade Roadmap

**Last updated:** 2026-12-09 (after run #48394610999)  
**Current program:** Phase 23 — capacity validation and scale-readiness  
**Operating rule:** all load, chaos, and recovery exercises are staging-only. Production changes require their own review, deploy gate, and smoke verification.

## Executive status

| Phase | Program | Status | Completion estimate | Remaining exit criteria |
|---|---|---:|---:|---|
| 21 | Reliability, backups, outage/recovery/security runbooks | Complete | 100% | Maintain scheduled backups and periodically verify restore procedure |
| 22 | Capacity baseline, diagnostics, and horizontal-scaling foundations | Complete | 100% | Preserve baseline evidence; reopen only for measured regressions |
| 23 | Capacity validation and scale-readiness certification | In progress | ~75% | Complete controlled one-replica recovery, capture actual billing-period costs, run the next gated capacity tier, and publish evidence-based certification |
| 24 | Launch and operational acceptance | Not started | 0% | Production readiness review, alerting/on-call, restore drill, security/privacy review, release/rollback runbooks, launch gates |
| 25 | Growth and scale-out | Not started | 0% | Instrument real-user demand, capacity-triggered scale-out, cost controls, regional/partitioning roadmap, progressive growth validation |

Completion estimates are project-management estimates, not capacity measurements or guarantees.

## Phase 21 — Reliability and operational foundations (complete)

Completed: R2 backup bucket and scheduled database backups; outage/recovery/security/runbook work; smoke-test coverage and operational checks. Continue to retain backup evidence and periodically perform a restore validation rather than treating backup existence as proof of recoverability.

## Phase 22 — Capacity baseline and horizontal-scaling foundations (complete)

Completed: baseline load testing, feed/socket diagnostics, staging fixtures, observability, and the initial horizontal scaling foundation. The Phase 22 production promotion and smoke checks completed. Preserve its results as historical evidence; do not combine unlike fixture, script, or generator conditions into a single capacity claim.

## Phase 23 — Capacity validation and scale-readiness (in progress; ~65%)

The detailed, evidence-linked checklist is maintained in [Phase 23 capacity validation roadmap](phase-23-capacity-validation-roadmap.md). Two comparable 1,000-VU passes after the staging API pool adjustment have now passed: #48378754977 (p95 120.95ms / p99 188.93ms) and #48394610999 (p95 160.21ms / p99 312.20ms).

- 23.1 Generator qualification: **100% complete**; 1,000-VU runner telemetry remained healthy in run #48345544964.
- 23.2 Repeatable feed baseline: **100% through 1,000 VUs**; two comparable post-pool passes (#48378754977 and #48394610999) passed p95/p99 with zero HTTP failures/check failures.
- 23.3 High-load investigation: **100%**; Prisma pool contention was confirmed at pool size 3 and resolved for the tested profile by staging API pool size 10. Second-run wait gauges peaked at 31/19 with mean waits ~0.52ms/0.53ms; feed samples were balanced across replicas.
- 23.4 Progressive HTTP capacity: **100% through 1,000 VUs**; 1,250 VUs remains gated on controlled recovery.
- 23.5 Mixed workload: **100% complete**. Stage A/B passed; 250 passive sockets and 10 active room sockets/one sender/20 messages verified; the 20 test messages were deleted (matched=20, deleted=20).
- 23.6 Scaling decision: **90%**; the staging-only API pool adjustment passed twice; PostgreSQL retained 74 available connections in the post-run snapshot; actual billing-period averages/egress still needed.
- 23.7 Failure/recovery: **10%**; existing Socket.IO reconnect and Game Hub room-rejoin harnesses are identified; operator-coordinated one-replica restart remains outstanding.
- 23.8 Higher-scale architecture/cost model: **70%**; architecture bands and cost formula documented; actual billing-period usage and egress remain outstanding.
- 23.9 Capacity certification: **45%**; 1,000-VU repeatability and the pool bottleneck remediation are evidenced; recovery, cost evidence, and final operational limits remain open.

**Immediate sequence:** run the controlled staging-only one-replica restart/reconnect/rejoin exercise; after it passes, consider a 1,250-VU staging feed test. Keep production, Worker, Redis, PostgreSQL tier, and replica count unchanged. Capture actual billing-period costs before final certification.

## Phase 24 — Launch and operational acceptance (not started)

Phase 24 begins only after Phase 23's evidence-based capacity closeout. Planned work:

1. **Production readiness review:** verify production/staging configuration parity where intended, secrets hygiene, deployment provenance, database migration safety, and dependency health.
2. **Operational ownership:** define service ownership, incident severity, escalation/on-call expectations, support workflow, and communication templates.
3. **Observability and alerting:** define SLOs and alerts for API availability/latency/errors, feed latency, Socket.IO connection health/reconnects, queue/worker lag, PostgreSQL pool waits/connections, Redis health, and provider failures.
4. **Recovery readiness:** perform a production-safe backup restore rehearsal in an isolated environment; validate rollback and deployment recovery. No destructive production experiments.
5. **Security and privacy acceptance:** review authentication/session/CSRF/CORS, authorization boundaries, abuse/rate limits, data retention/deletion, logging redaction, and incident response.
6. **Release controls:** document canary/gradual release, smoke tests, rollback criteria, migration sequencing, and a launch go/no-go checklist.
7. **Launch gate:** no launch approval based solely on synthetic VUs; require operational owners, verified recovery, monitoring, security sign-off, and a support plan.

## Phase 25 — Growth and scale-out (not started)

Phase 25 is demand-led. Scale only when real traffic or repeatable load tests demonstrate a bottleneck.

1. Establish production demand telemetry: DAU/MAU, peak concurrent authenticated users, requests/sec by route, active Socket.IO connections, active rooms, messages/sec, payload/bandwidth, queue lag, and geographic distribution.
2. Define scale triggers and budgets before increasing replicas or database tiers. Include spend alerts and hard/soft usage limits.
3. Scale stateless API and Socket.IO capacity horizontally; validate load-balancer affinity/transport behavior, cross-replica adapter fanout, connection draining, and reconnect storms.
4. Introduce database read scaling, query/index work, caching, or partitioning only from query-level evidence. Protect write consistency and migration/rollback paths.
5. Evaluate Redis topology, sharding/pub-sub capacity, and failure domains before very high connection counts.
6. Separate asynchronous workloads and apply queue backpressure, retry/idempotency, and dead-letter handling where needed.
7. Consider multi-region only after single-region limits, latency distribution, data consistency, and cost justify it.
8. Validate each growth tier with representative mixed journeys and recovery tests; publish actual results and costs, not linear extrapolations.

## Capacity claims and guardrails

- A k6 VU is not a unique human. Current synthetic tests reuse a 25-account staging pool.
- A persistent socket is not an active sender. A Game Hub sender workload is not equivalent to a room full of active writers.
- Stage B used 10 room sockets, one sender account, and 20 messages; it does not demonstrate 10 unique users or high-rate chat.
- The 1,000-VU feed profile has two pre-adjustment latency-gate failures (p95 3.874s and 3.610s), followed by two comparable post-adjustment passes: #48378754977 (p95 120.95ms / p99 188.93ms) and #48394610999 (p95 160.21ms / p99 312.20ms), both with zero HTTP failures/check failures. Repeatability is established only for this read-only profile and 25 shared accounts.
- No current result proves 25k, 50k, 100k, or 1M concurrent users/connections.
- Never run capacity or chaos tests against production. Keep test accounts, fixture data, and cleanup narrowly scoped.
