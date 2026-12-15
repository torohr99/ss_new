# Phase 26 — data inventory, retention and deletion gap analysis

**Updated:** 2026-12-12  
**Scope:** source-level review of the staging branch; no production data or variables accessed.  
**Status:** preliminary inventory; provider contracts, actual retention settings, and end-to-end deletion remain unverified.  
**Spending:** no additional spend is approved yet; the operator is open to a costed proposal and must explicitly approve any increase before it is incurred.

## 1. Data categories identified in application source

| Category | Examples / source evidence | Main handling |
|---|---|---|
| Account and authentication | Username, email, password hash, verification/reset token fields, role, verification state, profile privacy setting | PostgreSQL; authenticated session cookie; password hashes and token security handling |
| Profile | Profile image URL, favorite teams, badges, prediction totals | PostgreSQL; profile image in media storage |
| Social content | Posts, comments, likes, friendships, blocks, notifications | PostgreSQL; displayed through authenticated API |
| Realtime and moderation | Game messages, chat discipline, reports, report details, resolver references | PostgreSQL; Socket.IO and Redis support realtime delivery |
| Fantasy activity | Leagues, teams, draft picks, matchups, trades, transactions, waiver claims, scores and bracket picks | PostgreSQL |
| Uploaded media | Profile images and post images | Cloudflare Worker + R2; profile image URL is publicly accessible by URL, post image retrieval requires authenticated authorization |
| Operational/security data | Request IDs, method, path, status, duration, runtime diagnostics, security events, infrastructure logs | Application logs and hosting/platform telemetry; retention not yet inventoried |
| Transactional email | Verification and password-reset email content/recipient | Resend API; provider-side retention and processing terms not yet verified |
| External sports data | Public team/news/sports data requests through the sports API service | External sports data provider; exact endpoints, contractual terms, and provider retention require review |

## 2. Identified service providers and boundaries

| Provider / system | Purpose identified in source or architecture | Remaining verification |
|---|---|---|
| Vercel | Frontend hosting and deployment | Hosting logs, request metadata, retention, DPA and region |
| Railway | API, Worker, PostgreSQL and Redis hosting | Platform log retention, DB backup/PITR, region, DPA and subprocessors |
| Cloudflare Worker + R2 | Image authorization, object storage and delivery | R2 object retention/deletion, access logs, caching, account terms and region |
| Resend | Transactional email API | Recipient/content retention, subprocessors, region, DPA and suppression behavior |
| Sports data provider | Team/news data retrieval | Confirm exact provider contract, permitted use, caching and retention |

No Railway variables or secret values were inspected for this review. This is an application-source inventory, not confirmation of provider-side settings or contractual terms.

## 3. Cookies, analytics and advertising

- Authentication uses an HTTP-only `smack_auth` cookie in the backend account flow. Verify exact expiry, SameSite/Secure behavior and any other cookies from deployed browser traffic before final publication.
- The source review did not identify an active Google AdSense integration or an approved advertising route. No publisher ID, ads.txt, ad script, CMP, or live ad slot is authorized.
- The default-deny page-eligibility helper is being added with an empty allowlist; this is a guardrail only and does not activate advertising.
- A full analytics/tag-manager/cookie inventory remains open; do not claim that all analytics or third-party tracking is absent based only on this targeted source review.

## 4. Account deletion — important implementation gap

The backend currently exposes an authenticated `DELETE /api/users/me` route. It calls `prisma.user.delete` directly and clears the authentication cookie on success. The Account Settings page currently has no visible delete-account control.

The Prisma User model has relationships to many records (posts, comments, likes, friendships, reports, notifications, fantasy records, bracket picks, teams, etc.). Several required relations do not declare cascade deletion in the schema. The route does not visibly orchestrate deletion of related records, owned media objects, or backup copies. The User schema includes multiple required relations without `onDelete: Cascade` (including posts, comments, likes, friendships, user-team links, notifications, badges and fantasy ownership/participation); therefore a direct user delete may fail with a foreign-key constraint for populated accounts. Other relations explicitly cascade or set null, so the exact outcome depends on the account's related records and database FK behavior. No staging end-to-end deletion test has been performed. Consequently:

1. Do not claim that account deletion has been end-to-end validated.
2. Do not expose a new settings button until the FK behavior and all related-data semantics have been tested against a disposable staging account.
3. Design a transactionally safe deletion plan covering authored content, social relationships, reports/audit requirements, fantasy league ownership, moderation records, media object cleanup, and backups.
4. Decide whether some records should be anonymized or retained for integrity, fraud prevention, legal, or dispute reasons, and document the basis and retention duration.
5. Add tests for users with minimal and fully populated related records; verify idempotency and failure rollback.
6. Verify the actual R2 object deletion path and document backup expiry/deletion limitations.

This is a material Phase 26 launch blocker, not merely a wording task.

## 5. Retention schedule — values deliberately not guessed

The following schedule must be completed from actual provider settings and operator decisions. No unverified duration is asserted here.

| Data class | Current evidence | Required decision/evidence |
|---|---|---|
| Account/profile/content records | Stored in PostgreSQL | Active account duration; deletion/anonymization rules; legal/security exceptions |
| Reports and moderation records | Stored in PostgreSQL | Case retention, access controls, appeals and abuse-prevention needs |
| Auth/session/recovery tokens | Token expiry fields and cookie flow exist | Exact TTLs, cleanup job cadence, revocation and logs |
| Uploaded media | R2 objects; profile images publicly accessible by URL | Object deletion on content/account deletion, cache expiry and backup lifecycle |
| API/Worker/platform logs | Operational logging/telemetry exists | Provider-specific retention, access and redaction |
| Database backups | Encrypted R2 logical backups exist | Retention lifecycle, restore window, expiry and deletion handling |
| Transactional email | Resend API | Provider retention, suppression, and deletion requests |

## 6. Phase 26 exit criteria

- Confirm provider list, contracts, processing regions, subprocessors, and data retention settings.
- Inspect all cookies/local storage and third-party scripts in deployed frontend/browser traffic.
- Validate and document account deletion end-to-end on staging, including related records and R2 media.
- Publish a concrete retention schedule and backup deletion limitations.
- Ensure contact and privacy-request handling is monitored and has a documented response process.
- Reconcile Privacy Policy and Terms with verified behavior and obtain qualified legal review.
- Do not submit an AdSense application until Phase 26 and Phase 27 gates are complete.

## 7. Immediate safe next steps

1. Review migration foreign keys and build a disposable staging deletion test matrix; do not test against real accounts.
2. Add a staging-only integration test that attempts deletion with each relation type and reports exactly which constraints prevent deletion.
3. Inventory provider-side log/backup retention through public product documentation and operator-visible settings without reading or changing secrets.
4. Keep the existing contact email as a temporary contact only; confirm it is monitored. No paid email service is approved.


## 8. Additional schema-level findings — 2026-12-12

A focused review of the deployed staging source confirms that `DELETE /api/users/me` is a direct `prisma.user.delete({ where: { id: req.user.id } })` followed by clearing the `smack_auth` cookie. It does not first enumerate or delete dependent records, and it does not invoke the R2 media deletion path.

The Prisma schema confirms a mixed deletion policy: some relations use `onDelete: Cascade` or `SetNull`, while many required relations rely on default restrictive foreign-key behavior. For an account with authored posts, comments, likes, friendships, notifications, badges, team links or fantasy relationships, the direct delete can fail rather than cleanly erase the account. Even if a particular account deletion succeeds, this route does not demonstrate that owned R2 objects or backup copies are deleted.

**Decision:** treat account deletion as unavailable/unverified for the pilot. Do not test it on a real account and do not add a user-facing deletion button. Next engineering step is a disposable staging matrix that records each relation, FK action, expected retention/anonymization treatment, object-storage cleanup, and backup expiry. Only after that should a transactionally safe deletion workflow and UI be designed.


## 9. Direct User foreign-key inventory — 2026-12-12

The following matrix is based on the PostgreSQL Prisma schema at the staging branch. For required relations without an explicit `onDelete`, PostgreSQL/Prisma's default restrictive behavior applies; optional relations default to setting the nullable FK to NULL. This is a schema-level inventory, not a live database constraint inspection.

