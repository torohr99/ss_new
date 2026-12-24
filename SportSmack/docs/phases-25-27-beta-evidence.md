# Phases 25–27 — 25-user beta evidence and final GO gate

**Scope:** Controlled beta readiness for no more than 25 invited users. This is not a million-concurrent-user certification and does not authorize production deployment or an expanded audience.

## Phase 25 — mixed-workload capacity and operational readiness

Recorded evidence:
- Staging mixed-capacity workflow run `50181212374` succeeded. Artifacts: `phase25-mixed-http-50181212374` and `phase25-mixed-sockets-50181212374`.
- Follow-up diagnostics verification: PR #179 merged; `FEED_DIAGNOSTICS_SAMPLE_EVERY=0` was used for the bounded 500-account test `50530501612`, then the temporary variable was removed.
- PR #183 merged; test secrets were rotated and follow-up run `50533633622` succeeded.
- Reuse the accepted earlier capacity and realtime evidence; do not repeat load tests merely to create newer numbers.
- Scope remains the existing REST/social/feed and Game Hub chat workload. New arcade/gameplay is not a beta capacity gate.

**Disposition:** Implementation and recorded staging workload checks complete for the capped pilot. This is not a claim of one-million-user capacity.

## Phase 26 — account lifecycle and data integrity

Recorded evidence:
- Shared fantasy/bracket leagues are preserved. Account owners must transfer ownership to an existing member before deletion.
- Account deletion was exercised with disposable accounts; login subsequently failed and the shared league remained under its transferred owner.
- Staging media deletion run `50524109879` successfully removed both the test post image and profile picture from the staging R2 bucket after the worker/credential configuration issue was corrected.
- Private game saves cascade with the account through the Phase 28 foreign key; a disposable-PostgreSQL cascade integration test runs in CI.

**Disposition:** The recorded account lifecycle, ownership-transfer, and media cleanup checks are complete. Do not run deletion tests against production.

## Phase 27 — moderation, privacy, and operator acceptance

Recorded evidence:
- Initial pilot moderation permissions remain ADMIN-only. A normal user receives the expected 403 for admin moderation endpoints.
- Duplicate reports are blocked; report IDs, resolution history, and filters are available to administrators.
- Yellow Card / Red Card chat enforcement was exercised: the first removed message creates a warning; a second distinct removed message triggers the red-card game-chat ban.
- Chat visibility and moderation behavior were corrected and tested in staging.
- Public privacy/terms pages are present.

**Disposition:** Core moderation implementation and recorded staging tests are complete. The operator acceptance/sign-off itself must still be recorded.

## Final 25-user beta GO checklist

The following are decisions or sign-offs, not code tasks that can be inferred from CI. Keep the beta at 25 or fewer until each item is explicitly recorded.

- [ ] Operator accepts the incident runbook, escalation path, and responsibility for responding during the pilot.
- [ ] Admin/moderation coverage is assigned for the pilot period; ADMIN-only access is understood.
- [ ] Current spend policy and expected provider usage are accepted for the 25-user cap.
- [ ] Privacy/terms and account-deletion expectations are reviewed and approved by the responsible owner.
- [ ] Required email, sports-data, and media-provider operational limits/support expectations are acknowledged.
- [ ] The invited pilot audience is limited to 25 accounts and the owner explicitly authorizes the beta start.

## Release boundary

- This evidence record does not itself grant GO.
- No production deployment, production migration, production data mutation, or production load test is authorized here.
- Keep the current staging and production deployments unchanged until separately approved.
- Million-user architecture remains a later evidence- and budget-driven objective, not a prerequisite for this pilot.
