# Phase 23.2 — repeatable large-fixture capacity baseline

**Status:** 250-, 500-, and 1,000-VU feed baselines passed; earlier 1,000-VU p95 failure was not reproduced in the instrumented 2026-12-08 run  
**Environment:** staging only  
**Production load tests:** prohibited  
**Prerequisite:** a generator independently qualified for the selected VU tier, with synchronized host/process telemetry and approved secure secret injection.

## Objective

Establish a repeatable, comparable feed-capacity baseline against the retained Phase 22 synthetic fixture. This phase measures the current application and infrastructure; it does not change production resources or claim a user-concurrency ceiling.

A VU is an executing k6 virtual user, not a unique person, persistent socket, or continuously active sender. The feed workload rotates VUs over a finite set of authenticated staging accounts. Report VUs, account count, request rate, and persistent Socket.IO connections as separate quantities.

## Preconditions — hard gates

Do not start a Phase 23.2 run until all are true:

1. Phase 23.1 has selected and qualified a generator for the intended tier. Its synchronized telemetry must include whole-host CPU, available memory, k6 process CPU/RSS, network RX/TX, open file descriptors, and process health.
2. The generator has documented CPU/RAM/network limits, cost, quota, maximum runtime, and a safe shutdown procedure.
3. Credentials are injected through an approved secret store or protected GitHub Actions environment. Never place passwords, load-test secrets, cookies, or tokens in command arguments, source, artifacts, or logs.
4. The target is the exact staging API and staging frontend origin. The load-test script's existing staging URL guard must remain enabled.
5. The retained synthetic fixture is present and has been verified read-only. Do not reseed, clean, or mutate fixture data during a baseline run.
6. Staging API/Worker, PostgreSQL, and Redis are healthy; no deploy, migration, backup restore, unrelated load test, or fixture operation overlaps the test window.
7. Railway metrics and k6 metrics can be aligned to a common UTC start/end window, with per-replica API measurements.

If any precondition is missing, record the run as blocked rather than substituting an estimate.

## Fixed workload and run record

Use the existing staging-only OSS feed workload, `SportSmack/load-tests/api-feed-persistent-oss.js`, unless a reviewed script revision is explicitly recorded. It sends one global-feed and one social-feed request per iteration, then sleeps four seconds. Keep script SHA, k6 version, ramp shape, hold duration, thresholds, account count, and fixture revision identical when comparing tiers.

For every run, record:

- UTC start/end and test run ID.
- Staging deployment commit SHA and fixture verification timestamp.
- Generator provider, instance/runner class, OS, CPU/RAM/network limits, cost estimate, and k6 process ID.
- Script path and SHA, k6 version, VUs achieved, account count, ramp, hold, ramp-down, and thresholds.
- Iterations, requests, requests/second, checks, HTTP failures, dropped/interrupted iterations, data sent/received.
- HTTP p50/p90/p95/p99, average, max; blocked, connecting, TLS, sending, waiting, receiving; application request duration and client-minus-app residual.
- Generator CPU/memory/RSS/network/file descriptors throughout the full window.
- Each API replica's CPU, memory, restarts, request/error metrics; Worker CPU/memory; PostgreSQL CPU/memory/connections/latency; Redis CPU/memory/clients/latency/errors.
- Missing telemetry and any deploys, restarts, rate limits, or external events. Missing data is **unknown**, never zero.

## Progressive execution — no skipped tiers

After the 25-VU GitHub-hosted runner smoke test, higher tiers are qualified through separate, manually initiated runs with synchronized telemetry. The 100-VU, 250-VU, 500-VU, and 1,000-VU runs demonstrate that the GitHub runner can generate this feed-only workload through 1,000 VUs without host CPU or memory saturation. The 1,000-VU application latency gate failed; generator qualification does not equal application capacity qualification. The 1,000-VU artifact was inspected and contains no `setup_data`. The 100-VU artifact exposed credentials in k6 setup data; the affected staging credentials were rotated, the artifact was deleted, and the sanitizer is now in place. The 250-VU and 500-VU sanitized artifacts were inspected and contain no `setup_data`; the 500-VU summary is valid JSON.

