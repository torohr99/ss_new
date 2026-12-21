# Phase 21.10.5 — Operational runbooks

**Purpose:** Provide a safe first-response procedure for production incidents. These runbooks are diagnostic first. Do not restart services, roll back deployments, change secrets, alter resource limits, run migrations, or modify data until the cause and impact are understood and the operator has explicitly approved the action.

## 1. API unavailable

**Signals:** UptimeRobot reports the API monitor Down, Railway reports a crashed/failed deployment, or `GET /health` fails.

1. Check the UptimeRobot incident details and timestamp.
2. Open Railway → SportSmack → production → API.
3. Inspect deployment status, recent deploy history, restart/crash events, CPU, memory, and logs around the incident.
4. Check whether both API replicas are affected or only one.
5. Test the public `/health` endpoint manually.
6. Check `/api/status` to distinguish process liveness from PostgreSQL/Redis dependency health.
7. Inspect PostgreSQL and Redis service status and logs.
8. Compare the incident start with the most recent deployment or configuration change.
9. Preserve relevant timestamps and log excerpts (redact credentials, cookies, tokens, and personal data).
10. Escalate before rollback/restart or configuration changes. After recovery, confirm UptimeRobot reports Up and `/api/status` reports healthy dependencies.

## 2. Failed deployment, crash, or OOM kill

**Signals:** Railway notification for deployment failure, crash, or OOM kill; repeated restarts; memory approaching the service limit.

1. Identify the affected service and exact deployment/restart timestamp.
2. Inspect the deployment build/runtime logs and the preceding successful deployment.
3. Review memory and CPU trend leading up to the event.
4. For API, check both replicas and determine whether failures are isolated or simultaneous.
5. For Worker, inspect startup, shutdown, job, and Redis lock logs; verify whether a job is still active before considering recovery.
6. Do not increase memory limits or alter restart policy solely to silence the alert.
7. Preserve the failed deployment ID and relevant redacted logs.
8. Obtain approval before rollback, restart, resource-limit changes, or deployment changes.
9. After approved recovery, confirm stable service health and no repeated restart/OOM event.

## 3. PostgreSQL unavailable, slow, or storage growth

**Signals:** `/api/status` reports database unhealthy, Railway database metrics show abnormal resource use, or API logs show database connection/query failures.

1. Check Railway PostgreSQL service status and recent logs.
2. Distinguish normal checkpoint `LOG` entries from actual `ERROR`/fatal messages. A checkpoint that starts and completes normally is not itself an incident.
3. Review CPU, memory, disk usage, connection count, and connection trend.
4. Check API logs for connection timeouts, pool exhaustion, or repeated query failures.
5. Check whether the issue coincides with a deployment, load spike, or backup execution.
6. Do not delete data, vacuum manually, raise connection limits, or change pool configuration as an initial response.
7. If storage continues to grow, record daily values and identify table/index/WAL contributors through an approved read-only investigation.
8. Escalate before any database maintenance, restore, or configuration change.
9. After recovery, verify `/api/status`, application behavior, and backup freshness.

## 4. Redis unavailable or degraded

**Signals:** `/api/status` reports Redis unhealthy, API/Worker logs show Redis connection errors, or queue/pub-sub behavior stops.

1. Check Railway Redis service status, memory, connected clients, and logs.
2. Inspect API and Worker logs for connection errors and retry loops.
3. Determine whether API sessions, rate limiting, Socket.IO cross-replica messaging, or Worker coordination are affected.
4. Check Worker lock state through the existing operational procedure; do not delete lock keys without confirming ownership and expiry.
5. Do not flush Redis, restart Redis, or change memory/eviction policy without approval.
6. After recovery, verify Redis connectivity, `/api/status`, worker progress, and Socket.IO behavior if affected.

## 5. Background Worker stalled, failing, or losing its lock

**Signals:** unexpected Worker restart, repeated job failures, no expected job progress, or lock recovery/lost-lock messages.

1. Open Railway → production → Worker and inspect deployment status, restart history, resource metrics, and logs.
2. Identify the job type, last successful progress marker, and first failure timestamp.
3. Check Redis health and whether the expected lock is present, owned, and within its TTL using approved read-only diagnostics.
4. Check whether another replica/process is already performing the work.
5. Do not manually remove a lock or replay a job until duplicate-execution safety is established.
6. Preserve the job identifier and redacted error details.
7. Obtain approval before restarting the service, clearing a lock, or replaying work.
8. Confirm job progress resumes and no duplicate side effects occur.

