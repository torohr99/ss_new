# Phase 24 — production launch and operational acceptance

**Status:** In progress — dependency remediation and smoke checks passed; automated backup restore/cleanup complete; UptimeRobot `/api/status` checks and email notifications operator-confirmed; staging proxy-header validation passed; API source branch corrected; temporary diagnostics disabled/removed and endpoint 404 verified; post-maintenance database verification and remaining launch-acceptance gates pending.  
**Branch:** `phase24-staging-smoke-and-launch-checklist`  
**Production policy:** read-only inspection is allowed for this work. No production deployment, variable access/change, migration, restart, load test, or destructive restore is authorized by this document.

## Current acceptance snapshot — 2026-12-12 (authoritative over earlier baseline notes)

- Production dependency remediation is deployed on `main` commit `78f7f7dad3b3281059976d91a16aad659e4181e8`; production smoke run #48807891091 passed on that commit.
- Staging smoke run #48796591055 passed on staging commit `032f60d8a044b708363b255eac4fe455c918594e`; subsequent API deployment provenance is now corrected. The operator changed the staging API service's source branch to `staging` and redeployed. Railway confirms the API source configuration is `torohr99/ss_new` / `staging`, with a successful 2/2 deployment of commit `2fcc623b359afdabec81a1936dd01980a15bab74`. PR #110 was subsequently merged into `staging` at `700302633ff3bd64642a9008dae52112bf214bc8`; it is documentation-only, so no application-code promotion is implied by that merge.
- The December 11 automated R2 backup was downloaded, SHA-256 verified, decrypted, and successfully restored into an isolated PostgreSQL 18 database (pg_restore exit code 0). Structural validation found all 28 expected public tables, 98 indexes, 236 constraints, 13 Prisma migration records, no invalid/unvalidated constraints, and a ready PostgreSQL server. A first representative-count query failed because mixed-case identifiers were not preserved through PowerShell/Docker argument quoting; rerunning SQL over standard input resolved this. After ANALYZE, representative exact counts were User 62, Post 4, Comment 2, Friendship 2, Block 0, FantasyLeague 2, FantasyTeam 20, FantasyDraftPick 300, FantasyPlayer 935, GameMessage 9,205, Notification 11, Report 1, Team 127, GameChatDiscipline 0, and UserBadge 0. A separate harmless User count read returned 62. The restore validation gate is complete. On December 11 the operator removed the disposable Docker container and plaintext `restore.dump`; verification showed no matching container and `Test-Path` returned `False`. The encrypted `.dump.age` artifact remains present at its original 1,547,665-byte size.
- Both PostgreSQL services reported the scheduled Railway security update for CVE-2026-116304 (high), during Saturday 10:00–Sunday 18:00 UTC. At the December 12 read-only check the maintenance window was in progress; production and staging PostgreSQL remained online, each with one unresolved warning and no recent failed deployment. Verify both databases and their API dependency checks after the window closes Sunday at 18:00 UTC. Do not restart either database to clear the notice.
- The operator confirms the production UptimeRobot `/api/status` monitor has completed many successful checks, is routed to the operator's email, and has previously delivered notifications received by the operator. No artificial production outage was induced.
- Source review confirms profile images are intentionally served publicly by the Media Worker, while post images require an authenticated API privacy check and a short-lived signed Worker read. The operator must explicitly accept public-by-URL profile-image behavior. Profile-image cache invalidation is data-center-local; with the current 24-hour cache lifetime, deletion may remain visible in another data center until that cache entry expires.
- The auth-token implementation writes hashes for newly issued tokens, but legacy plaintext token columns and compatibility fallback reads remain. Do not remove them until the backfill/expiry/rollout state is verified and a staged migration plan is approved.
- Proxy trust remains `trust proxy = 1`. The operator configured the staging-only diagnostic settings and completed six normal/forged request pairs (12 requests total). All returned HTTP 200 with `Cache-Control: private, no-store`; both API replicas were reached. In every pair, Express `expressIp` and `expressIps` remained `152.233.30.104`; the forged forwarding values did not control Express's interpreted client IP. Keep `trust proxy = 1`; do not broaden the trust setting. The operator subsequently disabled `PROXY_DIAGNOSTICS_ENABLED`, deleted `PROXY_DIAGNOSTICS_KEY`, redeployed staging API, and confirmed `/__internal/proxy-diagnostics` returns HTTP 404. Temporary diagnostic exposure is closed. No variable values were accessed.
- A fresh read-only Railway environment check confirms production API 2/2, Worker/Postgres/Redis online, and the backup cron's December 12 execution succeeded at 06:01:32 UTC. Staging API 2/2 and Worker/Postgres/Redis are online. Neither environment had a failed deployment in the inspected 24-hour window. Each Postgres service still reports one warning. The current staging environment-status response has no pending work and the environment inventory reports `staged: null`; the earlier empty-summary pending-patch discrepancy is no longer present.
- No Railway variable values were accessed for this work. No staging Railway patch is currently staged.

The dated history below records the sequence of earlier work. Where an earlier baseline statement conflicts with this snapshot or a later dated addendum, this snapshot and the latest dated evidence take precedence.

## 1. Phase objective and exit criteria

Phase 24 converts the tested staging platform into a controlled, supportable production service. It does not certify million-user capacity; Phase 25 owns progressive scale-out.

Exit requires:
1. Production and staging service/deployment inventory reviewed without exposing secret values.
2. API, frontend, worker, PostgreSQL, Redis, media, and backup monitoring coverage with tested notification delivery and documented owners.
3. Explicit production SLOs, error budgets, alert thresholds, escalation and incident runbooks implemented (not merely written).
4. A recent encrypted offsite backup decrypted and restored into an isolated PostgreSQL target; schema and representative data validated.
5. Security/privacy residuals reviewed, remediated or explicitly accepted by the operator; no unreviewed critical/high dependency findings.
6. Release provenance, migration sequencing, staging acceptance, production smoke tests, rollback criteria, and go/no-go approval documented.
7. Operator-approved launch traffic/concurrency and monthly spend ceilings; no scale-up based solely on synthetic VUs.

## 2. Read-only baseline inventory (2026-12-11)

### Railway service state

Read-only Railway environment status was checked for both projects. No variables or variable values were accessed.

| Environment | Service | Observed state | Notes |
|---|---|---|---|
| Production | SportSmack API | 2/2 online | No recent failed deployments in the 24-hour status window |
| Production | SportSmack Worker | Online | No recent failed deployments |
| Production | PostgreSQL | Online | One unresolved Railway warning; details not inspected |
| Production | Redis | Online | No recent failed deployments |
| Production | database-backup cron | Last execution succeeded 2026-12-11 06:04:21 UTC | Separate encrypted R2 backup service |
| Staging | API | 2/2 online | No recent failed deployments |
| Staging | Worker | Online | No recent failed deployments |
| Staging | PostgreSQL | Online | One unresolved Railway warning; details not inspected |
| Staging | Redis | Online | No recent failed deployments |

