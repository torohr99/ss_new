# Phase 28 — Account-backed game progression

## Goal

Move persistent progress from browser-only storage into the existing authenticated SportSmack API and PostgreSQL. Do not create a separate game backend, database, Redis persistence layer, or always-on simulation server.

## Phase 28.1 — Durable save foundation

**Implemented and deployed to staging.**

- PostgreSQL JSONB save snapshots keyed by authenticated user, game, and slot.
- Authenticated list/load/save/archive endpoints.
- Ownership scope in every query.
- 64 KiB payload cap, three active slots per game, schema-version bounds, and revision compare-and-swap.
- Serializable slot creation and safe archive/reactivation so concurrent slot creation cannot exceed the cap.
- Game-specific payload shape validation.
- Automated tests for authentication, ownership, revision conflicts, invalid payloads, size, slot limits, archive/reactivation, and athlete merge behavior.

API:
- `GET /api/games/saves/:gameKey` — list active saves.
- `GET /api/games/saves/:gameKey/:slotKey` — load one save.
- `PUT /api/games/saves/:gameKey/:slotKey` — create/update with `expectedRevision`, `schemaVersion`, and JSON `state`.
- `DELETE /api/games/saves/:gameKey/:slotKey` — archive the save.

Allowed game keys: football-franchise, gridiron-rush, basketball, baseball, soccer, hockey, trivia.

## Phase 28.2 — Client migration and resume

**Implemented for the existing web games; staging acceptance remains.**

- Football Franchise syncs career snapshots to the account after sign-in.
- Gridiron Rush syncs player development and best score.
- Basketball, baseball, soccer, hockey, and Sports IQ sync athlete rosters/personal bests.
- Guest/local play remains available when signed out.
- Cloud writes are debounced and revision-checked; no per-frame/per-input saves.
- Athlete merges retain the higher local/cloud progress values.
- Football Franchise now preserves the prior local snapshot under `sportsmack-football-career-recovery-v2` before replacing it with a cloud snapshot, so a local copy is recoverable if cloud progress was unexpectedly older.
- Cloud failures and unsupported newer schemas leave local progress intact.

## Phase 28.3 — Integrity and lifecycle

**Core safeguards implemented; remaining acceptance is intentionally narrow.**

- [x] Validate supported game-specific save shapes and bounds on the server.
- [x] Serialize slot creation and enforce revision compare-and-swap.
- [x] Archive/reactivate slots without silently resetting revision history.
- [x] Configure PostgreSQL foreign-key cascade for private saves when an account is deleted.
- [x] Add disposable-PostgreSQL integration test for account-deletion cascade.
- [x] Add automated tests for Football Franchise team/schedule invariants and roster/score bounds for Gridiron Rush and mini-game progression.
- [ ] Exercise two disposable signed-in accounts against staging to confirm cross-account list/read/update/archive isolation end-to-end.
- [ ] Verify same-account second-browser resume and stale-revision conflict UX in the staging UI.
- [x] Add in-game restore/dismiss controls for the preserved Football Franchise local recovery copy.
- [ ] Decide whether competitive rewards/XP are needed for the existing games; if they are, implement idempotent server-authoritative award endpoints separately. Client-submitted scores/XP must not be trusted.
- [ ] Add explicit version-to-version save migration only when a new schema version is introduced; current schema-version bounds and safe fallback are in place.

## Staging deployment evidence

- PR #208 merged to `staging` (merge commit `aa9d48a51a859ea6edd636ac94d30475e570763b`).
- Follow-up Phase 28 hardening commit `84851c8695625651ce0fec35c81570a7055382f7` added serialized slot lifecycle, schema validation, athlete merge protection, and the account-deletion cascade test.
- The first follow-up staging smoke run failed before contacting the staging API because the backend dependency audit found an Axios advisory (1.21.1). The staging branch was subsequently updated to Axios 1.22.0.
- Latest staging API deployment is SUCCESS on commit `86eca2cf2a5c02b5ff5789d11b19ea7ac292ec4c`. The Railway API service's configured pre-deploy command is `npx prisma migrate deploy --schema prisma/schema.postgres.prisma`; that deployment's successful completion is evidence the additive GameSave migration was applied in staging.
- Staging smoke run `51652698708` passed all steps: zero production dependency vulnerabilities, backend security/dependency smoke, and staging frontend reachability.
- CI on PR #208 passed the original game-save API tests and disposable PostgreSQL migration validation. The follow-up cascade and additional invariant tests are included in the Phase 28 staging acceptance PR; frontend lint/build also validates the local recovery controls.

## Rollout and safety

- Keep cloud saves signed-in-only; guest play remains browser-local.
- PostgreSQL is authoritative; do not use Redis for durable save writes.
- Keep the 64 KiB / three-active-slot bounds until beta measurements justify changes.
- Save at checkpoints, not per animation frame or input.
- No production migration, production deployment, production data change, or production load test is included or authorized by this phase.
- Never inspect Railway variable/secret values.
- This work persists progress for existing games; it does not add new arcade/gameplay features to the initial mobile app or scale scope.
