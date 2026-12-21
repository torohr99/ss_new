# Phase 25–27 continuation and operator test plan

Updated after staging cleanup on 2026-12-19.

## Phase 25 — cleanup and matched diagnostics comparison

### Active Game Hub fixture cleanup

The operator ran the guarded staging-only deletion after preflight returned exactly ten rows (IDs 39–48), all from userId 8, for game 401910158 / NBA. The delete statement returned no rows in the SQL client display, and the subsequent exact-marker verification returned `remaining_test_messages = 0`. Treat the fixture cleanup as complete. No other GameMessage rows were targeted.

### Matched feed diagnostics comparison

A feed-only GitHub Actions workflow is provided at `.github/workflows/phase25-staging-feed-diagnostics.yml`. It deliberately runs only the 250-VU feed workload, not sockets or chat writes, and uses the same 25-account pool, 5-minute ramp, 10-minute hold, staging API/frontend, and k6 script for both conditions.

Important controls:
- The operator must change `FEED_DIAGNOSTICS_SAMPLE_EVERY` through the Railway staging UI; the assistant must not read or change Railway variables.
- Run condition A with the setting at `0` (or unset), wait for the staging API redeploy to finish and verify the staging health endpoint.
- Dispatch the workflow with `diagnostics-disabled` and confirm=true.
- Run condition B with the setting at `500`, wait for the API redeploy to finish and verify health.
- Dispatch the workflow with `diagnostics-sampled-500` and confirm=true.
- Keep all other API settings unchanged. Do not run either condition while another staging load test is active.
- Compare request count, throughput, p50/p95/p99, failures/checks, API replica CPU/RAM, database/Redis/Worker metrics, runner CPU/RSS/FDs, feed diagnostic log count, and slow-query/log volume. Capture the two run IDs and UTC windows.
- Restore `FEED_DIAGNOSTICS_SAMPLE_EVERY` to `0` or remove it after the comparison, redeploy, and verify health. Do not leave focused sampling enabled by default.
- A run label is operator-supplied metadata, not proof of the live setting. The operator must ensure the setting matches the selected label.

The workflow is guarded by the staging GitHub Environment and existing load-test secrets. It does not create accounts, send chat messages, or touch production.

### Remaining Phase 25 gates

1. Matched diagnostics A/B comparison above.
2. Longer staging soak (suggested 60 minutes) with the same bounded read-only workload and no deploys during the hold.
3. Controlled restart/recovery test with explicit operator coverage and a stop condition; verify health, socket reconnect/rejoin and persisted chat history without adding unnecessary test messages.
4. Reconcile the k6 JSON threshold metadata with the k6 console threshold result from run 50524109879.
5. Publish the conservative capacity envelope and warning/stop thresholds, with explicit workload limitations. No million-concurrent-user claim.

## Phase 26 — account deletion and media lifecycle

Already verified in staging:
- Outbox migration applied and schema up to date.
- Worker successfully processed two media deletion jobs after staging Worker configuration was corrected.
- Operator confirmed both the profile image and authored post image were actually removed from Cloudflare R2.
- Retry unit coverage confirms a failed Worker response preserves the job, increments attempts, clears its lease, schedules bounded backoff, and stores a safe error code.
- Account-deletion policy requires ownership transfer to an existing member; shared fantasy/bracket leagues are preserved.

Remaining:
1. Added deterministic automated tests for repeated authorized media DELETE requests (the second delete remains successful when the object is already absent) and reclaiming an expired PROCESSING lease. These are unit tests; the staging worker/R2 path remains verified by the operator's successful two-job run.
2. Add populated-account integration coverage for posts/comments/reactions/notifications/friendships and league ownership edge cases, using disposable staging fixtures only.
3. Run a controlled staging retry test only after an approved reversible way to induce a Worker 503 is agreed; do not break the live Worker or change production.
4. Verify backup retention/expiry in provider settings and document restore evidence.
5. Qualified legal review of privacy, deletion, and retention disclosures.

No account deletion or media-object deletion is authorized by this plan.

## Phase 27 — moderation and pilot readiness

Pilot decision: ADMIN-only moderation remains the launch model. Do not add a MODERATOR role before pilot.

