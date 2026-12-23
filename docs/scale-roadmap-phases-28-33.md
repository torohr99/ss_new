# SportSmack beta-to-scale roadmap — Phases 28–33

This plan extends the existing SportSmack architecture. The API remains stateless and horizontally scalable; PostgreSQL remains authoritative for durable records; Redis remains the shared cache, rate-limit store, and Socket.IO adapter; the existing worker handles asynchronous jobs. No separate game backend or always-on simulation cluster is required for the current games.

## Phase 28 — Account-backed game progression (active)

**Deliverable:** durable, private game saves that follow the account across devices.

- 28.1: PostgreSQL JSONB save snapshots, authenticated ownership, revision compare-and-swap, bounded payloads/slots, archive semantics, API tests.
- 28.2: migrate Football Franchise, Gridiron Rush, and athlete progression for basketball/baseball/soccer/hockey from localStorage into account saves; keep guest play local and preserve local copies on cloud failure.
- 28.3: add game-specific state validators and schema migrations, idempotent reward operations, save recovery, and account-deletion tests.
- Gate: user A cannot access user B's save; stale tabs receive 409; account A can resume on a second browser; local progress is not lost if sync fails; migration is additive and verified on staging.

**Initial guardrails:** 64 KiB per save, three active slots per game, one compact snapshot per slot, checkpoint writes only, no per-frame or per-input persistence. Tune after measuring actual payloads and usage.

## Phase 29 — Shared progression and game session services

- Shared achievement catalog, progression rules, player development, game history, and personal bests.
- Define a common game-session contract: create, resume, pause, finish, abandon, and migrate.
- Persist durable milestones and career state; keep real-time rendering and short-lived simulation on the client.
- Verify competitive rewards on the server. Do not accept client-supplied XP, currency, rankings, or authoritative scores without validation.
- Add idempotency keys for match completion and progression awards.
- Add leaderboards only after anti-cheat, privacy, moderation, and abuse policies are in place.
- Gate: replayed completion requests cannot award duplicate progression; invalid state transitions are rejected; ten-season careers remain valid and bounded.

## Phase 30 — Realtime chat, presence, and asynchronous work

Existing foundations include Socket.IO, Redis adapter, API replicas, and a dedicated worker. Extend rather than replace them.

- Load-test multi-replica room broadcasts, reconnects, presence expiry, room membership and moderation.
- Bound per-user/per-room message rates and payload size; paginate history with stable cursors.
- Ensure message persistence precedes broadcast or provide an explicit delivery/ack strategy.
- Move noninteractive work (notifications, feed fan-out, media tasks, expensive recomputations) to bounded worker queues.
- Add retry/backoff, dead-letter visibility, idempotent job handlers, and queue age metrics.
- Gate: mixed room traffic survives API replica restarts; no cross-room leakage; moderation applies consistently across replicas; queue backlog drains after recovery.

## Phase 31 — Database and API efficiency

- Inventory query counts and p50/p95/p99 latency for feeds, profiles, teams, game saves, chat history, fantasy scoring, waivers, trades, and brackets.
- Add/adjust indexes from EXPLAIN evidence, not guesses; enforce cursor pagination and maximum page sizes.
- Verify PostgreSQL pool limits across all API replicas and workers against the database connection budget.
- Add request timeouts, query timeouts, bounded concurrency, backpressure, and retry rules.
- Cache read-heavy, non-sensitive reference data and public aggregates in Redis with explicit TTL/invalidation. Never cache authoritative game-save writes.
- Make create/post/like/comment/transaction endpoints idempotent where client retries could duplicate effects.
- Gate: no unbounded list endpoints; pool saturation and slow-query alerts exist; key endpoints meet agreed latency/error SLOs under mixed load.

## Phase 32 — Reliability, security, and capacity evidence

- Establish realistic workload profiles: active users, concurrent WebSockets, posts/minute, feed reads/sec, game-save writes/minute, fantasy/bracket actions, media uploads, and burst patterns.
- Run staged ramps, spike tests, soak tests, replica termination/restart tests, dependency outage tests, and backup restore drills.
- Measure p50/p95/p99 latency, error rate, saturation, queue age, connection counts, WebSocket reconnects, save conflicts, database growth, and cost.
- Validate authorization boundaries, rate limits, anti-abuse controls, privacy, deletion, and moderation under load.
- Derive safe concurrency limits and capacity per API replica/database/Redis instance from actual measurements.
- Gate: documented capacity envelope and cost model; no unresolved data-loss or cross-user isolation defects; recovery objectives verified.

## Phase 33 — Controlled beta expansion

- Keep the existing 25-user cohort until Phase 28 and core mixed-traffic smoke tests pass.
- Expand in measured cohorts (25 → 100 → 250/500 → 1,000+), not directly to a million.
- Require stable latency/error budgets, no sustained queue growth, healthy database pool headroom, and acceptable cost before each expansion.
- Feature flags, operator rollback instructions, incident runbooks, and a named on-call owner remain mandatory.
- Gate: each cohort has a written go/no-go record and rollback criteria.

## Million-user direction: model the right scale

Track registered accounts, monthly/daily active users, peak concurrent sessions, concurrent sockets, requests per second, writes per second, and bytes per active user separately. A million registered accounts is a different problem from a million simultaneous users. Do not claim a million-concurrent-user capacity until representative tests and a costed production architecture demonstrate it.

The current Railway Hobby environment is suitable for the controlled pilot and architectural implementation, not evidence of million-user simultaneous capacity. At that scale we would likely need a deliberate database/compute/network capacity plan, potentially managed PostgreSQL with proven pooling/read scaling, Redis capacity planning, CDN/object-storage delivery, queue capacity, regional strategy, and autoscaling. Choose those only after profiling; avoid premature spend.

## Deployment and change policy

- All schema changes are additive and tested on staging first.
- Use existing CI, staging smoke tests, backups, and rollback procedures.
- Never apply migrations, change production data/secrets, or deploy these phases to production without explicit approval.
- Do not inspect Railway variable values as part of this work.
