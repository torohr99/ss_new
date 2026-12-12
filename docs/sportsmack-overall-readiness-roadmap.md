# SportSmack — overall engineering readiness roadmap

**Last updated:** 2026-12-12 — staging API branch alignment corrected; six-pair proxy validation passed; automated backup restore/cleanup and UptimeRobot alert delivery confirmed; operational acceptance gates remain.  
**Scope:** release reliability, security, measured capacity, and scale readiness.  
**Environments:** staging for load/failure testing; production only for controlled smoke checks and approved releases.  
**Capacity principle:** report evidence by workload, data fixture, topology, and duration. Never equate HTTP VUs with unique users or persistent Socket.IO clients.

## Current program status

| Phase / workstream | Status | Evidence and next gate |
|---|---|---|
| Product foundation and feature delivery (earlier development phases) | Existing product baseline; not re-certified by this document | Core social, fantasy, chat, activity, media, and authentication journeys have been exercised during later readiness work. Continue feature development through normal CI and staging validation. |
| **21 — Production reliability, security, and release readiness** | **Complete** | Production migrations, health/smoke checks, security/privacy review, media-worker deployment, backups/runbooks, and core user journeys completed. Production and staging smoke suites passed after the Phase 22 promotion. |
| **22 — Capacity baseline and observability investigation** | **Complete** | Feed diagnostics, representative staging fixture, Socket.IO reliability tests, request timing correlation, infrastructure audit, high-load investigation, and production promotion completed. Phase 22 findings remain historical evidence, not a substitute for Phase 23's repeatable workload. |
| **23 — Capacity validation and scale readiness** | **Complete** | Two 1,000-VU and two 1,250-VU post-pool feed-read runs pass p95/p99, HTTP failure, and functional-check gates using 25 shared staging accounts. Planned 250-socket scale-in/out passed. Railway billing baseline captured. Cloudflare Billable Usage/overage is $0; operator expects the January 10, 2027 charge to remain $0 given negligible planned image use, pending invoice reconciliation. Detailed plan: `phase-23-capacity-validation-roadmap.md`. |
| **24 — Production launch and operational acceptance** | **In progress — proxy-header validation and diagnostic cleanup passed; staging API branch corrected; backup restore/cleanup and UptimeRobot notification delivery confirmed** | Verify PostgreSQL after the scheduled maintenance window and classify warnings; close Media Worker/privacy, auth-token, and logging residuals; rehearse staging rollback; approve explicit constrained-launch traffic/spend ceilings. Detailed checklist: `phase-24-production-launch-readiness.md`. No production load test or broad launch is authorized. |
| **25 — Growth, resilience, and scale-out** | Planned after Phase 24 | Use observed traffic and validated Phase 23 limits to prioritize regional architecture, read scaling, queue/fan-out separation, cache strategy, data growth/partitioning, and cost-efficient horizontal scaling. Validate changes in staging before controlled production rollout. |

## Phase 23 — workload and VU/connection plan

The counts below are **test targets**, not capacity claims. Each tier is manually dispatched and reviewed; a failed gate pauses progression.

