# Phase 24 — constrained production pilot proposal

**Prepared:** 2026-12-12  
**Status:** pilot scope decisions confirmed by operator; invitation-gate implementation is in progress on `phase24-invitation-gate`. No production pilot traffic or production load test has started.  
**Production changes in this document:** none.  
**Spending:** no incremental spend or plan upgrade approved. A costed proposal is required before any new recurring charge or usage overage is authorized.

## 1. Purpose and limits

The first production pilot should validate normal use by a small invited cohort, not establish maximum capacity or demonstrate million-user readiness.

Operator-confirmed initial bounds:

| Control | Proposed value |
|---|---:|
| Invite cohort | 25 individually selected U.S.-based adults |
| Concurrent active users | 10 |
| Sustained API traffic | 5 requests/second |
| Burst ceiling | 10 requests/second for at most 60 seconds |
| Initial pilot duration | 7 days |
| First review | After the first 24 hours |
| API replicas | Keep current two; no automatic scale-out |
| Registration | Invitation-only; no public self-registration |
| Advertising | Disabled; no AdSense script or ad slots |

These are conservative starting limits, not measured production capacity guarantees. The operator confirmed 25 invitees, the proposed caps, and a read-only production baseline capped at 5 RPS. Do not advertise the pilot publicly or permit unbounded organic signup.

## 2. Invitation process — prerequisite engineering gap

The current source has a public POST /api/auth/register route and no invitation-token or invite-only registration implementation. Therefore, sending private invitations alone would not restrict access: an uninvited person could still attempt public registration.

The invitation gate is being implemented on a staging-targeted branch. The design is:

- Create single-use, high-entropy invitation tokens; store only token hashes in PostgreSQL.
- Bind each invitation to an intended email address, expiry, creator, and status; allow revocation.
- Require a valid invitation during registration and consume it atomically with account creation to prevent replay/races.
- Rate-limit invitation validation and creation; do not reveal whether arbitrary email addresses are registered.
- Provide an operator-only way to issue/revoke invitations with audit history; no public invite creation.
- Keep public registration denied while the pilot gate is active.
- Test expired, reused, revoked, mismatched-email, concurrent-consumption, and brute-force cases on staging.
- Do not use a client-side-only gate, static hard-coded email list, or URL parameter without server validation.

The current branch adds a Prisma `Invitation` model and migration, administrator-only issuance/list/revocation routes, an `/admin/invitations` UI, a signup invitation-code field, email binding, 7-day expiry, SHA-256 token hashes, one-time atomic consumption, and a 25-slot cap counting consumed plus active invitations. The signup link carries the token in the URL fragment, which is read client-side and removed from browser history; it is not sent in the HTTP request URL or Referer. Registration rejects absent, invalid, mismatched, expired, revoked, and used tokens. Email-delivery failure deletes the newly created account and revokes the invitation so a replacement can be issued. The branch includes unit/route tests and migration validation in CI. This is not yet merged or deployed; it must pass CI and staging tests before any production migration. No Railway variables or secrets need to be inspected or modified for this database-backed design.

## 3. Enabled features and limitations

Proposed enabled features:

- Invitation registration, email verification, login, logout and password recovery.
- Basic profiles and profile settings.
- Social feed, posts, comments, likes, and follows/friendship features already supported.
- Report submission and administrator moderation (post/comment/chat reporting only after target-specific staging checks).
- Read-only public sports scores/news and existing fantasy information, subject to provider availability.

Keep disabled or outside the pilot:

- Advertising, AdSense, monetization, and ad personalization.
- Public/open registration and public launch announcements.
- Any new paid provider or paid feature.
- Account deletion UI: the current endpoint is not validated end-to-end and does not orchestrate related-record or R2 cleanup.
- Unvalidated high-write, bulk, import, export, or automated messaging features.
- Any feature whose moderation/report path has not passed staging acceptance tests.

Known limitations to disclose to invitees:

- Pilot availability and performance are not guaranteed; brief interruptions may occur.
- Capacity evidence is workload-specific and does not imply support for 1,250 unique users or millions of concurrent users.
- Moderation is human-reviewed; reporting does not automatically hide content.
- Account deletion is not currently a validated self-service capability; privacy requests must use the published contact address until a safe deletion workflow exists.
- Some provider-side retention, backup expiry, and processing-region details remain under review.
- The site is U.S.-only for this pilot; do not invite EEA/UK/Swiss users until the applicable consent/CMP and legal requirements are addressed.

