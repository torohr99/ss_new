# SportSmack Phases 25–27 — Evidence-Based Roadmap
**Updated:** 2026-12-15  
**Scope:** Staging-first. Production remains unchanged unless the operator separately authorizes a production action.

This document records verified implementation status and separates it from remaining validation. Percentages are intentionally omitted because they imply precision that the current evidence does not support.

## Executive status

| Phase | Current disposition | Main remaining exit criteria |
|---|---|---|
| 25 — Capacity measurement and scale-out readiness | In progress; historical tests and observability exist, but a final representative capacity qualification is incomplete | Repeatable mixed workload, synchronized resource evidence, generator qualification, instrumentation overhead, restart/retention attribution, evidence-based thresholds, final report |
| 26 — Account deletion and data lifecycle | In progress; endpoint exists but its direct-delete implementation is not a safe deletion workflow | Full FK/data inventory, retention decisions, transactional cleanup, media cleanup/retry, user-facing flow, staging-only destructive tests |
| 27 — Product, moderation, and launch readiness | Advancing; chat visibility and yellow/red cards accepted by operator; resolved-report history merged but deployment/acceptance still needs confirmation | History acceptance, moderation queue/history regression, remaining privacy/legal/product checks, final staging acceptance and GO/NO-GO |

## Phase 25 — Capacity measurement and scale-out readiness

### Verified evidence already available

Historical Phase 22 records include:
- 500 VUs / 5 minutes: 71,159 requests, zero HTTP failures, p95 205.17 ms.
- 1,000 VUs / 30 minutes: 862,450 requests, zero HTTP failures/check failures, p95 85.56 ms.
- 2,000 VUs / 5 minutes: 270,659 requests, zero HTTP failures/check failures, p95 514.73 ms.
- A historical 3,000-VU / 2-minute run failed its latency target at p95 8.34 seconds.
- A later 1,500-VU synthetic-fixture run had zero HTTP failures but p95 16.09 seconds and p99 18.14 seconds; generator capacity was not independently qualified for that run.

Phase 23 added staging load-test infrastructure, fixture safeguards, authenticated socket tests, and correlated API/host telemetry. Prior tests exercised up to 1,250 HTTP VUs and staged Socket.IO workloads. Results varied by workload and must not be combined into one capacity claim.

Existing Railway dashboard:
https://railway.com/project/4b2afe71-336b-4c42-9745-9e57e1b02df0/observability?environmentId=2b7d7d4f-0535-4dd3-88b7-dbcc3d8b7c79

### Remaining work

1. **Inventory and qualify the test harness**
   - Pin k6 and Node versions and record script commit hashes.
   - Confirm staging-only host/origin guards and disposable load-test identities.
   - Capture load-generator CPU, memory, event-loop delay, file descriptors, network, and exit status.
   - Verify the workflow and required artifacts are available from the intended staging revision before scheduling a run.
2. **Instrumentation overhead**
   - Run the same deterministic workload with diagnostics disabled and enabled.
   - Compare request throughput, p50/p95/p99, API CPU/memory, and database/Redis metrics.
   - Keep the diagnostic configuration and workload identical; report run-to-run variability.
3. **Mixed workload**
   - Use a bounded, reproducible mixture of authenticated feed reads, profile/activity reads, passive socket connections, room joins, and low-rate chat sends.
   - Use only dedicated load-test identities and existing seeded fixtures.
   - Keep separate pure HTTP, passive socket, and active Game Hub measurements so one workload does not hide another's bottleneck.
4. **Synchronized telemetry**
   - Align k6 timestamps with per-replica API CPU/memory/restarts, Postgres CPU/connections/query latency/locks, Redis CPU/memory/clients/latency, worker metrics, and media request/error counts.
   - Capture before, during, and after the exact test window.
5. **Durable retention and restart attribution**
   - Establish a low-cost retention/export method for summary metrics and test artifacts.
   - Correlate restarts and deployment events with each test window.
   - Do not rely on dashboard snapshots alone as a durable capacity record.
6. **Scale-out thresholds**
   - Define warning/stop thresholds based on observed saturation, queueing, error rates, tail latency, connection budget, and restart behavior.
   - Do not infer persistent concurrent-user capacity from HTTP VUs.
7. **Final report**
   - Publish tested workload, code/script SHA, test duration, VU/connection profile, generator capacity, p50/p95/p99, errors, per-service resource peaks, limitations, and a conservative recommended operating envelope.
   - Do not claim 3k, 5k, 10k, or million-user capacity until that exact tier and representative workload have been validated.

### Next execution sequence

