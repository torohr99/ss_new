# Phase 26 media deletion outbox — 2026-12-19

## Scope and safety
Staging-first implementation. No user account or R2 object is deleted by the code change itself. Production is not included. The media cleanup path uses the existing Cloudflare Worker endpoint and existing media signing configuration; no new provider, bucket, credential, or spend is introduced.

## Implementation
- Account deletion captures the deleting user's profile image and images attached to their authored posts before deleting those rows.
- Only URLs whose origin exactly matches the configured `MEDIA_WORKER_URL`, with no query/fragment, and whose key matches `<userId>/<uuid>.(jpg|png|webp)` are eligible. Third-party image URLs and another account's keys are ignored.
- Eligible keys are inserted into `MediaDeletionJob` within the same PostgreSQL transaction as account deletion. The outbox deliberately has no foreign key to User so the job survives account removal.
- The single authoritative Railway background worker polls the outbox every 60 seconds, claims jobs with a two-minute lease, and signs a short-lived per-object delete authorization.
- The Worker removes the R2 object and invalidates its avatar/thumbnail/post cache variants. Successful jobs are deleted from the outbox so completed owner IDs and object keys are not retained.
- Failures are retried with bounded exponential backoff, capped at 24 hours. Logs expose counts and bounded error categories only, not object keys, signed tokens, or account details.

## Tests added
- Strict owner namespace and Worker-origin URL extraction.
- Reject third-party origins, query strings, fragments, invalid extensions, and mismatched account IDs.
- Signed delete token contents and owner/key binding.
- Exponential retry schedule and maximum delay.
- Successful Worker deletion removes the completed job.
- HTTP 503 keeps the job and schedules a retry with a safe error code.
- CI's existing PostgreSQL migration stage applies the additive outbox migration and generates Prisma Client.

## Deployment gate
PR #168 was merged to `staging` as `889aedd58349e2feb7cfcd500169559ffe333f2e`. The staging API deployment `af98ab5d-3063-423d-b7cf-0fecf3c8ad19` and Worker deployment `7730987f-18e2-4d56-bac4-52d528750721` reached SUCCESS. The operator then applied migration `zzzz_20261219180000_add_media_deletion_outbox` to the live staging database and verified that Prisma reports 13 migrations and `Database schema is up to date!`. Railway currently reports API 2/2 online, Worker 1/1 online, PostgreSQL and Redis online, with no active warnings/criticals or pending work. Staging smoke run [50515911624](https://github.com/torohr99/ss_new/actions/runs/50515911624) passed. The migration/deployment gate is therefore cleared; do not repeat the migration.

## Operator acceptance still required
1. On staging, upload a disposable profile image and disposable post image to an approved disposable account.
2. Confirm the exact account owns the objects by checking only its image URLs/keys in the application UI or approved staging records; do not share signed URLs.
3. Initiate deletion with the normal password/username confirmation and transfer any owned league as required.
4. Verify the account cannot authenticate, shared league ownership is preserved/transferred, and both owned media objects disappear from the Worker origin after the background queue runs.
5. If a media object remains, report the deletion time and whether it remains visible; do not manually delete unrelated R2 objects.

No production migration, deletion, or media operation is authorized by this record.

## Post-migration status
The migration and deployment gate above is complete. The only remaining operator acceptance step for this feature is a controlled test with disposable profile and post images, followed by verification that both owned objects disappear after the asynchronous Worker queue runs. The test must use a disposable account with no shared league/data obligations, or an account whose exact state and ownership-transfer requirements have been checked first.


## Operator test result — 2026-12-19

The operator deleted an approved disposable staging account after uploading a post image. The account could no longer authenticate and the profile returned the expected missing-user response to a friend after refresh. However, the post image remained in the staging R2 bucket.

Railway Worker logs show the outbox job was claimed but not deleted: `examined: 1, claimed: 1, deleted: 0, retried: 1`. PR #170 was merged as `27accd48b6924c8adc9d443f902396e51246a3ab` to emit safe failure metadata on subsequent retries. The Worker deployment reached SUCCESS. The next step is to inspect the safe error category, correct the specific failure, and repeat a controlled staging media-deletion test. Do not manually delete the object or touch unrelated R2 keys.

This test did not include a profile-picture object; only a post image was tested.


## Operator acceptance update — 2026-12-19 (post-image R2 deletion confirmed)

The operator confirmed that the original post image is now correctly deleted from the Cloudflare staging R2 bucket after account deletion.

After the staging Worker configuration was corrected to use the same media signing configuration as the staging API and the required Worker URL, Railway logged a successful batch:

```
examined: 2
claimed: 2
deleted: 2
retried: 0
```

The operator independently verified that the original post image disappeared from R2. This closes the post-image acceptance test for the tested staging account and confirms the asynchronous outbox-to-Worker-to-R2 path works for that object.

**Not yet tested:** a profile-picture object. A separate profile-image acceptance test remains necessary before declaring all account-owned media paths accepted. Also retain the existing requirements for retry/idempotency validation, backup-retention/expiry evidence, broader deletion integration coverage, and qualified legal review.

Do not manually delete R2 objects. No production account, object, migration, or service was involved.


## Worker lock follow-up — 2026-12-19

The Worker build containing PR #174's safe TTL diagnostic deployed successfully on staging as `7335acd6-9c63-4cd8-98a7-dea41f119c88`. The diagnostic showed the previous deployment's Redis lock TTL counting down (82 seconds to 2 seconds) after the old container stopped. The new Worker then acquired the lock and logged that it started successfully at 18:28:11 UTC. This is consistent with a stale lock lease expiring normally, not a second active Worker continuously renewing the lock.

