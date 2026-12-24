# ADR: Realtime and data-plane architecture for million-plus concurrent SportSmack users

**Status:** Proposed architecture for Phase 24.2–24.3 continuation; no runtime change approved in this record.  
**Scope:** Existing Game Hub chat/realtime notifications only. New arcade/gameplay features are out of scope.

## Current verified implementation

- API runs as two Railway replicas in one region; Worker is separate.
- Socket.IO is attached to the API process.
- Transport is WebSocket-only because Railway does not provide sticky sessions.
- Socket.IO cross-replica coordination uses the standard @socket.io/redis-adapter createAdapter(pubClient, subClient).
- Redis client library is ioredis; backend manifest declares ioredis ^5.11.1 and @socket.io/redis-adapter ^8.3.0.
- Railway Redis was previously observed as Redis 8.2.11.
- PostgreSQL/Prisma is the durable source of truth for chat history and product data.
- Per-replica active socket and event-loop diagnostics exist.
- Cross-replica Game Hub delivery/history integration is tested.
- The 1,000-connection / 30-minute staging soak passed; this is the accepted baseline, not a million-socket proof.

## Why the existing topology cannot simply be multiplied to one million sockets

The current Redis Pub/Sub adapter forwards inter-server packets through Redis Pub/Sub. Every Socket.IO node participating in the cluster receives adapter broadcasts and filters for its local rooms. At high node counts and high message fan-out, this creates a central pub/sub throughput and fan-out constraint. One Redis service in one region is a single scaling and failure domain.

The existing 2 API replicas are also responsible for REST requests, authentication, and other work. A million long-lived sockets should not compete with feed/profile/fantasy HTTP traffic for the same Node.js event loop and memory envelope.

## Candidate realtime design

### A. Separate realtime gateway tier

- Keep REST/API replicas responsible for ordinary HTTP and domain commands.
- Introduce independently scalable Socket.IO gateway replicas for Game Hub chat and realtime notifications.
- Gateways authenticate users using a backend-issued, short-lived, revocable session credential or a validated HttpOnly cookie strategy; do not trust client-supplied user IDs or room IDs.
- Keep room authorization and message-write authorization server-side.
- Persist messages and authoritative state through the existing API/domain service or a dedicated chat write path; gateways must not become a second source of truth.
- Add connection admission limits, per-user/device limits, heartbeat configuration, reconnect jitter, backpressure, bounded outbound queues, graceful drain, and per-node connection/event-loop diagnostics.
- WebSocket-only transport can remain to avoid sticky-session requirements, provided the ingress supports long-lived WebSockets and graceful draining.

### B. Redis sharded Pub/Sub option

The official Socket.IO Redis adapter recommends the sharded adapter for new developments and documents Redis 7+ plus ioredis 5.9+ support. For ioredis Cluster, the adapter requires shardedSubscribers: true.

Current dependency versions (ioredis ^5.11.1 and Redis 8.2.11) meet the documented version floors, but the current single Redis node is not a Redis Cluster. Therefore:
- Do not switch to createShardedAdapter against the existing single-node Redis connection by assumption.
- First provision a staging Redis Cluster or a compatible multi-node Redis topology.
- Implement a staging-only adapter abstraction and test cross-node room delivery, dynamic room subscriptions, disconnect/reconnect, node loss, Redis node loss, and message fan-out.
- Confirm Railway/private-network connection semantics, TLS/ACL configuration, and the supported Redis cluster topology before choosing the provider.
- Preserve the current standard adapter as the fallback until the new topology is proven.

Reference: https://socket.io/docs/v4/redis-adapter/

### C. Redis Streams adapter option

The Socket.IO Redis Streams adapter supports ioredis and Redis Cluster, has a configurable stream count, and supports connection-state recovery. It may be a better fit if bounded packet persistence/recovery is valuable, but it introduces stream retention, trimming, memory/storage, and read-consumer tuning concerns.

Evaluate it against the sharded Pub/Sub option using:
- room-specific and namespace-wide fan-out costs;
- publish-to-delivery latency and throughput;
- memory/storage growth and trimming behavior;
- gateway node churn and reconnect recovery;
- duplicate/missing event semantics;
- Redis failover and recovery behavior;
- operational complexity and cost.

Reference: https://socket.io/docs/v4/redis-streams-adapter/

## Candidate database design

- Retain PostgreSQL as authoritative durable storage.
- Introduce a separately managed realtime write path only if measured transaction contention warrants it.
- Evaluate PgBouncer/connection pooling with Prisma, PostgreSQL HA/failover, read replicas for safe read-only paths, and write-primary budgets.
- Do not assume read replicas help chat writes or strongly consistent fantasy transactions.
- Keep message history pagination bounded and indexed; never broadcast full history to every connected client.
- Keep chat fan-out ephemeral and message persistence durable; reconnect must fetch authoritative history and deduplicate by message ID.

## Target topology (logical, not a current deployment)

1. CDN / edge for static and public sports data.
2. Horizontally scaled stateless REST API.
3. Independent Socket.IO realtime gateway pool.
4. Redis Cluster / sharded Pub/Sub or Redis Streams tier dedicated to realtime coordination.
5. PostgreSQL HA primary with read replicas for eligible reads and a connection pooler.
6. Durable worker/queue tier for notifications, sports-data refresh, media lifecycle, and asynchronous feed fan-out.
7. Multi-region only after data consistency, session affinity, failover, and budget are defined.

## Implementation gates

1. Create a staging Redis Cluster and prove adapter compatibility without changing production.
2. Add a separate staging realtime service and move only test Game Hub clients to it.
3. Prove room authorization, cross-gateway delivery, reconnect/history recovery, backpressure, graceful drain, and node failure.
4. Benchmark the new gateway/Redis architecture independently from the REST API; do not rerun old feed tests unless the HTTP path changes.
5. Add mixed workload tests only after component-level gates pass.
6. Promote to production only after cost, SLO, rollback, monitoring, and incident-response approval.

## Decision

Do not modify the current production adapter or Redis topology yet. The first implementation step is a staging-only architecture spike that provisions a compatible Redis Cluster and compares sharded Pub/Sub with Redis Streams. This is a new architecture test and does not repeat the already-passed 1,000-connection baseline.