## 4. Monitoring and stop criteria

The pilot must run only when the responsible operator is available to monitor and respond. The assistant is not a 24/7 on-call service and cannot continuously watch dashboards between messages.

Observe, at minimum:

- API /api/status and deployment/replica health.
- Per-replica API CPU, memory, request volume, latency histogram, 5xx counts, and event-loop/active-request diagnostics where available.
- PostgreSQL connections, CPU/memory, query latency, pool waits, locks and storage.
- Redis availability, CPU/memory, clients, reconnects, command latency and evictions.
- Worker health, deployment state, errors and any measurable backlog/oldest-work age.
- Frontend availability and browser error reports.
- User reports, moderation queue age, and support/privacy contact inbox.

Proposed immediate stop / rollback triggers:

- Any confirmed data exposure, cross-user authorization failure, or security incident.
- API or database unavailable for more than 2 consecutive health checks or a sustained 5-minute period.
- HTTP 5xx rate above 1% for 5 minutes, or above 5% for 1 minute.
- API p95 above 1 second or p99 above 2.5 seconds for 5 consecutive minutes.
- Sustained API CPU above 85% or memory above 85% for 5 minutes, or any OOM/restart loop.
- PostgreSQL connections above 80% of configured maximum, persistent pool waits, lock pile-up, or database error surge.
- Redis errors/evictions, Worker failure affecting user-facing requests, or sustained growing backlog.
- Spend forecast exceeding the explicitly approved budget.
- Moderator/support coverage unavailable for a material incident.

These thresholds are conservative proposed guardrails, not existing automated alerts. On the current plan, monitoring may be manual. Do not assume alerting is configured.

## 5. Incident owner and rollback

**Primary responder:** the SportSmack owner/operator, confirmed by the operator. **Backup responder:** not yet identified. A named backup responder must be identified before inviting users. If no responder is available, pause invitations and do not start the pilot.

Response sequence:

1. Stop issuing invitations and disable new pilot registration through the tested server-side gate.
2. If needed, place the frontend into a maintenance/limited-availability state using a previously tested procedure.
3. Revert the affected application service to the last-known-good deployment SHA; keep production API and Worker on main.
4. Do not roll back database migrations by guesswork. The pilot should avoid schema migrations once it starts; any migration needs its own forward/rollback plan.
5. Verify API/DB/Redis health, login, feed read, and media authorization after rollback.
6. Notify invitees through the established contact channel and record incident timeline, impact, and recovery.
7. Resume only after root cause, remediation, and operator approval.

Before pilot start, record the exact production frontend/API/Worker deployment SHAs and the rollback SHAs.

## 6. Capacity confirmation

Existing evidence is useful but insufficient to certify production capacity:

- Production has two API replicas with PostgreSQL and Redis online.
- Phase 23 staging read-only feed tests passed at 1,250 VUs with 25 shared accounts.
- Phase 23 staging mixed workload passed at 250 HTTP VUs plus 250 passive sockets and 10 active Game Hub room sockets.
- Production has not been load-tested under this authorization and no production mixed-workload capacity curve exists.
- VUs, unique users, active sessions, sockets, active senders, and RPS are different measurements.

The operator has approved a read-only production baseline capped at 5 RPS. Before execution, record the exact read-only endpoint mix, ramp profile, duration, source runner, monitoring view, and stop/rollback operator. Do not use production write paths or create synthetic production records without a separate explicit data-change approval. The current proposal is a 10-minute maximum run: 1 RPS for 2 minutes, 2 RPS for 2 minutes, 3 RPS for 2 minutes, 4 RPS for 2 minutes, then 5 RPS for 2 minutes; stop early on any agreed threshold. This tests the chosen read-only endpoint mix only and must not be represented as a full mixed-workload or user-capacity certification. If the safe test cannot represent real user journeys, report that limitation instead of extrapolating.

Do not increase the pilot caps until the first 24-hour review shows stable metrics and no unresolved incidents.

## 7. Cost decision

Historical Railway usage recorded for 2026-11-05 through 2026-12-05 was $6.56 production and $2.97 staging ($9.53 combined). This is historical usage, not the current invoice or a forecast.