The operator's post-image R2 deletion acceptance remains passed. No manual lock deletion, Redis key mutation, or R2 cleanup was performed. The separate profile-picture test and the other retention/legal gates remain outstanding.


## Final operator media acceptance — 2026-12-19

The operator confirms that the account-deletion acceptance test included **both** a profile picture and a post image, and both objects were successfully deleted from the Cloudflare staging R2 bucket. This closes the previously outstanding profile-picture acceptance test. No repeat test is requested.

The remaining Phase 26 gates are controlled retry/idempotency verification, broader automated populated-account deletion coverage, documented and operationally verified backup retention/expiry, and qualified legal review.


## Populated test#4 preview — 2026-12-20

The operator populated the specifically authorized staging deletion target `test#4` with:
- a profile picture;
- an authored post containing a picture and a comment;
- a Game Hub message in the Utah Jazz room;
- post interaction from `test#3`;
- an accepted friendship between `test#4` and `test#3`;
- a fantasy league named `test league`, owned by `test#4`, with `test#3` already a member.

The Settings → Delete Account preview currently reports:
- **2 posts, 2 comments, 2 Game Hub messages** to be deleted;
- fantasy league ownership: `test league`, with `test#3` offered as an existing league member;
- no bracket leagues owned by `test#4`.

This validates that the populated preview detects the shared fantasy league and offers an eligible existing successor. It does not yet validate the destructive transaction or post-delete cleanup. The preview counts should be reviewed by the operator against the intended disposable fixture before final confirmation. No password should be shared in chat.

**Next operator action:** after confirming the preview is accurate, complete the account deletion directly in the staging website using the current password and exact `test#4` confirmation. Then verify the account cannot log in, `test league` remains and is owned by `test#3`, the target account's authored content and relationships are cleaned up, and the Worker removes the target profile/post images from Cloudflare R2. Do not delete any other account or manually delete R2 objects.

There is no bracket league owned by this fixture, so the live bracket ownership-transfer branch remains covered by automated tests only. The March Madness page loading issue is explicitly deferred until after deployment for real-world users and is not part of this account-deletion acceptance.


## Final populated-account deletion acceptance — 2026-12-20

The operator confirms that the authorized staging disposable account `test#4` was permanently deleted through the website after the populated preview was reviewed. The account can no longer log in. The shared fantasy league `test league` remains available and ownership was successfully transferred to existing member `test#3`. The account's profile image and authored post image were both confirmed absent from the Cloudflare R2 media bucket after Worker processing.

The preview had reported **2 posts, 2 comments, and 2 Game Hub messages**; it offered `test#3` as the existing fantasy league member eligible to receive ownership. It reported no bracket leagues owned by `test#4`, so the live fixture validated fantasy ownership transfer but not live bracket ownership transfer. Bracket transfer remains covered by automated tests. The March Madness page's indefinite loading issue is deferred by operator request until after deployment for real-world users.

The operator also reports the Cloudflare `database-backups/` bucket lifecycle rule **Delete expired objects after 30 days** is enabled. The separate generic “Delete uploaded objects after” setting is not enabled; it is not necessary to infer that the enabled prefix-scoped 30-day lifecycle rule is inactive. The incomplete multipart upload abort rule is enabled at 7 days. Retention behavior is configured, though an actual 30-day expiry event has not been observed.

The operator enabled Cloudflare Worker analytics and error monitoring for the media Worker and successfully redeployed it.

Remaining Phase 26 gates: a controlled, reversible Worker retry/reclaim acceptance in staging (automated tests exist but live retry delivery has not been demonstrated), qualified legal/privacy review, and final operator sign-off. Do not repeat account deletion or manually delete R2 objects.


## Controlled retry/recovery test design — 2026-12-20

The local acceptance harness `SportSmack/backend/scripts/phase26WorkerRetryAcceptance.js` exercises the deployed HTTPS media Worker without inserting a real database row or touching an R2 object. It uses a synthetic owner namespace and a fresh random UUID key. A preflight image GET must return 404 or the test aborts before sending DELETE. The first queue attempt uses an intentionally incorrect signing secret and must receive HTTP 401; this rejection occurs before the Worker accesses R2. The in-memory queue retains the job and records a safe retry code. The second attempt uses the operator-supplied staging signing secret and sends an authorized DELETE for the same key; because the key was confirmed absent, this is an idempotent no-op. A final GET must still return 404.

Run only from the backend directory, using the Worker URL and signing secret copied directly from the staging Railway environment into the local PowerShell session. Never paste the values into chat or commit them. The harness explicitly reports that no staging database was touched and no R2 object was created or deleted. If the preflight does not return 404, stop and do not proceed. This is a synthetic queue/real Worker acceptance test, not a live database-outbox retry test.


## Operator-confirmed synthetic retry/recovery — 2026-12-21

The operator ran the local harness against the staging Worker at `sportsmack-media-staging.sportsmack.workers.dev`. The intentional invalid-signature request returned HTTP 401, the synthetic in-memory outbox record was retained and scheduled for retry with a 30-second delay, and the authorized retry succeeded against the preflight-confirmed absent random object key. The harness reported `result: PASS`, `r2ObjectCreated: false`, `r2ObjectDeleted: false`, and `stagingDatabaseTouched: false`. This closes the controlled synthetic Worker retry/recovery test. It does not claim that a live PostgreSQL outbox row was forced through retry; automated tests cover database retry scheduling, backoff, and expired-lease reclaim.