| Related model | User FK / relation | Declared delete action | Consequence for direct user deletion |
|---|---|---|---|
| Notification | `user_id` | Default Restrict | Notifications must be explicitly retained, deleted or anonymized first. |
| UserBadge | `user_id` | Default Restrict | Badges block direct deletion unless handled. |
| Friendship | `user_id`, `friend_id` | Default Restrict | Both directions must be removed or deliberately retained/anonymized. |
| Block | `blockerId`, `blockedId` | Cascade | Blocks are removed automatically. |
| Report | `reporterId` | Cascade | Reports submitted by the account are deleted automatically; retention implications require a policy decision. |
| Report | `resolvedBy` (nullable) | SetNull default | Historical report resolution can remain without the resolver account. |
| UserTeam | `user_id` | Default Restrict | Team membership must be handled. |
| Post | `user_id` | Default Restrict | Authored posts block direct deletion unless removed or reassigned/anonymized. |
| Like | `user_id` | Default Restrict | Likes must be handled. |
| Comment | `user_id` | Default Restrict | Authored comments block direct deletion unless handled. |
| GameMessage | `userId` | Default Restrict | Game chat messages must be handled. |
| GameChatDiscipline | `userId` | Cascade | Discipline records are removed automatically; moderation/audit retention needs review. |
| FantasyLeague | `ownerId` | Default Restrict | League ownership must be transferred or the league handled. |
| FantasyTeam | `userId` | Default Restrict | Fantasy team ownership/participation must be handled. |
| BracketLeague | `ownerId` | Default Restrict | League ownership must be transferred or the league handled. |
| BracketPick | `userId` | Default Restrict | Picks must be handled. |
| Invitation | `createdById` (nullable) | SetNull | Issued invitation records can remain without the administrator account. |

The actual deletion workflow also needs to account for indirect relations through FantasyTeam, FantasyLeague, BracketLeague, Post, and media metadata. This matrix is not a substitute for reading the deployed PostgreSQL FK constraints or testing a disposable account populated with each relationship.

### Required staging deletion matrix before implementation

For a disposable staging account, create one record for each direct relation above (and representative indirect fantasy/chat relationships), then verify the expected behavior under a proposed deletion policy. Capture row counts before/after and R2 object keys without printing signed URLs or secrets. The test must explicitly decide which data is deleted, anonymized, transferred, or retained for moderation/audit obligations. Verify that media object deletion is performed only after database changes succeed, and record the behavior for backup copies (logical backup expiry is not immediate erasure).

No account deletion was run as part of this source review.


## 10. Current Phase 26 gate — 2026-12-12

No end-to-end account deletion test or account deletion implementation was performed during this update. The schema-level foreign-key inventory remains the starting point; it is not proof of the live PostgreSQL FK actions. The next gate is a disposable staging account populated with representative records for each restrictive relation and indirect fantasy/chat/media relationship. Record exact before/after counts and choose delete, anonymize, transfer or retain semantics before writing a deletion workflow. Verify R2 object cleanup only after successful database handling and document that logical backups may retain copies until expiry. Do not test against the operator's real account or production.

The staging API and its PostgreSQL/Redis dependencies are healthy after the Phase 24 invitation migration, but this does not validate account deletion. Provider-side retention/contracts/regions, browser cookie and analytics inventory, and qualified legal review remain outstanding. No additional spend is authorized.


## 2026-12-12 — proposed disposable deletion-test approval gate

No account deletion test data has been created. Before creating any disposable account, the operator must approve the following exact staging-only test plan:

1. Create a clearly named disposable account through the staging invitation flow, plus a second disposable account for relationships. Use no personal content and do not reuse `trohr` or any real account.
2. Populate representative rows for authored Post, Comment, Like, Notification, UserBadge, both Friendship directions, Block, UserTeam, GameMessage, GameChatDiscipline, Report as reporter, FantasyLeague owner, FantasyTeam user, BracketLeague owner and BracketPick user. Where a required parent entity is needed, create a clearly marked disposable parent. Do not create paid external services or invite real people.
3. Upload disposable profile and post media through the normal staging UI/Worker path and record only the exact object keys (never signed URLs). Capture exact row counts and object-key inventory before deletion.
4. First exercise the currently deployed direct `DELETE /api/users/me` endpoint once against the disposable account. Because the implementation is a single direct User delete and the schema contains restrictive relations, expect either an atomic FK failure or a delete that demonstrates only declared cascade/SetNull behavior. Do not assume it will orchestrate R2 cleanup.
5. Verify whether the database operation was atomic; inspect every model count and the disposable account. If the user remains, clean up only rows carrying the unique test-account IDs/markers in dependency order. If the user is deleted, verify the cascade/SetNull matrix and remove only the exact remaining disposable parents/objects.
6. Delete the exact R2 object keys using the supported Worker/media deletion path after the database outcome is known. Record that backup copies can persist until logical-backup expiry; do not attempt to mutate production backups.
7. Record pass/fail, FK errors, remaining rows and object cleanup. No new deletion UI or implementation is authorized by this test alone.

