# SportSmack — accepted Phase 23–24 evidence register

This register captures prior work to reuse. It is not a new test plan. Do not rerun accepted tests solely to regenerate these results.

## Phase 23 — staging scale and recovery

### Feed-read load test

Two repeatable 1,250-VU staging feed-read runs passed using 25 shared staging accounts.

Recorded aggregate result:
- 804,791 requests
- 431.76 requests/second
- p95 140.32 ms
- p99 211.83 ms
- 0 failed requests

This is a read-heavy synthetic feed workload. 1,250 VUs are not 1,250 persistent WebSocket connections and do not equal 1,250 simultaneously active human users.

Related earlier Phase 23 evidence:
- Run 48355714751: 1,000 VUs, 12-minute ramp / 15-minute hold; 566,199 requests, 336.7 RPS, p95 1.07 s, p99 2.03 s, zero request/check failures.
- Run 47967817318 was a smaller-data 1,000-VU pass (p95 109 ms); other 1,000-VU attempts were slower/failing, showing workload/data and test-run variation. Do not use the best isolated run as a universal capacity claim.

### Realtime and recovery

- 250 passive WebSocket connections held for 10 minutes.
- A separate 250-socket API-failure/recovery exercise recorded 131 disconnected/reconnected clients and zero unrecovered clients.
- PostgreSQL and Redis dependency readiness/restart recovery was exercised; /api/status returned healthy after recovery.
- Cleanup completed and no residual Game Hub records remained from the tested workflow.
- This Phase 23 scope was a much smaller active Game Hub workload plus passive sockets; it did not validate hundreds of thousands or one million simultaneous sockets.

### Security and deployment

- PR #93 merged; CI run 48790192193 passed backend, frontend, and Worker checks.
- Socket.IO dependency chain was hardened: Socket.IO 4.8.3, Engine.IO 6.6.13, ws 8.23.2.
- Dependency audit reported zero vulnerabilities at that closeout.

## Phase 22 evidence retained from its own reports

These tests are separate workloads and must not be collapsed into one scaling curve:
- 1,000 VUs / 30 minutes: p95 85.56 ms, zero failed requests/checks on the clean run.
- 2,000 VUs / 5 minutes: p95 514.73 ms, zero failed requests/checks.
- 3,000 VUs / 2 minutes: p95 8.34 seconds; latency target failed.
- Another 500-VU run: p95 2.95 s, p99 6.25 s.
- Another 1,500-VU run: p95 16.09 s, p99 18.14 s, zero HTTP failures.
- Feed diagnostics later showed the Express app portion was fast in the sampled 100-VU workload while client-observed latency was mostly outside the measured Express lifecycle. The residual was not proven to be a specific Railway ingress fault.
- The later 1,000 persistent Socket.IO connection / 30-minute cross-replica test is recorded in docs/phase-22-3-socket-integration.md: all 1,000 active at hold end, zero connection errors/reconnects/unexpected disconnects on the clean run, and cross-replica message delivery/history verified.

The 500/1,500-VU high-latency results are not invalidated by the later 1,250-VU pass: scripts, fixtures, data shapes, generators, and workloads differed. The unresolved lesson is to validate each distinct workload and understand tail latency.

## Phase 24 — production launch and operational acceptance

Phase 24 was a production launch/operations hardening phase, not a million-concurrency proof.

Accepted operational evidence includes:
- Encrypted offsite backup creation and upload to Cloudflare R2.
- Backup artifact sportsmack-production-20261211T060417Z.dump.age, encrypted size 1,547,665 bytes, SHA-256 ef9fe65aceb0844ee1902c1133083971be292a2b31d0d6a7a7ee596a104761df.
- Prior isolated restore exercise used age 1.3.2 and Docker PostgreSQL database sportsmack_offsite_restore_20261111.
- Restored database comparison matched 28 tables plus schema, migrations, foreign keys, indexes, and recorded row counts; examples: User 62, Post 3, Comment 2, FantasyLeague 2, FantasyTeam 20, GameMessage 7,566.
- Restore work was isolated from production; it did not overwrite production data.
- Phase 24 production-readiness/operations closeout was recorded as GO for the then-defined production launch scope.

## Architecture already in place by later phases

Subsequent work (Phases 21–25) built on the Phase 1–24 foundation:
- Centralized Prisma/PostgreSQL authoritative state.
- Shared Redis, cache stampede protection, distributed rate limiting, Socket.IO Redis adapter, and worker lock.
- Two API replicas and a separate Worker.
- WebSocket-only Socket.IO transport because Railway does not provide sticky sessions.
- Per-replica socket and event-loop diagnostics.
- Cross-replica authenticated Game Hub delivery and durable chat-history verification.
- Account deletion, media outbox/deletion, shared fantasy/bracket league ownership transfer, moderation and privacy controls.

## What these results do and do not establish

They establish meaningful staging performance, reliability, and recovery tiers for their exact workloads. They do not establish:
- one million simultaneous active HTTP users;
- one million simultaneous WebSocket connections;
- one million concurrent message senders;
- one million users with realistic mixed feed, fantasy, sports, and chat activity;
- global multi-region failover at that scale.

The next scale work must reuse all the above evidence and focus only on the remaining architectural ceilings: single-region service topology, PostgreSQL write/read scaling, Redis/pub/sub capacity, dedicated realtime gateway architecture, durable queue throughput, feed fan-out, and global delivery. New tests should validate these material changes rather than repeat the accepted lower tiers.
