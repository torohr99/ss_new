# Phase 28 — Account-backed game progression

## Goal

Move persistent progress from browser-only storage into the existing authenticated SportSmack API and PostgreSQL. Do not create a separate game backend, database, Redis persistence layer, or always-on simulation server.

## Phase 28.1 — Durable save foundation (implemented in this PR)

- Add one compact PostgreSQL JSONB snapshot per user/game/save slot.
- Enforce owner scope in every query using the authenticated user ID.
- Use monotonically increasing revisions and compare-and-swap writes to prevent silent cross-tab/device overwrites.
- Bound snapshots to 64 KiB and three active slots per game per user.
- Support archive rather than destructive delete.
- Version each save payload so game engines can migrate old state safely.
- Keep PostgreSQL authoritative; Redis is not the durable save store.
- Cover isolation, concurrency conflicts, payload validation, size, and slot limits with automated tests.

API:
- `GET /api/games/saves/:gameKey` — list active saves for the signed-in user.
- `GET /api/games/saves/:gameKey/:slotKey` — load one save.
- `PUT /api/games/saves/:gameKey/:slotKey` — create/update with `expectedRevision`, `schemaVersion`, and a JSON `state`.
- `DELETE /api/games/saves/:gameKey/:slotKey` — archive the user's save.

Allowed game keys: football-franchise, gridiron-rush, basketball, baseball, soccer, hockey, trivia.

The migration is additive and must be applied to staging by the existing reviewed deployment/migration workflow. Do not run it manually against production.

## Phase 28.2 — Client migration and cross-device resume

- Migrate Football Franchise localStorage progress to account saves after authentication.
- Preserve guest/local play when signed out; never discard a local save if cloud sync is unavailable.
- On first sign-in, offer/perform a one-time local-to-cloud migration only when no cloud save exists.
- Prefer the newest cloud save after sign-in and expose a clear conflict state when another device has advanced the revision.
- Debounce writes and save at meaningful checkpoints; never save animation frames or every control input.
- Extend the same save adapter to Gridiron Rush and each mini-game athlete roster/progression.
- Keep short-lived arcade match state local unless the game has a meaningful career, unlock, or progression to resume.

## Phase 28.3 — Progression integrity and lifecycle

- Validate state shape, game-specific invariants, allowed transitions, and reward caps on the server.
- Make reward-bearing operations idempotent; do not trust client-submitted competitive scores or XP.
- Add save migration functions for old schema versions and recovery/export UX.
- Ensure account deletion cascades to private saves and test this behavior.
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
6. Keep cloud saves behind a feature flag or signed-in-only path until the staging gate passes.
7. Do not deploy to production or run production migrations without explicit approval.
