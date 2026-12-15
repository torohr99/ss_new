# Phase 27 — moderation and advertising eligibility validation

**Date:** 2026-12-12  
**Environment:** staging only  
**Status:** staging ADMIN authorization verified for trohr; post review, dismissal, post removal (including comments/likes), and comment removal verified; one report-visibility anomaly and user/chat/duplicate-report checks remain open.  
**Production changes:** none.  
**Incremental spending authorization:** $0/month.

## 1. Deployed code and authorization behavior

The moderation implementation is merged to staging at PR #116 commit 5a472d642aa389c36aa847e3ef6dae17d14c7f4d. The contact centralization/UI clarification follows in PR #117 commit 13d3717919e3f88eabda7454d419a6c8be11bed5.

The User model has a string role with default USER. The frontend /admin/moderation page renders the queue only when its authenticated user has role === ADMIN. The backend adminMiddleware independently re-queries the user's database role and requires ADMIN. There is no separate MODERATOR role at present; in the current implementation, ADMIN is the moderator role. The normal seed script seeds teams, not admin accounts. No known moderator usernames are recorded in source/docs.

## 2. Read-only way to identify the signed-in account's role

On the staging frontend, while signed in, open browser Developer Tools → Console and run:

~~~js
fetch('https://sportsmack-api-staging-production.up.railway.app/api/auth/me', { credentials: 'include', cache: 'no-store' })
  .then(async response => ({ status: response.status, body: await response.json() }))
  .then(result => console.log({ status: result.status, username: result.body.username, role: result.body.role }));
~~~

This uses the existing authenticated /api/auth/me endpoint and prints only the HTTP status, username and role. It does not print cookies, JWTs, passwords, email addresses or any Railway variables. A successful response with role: 'ADMIN' is the account required for the moderation test. role: 'USER' means that account is not authorized. If the role appears stale after a role update, sign out and sign back in, then recheck.

For a read-only list of staging admin usernames, the operator may run this query in the staging PostgreSQL data/query interface (not production):

~~~sql
SELECT id, username, role
FROM "User"
WHERE role = 'ADMIN'
ORDER BY id;
~~~

This query returns no credentials or email addresses and makes no changes. Do not share account passwords or session data. The operator ran this query and confirmed it returned no rows. The operator then explicitly authorized promoting username `trohr` with email `tor99runner@gmail.com` in staging only. No production account may be changed. The operator ran the guarded staging-only role update and then confirmed `/api/auth/me` returned HTTP 200, username `trohr`, role `ADMIN`. The operator successfully opened `/admin/moderation`, viewed reported posts, removed a disposable test post, and confirmed the post disappeared from the social feed. The SQL UI reported that the statement returned no rows, but the authenticated API response verifies the effective role.



## 2A. Authorized staging-only role promotion (operator execution required)

The operator has authorized changing only the account whose username is exactly `trohr` and whose email is exactly `tor99runner@gmail.com`, in the staging PostgreSQL database. Because this session has no direct SQL execution tool for the live staging database, the operator must execute this guarded statement in the **staging** database query interface:

~~~sql
DO $block$
DECLARE
  matched_count integer;
BEGIN
  SELECT COUNT(*)
  INTO matched_count
  FROM "User"
  WHERE username = 'trohr'
    AND email = 'tor99runner@gmail.com';

  IF matched_count <> 1 THEN
    RAISE EXCEPTION
      'Expected exactly one matching staging user; found %',
      matched_count;
  END IF;

  UPDATE "User"
  SET role = 'ADMIN'
  WHERE username = 'trohr'
    AND email = 'tor99runner@gmail.com'
    AND role <> 'ADMIN';
END
$block$;

SELECT username, role
FROM "User"
WHERE username = 'trohr'
  AND email = 'tor99runner@gmail.com';
~~~

The block aborts without updating anything unless exactly one row matches both identifiers. It changes only the `role` column on that one staging row. Do not run it against production. After it succeeds, sign out/in on the staging frontend and recheck the authenticated `/api/auth/me` response for `username: "trohr"` and `role: "ADMIN"`. This grants broad ADMIN permissions, not moderation-only permissions; a least-privilege moderator role is future work.

