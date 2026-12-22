# SportSmack Games: Career Continuity and Scalable Persistence Plan

Status: architecture proposal; staging-only planning artifact. No production changes.
Baseline: Games arcade merged in PR #196 (six quick-play games). Current games are client-side and declare `persistence: 'none'`.

## 1. Product boundaries

Keep quick-play games lightweight. Gridiron Rush, Court Kings, Diamond Duel, Matchday Mayhem, Breakaway Blitz, and Sports IQ remain short-session arcade experiences unless product requirements later justify a career layer. Do not create save rows, write game events, or provision game-specific infrastructure for these modes.

Introduce a separate **Football Career** mode rather than quietly changing the arcade drive challenge into a season simulator. It should have a complete in-memory career loop before persistence is introduced:

1. Create/select a team and career.
2. Play a regular season with a schedule and standings.
3. Resolve playoff qualification and bracket progression.
4. Play through the championship.
5. Enter an offseason with roster/development/contract decisions.
6. Advance the season counter, regenerate the schedule, age/develop/regress players, and begin the next season.
7. Repeat indefinitely until the player retires or ends the career.

The loop must not reload the page or depend on network/database availability. A long-running career should survive normal React rerenders and route transitions within the game experience. A browser refresh may lose unsaved progress in the initial in-memory-only release; that limitation must be explicit in the UI. Later persistence must restore the same career and resume at a safe checkpoint.

## 2. Game engine boundaries

Use deterministic, pure domain functions for simulation and transitions. Keep rendering and input handling separate from game rules.

Suggested conceptual modules:
- `careerState`: canonical career state and schema version.
- `seasonEngine`: schedule generation, standings, tie-breakers, playoffs, champion, offseason, season advancement.
- `matchEngine`: deterministic match resolution and user-controlled play.
- `rosterEngine`: player development, aging, injuries, contracts, roster limits.
- `careerReducer`: validates and applies domain commands to state.
- `careerSelectors`: derives standings, stats, schedule, awards, and UI summaries without duplicating stored data.

A career state should include a stable career ID, game/rules version, state schema version, season index/year, current phase, current week/round, team identity, compact roster, schedule/results, standings inputs, playoff bracket, career totals, and deterministic random seed. Avoid storing values that can be recomputed exactly (for example, standings tables, derived player overall ratings, and UI display strings) unless profiling proves recomputation is costly.

Use a seeded PRNG for simulation so a saved checkpoint can reproduce future outcomes. Persist the seed and simulation version; never rely on ambient `Math.random()` for durable outcomes. Validate every transition (for example, no advancing a week before required games resolve; no duplicate championship; no offseason twice).

## 3. Multi-season continuity requirements

Before adding persistence, automated tests must prove:
- A career can complete at least 10 consecutive seasons in one process without reload.
- Every season has a valid schedule and terminal outcome.
- Playoff qualification and bracket progression are valid for every supported team count.
- Championship completion leads to offseason exactly once.
- Offseason completion increments the season and generates a fresh schedule.
- Team identity and intended career history persist across season boundaries.
- Roster size, player IDs, contracts, and player development remain within rules.
- Deterministic replay: same initial seed + same commands = same outcomes.
- Invalid/out-of-order commands are rejected without partially mutating state.
- A very long career does not grow state linearly through verbose play-by-play logs. Keep aggregate stats and bounded recent history; optionally compact old seasons to summaries.

The UI should provide a clear season/phase indicator, schedule and standings, playoff bracket, offseason checklist, next-season action, career history, and a visible exit/end-career action. Provide an explicit "continue next season" transition; do not require navigating away or refreshing.

## 4. Persistence architecture (later phase)

Prefer a small relational record per active career and compact checkpoint payloads. Reuse the existing SportSmack PostgreSQL and authenticated API patterns; do not introduce a separate database or always-on game server.

Conceptual model:
- `game_careers`: owner user ID, game key, display name, schema version, game/rules version, compact state JSONB, state checksum, revision, created/updated timestamps, archived/deleted timestamps.
- Optional `game_career_summaries`: only if measured queries need denormalized history/leaderboard fields. Do not create it preemptively.
- No per-play event table in the first version. If later analytics are required, use aggregate counters or a separately governed, sampled/retention-limited telemetry pipeline—not a raw event for every input.

Use one row per career, not one row per play. Save at checkpoints: explicit user save, season completion/offseason completion, and carefully bounded autosave checkpoints (for example after a completed match or week). Debounce/coalesce writes and avoid writes during animation or rapid input. Use optimistic concurrency with a monotonically increasing revision / compare-and-swap update so multiple tabs cannot silently overwrite each other. Return conflict information and let the user reload/choose the newer save rather than silently discarding progress.

The API must:
- Derive owner identity from the authenticated session, never trust a client-supplied user ID.
- Enforce ownership on every read/write/delete.
- Validate game key, payload size, schema version, revision, and allowed state transitions server-side.
- Set a strict maximum career payload size (initial target: 64 KiB compressed-equivalent JSON; measure real payloads before finalizing).
- Limit active careers per user (initial product proposal: 3 active careers per game; archive/delete to create another).
- Rate-limit save writes and apply request-body limits.
- Use idempotency keys for save/advance requests where retries could duplicate transitions.
- Never accept client-calculated currency, paid entitlements, or competitive leaderboard scores as trusted values.
- Keep saves private by default. Public sharing/leaderboards require a separate opt-in, moderation and privacy review.
- Avoid PII and social graph data inside game state. Store only the owner foreign key and game data needed to resume.
- Support soft-delete/retention policy and account deletion cascade/cleanup consistent with SportSmack's existing account-deletion guarantees.