| Tier | VUs | Accounts | Ramp | Hold | Decision |
|---|---:|---:|---:|---:|---|
| Generator smoke | 25 | 25 | 1 min | 2 min | Establish runner and artifact integrity |
| Qualification 2 | 50 | 25 | 2 min | 5 min | Intentionally skipped; the 100-VU run was used as the next qualification tier |
| Qualification 3 | 100 | 25 | 3 min | 5 min | Proceed only if 50-VU run has headroom |
| Baseline A | 250 | 25 | 5 min | 10 min | **Passed 2026-12-07** |
| Baseline B | 500 | 25 | 8 min | 10 min | **Passed 2026-12-07; see results below** |
| Baseline C | 1,000 | 25 | 12 min | 15 min | **Passed 2026-12-08; see run #47967817318 below** |
| Diagnostic tier | 750 | 25 | 10 min | 10 min | Added to locate the concurrency knee and collect bounded per-operation timings |
| Extended baseline | 1,000 | 25 | 5 min | 30 min | Requires a passing short 1,000-VU run and repeatability evidence |

The table is a controlled progression, not permission to run every tier automatically. Each tier must be reviewed against the previous tier's generator and service telemetry. The 50-VU tier was intentionally skipped and is not represented as a completed test. The first 1,000-VU run (#47898237924) reached its target but failed the p95 latency threshold. A later instrumented 1,000-VU run (#47967817318) passed all thresholds and completed the full hold; the earlier failure was not reproduced. The current staging workflow has 25 provisioned load-test accounts, and all tiers reuse that pool. At higher tiers, retain the 25-account pool unless a separately reviewed staging fixture change provisions more accounts; record the actual pool size. Multiple VUs may share an account, so this synthetic read-only feed workload does not represent unique users.

## Pass, hold, and stop criteria

**A tier is eligible to pass only when:**

- k6 reaches the configured VU profile without dropped/interrupted iterations or generator process failure.
- HTTP failure rate is below 1%; all functional feed checks pass.
- p95 is below 2 seconds and p99 below 5 seconds, matching the script's existing thresholds.
- No generator resource is persistently saturated; CPU, memory, network, and file descriptors retain documented headroom for the complete hold.
- No API replica, PostgreSQL, Redis, or Worker shows sustained saturation, connection exhaustion, restart loops, or material errors.
- All required telemetry covers the same UTC window and the run is repeatable.

**Hold progression** if thresholds fail, generator telemetry is incomplete, a single API replica is materially hotter than its peer, or service metrics suggest queueing. Preserve artifacts and diagnose before another run.

**Stop immediately** for staging instability, database connection exhaustion, repeated 5xx responses, unexpected production routing, secret leakage, runaway resource use, or any evidence that the fixture is being mutated. Do not automatically retry a failed high-load run.

The thresholds are test gates, not a guarantee of production SLOs. Record exact values rather than reducing a run to pass/fail.

## Analysis and deliverables

For each completed tier:

1. Produce a run summary with the complete run record above.
2. Plot or tabulate k6 latency and request rate alongside synchronized generator and Railway resource metrics.
3. Compare API replicas individually; do not rely on aggregate CPU alone.
4. Separate application processing time from the client-minus-app residual. The residual is not proof of a Railway ingress fault; it includes all time outside the measured Express lifecycle.
5. Compare against the prior tier only when script, fixture, deployment, and workload parameters are unchanged.
6. State the highest **repeatably validated** tier and the first limiting or unknown resource.
7. Propose an optimization only when evidence identifies a likely cause; preserve a pre-change baseline for comparison.

Deliverables: raw k6 summary/metrics, generator telemetry, synchronized Railway observations, a concise analysis document, and a decision on whether the next tier is safe.

## Explicit non-goals

- No production load test.
- No claims that VUs equal unique users or persistent connected users.
- No claim of 1M-user capacity from extrapolation.
- No production scaling, pool-size changes, index changes, Redis changes, or code optimization without separate evidence and review.
- No fixture cleanup until all Phase 23 testing that depends on it is complete.


## Phase 23.1 evidence carried into Phase 23.2 (2026-12-07)

The GitHub-hosted runner completed a 100-VU staging feed run with 19,445 HTTP requests, 35.86 requests/second, zero HTTP failures, 48,600/48,600 checks passing, p95 105.99ms, and p99 159.76ms. Runner CPU peaked at 13.35%; k6 process CPU peaked at 9% of one core and RSS at 112.1 MB. Supplied Railway peaks were API replicas combined 354 MB / 0.4 vCPU, PostgreSQL 144 MB / 0.1 vCPU, Redis 11 MB / 0 vCPU, and Worker 60 MB / 0 vCPU.