The staging environment reports one pre-existing staged Railway patch with an empty change summary. It was not inspected, accepted, discarded, or modified because it may contain configuration changes and the operator has reserved all variable/configuration inspection. Confirm its intended disposition in the Railway dashboard before any future environment patch is committed.

Both environments' PostgreSQL service-volume backup listings returned no Railway-native volume backups. This does **not** mean the production database has no backups: production has a separate scheduled `database-backup` service which most recently reported a successful cron execution. That R2 workflow's own `BACKUP_VERIFIED` marker verifies upload/download byte equality, not decryption or database restoration. The isolated restore gate below remains open.

### Observability coverage

- Production Railway dashboard has seven items covering disk, project usage, CPU, logs, network egress, memory, and backup logs. No metric monitor is attached to those items.
- Staging Railway dashboard has CPU and memory items only; neither has a monitor.
- Existing production UptimeRobot check targets `/health` at a five-minute interval. This is process liveness only; it does not verify PostgreSQL or Redis.
- The existing production smoke workflow runs hourly against production and verifies `/api/status`, security headers, authorization denials, and CSRF/origin behavior. It is not a frontend browser journey.
- Railway threshold monitors are plan-dependent and were unavailable in the current Hobby plan during prior review; do not upgrade the plan just to make the checklist appear complete.
- The initial SLO and alert thresholds are defined in the Phase 23 roadmap. They are objectives until alert coverage and delivery are actually configured and verified.

### Deployment provenance

At inventory time, the production API and Worker latest successful deployment records both identified commit `3082c8b4f357c50a3b5a964658aeb1a989acbc22` on `main`; staging API latest successful deployment identified commit `6199603d68d7856dc99230a4c8f812192d645d78` on `staging`. These are read-only deployment metadata observations, not a statement that production should be promoted to staging's latest code. The production branch remains separate.

## 3. Work completed in this Phase 24 start

- [x] Confirm Phase 23 documentation PR #95 merged into staging at `163cfde5df2e6fb2be39d2cbd8e62662491ee76e`; all backend, frontend, and Cloudflare Worker CI jobs passed.
- [x] Inventory production and staging service states, replica counts, recent failures, dashboard items, and deployment provenance without accessing Railway variables.
- [x] Identify monitoring gaps: no Railway metric monitors; current external uptime monitor checks process liveness only; frontend and dependency-aware external checks are not independently verified.
- [x] Confirm the production backup cron last execution succeeded at 2026-12-11 06:04:21 UTC.
- [x] Inspect the backup implementation and its documented recovery procedure. The archive is encrypted to an age public recipient, uploaded to private R2, downloaded, and byte-compared.
- [x] Prepare a staging-only smoke workflow which waits for PostgreSQL/Redis dependency readiness, runs the existing security smoke suite, and verifies the staging frontend responds.
- [ ] Merge the Phase 24 staging-smoke PR after all required checks pass; then verify the workflow runs against the live staging deployment.
- [ ] Add a second external uptime monitor for `/api/status` and verify it alerts on dependency failure without inducing a production outage.
- [ ] Complete an isolated restore from an actual encrypted R2 backup using the operator's offline age identity.
- [ ] Review the unresolved security and configuration findings below.
- [ ] Implement or document a workable alerting path for API 5xx/latency, worker/queue health, backup freshness, media Worker failures, and frontend availability.
- [ ] Complete production go/no-go review; this requires a separate explicit approval and is not authorized by the current phase work.

## 4. Security and privacy review — outstanding evidence

These findings are carried forward from earlier audits and must not be silently treated as resolved:

1. **Legacy authentication-token columns:** current hash-first/hash-only token handling and expiry improvements are present, but the older plaintext token columns and compatibility fallback reads were intentionally retained during rollout. Confirm production migration and rollout state without exporting token values. Removing columns or fallback reads requires a separate migration plan, staging validation, and explicit production migration approval.
2. **Proxy/client-IP trust:** `trust proxy = 1` remains in code. Validate the Railway public-edge chain in staging with normal and deliberately forged forwarding headers before changing rate-limit identity. Do not increase trust or guess a CIDR.
3. **Vercel/Railway origin configuration:** exact production URL variable scopes/values were not independently inspected. The operator retains control of all variable values; confirm names/scopes and intended origins privately in the provider dashboards without pasting values into chat.
4. **Legacy/unused credentials:** older API-side R2/backup credential names may be unused. Do not inspect or remove variables as part of this work; the operator must decide whether to map consumers and approve any cleanup.
5. **Media Worker live adversarial validation:** CI adversarial tests exist, but deployed negative-path validation and Worker-specific alerting/observability are not established by this inventory.
6. **Logging:** allowlisted error metadata is implemented. Continue to guard against future logging of request bodies, cookies, bearer tokens, raw auth tokens, connection strings, or provider payloads.
7. **Railway Postgres warnings:** one unresolved warning was reported for each environment. Its details have not been inspected. Resolve or explicitly classify both before launch sign-off.

## 5. Recovery and backup acceptance

### Prior manual restore — successfully completed November 11, 2026

The earlier Phase 21 manual offsite backup exercise is already complete and does not need to be repeated:

- A PostgreSQL custom-format dump was encrypted with age v1.3.2, uploaded to private Cloudflare R2, downloaded, decrypted, and restored into the isolated Docker/PostgreSQL database `sportsmack_offsite_restore_20261111` (local port 49741).
- The user confirmed restored row counts matched the source. The recorded checks included 28 tables, schema, migrations, foreign keys, indexes, and representative row counts: User 62, Post 3, Comment 2, FantasyLeague 2, FantasyTeam 20, and GameMessage 7,566.
- The Windows private identity was created at `%APPDATA%\\age\\sportsmack-backup-identity.txt`; its filesystem permissions were restricted to SYSTEM, Administrators, and the user's Windows account. It is the decryption key for backups encrypted to the matching public recipient.

This prior success proves the original manual backup artifact could be restored. It does **not** yet prove the newer automated Railway backup artifact can be restored. The remaining acceptance task is one restore of a recent scheduled artifact produced by the current `database-backup` service.

Production backup workflow:
- Separate Railway `database-backup` cron has `BACKUP_VERIFIED` log markers on seven consecutive daily runs from December 5 through December 11, 2026. The December 11 marker was logged at 06:04:23 UTC; Railway reported the cron execution succeeded at 06:04:21 UTC.
- The backup script runs `pg_dump`, validates the custom-format archive with `pg_restore --list`, encrypts using age, uploads to private R2, downloads the object, and verifies exact byte/size/SHA-256 equality.
- The separate backup service's successful run is not proof that the offline private age identity is available or that the archive restores.

Required automated-artifact restore:
1. Operator downloads a recent encrypted `.dump.age` object from the private R2 bucket `sportsmack-db-backups`, under `database-backups/`, to the trusted Windows machine. The most recent successful automated backup run is currently December 11, 2026.
2. Operator reuses the existing offline age identity at `%APPDATA%\\age\\sportsmack-backup-identity.txt`; do not generate a new identity unless the original is missing. Never upload or paste the identity/passphrase into ChatGPT, GitHub, or Railway.
3. Decrypt to a protected local file with restrictive permissions.
4. Restore into a disposable Docker PostgreSQL instance of a compatible major version, never production.
5. Verify `pg_restore --list`, schema/table presence, representative row counts, and application-level read checks.
6. Destroy the disposable database and securely remove plaintext dump files after evidence is recorded.