## 3. Manual acceptance test — disposable staging data only

Prerequisites: use the staging Vercel deployment and staging API; sign in as a verified ADMIN account. Do not use production.

1. From a separate disposable staging user, create a clearly marked test post and comment. Use unique text such as PHASE27_MODERATION_TEST_<random suffix>; do not include personal information.
2. Report the test post and comment. If testing user reporting, report only the disposable test user. Optionally submit one Game Hub chat report.
3. As the ADMIN account, open /admin/moderation; confirm the pending queue, reason, details, reporter username and target preview are correct.
4. On one disposable report, select Mark reviewed; verify it leaves the pending queue and its stored status becomes REVIEWED through the UI behavior.
5. On another disposable report, select Dismiss report; verify it leaves the pending queue.
6. On a third disposable content report, select Remove content; verify the content disappears. For a post, verify its comments and likes disappear too. Do not use the remove action on a real account or real user content.
7. Verify any additional pending reports for the same removed target are resolved and no duplicate item remains.
8. Record pass/fail and remove only exact-marker test data if it remains. Confirm exact matched/deleted/remaining counts; never run broad cleanup.

## 4. Current evidence

| Check | Result | Evidence |
|---|---|---|
| PR #116 CI | Passed | Run #49012621335; backend, frontend lint/build, Worker tests |
| PR #116 pre-deploy smoke | Passed, but pre-merge deployment | Run #49012621276; not proof of PR #116 API deployment |
| PR #116 staging deployment | Passed | Operator confirmed staging API SHA 5a472d642aa389c36aa847e3ef6dae17d14c7f4d; /api/status reported API/DB/Redis OK |
| PR #117 CI | Passed | Run #49013827855; backend, frontend lint/build, Worker tests |
| PR #117 post-merge staging smoke | Passed | Run #49013928273 |
| Contact address links | Passed | Operator tested homepage, Privacy Policy and Terms; sent email received |
| Report submission | Attempted | Operator created/reported a post; no admin queue access yet |
| Admin authorization | Passed | `/api/auth/me` returned HTTP 200, username `trohr`, role `ADMIN`; moderation queue opened |
| Report queue and post removal | Passed (partial) | Operator viewed reports, removed a disposable post and confirmed it disappeared from the social feed |
| Mark Reviewed / Dismiss | Passed | Operator confirmed report resolves while content remains visible |
| Post removal dependencies | Passed | Operator confirmed post, comment and like all removed |
| Comment removal | Passed | Operator confirmed parent post remains |
| User/Game Hub report and duplicate-report workflows | Pending manual acceptance | Automated route/queue tests added on invitation branch; staging deploy still required |
| Earlier report missing from queue | Unresolved | Need correlate POST response/report ID/status in same staging environment |
| Default-deny ad allowlist | Not implemented/validated | Required before any AdSense application or ad serving |

## 5. Remaining gates

- Correlate a uniquely marked report POST response and resulting report ID with the same staging API pending queue to resolve the earlier missing-report anomaly.
- Complete manual user-report and Game Hub chat-report checks; verify duplicate pending reports return 409 for the same reporter/target.
- Deploy and run the new automated moderation report/queue tests on staging.
- Audit the role model and future least-privilege policy. If separate moderator and administrator privileges are desired, implement a deliberate role/permission design rather than granting broad ADMIN access casually.
- Implement and test a default-deny page-level ad eligibility allowlist. All UGC, authenticated, admin, authentication and account pages must remain excluded.
- Continue editorial content, provider/retention verification and legal review before any AdSense application.

No production role, user, content, database or advertising setting has been changed. No Railway variable has been inspected.


## 6. Additional operator validation — 2026-12-12

The operator completed the following additional tests on staging using disposable content:

| Test | Result | Observed behavior |
|---|---|---|
| Mark Reviewed | Passed | The report was removed from the pending moderation queue; the underlying post correctly remained visible in the social feed. |
| Dismiss | Passed | The report was dismissed; the underlying post correctly remained visible in the social feed. |
| Remove post with comment and like | Passed | The post, its comment and its like were all removed. |
| Remove comment | Passed | The reported comment was removed while its parent post remained. |

**Unresolved report-visibility anomaly:** The operator reported an earlier test post, then reported a later test post. The later report appeared in the pending moderation queue, but the earlier report did not appear even after Refresh. The operator then successfully marked the later report reviewed. The source implementation currently fetches up to 100 PENDING reports ordered oldest-first and the frontend requests the queue with `cache: 'no-store'`; it does not filter by target preview availability. Therefore, the observed ordering is not explained by the intended queue filter alone. We do not yet know whether the earlier report was actually persisted as PENDING in the same staging environment, was resolved elsewhere, or was created against a different API environment. Do not classify report visibility as fully validated until a new uniquely marked report is observed end-to-end and its report ID/status can be correlated.

### Remaining manual tests

- Report a disposable user and verify the report appears with the correct target preview; do not remove or delete the account.
- Report a disposable Game Hub chat message and verify queue visibility and safe removal.
- Verify duplicate-report behavior: a second pending report by the same reporter for the same target should return the documented conflict response, while a distinct reporter's report should be independently recorded.
- Investigate the missing earlier report with a unique test marker and confirm that the frontend's POST response is successful and that the resulting report is present in the same staging API's pending queue.
- No production moderation actions or data changes.


## 7. Automated report-path coverage added — 2026-12-12

On branch `phase24-invitation-gate`, new backend route tests exercise:
- USER report creation and appearance in the administrator pending queue with the correct target preview.
- GAME_MESSAGE report creation and preview.
- Duplicate pending report rejection for the same reporter/target.
- Independent report creation by a different reporter.
- Self-report rejection and missing-target rejection.

These are mocked route-level integration tests, not proof of the currently deployed staging behavior. They will run in backend CI and must be followed by a staging deployment and live disposable-content check. The original earlier-report anomaly remains unresolved until a report ID from the POST response is correlated with the GET queue.


## 8. Report ID feedback improvement — 2026-12-12

A follow-up branch `phase27-report-id-feedback` updates the social PostCard and Game Hub chat report success messages to display the report ID returned by `POST /api/moderation/report`. This allows an operator to correlate a specific client submission with the ADMIN pending queue and is intended to help resolve the earlier missing-report anomaly. It does not change report creation, queue ordering, or moderation semantics. CI and staging deployment are pending.


## 9. Current Phase 27 gate — 2026-12-12

- PR #123 merged report-ID feedback to staging (merge SHA `514d9c9d0fccc9bb2bb7b24065cbae4353b2c0a8`). This changes the client success message only; it does not change report persistence or moderation queue semantics.
- The staging Vercel frontend has not been confirmed updated. Vercel returned `api-deployments-free-per-day` / retry in one day; no paid upgrade was made or approved. Frontend CI build passed, but the live UI may not yet display the report ID.
- API/DB/Redis staging health is currently good. This does not substitute for the live report workflow test.
- Still required: submit a uniquely marked disposable user report and Game Hub message report; capture the returned report ID; query the same staging API's pending moderation queue; verify the exact report ID, target preview, and PENDING status. Verify same-reporter duplicate returns the documented conflict and a different reporter can create a separate report. Do not delete the disposable user.
- The earlier report-visibility anomaly remains unresolved. No production moderation action, role change, or advertising activation is authorized.


## 2026-12-12 — bounded queue visibility investigation

Source review found that the pending queue used `orderBy: createdAt asc` with `take: 100`. When more than 100 reports are pending, the endpoint returns the 100 oldest and silently omits newer submissions. That is a concrete queue-visibility defect and a plausible explanation for a missing report if the queue exceeded 100 pending rows; it does not prove this was the historical cause. The current patch changes ordering to newest-first, adds a total pending count response header, and marks the response private/no-store. The frontend will show the number returned versus the total and disclose when older reports are outside the bounded view. A regression test seeds 105 pending reports and asserts that the newest 100 are returned.

