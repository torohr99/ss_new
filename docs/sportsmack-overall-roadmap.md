# SportSmack — Overall Platform Upgrade Roadmap

**Last updated:** 2026-12-12 (staging API branch corrected; proxy validation passed; backup restore/cleanup and UptimeRobot notification delivery confirmed)  
**Current program:** Phase 24 — launch and operational acceptance  
**Operating rule:** all load, chaos, and recovery exercises are staging-only. Production changes require their own review, deploy gate, and smoke verification.

## Executive status

| Phase | Program | Status | Completion estimate | Remaining exit criteria |
|---|---|---:|---:|---|
| 21 | Reliability, backups, outage/recovery/security runbooks | Complete | 100% | Maintain scheduled backups and periodically verify restore procedure |
| 22 | Capacity baseline, diagnostics, and horizontal-scaling foundations | Complete | 100% | Preserve baseline evidence; reopen only for measured regressions |
| 23 | Capacity validation and scale-readiness certification | Complete | 100% | Maintain measured evidence and monitor operating guardrails; Cloudflare invoice is a deferred Jan 10, 2027 billing follow-up |
| 24 | Launch and operational acceptance | In progress | ~50% (project estimate) | Verify PostgreSQL after the scheduled maintenance window; close security/privacy residuals; rehearse staging rollback; approve constrained-launch traffic/spend ceilings |
| 25 | Growth and scale-out | Not started | 0% | Instrument real-user demand, capacity-triggered scale-out, cost controls, regional/partitioning roadmap, progressive growth validation |

Completion estimates are project-management estimates, not capacity measurements or guarantees.

## Phase 21 — Reliability and operational foundations (complete)

Completed: R2 backup bucket and scheduled database backups; outage/recovery/security/runbook work; smoke-test coverage and operational checks. Continue to retain backup evidence and periodically perform a restore validation rather than treating backup existence as proof of recoverability.

## Phase 22 — Capacity baseline and horizontal-scaling foundations (complete)

Completed: baseline load testing, feed/socket diagnostics, staging fixtures, observability, and the initial horizontal scaling foundation. The Phase 22 production promotion and smoke checks completed. Preserve its results as historical evidence; do not combine unlike fixture, script, or generator conditions into a single capacity claim.

## Phase 23 — Capacity validation and scale-readiness (complete)

The detailed, evidence-linked checklist is maintained in [Phase 23 capacity validation roadmap](phase-23-capacity-validation-roadmap.md). Two comparable 1,000-VU passes after the staging API pool adjustment and two comparable 1,250-VU passes have now passed. The two 1,250 runs are #48441265015 (p95 53.63ms / p99 86.66ms) and #48450454186 (p95 140.32ms / p99 211.83ms); each used 25 shared staging accounts.

