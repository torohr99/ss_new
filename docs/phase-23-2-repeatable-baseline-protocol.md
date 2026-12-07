# Phase 23.2 — repeatable large-fixture capacity baseline

**Status:** protocol prepared; GitHub-hosted feed generator provisionally qualified through 100 VUs; 250-VU baseline awaits a sanitized workflow, credential rotation, and an explicit tier run  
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

After the 25-VU GitHub-hosted runner smoke test passes, qualify higher tiers on that same runner only through separate, manually initiated runs. A successful 100-VU run has now demonstrated runner headroom through 100 VUs for the feed-only workload, but does not qualify 250 VUs or a mixed workload. The 100-VU artifact exposed credentials in k6 setup data; rotate the affected staging credentials and require the sanitized artifact workflow before another run.

| Tier | VUs | Accounts | Ramp | Hold | Decision |
|---|---:|---:|---:|---:|---|
| Generator smoke | 25 | 25 | 1 min | 2 min | Establish runner and artifact integrity |
| Qualification 2 | 50 | 25 | 2 min | 5 min | Proceed only if 25-VU host metrics have headroom |
| Qualification 3 | 100 | 25 | 3 min | 5 min | Proceed only if 50-VU run has headroom |
| Baseline A | 250 | 25 initially | 3 min | 5 min | Requires separately qualified generator |
| Baseline B | 500 | 25 initially | 5 min | 10 min | Requires Baseline A pass |
| Baseline C | 1,000 | 25 initially | 5 min | 10 min | Requires Baseline B pass |
| Extended baseline | 1,000 | 25 initially | 5 min | 30 min | Requires short 1,000-VU pass |

The table is a proposed progression, not permission to run every tier. Each tier must be reviewed against the previous tier's generator and service telemetry. The current staging workflow has 25 provisioned load-test accounts, and the 25/50/100-VU qualification tiers reuse that pool. At higher tiers, retain the 25-account pool unless a separately reviewed staging fixture change provisions more accounts; record the actual pool size. Multiple VUs may share an account, so this synthetic read-only feed workload does not represent unique users.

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
