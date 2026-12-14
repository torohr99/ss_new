# SportSmack — Overall Platform Upgrade Roadmap

**Last updated:** 2026-12-12 (PR #126 merged and deployed to staging API/Worker; updated Vercel PR preview is Ready)  
**Current program:** Phase 25 — measured growth and scale-out  
**Operating rule:** staging remains the default for experiments. The operator has explicitly authorized a bounded production pilot and/or production load test in principle; neither starts until its exact audience, traffic cap, workload, monitoring, rollback, responder and budget are agreed. Production data changes and broad launch still require separate approval.

## Executive status

| Phase | Program | Status | Completion estimate | Remaining exit criteria |
|---|---|---:|---:|---|
| 21 | Reliability, backups, outage/recovery/security runbooks | Complete | 100% | Maintain scheduled backups and periodically verify restore procedure |
| 22 | Capacity baseline, diagnostics, and horizontal-scaling foundations | Complete | 100% | Preserve baseline evidence; reopen only for measured regressions |
| 23 | Capacity validation and scale-readiness certification | Complete | 100% | Maintain measured evidence and monitor operating guardrails; Cloudflare invoice is a deferred Jan 10, 2027 billing follow-up |
| 24 | Infrastructure, security, backup/recovery and constrained pilot readiness | Technical work complete; invitation migration applied to staging; invitation acceptance and pilot gates remain open; pilot NO-GO | Backup/restore, proxy trust, media authorization, account recovery, logging remediation, invitation schema migration | Staging invitation UI/API end-to-end tests; production read-only baseline; backup responder; final cost/monitoring/go decision |
| 25 | Measured growth and scale-out | Instrumentation and diagnostic corrections merged; API and Worker deployed to staging; operator verification pending | Per-process metrics; corrected V8 heap warning; no-cost browser-based cross-replica aggregation procedure; Worker error triage | Verify admin metrics on both replicas; validate Worker lock handoff and new logs; resolve ESPN 403; overhead test; durable aggregation/retention decision; workload model and tiered staging validation |
| 26 | Public site, editorial, privacy and terms readiness | Preliminary inventory and disposable deletion-test plan documented; awaiting operator approval | Public landing/editorial pages, contact links, privacy/terms drafts, provider/data-flow inventory, FK deletion matrix | Operator approval; disposable staging data matrix and deletion characterization; R2/backup semantics; provider contracts/retention/regions; cookie/analytics inventory; legal review and editorial expansion |
| 27 | Moderation and advertising eligibility controls | Core actions validated; queue visibility defect fixed in staging API; live report acceptance pending | Admin access; Mark Reviewed, Dismiss, post/comment removal; report-ID feedback; newest-first bounded queue with pending total; regression test for >100 reports | Test report IDs, user/chat/duplicate flows on updated preview; investigate any remaining persistence anomaly; least-privilege role design; validate default-deny ad eligibility; no AdSense/live ads |

Completion estimates are project-management estimates, not capacity measurements or guarantees.

## Phase 21 — Reliability and operational foundations (complete)

Completed: R2 backup bucket and scheduled database backups; outage/recovery/security/runbook work; smoke-test coverage and operational checks. Continue to retain backup evidence and periodically perform a restore validation rather than treating backup existence as proof of recoverability.

## Phase 22 — Capacity baseline and horizontal-scaling foundations (complete)

Completed: baseline load testing, feed/socket diagnostics, staging fixtures, observability, and the initial horizontal scaling foundation. The Phase 22 production promotion and smoke checks completed. Preserve its results as historical evidence; do not combine unlike fixture, script, or generator conditions into a single capacity claim.

## Phase 23 — Capacity validation and scale-readiness (complete)

The evidence-linked work is maintained in [Phase 23 capacity validation roadmap](phase-23-capacity-validation-roadmap.md) and [Phase 23 scale architecture/cost model](phase-23-scale-architecture-cost-model.md). Phase 23 is technically complete. Its validated claims remain workload-specific:

- **Feed-read:** two comparable 1,000-VU passes and two 1,250-VU passes passed after the staging API pool adjustment to 10 per process; Worker pool remained 3. The two 1,250-VU runs were #48441265015 (837,443 requests, 449.9 req/s, p95 53.63 ms, p99 86.66 ms, zero HTTP failures) and #48450454186 (804,791 requests, 431.76 req/s, p95 140.32 ms, p99 211.83 ms, zero HTTP failures). Both reused 25 shared staging accounts.
- **Mixed HTTP/realtime:** Stage B run #48327446138 passed 250 HTTP VUs (91,313 requests, 94.83 req/s, p95 114.94 ms, p99 174.81 ms, zero HTTP failures), 250 passive sockets, and 10 active Game Hub room sockets with one sender and 20 messages delivered/persisted exactly once.
- **Scale behavior:** run #48431092053 passed planned staging API scale-in/out from two replicas to one and back during a 250-socket hold, with 250/250 sockets healthy and no reported errors, disconnects or reconnects. This validates graceful scaling, not abrupt crash failover.
- **Recovery and dependency work:** controlled staging API process recovery, Redis/PostgreSQL restart and dependency checks, exact test-data cleanup, and the remaining closeout evidence are recorded in the Phase 23 roadmap. No production load or chaos tests were performed.
- **Cost evidence:** Railway usage for Nov 5–Dec 5 was $6.56 production and $2.97 staging ($9.53 combined). This is historical usage, not a scale forecast or permission to spend more. Cloudflare invoice reconciliation is a Jan 10, 2027 follow-up.
- **Limitations:** no evidence establishes 25k, 50k, 100k, or one million concurrent users/connections. VUs, shared accounts, passive sockets, active senders and unique people are distinct.

Phase 23 is complete; Phase 25 carries the next scale-out work forward. Do not reopen Phase 23 merely to repeat already-passed workloads without a measured regression or a specifically approved new experiment.

## Phase 24 — Infrastructure, security, backup/recovery and constrained pilot readiness

The technical recovery/security work is complete. PR #122's invitation-gate implementation is merged to staging and its migration `zzzz_20261212190000_add_pilot_invitations` was successfully applied by the operator on 2026-12-12. The staging API returned HTTP 200 with PostgreSQL and Redis healthy afterward. PR #124 recorded the production rollback baseline and staging gates; it passed CI and was merged as `9038676e627025c7564bdec2fd6582d2fdce05de`. PR #126 later merged and deployed the runtime/queue fixes to the staging API and Worker. Its Vercel PR preview is Ready at `https://ss-new-backendfromr-git-phase25-runtime-and-3189d9-sport-smack.vercel.app`; this confirms the PR preview, not necessarily the stable staging alias. The invitation system still needs end-to-end acceptance: administrator issue/list/revoke, email-bound registration, replay/expiry/revocation, cap behavior, and public signup denial.

The pilot remains **NO-GO**. Operator-confirmed limits are 25 individually invited adults, 10 concurrent active users, 5 RPS sustained and 10 RPS burst for at most 60 seconds, seven days with a 24-hour review, two API replicas, invitation-only signup, and no advertising. The primary responder is the operator; a backup responder is still outstanding. The approved production read-only baseline is capped at 5 RPS and has not been run. No incremental spend or plan upgrade is approved. See [Phase 24 production pilot plan](phase24-production-pilot-plan.md).

## Phase 25 — Measured growth and scale-out (in progress)

The Phase 23 load evidence remains limited to the specific staging profiles documented above; it is not a million-user capacity claim. Phase 25.1 provides process-local fixed-bucket latency histograms, p50/p95/p99 upper-bound estimates, replica identity, and fixed method/API-prefix request groups. PR #126 corrected the misleading heap warning to compare used heap with V8's heap size limit. The staging API and Worker were deployed from merge SHA `b8b0dd994abf62cdc372ed43d3ed945f52dea9de`; the Worker source branch was corrected from `main` to `staging` and its latest deployment is marked `staging`. Railway reports API 2/2 and Worker 1/1 online, with no active service warnings. API startup logs after the fix contain no new high-heap warnings.

Worker investigation: the first observed ESPN Fantasy request returned HTTP 403 with an Akamai/EdgeSuite denial page, but the post-deploy retry succeeded and loaded 1,067 current-season and 1,090 previous-season players. Treat this as a transient upstream edge denial in the observed window, not a persistent outage. Logging now records only bounded status/code, not provider response bodies. Gemini is optional; missing staging configuration now causes one warning rather than per-game errors. Automated poll persistence still requires a deliberately provisioned `SportSmack` system account, absent in staging; the Worker caches the missing lookup and warns once. The new Worker waited for the previous Redis lock during rollout, acquired it after approximately 50 seconds, then started the LiveGameEngine and fantasy scheduler successfully. Single-worker handoff passed for this deployment.

No-cost interim aggregation is documented as an operator-run browser-console collector that stores the latest cumulative snapshot per replica and sums disjoint counters/histogram buckets. It is not durable monitoring, rolling-window SLOs or alerting. Next: verify `/api/admin/metrics` on both replicas from an authenticated staging frontend session; make a deliberate decision on provisioning the system account; measure instrumentation overhead; define a durable no-cost aggregation/retention design; inventory Redis/Worker/PostgreSQL metrics; qualify representative workload mixes and generator headroom. No paid observability, plan upgrade, automatic scale-out or topology change is approved. See [Phase 25 scale-out kickoff](phase-25-scale-out-kickoff.md).

## Phase 26 — Public website, editorial, privacy and terms readiness (in progress)

The public landing page, editorial `/insights`, draft Privacy Policy/Terms, sitemap/robots behavior, and centralized contact address are implemented in the staging codebase; the operator verified the contact links and successful email delivery. The preliminary data/provider inventory and direct User foreign-key matrix are documented in [Phase 26 data inventory and deletion gap analysis](phase26-data-inventory-and-deletion-gap-analysis.md).

Account deletion remains unavailable/unverified: the existing endpoint directly deletes the User row, several relations are restrictive, and it does not orchestrate R2 object deletion or backup lifecycle. No user-facing deletion control should be added. Next: create a disposable staging account populated across every relevant relation, validate the chosen delete/anonymize/transfer/retain policy and R2 cleanup, then implement a transactional workflow only after the matrix passes. Verify provider contracts, processing regions, subprocessors, retention, browser cookies and third-party scripts; document backup expiry; obtain qualified legal review. Do not claim provider settings or analytics absence based only on source review.

## Phase 27 — Moderation and advertising eligibility controls (in progress)

The operator manually validated Mark Reviewed, Dismiss, post removal including dependent comments/likes, and comment-only removal on staging. PR #123 added report-ID feedback. PR #126 found and fixed a concrete queue visibility defect: the old endpoint returned only the 100 oldest pending reports, silently omitting newer reports when more than 100 were pending. The staging API now returns the 100 newest pending reports, exposes the total pending count in `X-Pending-Report-Count`, and marks the response private/no-store. The updated moderation frontend shows the returned count versus total and warns when older reports are outside the bounded view. CI added a 105-report regression test. The API deployment succeeded; the updated Vercel PR preview is Ready, but the operator must verify it is connected to the staging API by checking `/api/auth/me` before testing.

This is a plausible explanation for a missing older report only if the pending queue exceeded 100; the historical cause is not proven. If a new report ID is still missing when the pending total is at most 100, compare the POST report ID/status with the same staging API's GET queue and investigate persistence/environment mismatch. User-report, Game Hub chat-report and duplicate-report behavior still need live disposable staging checks. The current `ADMIN` role is broad; a least-privilege moderator permission model remains future work.

All UGC, authenticated, admin, login and account surfaces must remain ad-free. Do not apply to AdSense or enable ads until a default-deny page allowlist is implemented and tested, editorial and privacy readiness is complete, and jurisdiction-specific consent/legal requirements are addressed. No live ad integration is present or authorized.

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


## 2026-12-12 — Phase 25.1 implementation and Phase 27 authorization update

Phase 25.1 now has its first implementation on branch `phase25-1-api-metrics-contract`: the API metrics service records a fixed-bucket, per-replica latency histogram and exposes percentile upper-bound estimates (not exact quantiles), while preserving bounded status/error/request counters. Focused tests cover histogram accumulation, overflow behavior, invalid durations, empty snapshots and replica attribution; backend CI now invokes the test. The PR's CI result is pending. The metric remains process-local and resets on restart; cross-replica aggregation, retention, fixed route groups and overhead validation remain open. No Railway settings, variables, topology, production service or staging deployment have been changed.

For Phase 27, the operator confirmed the staging query for ADMIN accounts returned no rows and explicitly authorized promotion of the account matching username `trohr` and email `tor99runner@gmail.com` in staging only. The role update has not been executed because the available Railway integration in this session exposes platform metrics/database health but no direct SQL execution against the live staging database. A guarded exact-match SQL statement must be run by the operator in staging PostgreSQL; after that, verify the account's role through `/api/auth/me` and complete the moderation acceptance tests using disposable staging content. No production role or data change is authorized.


## 2026-12-12 — Operator validation update

- Phase 27: the staging account `trohr` is now confirmed as ADMIN by the authenticated API (`/api/auth/me`, HTTP 200). The operator opened the moderation queue, removed a disposable reported post, and verified it disappeared from the social feed. This validates report-queue visibility and the post-removal path only; mark-reviewed, dismiss, comment/user/chat targets, and duplicate-report handling remain open.
- Phase 25.1: fixed method + API-prefix route-group counters have been added to the PR branch. The groups are bounded and never expose raw request paths or path parameters. CI is being rerun after a transient PostgreSQL service-container startup timeout in one attempt.
- Phase 26: contact email links and delivery have been verified. Privacy/Terms remain operational drafts pending actual provider/retention/deletion verification and legal review.


## Phase 26 source audit update — 2026-12-12

A preliminary source-level data inventory and deletion gap analysis is now included at [Phase 26 data inventory and deletion gap analysis](phase26-data-inventory-and-deletion-gap-analysis.md). It identifies the current provider boundaries (Vercel, Railway, Cloudflare R2/Worker, Resend, and the sports data integration), the major account/social/fantasy/media data categories, and a critical account deletion gap: the backend exposes `DELETE /api/users/me`, but Account Settings has no delete control, the route directly calls `prisma.user.delete`, and related-record/media/backup deletion has not been validated. The policy must not claim verified end-to-end deletion. A disposable staging test matrix and referential-integrity review are required before enabling the UI flow or claiming compliance.

## Phase 27 ad eligibility guardrail update — 2026-12-12

An inert default-deny page eligibility helper and frontend CI tests have been added. The allowlist is intentionally empty, so **no route is currently ad-eligible**. The helper does not load AdSense or serve ads. The default-deny behavior is a code-level guardrail; the eventual integration still needs human page review, a complete route audit, and explicit operator authorization.


## 2026-12-12 — consolidated pilot, moderation and cost decision update

- **Phase 24:** the operator explicitly authorized a bounded production pilot and/or production load test in principle. This supersedes earlier statements that production testing was categorically unauthorized. It does not authorize an unbounded test or start pilot traffic. The operator has confirmed a 25-person invitation cohort, 10 concurrent active users, 5 RPS sustained, 10 RPS for at most 60 seconds, and a 7-day pilot with a 24-hour review. The operator also approved a read-only production baseline capped at 5 RPS, retained current spending limits, and named themselves primary responder; a backup responder is still required.
- **Invitation gap:** source review found public registration at POST /api/auth/register and no server-side invitation gate. Private email invitations alone do not limit access. The server-enforced invitation flow is being implemented on branch phase24-invitation-gate: hashed single-use tokens, email binding, 7-day expiry, revocation, administrator UI, and 25-slot cap. CI and staging validation remain outstanding.
- **Cost:** the current Railway workspace bill for Dec 5, 2026–Jan 5, 2027 showed $3.49 resource usage so far, $5.00 current bill, and $8.46 projected bill (tax excluded). The previous completed invoice was $10.61. The current usage hard limit is $10. This is live billing evidence, not permission to increase the limit. No additional spend or plan upgrade is approved; present a costed proposal before any overage/upgrade.
- **Phase 25:** a test in the original PR revision failed because the test restored RAILWAY_REPLICA_ID before snapshot() read it. The test now scopes the replica ID around snapshot execution. PR #119 merged at 25147fded534e52df8a925f8f7c838767111f455; backend/frontend/Worker CI and staging smoke passed. Railway staging API deployment 4da13e0c-49ff-425e-aacc-b6f116958717 succeeded on that exact SHA. Per-replica metric inspection and overhead/aggregation work remain.
- **Phase 26:** source review confirms DELETE /api/users/me directly deletes the User record and clears the auth cookie; it does not orchestrate related-record or R2 cleanup. Multiple required Prisma relations lack cascade behavior, so populated account deletion may fail with FK constraints. Account deletion remains unavailable/unverified; no deletion UI should be exposed.
- **Phase 27:** Mark Reviewed and Dismiss only resolve the report; they do not hide or remove the content. Post removal deletes comments and likes; comment removal preserves its parent post. The earlier missing report remains an unresolved report-creation/queue correlation issue.


## 2026-12-12 — operator decisions and next branch

- **Phase 24 decisions confirmed:** 25 invitees, 10 concurrent active users, 5 sustained RPS, 10 RPS for no more than 60 seconds, seven-day pilot and 24-hour review. A read-only production baseline capped at 5 RPS is approved in principle. No additional spend or upgrade is approved; use current spending limits. The operator is primary incident responder; backup responder remains to be named. Production pilot and test execution remain NO-GO until invitation gate, staging acceptance, exact test procedure, deployment/rollback SHAs and monitoring are ready.
- **Invitation implementation:** branch `phase24-invitation-gate` adds the Invitation Prisma model/migration, admin-only issue/list/revoke API, admin invitation page, signup code field, email-bound one-time registration, token hashing, seven-day expiry, and 25 active/consumed slot cap. Automated tests cover registration rejection, token reuse, expiry, email mismatch, email delivery failure, invitation capacity and revocation. This branch is not yet merged/deployed.
- **Phase 25:** PR #119 metrics code is merged and deployed to staging. Per-replica metrics remain process-local and require authenticated operator inspection; no aggregation, historical retention or alerting exists.
- **Phase 26:** account deletion remains unverified and unavailable as a self-service capability; disposable relation-by-relation staging tests and R2/backup retention review remain.
- **Phase 27:** operator manually verified review, dismiss, post removal with dependent likes/comments, and comment removal. Automated report-route tests are being added for USER and GAME_MESSAGE targets, duplicate reports and queue previews. The previously missing report remains unresolved until a report ID/status is correlated in staging.


- **Production baseline prepared:** `SportSmack/load-tests/phase24-production-readonly-baseline.js` is hard-pinned to the production API and runs only GET `/api/status` with a 1→5 RPS, 10-minute ramp. It checks API, PostgreSQL and Redis health and aborts on latency/error thresholds. It has not been run; this is a dependency-health baseline, not a user-journey capacity certification.


- **Rollback baseline recorded:** production API and Worker are both on main SHA `78f7f7dad3b3281059976d91a16aad659e4181e8`; their successful Railway deployment IDs and the successful Vercel production deployment ID are recorded in `phase24-production-pilot-plan.md`. The new staging API invitation migration is still pending operator execution; staging Vercel previews are rate-limited for 24 hours, so the new invitation UI is not yet live.


## 2026-12-13 — consolidated Phase 25–27 status

### Phase 25 — metrics and measured scale-out

- The staging API metrics endpoint and no-cost cross-replica collector are working. The operator authenticated as `trohr` / `ADMIN` and observed both API replicas in one collection: 29 combined requests, zero errors; per-replica snapshots were 15 and 14 requests, each with zero errors. Per-replica p95 upper bounds were 100 ms and 250 ms; p99 upper bounds were 100 ms and 250 ms. These values describe a small observation window, not a load test or capacity certification.
- The collector's route-group and histogram details still need to be captured explicitly to calculate aggregate percentiles correctly. Instrumentation overhead has not yet been quantified. Metrics are cumulative/process-local, reset on restart, and not durable monitoring.
- PR #126's heap diagnostic correction and bounded newest-first moderation queue fix are deployed to staging. Worker lock handoff was validated; optional Gemini analysis and automated poll persistence remain disabled/unavailable pending deliberate provisioning decisions.
- PR #128 (staging-only preview CORS policy) merged as `48884bb6f840bc70ba22bbb0a5ae506b3be7cbd3`; PR #129 (safe Resend rejection diagnostics) merged as `0885dcae174437d504af3b2275b39e491cbcfe04`. Both are staging-only. A staging API redeployment is in progress; no production service has been changed.
- Remaining: successful deploy/health check; explicit combined histogram and route-group report; matched instrumentation-overhead test; no-cost restart-aware operator procedure. Durable monitoring/alerting remains future work.

### Phase 26 — privacy, retention and deletion

- The operator explicitly approved the exact staging-only disposable deletion characterization plan on 2026-12-13. It is limited to two disposable staging accounts, representative social/fantasy/chat/moderation relationships, disposable profile/post media, one controlled call to the current `DELETE /api/users/me` route, exact row/object inventories and exact-ID cleanup.
- No test accounts or data have yet been created. The invitation registration test was blocked by a Resend provider rejection; the first attempt returned HTTP 500 and its retry returned HTTP 403 because the failure path revoked the invitation. Wait for successful verification email delivery before creating test accounts. Do not consume the replacement invitation until the provider issue is resolved.
- The current deletion endpoint remains a direct User delete and does not orchestrate dependent records or R2 cleanup. No deletion UI or new deletion workflow is authorized by the characterization test. Provider contracts/regions/retention, full cookie/analytics inventory, backup expiry policy and legal review remain open.

### Phase 27 — moderation and advertising eligibility

- Staging ADMIN authorization for `trohr` is verified. Previously tested: Mark Reviewed, Dismiss, remove post with comments/likes, and remove comment while preserving its post.
- PR #126's newest-first 100-report queue and total count fix is deployed. Live acceptance remains: correlate a new post report ID, test user and Game Hub chat reports, verify duplicate same-reporter response 409 and independent reporter behavior. The historical missing-report cause remains unproven.
- PR #128's preview-origin exception is limited to the exact staging Railway project; production remains exact-origin-only. The staging API redeployment is pending completion.
- The ad eligibility helper remains default-deny with an empty allowlist. No AdSense script, publisher ID, ads.txt, CMP, or live advertising has been added. AdSense application and advertising remain NO-GO pending the complete policy/consent/route/legal gates.

### Cross-phase operational gates

- No production deploy, production load test, production data change, pilot start, paid service, or plan upgrade was performed or authorized by this update.
- Production read-only baseline remains prepared but unexecuted. The bounded pilot remains NO-GO pending successful invitation email delivery, remaining staging acceptance, a named backup responder, current rollback verification, monitoring/alerting readiness and final run approval.
- Preserve the existing no-additional-spend policy and do not inspect or modify Railway variable values.


## 2026-12-13 — latest staging deployment status

- PR #131 merged to `staging` as `96d508514dc0074bbc7dbd3953abb31ebf9f72bb`; all five CI/staging checks passed. Staging API deployment `6faecd9a-e585-4e7e-acc8-2cd5018a6e20` reached SUCCESS. Both API processes started and Redis connected on both. No production service was changed.
- PR #131 adds safe outbound email request-start and HTTP-response markers, bounded transport error codes, honors the explicit sender argument, and preserves the invitation for retry if verification-email delivery fails. The original Resend root cause remains unknown until one controlled attempt is inspected. No Railway variable values were accessed or modified.
- The latest cross-replica metrics run authenticated as `trohr` / `ADMIN`, reached both replicas, and collected three total HTTP 200 requests with zero errors. Combined histogram bounds were p50 10 ms, p95 100 ms, p99 100 ms. All three were labeled `GET other`; this route-group attribution discrepancy needs investigation. The small sample is not a capacity or latency certification.
- Phase 26 plan remains approved but unexecuted; no disposable users, relationships or media have been created. Use the existing invitation only if it remains PENDING; otherwise issue a fresh staging invitation. Make one registration attempt and inspect logs before retrying.
- Phase 27 report acceptance remains open: new post report ID correlation, user report, Game Hub chat report, duplicate same-reporter 409 and independent reporter behavior. Ads remain default-deny and NO-GO.
- Production baseline remains prepared but unexecuted; pilot remains NO-GO pending email, staging acceptance, backup responder, current rollback verification and operational readiness. No new spend or paid services.


## 2026-12-14 — consolidated Phase 25–27 and pilot readiness review

### Cross-phase / cohort signup prerequisite

- PR #138 merged to staging as `99352c9ff945a0117812be59f3ab874b4ffedfc0`; Railway staging API deployment `5e62c48d-35c9-4e55-9e14-d7b5ca6af080` succeeded, both API processes started, and Redis connected. Railway Hobby blocks outbound SMTP; Resend HTTPS is now the default even if old SMTP variables remain. No production service or variable was changed.
- Operator confirmed receipt of a password-reset email at the existing SportSmack/Resend account email. This is successful delivery to that one recipient, not a test of arbitrary-recipient delivery or signup verification.
- Invitation system exists on staging: ADMIN-only issue/list/revoke UI/API, 25 active/consumed slot cap, seven-day expiry, email binding, SHA-256 token hashes, one-time atomic consumption, and retry-safe registration after email failure. Migration was applied on staging. The admin UI currently displays a one-time invitation URL for the administrator to copy/send manually; it does not automatically email the invitation.
- Signup still requires email verification. Staging forces Resend's `onboarding@resend.dev` test sender, which is restricted to the Resend account owner's email. Consequently, other invitees cannot yet be assumed able to verify their accounts. The production pilot is still NO-GO until an HTTPS sender can deliver verification mail to all selected invitees without unapproved spend/domain purchase, and the complete staging invitation-to-login journey passes.

### Phase 25 — measured growth and scale-out (estimate: 40%)

- PR #133's `req.originalUrl` route-group attribution fix is merged and deployed to staging. The current staging API deployment includes it.
- Previous authenticated collector runs reached both replicas, but the latest small sample stopped after three requests and labeled all as `GET other`; it is not representative. A fixed-duration post-fix sample with at least 100 requests, both replicas retained throughout, route-group verification and correctly aggregated histogram buckets is still required.
- Instrumentation overhead, durable/no-cost retention and restart attribution, representative mixed workload tiers, correlated DB/Redis/Worker/media telemetry, generator qualification, and further scale-out gates remain incomplete. Existing 1,250-VU feed tests use 25 shared accounts; separate 250 HTTP/250 passive socket/10 active Game Hub tests are distinct workloads and must not be combined into a unique-user claim.

### Phase 26 — privacy and account deletion (estimate: 30%)

- Inventory, provider boundaries, relation/FK matrix, deletion gap analysis and exact two-disposable-staging-account test plan are complete; operator approved the test plan on 2026-12-13.
- No disposable account, representative relation/media data, before-state counts, deletion call or cleanup has yet occurred. The current endpoint is a direct User delete and is not an end-to-end deletion workflow.
- The test remains blocked by inability to verify two different disposable email addresses with the current Resend test sender. No bypass or real-account substitution is permitted. Provider retention/regions, analytics/cookie inventory, deletion policy/workflow, R2 cleanup and legal review remain open.

### Phase 27 — moderation and ads (estimate: 60%)

- Verified staging ADMIN account; manually tested review, dismiss, post removal with dependent comments/likes, and comment removal preserving its post.
- Report-ID feedback and newest-first bounded queue with total pending count are deployed; automated coverage includes the 105-report queue case and report route behavior.
- Live staging post/user/Game Hub report ID correlation, same-reporter duplicate 409, independent reporter behavior, and the historic missing-report investigation remain open. A second verified disposable actor is needed for safe target-specific tests.
- Ads remain disabled with empty/default-deny page eligibility; no AdSense application, publisher ID, ads.txt, CMP or live ads. Least-privilege moderation and full policy/privacy/consent/legal acceptance remain open.

### Updated completion estimates

These are project-management estimates of phase work completed, not launch-readiness scores or capacity guarantees:

- Phase 25: **40%**.
- Phase 26: **30%**.
- Phase 27: **60%**.

The 25-invitee production pilot remains NO-GO. Previously agreed bounds remain 25 individually selected U.S.-based adults, 10 concurrent active users, 5 sustained RPS, 10 RPS burst for at most 60 seconds, seven days with a 24-hour review, two API replicas, invitation-only signup and no ads. Production read-only baseline is prepared but unexecuted. Backup responder remains unnamed; current production rollback targets, final cost/monitoring/runbook review and final operator go/no-go remain prerequisites. No new spend, production migration, production load test, invitation send or pilot traffic is authorized by this update.



## 2026-12-14 — Phase 25 metrics and Mailjet provider update

- **Phase 25:** The operator completed the post-PR-133 fixed-window staging collector: 100 requests across both API replicas, zero errors, p50 upper bound 10 ms, p95 25 ms, p99 100 ms; all 100 were correctly grouped as `GET /api/admin/metrics`. This resolves the route-attribution and 100-request sample gate for the metrics endpoint only. It is not representative app latency/capacity evidence and does not quantify instrumentation overhead. Updated estimate: **45%**.
- **Phase 26:** PR #140 adds Mailjet HTTPS Send API v3.1 support, merged to staging as `45802de01497e7f07743bbb121916dcbbfd7051d`. The operator has a Mailjet account and verified sender, but staging credentials and sender configuration have not been entered, and delivery to two controlled recipients has not been proven. The approved two-disposable-account deletion test remains unexecuted. Estimate remains **30%**.
- **Phase 27:** No new live report acceptance was performed. Existing automated tests cover USER/GAME_MESSAGE report flows, duplicate same-reporter conflict, independent reporter and bounded queue behavior; live staging verification still needs two verified disposable actors. Ads remain disabled/default-deny. Estimate remains **60%**.
- No production service, production data, Railway variables or production traffic was changed as part of this update. No new spend is authorized. The production pilot remains **NO-GO** until staging onboarding/report/deletion acceptance, operational responder and rollback gates, and final operator approval are complete.


## 2026-12-14 — Mailjet request acceptance and delivery investigation

- Staging Mailjet integration is active and the API deployment is healthy (2/2 replicas). On an invitation signup, Railway logged Mailjet HTTP 200, `MAILJET_EMAIL_ACCEPTED`, and Message ID `288230419475358800` at 17:05:08 UTC. The app did not log an email-provider error.
- The operator did not receive the message and initially saw no Mailjet activity. This is not an API-key authentication failure: the subaccount credentials authenticated and Mailjet returned a message ID. Delivery remains unproven.
- Mailjet requires sender addresses to be validated independently for each API key. Next check: switch the Mailjet dashboard selector to the SportSmack subaccount, confirm the exact `MAILJET_FROM` sender is Active there, and inspect the Message ID in that subaccount's message history. Mailjet warns that Gmail/Yahoo/Outlook sender addresses may encounter deliverability issues or non-delivery; SPF/DKIM domain authentication is recommended.
- The registration likely created an unverified account and consumed its invitation. Preserve it; after delivery is fixed, resend verification using `POST /api/auth/resend-verification`. Do not issue a duplicate invitation for the same address.
- **Phase 25: 45%; Phase 26: 30%; Phase 27: 60%.** The deletion and live moderation acceptance gates remain blocked until two distinct disposable accounts can receive and complete verification. The production pilot remains NO-GO. No production systems or data changed.
