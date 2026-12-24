# Phase 28 — account-backed game progression

**Canonical Phase 28 scope:** durable account-backed saves for existing game progression, as implemented in staging by [PR #208](https://github.com/torohr99/ss_new/pull/208).

The supplemental scale architecture reference is [SCALE_READINESS_BASELINE.md](PHASE28_SCALE_READINESS_BASELINE.md); it is not a numbered phase and must not replace Phase 28.

## Phase 28 deliverables

- PostgreSQL JSONB save snapshots keyed by authenticated user, game, and slot.
- Authenticated list/load/save/archive API endpoints.
- User ownership checks on every query.
- 64 KiB payload bound, three active slots per game, schema version bounds, and optimistic revision compare-and-swap.
- Frontend sync for Football Franchise, Gridiron Rush, and athlete progression/personal bests for basketball, baseball, soccer, hockey, and Sports IQ.
- Guest/local play preserved when signed out or cloud sync is unavailable.
- Automated tests for ownership, revision conflicts, invalid payloads, payload size, and slot limits.

## Status and remaining acceptance

PR #208 merged to the `staging` branch. Its CI passed, including game-save API tests and applying all migrations to disposable PostgreSQL. The staging smoke workflow passed and the staging frontend preview was marked Ready.

The following still need explicit staging acceptance before Phase 28 is called fully complete:
1. Confirm the additive GameSave migration is applied in the staging database (CI's disposable PostgreSQL migration test does not prove the live staging database was migrated).
2. Sign in with two disposable staging accounts and verify account A cannot list, load, overwrite, or archive account B's save.
3. Verify same-account second-browser resume and stale revision conflict behavior.
4. Verify Football Franchise and the other integrated progression clients resume after reload/sign-in.
5. Verify account deletion cascades to private saves using a disposable account.
6. Confirm local progress remains available when cloud sync is unavailable or schema versions differ.

Do not repeat the automated test suite unless a code change or a failed staging acceptance requires it. Do not run production migrations, production tests, or inspect Railway variables/secrets. Do not deploy Phase 28 to production without explicit approval.

## Guardrails

- PostgreSQL is authoritative for saves; do not put durable saves in Redis.
- Save at checkpoints, not per animation frame or input.
- Keep the 64 KiB / three-active-slot limits until measured beta usage justifies a change.
- Client snapshots are not trusted competitive scores or reward authority; server-side reward validation remains separate.
- The account-backed saves concern existing games and do not add new arcade/gameplay features to the initial scale or mobile scope.