Railway's published pricing currently lists Hobby at $5/month with $5 of included usage and Pro at $20/month with $20 of included usage; usage above the included amount can increase the bill. Vercel lists Hobby at $0 and Pro at $20/month, with Hobby intended for personal, non-commercial use. Actual current account plan, usage, taxes, and future overage must be checked in billing before any budget decision.

No new recurring spending is authorized. Before any upgrade, paid alerting, or expected overage, present:
- current invoice and current-period usage;
- expected monthly cost at proposed pilot caps;
- cost of the next capacity tier;
- maximum spend cap and an alert/stop mechanism;
- whether the expenditure is one-time or recurring.

The operator decides after seeing that estimate. Do not silently upgrade or incur paid usage.

## 8. Go/no-go checklist

A pilot can begin only when every item is true:

- [ ] Invitation-only server-side registration gate implemented and staging-tested.
- [ ] Audience list and invitation owner confirmed; maximum 25 invitees.
- [ ] Enabled features and exclusions approved.
- [ ] Remaining moderation acceptance tests passed, including report visibility, user reports and Game Hub chat reports.
- [ ] Account-deletion limitation clearly disclosed; no delete UI exposed.
- [ ] Production low-rate test plan approved and safely completed, or its absence explicitly accepted with a lower cap.
- [ ] Production and rollback deployment SHAs recorded.
- [ ] Monitoring dashboard/health checks reviewed; stop thresholds understood.
- [ ] Operator and backup responder identified and available.
- [ ] Actual cost estimate reviewed and maximum budget explicitly approved.
- [ ] Explicit final go decision recorded immediately before inviting the first user.

**Operator decisions (2026-12-12):** 25-person cohort and the proposed 10-concurrent / 5 sustained RPS / 10 RPS 60-second burst caps confirmed; read-only production baseline capped at 5 RPS approved; current spending limits retained with no additional spending or upgrade authorized; primary response owner is the operator. A backup responder remains outstanding.

**Current decision:** NO-GO for pilot invitations and production test execution until invitation-gate CI/staging acceptance, exact endpoint/runner procedure, deployment/rollback SHA capture, monitoring readiness, backup responder, and explicit final go are complete. The operator has explicitly authorized the bounded production test in principle; no unbounded production test or write workload is authorized.


## 9. Invitation gate implementation branch — 2026-12-12

Branch `phase24-invitation-gate` now contains the first implementation of the server-enforced gate:

- PostgreSQL `Invitation` model and migration. Only SHA-256 token hashes are stored; raw 256-bit tokens are returned once to an authenticated administrator.
- Administrator-only issue/list/revoke endpoints and an `/admin/invitations` page.
- Invitations are normalized to a specific email address, expire after seven days, and can be consumed only once. Registration consumes the invitation and creates the user in one serializable database transaction.
- Signup accepts the invitation code; the generated signup link stores it in the URL fragment and the page removes it from browser history after reading it.
- The system limits consumed plus currently active invitations to 25. Expired unused or revoked invitations free a slot; consumed invitations continue to count toward the cohort cap.
- If verification email delivery fails after account creation, the new account is deleted and the invitation is revoked; the operator can issue a replacement.
- Tests cover missing/mismatched/expired/revoked/used tokens, concurrent replay, email failure cleanup, invitation cap, revocation, and token secrecy.

**Important:** this is an unmerged staging-targeted implementation. The cap limits issued/registered accounts, not unique human beings; the operator must personally verify invitee identity and avoid sharing links. The current admin role is broad `ADMIN`, not least-privilege moderator. No production migration or deployment has occurred. CI and staging acceptance are required before pilot use.


## 10. Read-only production baseline script — prepared, not executed

The branch adds `SportSmack/load-tests/phase24-production-readonly-baseline.js`. It is hard-pinned to the production API host and calls only `GET /api/status`, which performs a PostgreSQL `SELECT 1` and Redis `PING`. It does not log in, write data, or exercise social/fantasy/media endpoints.

The run is a 10-minute ramp with two-minute stages at 1, 2, 3, 4 and 5 requests/second, capped at 5 RPS and 10 preallocated/maximum VUs. It has five-second request timeouts and abort thresholds for >1% request failures, p95 >=1,000 ms, p99 >=2,500 ms, or checks <=99% after a 30-second evaluation delay.