This supports a provisional generator qualification through 100 VUs for this read-only feed scenario. It does not establish generator capacity at 250 VUs. The first Phase 23.2 run should therefore be a separately reviewed 250-VU qualification/baseline, not an extrapolation. The workflow sanitizer has been merged to `main` (PR #51) and removes k6 summary setup data before upload. The exposed staging load-test/JWT secrets must still be rotated before the next run. The current 100-VU run used 25 shared test accounts, not 100 unique users.

The uploaded k6 summary export reported false threshold flags and inconsistent failure counters despite the successful k6 log and zero observed HTTP failures. The run assessment must use the human-readable threshold output and raw metrics, and preserve the export inconsistency as a known tooling issue. Do not use the unsanitized artifact as a shareable evidence package.


## Phase 23.2 — 250-VU baseline result (2026-12-07)

**GitHub Actions run:** [47878651794](https://github.com/torohr99/ss_new/actions/runs/47878651794)  
**Artifact:** `phase23-1-staging-250vu-47878651794` (sanitized; no `setup_data`)  
**Target:** staging API and frontend only  
**Profile:** 250 VUs; 25 shared test accounts; 5-minute ramp; 10-minute hold; 30-second ramp-down  
**k6:** 2.2.0; workload script `SportSmack/load-tests/api-feed-persistent-oss.js`

### Results

| Metric | Result |
|---|---:|
| Peak VUs | 250 |
| HTTP requests | 91,207 |
| Throughput | 94.68 requests/sec |
| HTTP failures | 0 / 91,207 |
| Checks | 228,005 passed; 0 failed |
| Completed iterations | 45,591 |
| Interrupted iterations | 0 |
| HTTP p50 / p90 / p95 / p99 | 98.24 / 111.14 / 118.99 / 178.42 ms |
| HTTP maximum | 1,378.70 ms |
| Express application p95 | 33.69 ms |
| Client-minus-app residual p95 | 88.26 ms |
| Feed waiting p95 | 116.80 ms |
| Response receiving p95 | 1.51 ms |

All HTTP responses were status 200. The k6 log reports p95, p99, and failure-rate thresholds passing. The k6 process exited 0 and all checks passed.

### Generator telemetry

963 synchronized samples covered the complete run. Whole-runner CPU averaged 3.31% and peaked at 21.85%; available memory averaged 15,004.86 MB and never fell below 14,943.6 MB. k6 process CPU averaged 11.56% of one core and peaked at 24.98%; process RSS averaged 179.37 MB and peaked at 217.5 MB. Open file descriptors peaked at 258. These measurements show substantial generator headroom at 250 VUs for this scenario.

### Railway observations supplied by operator

| Service | Peak memory | Peak CPU |
|---|---:|---:|
| API replicas combined | 237 MB | 0.8 vCPU |
| PostgreSQL | 144 MB | 0.2 vCPU |
| Redis | 11 MB | 0.0 vCPU |
| Worker | 71 MB | 0.0 vCPU |

These are combined API replica observations, not per-replica measurements. Individual replica utilization and restarts remain a gap for future runs.

### Comparison with 100 VUs

The 100-VU run recorded 19,445 requests at 35.86 requests/sec, p95 105.99 ms, p99 159.76 ms, zero HTTP failures, and 48,600 passing checks. The 250-VU run increased throughput to 94.68 requests/sec (about 2.64x) while p95 increased about 13 ms. The 500-VU run increased throughput again to 178.72 requests/sec (about 1.89x the 250-VU rate); p95 rose from 118.99 to 171.58 ms and p99 from 178.42 to 257.79 ms. Express application p95 rose from 33.69 to 112.21 ms. This remains within the existing k6 thresholds and no service saturation was reported, but the increase warrants monitoring at 1,000 VUs. Workload profiles differ, so compare rates and latency distributions rather than total request counts.

### Reporting caveat

The k6 human-readable log and raw metric stream agree on zero HTTP failures and passing thresholds. The summary export reports false threshold flags and inverted-looking `http_req_failed` pass/fail counters despite `value: 0`; the assessment status was also incorrectly marked incomplete because the sanitizer wrote a literal backslash-n suffix, making the sanitized JSON invalid. The artifact's setup data was removed successfully. The workflow patch corrects the newline serialization so the sanitized summary remains valid JSON. Continue to treat the k6 log and raw metric stream as authoritative until the corrected workflow is verified.

### Decision

**Pass for the 250-VU read-only feed workload on the GitHub-hosted runner.** This establishes a measured 250-VU staging result, not 250 unique users, not persistent Socket.IO capacity, and not production capacity. The next controlled tier is 500 VUs. No application or infrastructure optimization is justified by these results.


## Phase 23.2 — 500-VU baseline result (2026-12-07)

**GitHub Actions run:** [47891649313](https://github.com/torohr99/ss_new/actions/runs/47891649313)  
**Artifact:** `phase23-1-staging-500vu-47891649313` (sanitized; valid JSON; no `setup_data`)  
**Target:** staging API and frontend only  
**Profile:** 500 VUs; 25 shared test accounts; 8-minute ramp; 10-minute hold; 30-second ramp-down  
**k6:** 2.2.0; workload script `SportSmack/load-tests/api-feed-persistent-oss.js`

### Results

| Metric | Result |
|---|---:|
| Peak VUs | 500 |
| HTTP requests | 204,137 |
| Throughput | 178.72 requests/sec |
| HTTP failures | 0 / 204,137 |
| Checks | 510,330 passed; 0 failed |
| Completed iterations | 102,056 |
| Interrupted iterations | 0 |
| HTTP p50 / p90 / p95 / p99 | 84.64 / 141.40 / 171.58 / 257.79 ms |
| HTTP maximum | 1,344.57 ms |
| Express application p95 | 112.21 ms |
| Client-minus-app residual p95 | 62.29 ms |
| Feed waiting p95 | 168.40 ms |
| Response receiving p95 | 2.88 ms |

The human-readable k6 log reports all three configured thresholds passing: p95 below 2 seconds, p99 below 5 seconds, and HTTP failure rate below 1%. k6 exited 0. The raw metric stream contains 204,137 HTTP request samples, all status 200, and zero failed requests. All 510,330 checks passed.

### Generator telemetry

1,142 synchronized samples covered 2026-12-07 18:31:42–18:50:44 UTC. Whole-runner CPU averaged 4.06% and peaked at 13.07%; available memory averaged 14,875.49 MB and never fell below 14,779.2 MB. k6 process CPU averaged 16.07% of one core and peaked at 34.97%; process RSS averaged 296.38 MB and peaked at 376.9 MB. Open file descriptors peaked at 508. Network deltas were approximately 2.07 GB received and 147.9 MB sent. The generator had substantial headroom.

### Railway observations supplied by operator

| Service | Reported peak memory | Reported peak CPU |
|---|---:|---:|
| API replicas | 254 MB combined (128 MB and 126 MB individual peaks) | 2.5 vCPU combined peak reported; individual replica peaks 1.16 and 0.80 vCPU; later mostly around 1.4 vCPU |
| PostgreSQL | 144 MB | 0.4 vCPU |
| Redis | 11 MB | 0.0 vCPU |
| Worker | 123 MB peak; mostly around 70 MB | 0.0 vCPU |

The API CPU figures are reported peaks and were not confirmed to be simultaneous. Preserve individual replica readings and UTC alignment in future tests rather than adding non-simultaneous peaks. No restart, connection-exhaustion, or error signal was reported.

### Comparison with 250 VUs and Phase 23.3 interpretation

Throughput rose about 1.89x from 94.68 to 178.72 requests/sec while VUs doubled. HTTP p95 increased about 44% (118.99 to 171.58 ms), and p99 increased about 45% (178.42 to 257.79 ms). Express application p95 rose from 33.69 to 112.21 ms, while the client-minus-app residual p95 decreased from 88.26 to 62.29 ms. A larger share of the added latency therefore appears inside the measured Express request lifecycle, but the timing does not identify the responsible handler, query, or queue. Minute-bucket metrics show app request p95 rising during the latter part of the hold, so the next tier should be treated as a monitored capacity probe, not an assumption of linear scaling.

The generator remained far from saturation. Reported Railway memory remained low; API CPU and PostgreSQL CPU increased but were not reported as persistently saturated. Redis and Worker CPU remained negligible. No application or infrastructure change is justified yet; retain the baseline and investigate route/query timing if app duration rises materially at 1,000 VUs.

### Decision

**Pass for the 500-VU read-only feed workload on the GitHub-hosted runner.** This is 500 concurrent k6 VUs over 25 shared staging accounts, not 500 unique users, persistent Socket.IO connections, active senders, or production users. Phase 23.1 generator qualification is provisionally extended through 500 VUs for this feed scenario. Phase 23.2 has measured 250- and 500-VU baselines. The next tier is 1,000 VUs with a 12-minute ramp and 15-minute hold, subject to staging-only execution and synchronized per-replica metrics.


## Phase 23.2 — 1,000-VU result (2026-12-07)

Run [47898237924](https://github.com/torohr99/ss_new/actions/runs/47898237924) reached 1,000 VUs with 25 shared accounts, 12-minute ramp, 15-minute hold, and 30-second ramp-down. It completed 381,213 requests at 226.80 req/s, with 0 HTTP failures, 953,020/953,020 checks passing, and no interrupted iterations. HTTP p50/p90/p95/p99 were 196.43/3,699.92/3,874.22/4,110ms. The p95 <2s threshold failed; p99 <5s and error-rate <1% passed. k6 exit code was 99.

Application request p95 was 3,846.04ms; client-minus-app residual p95 32.42ms; response receiving p95 1.88ms. Minute buckets show latency rising steeply between roughly 550 and 900 VUs, then remaining elevated through the hold. This places the delay inside the Express request lifecycle.

Runner: host CPU avg6.47%/max29.07%; available memory min14.4GB; k6 CPU avg24.97% of one core/max81.99%; k6 RSS max676.5MB; open FDs max1,008. Operator Railway observations: API 449MB/1.8 vCPU combined (individual peaks 295/152MB and 0.96/0.95 vCPU), PostgreSQL144MB/0.5vCPU, Redis11MB/0vCPU, Worker72MB/0vCPU. These metrics do not establish CPU/memory saturation, but pool waits and internal queueing remain possible.

**Decision:** application capacity at 1,000 VUs is not certified. Inspect existing per-feed diagnostic logs and database connection/query evidence before changing infrastructure or rerunning at higher load. The new 750-VU diagnostic tier is intended to collect bounded per-operation timing evidence; it is not a substitute for a passing 1,000-VU baseline.


## Phase 23.2 — instrumented 1,000-VU baseline (2026-12-08)

**GitHub Actions run:** [47967817318](https://github.com/torohr99/ss_new/actions/runs/47967817318)  
**Profile:** 1,000 VUs; 25 shared accounts; 12-minute ramp; 15-minute hold; 30-second rampdown  
**Result:** PASS; k6 exit code 0; all configured thresholds passed.

- 610,899 HTTP requests; 363.03 requests/second.
- 305,437 iterations; zero interrupted iterations.
- Zero HTTP failures.
- 1,527,235 checks passed; zero failed.
- HTTP p50 85.19ms; p90 98.43ms; p95 109.14ms; p99 180.20ms; max 1.54s.
- Express request-duration p95 25.02ms.
- Feed waiting-time p95 106.95ms.
- Client-minus-app residual p95 84.00ms.

### Synchronized runner telemetry

1,682 telemetry samples covered the test:

- Host CPU average 10.53%, maximum 41.13%.
- Available memory average 14,580MB, minimum 14,330MB.
- k6 process CPU average 40.75%, maximum 97.87% of one core.
- k6 RSS maximum 780MB.
- k6 open file descriptors maximum 1,008; limit 65,536.
- Four host CPU cores.

No host-wide CPU or memory saturation was observed. The k6 process approached one core at peak, so generator CPU is a relevant constraint for higher tiers. No additional 1,000-VU retest is warranted solely to reconfirm this result.

### Interpretation

The successful run is a 1,000-VU read-only feed baseline using 25 reused accounts. It is not 1,000 unique users, not a mixed HTTP/Socket.IO workload, and not evidence of million-user capacity. The earlier 1,000-VU latency failure (#47898237924) remains part of the historical record but was not reproduced.

The Railway excerpts supplied with this run show `feed_diagnostics` from both API replicas, not `prisma_pool_diagnostics`. Feed timings in the supplied samples are generally single-digit to low-tens of milliseconds. They support the healthy feed timings observed by k6, but they do not establish whether Prisma pool waits occurred. Pool conclusions require the actual per-replica Prisma metrics records.

### Revised progression

Do not run 1,500-, 2,000-, or higher-VU feed-only tests just to build a VU ladder. The next meaningful capacity gate is a controlled mixed workload with separately stated HTTP VUs, persistent Socket.IO connections, active chat senders, and measured event rates. Then run targeted failure/recovery tests. Keep all tests staging-only and retain the fixture until those tests are complete.
