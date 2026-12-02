# Phase 22.5 — progressive staging capacity tests

Status: preparation in progress; no Phase 22.5 tests have been run by this document.
Environment: staging only.
Production load tests: prohibited in this phase.

## Objective

Increase feed request load and persistent Socket.IO connection load in controlled increments, identify the first repeatable bottleneck, and distinguish application/service limits from load-generator limits. Do not scale infrastructure pre-emptively.

Phase 22.4 is closed. Its idle infrastructure snapshot is not a substitute for resource metrics during load. The successful Phase 22.3 1,000-connection / 30-minute soak and the Phase 22.2 1,000-VU synthetic feed run are separate workloads and must remain separately reported.

## Safety and test prerequisites

- The k6 feed script rejects any BASE_URL or FRONTEND_URL other than the exact staging origins:
  - API: https://sportsmack-api-staging-production.up.railway.app
  - Frontend origin: https://ss-new-backendfromr-git-staging-sport-smack.vercel.app
- The feed script limits VUS to an integer from 1 through 5,000 and USER_COUNT to 1 through 100.
- Keep load-test accounts and their password/secret in the operator's local environment. Never commit, print, or paste credentials.
- Use the existing staging load-test accounts (default email prefix loadtest) and the staging LOAD_TEST_SECRET.
- Do not use production API/frontend URLs, production credentials, or production secrets.
- Run only one capacity workload at a time. Do not overlap feed and Socket.IO tests.
- Confirm staging API and Worker are healthy before each run. Stop if staging has an active incident, deploy, migration, or unrelated load.
- Record the staging deployment commit SHA, test start/end time, test parameters, k6 output, Railway service metrics, database/Redis observations, and generator CPU/memory.
- Do not modify pool sizes, replicas, database indexes, Redis configuration, or Railway service limits during a test series. Diagnose a suspected bottleneck before making any change.
- The feed script performs both GET /api/posts and GET /api/posts/social per iteration, then sleeps four seconds. Its VU count is not a count of unique users: VUs rotate across the configured USER_COUNT authenticated test accounts.

## Feed test sequence

The current k6 script uses a five-minute ramp profile by default:
- 1 minute to 25% of target VUs.
- 1 minute to 50%.
- 1 minute to 100%.
- 2 minutes holding at target.

Thresholds in the script:
- HTTP request failure rate below 1%.
- p95 request duration below 2,000 ms.
- p99 request duration below 5,000 ms.

Progress only after reviewing each completed result:

| Order | Target VUs | Duration/profile | Status |
|---|---:|---|---|
| 1 | 1,500 | Existing 5-minute ramp/hold profile | First test; pending |
| 2 | 2,000 | Same profile | Only after 1,500 passes and metrics are reviewed |
| 3 | 2,500 | Same profile | Only after 2,000 passes and metrics are reviewed |
| 4 | 3,000 | Same profile | Only after 2,500 passes; heightened caution due to earlier 3,000-VU p95 8.34s failure |

The historical 2,000-VU / 5-minute test (p95 514.73 ms) used a different workload/data profile from the later synthetic 1,000-VU test (p95 1.29s). Do not treat them as a clean scaling curve. The earlier 3,000-VU test failed with p95 8.34s; therefore, 3,000 VUs are not an initial target.

For each test, capture:
- VUs achieved, iterations, requests/sec, total requests and checks.
- HTTP failure rate and check success rate.
- p50, p90, p95, p99, average and max request duration.
- API replica CPU/memory individually, restarts and errors.
- Worker, PostgreSQL and Redis CPU/memory, connections/clients, and relevant error/latency indicators.
- k6 generator CPU/memory, event-loop/host pressure, and network symptoms.

Stop the series immediately if:
- HTTP failures reach or exceed 1% or the script threshold fails.
- p95 reaches or exceeds 2 seconds or p99 reaches or exceeds 5 seconds.
- A service restarts, becomes unhealthy, reports OOM, or emits correlated application errors.
- PostgreSQL connection pressure, blocked sessions, connection timeouts, Redis evictions/rejections, or sustained command latency appears.
- The load generator itself is saturated or its network becomes unreliable.

A failed threshold is a stop-and-investigate result, not an invitation to immediately raise limits or retry at a higher load.

## First feed test — operator command

After this branch's safety-guard change is merged into staging and the staging code is deployed:

```powershell
Set-Location C:\Users\tor99\ss_new\SportSmack

k6 version

$env:BASE_URL = 'https://sportsmack-api-staging-production.up.railway.app'
$env:FRONTEND_URL = 'https://ss-new-backendfromr-git-staging-sport-smack.vercel.app'

# TEST_PASSWORD and LOAD_TEST_SECRET must already be set locally
# to the staging load-test account password and staging secret.
# Do not echo them or paste them into chat.

k6 run -e VUS=1500 -e USER_COUNT=25 -e DURATION=5m .\load-tests\api-feed-persistent.js
```

The default RAMP=true profile defines the actual five-minute stages; DURATION is relevant only if RAMP=false. Do not set RAMP=false for the first 1,500-VU run.

Before running, confirm that the shell contains the two required secret variables without printing their values:

```powershell
if (-not $env:TEST_PASSWORD -or -not $env:LOAD_TEST_SECRET) {
  throw 'Staging TEST_PASSWORD and LOAD_TEST_SECRET must be set in this PowerShell session.'
}
```

## Socket.IO progression