Do not run restore against a production or staging database. The restore test should use a separate local or isolated temporary database and must not overwrite an existing database.

## 6. Initial constrained-launch SLOs and response targets

These are the Phase 23 starting objectives; Phase 24 must make their telemetry, routing, ownership, and response procedures real.

| Signal | Objective / trigger | Action |
|---|---|---|
| API monthly availability | 99.9% objective; 43.8-minute monthly error budget | Track monthly; incident review for sustained outage |
| API/feed latency | p95 ≤500 ms; p99 ≤1,000 ms | Warn p95 >500 ms for 10 min; investigate p99 >1,000 ms for 10 min |
| API 5xx | <0.5% rolling 5 min | Escalate >1% for 5 min with adequate request volume |
| Socket disconnects | <5% unexpected disconnects per 5 min | Alert >5%; investigate reconnect p95 >5 sec |
| PostgreSQL connections | <80% configured maximum | Warn >80% for 10 min |
| PostgreSQL pool acquisition | p95 <50 ms | Alert >50 ms for 5 min or persistent queue >10 |
| Redis | Dependency PING successful | Escalate sustained dependency failure >1 min |
| Worker queue age | Oldest latency-sensitive job <5 min | Warn >5 min; escalate >15 min; instrument if not available |
| Backup freshness | At least one verified backup within 26 hours | Escalate missed/failed scheduled run |
| Monthly spend anomaly | Baseline two-project Railway usage $9.53 | Warn >150% (~$14.30); critical review >200% (~$19.07) |

The $9.53 figure is a historical usage baseline, not a user-approved budget ceiling or a forecast. The operator must approve a monthly spend ceiling before production scale-up. Alert thresholds should be tuned after observing representative production traffic and must include a minimum request count to avoid noise.

## 7. Release and rollback acceptance

Before any production release:
- CI passes on the exact commit to be released.
- Staging deployment SHA is recorded and its staging smoke workflow passes.
- Database migration is reviewed for expand/contract compatibility, locking, runtime, and rollback/recovery; migrations are never run automatically as a side effect of merge.
- Backup freshness is verified and a recent isolated restore has passed.
- Rollback target and rollback procedure are documented; schema changes must remain compatible with the rollback application version.
- Production smoke workflow and post-deploy manual checks are ready.
- Operator explicitly approves the production release, maintenance window if needed, and any migration.
- Production API, Worker, Postgres, Redis, backup service, frontend, and media Worker are checked after release.

The December 11 dependency-only production deployment was explicitly approved by the operator. Its configured pre-deploy `npx prisma migrate deploy` step found 10 migrations and reported `No pending migrations to apply.` Any future production deployment or migration still requires explicit operator approval.

## 8. Next operator actions

1. In Railway's dashboard, review the unresolved Postgres warning for production and staging and report the warning title/category only; do not share variables or values.
2. Review the staged-but-uncommitted staging environment patch in Railway's pending-changes view. Do not accept it or expose variable values; report whether it is intentionally pending or can be discarded.
3. The operator reports the production UptimeRobot `/api/status` monitor has been added alongside `/health`; verify its first successful check and notification contact in UptimeRobot. Do not simulate an outage.
4. On the trusted Windows machine, verify `docker --version`, `age --version`, and `Test-Path (Join-Path $env:APPDATA 'age\\sportsmack-backup-identity.txt')`. Do not send the identity or passphrase. The previous manual restore used Docker successfully; this only confirms the tools and identity are still present.

These are the only user actions needed to unblock the next concrete Phase 24 tasks. No secret or variable values are requested.

## 9. Phase 24 completion rule

Phase 24 is complete only after monitoring and alert delivery are verified, an isolated restore has passed, security residuals are resolved or explicitly accepted, release/rollback procedures are rehearsed, and the operator approves the constrained production launch. Passing CI and having healthy services alone do not constitute launch approval.


## 2026-12-11 — staging smoke and production security follow-up

### Staging smoke automation is live and has passed

