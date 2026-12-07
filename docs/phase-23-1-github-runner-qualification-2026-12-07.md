# Phase 23.1 — GitHub-hosted runner qualification (2026-12-07)

**Result:** 25-VU runner qualification passed; next tier is 50 VUs  
**Environment:** staging only  
**GitHub Actions run:** `47864872980`  
**k6 version:** `2.2.0`  
**Workflow:** Phase 23.1 staging load-generator qualification  
**Profile:** 25 VUs; 25 provisioned staging accounts; 1-minute ramp; 2-minute hold; 30-second ramp-down

## k6 results

- Runtime: approximately 4m02s including setup and ramp-down.
- Maximum VUs: 25.
- Iterations: 997; zero interrupted iterations.
- HTTP requests: 2,019; 8.3328 requests/second.
- HTTP failures: 0 of 2,019 (0%).
- Checks: 5,035 passed; zero failed.
- HTTP duration: average 101.77ms; median 99.24ms; p90 108.15ms; p95 112.91ms; p99 181.42ms; maximum 806.67ms.
- Express app request duration: average 15.90ms; p95 22.57ms; maximum 89.80ms.
- Client-minus-app residual: average 84.99ms; p95 92.14ms; maximum 790.79ms.
- Feed waiting time: p95 109.59ms.
- Data received: 9.45 MB; data sent: 233.9 kB.

The feed script performs both global and social feed GETs per iteration, then sleeps four seconds. The 25 test accounts are rotated across VUs. VUs are not unique users.

## Synchronized GitHub runner telemetry

The attached artifact contained 243 one-second telemetry samples from 16:19:01.685Z through 16:23:03.817Z.

| Metric | Average | Minimum | Maximum |
|---|---:|---:|---:|
| Whole-runner CPU | 0.67% | 0.00% | 7.00% |
| Available memory | 15,121.5 MB | 15,062.8 MB | 15,145.5 MB |
| k6 process CPU (one-core normalized) | 1.52% | 0.00% | 5.00% |
| k6 process RSS | 65.64 MB | 57.3 MB | 68.8 MB |
| k6 open file descriptors | 26.93 | 8 | 33 |

Network RX/TX columns are aggregate runner-interface counters, not per-process k6 throughput. No process restart, interrupted iteration, or dropped iteration was reported.

## Threshold-export discrepancy

The human-readable `k6.log` reports:

- p95 below 2,000ms: passed (112.91ms).
- p99 below 5,000ms: passed (181.42ms).
- HTTP failure rate below 1%: passed (0.00%).
- Checks: 5,035/5,035 passed.

The k6 process exited successfully. However, `k6-summary.json` stores `false` for the threshold flags despite those successful log results. The raw summary and raw metric stream are preserved unchanged. The workflow update adds a separate `run-assessment.json` that parses threshold results from the k6 log and reports the raw summary flags separately; it does not rewrite source artifacts.

## Decision

**Pass for the 25-VU GitHub-hosted runner tier.** Host CPU and memory had substantial headroom at this workload. This supports a controlled 50-VU run on the same runner, but does not qualify 50 or 100 VUs until each is independently tested and reviewed.

The current staging environment has 25 provisioned load-test accounts. The workflow keeps `USER_COUNT=25` at every VU tier so it does not assume 50 or 100 accounts exist. At 50/100 VUs, concurrent VUs reuse those 25 authenticated accounts. This read-only feed workload is not a simulation of 50/100 unique users.

## Remaining Phase 23.1 work

1. Merge the updated manual-dispatch workflow with 25/50/100 VU choices and machine-readable run assessment after its checks pass.
2. Run the 50-VU tier, inspect all artifacts and synchronized runner metrics, then decide whether 100 VUs is safe.
3. Run the 100-VU tier only after the 50-VU result passes with adequate headroom.
4. Do not proceed above 100 VUs until an independently monitored generator's capacity, cost, quota, and secure secret handling are established.
5. Grafana Cloud authenticated execution remains blocked while the selected project lacks secure secret injection.

## Scope and limitations

- No production load test was run.
- No application code, database schema, migrations, infrastructure settings, or fixture data were changed.
- This run does not establish Phase 23.2 large-fixture capacity, production capacity, unique-user capacity, persistent Socket.IO capacity, or 1M-user capacity.