| Component | Planned workload levels | Current position / gate |
|---|---|---|
| 23.1 Load-generator qualification | 25, 100, 250, 500, 1,000, 1,250 HTTP VUs | Qualified for the current 1,250-VU feed-read profile; host CPU/RAM/FD headroom observed. A distributed generator is required for higher tiers. |
| 23.2/23.4 Read-only feed HTTP capacity | 25, 100, 250, 500, **750 diagnostic**, 1,000, 1,250, then gated 1,500/2,000 VUs. 5,000+ require distributed generators and a new safety/cost plan. | Repeatable through 1,250 VUs for the read-only feed profile, 25 shared accounts; two passes at 1,000 and two at 1,250. No higher tier currently authorized. |
| 23.5.1 Persistent Socket.IO connections | 100, 250, 500, 1,000, then 1,500/2,000 if the prior tier is stable; repeat 1,000 for a 30-minute soak if needed. | Prior Phase 22 testing demonstrated 1,000 stable connections, including a 30-minute hold. Revalidate the current topology if relevant runtime code changes. |
| 23.5.2 Room membership and fan-out | 100, 250, 500 room members; test 10, 25, 50, 100 concurrent senders with controlled message rates and fan-out sizes. | Not yet capacity-certified at these fan-out levels. Verify exactly-once delivery, no missing messages, persistence, and cross-replica delivery. |
| 23.5.3 Active chat senders | 10, 25, 50, 100, then 250 active senders, distinct from the larger connected-client population. | Test sender rates and message fan-out independently before mixing with HTTP. |
| 23.5.4 Mixed HTTP + realtime | Start with 100 HTTP VUs + 250 sockets + 10 active senders; then 250 HTTP VUs + 500 sockets + 25–50 senders; then 500 HTTP VUs + 1,000 sockets + 50–100 senders. | Stage B is proven at 250 HTTP VUs + 250 passive sockets + 10 Game Hub room sockets/one sender. Higher mixed tiers remain untested. |
| 23.6 Infrastructure scaling | No independent VU target; replay the same measured workload before/after each justified change. | Pool 10 staging-only is validated; 2→1→2 scale-only recovery passed for 250 passive sockets. Railway billing baseline: $6.56 production / $2.97 staging for Nov 5–Dec 5. |
| 23.7 Failure and recovery | Controlled tests at 250/500 HTTP VUs with 500/1,000 sockets and 5–10% active senders; one failure injected at a time. | Planned 2→1→2 scale-only passed at 250 passive sockets with zero disconnects. Railway SSH can target one deployment instance via `--deployment-instance <id>`; a controlled staging PID-1 failure drill is now feasible after verifying instance IDs/restart policy. CI process-supervisor lifecycle tests exist; live abrupt process crash and dependency interruptions remain untested until that drill runs. |
| 23.8 Higher-scale architecture | Model 10k, 25k, 50k, 100k, and eventual 1M persistent connections; perform actual 5k/10k tests only with distributed generators and an explicit cost/safety plan. | Architecture/cost design only until measured prerequisites exist. Projections must be labelled as projections. |
| 23.9 Capacity closeout | Repeat the highest passing feed tier at least three times and perform a 30-minute soak; separately certify socket-only and mixed-workload limits. | Partially complete: 1,250-VU feed-read repeatability and 250-socket planned scale recovery are documented. Final certification still needs explicit operating thresholds/cost guardrails and a decision on guarded replica-specific crash testing; live dependency failure remains untested. |

### Required reporting distinctions

- **HTTP VUs:** executing k6 users; in the current feed test 25 accounts are reused.
- **Requests/sec:** actual completed HTTP request rate.
- **Persistent sockets:** connected Socket.IO clients, whether or not they send messages.
- **Active senders:** clients emitting messages/events at a defined rate.
- **Unique users:** real people/accounts; not represented by the current 25-account pool.

### Immediate next steps

1. Confirm whether Images Stream Basic is the $5/month fixed Cloudflare Images Stream Bundle Basic subscription and record its renewal date.
2. Decide whether a safely scoped abrupt API-process or dependency failure drill is needed; do not use a service-wide restart as a substitute for a targeted failure.
3. Finalize Phase 23 SLO/alert thresholds, recovery guardrails, and spend alerts using the measured baseline.
4. Publish Phase 23.9 certification with exact workload/topology, limitations, and non-claims.
5. Complete Phase 23 before starting Phase 24 production operational acceptance.

## Guardrails

- No production load tests.
- No production database reset, `db push`, or `migrate dev`.
- No pool, replica, index, Redis, Worker, or Railway plan changes without measured evidence and a connection/cost budget.
- Keep the synthetic Phase 22 fixture until every dependent Phase 23 test is finished; clean it only with the staging-only fixture cleanup procedure.
- Preserve privacy/block semantics and authorization in every optimization.
- No claim of 1M concurrent-user capacity based on VU extrapolation or architecture modelling.


## Current measured capacity and cost snapshot (Dec 10, 2026)