Automated route-test coverage already present in `SportSmack/backend/tests/moderationReportRoutes.js` (15 test cases): user and Game Hub reports; target previews; duplicate-report rejection including concurrent submissions; re-report after resolution; independent reporters; newest-first bounded queue and total count; invalid/self/nonexistent targets; one yellow card for multiple reports of the same removed chat message; red card and game-chat ban on a second distinct removed message; history filtering, cursor pagination, invalid filters/cursors, and empty history. This is substantial automated coverage, but it does not replace the remaining live staging acceptance matrix or operator verification of ADMIN/USER access.

Completed operator-accepted behavior:
- Room messages visible to all room members.
- Duplicate reports blocked; report IDs visible.
- Admin chat deletion works.
- Strike ledger migration applied.
- Resolved-report history filters work.
- Non-admin moderation endpoint returns 403.

Remaining:
1. Complete the staging acceptance matrix for post, comment, and chat reports; duplicate submission; pending/resolved/rejected states; history filters; empty history; pagination; and role enforcement.
2. Audit analytics/cookies and retention across Vercel, Cloudflare, and other provider dashboards.
3. Complete operator incident response, moderation escalation, backup restore, and rollback runbooks; perform a rollback/recovery exercise.
4. Obtain qualified legal review.
5. Final pilot GO/NO-GO review, with audience cap, operator coverage, budget, monitoring, rollback and acceptance evidence recorded.

## Production guardrail

Production remains NO-GO. No production deployment, migration, load test, data mutation, or rollout is authorized by this document.


## Evidence update — diagnostics-disabled run 50528041276

