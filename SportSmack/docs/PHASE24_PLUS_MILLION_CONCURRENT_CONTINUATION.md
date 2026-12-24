# SportSmack scale-readiness — supplemental continuation

**This is an ongoing architecture workstream, not a numbered phase sequence.** The original rollout sequence remains: Phases 25–27 establish the controlled 25-user beta; Phase 28 delivers account-backed game progression and save persistence. This document must not renumber or replace those scopes.

**Initial scale scope:** social network, sports scores/news/teams, fantasy football, bracket challenges, profiles/friends, notifications, media, and existing Game Hub chat. New playable arcade/gameplay features are excluded from the initial scale and mobile scope.

## Existing foundations to reuse

- Centralized Prisma client and PostgreSQL-backed authoritative state.
- Shared Redis, Redis-backed rate limiting/cache, Socket.IO Redis adapter, and Redis worker lock.
- HttpOnly `smack_auth` cookie authentication.
- API and Worker separated operationally, with worker lock coordination.
- Two API replicas in the later deployment baseline.
- WebSocket-only Socket.IO transport for Railway ingress without sticky sessions.
- Per-replica Socket.IO connection/event-loop diagnostics.
- Cross-replica authenticated Game Hub delivery and persisted history tests.
- A 1,000-persistent-Socket.IO-connection / 30-minute staging soak passed.
- Feed indexing/cache improvements, health checks, security hardening, backup/restore, media lifecycle, account deletion, privacy, and moderation work.

Do not rerun accepted lower-tier tests simply to regenerate evidence.

## Evidence boundary

Historical Phase 22–23 runs include successful 1,000-VU and 2,000-VU read workloads, separate 1,000-persistent-socket soak, and 1,250-VU feed-read runs. Other workloads at 500, 1,500, and 3,000 VUs showed material tail-latency degradation. These runs differ in fixtures, duration, request mix, and concurrency semantics; they are not one capacity curve.

VUs are not persistent connected users. Feed reads are not equivalent to active users posting, chatting, using fantasy, or uploading media. One million registered accounts, monthly visitors, concurrent sessions, and simultaneous active sockets are different capacity targets.

**Conclusion:** the platform has meaningful scale-enabling foundations, but one million simultaneous active users or one million concurrent WebSocket connections have not been demonstrated.

## Practical execution policy

1. Finish the 25-user beta gates and Phase 28 staging save acceptance.
2. Open a controlled beta only after the existing acceptance criteria are satisfied; retain the 25-user cap initially.
3. Monitor real API latency/errors, database connection use, Redis memory/latency, socket counts/reconnects, worker health, sports-provider behavior, and media cost.
4. Expand the audience in measured cohorts only when the previous cohort remains healthy and the operator can support it.
5. Add a dedicated realtime tier, Redis sharding/cluster, PostgreSQL read scaling, durable queues, or multi-region topology only when measured bottlenecks justify them and the costs are approved.

## Architecture areas to address as usage grows

- **Realtime:** define socket/message budgets, admission controls, backpressure, reconnect jitter, room fan-out, graceful drain, and broker topology. Separate the realtime tier only if it competes with REST API SLOs.
- **Database:** calculate the total connection budget across API replicas, workers, and operator jobs; measure pool wait, slow queries, locks, and transaction latency before adding read replicas or a pooler.
- **Social feeds:** retain bounded cursor pagination and privacy-safe invalidation; evaluate hybrid fan-out only when measured hot users/teams require it.
- **Asynchronous work:** add durable queues, idempotent consumers, retries, dead-letter visibility, and queue-age alerts only when current worker polling/outbox patterns become a bottleneck.
- **Global delivery:** use CDN/object storage for static/public content; defer multi-region stateful services until audience, consistency needs, and cost justify them.

## Minimal operational visibility

Reuse existing request IDs/timing, per-replica diagnostics, slow-query logs, health endpoints, admin metrics, hosting metrics, and backup/restore evidence. The most useful incremental gaps are aggregated request latency percentiles, Postgres pool saturation, Redis latency/memory/evictions, worker last-success/backlog, sports-provider cache freshness/errors, and media cost.

Do not add behavioral tracking, advertising SDKs, or a costly observability stack. Never record message bodies, private post content, tokens, email addresses, or other sensitive payloads in metrics.

## Cost and change guardrails

- Keep the current Vercel + Railway + PostgreSQL + Redis + Cloudflare architecture while it meets the beta workload.
- No speculative Redis Cluster, realtime service, Postgres replicas, queue service, or multi-region spend.
- No production data/schema changes, production load tests, or production infrastructure changes without explicit approval.
- Never inspect or change Railway variable values.
- Reuse existing evidence and test only a specific unresolved gap or material architecture change.
- One million concurrent users remains a long-range ambition, not a beta launch gate or current capacity claim.