## 6. Scheduled database backup missing or failed

**Signals:** backup service logs show failure, the scheduled execution is absent, or no `BACKUP_VERIFIED` marker appears within 26 hours.

1. Open Railway → production → database-backup service.
2. Inspect the latest execution and its full logs.
3. Record the last known successful timestamp and `BACKUP_VERIFIED` marker.
4. Determine whether the scheduled job ran, whether encryption completed, and whether upload to the configured R2 backup bucket completed.
5. Check the R2 backup bucket for the expected recent object using the established backup procedure; do not expose object credentials or encryption keys.
6. Preserve the last known-good backup. Do not delete old backups to make room as an initial response.
7. Do not rotate credentials, edit the schedule, or run a restore over production.
8. Escalate and obtain approval before manually rerunning a backup or changing service configuration.
9. After an approved recovery, confirm a new `BACKUP_VERIFIED` marker and independently verify object presence.

**Current monitoring limitation:** No automated missing-backup alert is configured. Until one is added, the backup service logs must be reviewed manually on a regular schedule. The 26-hour threshold is a candidate operational target, not an active alert.

## 7. Cloudflare media Worker or R2 failure

**Signals:** media upload/delete/transformation failures, Worker invocation errors, or users report broken media.

1. Open Cloudflare → Workers & Pages → `sportsmack-media`.
2. Review request/invocation volume, errors, exceptions, and execution duration for the incident window.
3. Check Cloudflare service status and R2 bucket availability.
4. Inspect the Worker deployment/version history and recent configuration changes.
5. Check Railway API logs for media-worker request failures and verify service connectivity.
6. Do not expose or copy Worker secrets, R2 credentials, signed URLs, or upload tokens into incident notes.
7. Do not make the R2 bucket public or bypass signed-upload/ownership checks to restore service.
8. Obtain approval before changing Worker configuration, secrets, bindings, or deploying a new Worker version.
9. After recovery, validate one authorized upload and retrieval using the established test procedure; do not use another user's media object.

**Current monitoring limitation:** Cloudflare Worker observability and Worker-specific alert routing were not enabled/verified in this phase. Worker analytics were manually reviewed; the observed sample was only 12 invocations with no errors.

## 8. Elevated API errors or slow responses

**Signals:** Railway request error-rate/response-time metrics rise, HTTP 5xx logs appear, or users report slow requests.

1. Establish the exact start time, duration, affected endpoints, and whether errors are continuing.
2. Review Railway API request metrics and logs for 5xx responses and slow requests.
3. Compare the issue with deployment history, traffic/egress, API memory/CPU, and replica behavior.
4. Check PostgreSQL and Redis health, connections, and latency.
5. Check Worker activity if requests depend on background processing.
6. Avoid treating one isolated network egress spike as proof of an incident without correlated failures or traffic evidence.
7. Do not raise rate limits, disable protections, or scale resources as a first response.
8. Preserve representative request IDs and redacted logs; never record tokens, cookies, passwords, or full sensitive request bodies.
9. Escalate before rollback or configuration changes.
10. Confirm error and latency metrics return to baseline after approved recovery.

## 9. Incident notes and closure

For every material incident, record:

- Start and end timestamps with timezone.
- Affected service(s), deployment ID, and replica if applicable.
- User-visible symptoms and scope.
- Relevant metrics and redacted log excerpts.
- Actions taken, who approved them, and their results.
- Data integrity/backup implications.
- Recovery verification and follow-up prevention work.

Do not include passwords, JWTs, cookies, API keys, signed URLs, raw reset/verification tokens, or database connection strings in incident notes.


## 10. Phase 25 pilot capacity warnings and stop conditions

The current staging evidence is summarized in `docs/phase25-capacity-envelope-20261220.md`. It validates a bounded 250-VU feed-only 60-minute hold, a separate 250-connection passive-socket test, and 10 active Game Hub sockets. It does not validate 250 all-feature users, a maximum capacity, or thousands/millions of concurrent users. The initial pilot audience remains capped at 25.

These are proposed operator guardrails. They are not active alerts unless the relevant alert rules and notification routes have been configured and tested.