After feed testing is complete and reviewed, test persistent connections separately using the existing staging-only `backend/scripts/phase22SocketLoad.js` harness. It has its own exact staging API host/frontend-origin guard, reconnect recovery, replica distribution, event-loop and generator RSS measurements.

Recommended progression:
1. 1,500 connections, 180-second ramp, 600-second hold.
2. 2,000 connections, 240-second ramp, 600-second hold, only after 1,500 passes.

Use 25–100 existing staging load-test accounts. Never exceed the harness's 2,000-connection cap without a separately reviewed code change. Capture API/Worker/PostgreSQL/Redis metrics during the exact test window. Do not overlap the Socket.IO test with feed load.

## Interpretation and limits

- VUs are HTTP workload generators, not equivalent to simultaneous human users or persistent WebSocket connections.
- A successful persistent connection soak does not prove the same number of active message senders or high message fanout.
- A test passing on the current staging dataset/topology does not establish production capacity or million-user capacity.
- If a test is limited by the local generator, improve or relocate the generator before attributing the result to SportSmack.
- No infrastructure upgrade is justified until a repeatable bottleneck is observed and attributed.

## Phase 22.5 deliverables

Maintain a result table for each run with target/achieved VUs or connections, duration, commit SHA, error rate, latency percentiles, throughput, per-service resource peaks, generator health, and pass/fail decision. Link raw output or attach it to the phase record without including secrets or user content.


---

## Run 22.5.1 — 1,500-VU feed test — 2026-12-02

### Result

Test ran against staging using the five-minute ramp profile and 25 authenticated test accounts.

- Runtime reported: 5m46.2s.
- Maximum VUs: 1,500.
- HTTP requests: 79,877; 230.70 requests/second.
- Iterations: 39,926; 115.31 iterations/second.
- HTTP failures: 0 / 79,877 (0%).
- Checks: 199,680 / 199,680 passed.
- Request duration: average 1.70s; median 1.16s; p90 3.14s; p95 3.91s; p99 18.17s; maximum 20.23s.
- Thresholds failed: p95 below 2,000ms and p99 below 5,000ms.
- Railway reported API peak 3.5 vCPU and 637 MB memory; Worker 0 displayed CPU and 160 MB memory; PostgreSQL 0.6 vCPU and 118 MB memory; Redis 0 displayed CPU and 17 MB memory.
- Local k6 generator: Windows Task Manager CPU reached 100%; memory remained around 3.6 GB of 4.0 GB.

### Interpretation

This is a failed performance-threshold run with zero HTTP request failures and all response checks passing. The local load generator was visibly CPU-saturated and close to exhausting physical memory. Therefore the request latency and throughput cannot be treated as a clean measurement of backend capacity. Client-side scheduling, response processing, and memory pressure may have materially affected the measurements.

The API CPU peak is a reason to inspect per-replica CPU and the existing privacy-safe `feed_diagnostics` records, but the available aggregate peak does not establish sustained API saturation or identify a slow code path. PostgreSQL and Redis readings do not currently demonstrate a database or cache capacity limit.

### Decision

- Do not advance to 2,000, 2,500, or 3,000 VUs using this same local generator.
- Do not increase Railway resources, change pool sizes, add indexes, or change Redis settings based solely on this run.
- Inspect staging API `feed_diagnostics` logs for the test window and per-replica CPU graphs.
- For a valid higher-load capacity measurement, use a load generator with sufficient independent CPU and memory headroom (for example, a properly sized separate machine or a managed/distributed k6 load generator). Keep the test staging-only.
- A lower-VU local run may be used only to characterize the local generator's safe operating range; it is not a substitute for the higher-capacity test.

Phase 22.5.1 status: threshold failure; backend capacity conclusion deferred pending generator and API diagnostics.


### Follow-up log interpretation

The operator also observed repeated `feed_diagnostics` warning records during the run. These are intentional slow-request diagnostic warnings, not application exceptions: `feedDiagnostics.js` calls `logger.warn` when a feed route's measured server-side duration reaches the default 250 ms threshold. The supplied examples show route durations of approximately 250.62–262.81 ms; social-graph work approximately 42.77–45.33 ms; post fetch approximately 106.73–115.71 ms; and count aggregation approximately 100–103.64 ms. This confirms that at least some feed requests were taking around a quarter-second inside the API route, but those samples do not explain the much higher end-to-end p95/p99 by themselves and are not a representative latency distribution.

The operator also observed `High Node.js heap usage` warnings with one sample reporting heapUsed 18,640,320 bytes, heapTotal 20,647,936 bytes (90%), and RSS 87,336,? bytes (the log sample's RSS field was 87,336,?; use the exact raw value if separately retained). The warning is emitted by a 60-second process timer when `heapUsed / heapTotal >= 0.90`. It is a ratio to V8's currently allocated heap, not a percentage of the Railway 8 GB service memory limit. In the supplied sample, heapTotal was about 19.7 MiB and heapUsed about 17.8 MiB; RSS was about 83.3 MiB. This warning alone does not establish a memory leak, sustained memory pressure, or imminent OOM. Observe whether heapUsed, heapTotal, and RSS continue growing across time and whether GC/latency/restarts correlate.

The supplied per-service CPU peak of 3.5 vCPU is recorded as the API service/dashboard value; it was not independently attributed to one specific API replica. The feed diagnostic sample identifies one replica ID, but the operator has not yet supplied a per-replica metric split or a count/distribution of diagnostic events across both replicas.