- Feed-read HTTP: two repeatable 1,000-VU passes and two repeatable 1,250-VU passes, all using 25 shared staging accounts. The second 1,250-VU run (#48450454186) completed 804,791 requests at 431.76 req/s, p95 140.32ms / p99 211.83ms, zero HTTP failures, 2,011,965 checks passed, and zero interrupted iterations.
- Realtime: 250 passive sockets passed Stage B steady-state and a separate 250-socket planned scale-in/out exercise; Stage B's active Game Hub test used 10 room sockets, one sender, and 20 messages. These are distinct bounded profiles, not a million-user test.
- Railway billing: Nov 5–Dec 5, 2026 usage was $6.5585 production and $2.9748 staging; memory was ~92.6% of combined project usage. Workspace total $9.7600; ~$0.2268 remains outside the two named projects.
- Cloudflare: $0.00 Billable Usage/overage reported. Workers Free; R2 Paid/pay-as-you-go with monthly Standard allowances and free egress; Images Stream Basic may be a fixed $5/month bundle and needs subscription-detail confirmation.
- Vercel: $0 paid-plan charges per operator report.

## Million-concurrency goal — explicit roadmap boundary

SportSmack's long-term target is millions of concurrent users. Current evidence does not demonstrate that target. The strongest repeatable HTTP result is 1,250 VUs over a read-only feed workload with 25 shared accounts; the socket and mixed workloads have separate, much smaller profiles. Reaching millions requires progressively validated distributed generators, representative account/data populations, independent horizontal API and realtime tiers, partitioned room/fanout infrastructure, durable queues/backpressure, database and cache scaling, multi-region failure isolation, operational staffing, and a measured cost model. Railway Hobby plus Vercel Free is not a pre-certified million-concurrency deployment design. Phase 24 is a constrained launch/operations gate; Phase 25 is the staged growth and scale-out program that must prove the long-term target.
## 2026-12-10 — Phase 23 live recovery update

Phase 23 has advanced beyond the prior planned-scale-only evidence. In GitHub Actions run #48616047878, a staging-only guarded command terminated the supervised API child process on one specifically selected API replica. Railway logs show the supervisor stopping and restarting the child while the sibling replica continued. Of 250 authenticated sockets, 131 disconnected and all 131 reconnected; zero reconnect errors or unrecovered clients remained, and the hold ended at 250/250 active (recovery p95 2.429s). The Railway instance ID remained unchanged; record this as a process restart inside the existing instance, not an instance replacement.

The operator authorized and the assistant initiated in-place staging Redis and PostgreSQL restarts. Redis saved its snapshot and restarted; both API replicas re-established Redis connections. PostgreSQL completed a fast shutdown/checkpoint and returned to ready-to-accept-connections; both API replicas logged transient Prisma E57P01 errors as connections were terminated. A post-restart application health/dependency smoke check and harmless authenticated read remain required. The Game Hub cross-replica exactly-once and persisted-history check passed but left exact marker `PHASE22_SOCKET_INTEGRATION_b41d7847-833d-42d3-bf0d-0c17fe54a6fe` for narrowly scoped cleanup.

**Updated Phase 23 status:** active closeout, approximately 95%. Remaining gates: post-restart smoke/read, exact-marker cleanup, final SLO/alert and cost guardrails, and actual Cloudflare invoice reconciliation after January 10, 2027. The run's dependency installation also reported five high-severity npm audit findings; inspect and remediate affected production dependency paths in a separate change before launch acceptance. Do not run `npm audit fix --force`.

Phase 24 remains not started. Phase 25 remains the staged growth program. No current evidence demonstrates 25k, 100k, or one million concurrent users/connections.

## 2026-12-11 — Phase 23 closeout and Phase 24 preparation

The exact Game Hub test message from run #48616047878 was deleted from staging (`matched=1, deleted=1, remaining=0`). The operator's `GET /health` request returned `status=OK`; source inspection confirms this endpoint is liveness-only. The dependency readiness endpoint is `GET /api/status`, which checks PostgreSQL and Redis independently. A post-restart `/api/status` result with database and Redis both OK, plus a harmless authenticated read, remains an outstanding acceptance check.

PR #91 documentation-only updates passed all three CI jobs and merged into staging as `e1837bd74189d9673014d900ef6288ab4c0e35dd`. Phase 23 is in final closeout, not yet formally complete. Remaining: dependency readiness smoke, triage of five high-severity production dependency audit findings, final SLO/alert/cost guardrails, and actual Cloudflare invoice reconciliation after January 10, 2027.

Phase 24 preparation can proceed on staging without production changes: define SLOs and alert thresholds/owners; document launch caps and rollback gates; rehearse backup restoration in an isolated target; validate migration and release procedures; and assemble constrained-launch acceptance evidence. Phase 24 launch authorization remains separate and explicit. No current test demonstrates 25,000, 100,000, or one million concurrent users/connections.


## 2026-12-11 — final Phase 23 disposition and updated Phase 24/25 scope

The operator confirmed `GET /api/status` returned `status=OK`, `database=OK`, and `redis=OK` after the staging PostgreSQL/Redis restarts. Exact-match cleanup returned `matched=1, deleted=1, remaining=0`. The five high-severity audit findings have a targeted, non-breaking remediation in [PR #93](https://github.com/torohr99/ss_new/pull/93): Socket.IO and socket.io-client remain 4.8.3; Engine.IO is overridden to 6.6.13 and `ws` to 8.23.2. The operator reports `npm audit --omit=dev` now has zero vulnerabilities.

**Final Phase 23 technical gate passed:** PR #93 merged into staging at \`2dea9af18397ff09be54f7336f36f8a80c14581b\`. GitHub Actions run [48790192193](https://github.com/torohr99/ss_new/actions/runs/48790192193) passed backend, frontend, and Cloudflare Worker jobs. The operator reports \`npm audit --omit=dev\` returns zero vulnerabilities after the lockfile update. The January 10, 2027 Cloudflare invoice reconciliation is a deferred billing follow-up, not a remaining capacity experiment.

Initial constrained-launch SLOs and alert thresholds are recorded in `phase-23-capacity-validation-roadmap.md`. They are objectives only until Phase 24 configures dashboards, alerts, routing, and owners. The initial targets are 99.9% API monthly availability, normal API/feed p95 ≤500ms and p99 ≤1,000ms, 5xx rate <0.5%, socket unexpected disconnects <5%/5min, PostgreSQL connections <80% of max and pool acquisition p95 <50ms, Redis dependency recovery, and worker queue-age thresholds. Cost anomaly warnings are 150% of the observed $9.53 monthly two-project baseline (~$14.30), with critical review at 200% (~$19.07); these are not a spending cap. Production scale changes still require an operator-approved budget.

**Phase 24 outcome:** a constrained production launch with observable SLOs, real alert ownership, tested backup restoration and rollback, security/privacy acceptance, abuse controls, support/incident procedures, and explicit traffic/spend limits. It is operational readiness, not million-user proof.

**Phase 25 outcome:** measured growth through progressively larger realistic tiers using distributed load generators, independent API/realtime scaling, partitioned pub/sub and room ownership, durable queues/backpressure, database/cache scaling, and eventually regional failure isolation. Every tier must publish measured concurrency, latency, recovery, and cost. One million concurrent users remains a target, not a demonstrated current capacity.

## 2026-12-11 — Phase 24 operational acceptance update

Production and staging deployment smoke checks now pass after the dependency remediation. The latest production smoke run (#48807891091) passed on production commit 78f7f7dad3b3281059976d91a16aad659e4181e8; the latest staging smoke run (#48796591055) passed on staging commit 032f60d8a044b708363b255eac4fe455c918594e. Read-only Railway status reports both API fleets 2/2 online, both Workers online, both Postgres services online, and both Redis services online.

The December 11 automated R2 backup object has been downloaded, its SHA-256 matched the backup service's verified object, and it has been decrypted using the existing offline age identity. The disposable local PostgreSQL restore and validation are still pending. Both PostgreSQL services have the same scheduled high-severity Railway update (CVE-2026-116304), with an automatic snapshot before the Saturday 10:00–Sunday 18:00 UTC maintenance window; post-window health verification is required.

Phase 24 remains in progress pending UptimeRobot alert-delivery verification, security/privacy residual acceptance, staging rollback rehearsal, staging-patch disposition, and explicit constrained-launch traffic/spend approval. The December 11 automated R2 restore and local cleanup are complete. Do not treat the successful smoke tests or the scheduled Railway snapshot as satisfying these separate gates.

## 2026-12-11 — Phase 24 restore and monitoring evidence update

The December 11 automated R2 artifact has now been decrypted and restored successfully into isolated local PostgreSQL 18. Schema, indexes, constraints, migration records, representative row counts, and a separate read check passed. The operator removed the disposable container and plaintext dump; the encrypted backup and offline age identity remain. The operator also confirms repeated successful UptimeRobot checks of production `/api/status`. Notification recipient/routing and actual alert delivery remain open. Both environments' API/Worker/DB/Redis services are online; production Postgres is approximately 50% of its 500 MB volume. See the detailed Phase 24 checklist for exact evidence and remaining operator gates.


## 2026-12-11 — Phase 24 proxy and monitoring update

The operator confirms repeated successful UptimeRobot checks of production `/api/status`, email notification routing, and prior receipt of notifications. The automated December 11 R2 backup restore and local cleanup are complete. The operator has configured the staging API's proxy-diagnostic enable/key settings and reports a successful redeploy, but the live normal-versus-forged-header test and cleanup are still pending. A Railway deployment-provenance check shows the latest staging API deployment metadata on `main` commit `78f7f7d`, while the staging Worker remains on `staging` commit `ed8323f`; verify and correct the API source branch before declaring staging aligned. Remaining Phase 24 gates include the proxy test, post-maintenance PostgreSQL verification and warning review, media/privacy and auth-token residual acceptance, logging review, staging rollback rehearsal, staging patch disposition, and explicit constrained-launch traffic/spend limits. Phase 24 does not establish million-user capacity.


## 2026-12-12 — Phase 24 proxy validation and branch-alignment update

The staging API service source branch is now explicitly `staging`; Railway confirms the successful 2/2 API deployment is commit `2fcc623b359afdabec81a1936dd01980a15bab74`. PR #110 merged into staging at `700302633ff3bd64642a9008dae52112bf214bc8` and is documentation-only. The operator's six normal/forged proxy-header pairs all returned 200 with `private, no-store`; both API replicas were sampled, and Express's `expressIp`/`expressIps` stayed constant across each pair despite forged forwarding headers. Retain `trust proxy = 1`. The operator must disable/remove the staging diagnostic settings, redeploy, and verify the diagnostic route returns 404.

The December 12 read-only Railway check found production and staging API/Worker/Postgres/Redis services online, both APIs 2/2, no failed deployments in the prior 24 hours, and the production backup cron successful at 06:01:32 UTC. One warning remains on each PostgreSQL service while the scheduled CVE-2026-116304 maintenance window is in progress; verify after Sunday 18:00 UTC. The staging environment has no pending work or staged patch. Phase 24 remains open for diagnostic cleanup, post-maintenance DB verification, security/privacy acceptance, rollback rehearsal, and operator-approved constrained-launch limits. This is not a broad-launch or million-user certification.


## 2026-12-12 — proxy diagnostics cleanup confirmed

The operator disabled the staging proxy-diagnostic feature, deleted its key, redeployed the staging API, and verified the diagnostic endpoint returns HTTP 404. This closes the temporary proxy endpoint cleanup gate; retain `trust proxy = 1`. The staging API source branch correction and six-pair normal/forged header test are recorded in the detailed Phase 24 checklist. Remaining gates are post-maintenance PostgreSQL verification, Media Worker/profile-image privacy acceptance, legacy auth-token migration planning, logging review, staging rollback/recovery rehearsal, and explicit constrained-launch traffic/spend approval. The automated restore/cleanup and UptimeRobot email-notification delivery remain operator-confirmed complete.


The December 12 focused source recheck clarifies that post images require authenticated API privacy checks and a 30-second signed Worker read; only profile images are public-by-URL, with a 24-hour client cache directive. The current Worker checks R2 object existence before its Cache API lookup, so subsequent Worker requests after deletion return 404; a browser/client may retain a previously delivered profile image for up to the 24-hour cache period. Auth routes still accept legacy plaintext token fields (including a null-expiry verification fallback), and repository-wide logging review remains open because raw error-object logging exists in backend paths outside the scoped safe-metadata review. Details are in the Phase 24 checklist and media adversarial review.


## 2026-12-12 — Phase 24 PostgreSQL, auth-token, logging, and rollback update

The operator manually completed scheduled PostgreSQL maintenance in both environments. Post-maintenance checks show production and staging PostgreSQL 18.7 online, both APIs 2/2 online, and Workers/Redis online, with no recent failed deployments or active DB warnings/criticals in the latest environment status. Production and staging each showed 100% cache-hit ratio, zero deadlocks, zero temp files, and zero blocked queries. The restart generated expected transient Prisma SQLSTATE E57P01 disconnects; both databases subsequently accepted connections. Production's small FantasyPlayerWeeklyScore dead-tuple count is not an emergency; autovacuum should continue normally.

Aggregate production token counts show zero legacy verification tokens, one legacy plaintext reset token (expired), zero unexpired/no-expiry legacy reset tokens, and zero token hashes currently stored. No token values were accessed. This is not a reason to remove compatibility paths without confirming rollout/backfill and account-recovery behavior; the one expired row may be eligible for a narrowly scoped cleanup only with explicit production data-change approval.

PR #113 adds allowlisted structured error logging to three backend files. Backend/frontend/Worker CI and staging smoke passed; Vercel status was still pending at last observation, so the PR remains unmerged. A staging rollback/recovery rehearsal was approved by the operator, but the Railway redeploy connector rejected the exact service ID as not found in the project despite independent status/deployment listings confirming it. No deployment change occurred; complete the rehearsal using an authorized Railway CLI/dashboard action. Phase 24 remains open for the wider logging audit, profile-image privacy acceptance/live Worker validation, auth rollout confirmation, rollback rehearsal, and operator-approved constrained-launch traffic/spend ceilings. No production load test or broad launch is authorized.


**Approximate project-management completion estimate as of 2026-12-12: 60%.** This is not a technical readiness score or launch approval. Post-maintenance PostgreSQL verification and aggregate legacy-token inventory are now complete; the remaining security acceptance, full logging audit, staging rollback rehearsal, and constrained-launch gates still prevent sign-off.


## 2026-12-12 — staging recovery rehearsal completed

The operator reports a successful staging API rollback to the prior successful deployment followed by a successful deploy of the latest staging commit. The post-recovery `/api/status` response reported status, database, and Redis all OK (timestamp 2026-12-12T18:00:40.230Z; uptime 13 seconds). This closes the staging deployment rollback/recovery rehearsal gate; it is not a database restore or proof of recovery from data corruption.

PR #113's safe logging remediation was broadened to cover raw error-object logging in the teams/users/admin paths, cache service, fantasy/chat socket handlers, fantasy seeder, process launcher, and Prisma error event logging. Remaining free-form `error.message` diagnostics still need review, so the full repository-wide logging audit remains open. The expanded PR's checks must pass before merge. Profile-image privacy acceptance/live validation, auth-token rollout/backfill decision, and constrained-launch traffic/spend ceilings remain outstanding.

## 2026-12-12 — Phase 24 acceptance and second logging sweep

The operator accepted public-by-URL access for profile pictures, distinct from protected post images. The Worker source and unit tests support this split: profile images are public and browser-cacheable for up to 24 hours; post images require authenticated API privacy checks and a short-lived signed Worker read. Live deployed Worker negative-path validation remains pending because the public Worker base URL is not present in source and no environment variables or secrets were inspected.

Auth source review confirms hash-first issuance for new verification/reset tokens. Legacy plaintext fallback remains. Production aggregate counts show zero legacy verification rows and one expired legacy reset row; no token values were read. The backfill script has not been run and should not be run solely to hash an expired token. Preserve compatibility until account-recovery testing and a retirement plan are complete.

A second targeted logging sweep now replaces message-only exception logs/provider payloads with allowlisted metadata across the reviewed production runtime services and routes. The work is proposed in PR phase24-error-message-redaction; CI and staging smoke must pass before merge. The staging rollback/recovery rehearsal is complete, and PR #113 was merged to staging after all backend, frontend, Cloudflare Worker, Vercel, and staging smoke checks passed.

A conservative constrained-pilot proposal is 100 concurrent authenticated users, 25 requests/second sustained, 50 requests/second burst for up to five minutes, and no scale-out beyond two API replicas pending review. An operator-set monthly incremental spend ceiling and live Worker validation remain required before a launch decision.

## 2026-12-12 — final logging-sweep merge status

PR #114 (`phase24-error-message-redaction`) was merged into `staging` as commit `4170f2abb481095b85232610d6548c15c5f3fe44` after all required checks passed: backend, frontend, Cloudflare Worker tests/bundle, Vercel status, and staging API/frontend smoke. The staging smoke workflow passed on PR head `62ec1fc85fc24faa84d4207167abaaf52e1f8b39`. This supersedes the earlier note that the second logging sweep was awaiting validation/merge.

The operator's profile-picture public-by-URL acceptance is recorded. Remaining Phase 24 launch blockers are live deployed Worker negative-path verification (requires only the public image URLs, not signing secrets), staging account-recovery verification before retiring legacy token compatibility, and an operator-approved monthly incremental spend ceiling. The proposed constrained-pilot traffic ceilings remain provisional and are not launch authorization. No production deploy, production data change, or production load test was performed.