**Warn and investigate** when any condition persists for five minutes:
- API p95 above 1 second or p99 above 2.5 seconds.
- HTTP 5xx/error rate above 0.5%.
- Either API replica CPU above 75% of one core or memory above 75% of its configured limit.
- PostgreSQL connection usage above 70% of its configured maximum, sustained database CPU above 70%, or repeated connection-pool acquisition errors.
- Unexpected socket disconnect/reconnect activity, repeated Game Hub delivery failures, or a growing media-deletion retry backlog.

**Stop load generation and pause pilot expansion** if:
- Health checks fail for more than 60 seconds or repeated API 5xx responses occur.
- p95 exceeds 2 seconds, p99 exceeds 5 seconds, or HTTP failure rate exceeds 1% over the observation window.
- API CPU exceeds 90% of one core for five minutes, memory exceeds 85% of its configured limit, or database connection/pool exhaustion occurs.
- Clients cannot reconnect/rejoin or persisted chat history is missing.
- Media deletion jobs repeatedly fail or the retry backlog grows without recovery.

Stop new onboarding and load generation first. Preserve timestamps, deployment IDs, metrics, and redacted logs. Do not restart services, change resource limits, or alter provider configuration without operator approval. Follow the applicable service incident and rollback procedures. Do not raise the 25-person cap until a representative new mixed-workload test supports it.

**Restart/recovery evidence (2026-12-20):** the staging API service was restarted in place. Health remained healthy; both existing Game Hub clients reconnected and rejoined; the original message remained visible; and a new message reached both clients. This was a service-wide restart, not an isolated replica-failover test.

## 11. Game Hub moderation escalation

1. Review the report in the admin moderation queue and verify the reported target, reporter context, reason, and current status.
2. Confirm that the action is within the pilot's ADMIN-only authorization model. Do not grant a USER moderation access or introduce a separate MODERATOR role without an approved change.
3. For a confirmed violating chat message, use the admin removal action; verify the removed message is no longer visible to other room members.
4. Review the strike/discipline result shown by the application. The implemented policy records a yellow card for the first distinct removed message and a red card/room ban on a second distinct removed message; multiple reports of the same message do not create multiple strikes.
5. Resolve or reject the report with an accurate reason and verify it appears in the appropriate history filter.
6. For credible threats, suspected exploitation, privacy exposure, or an incident affecting multiple users, preserve only the minimum necessary evidence, escalate to the designated operator, and consider pausing the affected feature while the issue is assessed.
7. Do not copy private user content, personal data, credentials, or signed media URLs into public issue trackers or general incident notes.
8. Record the incident timestamp, report ID, action, operator, and verification result without reproducing unnecessary user content.


## 12. Staging deployment rollback and recovery rehearsal