- The staging-pinned Phase 25 manual mixed-capacity workflow is merged (PR #161). Next: the operator starts it manually in GitHub Actions; review both job artifacts and synchronized Railway telemetry before any further ramp.
- Second: paired instrumentation on/off comparison.
- Third: representative mixed-workload qualification at a conservative load, increasing only after review.
- Fourth: controlled soak and scale-out threshold/report.
- Do not overlap load tests or run them against production.

## Phase 26 — Account deletion and data lifecycle

### Current implementation audit

The current `DELETE /api/users/me` handler in `SportSmack/backend/routes/users.js` calls `prisma.user.delete({ where: { id: req.user.id } })` and clears the auth cookie only after that succeeds. The users router already applies `authMiddleware` with `router.use(authMiddleware)`; the deletion route also attaches it again.

This is not yet a complete deletion workflow. The PostgreSQL Prisma schema includes user-linked records with restrictive/default relations, including:
- authored posts, comments, likes, Game Hub messages, reports and notifications;
- friendships, favorite teams, badges, blocks, and bracket picks;
- fantasy leagues, fantasy teams, transactions, waiver claims, trades and related records;
- report resolver references and invitation creator references;
- GameChatStrike and GameChatDiscipline records, which explicitly cascade from User;
- Invitation creator references, which use SetNull.

A direct User deletion can therefore fail on dependent rows. More importantly, blindly cascading every relationship could destroy shared league records, moderation audit history, or content belonging to other users.

The media API issues per-user R2 keys and supports deletion of an unreferenced image owned by the authenticated user. Account deletion must not assume that deleting a database row automatically deletes R2 objects.

### Required decisions and implementation

1. **Data-retention policy**
   - Decide which authored content is deleted, anonymized, or retained where necessary for other users or legal/audit purposes.
   - Decide how to handle shared fantasy leagues and records owned/used by other users.
   - Define moderation-report and security/audit retention.
   - Define what happens to messages in Game Hub and chat discipline history.
   - Publish clear user-facing deletion/retention language before enabling the action.
2. **Dependency inventory**
   - Produce a complete FK graph from the actual staging PostgreSQL catalog, not Prisma schema inspection alone.
   - Include every table referencing User directly or indirectly and identify shared records.
   - Check current row counts only for the two approved disposable staging accounts; do not expose unrelated user data.
3. **Transactional deletion**
   - Implement a narrowly scoped service with an explicit, tested deletion order or a carefully reviewed database migration.
   - Preserve records that policy says must remain, using deliberate anonymization or ownership transfer rather than accidental cascade.
   - Make the database portion atomic and idempotent.
4. **Media lifecycle**
   - Enumerate only the target account's R2 keys using the exact account key prefix.
   - Use a retryable deletion/outbox process so R2 failure cannot leave an account half-deleted without a recoverable record.
   - Verify database references are removed before deleting objects; never delete shared or another user's media.
5. **User-facing flow**
   - Add Account Settings deletion controls with clear irreversible-action warning and re-authentication/confirmation.
   - Clear the auth session and prevent subsequent account access only after the database deletion state is committed.
   - Provide an auditable completion result without retaining unnecessary personal data.
6. **Testing and recovery**
   - Add integration tests using disposable PostgreSQL and a mocked media worker.
   - Verify comments/likes/content, reports, friendships/blocks, fantasy data, invitations, notifications, strikes, profile media, and post media according to the approved retention policy.
   - Verify retry behavior, idempotency, rollback on database failure, and orphan detection.
   - Only then test the two approved disposable staging accounts, `thor` and `trtest1`, one at a time, after recording exact pre-state and verifying backup/recovery.
   - Never use production accounts or production data for deletion tests.

### Immediate blocker

The deletion semantics for user-authored posts/messages and shared fantasy ownership need an explicit retention decision before destructive code or database cascades are implemented. No account has been deleted.

## Phase 27 — Product, moderation, and launch readiness

### Completed and operator-accepted

- Game Hub cross-user message visibility was fixed and operator-tested.
- Duplicate reporting of the same item is prevented.
- Moderator removal was tested and removed content disappeared from the chatroom.
- Yellow/red card behavior was tested successfully by the operator:
  - first distinct moderator-removed Game Hub message: yellow card;
  - second distinct removed message in the same game: red card;
  - red-card user remains able to read but cannot post or create polls;
  - restriction survives reconnect;
  - multiple reports on one message count as one strike.
- PR #159 adds an ADMIN-only, read-only, filtered, cursor-paginated resolved-report history with reporter/resolver metadata and target preview. It is deployed to staging, and the operator confirmed the history and filters appear and work in the administrator account.

### Remaining acceptance

1. Confirm the staging deployment includes PR #159 and the resolved-report history appears for an ADMIN account.
2. Verify filters for REMOVED, DISMISSED, REVIEWED, and ALL; pagination; ordering; and empty history.
3. Confirm non-admin access is denied by the API, not merely hidden in the UI.
4. Exercise report types for users, posts/comments, and Game Hub messages; verify duplicate prevention, pending queue count, ordering, and resolution history.
5. Review privacy policy, terms, contact details, account deletion disclosures, and data-retention language.
6. Keep ads default-deny and excluded from authenticated, user-generated-content, account, and admin pages. Do not enable monetization without privacy/consent review for applicable jurisdictions.
7. Complete staging acceptance across registration/invitation, authentication, privacy/blocking, feed, Game Hub, fantasy, moderation, and account settings.
8. Produce a documented GO/NO-GO decision with technical evidence, known limitations, primary/backup responder, rollback plan, and approved pilot scope.

## Production guardrails

- No production deployment, migration, configuration change, load test, account deletion, or data cleanup is authorized by this roadmap.
- No paid service or plan upgrade is assumed.
- No production capacity claim is made from synthetic VU counts.
- Staging destructive tests require exact target verification and explicit operator confirmation.

## Evidence update — 2026-12-17

- [Run 50181212374](https://github.com/torohr99/ss_new/actions/runs/50181212374) on staging SHA 6b1e3fd6: both jobs passed. HTTP 250 VUs, 91,421 requests, 0% failures, p95 104.81 ms, 228,540 checks passed. Socket target 250, 250 active at hold end after 600 seconds, zero unexpected disconnects, connect p95 482 ms. This is concurrent feed and passive socket evidence, not active chat or a general user capacity guarantee.
- Railway staging metrics, 23:10–23:35 UTC, 60-second samples: API combined CPU peak 0.755 cores, memory peak 347,271,168 bytes; Postgres peak 0.213 cores and 130,265,088 bytes; Redis peak 0.00335 cores and 13,651,968 bytes; worker peak 0.0257 cores and 172,494,848 bytes. Window includes surrounding time; not per-replica peaks. Connections split 132/118 across replicas.
- PR #162 merged into staging. Live database inventory still requires execution and review before deletion testing.
- Operator approved preserving shared fantasy and bracket leagues: require ownership transfer to an existing member before deleting the owner's account; never delete a shared league merely because its owner leaves.
- Remaining: instrumentation comparison, active mixed workload, longer soak, detailed service/replica telemetry and thresholds; deletion implementation and recovery validation; final staging acceptance and launch decision. No production changes authorized.


## Evidence update — 2026-12-19

### Phase 25 — capacity
- The latest completed Phase 25 mixed workload run remains run **50181212374**: 250 HTTP VUs with 91,421 requests, 0% HTTP failures, p95 104.81 ms, and 250 authenticated passive sockets held for 600 seconds with zero unexpected disconnects and connect p95 482 ms.
- This validates that bounded synthetic read traffic and passive socket sessions worked in that test window. It does not establish active chat write capacity, unique-user capacity, regional capacity, or a million-user envelope.
- Remaining work: matched instrumentation-on/off test, active Game Hub workload, longer soak, synchronized per-replica/DB/Redis/Worker/media evidence, generator qualification, restart-aware retention, and explicit operating/stop thresholds.
- Next operator gate: manually start the existing `Phase 25 staging mixed capacity qualification` workflow in GitHub Actions on the latest `staging` SHA. Do not increase the load tier until artifacts and Railway telemetry have been reviewed.

### Phase 26 — account deletion and lifecycle
- PR #167 merged to staging as commit `f6659402435277ead12c121ec63b4ce2d890294b`; CI and staging smoke passed, and Railway staging API deployment `30732631-6179-4895-a30c-c04a9ab7fc88` reached SUCCESS.
- Operator manually verified account deletion end-to-end using the approved disposable staging account: deletion was blocked until an existing fantasy league member was selected; after deletion the account could not log in and the shared league remained with ownership transferred to the selected member.
- The current implementation also includes bracket ownership transfer validation, authored post/comment/Game Hub message cleanup, relationship cleanup, password reauthentication, exact-username confirmation, and transaction rollback on failed checks. Active fantasy team participation/history is blocked rather than destroyed.
- PR #168 adds a durable retryable R2 media-deletion outbox. It is not merged or deployed yet. Its additive migration must be applied to staging before the next account-deletion test. Do not attempt another deletion until this migration and the Worker/API deployment are confirmed.
- Remaining: PR #168 CI/merge/deploy, apply staging migration, verify actual owned profile/post R2 object deletion and retry behavior, broader populated-account deletion integration tests, retention schedule and backup expiry evidence, and privacy/terms legal review.

### Phase 27 — moderation and product readiness
- Operator acceptance is now recorded for cross-user Game Hub room visibility, moderator removal, duplicate-report prevention/report IDs, yellow/red card behavior and read-only enforcement, and ADMIN resolved-report history filters.
- This PR updates the Privacy Policy and Terms to describe the implemented account-deletion and shared-league transfer behavior, including asynchronous media cleanup and backup-retention limitations. The wording remains an operational draft pending qualified legal review.
- Remaining: final report-type/history/pagination regression review, least-privilege moderator model decision, verified provider/analytics/cookie/retention inventory, legal review, full staging acceptance matrix, operator runbook/rollback evidence, and documented GO/NO-GO.
- Production remains **NO-GO**. No production deployment, migration, load test, account deletion, or ad activation is included in this work.



## Evidence update — 2026-12-19 (post-migration verification)

- PR #168 was merged to `staging` as `889aedd58349e2feb7cfcd500169559ffe333f2e`. The staging API deployment `af98ab5d-3063-423d-b7cf-0fecf3c8ad19` and Worker deployment `7730987f-18e2-4d56-bac4-52d528750721` both reached SUCCESS.
- The operator applied `zzzz_20261219180000_add_media_deletion_outbox` to the live staging PostgreSQL database using `npx prisma migrate deploy --schema prisma/schema.postgres.prisma`. A subsequent `npx prisma migrate status --schema prisma/schema.postgres.prisma` reported 13 migrations found and `Database schema is up to date!`.
- Current Railway staging environment status: API 2/2 online, Worker 1/1 online, PostgreSQL online, Redis online; zero active warnings/criticals, zero recent failed deployments in the checked 24-hour window, and no pending Railway work. GitHub Staging Smoke Test run [50515911624](https://github.com/torohr99/ss_new/actions/runs/50515911624) completed successfully on the merge SHA.
- This verifies migration application, deploy health, and smoke checks. It does **not** yet verify that real staging-owned profile/post objects are removed by the outbox Worker. That remains the next Phase 26 operator acceptance test.
- Supersedes the earlier statements in the 2026-12-19 entry that PR #168 was still open and its migration was pending.

### Updated operator gates
1. Phase 26: run the controlled disposable-account/profile-image/post-image deletion test described in `docs/phase26-media-deletion-outbox-20261219.md`; do not use an account with shared data unless its state has first been reviewed and the required league transfer is ready.
2. Phase 25: the existing manual workflow currently runs 250-VU HTTP feed traffic and 250 authenticated passive sockets only. It does not generate active Game Hub chat sends, nor does it run a matched instrumentation-off/on pair. Its results must not be described as a full mixed active-chat qualification.
3. Phase 27: the next acceptance work remains report-type/role/pagination regression, provider/analytics/cookie/retention inventory, legal review, and the full staging acceptance matrix. Production remains NO-GO.


## Evidence update — 2026-12-19 (operator acceptance and media retry diagnosis)

### Phase 25
- The only Phase 25 `workflow_dispatch` run currently visible in the repository is [50181212374](https://github.com/torohr99/ss_new/actions/runs/50181212374), which completed successfully on staging SHA `6b1e3fd6e056ee7c5eb8e3b75a3136a85adfcf6b`.
- Operator reports the workflow completed successfully. This remains the bounded HTTP feed + authenticated passive socket qualification; it does not cover active Game Hub message sends, matched instrumentation on/off, or a longer soak.
- Workflow entry point: [Phase 25 staging mixed capacity qualification](https://github.com/torohr99/ss_new/actions/workflows/phase25-staging-mixed-capacity.yml).

### Phase 26
- Operator deleted an approved disposable staging account after uploading a post image. The account could no longer log in, and a friend saw the expected missing-user profile response after refresh. This verifies the account/content deletion behavior for that test.
- The post image remained in the staging R2 bucket. Railway logs show the outbox job was examined and claimed, but the Worker reported `deleted: 0, retried: 1`. Thus R2 deletion is **not yet accepted**.
- PR #170 was merged as `27accd48b6924c8adc9d443f902396e51246a3ab`. It adds bounded retry-failure diagnostics (error category, attempt count, delay, and update result) without logging user IDs, object keys, URLs, tokens, or response bodies. Staging Worker deployment `3e746340-4cd9-47bd-94ea-9842243eafdd` reached SUCCESS; the API deployment was still rolling out at the time this note was written.
- Next: inspect the safe failure category emitted by the Worker on its next retry, fix the specific failure, and repeat a controlled staging deletion/media verification. Do not manually delete the remaining R2 object or broaden deletion to unrelated objects.

### Phase 27
- Operator confirmed the normal USER role receives HTTP 403 from `GET /api/admin/moderation/reports` with `Administrator access required.`, verifying server-side role enforcement.
- Source review found no direct application references to Google Analytics, Meta Pixel, Hotjar, Mixpanel, PostHog, Segment, or Microsoft Clarity tracking integrations. This is a repository-source audit only; it does not verify third-party dashboard, CDN, Vercel, or Cloudflare configuration.
- Remaining: final report-type/history/pagination checks, decide ADMIN-only versus a separate MODERATOR role, verify provider/analytics/cookie/retention configuration outside source code, legal review, full staging acceptance, and documented GO/NO-GO.

### Updated estimated completion
- Phase 25: 65% — bounded feed/socket workload passed; active chat workload, paired instrumentation comparison, soak, synchronized telemetry and operating thresholds remain.
- Phase 26: 70% — account deletion and shared-league preservation were operator-tested; media outbox is deployed/migrated but actual R2 deletion failed and needs diagnosis/retest.
- Phase 27: 80% — core moderation behavior and server-side ADMIN boundary are operator-tested; final regression, policy, provider/legal review and launch acceptance remain.
- Production remains **NO-GO**. No production deployment, migration, load test, account deletion, or media cleanup was performed.


## Evidence update — 2026-12-19 (Phase 25 run 50519709045 and retry diagnostics)

### Phase 25 — capacity
- Run [50519709045](https://github.com/torohr99/ss_new/actions/runs/50519709045) completed successfully on staging SHA `6274a93a1bbc7cc0b73547e429486beb51eaed47`. Its HTTP artifact records 250 max VUs, 93,203 requests, 0 HTTP failures, 66.13 ms p95 request duration, and 232,995 passing checks.
- The socket artifact records 250/250 initial connections, but also **250 unexpected disconnects during the hold**, all of which reconnected; reconnect recovery p95 was 1,269 ms. The API was redeployed during the run (18:00:06 UTC) and the Worker shortly afterward (18:00:37 UTC), so this is not a clean 10-minute stability qualification. The workflow exited successfully because the old assertion accepted a disconnect whenever it was later recovered.
- Railway 60-second service aggregates during 17:50–18:08 UTC peaked at approximately: API 0.926 CPU cores / 494 MB memory; PostgreSQL 0.219 cores / 207 MB; Redis 0.0033 cores / 13.6 MB; Worker 0.0229 cores / 115.7 MB. These are service-level aggregates, not per-replica peaks, and the window includes redeploy activity. The HTTP runner peaked at 15.3% host CPU and 217 MB k6 RSS; the socket runner peaked at 122 MB Node RSS.
- PR #172 tightens the socket acceptance gate: any unexpected disconnect or reconnect during the hold now fails the qualification. Rerun only after all staging deployments are settled; do not deploy during the hold.
- The prior run [50181212374](https://github.com/torohr99/ss_new/actions/runs/50181212374) remains the clean 250-socket hold evidence previously recorded. Neither run exercises active Game Hub chat writes or the matched instrumentation-on/off comparison.

### Phase 26 — account deletion and media lifecycle
- The media outbox remains unaccepted: recent Worker batches continued to report `deleted: 0` and `retried: 1` for the remaining job(s). The safe diagnostic added in PR #170 was emitted as a second console argument, which Railway's log collector truncated before the error category could be read.
- The latest API deployment is on staging commit `ace95af53549cde6236de03342725720b8cadbf9`. Railway deployment metadata shows the Worker service is configured on branch `main`, and its latest redeploy used older commit `e4ad3f8efd667c1398545b3179347e6e80d1c78d`. The media-deletion implementation is on `staging`; redeploying the Worker normally therefore does not pick it up. The service's source branch must be changed to `staging` in Railway by the operator (or a one-off explicit commit SHA used for a temporary test).
- PR #172 changes the safe diagnostic to one JSON-serialized log string. After merge, deploy the Worker explicitly from the current staging head, inspect the next retry's error category, fix the specific cause, and verify the existing post image is removed. Do not delete another account or manually delete the R2 object for this diagnosis.
- The API logs confirm `startWorker: false`, so the API replicas are not competing to run background jobs; the dedicated Worker service is the intended processor. The Worker lock contention observed during the overlapping redeploys was transient startup contention, not evidence that the API was processing the queue.

### Phase 27 — moderation and launch readiness
- No new moderation behavior was changed in this run. Existing operator acceptance remains: cross-user Game Hub visibility, report duplicate prevention and IDs, moderator removal, yellow/red card behavior, resolved-report history filters, and server-side ADMIN-only denial for a normal USER role.
- Remaining work is unchanged: report-type/history/pagination regression, decision on ADMIN-only versus a distinct least-privilege MODERATOR role, provider/analytics/cookie/retention inventory outside repository source, legal review, full staging acceptance matrix, operator runbook/rollback evidence, and documented GO/NO-GO.

### Current completion estimates
- Phase 25: **65%** — bounded HTTP feed performance and the earlier clean passive-socket run are useful evidence; the latest socket run was interrupted by deployments and exposed a false-positive acceptance condition, now being corrected in PR #172. Active chat writes, paired instrumentation comparison, soak, synchronized telemetry and thresholds remain.
- Phase 26: **70%** — account deletion and shared-league preservation are operator-tested; outbox migration/deployment are in place, but actual R2 deletion still fails and the Worker diagnostic/deployment mismatch must be resolved.
- Phase 27: **80%** — core moderation and ADMIN boundary are operator-tested; regression review, role decision, provider/legal review, full acceptance and GO/NO-GO remain.
- Production remains **NO-GO**. No production deployment, migration, account deletion, load test, or R2 cleanup was performed.


## Follow-up — 2026-12-19 (Worker configuration corrected; lock contention under investigation)

- Operator confirmed the staging Worker had a different `MEDIA_UPLOAD_SECRET` from the API and lacked `MEDIA_WORKER_URL`. The operator corrected both on the staging Worker and its deployment `8dc05f3d-a998-4b06-95ac-de58abdeb4ce` succeeded on staging commit `df608248e35b686500bab3751af73e8c317ddcf2`.
- The new Worker starts and connects to Redis, but continues to log `Another SportSmack background worker is already active` and has not yet acquired the singleton lock. No post-correction media-deletion attempt has occurred, so R2 cleanup is still unverified. API service remains 2/2 online; Worker 1/1 online; database and Redis online.
- PR #174 adds safe diagnostics logging only the Redis lock's remaining TTL on failed acquisition; it never logs the lock token/value. This will show whether the lock is expiring naturally or being renewed by another process. The Worker code uses a 90-second lock TTL and renews it every 30 seconds once acquired.
- Next: merge PR #174 after checks pass, deploy the Worker on staging, inspect TTL diagnostics, identify the process holding the lock, then allow the queued media jobs to retry. Do not manually delete R2 objects or create/delete accounts for this diagnosis.
- Phase 26 is not complete until the original image is verified absent from R2 and the completed outbox job is removed. Profile-picture cleanup still needs a separate acceptance test.


## Current status snapshot — 2026-12-19 (latest operator confirmation)

This section supersedes earlier statements in this historical evidence log that described the media deletion as failing or the Worker configuration/lock as unresolved.

### Phase 25 — capacity qualification

- The strongest clean Phase 25 baseline remains workflow run [50181212374](https://github.com/torohr99/ss_new/actions/runs/50181212374): 250 HTTP VUs, 91,421 requests, zero HTTP failures, p95 104.81 ms; 250 authenticated passive sockets held for 600 seconds with zero unexpected disconnects and connect p95 482 ms.
- Run [50519709045](https://github.com/torohr99/ss_new/actions/runs/50519709045) is not a clean socket stability pass: all 250 sockets disconnected during a staging redeploy and later recovered. PR #172 corrected the workflow assertion so any unexpected disconnect fails the test.
- PR #174 was merged as `67a17f64b9997dcde3c42842e3e97a7aa2eeada8`. It adds safe TTL-only diagnostics for failed Worker lock acquisition; it does not alter lock semantics.
- Remaining exit criteria: run the corrected 250-socket hold with no deployments during the hold; qualify active Game Hub sends/fanout on the current staging revision; perform matched instrumentation-off/on comparison; run a longer soak; capture synchronized per-replica API, Postgres, Redis, Worker and generator metrics; set evidence-based operating/stop thresholds; publish a conservative capacity report. Do not claim a million-user or untested concurrent-user capacity.
- **Current estimate: 65%.**

### Phase 26 — account deletion and media lifecycle

- The operator confirmed the original post image is now absent from the Cloudflare staging R2 bucket after account deletion.
- After the staging Worker configuration was corrected (matching the staging API's media signing configuration and supplying the Worker URL), Railway logs recorded a successful outbox batch: `examined: 2, claimed: 2, deleted: 2, retried: 0`. The operator independently confirmed the original post image disappeared from R2. This is acceptance evidence for the post-image cleanup path.
- The staging Worker, API (2/2 replicas), PostgreSQL and Redis were online with no active warnings or pending Railway work at the time of verification. The Worker source branch is staging. PR #174 is merged; its staging Worker build from commit `67a17f64b9997dcde3c42842e3e97a7aa2eeada8` was started and is being verified separately.
- Account deletion and shared fantasy-league ownership transfer were previously operator-tested. The policy remains: shared leagues are preserved, and an owner must transfer ownership to an existing member before account deletion.
- Still required: a separate profile-picture deletion acceptance test; verify remaining outbox/retry behavior and idempotency under a controlled failure; broader populated-account deletion integration coverage; document backup-retention/expiry schedule; privacy/terms legal review.
- Do not manually delete R2 objects, and do not create/delete an account for testing without explicit operator approval.
- **Current estimate: 85%.**

### Phase 27 — moderation and product readiness

- Operator acceptance remains recorded for cross-user Game Hub room visibility, duplicate report prevention and visible report IDs, moderator removal, yellow/red card behavior and read-only enforcement, resolved-report history filters, and server-side ADMIN-only access denial for a normal USER role.
- PR #173 added regression coverage for report previews, resolved-history filters, empty history and cursor continuation; it is merged to staging with passing CI/smoke checks.
- PR #174 is merged and the staging smoke test for merge commit `67a17f64b9997dcde3c42842e3e97a7aa2eeada8` passed.
- Remaining: decide whether moderation remains ADMIN-only for the pilot or gains a separate least-privilege MODERATOR role; complete provider/dashboard/CDN/Vercel/Cloudflare analytics, cookie and retention inventory (repository source audit alone cannot verify provider dashboards); obtain qualified legal review of privacy/terms; complete the full staging acceptance matrix and operator runbook/rollback exercise; record final GO/NO-GO.
- **Current estimate: 85%.**

### Current gate

- Phase 25: **65%**
- Phase 26: **85%**
- Phase 27: **85%**
- Production remains **NO-GO**. These estimates measure completion of the defined staging work, not production certification or a capacity guarantee. No production deployment, migration, configuration change, load test, account deletion or cleanup is authorized by this roadmap.


## Follow-up — 2026-12-19 (active Game Hub harness merged; Worker lock expiry confirmed)

### Phase 25 — active Game Hub qualification is now implemented

- PR #176 merged to staging as `df72e6e7a7a06674ce80dc129ff7c94cbd15fb58`.
- The existing manual Phase 25 workflow now includes a third, staging-only active Game Hub job. It uses the existing `loadtest01` account (no account creation), opens 10 authenticated room sockets, sends one uniquely marked message every 60 seconds during a 10-minute hold, requires zero unexpected disconnects, verifies exactly-once fanout to every room socket, checks the messages persisted in history, and records the replica distribution.
- The workflow asks for a current supported league and numeric ESPN event ID at dispatch time; the game must be upcoming/live and `loadtest01` must follow one of its teams. The active job runs alongside the bounded 250-VU HTTP and 250 passive-socket jobs under the existing capacity-test concurrency lock.
- The PR CI and PR staging smoke checks passed. The post-merge staging smoke run [50523745242](https://github.com/torohr99/ss_new/actions/runs/50523745242) was queued at the time of this note.
- Still required: run the corrected workflow after the post-merge staging checks finish and all deployments are settled; review all three artifacts and synchronized service/generator metrics; remove only the unique test messages using the exact marker emitted in the artifact; run the matched instrumentation comparison and a longer soak; define thresholds and publish the capacity envelope.
- **Current estimate: 70%.** The active workload implementation is complete; its live staging execution and the other capacity exit criteria are not.

### Phase 26 — Worker lock handoff

- PR #174's staging Worker deployment `7335acd6-9c63-4cd8-98a7-dea41f119c88` on commit `67a17f64b9997dcde3c42842e3e97a7aa2eeada8` reached SUCCESS.
- The safe TTL diagnostic showed the old Worker deployment's Redis lock lease counting down from 82 seconds to 2 seconds after its container stopped. The new Worker acquired the lock after that stale lease expired and logged `SportSmack worker ... started successfully` at 18:28:11 UTC. This supports a stale deployment lease explanation rather than a continuously renewed lock by a second live Worker.
- API 2/2, Worker 1/1, PostgreSQL and Redis remained online with no active Railway warnings or pending work.
- The operator independently confirmed the original post image is absent from staging R2; the successful outbox batch was `examined: 2, claimed: 2, deleted: 2, retried: 0`.
- Still required: profile-picture deletion acceptance, controlled retry/idempotency evidence, backup-retention/expiry schedule, broader deletion integration coverage and qualified legal review.
- **Current estimate: 85%.**

### Phase 27 — moderation and launch readiness

- No change to the accepted moderation behavior. PR #173 regression coverage and server-side ADMIN-only denial remain in place.
- PR #175 records the current evidence and estimates. PR #176 is a Phase 25 harness addition; neither changes moderation authorization or privacy behavior.
- Still required: role-model decision, external provider/dashboard/CDN/Vercel/Cloudflare analytics and cookie inventory, qualified legal review, complete staging acceptance matrix, operator runbook/rollback exercise and final GO/NO-GO.
- **Current estimate: 85%.**

### Current estimates (superseding earlier snapshots)

- Phase 25: **70%**
- Phase 26: **85%**
- Phase 27: **85%**
- Production remains **NO-GO**. Passing staging checks and bounded load tests are not production certification or a million-user capacity guarantee.


## Acceptance update — Phase 25 run 50524109879; Phase 26 and 27 operator confirmations (2026-12-19)

This section supersedes all earlier Phase 25–27 estimates and open-test statements above where they conflict.

### Phase 25 — three-part staging qualification

Workflow [50524109879](https://github.com/torohr99/ss_new/actions/runs/50524109879) completed successfully. All three workload jobs passed, and there were no staging deployments during the test window.

**HTTP feed — 250 VUs, 15m30s**
- 94,007 requests; 97.83 requests/second.
- 0 HTTP failures; 235,005 checks passed, 0 failed.
- p95 HTTP request duration 49.44 ms; p99 62.29 ms; max 1.339 s.
- k6 console log explicitly reports both duration thresholds and the HTTP failure-rate threshold passed. The exported summary JSON has boolean threshold fields that do not agree with the console report; use the k6 console log as the authoritative threshold evidence pending artifact-format reconciliation.
- Generator: peak host CPU 17.63%, p95 6.03%; peak k6 RSS 218.8 MB.

**Authenticated passive sockets — 250 connections**
- 250/250 successful connections; all 250 active at hold end.
- 600-second hold; zero connection errors, reconnect attempts, reconnect errors, recovered disconnects, or unexpected disconnects.
- Connection p95 237 ms; event-loop delay p95 21.12 ms (max 28.9 ms).
- Socket generator peak Node RSS 110.3 MB.

**Active Game Hub chat**
- 10 room sockets on two API replicas (initial distribution 4/6), one approved existing account (`loadtest01`), one sender, 10 uniquely marked messages across a 10-minute hold.
- All 10 messages delivered exactly once to every one of the 10 room sockets; cross-replica fanout verified; zero unexpected disconnects.
- A fresh connection confirmed all 10 messages in persisted chat history.
- The test deliberately leaves its uniquely marked messages for operator-approved cleanup. Exact marker prefix: `PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_`; league/game: `nba/401910158`. Delete only the 10 exact marker values after confirming the preflight query returns exactly 10 rows in staging PostgreSQL.

**Synchronized Railway metrics, 18:31–18:50 UTC**
- API replica `115d8bc7`: peak 0.618 CPU cores, peak 227 MiB memory.
- API replica `d1413fa3`: peak 0.515 CPU cores, peak 154 MiB memory.
- PostgreSQL: peak 0.225 CPU cores, peak 155 MiB memory.
- Redis: peak 0.0034 CPU cores, peak 13.9 MiB memory.
- Worker: peak 0.0054 CPU cores, peak 77.9 MiB memory.
- No HTTP 5xx requests were recorded in the test window.
- Two optional Gemini pregame-analysis calls logged redacted provider failures; the Game Hub join and active chat workload passed, and the feed workload had zero HTTP failures. Keep this as a non-blocking external-AI reliability follow-up rather than hiding it.

**Remaining Phase 25 work**
1. Remove the 10 uniquely marked staging test messages using the guarded exact-match cleanup procedure.
2. Perform a matched instrumentation-disabled versus instrumentation-enabled comparison (no Railway secrets/configuration are to be read by the assistant).
3. Run a longer soak and capture recovery/operational behavior without deploying during the hold.
4. Reconcile the k6 JSON threshold metadata with the console log.
5. Establish evidence-based warning/stop thresholds and publish the conservative capacity envelope. These tests do not establish million-user capacity.

**Current estimate: 82%.**

### Phase 26 — account deletion and media lifecycle

- Operator confirms the same staging account-deletion test included both a profile picture and a post image, and **both were successfully deleted from Cloudflare R2**.
- This closes the separate profile-picture acceptance gap; do not ask the operator to repeat that test.
- The Worker configuration correction, successful outbox batch (`examined: 2, claimed: 2, deleted: 2, retried: 0`), and operator R2 confirmation remain recorded.
- Shared fantasy/bracket league preservation and required ownership transfer before owner deletion remain accepted.
- Remaining: controlled retry/idempotency test under a deliberately induced failure; broader automated populated-account deletion coverage; document the actual backup retention/expiry schedule and verify it operationally; qualified legal review of privacy/retention wording.
- **Current estimate: 92%.**

### Phase 27 — moderation and launch readiness

- Operator explicitly approved retaining the currently tested **ADMIN-only moderation permissions for the initial pilot**. A separate MODERATOR role is deferred until after the pilot.
- Do not implement a new role or change current server authorization for the initial pilot.
- Previously accepted moderation behaviors and PR #173 regression tests remain valid.
- Remaining: external provider/dashboard/CDN/Vercel/Cloudflare analytics, cookie and retention inventory; qualified legal review; final staging acceptance matrix; operator runbook and rollback exercise; final GO/NO-GO.
- **Current estimate: 90%.**

### Current completion estimates

- Phase 25: **82%**
- Phase 26: **92%**
- Phase 27: **90%**
- Production remains **NO-GO**. These estimates represent staging work completion, not production certification or a capacity guarantee.


### Required staging cleanup for run 50524109879

The active Game Hub job intentionally did not delete test messages. Before another active-chat run, inspect the exact ten records in **staging PostgreSQL only**:

```sql
SELECT "id", "userId", "content", "createdAt"
FROM "GameMessage"
WHERE "gameId" = '401910158'
  AND LOWER("league") = 'nba'
  AND "content" IN (
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_001',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_002',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_003',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_004',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_005',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_006',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_007',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_008',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_009',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_010'
  )
ORDER BY "content";
```

Expected result: exactly 10 rows, all from the single approved `loadtest01` account. If the result is not exactly 10 rows from one user, stop and investigate; do not broaden the filter.

After reviewing that result, delete only those ten exact marker rows, additionally constraining by the numeric `userId` shown in the preflight:

```sql
DELETE FROM "GameMessage"
WHERE "gameId" = '401910158'
  AND LOWER("league") = 'nba'
  AND "userId" = REPLACE_WITH_PREFLIGHT_USER_ID
  AND "content" IN (
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_001',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_002',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_003',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_004',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_005',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_006',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_007',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_008',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_009',
    'PHASE25_GAMEHUB_64f2296c82c34e7aaf1d8c33b04404cc_010'
  )
RETURNING "id", "content";
```

Expected result: exactly 10 returned rows. Run only against staging. Do not run if the preflight differs, and never delete messages using a broad prefix-only filter.


## Superseding status — 2026-12-20

This section supersedes prior estimates and open acceptance items where they conflict. Percentages are planning estimates for completion of staging and pilot-readiness work; they are not production certification.

### Phase 25 — 96%

**Completed:** matched diagnostics A/B comparison; 250-VU feed-only 60-minute soak; mixed feed/passive-socket/active-Game-Hub qualification; test fixture cleanup; sanitized artifacts and corrected threshold evidence; controlled staging API service restart with health continuously healthy, both clients reconnecting/rejoining, and persisted chat history confirmed.

**Published:** `docs/phase25-capacity-envelope-20261220.md` documents the tested workload envelope, limits on extrapolation, and proposed warning/stop thresholds.

**Remaining:** incorporate thresholds into the live operator monitoring/incident runbook, confirm alert delivery and escalation, and record final operator sign-off. The restart was service-wide; isolated single-replica failover remains untested and is not claimed.

### Phase 26 — 91%

**Completed:** account-deletion ownership-transfer policy; transactional cleanup path; media-deletion outbox and retry behavior; Worker lock recovery; successful staging deletion of both profile and authored-post images from Cloudflare R2; unit tests for media deletion policy/queue; new route-level regression tests for populated-account cleanup, media queueing, existing-member fantasy/bracket ownership transfer, stale membership rejection, and reauthentication.

**Authorized but not yet executed:** permanently delete only the existing disposable staging account `test#4` after the populated-account fixture is created and verified. This live acceptance is still required; route-level mocks are not a substitute.

**Remaining:** complete the live `test#4` deletion and verify authentication denial, relationship/content cleanup, preserved/transferred shared leagues, and media removal; controlled reversible Worker retry evidence; provider backup retention/expiry evidence; qualified legal review.

### Phase 27 — 94%

**Completed:** operator acceptance of duplicate-report blocking for posts/comments/Game Hub; admin report views and filters; non-admin moderation denial; removed chat hidden from room members; existing report history, report identifiers, strike-ledger and all-room-member chat visibility checks. ADMIN-only moderation remains the approved pilot role; no separate MODERATOR role is planned for initial pilot.

**Remaining:** provider-dashboard analytics/cookie/retention inventory; qualified legal review; incident response, moderation escalation, backup-restore and rollback runbooks; supervised rollback/recovery exercise; final pilot GO/NO-GO review.

### Current estimates

- Phase 25: **96%**
- Phase 26: **91%**
- Phase 27: **94%**

**Production remains NO-GO.** No production deployment, migration, data mutation, load test, or rollout is authorized by these staging results. The initial 25-person pilot cap remains the only approved audience envelope; the tested 250-VU feed and 250 passive-socket points must not be represented as a maximum concurrent-user capacity or as evidence of millions of users.


## Superseding operator update — 2026-12-20 (populated test#4 preview)

This update supersedes earlier completion percentages and open live-acceptance descriptions where they conflict.

### Phase 25 — 95%

- Completed: matched diagnostics A/B, 250-VU feed-only 60-minute soak, mixed feed/passive-socket/active-Game-Hub workload, sanitized artifacts and threshold evidence, staging API restart/reconnect/history acceptance, and documented conservative capacity/stop thresholds.
- The staging Railway observability dashboard was inspected. It contains CPU/memory panels, per-replica API CPU/memory, PostgreSQL/Redis/Worker panels, API HTTP p95 and response-class panels.
- **No Railway observability monitors are currently configured in this staging environment, and no Railway project webhooks are configured.** Thus the documented warning/stop thresholds are not confirmed as active notifications. An existing uptime check of `/health` is not a substitute for latency, error-rate, resource, database, socket, or media-backlog alerts.
- Remaining: operator must configure and test alert delivery/escalation using a supported alerting path, record the responder/backup responder, and sign off. Isolated single-replica failover remains untested and is not claimed.

### Phase 26 — 93%

- Completed: transactional account-deletion route and policy tests; shared fantasy/bracket league ownership-transfer safeguards; retryable media outbox; Worker retry/backoff, idempotent delete, and expired-lease reclaim automated tests; staging profile/post image deletion confirmed; populated-account route-level regression tests.
- The operator has now populated the authorized staging deletion target `test#4` with a profile picture, an authored post with a picture, a comment, a Game Hub message in the Utah Jazz room, and post interaction by `test#3`. The accounts are friends. A fantasy league named `test league` is owned by `test#4`, with `test#3` as an existing member.
- The deletion preview reports **2 posts, 2 comments, and 2 Game Hub messages**; it offers `test#3` as the existing fantasy member to receive ownership of `test league`. It reports **no bracket leagues owned by test#4**; therefore this live fixture does not exercise bracket transfer.
- **No deletion has yet been performed.** The operator must review the preview and complete the irreversible deletion through the site using password reauthentication and exact username confirmation. Never request or handle the password in chat.
- Remaining: secure website deletion and post-delete verification (login denial, cleanup, preserved/transferred league, media outbox completion); controlled reversible Worker retry evidence; Cloudflare R2 backup retention/expiry evidence; qualified legal review.
- The March Madness bracket page's indefinite loading state is deferred by operator request until after real-world deployment. Track separately; do not treat it as validated or silently mark it fixed.

### Phase 27 — 94%

- Completed: live staging acceptance for duplicate report blocking across posts/comments/Game Hub, admin report views and filters, non-admin moderation denial, removed chat hidden from other room members, room visibility, report IDs/history, and strike-ledger behavior. ADMIN-only moderation remains the approved initial-pilot model.
- Remaining: provider analytics/cookie/retention inventory, qualified legal review, alert/incident and backup-restore/rollback readiness, final pilot GO/NO-GO. Provider inventory and legal review are shared dependencies with Phases 25–26.
- PR #165 (evidence inventory) and PR #166 (fantasy friend invitations) are merged. The separate invitation-notification interaction has not been explicitly live-accepted; the user's successful league member addition validates the join/member path, not necessarily the notification invitation path.

### Current estimates

- Phase 25: **95%**
- Phase 26: **93%**
- Phase 27: **94%**

Production remains **NO-GO**. No production deployment, migration, data mutation, load test, or rollout is authorized. The initial pilot audience remains capped at 25; staging load results do not establish millions of concurrent users.


## Superseding operator closeout update — 2026-12-20 (post-deletion and provider inspection)

This update supersedes the earlier `test#4` preview-only status and updates provider inventory based on operator confirmation and read-only Vercel inspection.

### Phase 25 — 95%

- Completed: 250-VU 60-minute staging feed soak; mixed workload and socket/Game Hub evidence; sanitized artifacts; documented capacity/stop thresholds; staging API service restart with health continuously healthy, both clients reconnecting/rejoining, and persisted Game Hub history confirmed.
- UptimeRobot sends notifications for the staging API `/health` check.
- Railway dashboard visibility exists, but the staging Railway environment has zero configured monitors and the Railway project has zero configured webhooks. The existing `/health` notification does not cover latency, 5xx rate, resource saturation, DB pressure, socket health, or media deletion backlog.
- Remaining: configure and test alerting beyond `/health`, confirm primary and backup responder delivery/escalation, and sign off. Isolated single-replica failover remains untested and is not claimed.

### Phase 26 — 96%

- Completed: transactional deletion route and automated policy tests; shared fantasy/bracket league ownership-transfer safeguards; media deletion outbox and Worker retry/idempotency/lease-reclaim automated tests; prior staging post/profile image deletion acceptance; populated-account deletion acceptance.
- The operator confirms `test#4` was permanently deleted through the staging website; the account can no longer log in. `test league` remains and ownership was successfully transferred to existing member `test#3`. Both the profile image and authored post image disappeared from the Cloudflare R2 media bucket.
- The deletion preview showed 2 posts, 2 comments, and 2 Game Hub messages; the owned fantasy league and eligible successor were correctly shown. No bracket league was owned by this fixture, so live bracket transfer was not exercised; automated coverage remains.
- Cloudflare `database-backups/` lifecycle rule to delete objects after 30 days is enabled; incomplete multipart uploads are aborted after 7 days. The generic bucket-wide uploaded-object expiry setting is not enabled. The configured prefix-scoped lifecycle rule is the relevant backup retention policy; actual 30-day expiry execution has not yet been observed.
- Cloudflare Worker analytics and error monitoring are enabled for the media Worker and the Worker was redeployed successfully.
- Remaining: live controlled Worker retry/reclaim acceptance, qualified legal/privacy review, and final operator sign-off. Do not repeat deletion or manually delete R2 objects.
- The March Madness bracket page loading issue is explicitly deferred until after deployment for real-world users, per operator direction.

### Phase 27 — 95%

- Completed: live staging acceptance for duplicate report blocking across posts/comments/Game Hub, admin report views/filters, non-admin moderation denial, removed chat hidden from other room members, report IDs/history, room visibility, and strike-ledger behavior. ADMIN-only moderation remains the approved initial-pilot model.
- Vercel project inspection: Web Analytics is disabled (`webAnalytics.enabledAt` is empty). The staging frontend dependency manifest does not include `@vercel/analytics` or `@vercel/speed-insights`. The available Vercel project API does not expose Speed Insights enabled state, so it remains unverified.
- Static repository searches did not find Google Analytics/gtag, Meta Pixel, or cookie-consent implementation references. This is not a complete browser/runtime audit of cookies, third-party embeds, scripts, or data retention.
- Remaining: browser/runtime cookie and third-party script audit; confirm Speed Insights status in the Vercel dashboard; qualified legal/privacy review; complete operational alerting and incident/backup-restore/rollback sign-off; final pilot GO/NO-GO.
- PR #165 and PR #166 are merged. The March Madness loading issue remains deferred by operator request.

### Current estimates

- Phase 25: **95%**
- Phase 26: **96%**
- Phase 27: **95%**

Production remains **NO-GO**. No production deployment, migration, data mutation, load test, or rollout is authorized. The approved initial pilot audience remains capped at 25. The 250-VU staging feed and 250 passive-socket results are not a maximum concurrency guarantee and do not establish readiness for millions of concurrent users.