- PR [#96](https://github.com/torohr99/ss_new/pull/96) merged to staging at `a9944e9dbdfd270a4981254ecd6fae737f9ffbb4`, adding the staging API/frontend smoke workflow.
- PR [#98](https://github.com/torohr99/ss_new/pull/98) merged at `15e7f04bd8f1600dd17263318d67d2e4dd4f8448`, adding pull-request triggering plus explicit production-dependency audit and full-tree advisory reporting.
- Staging smoke run [#48792400658](https://github.com/torohr99/ss_new/actions/runs/48792400658) passed: API readiness (PostgreSQL and Redis), all existing backend smoke assertions, and staging frontend HTTP 200.
- Staging smoke run [#48792571815](https://github.com/torohr99/ss_new/actions/runs/48792571815) also passed, including `npm audit --omit=dev` with zero vulnerabilities and the same API/security/frontend checks.
- The full dependency-tree audit in run #48792571815 still reports one high-severity **development-only** transitive `minimatch` finding at 11.0.5. The production-only dependency tree is clean. Draft PR [#99](https://github.com/torohr99/ss_new/pull/99) proposes pinning `minimatch` to 11.0.12; the backend lockfile must be regenerated and pushed before CI/merge. Do not use `npm audit fix --force`.

### Critical distinction: merged staging code is not yet running on staging API

The latest Railway staging API deployment record is still commit `6199603d68d7856dc99230a4c8f812192d645d78`, created 2026-12-09 23:06 UTC. It predates the Phase 23 dependency fix and the current staging branch. The successful staging smoke workflow exercised the **currently deployed** API and frontend; its local CI install used the patched repository lockfile, but it did not prove that the Railway API runtime is running the patched dependencies.

After PR #99's lockfile is committed and merged, the operator must trigger/allow a staging API deployment from the latest `staging` branch, then verify Railway's deployment metadata shows the intended staging commit and rerun the staging smoke workflow. Do not call the staging runtime patched until that deployment is confirmed.

### Production dependency patch is prepared but deliberately not deployed

The current production API deployment is commit `3082c8b4f357c50a3b5a964658aeb1a989acbc22`. Its backend lockfile resolves Engine.IO 6.6.11 and `ws` 8.21.3; these are within the high-severity vulnerable ranges previously identified. Production-only audit has not been rerun against the live deployed artifact, so treat the production runtime as **not yet remediated**.

PR [#97](https://github.com/torohr99/ss_new/pull/97) proposes the exact Engine.IO/`ws` dependency patch already validated in staging CI. Its backend, frontend, Worker CI and Vercel preview checks passed. It targets `main` and remains open by design. **No merge or production deployment is authorized until the operator explicitly approves it.** After staging runtime validation, the production PR can be updated with the full-tree `minimatch` fix if appropriate, then held for approval.

### Production smoke and backup evidence

- The existing hourly production smoke workflow run [#48677676582](https://github.com/torohr99/ss_new/actions/runs/48677676582) completed successfully against the current production deployment.
- The production backup service has `BACKUP_VERIFIED` markers for seven consecutive daily runs, Dec 5–11. This verifies encrypted-object upload/download equality, not decryption or PostgreSQL restore.

### Operator gates remain

1. Regenerate and push the backend lockfile for draft PR #99.
2. Trigger/allow staging API deployment from the latest `staging` branch after the lockfile PR merges; verify deployed commit and smoke run.
3. Add a production UptimeRobot check for `/api/status` alongside existing `/health`.
4. Review the single unresolved PostgreSQL warning in each Railway environment and the staged-but-uncommitted staging patch in the Railway dashboard. Do not share or inspect variable values.
5. Complete the isolated restore using the offline age identity.
6. Explicitly approve or defer production PR #97; no production merge/deploy has been made.

## 2026-12-11 — prior restore history and PostgreSQL warning investigation

### Previous manual restore confirmed

The Phase 21 manual offsite backup/decrypt/restore exercise was successfully completed on November 11, 2026, as described in Section 5. This is historical evidence and should not be marked as outstanding or repeated. The separate Phase 21.10.1 automated-backup restore requirement remains because the scheduled Railway backup service was introduced after the manual restore.

### Current PostgreSQL service warning investigation

Railway's environment health API continues to report exactly one active warning on each PostgreSQL service, zero critical notifications, and zero failed/crashed deployments in the last seven days. Both PostgreSQL services are online.

Read-only metrics:
- Production Postgres disk use is approximately 0.250 GB against a 500 MB Railway volume; memory approximately 0.126 GB.
- Staging Postgres disk use is approximately 0.403 GB against a 5,000 MB volume; memory approximately 0.085 GB average over the last 24 hours.

Log review:
- Staging Postgres logs contain a Tini subreaper warning immediately after the operator-approved December 10 restart. PostgreSQL then reported `database system is ready to accept connections`; the later `/api/status` check confirmed PostgreSQL and Redis readiness.
- Production Postgres logs contain client connection resets and SSL unexpected EOF entries, consistent with client connections closing/resetting; no evidence of database corruption or a recent failed Postgres deployment was found.
- The Railway environment-status interface exposes the warning count but not the notification title/body, and no notification-detail endpoint is available through the connected read-only interface. Therefore the exact source of the two active Railway warnings remains **unconfirmed**; do not attribute them to Tini or disk usage without the actual notification details.

Operator follow-up: open each Postgres service's Notifications/Issues area in Railway and capture the warning title and description only (no variables or secrets). Do not restart or modify either database to clear a warning.

## 2026-12-11 — remediation merges and staging runtime deployment

- PR #99 merged to `staging` at `e033f821f263fabb07864771caebf05c4f770ab2`. Its staging smoke job passed both `npm audit --omit=dev` (zero findings) and the full dependency-tree audit (zero findings).
- PR #100 merged to `staging` at `ed8323f8c9379c2f87a402e40e292d7982687640`; PR #102 merged the prior manual restore and Postgres-warning findings into the checklist.
- The staging API and Worker were explicitly reconnected to `torohr99/ss_new` branch `staging`. This corrected a discovered staging Worker source-branch drift: it had been following `main`. Both services now track `staging`.
- Staging API deployment `77144e07-b718-4bab-92e6-0e34526cf8b7` and Worker deployment `a678eae7-1290-4211-b81e-c7b940975921` completed successfully on commit `ed8323f8c9379c2f87a402e40e292d7982687640`. API is 2/2 online and the Worker is online.
- The push smoke run #48794999914 passed dependency readiness, production/full-tree audits, backend security smoke tests, and staging frontend reachability. It was triggered at the staging merge commit; a second run is being triggered after the new Railway API deployment to verify the updated live runtime specifically.
- PR #97 merged to `main` at `ae633acb84090f66ff8d623efe7b70ba68bc122c`, applying Engine.IO 6.6.13, `ws` 8.23.2, and `minimatch` 11.0.12. Its backend, frontend, and Worker CI passed. Production API/Worker/backup deployments completed on this commit; production API and Worker were online afterward.
- PR #101 removed an accidentally carried staging-only test script from the production package manifest. It merged to `main` at `78f7f7dad3b3281059976d91a16aad659e4181e8`; the follow-up production API/Worker/backup deployment is in progress and must be confirmed healthy before calling production remediation fully live.
- Production deployment logs showed two blocked CORS requests from a Vercel preview origin. These are expected denials under the production origin policy; do not add that preview origin to production CORS merely to quiet the log.

## 2026-12-11 — latest deployed remediation and post-deploy staging validation

### Dependency security is now patched on both deployed branches
- PR #99 merged to `staging` and its staging smoke workflow reported zero vulnerabilities in both `npm audit --omit=dev` and the complete dependency tree.
- PR #97 merged to `main`, applying Engine.IO 6.6.13, `ws` 8.23.2, and `minimatch` 11.0.12. The production backend, frontend, and Worker CI jobs passed.
- PR #101 removed a staging-only test script that had been unintentionally included in the production manifest. The final production deployment is commit `78f7f7dad3b3281059976d91a16aad659e4181e8`.
- Production API, Worker, and backup service deployments on that commit all completed successfully. Railway reports API 2/2 online, Worker online, PostgreSQL online, Redis online, and backup cron ready. Production API runtime logs contained no error-level entries after this deployment.
- The production pre-deploy migration command found 10 migrations and explicitly reported `No pending migrations to apply.` No database schema change was included in these dependency-only PRs.
- Production lockfile now resolves Engine.IO 6.6.13, `ws` 8.23.2, and `minimatch` 11.0.12.

### Staging runtime deployment and smoke test are now verified
- The staging API and Worker both deploy from the `staging` branch. The Worker had been following `main`; this source-branch drift was corrected.
- Staging API and Worker both successfully deployed commit `ed8323f8c9379c2f87a402e40e292d7982687640`. API is 2/2 online; Worker is online.
- Post-deployment staging smoke run [#48796174392](https://github.com/torohr99/ss_new/actions/runs/48796174392) passed every step: production-only audit, complete dependency-tree audit, API/PostgreSQL/Redis readiness, backend security smoke tests, and frontend reachability.
- The staging smoke log explicitly reports zero vulnerabilities for `npm audit --omit=dev` and no advisories in the complete dependency tree.

### Production dependency-health monitor
- Operator reports that the UptimeRobot monitor for `https://ssnew-production.up.railway.app/api/status` has been added alongside the existing `/health` monitor. Alert delivery/notification contact has not yet been independently tested.

### Automated backup artifact selected for the remaining restore drill
- The most recent scheduled artifact is `s3://sportsmack-db-backups/database-backups/sportsmack-production-20261211T060417Z.dump.age`.
- Its encrypted size was 1,547,665 bytes and SHA-256 was `ef9fe65aceb0844ee1902c1133083971be292a2b31d0d6a7a7ee596a104761df`.
- The backup job logged `BACKUP_VERIFIED` after downloading the object and matching it byte-for-byte. This still does not replace the automated-artifact decrypt-and-restore drill.

### Remaining known infrastructure warnings
- Railway still reports one warning (zero criticals) on each PostgreSQL service. The read-only interface does not expose the notification details. The actual warning title/body is still needed from the Railway dashboard; do not infer that the Tini log warning is the notification.
- The staging environment still has an empty-summary staged patch from December 9. It has not been accepted or discarded. Review it in the dashboard before changing it.

### Current release status
- Dependency security patch is deployed in production and staging; both environments report their services online.
- This does not authorize a broad launch. Phase 24 still requires the automated-artifact restore, confirmation/response path for PostgreSQL warnings, alert delivery verification, final security residual review, rollback rehearsal, and operator go/no-go for constrained launch.

## 2026-12-11 — automated backup restore preflight and final acceptance review

### Automated backup artifact: download and decryption completed; restore pending

The operator downloaded the December 11 scheduled object from private R2 and verified its SHA-256 against the backup service's BACKUP_VERIFIED evidence:

- Object: s3://sportsmack-db-backups/database-backups/sportsmack-production-20261211T060417Z.dump.age
- Encrypted size: 1,547,665 bytes.
- SHA-256: ef9fe65aceb0844ee1902c1133083971be292a2b31d0d6a7a7ee596a104761df (exact match).
- The existing offline age identity at %APPDATA%\age\sportsmack-backup-identity.txt is present and was used successfully to decrypt the object.
- Decrypted local custom-format dump: C:\SportSmackBackups\automated-restore-test\restore.dump, 1,547,097 bytes.

Download, hash verification, and decryption are complete. The isolated Docker PostgreSQL restore, archive listing, schema/table checks, representative row counts, and application-level read validation are still pending. Do not mark the automated restore gate complete until those checks pass. The restore target must remain a disposable local container bound only to localhost; never use production or staging.

### PostgreSQL scheduled security maintenance identified

The operator confirmed that both production and staging PostgreSQL services show the same Railway notification: Security update scheduled: CVE-2026-116304 (high). Railway says it will automatically update the database during its maintenance window, Saturday 10:00 through Sunday 18:00 UTC, taking a snapshot first.

This replaces the earlier unknown-warning classification. It is a scheduled provider security update, not evidence of current database failure. Do not restart or modify either database to clear the notification. After the maintenance window, verify both PostgreSQL services return online, API dependency health reports PostgreSQL and Redis OK, and the production/staging smoke checks pass. Railway's snapshot does not replace the independent offsite backup restore gate.

### Post-deployment smoke evidence refreshed

- Production smoke run #48807891091 passed on the exact production commit 78f7f7dad3b3281059976d91a16aad659e4181e8.
- Staging smoke run #48796591055 passed on staging commit 032f60d8a044b708363b255eac4fe455c918594e.
- Read-only Railway status shows production and staging APIs 2/2 online, both Workers online, both PostgreSQL services online, and Redis online in both environments. No recent failed deployments were reported in the inspected 24-hour window.
- The production dependency remediation is deployed; the staging post-deploy smoke suite reports zero vulnerabilities in both the production dependency tree and the full dependency tree.

### Security residual review — no unapproved changes made

- Reverse-proxy trust remains trust proxy = 1; the staging-only normal/forged-forwarding-header diagnostic and cleanup evidence must be confirmed before accepting this setting.
- Authentication token writes use hashes, but legacy plaintext token columns and compatibility fallback reads remain. Any final removal requires expiry/backfill evidence and a separately reviewed migration.
- Media Worker source and adversarial CI tests include signed post-image reads and private/no-store behavior. Real-R2/deployed-runtime validation and the remaining cache/deletion semantics decision are not yet accepted.
- Structured logging helpers use safe metadata, but the final sensitive-data logging review remains an acceptance item.
- The operator reports the production UptimeRobot /api/status monitor has been added. First successful check and notification recipient/delivery are not independently verified.
- The staging environment still has the December 9 empty-summary staged patch. It remains untouched pending operator review; do not accept or discard it without confirmation.

### Updated remaining Phase 24 gates

1. **Automated backup restore and validation complete.** Exact representative counts and harmless User read passed. Operator cleanup of the local plaintext dump and disposable container remains; retain the encrypted R2 backup.
2. After Railway's CVE maintenance window, verify both PostgreSQL services and application dependency health; retain the Railway snapshot as an additional recovery layer, not a substitute for R2 restore validation.
3. Verify UptimeRobot /api/status first successful check and notification routing without simulating an outage.
4. Complete or explicitly accept the proxy trust, legacy auth-token, media Worker, public-image, cache/deletion, and logging residuals.
5. Review the empty-summary staging patch in Railway without inspecting or sharing variable values; decide whether it is intentionally pending or safe to discard.
6. Rehearse release/rollback procedures in staging, including migration compatibility and recovery criteria.
7. Approve explicit constrained-launch traffic/concurrency and monthly spend ceilings, then record operator go/no-go. No broad launch or production load test is authorized by this checklist.

### 2026-12-11 — automated backup isolated restore performed

- Automated backup object: `s3://sportsmack-db-backups/database-backups/sportsmack-production-20261211T060417Z.dump.age`.
- Encrypted object SHA-256 independently matched the downloaded file: `ef9fe65aceb0844ee1902c1133083971be292a2b31d0d6a7a7ee596a104761df`.
- The operator decrypted the object using the existing offline age identity. The private identity was not uploaded or shared.
- Restored successfully with `pg_restore --no-owner --no-acl --exit-on-error` into disposable local Docker PostgreSQL 18 database `sportsmack_automated_restore_20261211`; command exit code was 0.
- Structural checks: 28 public tables, 98 indexes, 236 constraints, 13 `_prisma_migrations` records, zero invalid/unvalidated constraints, and `pg_isready` accepting connections.
- The migration history includes the expected completed/rolled-back records; latest completed migration is `zzzz_20261129182500_add_game_chat_discipline`.
- The initial representative row-count SQL failed because the mixed-case quoted identifiers were lost in the PowerShell-to-Docker command argument path. No evidence indicates a restore failure. Exact row counts and a harmless read are still required before the recovery gate can be marked complete.
- Keep the disposable container and plaintext dump until final validation is recorded. Then remove the local plaintext dump and container; retain the encrypted R2 backup.

### 2026-12-11 — refreshed read-only Railway status

- Production: API 2/2 online; Worker, PostgreSQL, Redis online; database-backup service ready. No failed deployments in the 24-hour inspection window.
- Staging: API 2/2 online; Worker, PostgreSQL, Redis online. No failed deployments in the 24-hour inspection window.
- One unresolved warning remains on each PostgreSQL service; neither was changed or restarted.
- Staging pending patch `a3f44d51-ced4-4ff2-b683-05822ad3f7ef` remains staged with an empty changes list. It was not inspected for variable values, accepted, discarded, or modified.
- No Railway variable values were accessed.


### 2026-12-11 — automated backup restore validation completed

- Ran `ANALYZE` on the isolated restored database, then exact `COUNT(*)` queries and a separate harmless User count read.
- Representative exact counts: User 62; Post 4; Comment 2; Friendship 2; Block 0; FantasyLeague 2; FantasyTeam 20; FantasyDraftPick 300; FantasyPlayer 935; GameMessage 9,205; Notification 11; Report 1; Team 127; GameChatDiscipline 0; UserBadge 0.
- The separate harmless User read returned 62. Empty Block, GameChatDiscipline, and UserBadge tables are valid restored tables, not missing schema.
- Combined with successful pg_restore exit code 0, all 28 tables, indexes/constraints, migration records, zero invalid constraints, and accepting server, the automated backup isolated-restore validation gate is **complete**.
- The operator must still remove local plaintext `restore.dump` and the disposable Docker container after confirming no further local inspection is needed. Retain the encrypted R2 object and offline age identity.


## 2026-12-11 — backup cleanup, uptime check confirmation, and refreshed infrastructure baseline

- **Automated backup restore cleanup is complete.** The operator removed disposable Docker container `sportsmack-automated-restore-20261211` and deleted the local plaintext `restore.dump`. The post-cleanup check showed no matching container and `Test-Path` returned `False`. The encrypted R2 backup remains present locally at 1,547,665 bytes; the offline age identity was retained. No production or staging database was used for the restore.
- **UptimeRobot dependency-health monitor:** the operator confirms the production `/api/status` monitor has completed many successful checks. This closes the first-successful-check evidence gap. Notification contact/recipient, alert routing, and actual alert delivery remain unverified; no outage was simulated.
- **Fresh read-only Railway status:** production API 2/2, Worker online, PostgreSQL online, Redis online, and backup cron ready; staging API 2/2, Worker online, PostgreSQL online, Redis online. No failed deployments were reported in the 24-hour window. Each PostgreSQL service still reports one warning and zero criticals.
- **Deployment provenance:** production API, Worker, and backup service latest successful deployments are on `main` commit `78f7f7dad3b3281059976d91a16aad659e4181e8`. Staging API and Worker latest successful deployments are on `staging` commit `ed8323f8c9379c2f87a402e40e292d7982687640`. The later PR #108 merge is documentation-only and does not change those runtime SHAs.
- **Production resource observation:** read-only 24-hour metrics returned 289 samples. PostgreSQL disk usage was stable at approximately 0.249643 GB against its 0.5 GB volume (about 50%); average memory was approximately 0.126 GB. This is not an immediate capacity alarm, but disk growth should be monitored. API memory peaked at approximately 0.322 GB at the service metric level during the sampled window. No resource changes were made.
- Railway's staging environment-status response reports pending item `a3f44d51-ced4-4ff2-b683-05822ad3f7ef` with an empty changes list, but the separate environment inventory reports `staged: null`. Treat this as an unresolved status discrepancy and verify it in the Railway dashboard before any future configuration action. It was not inspected for variable values, accepted, discarded, or modified. No Railway variable values were accessed.
- Direct browser retrieval of the public API endpoints was unavailable in the current inspection path; this is not treated as an API outage. UptimeRobot's successful checks and Railway's live service state are the evidence recorded above.


## 2026-12-11 — proxy diagnostics enabled; monitoring confirmation; staging deployment provenance review

- **UptimeRobot:** the operator confirms the production `/api/status` monitor has completed repeated successful checks, is routed to their email, and has previously delivered notifications they received. Monitoring check success and notification delivery are accepted as operator-confirmed. No production outage was simulated.
- **Proxy diagnostic preparation:** the operator added `PROXY_DIAGNOSTICS_ENABLED` and `PROXY_DIAGNOSTICS_KEY` to the staging API service and reports that it redeployed successfully. The variable values were not accessed. Source review of deployed commit `78f7f7d` confirms `/__internal/proxy-diagnostics` is guarded by `PROXY_DIAGNOSTICS_ENABLED=true`, exact `RAILWAY_PROJECT_NAME=SportSmack-Staging`, a key at least 32 bytes, and an exact `X-Proxy-Diagnostics-Key` request header. The response is limited to socket remote address, X-Real-IP, X-Forwarded-For, Express `req.ip`, and `req.ips`, and sets `Cache-Control: private, no-store`.
- **Live proxy test not yet complete:** the diagnostic key must remain private. The operator must run normal and forged-header probes locally and share only the response fields and replica IDs, never the key. After evidence is captured, disable `PROXY_DIAGNOSTICS_ENABLED`, remove `PROXY_DIAGNOSTICS_KEY`, redeploy, and verify the endpoint returns 404. Do not change `trust proxy = 1` until the measurements are reviewed.
- **Staging API branch drift:** Railway's latest staging API deployment record is commit `78f7f7dad3b3281059976d91a16aad659e4181e8` with deployment metadata branch `main`, whereas the staging Worker is on `ed8323f8c9379c2f87a402e40e292d7982687640` / `staging`. The API service configuration returned repository/root directory but did not expose a branch field. Verify the API service's configured source branch in Railway and restore `staging` if necessary. Do not treat the latest API deploy as staging-branch aligned until verified.
- **Current staging runtime health:** API 2/2 online, Worker online, PostgreSQL online, Redis online; zero recent failed deployments in the inspected 24-hour window. PostgreSQL still has one unresolved warning. No Railway variables or values were accessed. No staged Railway patch was committed or modified.


## 2026-12-12 — proxy validation passed; staging provenance corrected

The operator corrected the staging API service source branch to `staging` and redeployed. Railway's read-only inventory now reports source `torohr99/ss_new`, branch `staging`; the latest successful API deployment is commit `2fcc623b359afdabec81a1936dd01980a15bab74`, status `SUCCESS`, with 2/2 replicas online. PR #110 was merged into staging at `700302633ff3bd64642a9008dae52112bf214bc8` and contains documentation-only changes. The staging API remains branch-aligned; its current deployed runtime commit predates that docs-only merge.

The live proxy test completed six normal/forged pairs. All 12 requests returned 200 and `Cache-Control: private, no-store`; both replicas were sampled. Every pair reported the same Express `expressIp` (`152.233.30.104`) and `expressIps`, and the forged `X-Forwarded-For` / `X-Real-IP` values did not alter Express's client-IP interpretation. `remoteAddress` varied across requests as expected for Railway internal routing. Retain `trust proxy = 1`; do not change it based on this test. The remaining proxy action is operator cleanup: disable `PROXY_DIAGNOSTICS_ENABLED`, remove `PROXY_DIAGNOSTICS_KEY`, redeploy staging API, and verify the diagnostic route returns 404. Never share the key.

The December 12 read-only Railway check found production API 2/2, Worker/Postgres/Redis online, and the scheduled backup cron successful at 06:01:32 UTC. Staging API 2/2 and Worker/Postgres/Redis online, with no failed deployments in the inspected 24-hour window. Both PostgreSQL services remain online with one warning each while the scheduled CVE-2026-116304 maintenance window is in progress; verify health and API dependency checks after Sunday 18:00 UTC. The staging environment currently has no pending patch/work item. No Railway variable values were accessed or changed.

PR #110 documentation changes are merged; this addendum refreshes the current acceptance record. Phase 24 remains in progress: diagnostics cleanup, post-maintenance PostgreSQL verification and warning classification, explicit Media Worker/profile-image privacy acceptance and live validation, legacy auth-token migration decision, logging review, rollback/recovery rehearsal, and operator-approved constrained-launch traffic/spend limits remain. No broad launch or million-concurrency claim is authorized.


## 2026-12-12 — temporary proxy diagnostics removed and verified

The operator reports that `PROXY_DIAGNOSTICS_ENABLED` was disabled, `PROXY_DIAGNOSTICS_KEY` was deleted, and the staging API redeployed successfully. A follow-up request to `https://sportsmack-api-staging-production.up.railway.app/__internal/proxy-diagnostics` returned HTTP 404, confirming the temporary endpoint is no longer exposed. This closes the proxy-diagnostics cleanup gate. No variable values were accessed. Retain `trust proxy = 1`; the earlier six normal/forged pairs showed that forged forwarding headers did not alter Express's interpreted client IP on either API replica.

The staging API source branch was corrected to `staging`; its last independently inspected successful runtime deployment was commit `2fcc623b359afdabec81a1936dd01980a15bab74` (2/2 replicas). PR #110 and PR #111 are documentation-only merges after that runtime commit. The staging API redeploy after diagnostic cleanup is operator-confirmed; no commit SHA for that redeploy is asserted here. The current staging smoke workflow will run against the updated branch as part of this documentation PR's required checks.

The automated December 11 backup restore and cleanup, UptimeRobot `/api/status` checks and prior email notification receipt, proxy-header validation, branch correction, and diagnostic cleanup are complete. Remaining Phase 24 gates: verify production and staging PostgreSQL after the scheduled CVE-2026-116304 maintenance window ends Sunday, December 13 at 18:00 UTC; classify the two outstanding PostgreSQL warnings; explicitly accept or reject public-by-URL profile-image behavior and complete deployed Media Worker negative-path/cache validation; finalize the legacy plaintext auth-token compatibility migration plan; complete the remaining logging review; perform a controlled staging rollback/recovery rehearsal; and approve explicit constrained-launch traffic/concurrency and monthly spend ceilings. No production load test, broad launch, or million-concurrency certification is authorized.


## 2026-12-12 — focused media/auth/logging source recheck

A focused source recheck refined the carried-forward security findings. The deployed-source implementation in `SportSmack/backend/routes/media.js` requires an authenticated viewer, calls `canViewPost`, and issues a 30-second signed read for post images; `SportSmack/media-worker/src/index.js` requires that signed read for objects marked `purpose=post`. Thus post images are not public-by-URL through the Worker. Profile images marked `purpose=profile` are intentionally public to anyone with the URL/key and receive `Cache-Control: public, max-age=86400` (24 hours); operator acceptance of this profile-image visibility model remains outstanding.

The Worker source retrieves the R2 object and checks that it exists before checking its local Cache API variant. Therefore a subsequent Worker request after R2 deletion returns 404 before a stale local Cache API entry can be served. The earlier adversarial-review statement that a deleted image can remain available from another data center's Worker Cache API for the remaining cache lifetime does not match this current handler order and is corrected by the addendum in `phase-21-11-3-media-worker-adversarial-review.md`. A browser/client that already received a public profile image may still retain it under the 24-hour response cache directive; immediate removal from client caches is not guaranteed. Real R2/deployed Worker validation and actual cross-data-center behavior remain untested.

Auth source review confirms hash-first issuance for new verification/reset tokens, but `auth.js` still accepts legacy plaintext `verificationToken` and `resetPasswordToken` matches. The verification fallback explicitly permits `verificationTokenExpires: null`, so any such legacy token can remain valid until consumed or replaced. Do not remove compatibility or run a schema migration until non-sensitive counts/expiry distribution, rollout/backfill state, and an account recovery plan are verified. No token values were read.

A scoped logging review of `server.js`, `auth.js`, `media.js`, `safeErrorMetadata.js`, and `logger.js` found request slow logs use request IDs, route path, method, status, timing, replica and platform metadata rather than request bodies or authorization/cookie headers. `safeErrorMetadata` allowlists only error name/code/type. However, repository search also found backend paths outside that reviewed set that still call `console.error(error)` or log raw error objects (including `routes/teams.js`, `routes/users.js`, and `middleware/admin.js`). This prevents closing the repository-wide logging review; those paths need a separate targeted audit and safe-metadata remediation before full security sign-off.


## 2026-12-12 — PostgreSQL maintenance, legacy-token counts, logging PR, and rollback rehearsal

The operator manually ran the scheduled PostgreSQL maintenance for both production and staging. Post-maintenance read-only Railway checks show both PostgreSQL 18.7 services online with successful deployments; production and staging APIs remain 2/2 online, and their Workers and Redis services are online. No recent failed deployments or active PostgreSQL warnings/criticals were reported in the environment status check. Database telemetry showed production at 4/500 connections and staging at 2/500; both had 100% cache-hit ratios, zero deadlocks, zero temporary files, zero blocked queries, and no idle-in-transaction connections. Production used approximately 321 MB of its 750 MB volume; staging used approximately 404 MB of its 5 GB volume. Production HTTP telemetry showed /api/status returning HTTP 200, with no 4xx/5xx responses in the inspected hour. The database shutdown logs included expected Prisma SQLSTATE E57P01 connection-termination messages during the operator-initiated restart; both databases subsequently became ready to accept connections. No second restart or manual vacuum was performed.

Production has a small autovacuum follow-up: FantasyPlayerWeeklyScore had approximately 1,706 dead tuples (~16.1%) in a ~5.4 MB table, with the last autovacuum on December 7. There is no transaction-ID wraparound risk and no urgent vacuum is justified; let autovacuum continue and recheck during routine maintenance. Query statistics are enabled on staging but not production; enabling production pg_stat_statements remains an optional operator-run observability improvement because the supported setup can change shared_preload_libraries and restart PostgreSQL.

The operator supplied aggregate production auth-token counts (no token values were selected or shared): legacy plaintext verification rows 0; verification rows without expiry 0; expired verification rows 0; legacy plaintext reset rows 1, of which 0 have no expiry and 1 is expired; hashed verification rows 0; hashed reset rows 0. This indicates no currently unexpired legacy verification/reset token row in the reported counts. The single remaining plaintext reset row is expired. Hash counts of zero are consistent with no outstanding token rows, not evidence that hash issuance is broken. Do not remove compatibility code or run a production migration based on this snapshot alone; first confirm the deployed auth-token backfill/issuance rollout and account-recovery behavior. A narrowly scoped cleanup of the expired reset token may be considered separately after reviewing the exact schema/route semantics and receiving explicit production data-change approval. Never select token values.

PR #113 adds safe structured error logging to routes/teams.js, routes/users.js, and middleware/admin.js, using the existing allowlisted safeErrorMetadata helper. Backend CI, frontend CI, Cloudflare Worker tests/bundle check, and staging smoke run #48990288581 passed on the PR commit. The Vercel status remained pending at the last check; PR #113 is not merged. This is a targeted remediation, not completion of the repository-wide logging audit.

The operator approved a brief staging API interruption for a rollback/recovery rehearsal. Railway deployment history identifies the active staging API deployment as commit 1f43de20fe36b91195a06be46fd7f6593413e1ea (2/2 replicas) and the previous successful deployment as commit 2fcc623b359afdabec81a1936dd01980a15bab74. The Railway redeploy operation could not be executed: the connector returned “service not found in this project” for the exact API service ID, even though environment status and deployment listing independently confirmed that service ID. A separate service-description call was denied by the Railway role. No rollback or staging deployment change occurred. The rehearsal remains open pending an authorized Railway CLI/dashboard action. Do not substitute a production operation.

Post-maintenance PostgreSQL verification is complete. Backup restore evidence and UptimeRobot /api/status notification delivery remain complete. Remaining Phase 24 gates: finish the targeted logging PR and wider logging audit; complete staging rollback/recovery rehearsal using an operator-authorized deployment action; operator acceptance and deployed negative-path validation of public-by-URL profile images; verify the auth-token rollout/backfill and decide whether to clear the single expired legacy reset row; classify production's missing pg_stat_statements as an observability choice; and set explicit constrained-launch traffic/concurrency and monthly spend ceilings. No production load test, broad launch, or million-concurrency certification is authorized.


**Approximate project-management completion estimate as of 2026-12-12: 60%.** This is not a technical readiness score or launch approval. Post-maintenance PostgreSQL verification and aggregate legacy-token inventory are now complete; the remaining security acceptance, full logging audit, staging rollback rehearsal, and constrained-launch gates still prevent sign-off.


## 2026-12-12 — staging rollback/recovery rehearsal and expanded logging remediation

The operator reports that the staging API was successfully rolled back to the previously identified successful deployment (commit `2fcc623b359afdabec81a1936dd01980a15bab74`) and then successfully redeployed from the latest staging commit. The post-restore `/api/status` response was `status=OK`, `database=OK`, and `redis=OK`, timestamp `2026-12-12T18:00:40.230Z`, uptime 13 seconds. This closes the staging rollback/recovery rehearsal gate at the level of deployment and dependency-health evidence. The test did not exercise a database restore or prove recovery from data corruption.

The Phase 24 logging remediation was expanded beyond the original teams/users/admin changes. Direct raw error-object logging was replaced with the existing allowlisted `safeErrorMetadata` helper in the cache service, fantasy/chat socket handlers, fantasy seeder, process launcher, and Prisma error-event handler. The Prisma error-event log no longer emits the free-form event message. The original teams/users/admin changes were also cleaned up; the account-deletion catch path in users now uses safe metadata. No request bodies, tokens, cookies, or full exception objects are intentionally logged by these changed catch paths.

The source audit also found remaining `error.message`-only diagnostics in several backend integrations/services and seed/maintenance scripts. Although these do not serialize the complete Error object, free-form messages can contain upstream or implementation details. Treat the repository-wide logging audit as **partially complete**, not closed, until those remaining message-only paths are reviewed and normalized where appropriate. CI was re-triggered for the expanded PR head; merge only after all required checks finish successfully.

The profile-image public-by-URL acceptance/live R2 validation, auth-token rollout/backfill decision, and explicit constrained-launch traffic/spend ceilings remain open. No production deployment, production data change, migration, or production load test was performed.

## 2026-12-12 — profile-image acceptance, auth-token review, and logging audit expansion

The operator explicitly accepts that **profile pictures may be publicly accessible to anyone who knows the image URL**, unlike post images. This is an intentional product/privacy decision. Post images remain private-by-URL and must continue to pass authenticated API privacy/block checks followed by a short-lived signed Worker read. The profile-image decision does not authorize public post-image delivery.

The Worker source review confirms that profile images are served without an authorization token and receive Cache-Control: public, max-age=86400; post images require a signed read token bound to the post object key, owner, purpose, and expiry, and receive private, no-store. The Worker checks R2 object existence before its shared Cache API lookup, so a deleted object is not served from that Worker cache on subsequent requests. A client that already received a profile image may retain it until its 24-hour cache entry expires. Unit tests cover health, malformed/expired upload authorization, object ownership, upload replay, direct unauthenticated post-image rejection, delete authorization, and CORS. The CI Worker test/bundle check passed on PR #113.

**Live deployed Worker negative-path validation is still pending.** The checked-in Wrangler configuration identifies the Worker and R2 bindings but does not expose the deployed workers.dev subdomain. The Worker base URL is configured outside source; it has not been read because Railway/Cloudflare secrets and variables are out of scope. To complete live validation, the operator must provide the public Worker base URL (not the signing secret) and run or authorize requests against known profile/post image object paths. No secret is needed for the health/profile checks; post-image tests must not disclose image contents or tokens.

Auth source review confirms new verification and password-reset issuance stores token hashes, with plaintext token columns set to null for newly issued tokens. Legacy plaintext fallback remains in verification/reset routes. Production aggregate counts supplied by the operator show zero legacy verification rows, one expired legacy reset row, zero expiry-less legacy rows, and zero populated hash fields. The one remaining reset row is expired and cannot be used; do not run the backfill merely to hash an expired token. The backfill script is available but has not been run. Keep compatibility until a staged account-recovery test and a deliberate retirement plan establish that old links are no longer needed. No token values were selected or shared, and no production data was changed.

The second logging sweep replaced free-form exception messages and provider response payloads with allowlisted error metadata across Redis, sports/gamecast routes, concurrency middleware, Gemini guard, live-game services, fantasy scheduling/scoring, ESPN integrations, AI analysis, entity search, chat moderation, and the auth-token backfill script. The source review of these production runtime paths no longer finds message-only exception logging in the reviewed files. The change is in PR phase24-error-message-redaction; do not merge until backend/frontend/Worker CI and staging smoke pass. This is a targeted runtime-path audit, not a claim that every development seed/test script in the repository has identical logging treatment.

The constrained-launch gate remains open. A conservative pilot proposal for operator review is no more than 100 concurrent authenticated users, 25 requests/second sustained, a 50 requests/second burst ceiling for no more than five minutes, and no automatic scale-out beyond two API replicas until the pilot is reviewed. The monthly incremental spend ceiling must be explicitly set by the operator before launch. These are proposed guardrails, not measured capacity guarantees or an authorization to launch.

No production deployment, production data change, migration, or production load test was performed.

## 2026-12-12 — final logging-sweep merge status

PR #114 (`phase24-error-message-redaction`) was merged into `staging` as commit `4170f2abb481095b85232610d6548c15c5f3fe44` after all required checks passed: backend, frontend, Cloudflare Worker tests/bundle, Vercel status, and staging API/frontend smoke. The staging smoke workflow passed on PR head `62ec1fc85fc24faa84d4207167abaaf52e1f8b39`. This supersedes the earlier note that the second logging sweep was awaiting validation/merge.

The operator's profile-picture public-by-URL acceptance is recorded. Remaining Phase 24 launch blockers are live deployed Worker negative-path verification (requires only the public image URLs, not signing secrets), staging account-recovery verification before retiring legacy token compatibility, and an operator-approved monthly incremental spend ceiling. The proposed constrained-pilot traffic ceilings remain provisional and are not launch authorization. No production deploy, production data change, or production load test was performed.
