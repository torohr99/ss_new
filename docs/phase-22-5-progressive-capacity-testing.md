# Phase 22.5 — progressive staging capacity tests

Status: in progress; the first 1,500-VU run failed its latency thresholds but was confounded by local generator saturation. A cloud-executed retest is planned.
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
- Use Grafana Cloud k6 Secrets Management for the staging credentials. The current script expects the exact secret names `sportsmack.test.password` and `sportsmack.load.test.secret`.
- Use the existing staging load-test accounts (default email prefix loadtest) and the staging load-test secret. Never commit, print, or paste credential values.
- For cloud execution, use `k6 cloud run` without `--local-execution`; the latter runs the VUs locally and would reproduce the laptop-generator limitation.
- Do not use production API/frontend URLs, production credentials, or production secrets.
- Run only one capacity workload at a time. Do not overlap feed and Socket.IO tests.
- Confirm staging API and Worker are healthy before each run. Stop if staging has an active incident, deploy, migration, or unrelated load.
- Record the staging deployment commit SHA, test start/end time, test parameters, k6 output, Railway service metrics, database/Redis observations, and generator CPU/memory.
- Do not modify pool sizes, replicas, database indexes, Redis configuration, or Railway service limits during a test series. Diagnose a suspected bottleneck before making any change.
- The feed script performs both GET /api/posts and GET /api/posts/social per iteration, then sleeps four seconds. Its VU count is not a count of unique users: VUs rotate across the configured USER_COUNT authenticated test accounts.

## Feed test sequence

The updated k6 script defaults to a short cloud-friendly profile:
- 1 minute ramp from zero to the target VUs.
- 2 minutes holding at the target.
- 30 seconds ramp-down.

The script reads Grafana secrets `sportsmack.test.password` and `sportsmack.load.test.secret` during `setup()`. Local runs can still use `TEST_PASSWORD` and `LOAD_TEST_SECRET` environment variables. The cloud test receives non-secret configuration through `-e` flags.

Thresholds in the script:
- HTTP request failure rate below 1%.
- p95 request duration below 2,000 ms.
- p99 request duration below 5,000 ms.

Progress only after reviewing each completed result:

| Order | Target VUs | Duration/profile | Status |
|---|---:|---|---|
| 1 | 1,500 | 1-minute ramp + 2-minute hold + 30-second ramp-down | Cloud retest; first |
| 2 | 2,000 | Same short profile | Only if 1,500 passes all thresholds and metrics are reviewed |
| 3 | 2,500 | Same short profile | Only if 2,000 passes all thresholds and metrics are reviewed |

Conservative budget: reserve up to four billable minutes at the maximum VU count per run. That is at most 100 VUH at 1,500 VUs, 133.4 VUH at 2,000 VUs, and 166.7 VUH at 2,500 VUs (400.1 VUH total). Actual billed usage may be lower because the ramp does not hold the maximum VU count for the entire reserved period. Check the Grafana usage meter after each run. Do not start the next run if the remaining monthly allowance is insufficient. The prior 3,000-VU test already failed and is not part of this planned sequence.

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

## Cloud feed test — operator command

After this PR is merged into `staging`, run the script from your local repository. The script is uploaded to Grafana by the CLI; it is not deployed to the API. No application-code deployment or database migration is required for this test-harness-only change:

```powershell
Set-Location C:\Users\tor99\ss_new\SportSmack

k6 version
k6 cloud login
k6 cloud project list
```

`k6 cloud login` prompts for the Grafana k6 API token and stack. Do not paste the token into chat or commit it. If the account has multiple projects, select the intended project in Grafana's UI before running or use the project selection supported by your CLI.

Run the first cloud test from the repository root (the script is packaged and uploaded by the CLI):

```powershell
k6 cloud run `
  -e BASE_URL=https://sportsmack-api-staging-production.up.railway.app `
  -e FRONTEND_URL=https://ss-new-backendfromr-git-staging-sport-smack.vercel.app `
  -e VUS=1500 `
  -e USER_COUNT=25 `
  -e RAMP_DURATION=1m `
  -e HOLD_DURATION=2m `
  .\SportSmack\load-tests\api-feed-persistent.js
```

The script retrieves the two credentials by their Grafana secret names inside `setup()`; do not pass credential values using `-e`, shell variables, or command-line arguments. Do not add `--local-execution`.

Only after the 1,500-VU test passes the HTTP failure, p95, and p99 thresholds and the service metrics are reviewed, run the same command with `VUS=2000`. Only after 2,000 passes should the 2,500-VU run be considered. Stop at the first failed threshold. Record the Grafana run URL and VUH usage for every run.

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

The operator subsequently confirmed that filtering Railway logs for `High Node.js heap usage` returned no records. The heap warning is therefore not supported as a cause of this run and should not be treated as an active issue.

The operator supplied per-replica peak metrics for the test window: API replica 1 reached 2.49 vCPU and 367 MB memory; API replica 2 reached 0.75 vCPU and 268 MB memory. The readings rose from lower levels shortly before the end of the test and remained near their peaks for approximately 1–2 minutes. No replica restart was observed. These readings show uneven API replica load but do not demonstrate either replica reaching its configured 8-vCPU/8-GB service limit. The earlier aggregate API peak of 3.5 vCPU / 637 MB should not be used as a per-replica figure.

The user reconfirmed that PostgreSQL, Redis, and the Worker did not show comparable pressure during this test. The local Windows k6 generator reached 100% CPU and approximately 3.6 GB of 4.0 GB RAM. Consequently, the 1,500-VU latency result remains confounded by generator saturation; a cloud-executed retest is the next evidence-gathering step.
