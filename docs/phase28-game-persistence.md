# Phase 28 — Account-backed game progression

## Goal

Move persistent progress from browser-only storage into the existing authenticated SportSmack API and PostgreSQL. Do not create a separate game backend, database, Redis persistence layer, or always-on simulation server.

## Phase 28.1 — Durable save foundation (implemented)

- Add one compact PostgreSQL JSONB snapshot per user/game/save slot.
- Enforce owner scope in every query using the authenticated user ID.
- Use monotonically increasing revisions and compare-and-swap writes to prevent silent cross-tab/device overwrites.
- Bound snapshots to 64 KiB and three active slots per game per user.
- Support archive rather than destructive delete.
- Version each save payload so game engines can migrate old state safely.
- Keep PostgreSQL authoritative; Redis is not the durable save store.
- Validate game-specific payload shapes on the API; serialize slot creation to prevent concurrent requests exceeding the slot cap.
- Reuse an archived slot safely by reactivating it with a higher revision.
- Cover authentication, owner isolation, concurrency conflicts, payload validation, size, slot limits, archive/reactivation, and athlete merge behavior with automated tests.

API:
- `GET /api/games/saves/:gameKey` — list active saves for the signed-in user.
- `GET /api/games/saves/:gameKey/:slotKey` — load one save.
- `PUT /api/games/saves/:gameKey/:slotKey` — create/update with `expectedRevision`, `schemaVersion`, and a JSON `state`.
- `DELETE /api/games/saves/:gameKey/:slotKey` — archive the user's save.

Allowed game keys: football-franchise, gridiron-rush, basketball, baseball, soccer, hockey, trivia.

The migration is additive and must be applied to staging by the existing reviewed deployment/migration workflow. Do not run it manually against production.

## Phase 28.2 — Client migration and cross-device resume (implemented)

- Migrate Football Franchise localStorage progress to account saves after authentication.
- Preserve guest/local play when signed out; never discard a local save if cloud sync is unavailable.
- On first sign-in, initialize the cloud save from existing local progress when no cloud save exists; merge athlete upgrades by keeping the higher value when both local and cloud progress exist.
- Use the cloud revision as the cross-device concurrency authority and expose a clear conflict state when another device has advanced the revision.
- Debounce writes and save at meaningful checkpoints; never save animation frames or every control input.
- Extend the same save adapter to Gridiron Rush player development/best score and each mini-game athlete roster/personal best.
- Keep short-lived arcade match state local unless the game has a meaningful career, unlock, or progression to resume.

## Phase 28.3 — Progression integrity and lifecycle (partially implemented; remaining work tracked)

- [x] Validate core game-specific save payload shape and bounds on the server.
- [ ] Validate all game-specific invariants and allowed career transitions on the server.
- Make reward-bearing operations idempotent; do not trust client-submitted competitive scores or XP.
- Add save migration functions for old schema versions and recovery/export UX.
- [x] Configure the PostgreSQL foreign key to cascade private saves when an account is deleted.
- [ ] Exercise this cascade through the account-deletion integration workflow with a disposable signed-in account.
- Add bounded save metadata/history only if beta usage proves it is needed.

## Scale guardrails

- One compact snapshot per save slot; no row per play or animation frame.
- Target 64 KiB maximum payload and three active slots per game initially.
- Save at completed game/week/season boundaries, explicit checkpoints, and deliberate progression actions.
- Monitor save reads/writes, bytes, p95 latency, conflicts, DB connection use, and errors.
- Keep database connection use bounded across API replicas; do not cache authoritative save writes in Redis.
- Load-test saves as part of mixed social/chat/fantasy traffic.

## Rollout and safety

1. Merge code after CI and frontend/backend tests pass.
2. Apply additive migration to staging through the existing migration workflow.
3. Verify signed-in user A cannot enumerate, read, overwrite, or archive user B's save.
4. Test same-account multi-tab conflicts and reload behavior.
5. Test account deletion against a disposable account.
6. Cloud saves remain signed-in-only; guest play retains browser-local progress.
7. Do not deploy to production or run production migrations without explicit approval.
