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
