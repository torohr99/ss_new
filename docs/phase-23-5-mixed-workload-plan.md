# Phase 23.5 — Mixed HTTP and Socket.IO workload plan

**Status:** plan; no workload has been run under this combined profile  
**Target:** staging only  
**Purpose:** measure simultaneous authenticated HTTP feed traffic and persistent authenticated Socket.IO connections without confusing virtual users, connected sockets, and active chat senders.

## Why this is the next useful test

Phase 23 has now demonstrated a passing 1,000-VU read-only feed test (run #47967817318), and Phase 22 separately demonstrated 1,000 persistent Socket.IO connections. Those results were obtained in separate runs. They do not show how the services behave when HTTP traffic and persistent sockets coexist.

The next test should combine the two known workloads at a moderate, already-qualified level rather than increase HTTP VUs again.

## Stage A — passive mixed workload

Use the existing staging-only components:

- HTTP feed: `SportSmack/load-tests/api-feed-persistent-oss.js`
- Socket.IO connections: `SportSmack/backend/scripts/phase22SocketLoad.js`
- Exact staging API and frontend origins enforced by both scripts
- Existing 25 staging test accounts reused by the HTTP VUs and socket clients

Initial profile:

| Dimension | Target |
|---|---:|
| HTTP feed VUs | 250 |
| Authenticated persistent Socket.IO connections | 250 |
| Distinct provisioned test accounts | 25 |
| HTTP ramp | 5 minutes |
| Socket ramp | 5 minutes |
| Hold | 10 minutes |
| HTTP requests per feed iteration | 2 (global + social) |
| Chat message senders | 0 |
| Game-room joins | 0 |

The socket connections deliberately remain authenticated but do not join a Game Hub room or send messages. This isolates the cost of maintaining authenticated persistent connections while HTTP feed requests are active. It avoids turning a connection-capacity test into an uncontrolled burst of ESPN and AI calls from `join_game`.

Run both processes on the already-qualified GitHub-hosted runner, but capture host CPU/memory/network/FDs and process-level CPU/RSS for **both** k6 and the Node socket generator. Record each process exit code and the actual active socket count over the hold. If the runner is the limiting resource, reduce the combined workload or split the generator; do not attribute generator saturation to Railway.

## Stage A pass/stop gates

- k6 reaches 250 VUs; 250 sockets authenticate and remain connected for the full hold.
- HTTP failure rate <1%; p95 <2 seconds; p99 <5 seconds; all functional checks pass.
- No unexpected socket disconnects or unrecovered connections.
- No sustained generator CPU saturation, memory pressure, network saturation, or file-descriptor pressure.
- Per-replica API CPU/RSS, PostgreSQL connections/CPU/RSS, Redis clients/CPU/RSS, Worker metrics, and API logs are captured over the same UTC window.
- No restart loops, 5xx bursts, DB pool exhaustion, Redis errors, or unplanned deployment overlap.

If any gate fails, stop and diagnose. Do not automatically raise the load.

## Stage B — low-rate active Game Hub senders

Only after Stage A passes, add a separate low-rate active chat scenario:

- 25 authenticated room participants, using the existing 25 accounts.
- Up to 5 active senders, only after confirming those accounts follow a team in the selected staging Game Hub event.
- Start at one message per sender every 15 seconds (4 messages/minute/account), safely below the handler's 30-message/minute socket rate limit.
- Unique, clearly marked synthetic message content; no personal or real user content.
- Verify broadcast delivery to the intended room participants and persistence after reconnect.
- Record send acknowledgements, delivery count, duplicate/missing delivery, end-to-end latency, DB write rate, and cleanup outcome.
- Delete only the exact test messages by unique marker and sender/game scope after evidence has been captured.

Game-room joins perform external game-summary and AI-analysis work. Warm the event once and measure join traffic separately; do not have hundreds of sockets independently trigger external game lookups during the initial mixed test. Do not proceed with active senders until a valid staging event and test-account team-follow relationships are confirmed.

## Distinguish the populations

Every result must report these separately:

1. HTTP VUs — concurrent k6 execution contexts.
2. HTTP request rate — actual requests/second.
3. Persistent authenticated sockets — connected Socket.IO clients, regardless of activity.
4. Active senders — sockets generating chat messages and their messages/second.
5. Unique test accounts — actual provisioned identities (currently 25).

A socket connection is not an active sender, and multiple VUs/sockets reusing one account are not unique users.

## Required outputs

- k6 raw summary, log, and metrics.
- Socket harness JSON summary and logs.
- Synchronized generator host and per-process telemetry.
- Railway per-replica API, Worker, PostgreSQL, and Redis metrics.
- Start/end UTC timestamps, deployment SHA, script SHAs, account count, fixture state, and test profile.
- Concise pass/hold/stop decision and any observed bottleneck.

## Scope boundaries

- Staging only; never run this load test against production.
- No production scaling or Prisma pool changes as part of this test.
- No fixture cleanup until all Phase 23 tests that depend on it are complete.
- This test does not establish million-user capacity. It provides one controlled combined-workload data point to guide later architecture and cost modelling.