Run from the repository root when the operator is present and actively watching production health/metrics:

```powershell
k6 run .\\SportSmack\\load-tests\\phase24-production-readonly-baseline.js --summary-export=phase24-production-baseline-summary.json
```

Do not run this simultaneously with other tests. Stop/cancel immediately for any security signal, unexpected 5xx/503, DB/Redis degradation, OOM/restart, or cost alert. The script's success only demonstrates the health endpoint and its database/Redis dependencies under this narrow read-only rate profile. It is not a user-journey capacity test, mixed-workload test, or certification of the 25-person cohort. The script has been prepared but **not executed** against production.


## 11. Production rollback baseline captured — 2026-12-12

The current production deployment baseline was read from Railway deployment metadata and the GitHub commit status. No production service was modified.

| Component | Current successful deployment | Commit / branch |
|---|---|---|
| Railway production API | `75a1aa1b-2334-4002-9dcd-33a26f39fe09` | `78f7f7dad3b3281059976d91a16aad659e4181e8` / `main` |
| Railway production Worker | `8fb07b41-5625-42a7-9d69-510570133f75` | `78f7f7dad3b3281059976d91a16aad659e4181e8` / `main` |
| Vercel production frontend | Deployment `311urPGBEJSiVrWvX1Jfn3WCScw2` (successful GitHub status) | `78f7f7dad3b3281059976d91a16aad659e4181e8` / `main` |

These are the last-known-good production rollback targets as of this check. Before any future pilot start, refresh the IDs and verify they remain available; do not assume a prior deployment remains retained indefinitely.

### Staging rollout state

- Staging API deployment `18914287-ffb2-4968-8856-de055f95be33` succeeded on `b224533d5f940c510d55e6c0b58ce00cdd6acd0b`.
- The new Prisma Invitation migration has **not yet been applied** to staging. The operator was asked to run `npx prisma migrate deploy` through Railway SSH inside the staging API container. Do not exercise registration until that migration succeeds.
- Vercel reported `Deployment rate limited — retry in 24 hours` for the invitation branch preview and the report-ID follow-up preview. Frontend CI builds passed, but the updated staging frontend UI is not yet confirmed deployed. Do not upgrade Vercel solely to bypass this limit without a cost decision.
- PR #123 report-ID feedback change merged to staging at `514d9c9d0fccc9bb2bb7b24065cbae4353b2c0a8`; CI and staging smoke passed. It changes only frontend report success messages; no API redeployment is required.


## 11. Staging invitation migration result — 2026-12-12

The operator successfully applied `zzzz_20261212190000_add_pilot_invitations` to the staging PostgreSQL database using Prisma 5.22.0. Prisma reported all migrations successfully applied. The staging API then returned HTTP 200 from `/api/status` with `database=OK` and `redis=OK`; Railway reported the API deployment `18914287-ffb2-4968-8856-de055f95be33` successful with 2/2 replicas online and no active environment warnings or recent deployment failures. No Prisma major-version upgrade was performed.

This confirms the schema migration was applied, not that the invitation workflow is accepted. Still required on staging: verify admin issue/list/revoke, one-time email-bound registration, rejection of missing/mismatched/expired/revoked/reused tokens, concurrent replay protection, email-failure cleanup, the 25-slot cap, and public signup denial. Do not invite pilot users or migrate production until all staging tests pass and the separate pilot NO-GO checklist is cleared. The updated Vercel frontend is still subject to the free daily deployment limit. No production migration or spend change occurred.


## 2026-12-14 — invitation workflow and email readiness clarification

The invitation implementation is merged and deployed to staging, and its PostgreSQL migration `zzzz_20261212190000_add_pilot_invitations` was previously applied successfully. The ADMIN-only `/admin/invitations` page and API issue, list and revoke invitations. Each invitation is email-bound, expires after seven days, stores only a SHA-256 token hash, is consumed atomically during registration, and counts against the 25-person cap. The signup URL carries the token in a URL fragment. **The admin UI currently does not send the invitation email automatically**: it displays a one-time signup link and instructs the administrator to copy and send it manually. That is acceptable as a controlled manual distribution step if the recipient can complete email verification.