The operator completed GitHub Actions run [50528041276](https://github.com/torohr99/ss_new/actions/runs/50528041276) on the staging branch with the `diagnostics-disabled` label after setting `FEED_DIAGNOSTICS_SAMPLE_EVERY=0` and redeploying the staging API.

- Workflow: success; one matched feed-only job completed. Test used 250 VUs, 5-minute ramp, 10-minute hold, 25 existing load-test accounts, staging endpoints only.
- k6 console: 91,585 requests, 95.13 requests/sec, 45,780 iterations, 228,950 checks passed, zero failed checks, zero HTTP request failures; p50 91.08 ms, p90 100.19 ms, p95 105.24 ms, p99 161.9 ms, max 1.398 s. All three console thresholds passed.
- Railway HTTP edge records for the run window (19:05–19:30 UTC): 91,587 requests, zero 5xx (0%), p95 total edge duration 23.20 ms. The small request-count difference from k6 is expected because the two systems count at different layers/windows.
- Railway sampled per-replica peaks over the same window: API replica CPU 0.797 and 0.542 cores; API memory 114.7 and 166.8 MiB. PostgreSQL CPU 0.211 cores / memory 155.1 MiB; Redis CPU 0.0035 cores / memory 13.9 MiB; Worker CPU 0.0071 cores / memory 116.7 MiB. These are sampled infrastructure metrics, not instantaneous maxima between samples.
- Generator artifact includes runner CPU/RSS/file-descriptor telemetry and the full k6 JSON metrics export; artifact ID 17326790513, retained until 2027-01-18.

**Export discrepancy:** the k6 console log reports `http_req_failed` = 0.00% and all thresholds passing, but `k6-summary.json` records `http_req_failed` with `passes: 0`, `fails: 91585`, and threshold `rate<0.01: false`; it similarly marks the duration thresholds false even though the console reports p95 105.24 ms and p99 161.9 ms with both thresholds passing. Therefore the run is a successful console-observed workload, but JSON threshold fields must not be used for pass/fail until the discrepancy is reproduced and explained. Keep this issue open for both run 50528041276 and earlier run 50524109879.

**Next operator step:** run the matched `diagnostics-sampled-500` condition only after setting the staging API variable to 500, waiting for redeploy, and verifying health. Keep all other settings unchanged. After the second run, restore the setting to 0 or remove it, redeploy, and verify health.


## Evidence update — matched diagnostics-sampled-500 run 50530501612

The operator completed the matched 250-VU staging feed workload with sampling set to 500, then restored the Railway staging API setting to unset/disabled and successfully redeployed. The workflow run succeeded; artifact 17327740896 was retained through 2027-01-18.

- Test window: 2026-12-19 19:34:35–19:50:54 UTC; 5-minute ramp, 10-minute hold, 25 existing load-test accounts, staging only.
- k6 console: 91,495 requests, 95.01 requests/sec, 45,735 iterations, 228,725 checks passed, zero failed checks, zero HTTP request failures; p50 92.85 ms, p90 102.50 ms, p95 108.61 ms, p99 164.05 ms, max 1.17 s. All console thresholds passed.
- Matched diagnostics-disabled run 50528041276: 91,585 requests, 95.13 requests/sec, p95 105.24 ms, p99 161.9 ms. The sampled condition changed throughput by about -0.13%, p95 by +3.2%, and p99 by +1.3%; this is not a material performance regression at this workload.
- k6 runner telemetry sampled condition: host CPU average 2.38% (p95 4.27%, max 10.53%); k6 CPU average 9.04% of one core (p95 15.99%, max 24.99%); RSS average 179.2 MiB (p95 210.6 MiB, max 218.2 MiB); open FDs average 212 (p95/max 258). Disabled condition was materially similar: host CPU avg 2.32%, k6 CPU avg 8.68%, RSS avg 179.1 MiB, FDs avg 212.
- Railway edge recorded 91,496 requests in the aligned 18-minute query window and zero 5xx. Current API replicas peaked at approximately 0.78 and 0.75 CPU cores; memory peaked at approximately 123 and 131 MiB. One brief old-deployment sample appears during rollout at the start of the window and is excluded from the current-replica peak comparison.
- The k6 console again reported all thresholds passing while the native k6 2.2.0 summary export marked threshold booleans false and inverted its passes/fails metadata for http_req_failed. The observed value was still 0. This is an export-metadata defect/inconsistency, not an observed HTTP failure. The workflow is being hardened to record console threshold evaluation separately, request p99 in the summary, and remove the misleading native threshold counters before publishing the sanitized summary.
- Phase 25 matched A/B comparison is complete. Remaining: 60-minute soak, controlled restart/recovery, publish capacity envelope and alert/stop thresholds, and validate the updated sanitized workflow once merged.

**Artifact hygiene follow-up:** the original workflow's summary export included k6 setup_data, which contained load-test authentication material. The raw per-request metrics and console log did not contain those values. The workflow is being updated to strip setup_data before artifact upload and retain only sanitized summary data. The existing run artifact 17327740896 should be deleted from the GitHub Actions run after the sanitized workflow change is merged; rotate the GitHub Environment secret SPORTSMACK_LOAD_TEST_SECRET after deleting it. Do not post or copy any artifact contents into issues or comments.


## Status correction after PR #182

PR #182 merged to staging as commit 46e0c91eff5cfdda0a11095c9ddffe6d2ac9d48d. The Phase 25 diagnostics workflow now strips k6 setup_data before artifact upload, records console threshold results separately, and requests p99 in the summary. The matched 10-minute A/B comparison is complete (runs 50528041276 and 50530501612).

A guarded 60-minute soak profile is being added to the same workflow. Select `hold_duration=60m`, `condition=diagnostics-disabled`, and `confirmation=true` after the operator confirms the staging API is healthy and the sampling variable is unset/disabled. The workflow has a 90-minute job timeout and retains the staging-only URLs, 250-VU cap, 25 existing load-test accounts, concurrency lock, and sanitized artifact handling.

Remaining Phase 25 gates: 60-minute soak, supervised restart/recovery, and publish the conservative capacity envelope and stop thresholds. The A/B result supports enabling 1-in-500 sampling only if operationally useful, but does not establish capacity beyond the tested 250-VU feed workload.


## Evidence update — sanitized 60-minute staging soak run 50533633622

The operator completed the guarded 60-minute `diagnostics-disabled` staging-only feed soak after PR #183 was merged and the staging API redeployed. GitHub Actions run [50533633622](https://github.com/torohr99/ss_new/actions/runs/50533633622) succeeded on staging commit `695804d4353b67e839af5f8aab4f061329a1c923`. Artifact ID 17331215492 is retained until 2027-01-18.

- Workload: 250 VUs, 5-minute ramp, 60-minute hold, 25 existing load-test accounts, staging API/frontend only. Full workflow duration about 66 minutes including ramp-down.
- k6: 456,729 requests (115.30 req/s), 228,352 iterations, 1,141,810 checks passed and zero failed, zero HTTP failures.
- Latency: average 61.53 ms, median 59.02 ms, p90 68.78 ms, p95 74.06 ms, p99 100.60 ms, maximum 1.516 s. Console thresholds passed: p95 <2,000 ms, p99 <5,000 ms, failure rate <1%.
- Sanitized `k6-summary.json` reports `http_req_failed.value=0`, zero check failures, and the same observed latency percentiles. Separate `k6-threshold-verification.json` records all three console thresholds as passing. This resolves the earlier ambiguity for this run; the separate verification artifact is the authoritative record of threshold evaluation.
- Runner telemetry (3,960 one-second samples): host CPU average 2.44%, max 12.56%; k6 CPU average 9.88% of one core, max 21.99%; k6 RSS average 249.0 MiB, max 356.2 MiB; open file descriptors average 246.8, max 258.
- Railway aligned metrics (2026-12-19 20:05–21:15 UTC): zero API HTTP 5xx; API replica CPU peaks approximately 0.98 and 0.46 cores, memory peaks approximately 153 and 161 MiB; PostgreSQL CPU peak approximately 0.24 cores and memory approximately 153 MiB; Redis CPU peak approximately 0.0036 cores; Worker CPU peak approximately 0.0067 cores. These are sampled infrastructure metrics and not instantaneous maxima between samples.
- The run supports a stable 250-VU feed-only workload for a 60-minute hold on the current staging configuration. It does not establish a maximum capacity limit, all-feature concurrency, or million-user readiness.

### Artifact-size optimization

The soak artifact contained a 2.55-GB uncompressed per-request k6 JSON stream, while the summary, console log, threshold verification, and runner telemetry already provide the data required for this phase's analysis. A follow-up workflow change removes the redundant raw per-request stream from future artifacts, substantially reducing artifact size and retention overhead. It does not change the test workload or pass/fail thresholds.

### Remaining Phase 25 gates

1. Supervised controlled restart/recovery exercise, including API health, socket reconnect/rejoin, and persisted Game Hub history.
2. Publish conservative tested workload envelope and explicit alert/stop thresholds.
3. Retain explicit limitations: 250-VU feed-only test is not an all-feature capacity or million-concurrent-user claim.


## Evidence update — controlled API restart and closeout status (2026-12-20)

### Phase 25

The operator confirmed the controlled restart of the staging API service completed successfully:
- The staging API health endpoint remained healthy throughout the restart.
- Both existing Game Hub clients reconnected.
- Both clients rejoined the Utah Jazz room.
- The original pre-restart message remained visible after rejoining.
- A new message could be sent and delivered to both clients.

This closes the controlled service-restart/recovery gate. It is a service-wide restart, not a single-replica restart or proof of isolated replica failover. The conservative workload envelope and proposed warning/stop thresholds are documented in `docs/phase25-capacity-envelope-20261220.md`. Remaining closeout: incorporate those thresholds into the operator monitoring/incident runbook, confirm alert delivery/escalation, and obtain final operator sign-off.

### Phase 26

The operator authorized the existing disposable staging account `test#4` as the permanent deletion target after it is populated with test data. Do not delete any other account. The assistant added route-level regression tests covering:
- deletion of a populated account's authored posts, comments, likes/reactions, Game Hub messages, friendships, notifications, badges, and related records;
- profile and authored-post media being queued in the same transaction;
- transfer of fantasy and bracket league ownership to existing members before account deletion;
- refusal to delete when the selected fantasy successor is no longer a member;
- exact-username confirmation and password reauthentication.

These tests complement the existing policy unit tests; they are not a substitute for the authorized live staging deletion using `test#4`. The remaining live test requires the operator to create/confirm the disposable fixture data and complete any login/password step without sharing credentials in chat. Do not read or change Railway secrets. After deletion, verify the account cannot authenticate, the successor owns each shared league, authored content and relationships are removed, and the profile/post images are removed by the outbox Worker.

Still outstanding: controlled Worker retry evidence using a reversible fault-injection method; backup retention/expiry evidence; qualified legal review. Do not deliberately break the live Worker or manually delete R2 objects.

### Phase 27

The operator reconfirmed that:
- duplicate post, comment, and Game Hub reports are blocked;
- admin report views and filters behave as expected;
- non-admin accounts cannot access admin moderation;
- removed Game Hub messages are hidden from other room members.

Together with the previously accepted report IDs, moderation history, strike ledger, and all-room-member chat visibility, this closes the live staging moderation acceptance matrix for the currently implemented ADMIN-only pilot role. A separate MODERATOR role remains deferred.

Still outstanding: browser/runtime verification of cookies and third-party scripts; qualified legal/privacy review; operator incident-response and moderation escalation sign-off; confirmation of the backup/restore and rollback runbooks (the earlier encrypted backup restore validation is already complete); any additional supervised rollback exercise the operator decides is necessary; final pilot GO/NO-GO. Production remains NO-GO until those gates and explicit operator approval are complete.

A static staging-source review found no analytics/tracking SDKs in the frontend dependency manifest, no third-party script injection in the root layout, and no matches for common Google Analytics, Meta Pixel, Google Tag Manager, Hotjar, Clarity, Mixpanel, PostHog, Segment, or Vercel Analytics/Speed Insights references in the repository code search. This is static evidence only; it does not inspect browser network requests, runtime cookies, or scripts loaded by remote providers.


## Operator decisions and closeout update — 2026-12-20

### Phase 25 — monitoring decision
The operator confirmed that UptimeRobot Free does not include slow-response alerts and successfully added a separate monitor for the staging API status endpoint. Continue using UptimeRobot Free for endpoint availability and notifications. No paid plan is approved. No automatic Railway CPU, memory, database, Redis, Worker, or queue-backlog alert pipeline is configured. The documented manual dashboard check in `docs/phase25-capacity-envelope-20261220.md` is the interim control; it must be accepted and staffed by the operator before pilot GO. Alert delivery and escalation still require operator confirmation.

### Phase 26 — controlled retry/recovery harness
A new local integration harness uses a synthetic in-memory outbox record and the configured HTTPS media Worker endpoint. It deliberately sends one invalidly signed DELETE authorization, expects HTTP 401 before R2 access, verifies the local synthetic job remains pending, then retries with the locally supplied correct signing secret against a randomly generated object key that was confirmed absent before the test. The Worker treats deletion of that absent key idempotently; the test verifies it remains absent afterward. It does not connect to PostgreSQL, create a real outbox row, create or delete an R2 object, read Railway variables, or print credentials. The operator must run it locally only after copying the Worker URL and signing secret from the staging Railway environment into the local PowerShell session; never paste either value into chat. This proves the Worker authentication-failure/recovery behavior and queue retry logic against a synthetic local outbox, but not a live staging PostgreSQL outbox row. If the configured Worker URL is shared with production, the test still sends only a rejected authorization and an idempotent DELETE for a preflight-confirmed absent random key; do not proceed if preflight does not return 404.

The existing automated tests cover HTTP 503 retry scheduling, bounded backoff, expired PROCESSING lease reclaim, and successful idempotent deletion. The operator's successful real account deletion already verified two actual staging-owned media objects were deleted. Backup lifecycle configuration is active (30-day database-backups prefix rule and 7-day incomplete multipart abort); no 30-day expiry event has elapsed/been observed. Qualified legal/privacy review and final operator sign-off remain outstanding.

### Phase 27 — initial-pilot tracking decision
The operator confirmed that the initial pilot will not use third-party advertising, analytics, or tracking services; those are deferred until the product is popular and monetarily successful. The Privacy Policy now states this commitment and distinguishes essential first-party storage and infrastructure processing. The initial moderation role remains ADMIN-only. Browser/runtime verification that no third-party tracking scripts or cookies are loaded, qualified legal/privacy review, and operator incident/escalation sign-off remain required; a policy statement alone is not proof of runtime behavior.


## Operator verification update — 2026-12-21

### Phase 25
The operator confirmed the staging API `/api/status` UptimeRobot monitor is Up, an alert contact is assigned, and notifications arrive as expected. UptimeRobot Free does not include slow-response alerts. Automatic Railway CPU/memory/database/Redis/Worker/backlog alerting remains unavailable; the manual dashboard check is the documented compensating control. Technical monitor and notification acceptance is complete, subject to operator staffing and escalation sign-off.

### Phase 26
The operator ran `SportSmack/backend/scripts/phase26WorkerRetryAcceptance.js` against `sportsmack-media-staging.sportsmack.workers.dev`. The intentional invalid-signature attempt returned HTTP 401, retained the synthetic in-memory job, and scheduled retry (30-second delay); the authorized retry then succeeded against the preflight-confirmed absent random object key. Final output was `result: PASS`, with `r2ObjectCreated: false`, `r2ObjectDeleted: false`, and `stagingDatabaseTouched: false`. This closes the controlled synthetic retry/recovery acceptance. It does not prove a live PostgreSQL outbox row's retry lifecycle; automated tests cover database retry/reclaim behavior. The prior real account deletion already demonstrated normal media deletion on staging.

### Phase 27
The operator inspected JavaScript network requests on the staging preview. The listed files were same-origin Next.js application chunks and a `feedback.js` script; no third-party advertising/analytics/tracking vendor was identified from the supplied names. The inspected cookies were `_vercel_jwt` on the staging preview domain and `vercel-feature-flags` / `_vcid` on `vercel.live`, associated with Vercel preview/login infrastructure. No cookie values were shared. This is evidence from the staging preview only; it does not certify production runtime behavior or all network requests. No third-party advertising, analytics, or tracking is planned for the initial pilot. Qualified legal/privacy review and final operator sign-off remain outstanding.

### Fantasy league visibility investigation — pending operator evidence
The current backend `GET /api/fantasy/leagues` query returns every league where the authenticated user is owner or has a FantasyTeam membership. It does not filter by season or status. Therefore, a season rollover or a league status such as FINISHED should not by itself hide the leagues. The test-bot endpoint creates one fixed-name league (`Test League with Bots`) per current season and returns the existing one if found; this source does not explain two missing league records. No code path or recent Phase 25–27 change identified so far provides evidence that these two leagues were deleted. Do not recreate or restore league rows until the environment and database/API response are verified; a duplicate recreation could destroy the original diagnostic evidence.


## Final closeout correction — 2026-12-21

This section supersedes earlier "Remaining" lists above where they describe work subsequently completed. The historical evidence is retained; do not treat the older checklists as current.

### Phase 25 — technical staging evidence complete; operator coverage remains

Completed after the earlier checklist was written:
- Matched diagnostics-disabled and sampled-500 250-VU runs completed; the staging sampling setting was restored to disabled/unset and the API redeployed healthy.
- The sanitized 250-VU, 60-minute feed-only soak completed successfully (run 50533633622); threshold verification is recorded separately from the k6 summary.
- The controlled staging API service restart/recovery test passed: health remained available, both Game Hub clients reconnected/rejoined, and persisted history remained visible. This was not a single-replica failover test.
- The conservative tested workload envelope and warn/stop thresholds are documented in `docs/phase25-capacity-envelope-20261220.md` and the operations runbook.
- UptimeRobot staging `/api/status` is Up; the operator confirmed the alert contact is assigned and notifications arrive.

Remaining Phase 25 gate: the operator must explicitly name the primary and backup responders, confirm that the 15-minute manual Railway dashboard review can be staffed throughout every pilot window, and confirm the escalation/stop authority. UptimeRobot Free does not provide slow-response alerts, and no automated Railway resource/database/Redis/Worker/backlog alerting is configured. Do not describe the manual review as automated monitoring. Do not expand beyond the approved 25-person cap on this evidence alone.

### Phase 26 — staging acceptance complete; legal review remains

Completed after the earlier checklist was written:
- Populated staging account deletion was exercised with `test#4`; login was no longer possible afterward, shared fantasy league ownership transferred to existing member `test#3`, and the profile and authored-post media were confirmed removed from staging R2.
- The 30-day lifecycle rule scoped to `database-backups/` and 7-day incomplete multipart-upload abort rule were confirmed enabled. Actual 30-day expiry has not yet been observed.
- Automated coverage includes populated account cleanup, ownership-transfer guards, idempotent media DELETE, retry/backoff, and expired-lease reclaim.
- The controlled synthetic Worker retry/recovery harness passed on the staging Worker. It used an in-memory queue and a preflight-confirmed absent key; it did not touch PostgreSQL or create/delete an R2 object. This is not a live PostgreSQL outbox retry demonstration.

Remaining Phase 26 gate: qualified legal/privacy review of deletion, media, backup-retention and account/league-preservation disclosures, followed by operator sign-off. No additional live deletion or R2 mutation test is needed for the accepted scope.

### Phase 27 — staging moderation acceptance complete; production runtime/legal review remain

Completed after the earlier checklist was written:
- The live staging ADMIN/USER moderation acceptance matrix passed, including duplicate-report prevention, report history/filters, access denial for non-admin users, and removal visibility in Game Hub.
- Static source and staging-preview browser checks found no identified third-party advertising/analytics/tracking vendor in the supplied request list. Preview cookies observed were associated with Vercel preview/login infrastructure. This is limited staging-preview evidence, not production runtime certification.
- The initial pilot remains ADMIN-only for moderation, with no third-party advertising, analytics or tracking planned.

Remaining Phase 27 gates: qualified legal/privacy review; a production-domain read-only browser/runtime audit before any pilot opens (only after production deployment is separately authorized); and operator incident/moderation escalation sign-off. Do not infer that production is free of third-party scripts/cookies from staging-only inspection.

### Fantasy league diagnostic correction

The earlier pending diagnostic for two allegedly missing leagues is closed as a false alarm: the operator confirmed those leagues are present in production and were only absent from staging. No league rows were recreated, restored, changed, or deleted. No further investigation or data mutation is required.

### Current release boundary

Phases 25–27 have completed their currently approved staging technical tests. They are not a production GO decision. Production deployment, production migration, production load testing, production data mutation, and opening the pilot remain unauthorized until the operator completes the named staffing/escalation and legal/privacy gates and separately gives explicit production approval. The March Madness loading issue remains deferred by operator request.


## 2026-12-21 follow-up — responder and production runtime evidence

### Operator coverage
- Primary responder: the project owner confirmed availability during staffed pilot hours.
- Backup responder: not yet confirmed. A potential backup has been identified but has not yet accepted the role or confirmed dashboard/runbook access.
- Therefore the Phase 25 operator-coverage gate remains OPEN. Do not open pilot onboarding until backup coverage and escalation/stop authority are confirmed, or the launch policy is explicitly revised and documented.

### Production browser audit — partial, not certified
- The operator supplied a production Network request list containing hashed Next.js chunks and `feedback.js`, but did not include the Request URL/hostname column. Filenames alone cannot establish whether each script is first-party or third-party.
- The only reported cookie was `smack_auth` on `ssnew-production.up.railway.app`, with Secure and HttpOnly flags shown. Its value was redacted. This is consistent with the first-party SportSmack API authentication cookie.
- This evidence does not establish the absence of all third-party scripts or cookies. The audit remains OPEN until request hostnames and cookie names/domains are recorded for production Home, Fantasy Football, and Game Hub pages. Do not collect cookie values.

### Team sidebar/search incident and staging remediation
- Operator reported missing followed teams in the right sidebar and missing team color/game context in global team search.
- Root cause in the existing code: the followed-team details route dropped a saved team from its response whenever external ESPN team lookup/enrichment failed; generic college teams were resolved as men's college basketball only; global search did not enrich team results with team colors or game context.
- PR #191 merged to staging at `588cfdce574c546c50010b860edb32f4c5fb371f`. CI run 50850019632 passed all backend, frontend, and media-worker jobs; staging smoke run 50850019856 passed.
- Railway staging API deployment `9ded99a0-69d6-46c3-bb2d-09432109e2c0` reached SUCCESS. Vercel staging deployment for the same commit reached READY and is aliased to `ss-new-backendfromr-git-staging-sport-smack.vercel.app`.
- Runtime acceptance is still pending operator browser testing. The change is staging-only; production has not been deployed or modified.
- Expected fallback: a saved team remains visible if ESPN cannot enrich it, but no fabricated color, schedule, league key, game ID, or Game Hub link is returned.

### Remaining gates
1. Phase 25: obtain backup responder acceptance, access confirmation, and explicit escalation/stop authority.
2. Phase 26/27: complete qualified legal/privacy review.
3. Phase 27: finish production request-hostname/cookie-domain audit using read-only browser inspection.
4. Staging team sidebar/search fix: complete authenticated user acceptance tests before considering production deployment.