Safety boundaries: staging project/database only; two disposable accounts; exact IDs and unique marker; no production queries or changes; no broad `deleteMany` without exact predicates; no changes to real accounts; no Railway variable inspection; stop if the account identity or environment cannot be positively verified.

**Approval granted 2026-12-13:** the operator explicitly approved this exact staging-only plan. No disposable accounts or related test rows have been created yet. Execution is paused until staging invitation email delivery is working, because the observed Resend rejection currently prevents creating and verifying the disposable accounts through the normal invitation flow. The second invitation issued after the failed attempt must not be consumed until the provider issue is diagnosed. The first test remains a controlled characterization of the current endpoint, not a claim that account deletion is safe or complete.


## 11. Approval and execution status — 2026-12-13

The operator approved the exact seven-step staging-only deletion characterization plan in Section 10. This approval authorizes only two disposable staging accounts, the listed representative relations, disposable media, one controlled call to the existing direct delete endpoint, exact before/after checks, and exact-ID cleanup. It does not authorize production changes, a deletion UI, a new deletion workflow, broad cleanup predicates, or immediate erasure from existing logical backups.

Execution has not begun. The staging invitation registration attempt first failed with HTTP 500 because Resend rejected the verification email; the same invitation was subsequently retried and returned HTTP 403 because the failure path had revoked it. A second invitation was issued afterward. Wait for the new safe provider-status diagnostic and restore successful verification-email delivery before using any invitation for the two disposable accounts. No Phase 26 test data has been created and no account deletion has been attempted.


## 12. Email retry safety update — 2026-12-13

PR #131 is merged and deployed to staging. If verification email delivery cannot be confirmed, the registration handler now deletes the unverified account but releases the same invitation for retry rather than revoking it. This is covered by a regression test that fails email delivery, verifies no user remains and the invitation is still unused, then retries successfully using that invitation. No disposable test accounts or relationship data have yet been created. The next registration attempt must be a single controlled attempt, followed by inspection of the new staging log markers before any retry. The original replacement invitation should be used only if its admin-list status is still PENDING; otherwise issue a fresh staging invitation.


## 2026-12-14 — email path restored; deletion characterization still blocked

- PR #138 merged as `99352c9ff945a0117812be59f3ab874b4ffedfc0`; the staging API deployed successfully on Railway deployment `5e62c48d-35c9-4e55-9e14-d7b5ca6af080` with both API processes started and Redis connected. Railway Hobby blocks outbound SMTP, so the mailer now defaults to Resend HTTPS even if stale SMTP variables remain present; SMTP requires explicit `EMAIL_PROVIDER=smtp`.
- The operator confirmed receipt of a password-reset email at the existing SportSmack account address, which is also the Resend account address. This proves one successful end-to-end password-reset email to that recipient. It does **not** prove delivery to other recipients, invitation registration, or email verification for disposable accounts.
- Source review confirms the staging mailer forces `SportSmack <onboarding@resend.dev>`. Resend's test sender is restricted to the account owner's email address. The operator has no verified custom sending domain and does not want to purchase one. Therefore, verification emails for two different disposable accounts cannot yet be assumed deliverable. Do not attempt to bypass verification or reuse the operator's real account as a disposable identity.
- The exact staging-only two-account deletion characterization plan approved 2026-12-13 remains authorized but **not executed**. No disposable accounts, relationship rows, media objects, before-state counts, deletion calls or cleanup have been created/performed. Continue to use the exact-ID and two-account safety constraints in Sections 10–11.
- The current `DELETE /api/users/me` remains a direct user-row deletion, not an orchestrated deletion workflow. Restrictive relations and R2 media require characterization and an explicit delete/anonymize/transfer/retain policy before implementation. No deletion UI or production data changes are authorized.
- Next gate: establish a no-additional-spend HTTPS email delivery method that can send verification messages to both controlled disposable addresses, or another explicitly approved staging-only test path that preserves real verification semantics. Then execute the previously approved exact staging test plan. Record backup-retention limitations; do not promise immediate erasure from logical backups.