For initial release, use PostgreSQL JSONB for compact state and normal transactional updates. Do not put every save in Redis (ephemeral cache is not durable storage). Do not put tiny JSON saves in R2; object storage is for large immutable assets/backups, not transactional state. Add Redis caching only if measured read load justifies it, with PostgreSQL remaining authoritative.

## 5. Scale and cost safeguards for a million-plus-user direction

A million registered accounts is not the same as a million concurrent players. Model separately: registered users, monthly active players, daily active players, concurrent sessions, saves per active player per day, average payload bytes, and peak request rate.

Estimate storage as:
active careers × average serialized bytes × retained versions.
For illustration, 100,000 active careers × 20 KiB is about 2 GiB raw before indexes, WAL, replicas, and backups. Keep one current snapshot by default; avoid unlimited historical snapshots. If version history is needed, retain only a small number of checkpoints or a bounded time window.

Operational guardrails:
- Save only at meaningful checkpoints; target low single-digit saves per active career per session, not per input.
- Keep read/write APIs stateless and horizontally scalable.
- Use database connection pooling and bounded query timeouts; do not let game saves starve feed, chat, or fantasy traffic.
- Add per-user quotas and global rate limits.
- Index owner + game + updated timestamp; avoid indexing the full JSONB payload.
- Paginate career lists and summaries.
- Measure p50/p95/p99 latency, save conflicts, payload size, DB CPU/connections, WAL growth, and storage per active career.
- Load-test realistic mixes alongside existing social/feed/chat/fantasy traffic, not only isolated save endpoints.
- Set alerts and rollback switches; feature-flag career saves independently from the Games landing page.
- Do not promise million-user capacity until representative concurrency tests and cost models support it.

## 6. Security, privacy, and abuse

Treat save payloads as untrusted input even when produced by our own frontend. Validate schemas and bounds; reject unknown dangerous fields; never deserialize executable content. Enforce ownership in the database query itself, not only in frontend routing. Protect against IDOR, oversized JSON, write floods, replayed transitions, stale concurrent tabs, and save corruption.

Do not use game saves to store chat, friends, private messages, email, or other user profile data. If competitive leaderboards are added, calculate or verify scores server-side, define anti-cheat rules, and provide moderation/reporting. Keep admin tools least-privilege and auditable.

## 7. Delivery phases and gates

### Phase A — Career engine and uninterrupted seasons (no persistence)
- Build Football Career as a separate mode.
- Implement schedule → regular season → playoffs → championship → offseason → next season.
- Add seeded simulation, bounded career history, schema version, reducer/transition validation.
- Add tests for 10+ season continuity, deterministic replay, invalid transitions, and state-size bounds.
- No API/database/migration/Redis/R2 changes.

### Phase B — UX and balance
- Playtest multiple seasons on desktop and mobile.
- Tune season length, game length, playoff rules, player development, roster turnover, and offseason choices.
- Add accessibility, pause/resume within the in-memory session, clear rules, and confirmation for destructive career actions.
- Keep career saves feature-flagged off.

### Phase C — Persistence design validation
- Measure real serialized state sizes and save frequency from synthetic/test careers.
- Review PostgreSQL schema, API authorization, concurrency, rate limits, retention, backup/restore, and account deletion.
- Add migration and API tests in staging only.
- Establish per-user quotas and operational dashboards before enabling saves.

### Phase D — Staged save implementation
- Implement authenticated CRUD/checkpoint endpoints with ownership and optimistic concurrency.
- Add explicit save/load, bounded autosave, migration/version compatibility, corruption recovery, and conflict UX.
- Run abuse tests and mixed-load tests against staging; verify no material regression to core SportSmack workloads.
- Roll out behind a small-cohort feature flag, with kill switch and clear support/restore procedure.

### Phase E — Other career games
- Reuse the same persistence envelope and security controls.
- Each sport gets its own pure domain engine and versioned state schema.
- Do not force arcade games into career persistence when the gameplay does not need it.

## 8. Decisions to confirm before persistence implementation

Proposed defaults (not yet implemented):
- Three active careers per user per game; user can archive/delete.
- One authoritative save per career plus a small bounded recovery history.
- Save at user request and safe match/week/season checkpoints; no per-play saves.
- Private saves; no public leaderboards until anti-cheat and moderation design is ready.
- PostgreSQL JSONB as source of truth; no new infrastructure.
- Initial maximum serialized payload target 64 KiB, to be confirmed from measured state.
- No production rollout without explicit approval after staging validation.

## 9. Current baseline and non-goals

The six games in the current Games release are quick-play, in-memory experiences. This proposal does not imply that they already support careers or persistent saves. It does not change their gameplay, create database tables, add endpoints, access Railway variables, or alter production. The first implementation target should be the separate Football Career mode and its multi-season engine, after the current arcade games have received hands-on UX validation.