A staging rollback/redeploy rehearsal was previously completed and recorded in \`docs/phase-24-production-launch-readiness.md\`:
- Staging API was rolled back to a previously successful deployment on commit \`2fcc623b359afdabec81a1936dd01980a15bab74\`.
- The API was then redeployed from the latest staging commit.
- Post-recovery dependency status returned \`status=OK\`, \`database=OK\`, and \`redis=OK\`.
- This verified application deployment rollback/recovery and dependency health. It did not exercise database restore, PITR, or recovery from data corruption.

For a future **staging-only** rehearsal:
1. Record the current staging API and Worker deployment IDs, commit SHAs, health responses, and active migration status.
2. Identify a previously successful staging deployment and verify that its application code is compatible with the current database schema. Never roll back code across a destructive/incompatible migration.
3. Confirm no active load test, account deletion, media deletion batch, or other operator test is in progress.
4. Obtain explicit operator approval before initiating the rollback.
5. Roll back only the intended staging application service; do not roll back PostgreSQL or Redis as part of an application rollback.
6. Verify API \`/health\`, \`/api/status\`, login, feed, Game Hub room join/reconnect/history, and the specific feature involved in the rehearsal.
7. Redeploy the current approved staging commit and repeat the same smoke checks.
8. Record both deployment IDs/SHAs, timestamps, health results, and any user-visible impact.

Do not perform this rehearsal against production. A database restore is a separate, destructive recovery procedure and requires its own approved isolated target, verified backup, restore validation, and explicit operator authorization.


## 13. Phase 25 alert configuration — current staging inventory

The staging Railway Observability dashboard was inspected on 2026-12-20. It contains:
- CPU and memory service panels;
- per-replica staging API CPU and memory panels;
- PostgreSQL and Redis CPU/memory panels;
- Worker CPU/memory panels;
- API HTTP p95 latency and response-class panels.

The staging environment currently has **zero Railway monitors** and the Railway project has **zero configured webhooks**. The dashboard is therefore visibility, not alerting. The warning/stop thresholds in Section 10 and in `docs/phase25-capacity-envelope-20261220.md` must not be described as active alerts. The existing uptime check for `/health` does not cover latency, 5xx rate, resource saturation, DB connection pressure, socket reconnect failures, or media deletion backlog.

Before pilot sign-off, the operator must:
1. Choose a supported alerting mechanism available on the current plan; if Railway monitors are not available, use an external monitoring/alerting service or a documented manual coverage procedure rather than assuming the dashboard sends alerts.
2. Configure warning and stop notifications for API latency/error rate and resource/DB saturation, plus a separate operational check for socket health and media deletion backlog.
3. Route alerts to the primary operator and a backup responder, with escalation instructions.
4. Trigger a safe test alert (or provider test notification) and confirm delivery to both responders.
5. Record the configured rules, notification destinations (without secrets), test time, and acknowledgment result in the launch evidence.

Do not add a paid plan or provider without operator approval. Until the above is completed, Phase 25 alert delivery is **not verified**, and pilot expansion must remain paused at the approved 25-person cap.


## Operator closeout update — 2026-12-20

The operator confirms that UptimeRobot sends notifications for the staging API `/health` check. This closes health-endpoint notification delivery only; it does not establish alerting for API latency/5xx rates, CPU/memory saturation, database pressure, socket health, or media deletion backlog.

Vercel project inspection found Web Analytics disabled (`webAnalytics.enabledAt` is empty). The staging frontend package manifest does not include `@vercel/analytics` or `@vercel/speed-insights`. The connected Vercel project API does not expose a Speed Insights enabled-state field, so that setting remains unverified. Static repository searches did not find Google Analytics/gtag, Meta Pixel, or cookie-consent implementation references; this is not a substitute for a browser/runtime cookie audit.

The operator also confirms successful staging API service restart recovery: API health remained healthy, both Game Hub clients reconnected, both rejoined the Utah Jazz room, and the original persisted message remained visible. This validates service-level restart recovery, not isolated single-replica failover.

Remaining Phase 25 alert gate: choose and configure alert coverage beyond `/health`, confirm delivery to the primary and backup responders, and record a safe test notification. Do not enable paid features or add a provider without operator approval.


## 14. Phase 25–27 final pilot operator handoff — 2026-12-21

The staging `/api/status` UptimeRobot monitor is confirmed Up, with an alert contact assigned and notification delivery tested by the operator. UptimeRobot Free does not provide slow-response alerts. Railway CPU/memory, PostgreSQL, Redis, Worker and media-deletion backlog thresholds remain manual review guardrails, not configured automated alerts.

Before any pilot window opens, the primary operator must:
1. Name the primary responder and a backup responder, and ensure both can access the relevant service dashboards and incident runbooks.
2. Confirm who has authority to pause onboarding, stop load generation, disable an affected feature, and request an approved rollback.
3. Schedule and staff the documented dashboard review before opening the pilot and at least every 15 minutes during the staffed pilot window. The review covers both API replicas, API p95/error rate, PostgreSQL CPU/connections, Redis, Worker, and media-deletion retry/backlog.
4. Confirm the UptimeRobot notification route is still active and that the primary responder acknowledges a test notification. The backup responder must know how to take over if the primary is unavailable.
5. Record the pilot window, responders, escalation channel, and acknowledgment result in the launch record. Do not publish personal contact details or secrets in the repository.

If no responder is available or a scheduled review is missed, pause new onboarding and keep the pilot closed until coverage is restored. A green UptimeRobot check does not establish resource saturation, latency, socket, or queue health.

Phase 26 staging deletion/media acceptance and Phase 27 staging moderation acceptance are complete for the tested scope. Qualified legal/privacy review remains a separate prerequisite. Production runtime browser/cookie/script inspection must be performed against the production domain only after production deployment has been separately authorized; staging-preview evidence is not a substitute. Production deployment, migration, load test, or pilot opening remains prohibited without explicit operator approval.