**Phase 26 status estimate (2026-12-14): 30% complete.** Data inventory, FK/relation matrix, provider boundaries and a tightly scoped test plan are documented and approved. The actual relation-by-relation staging test, deletion semantics/workflow, R2 cleanup validation, user-facing deletion capability, provider retention/region inventory, analytics/cookie inventory and legal review remain open.



## 2026-12-14 — alternate HTTPS transactional email provider

The operator created a Mailjet account and verified an existing sender address. PR #140 adds an explicit Mailjet Send API v3.1 integration using HTTPS Basic authentication, a configured verified sender, and bounded error metadata. The code is merged to `staging` as `45802de01497e7f07743bbb121916dcbbfd7051d`; the staging API deployment is being built. It has not yet been configured with Mailjet credentials or tested against a non-owner recipient, so arbitrary-recipient delivery and invitation verification remain unproven.

After deployment, the operator must enter `EMAIL_PROVIDER=mailjet`, `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, and `MAILJET_FROM` directly in the **staging API** Railway service. Never share credentials in chat. Verify actual inbox delivery to two distinct controlled disposable addresses before creating test accounts. Do not create disposable users until that test passes.

The previously approved two-account deletion characterization plan remains unchanged and unexecuted. No deletion call, account creation, relationship/media fixture or production data change has occurred. **Phase 26 remains 30% complete** until the provider setup and two-account test gate are verified.


## 2026-12-15 — invitation-based staging fixtures remove the email-provider blocker

PR #144's staging invitation signup path changes the Phase 26 fixture prerequisite. A valid administrator-issued invitation is a high-entropy, single-use, seven-day, email-bound bearer token; the token is stored as a hash, is consumed atomically with account creation, and the new invited account is created with `isVerified=true`. The invitation is therefore the pilot's explicit verification mechanism and does not send a separate verification email.

This means the previously documented Mailjet configuration and two-recipient delivery test are **not required** to create the two disposable Phase 26 staging accounts. Do not configure or share Mailjet credentials solely for this deletion test. This does not establish general signup-email deliverability; the ordinary non-invitation registration flow still uses the configured email provider.

### Next operator action — create the two approved disposable staging accounts

1. Sign in to the **staging frontend** as the existing staging ADMIN and open `/admin/invitations`.
2. Check the existing invitation list first. Do not revoke or consume an unrelated invitation. The pilot cap is 25 consumed plus currently active invitations.
3. Create one invitation for `phase26-delete-01@sportsmack.test`. Copy its generated staging signup link immediately; the raw token is shown only once.
4. Create one invitation for `phase26-delete-02@sportsmack.test`. Copy its generated staging signup link immediately.
5. Open each link in a separate browser profile/private session and complete signup with unique, clearly labeled disposable usernames (for example, `phase26_delete_01` and `phase26_delete_02`). Use unique passwords locally; do not send passwords or invitation URLs/tokens in chat.
6. Confirm both accounts can log in to staging and are marked verified. Report only the two resulting usernames and whether both logins succeeded.

These reserved `.test` email addresses are identity labels for the invitation flow; no inbox delivery is expected or required. The invitations remain email-bound, so enter the exact matching address at signup. Do not use real addresses, existing accounts, production, or any account other than these two new disposable staging accounts for the approved characterization.

Once both disposable accounts exist, continue with the previously approved exact-ID staging plan: populate the listed representative relationships and disposable media, capture before-state counts and exact R2 object keys, call the current direct deletion endpoint once for the designated disposable account, inspect atomicity and all remaining relations, then clean up only exact test IDs/keys. No deletion implementation or UI is authorized by the characterization test itself. The second disposable account is retained for relationship and ownership scenarios; do not delete it until its fixture role is complete.

**Status:** the email-provider dependency is removed for this narrowly scoped fixture setup. The account fixtures, relationship rows, media objects, before-state inventory, deletion characterization, cleanup, and deletion workflow remain unperformed. Phase 26 remains blocked only on creation of the two disposable staging accounts and subsequent controlled fixture work, not on Mailjet delivery.