After this change is deployed, submit a new uniquely marked report, record its report ID from the PostCard confirmation, and compare it to the moderation queue. If the total pending count is at most 100 and the report ID is still absent, capture the POST status/report ID and the GET queue status/replica IDs; investigate persistence/status/environment mismatch rather than assuming a UI refresh issue. The endpoint still has no pagination for older reports; proper cursor pagination remains a follow-up if the queue can exceed 100 in normal operations.


## 10. PR #126 queue fix deployed — 2026-12-12

PR #126 (`b8b0dd994abf62cdc372ed43d3ed945f52dea9de`) passed SportSmack CI and staging smoke workflows and was merged. The staging API deployment succeeded with 2/2 replicas online. The updated Vercel PR preview is Ready at `https://ss-new-backendfromr-git-phase25-runtime-and-3189d9-sport-smack.vercel.app`; verify its authenticated `/api/auth/me` response is `trohr` / `ADMIN` before using it for staging tests. The stable staging frontend alias is not yet independently confirmed updated.

The queue now returns the newest 100 pending reports, exposes the total pending count in `X-Pending-Report-Count`, and sets `Cache-Control: private, no-store`. The frontend displays returned/total counts and warns when older pending reports are outside the 100-row view. CI regression coverage verifies that a 105-report queue returns report IDs 105 through 6 and reports total count 105. This fix makes the old missing-report symptom explainable when more than 100 pending rows existed; it does not prove the historic incident had that condition.

Operator verification remains: create a new uniquely marked disposable report, record the report ID, compare it with the same staging API queue, test user and Game Hub chat reports, and verify same-reporter duplicate response 409. If the pending total is <=100 but the report ID is missing, continue investigating report persistence/status/environment rather than queue truncation.


## 11. 2026-12-13 — updated staging acceptance status

- PR #126 is deployed to staging at commit `b8b0dd994abf62cdc372ed43d3ed945f52dea9de`. The moderation queue returns the newest 100 pending reports, exposes total pending count in `X-Pending-Report-Count`, and marks responses private/no-store. The Vercel preview remains the recommended manual test surface.
- PR #128 merged as `48884bb6f840bc70ba22bbb0a5ae506b3be7cbd3`. It permits Vercel branch-preview origins only on the exact staging Railway project and keeps production preview origins denied. All four GitHub CI/staging-smoke checks passed; the separate Vercel preview deployment was rate-limited by the free daily deployment cap. No Railway variables were changed.
- The staging API is being redeployed with PR #128 and PR #129 together. The API deployment must reach SUCCESS before relying on the new preview-origin behavior or Resend diagnostics.
- PR #129 merged as `0885dcae174437d504af3b2275b39e491cbcfe04`; its five checks passed. It adds safe Resend HTTP status/provider-code diagnostics only.
- The operator's staging `/api/auth/me` check returned `trohr` / `ADMIN`. Existing post/comment moderation actions previously passed. The remaining live checks are a uniquely marked post report with report-ID correlation, user report, Game Hub chat report, and same-reporter duplicate report returning 409 (plus an independent reporter check if practical).
- The original historical missing-report incident remains unproven. If a new report ID is absent while the queue total is 100 or less, investigate report persistence/status/environment rather than assuming truncation.
- No ad scripts, publisher IDs, ads.txt, CMP or live ads have been activated. The page allowlist remains empty/default-deny. Advertising remains a NO-GO pending full policy, consent, route and legal review.


## 12. PR #131 deployment and next email test — 2026-12-13

PR #128's staging-only CORS policy and PR #129's first Resend diagnostics are deployed. PR #131 then merged as `96d508514dc0074bbc7dbd3953abb31ebf9f72bb` and staging API deployment `6faecd9a-e585-4e7e-acc8-2cd5018a6e20` reached SUCCESS. Both API processes started and connected to Redis. PR #131 logs an outbound request-start marker and either the HTTP response status or a bounded transport error code. It also preserves the invitation for retry after an email failure. The remaining email acceptance test is one registration attempt from the preview, followed by inspection of Railway logs and Resend dashboard. Do not retry until the result is classified.