- 23.1 Generator qualification: **100% complete for the 1,250-VU feed-read generator profile**; run #48450454186 host CPU averaged 12.02% (max 42.86%), k6 CPU averaged 46.48% of one core (max 134.78%), and RSS peaked at 966MB. No host saturation was observed.
- 23.2 Repeatable feed baseline: **100% through 1,250 VUs for the exact read-only feed profile**; two comparable 1,000-VU passes and two 1,250-VU passes (#48441265015, #48450454186) passed latency, HTTP failure, and functional-check gates. All use 25 shared staging accounts.
- 23.3 High-load investigation: **100%**; Prisma pool contention was confirmed at pool size 3 and resolved for the tested profile by staging API pool size 10. Second-run wait gauges peaked at 31/19 with mean waits ~0.52ms/0.53ms; feed samples were balanced across replicas.
- 23.4 Progressive HTTP capacity: **100% through 1,250 VUs for the feed-read profile**; the 1,250-VU tier passed twice. No higher tier is authorized or measured.
- 23.5 Mixed workload: **100% complete**. Stage A/B passed; 250 passive sockets and 10 active room sockets/one sender/20 messages verified; the 20 test messages were deleted (matched=20, deleted=20).
- 23.6 Scaling decision: **98%**; staging API pool 10 and Worker pool 3 are retained; 2→1→2 planned scale-only recovery passed for 250 passive sockets. Actual Railway usage for Nov 5–Dec 5 was $6.56 production and $2.97 staging; Cloudflare Billable Usage/overage is $0 and the operator expects the Jan 10, 2027 renewal charge to remain $0 given negligible planned image storage, pending invoice verification. Vercel paid-plan spend is $0.
- 23.7 Failure/recovery: **75%**; planned 2→1→2 scale-only recovery passed with 250/250 sockets, zero disconnects/reconnects, and successful Game Hub fanout/rejoin checks. Abrupt process crash and Redis/PostgreSQL interruption remain untested.
- 23.8 Higher-scale architecture/cost model: **85%**; architecture bands and actual Railway billing baseline are documented. Million-concurrency architecture, mixed-workload validation, regional/failure-domain design, and scale cost projections remain unproven.
- 23.9 Capacity certification: **78%**; repeatable 1,250-VU feed-read and planned 250-socket scale-in/out recovery are documented; Railway cost evidence is captured. Cloudflare invoice reconciliation after Jan 10, final operating thresholds, a decision on guarded replica-specific crash testing, and explicit capacity certification remain.

**Immediate sequence:** reconcile the Cloudflare charge after Jan 10; decide whether to build a guarded staging-only replica-specific crash-injection mechanism (Railway has no supported healthy-replica restart selector); finalize SLO/alert and cost guardrails; then publish Phase 23 capacity certification. Keep production untouched and staging API pool 10 / Worker pool 3 unchanged unless new evidence justifies a change.

## Phase 24 — Launch and operational acceptance (in progress)

Phase 23 is closed. Phase 24 is active; the detailed live checklist is [Phase 24 production launch readiness](phase-24-production-launch-readiness.md). The read-only infrastructure inventory is complete. Both production and staging now run the patched dependency tree; the staging API/Worker are on the intended `staging` branch, and post-deployment staging smoke run #48796174392 passed dependency readiness, both audits, backend security smoke tests, and frontend reachability. The production API/Worker/backup service are online on the approved `main` deployment. Remaining work is recovery, monitoring, residual security review, rollback rehearsal, and go/no-go. Planned work:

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
- The 1,000-VU feed profile has two pre-adjustment latency-gate failures (p95 3.874s and 3.610s), followed by two comparable post-adjustment passes. The 1,250-VU feed profile passed twice (#48441265015 and #48450454186). Repeatability is established only for this read-only profile and 25 shared accounts.
- No current result proves 25k, 50k, 100k, or 1M concurrent users/connections.
- Never run capacity or chaos tests against production. Keep test accounts, fixture data, and cleanup narrowly scoped.


## Actual operating-cost baseline (Nov 5–Dec 5, 2026)

Railway CLI 5.71.0 reported $6.5585 usage for production and $2.9748 for staging, $9.5332 combined. Production categories: CPU $0.1456, memory $6.1862, egress $0.1862, volume $0.0405, backups $0. Staging: CPU $0.1256, memory $2.6387, egress $0.1783, volume $0.0322, backups $0. Memory was ~92.6% of combined project usage. Workspace total was $9.7600, leaving ~$0.2268 outside the two SportSmack projects. This is historical baseline usage, not projected cost at scale.

Cloudflare Billable Usage and overage are $0.00 per operator report. Workers is Free; R2 is Paid/pay-as-you-go with monthly Standard allowances and free egress. Images Stream Basic may carry a separate $5/month fixed bundle fee that is not represented by Billable Usage; verify the subscription details/next invoice. Vercel paid-plan charges are $0 per operator report.

## Long-term target: millions of concurrent users

The product goal is a million-plus concurrent-user service, but this remains an architecture and validation target—not a demonstrated capacity. Current measured evidence is limited to 1,250 HTTP VUs on a read-only feed profile using 25 shared staging accounts, 250 passive Socket.IO clients in a separate recovery test, and a small active Game Hub sender test. None of those equals one million concurrent unique people or a million simultaneous mixed-activity sessions.

Reaching the target requires staged proof, not a linear multiplier on the present Railway topology:
1. Define product-level concurrency precisely: authenticated sessions, persistent sockets, actively messaging users, requests/sec, feed reads/writes, room-size distribution, media delivery, and geographic distribution.
2. Establish representative synthetic identities and data at increasing scale without reusing 25 accounts for all clients; test account isolation, authorization, rate limits, privacy/block semantics, and data lifecycle.
3. Qualify distributed load generators and network capacity before 5k–10k+ client tests; single GitHub-hosted runner tests are not an adequate generator plan for 1M.
4. Validate HTTP, passive sockets, active senders/fanout, and mixed journeys independently, then together, at each tier (1k, 5k, 10k, 25k, 50k, 100k, then larger).
5. Architect for independent horizontal API and realtime gateway fleets, partitioned room/pub-sub ownership, backpressure/durable queues, database read/write partitioning and replicas, cache strategy, and multi-region failure isolation where measured needs justify them.
6. Set per-tier SLOs, reconnect/failure tests, observability, incident staffing, and monthly cost budgets before expanding.
7. Reassess provider/platform fit: current Railway Hobby and Vercel Free are development/staging/early-production baselines, not a pre-certified million-concurrency deployment design. A target of this magnitude will require production-grade multi-region capacity planning, load testing, operational ownership, and likely a different or expanded infrastructure arrangement.

Phase 24 is the constrained production launch/operational-acceptance gate after Phase 23. Phase 25 is the demand-led growth and architecture program that progressively proves the million-concurrency target. A successful Phase 24 launch must not be presented as proof of the long-term million-user goal.
## 2026-12-10 — Phase 23 resilience evidence update

Run #48616047878 adds a staging-only supervised API process-failure drill and controlled dependency restarts. The API child process on one selected replica was terminated through a staging-guarded, PID-verified command; the supervisor restarted it, the sibling replica continued, and 131 socket reconnects succeeded with zero unrecovered connections (250/250 active at hold end; recovery p95 2.429s). The deployment-instance identifier remained the same, so this is a supervised process restart, not a new-instance replacement. The Game Hub cross-replica exactly-once and persisted-history checks passed.

Authorized in-place restarts of staging Redis and PostgreSQL also completed. Redis saved its snapshot and both API replicas reconnected. PostgreSQL performed a clean shutdown/checkpoint and logged ready-to-accept-connections after startup; both API replicas recorded transient Prisma E57P01 errors during connection termination. A post-restart API/DB/Redis health smoke and harmless authenticated read are still required, as is exact cleanup of the run's single Game Hub marker. Phase 23 remains active until these closeout checks, operating thresholds, and final cost guardrails are recorded. Cloudflare invoice verification remains scheduled for the January 10, 2027 renewal.

## 2026-12-11 — Phase 23 cleanup and Phase 24 readiness

The Game Hub test message from run #48616047878 was removed with exact-match staging cleanup (`matched=1, deleted=1, remaining=0`). The operator's `GET /health` request returned `status=OK`, but this endpoint is liveness-only. The application dependency-readiness endpoint is `GET /api/status`, which checks PostgreSQL with `SELECT 1` and Redis with `PING`; this check and a harmless authenticated read remain required after the controlled dependency restarts.

PR #91 passed backend, frontend, and Cloudflare Worker CI and was merged into staging at `e1837bd74189d9673014d900ef6288ab4c0e35dd`. Remaining Phase 23 gates: dependency readiness verification, audit of five high-severity production dependency findings, final operational SLO/alert/cost guardrails, and Cloudflare invoice reconciliation after January 10, 2027. Do not call Phase 23 fully complete until those gates are addressed or explicitly accepted as deferred.

Phase 24 preparation may begin in parallel on staging: define production SLOs, alert ownership, launch limits, rollback/migration acceptance, and restore rehearsal plans. No production deployment, production load test, or production configuration change is included in this preparation.


## 2026-12-11 — final Phase 23 status and remaining merge gate

The operator confirmed the staging dependency-readiness endpoint `GET /api/status` returned `status=OK`, `database=OK`, and `redis=OK` at 2026-12-11T13:07:40.230Z after the controlled PostgreSQL and Redis restarts. The Game Hub cleanup is complete (`matched=1, deleted=1, remaining=0`). Phase 23's capacity and recovery exercises are complete.

The five high-severity production dependency findings were traced to the Socket.IO Engine.IO/`ws` chain. PR [#93](https://github.com/torohr99/ss_new/pull/93) retained Socket.IO 4.8.3 and merged patched Engine.IO 6.6.13 and `ws` 8.23.2 into staging at commit `2dea9af18397ff09be54f7336f36f8a80c14581b`. GitHub Actions run [48790192193](https://github.com/torohr99/ss_new/actions/runs/48790192193) passed all three required jobs: backend, frontend, and Cloudflare Worker. The operator reports the regenerated lockfile passes `npm audit --omit=dev` with zero vulnerabilities. **Phase 23 is technically complete.** No production deployment is included.

Initial constrained-launch objectives are documented in the detailed Phase 23 roadmap: API availability 99.9%; normal API/feed p95 ≤500ms and p99 ≤1,000ms; 5xx <0.5%; alert thresholds for socket reconnects, PostgreSQL pool waits/connections, Redis dependency health, worker queue age, and cost anomalies. These are defined guardrails, not yet configured alerting; Phase 24 implements telemetry, routing, ownership, and runbooks.

Cloudflare invoice/subscription reconciliation remains scheduled for the January 10, 2027 renewal. It is a deferred billing follow-up and does not require further Phase 23 load testing. Phase 23 is complete.

## Updated Phase 24 — launch and operational acceptance

Phase 24 turns the tested staging system into a controlled, supportable production launch. It will:
1. Implement the Phase 23 SLOs as dashboards, alerts, alert routing, named owners, and incident/runbook procedures.
2. Establish a constrained initial production traffic/concurrency envelope and spend budget; enforce rate limits, quotas, and scale approval gates.
3. Rehearse database backup restoration in an isolated target and prove deployment rollback, migration sequencing, and smoke-test recovery.
4. Complete production configuration/security/privacy review, dependency scanning, authorization/abuse checks, data retention/deletion, and logging redaction.
5. Exercise canary/gradual releases, define go/no-go and rollback criteria, and verify customer support/incident communications.
6. Approve a limited launch only when recovery, observability, security, staffing, and cost controls are demonstrably ready.

Phase 24 does not prove million-user capacity. It makes the initial launch safe and observable while creating the operating controls needed to grow.

## Updated Phase 25 — measured growth toward millions

Phase 25 grows capacity in evidence-backed tiers rather than multiplying today's replica count or extrapolating VUs. It will:
1. Instrument real demand: unique active users, peak concurrent sessions, HTTP requests/sec, persistent sockets, active senders, room sizes/fan-out, media bandwidth, queue lag, and geography.
2. Build distributed load generators and representative synthetic identities/data; validate each tier with realistic mixed user journeys.
3. Scale API and realtime gateway fleets independently; prove connection draining, load-balancer behavior, cross-replica fan-out, and reconnect-storm recovery.
4. Add partitioned room/pub-sub ownership, Redis sharding or managed messaging, durable queues, backpressure, retries, and idempotency as measured bottlenecks require.
5. Scale PostgreSQL through query/index optimization, caching, read replicas, and carefully designed partitioning while preserving consistency and safe migrations.
6. Evaluate multi-region routing and failure isolation only after single-region limits and regional demand justify it.
7. Publish measured capacity, recovery, and cost at each tier (for example 1k, 5k, 10k, 25k, 50k, 100k, then larger). Each tier has explicit SLO, spend, and rollback gates.

The million-concurrent-user goal remains a long-term architecture and validation target. No current test proves that capacity. Reaching it requires intermediate measured tiers, distributed infrastructure, representative active workloads, and an operating budget/staffing model.

## 2026-12-11 — Phase 24 acceptance status refresh

Phase 24 remains in progress. The production dependency security patch is deployed, the staging runtime is on the intended staging branch, and the latest production and staging smoke workflows passed. The December 11 automated R2 backup was downloaded, SHA-256 verified against the backup service's byte-verified object, and decrypted with the existing offline age identity; the isolated local PostgreSQL 18 restore, structural checks, representative counts, and harmless read have passed; the disposable container and plaintext dump have since been removed while the encrypted artifact and offline age identity were retained.

Both PostgreSQL services display the same scheduled high-severity Railway security update, CVE-2026-116304. Railway says it will snapshot first and automatically apply the update during its Saturday 10:00–Sunday 18:00 UTC maintenance window. Verify PostgreSQL and application dependency health after the window.

Other Phase 24 gates remain: UptimeRobot notification delivery verification; proxy trust and legacy auth-token residual review; real-R2/deployed Media Worker acceptance and image deletion/cache policy; sensitive-data logging review; disposition of the empty-summary staging patch; staging rollback/recovery rehearsal; and operator-approved constrained-launch traffic and spend limits. Phase 24 is not a million-concurrency certification, and Phase 25 remains the measured growth/scale-out program.

## 2026-12-11 — Phase 24 backup and uptime evidence update

The automated December 11 R2 backup has passed an isolated local PostgreSQL 18 restore, structural validation, representative exact row counts, and a separate read check. The operator completed local cleanup of the disposable container and plaintext dump while retaining the encrypted backup and offline age identity. The operator confirms repeated successful production UptimeRobot checks of `/api/status`; notification routing and alert delivery remain to be verified. Production and staging APIs are 2/2 online with Workers, PostgreSQL, and Redis online; the production backup cron is ready. Remaining Phase 24 work is alert delivery, PostgreSQL maintenance follow-up/warning review, security/privacy acceptance, staging rollback rehearsal, staging patch disposition, and operator-approved constrained-launch traffic/spend limits. This does not authorize a broad launch or establish million-user capacity.


## 2026-12-11 — Phase 24 recovery, monitoring, and proxy-test update

The December 11 automated R2 backup has been successfully restored into isolated PostgreSQL 18, structurally validated, checked with representative row counts and a separate read, and the local plaintext/container cleanup is complete. The operator confirms repeated UptimeRobot `/api/status` checks and email notifications previously received. Staging proxy-diagnostic variables have been configured by the operator and the API redeployed; the live normal/forged-header comparison and subsequent diagnostics cleanup remain pending. Railway deployment metadata currently identifies the latest staging API deployment as `main` commit `78f7f7d`, while the staging Worker is on `staging` commit `ed8323f`; verify the API service source branch. Phase 24 remains in progress, with PostgreSQL maintenance/warning review, security/privacy acceptance, rollback rehearsal, staging patch disposition, and explicit constrained-launch traffic/spend limits outstanding. No production load test or broad launch is authorized.


## 2026-12-12 — Phase 24 proxy validation and staging alignment

The operator corrected the staging API service source branch to `staging`; Railway confirms the latest successful API deployment is commit `2fcc623b359afdabec81a1936dd01980a15bab74`, with both replicas online. PR #110 merged documentation updates into staging at `700302633ff3bd64642a9008dae52112bf214bc8`. The live proxy test passed six normal/forged pairs (12 successful requests), sampled both API replicas, and showed no change to Express's interpreted client IP (`expressIp` and `expressIps`) under forged forwarding headers. Keep `trust proxy = 1`; remove the temporary diagnostic settings and verify the route returns 404 after redeploy.

The automated December 11 R2 restore, structural/data validation, and local cleanup are complete. The operator confirms repeated UptimeRobot `/api/status` checks and email notifications previously received. December 12 Railway status shows production and staging APIs 2/2, all Workers/PostgreSQL/Redis online, no recent failed deployments, and the production backup cron succeeded at 06:01:32 UTC. Each PostgreSQL service still has one warning during the scheduled CVE-2026-116304 maintenance window; verify after Sunday 18:00 UTC. The staging environment has no pending patch/work item. Remaining Phase 24 gates are diagnostic cleanup, post-maintenance DB verification/warning classification, Media Worker/profile-image privacy acceptance, legacy auth-token cleanup plan, logging review, staging rollback/recovery rehearsal, and explicit constrained-launch traffic/spend approval. No production load test, broad launch, or million-concurrency certification is authorized.


## 2026-12-12 — staging proxy diagnostics cleanup complete

The operator disabled the staging diagnostic feature, deleted its key, redeployed the API, and verified `/__internal/proxy-diagnostics` returns HTTP 404. The proxy-header test had already passed six normal/forged pairs across both replicas; Express's client-IP interpretation remained unchanged, so `trust proxy = 1` remains the correct setting based on available evidence. Staging API branch alignment is corrected. Backup restore/cleanup and UptimeRobot check/notification evidence are complete. Remaining Phase 24 gates are post-maintenance PostgreSQL verification and warning classification, Media Worker/profile-image privacy acceptance, legacy auth-token compatibility migration planning, remaining logging review, staging rollback/recovery rehearsal, and operator-approved constrained-launch traffic/spend ceilings. No production load test, broad launch, or million-concurrency certification is authorized.


The December 12 source recheck closes no additional runtime gates, but narrows the outstanding privacy/security decisions: post images are protected by authenticated API privacy checks plus signed Worker reads; profile images alone are public-by-URL and may remain in a browser cache for up to 24 hours. Legacy plaintext verification/reset token compatibility remains in source (verification includes a null-expiry fallback), and raw error-object logging still exists in backend files outside the scoped review. Keep these items open pending operator acceptance and a tested migration/remediation plan.


## 2026-12-12 — Phase 24 post-maintenance and security status

The operator completed scheduled PostgreSQL maintenance on production and staging. Both PostgreSQL 18.7 services and both APIs (2/2 replicas) are online; Workers and Redis are online; no recent failed deployments or active database warnings/criticals were reported. Post-restart Prisma E57P01 connection-termination messages were transient and expected during the database shutdown; both databases subsequently accepted connections. Production has a small dead-tuple count in FantasyPlayerWeeklyScore that should be left to autovacuum rather than manually vacuumed now.

Production aggregate token counts found zero legacy verification rows and one expired legacy reset-token row; there are no unexpired legacy reset tokens, no expiry-less legacy rows, and no hash rows currently stored. Token values were not selected. Preserve auth compatibility until the hash-first rollout/backfill and recovery behavior are confirmed; any production data cleanup requires separate approval.

PR #113 adds structured safe-metadata logging to three backend files. CI and staging smoke passed, but Vercel remained pending at last observation, so it has not been merged. The approved staging rollback rehearsal is still pending because the Railway redeploy connector rejected the verified service ID; no rollback was performed. Phase 24 remains in progress and is not a broad-launch or million-concurrency certification. Remaining launch gates include the rollback/recovery rehearsal, broader sensitive-data logging audit, profile-image policy acceptance and deployed Media Worker validation, auth-token rollout confirmation, and explicit traffic/concurrency and spend ceilings.


**Approximate project-management completion estimate as of 2026-12-12: 60%.** This is not a technical readiness score or launch approval. Post-maintenance PostgreSQL verification and aggregate legacy-token inventory are now complete; the remaining security acceptance, full logging audit, staging rollback rehearsal, and constrained-launch gates still prevent sign-off.


## 2026-12-12 — staging rollback rehearsal and logging remediation

The operator successfully rolled back the staging API to the prior successful deployment and redeployed the latest staging commit. The post-deploy status check reported the API, database, and Redis all OK. This completes the staging rollback/recovery rehearsal but does not constitute a database restore or corruption-recovery test.

The Phase 24 logging PR now replaces direct raw error-object logging in additional backend services and socket handlers with allowlisted metadata and removes free-form Prisma error-event messages. Remaining error-message-only diagnostics require review, so repository-wide logging sign-off remains open. Other Phase 24 gates remain profile-image privacy acceptance and live validation, auth-token rollout/backfill confirmation, and operator-approved constrained-launch ceilings.

## 2026-12-12 — profile-image decision and Phase 24 logging expansion

The operator accepts that profile pictures may be publicly accessible by URL, unlike post images. The Worker source implements this distinction: profile images are public with a 24-hour cache directive; post images require authenticated API privacy checks and a short-lived signed read token. Worker unit tests and CI pass, but live deployed negative-path validation still needs the public Worker base URL and known test object paths. No environment variables or signing secrets were inspected.

New verification and reset tokens are stored as hashes. Legacy plaintext compatibility remains; the production aggregate snapshot showed no legacy verification rows and one expired legacy reset row. The backfill has not been run and should not be run solely to hash an expired token. No production data was changed.

A second targeted logging sweep sanitizes free-form exception messages/provider payloads in reviewed production runtime paths and is pending CI/staging validation in PR phase24-error-message-redaction. A conservative constrained-pilot proposal is 100 concurrent authenticated users, 25 RPS sustained, 50 RPS burst for up to five minutes, with no scale-out beyond two API replicas until reviewed. Monthly incremental spend ceiling and live Worker validation remain operator gates.

## 2026-12-12 — final logging-sweep merge status

PR #114 (`phase24-error-message-redaction`) was merged into `staging` as commit `4170f2abb481095b85232610d6548c15c5f3fe44` after all required checks passed: backend, frontend, Cloudflare Worker tests/bundle, Vercel status, and staging API/frontend smoke. The staging smoke workflow passed on PR head `62ec1fc85fc24faa84d4207167abaaf52e1f8b39`. This supersedes the earlier note that the second logging sweep was awaiting validation/merge.

The operator's profile-picture public-by-URL acceptance is recorded. Remaining Phase 24 launch blockers are live deployed Worker negative-path verification (requires only the public image URLs, not signing secrets), staging account-recovery verification before retiring legacy token compatibility, and an operator-approved monthly incremental spend ceiling. The proposed constrained-pilot traffic ceilings remain provisional and are not launch authorization. No production deploy, production data change, or production load test was performed.