On 2026-12-14 the operator confirmed receipt of a staging password-reset email at the existing SportSmack account address, which is also the Resend account address. This confirms successful Resend HTTPS delivery to that recipient only. Railway Hobby blocks outbound SMTP; PR #138 makes Resend HTTPS the default and deployed successfully to staging. The staging mailer forces the Resend test sender `onboarding@resend.dev`, which is restricted to the Resend account owner's recipient address. Therefore, manual distribution of invitation links does **not** yet make the 25-person cohort onboarding-ready: invitees must also receive verification email, and delivery to arbitrary invitees has not been established. No verified sending domain is available and no domain purchase or paid upgrade is approved.

Production pilot remains **NO-GO** until a no-additional-spend, policy-compliant HTTPS email sender capable of delivering verification messages to all selected invitees is configured and tested; staging invitation issuance, delivery, one-time redemption, email verification, login and retry/replay behavior pass end-to-end; all Phase 25–27 acceptance gates and operational readiness checks are satisfied; and the operator gives final go/no-go approval. Do not run production migration, send invitations, or start the pilot as part of staging validation.



## 2026-12-14 — Mailjet implementation merged; pilot remains blocked

PR #140 adds Mailjet Send API v3.1 as an explicit HTTPS email provider and is merged to staging as `45802de01497e7f07743bbb121916dcbbfd7051d`. The operator has created a Mailjet account and verified a sender address. The staging API deployment is building; Mailjet credentials and the exact verified sender still need to be entered directly in the staging Railway service. No credentials were accessed by the assistant.

Required staging configuration (entered by the operator in Railway, never pasted into chat):

- `EMAIL_PROVIDER=mailjet`
- `MAILJET_API_KEY`
- `MAILJET_SECRET_KEY`
- `MAILJET_FROM` — the exact sender address verified in Mailjet, optionally formatted as `SportSmack <address>`

After deployment and configuration, test a password-reset email to a second controlled recipient and verify actual inbox delivery. Then issue two email-bound staging invitations and complete registration, verification and login for both distinct disposable addresses. A provider HTTP 200 alone is insufficient; confirm inbox receipt and successful verification. Do not begin the Phase 26 deletion fixture or Phase 27 second-actor report tests until both disposable accounts are verified.

The bounded 25-person production pilot remains **NO-GO**. No invitation has been sent to pilot participants, no production baseline has been run, and no production data or service has been changed.


## 2026-12-14 — Mailjet API acceptance confirmed; downstream delivery unresolved

After the operator configured `EMAIL_PROVIDER=mailjet`, `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, and `MAILJET_FROM` directly in the staging API service, Railway redeployed successfully. The operator completed an invitation signup and reached the Check Your Email page, but no message appeared in the recipient Gmail inbox or spam folder, and the operator initially saw no Mailjet activity.

A read-only inspection of staging runtime logs established that the request did reach Mailjet and was accepted:
- `EMAIL_PROVIDER_REQUEST_STARTED { provider: 'mailjet' }`
- `MAILJET_EMAIL_HTTP_RESPONSE { status: 200 }`
- `MAILJET_EMAIL_ACCEPTED`
- `Verification email sent successfully. Message ID: 288230419475358800`
- Timestamp: 2026-12-14 17:05:08 UTC.
- Deployment: `d8cb0124-ba5a-4f32-b390-0d485163b5a9`, 2/2 replicas online.

This confirms the selected subaccount credentials authenticate and Mailjet accepted the Send API request. It does **not** prove downstream delivery. The message ID should be checked in the Mailjet subaccount's activity/message history, not only the primary account. Mailjet documentation states sender addresses are scoped to individual API keys and must be validated separately for each subaccount. The operator should switch the Mailjet dashboard's upper-right account selector from Primary account to the SportSmack subaccount and verify that the exact `MAILJET_FROM` address is Active there.

Mailjet's help documentation also cautions that sender addresses on free email services such as Gmail can have deliverability problems, including possible non-delivery. Domain SPF/DKIM alignment is recommended for production deliverability. The current sender is a Gmail address, and no custom domain has been purchased.

The signup request returned success, so it likely created an unverified staging user and consumed the invitation. Do not issue another invitation for the same email or delete that account. Once the Mailjet delivery issue is resolved, use the existing `POST /api/auth/resend-verification` flow to issue a fresh verification token.

**Pilot remains NO-GO.** Arbitrary-recipient delivery and two-disposable-account onboarding are still unproven. No production services, variables, users, or data were changed.