The last collector run confirmed authenticated access from the preview origin and two-replica reachability, but only three requests were sampled. It is not a load or latency acceptance test.


## 2026-12-14 — moderation and ads acceptance status

- Staging account `trohr` has verified `ADMIN` access. The application has no separate `MODERATOR` role; moderation access is ADMIN-only. This is functional for the pilot's single operator but is not least-privilege moderator access.
- Operator manually verified Mark Reviewed (content remains visible), Dismiss (content remains visible), remove post (post plus comments/likes removed), and remove comment (parent post remains). These actions passed their intended semantics.
- PR #123's report-ID success feedback is merged. PR #126's newest-first 100-report queue, `X-Pending-Report-Count`, private/no-store response, and frontend returned/total display are deployed with regression coverage for 105 pending reports.
- Still unverified live on staging: uniquely marked post report with response ID correlated to the same API's pending queue; USER report; GAME_MESSAGE/Game Hub chat report; same-reporter duplicate returning HTTP 409; and independent second-reporter behavior. The historic missing-report incident remains unexplained. Do not infer live acceptance from mocked route tests.
- The live tests require an authenticated second actor and disposable content. No real user content should be removed. The invitation/email restriction currently prevents reliably creating a second verified disposable actor; do not use the operator's account as a target or bypass verification.
- Advertising remains disabled. The page eligibility allowlist is empty/default-deny; no AdSense script, publisher ID, ads.txt, CMP or live ad slots exist. UGC, profile, chat, fantasy, login/account and admin pages remain ineligible. AdSense application/serving is NO-GO pending policy/legal/consent review and completed moderation acceptance.

**Phase 27 status estimate (2026-12-14): 60% complete.** Core moderation actions, admin authorization, report feedback, bounded queue visibility and automated regression tests exist. Live report-path acceptance, missing-report investigation, least-privilege moderator design, moderation retention/escalation policy and full privacy/advertising/consent/legal review remain open.



## 2026-12-14 — email prerequisite update

PR #140 adds Mailjet HTTPS sending for staging signup verification and is merged to `staging` as `45802de01497e7f07743bbb121916dcbbfd7051d`. The operator has a Mailjet account with a verified sender address, but staging credentials have not yet been configured and delivery to two distinct disposable recipients has not been confirmed. The live report acceptance matrix therefore remains blocked; do not use real accounts as substitutes or bypass verification.

No new live post/user/Game Hub report correlation, duplicate-report, independent-reporter, or historical missing-report investigation result is claimed by this update. Existing automated route tests cover USER and GAME_MESSAGE reports, duplicate same-reporter HTTP 409, independent reporter behavior, and queue ordering/count; they remain test-suite evidence, not deployed live acceptance. **Phase 27 remains 60% complete.** Ads remain disabled and default-deny.


## 2026-12-15 — report acceptance and shared Game Hub visibility

- PR #149 merged to staging as `614972b98bec4dc3d4b6aff51945ae2436a1b8eb`. SportSmack CI, staging smoke, and Vercel deployment checks all completed successfully.
- The operator confirmed the staging report/moderation acceptance checklist passed, including reporter/moderator report-ID correlation, duplicate-report rejection, report-type checks, and moderation action checks. The reporter confirmation for the existing test case displayed `Report #9`.
- This closes the current live report-ID and moderation regression gate. It does not close the separate policy/legal/consent review, moderator least-privilege design, or retention/escalation-policy work. Advertising remains disabled and default-deny.
- Game Hub source review found no friendship-based filtering in either persisted history retrieval or Socket.IO room broadcasts. Authenticated users can join and read the room; following a participating team is a separate posting-eligibility rule, and post-game read-only rules remain in force.
- A regression test is being added to prove that an authenticated non-follower can join a pregame room and receive persisted messages authored by multiple unrelated users. This is a source-level regression guard, not a substitute for the operator's live two-account visibility check if the symptom persists.
