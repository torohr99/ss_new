# Phase 24 — constrained production pilot proposal

**Prepared:** 2026-12-12  
**Status:** proposal only; production pilot/load test authorized in principle by operator, but no pilot traffic or production load test has started.  
**Production changes in this document:** none.  
**Spending:** no incremental spend or plan upgrade approved. A costed proposal is required before any new recurring charge or usage overage is authorized.

## 1. Purpose and limits

The first production pilot should validate normal use by a small invited cohort, not establish maximum capacity or demonstrate million-user readiness.

Proposed initial bounds (operator confirmation required):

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

These are conservative starting limits, not measured production capacity guarantees. Do not advertise the pilot publicly or permit unbounded organic signup.

## 2. Invitation process — prerequisite engineering gap

The current source has a public POST /api/auth/register route and no invitation-token or invite-only registration implementation. Therefore, sending private invitations alone would not restrict access: an uninvited person could still attempt public registration.

Before a production pilot, implement and stage-test a server-enforced invitation gate. Preferred design:

- Create single-use, high-entropy invitation tokens; store only token hashes in PostgreSQL.
- Bind each invitation to an intended email address, expiry, creator, and status; allow revocation.
- Require a valid invitation during registration and consume it atomically with account creation to prevent replay/races.
- Rate-limit invitation validation and creation; do not reveal whether arbitrary email addresses are registered.
- Provide an operator-only way to issue/revoke invitations with audit history; no public invite creation.
- Keep public registration denied while the pilot gate is active.
- Test expired, reused, revoked, mismatched-email, concurrent-consumption, and brute-force cases on staging.
- Do not use a client-side-only gate, static hard-coded email list, or URL parameter without server validation.

This likely requires a Prisma migration and API/UI changes. It must be reviewed and deployed to staging before production. No Railway variables or secrets need to be inspected or modified for this database-backed design.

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

**Responsible operator:** the SportSmack owner/operator (the human operator who approves the pilot). A named backup responder must be identified before inviting users. If no responder is available, pause invitations and do not start the pilot.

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

Before inviting users, run a separately documented, bounded production baseline/low-rate test only after agreeing the exact endpoint mix, duration, test identity/data, maximum RPS, stop conditions, and rollback operator. Start with read-only requests and the proposed 5 RPS ceiling; do not use production write paths or create synthetic production records without a separate explicit data-change approval. If the safe test cannot represent real user journeys, report that limitation instead of extrapolating.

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

**Current decision:** NO-GO until these prerequisites are met. The operator has authorized planning and a bounded production test in principle, but has not yet approved the proposed numeric caps, invitation implementation, or any additional spend.
