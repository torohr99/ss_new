# Phase 22.3 — Cross-replica Game Hub integration test

## Capacity evidence (2026-12-01)

The staging Socket.IO persistent-connection harness completed:

| Test | Ramp | Hold | Connections established | Active at hold end | Disconnect/recovery |
|---|---:|---:|---:|---:|---|
| 1,000 connections | 180 s | 10 min | 1,000 | 1,000 | 0 unexpected disconnects; 1 connect error and 1 reconnect attempt were recorded |
| 1,000 connections | 180 s | 30 min | 1,000 | 1,000 | 0 connection errors, reconnect attempts, or unexpected disconnects |

Both API replicas were represented in each run. The 30-minute soak is the clean exit result. No Railway application errors were reported. Do not repeat lower connection counts just to reconfirm these results.

These results validate 1,000 persistent WebSocket connections for the tested staging topology and workload. They do not establish capacity for 1,000 simultaneous message senders, millions of users, or a different traffic mix.

## Integration test added

Run from `SportSmack/backend`:

```powershell
npm.cmd run test:socket-integration
```

The script is intentionally hard-restricted to the exact staging API host and staging frontend origin. It:

1. Logs in two existing staging load-test accounts.
2. Confirms an unauthenticated WebSocket connection is rejected.
3. Connects the two authenticated clients to different API replicas, using `server_info` and bounded retries.
4. Joins both clients to the same valid Game Hub game.
5. Sends one uniquely marked message from the sender.
6. Requires exactly one `new_message` delivery to the client on the other replica.
7. Disconnects that recipient, reconnects it, rejoins the game, and verifies the uniquely marked message is present in the returned chat history (the history is read from PostgreSQL by the application).
8. Disconnects all test sockets.

The script does not create users, change team follows, run migrations, or alter production. The test message is intentionally uniquely marked. If direct staging DB cleanup is not configured, the script prints the exact marker so it can be removed manually.

## Operator setup

Use a valid upcoming or live game shown in the staging Game Hub. The sender account must follow one of the two teams in that game; otherwise the application's `send_message` authorization will reject the test. The receiver can be any authenticated staging account.

Set the game and account indices. The defaults use `loadtest01` as sender and `loadtest02` as receiver. If needed, change the indices to existing load-test accounts; do not create new accounts for this test.

```powershell
Set-Location C:\Users\tor99\ss_new\SportSmack\backend

$env:BASE_URL = "https://sportsmack-api-staging-production.up.railway.app"
$env:FRONTEND_URL = "https://ss-new-backendfromr-git-staging-sport-smack.vercel.app"

$env:GAME_LEAGUE = "nfl"
$env:GAME_ID = "REPLACE_WITH_VALID_STAGING_GAME_ID"
$env:SENDER_INDEX = "1"
$env:RECEIVER_INDEX = "2"
$env:REPLICA_PAIR_ATTEMPTS = "12"

# Keep the existing TEST_PASSWORD, LOAD_TEST_SECRET, and TEST_EMAIL_PREFIX
# values in this PowerShell session. Do not paste or print them.
npm.cmd run test:socket-integration
```

Supported `GAME_LEAGUE` values are `nfl`, `nba`, `mlb`, `nhl`, `ncaam`, `ncaaw`, `ncaaf`, `ncaab`, `wnba`, and `premier-league`. `GAME_ID` is the ESPN event/game ID used by the staging Game Hub.

If the sender does not follow either team, log into staging with that load-test account and add one of the game's teams to its followed teams, then rerun. Do not change application authorization to make the test pass.

## What the current authorization model means

The current chat handler requires an authenticated socket. It allows authenticated users to join a supported game room and receive its chat history/messages; it separately requires the sender to follow a team in the game before accepting `send_message`. Therefore, the existing product behavior is authenticated read access with team-follow-gated write access—not private room membership.

The integration test validates that unauthenticated sockets are rejected and that the sender's authenticated message is delivered across replicas. It does **not** claim that authenticated non-followers are unable to read a room. If the intended product policy is that non-followers must also be unable to join or receive messages, that is a separate authorization/product change and needs an explicit decision plus dedicated tests. Do not silently change that policy as part of capacity testing.

## Expected pass criteria

- The two test clients report different API replica IDs.
- Both authorized `join_game` acknowledgements succeed.
- An unauthenticated socket receives `connect_error` and never connects.
- The observer receives exactly one matching `new_message` event.
- After disconnect/reconnect/rejoin, the observer's returned history contains exactly one matching message.
- No production service or database is targeted.

A failure to find a different replica within the configured attempts is an inconclusive placement failure, not proof that cross-replica delivery is broken. Rerun once; if repeated, inspect per-replica connection diagnostics before changing infrastructure.

## Removing the test message

If the script reports that the message was not automatically cleaned, copy its exact `testMessageMarker` from the JSON output and run this statement against **staging PostgreSQL only**, replacing the marker literally:

```sql
DELETE FROM "GameMessage"
WHERE "content" = 'PASTE_EXACT_PHASE22_SOCKET_INTEGRATION_MARKER'
  AND "gameId" = 'THE_GAME_ID_USED_FOR_THE_TEST'
  AND "league" = 'THE_LEAGUE_USED_FOR_THE_TEST';
```

Check that exactly one row was deleted. Do not run this against production.

Optional automatic cleanup is available only when all three environment values are set: `DATABASE_URL` (staging connection), `SPORTSMACK_TEST_TARGET=staging`, and `SPORTSMACK_TEST_DB_HOST` (the exact hostname in that staging URL). The script checks the target flag and hostname before issuing a delete constrained by the exact unique marker, game, league, and sender user ID. Do not set these variables for a production database.

## Phase 22.3 exit decision

The 1,000-connection / 30-minute soak is complete. Phase 22.3 can be closed after this cross-replica integration test passes and its result is recorded. No additional 1,000-connection soak is required unless the integration test reveals an issue or the staging topology changes.
