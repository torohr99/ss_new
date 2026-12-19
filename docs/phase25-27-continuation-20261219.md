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
