# Phase 23.1 — load-generator validation

Status: local 25-VU validation passed; GitHub-hosted 25-VU and 100-VU runs passed; 50-VU run evidence not yet available for review; runner demonstrated headroom through 100 VUs  
Environment: staging only  
Production load tests: prohibited

## Objective

Establish whether the machine or hosted service generating a load test can sustain the intended workload without becoming the bottleneck. A k6 VU count is not, by itself, proof that the generator delivered the intended request rate.

Phase 23.1 does not increase the previously tested maximum VU count. It validates the measurement process first.

## Existing constraints and evidence

- Feed scripts are hard-restricted to the exact staging API and frontend origins.
- `api-feed-persistent.js` uses Grafana Cloud Secrets Management when available and local environment variables for local runs.
- `api-feed-persistent-oss.js` is the open-source/local variant and requires `TEST_PASSWORD` and `LOAD_TEST_SECRET`.
- The feed workload sends both global and social feed requests per iteration, then sleeps four seconds. VUs rotate across configured test accounts; VUs are not unique users.
- The Windows development machine has approximately 4 GB RAM and is not appropriate for high-VU capacity claims.
- Grafana Cloud Free has a 100-VU project limit. Cloud execution does not expose underlying generator host OS metrics to the operator.
- A prior 1,500-VU large-fixture run had p95 16.09 seconds, but generator telemetry was unavailable. That result cannot isolate application capacity from generator limitations.

## Safety rules

1. Run against staging only. Retain the exact API/frontend URL safety checks.
2. Never use production credentials, URLs, or load-test secrets.
3. Never print, paste, commit, or export credentials, cookies, or authorization headers.
4. Run one load test at a time. Do not overlap feed, Socket.IO, or unrelated capacity workloads.
5. Do not run high-VU local tests on the 4 GB development machine.
6. Do not start paid cloud/VM capacity tests without an explicit cost and quota check.
7. Do not change API replicas, pool sizes, database indexes, Redis settings, or service limits during generator validation.
8. Preserve the staging synthetic fixture until the Phase 23 test series is complete.

## Required test record

Every run must record:

- UTC start/end time and staging deployment commit SHA.
- Git branch and exact load-test script commit SHA.
- k6 version and execution mode (local OSS, Grafana Cloud, or another identified provider).
- Script path, VUs, ramp, hold, ramp-down, duration, account count, and scenario mix.
- k6 summary: iterations, requests, requests/second, checks, failures, dropped iterations, VUs achieved, p50/p90/p95/p99, average, and maximum.
- k6 timing components: blocked, connecting, TLS handshake, sending, waiting, receiving, and total duration.
- Data sent/received and iteration duration.
- Generator CPU, memory/RSS, event-loop or scheduling delay where available, network throughput, open connections/file descriptors, and process restarts.
- API replica CPU/memory/restarts, Worker CPU/memory, PostgreSQL connections/CPU/memory, Redis clients/CPU/memory, and service errors over the same UTC window.
- Any missing telemetry. Missing measurements must be marked unavailable, not inferred to be zero.

## Stage A — validate the local OSS workflow at low load

Use only a small local run (25 VUs, then optionally 50 VUs) on the Windows development machine. This validates script execution and telemetry collection; it is not a capacity test and must not be extrapolated to high VU counts.

From PowerShell:

```powershell
cd C:\Users\tor99\ss_new\SportSmack\load-tests

k6 version

$env:BASE_URL = "https://sportsmack-api-staging-production.up.railway.app"
$env:FRONTEND_URL = "https://ss-new-backendfromr-git-staging-sport-smack.vercel.app"
$env:VUS = "25"
$env:USER_COUNT = "25"
$env:RAMP = "true"
$env:RAMP_DURATION = "1m"
$env:HOLD_DURATION = "2m"

# Set TEST_PASSWORD and LOAD_TEST_SECRET in this shell using the
# approved secret source. Do not echo them or put them in command history.

$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmss")
$summary = ".\phase23-1-summary-$stamp.json"
$metrics = ".\phase23-1-metrics-$stamp.json"

# Start host-level sampling in a separate PowerShell window before this run.
# Run the OSS script; do not use the Grafana-only script locally.
k6 run --summary-export $summary --out json=$metrics .\api-feed-persistent-oss.js

Remove-Item Env:BASE_URL
Remove-Item Env:FRONTEND_URL
Remove-Item Env:VUS
Remove-Item Env:USER_COUNT
Remove-Item Env:RAMP
Remove-Item Env:RAMP_DURATION
Remove-Item Env:HOLD_DURATION
```

Set the two credential variables using the existing secure local procedure before running. Do not include their values in screenshots, logs, reports, or chat output. Remove them from the shell after the test as well.

### Windows host sampling

In a second PowerShell window, start sampling immediately before k6 and stop immediately after it. This records whole-machine CPU and memory; it does not attribute CPU to k6 alone.

```powershell
$log = Join-Path $env:TEMP "sportsmack-phase23-1-host.csv"
Get-Counter '\Processor(_Total)\% Processor Time','\Memory\Available MBytes' -SampleInterval 1 -Continuous |
  ForEach-Object {
    $sample = $_.CounterSamples
    [pscustomobject]@{
      Timestamp = (Get-Date).ToUniversalTime().ToString("o")
      CpuPercent = [math]::Round(($sample | Where-Object Path -Like '*Processor(_Total)*').CookedValue, 2)
      AvailableMemoryMB = [math]::Round(($sample | Where-Object Path -Like '*Available MBytes*').CookedValue, 0)
    } | Export-Csv -Path $log -NoTypeInformation -Append
  }
```

Stop the sampler with Ctrl+C after k6 exits. Record total physical RAM and whether other substantial workloads were running. If CPU is persistently above 80%, available memory falls below 500 MB, paging increases, or k6 reports dropped iterations, classify the run as generator-constrained and do not use its latency as an application capacity result.

The host sampler is a whole-machine signal, not a per-process measurement. If process-level attribution is required, capture k6 process CPU and working set separately using Task Manager / Details or an approved process monitor, with timestamps aligned to the run.

## Stage B — validate Grafana Cloud execution

The existing project limit is 100 VUs. Use a 25-VU and then 100-VU cloud run only after Stage A confirms the script and reporting workflow **and** secure secret injection is available.

- Use `k6 cloud run` without `--local-execution`.
- The existing script looks for Grafana secrets named `sportsmack.test.password` and `sportsmack.load.test.secret`.
- The currently used Grafana Cloud cluster/project does not support Secrets Management. Therefore, cloud-authenticated feed runs are blocked unless an approved secure secret-injection mechanism becomes available.
- Do not work around this limitation by putting credentials in CLI `-e` arguments, source files, test names, or screenshots. If secure injection is unavailable, skip the cloud run and record it as blocked; do not expose credentials.
- Export/save the complete Grafana run summary and the same k6 metric set listed above.
- Record that cloud-host CPU/RAM/network telemetry is unavailable unless the provider explicitly supplies it. Do not describe missing cloud generator telemetry as healthy or zero.
- Confirm project quota and estimated VU-hours before every run.

## Stage C — qualification gate for larger generators

Do not resume tests above 100 VUs until a generator option is selected that can supply timestamped CPU, memory, network, connection/file-descriptor, and process-health telemetry for the entire test window.

A generator qualifies only when:

- Its CPU, memory, network, and connection limits are documented and monitored.
- It can produce the intended VU profile without dropped iterations or sustained resource saturation.
- Its metrics can be aligned to the exact k6 and Railway test window.
- Its cost, quota, and maximum runtime are known before starting.
- The test is repeatable with the same script SHA and workload settings.

If a provider cannot expose host metrics, record that limitation and use an independently monitored generator. Do not use a high-load latency result to diagnose Railway until generator saturation is reasonably ruled out.

## Provisional Phase 23.1 acceptance criteria

- The local 25-VU run completes with no script errors, no unexpected HTTP failures, and complete k6 summary/JSON artifacts.
- Host CPU and available-memory samples cover the complete local test window; process-level observations are recorded.
- A cloud run is completed only if secure secret injection is available; otherwise the cloud run is explicitly recorded as blocked by the current Secrets Management limitation.
- All run records identify missing telemetry explicitly.
- A documented, affordable, independently monitored generator path is selected before any test above 100 VUs.
- No application/infrastructure changes are made based solely on a generator-unqualified run.

## Deliverables

1. A run record for the low-load local workflow.
2. A run record for cloud execution up to the available 100-VU limit, only if secure secret injection is available; otherwise document the blocker.
3. A comparison of k6 metrics with generator and Railway metrics, including explicit telemetry gaps.
4. A selected generator plan and cost/quota estimate for subsequent Phase 23.2–23.4 tests.
5. A short closeout note stating whether the generator is qualified for each intended load tier.

## Next phase dependency

Phase 23.2 must not begin high-load baseline testing until the generator qualification gate above is satisfied. Historical 1,000-VU and 2,000-VU results remain valid historical observations, but they do not retroactively validate generator telemetry missing from the 1,500-VU large-fixture run.


## Operator evidence — 2026-12-05

### Local 25-VU workflow

The local OSS feed run completed successfully:

- Profile: 25 VUs; 1-minute ramp, 2-minute hold, 30-second ramp-down.
- Runtime: 4m04.3s; 25 maximum VUs.
- Requests: 1,933 total; 7.912 requests/second; 0% HTTP failures.
- Checks: 4,820/4,820 passed.
- HTTP duration: p50 137.05ms, p90 347.46ms, p95 463.96ms, p99 686.55ms, max 1.34s.
- Express app duration: p95 22.55ms; client-minus-app residual p95 449.09ms.
- No dropped/interrupted iterations were reported.

Staging API observed peaks during the test were approximately 0.06 and 0.03 vCPU across its two replicas, with memory around 199 MB and 138 MB. PostgreSQL, Redis, and Worker were reported comfortably below their limits. These are low-load observations, not a capacity qualification.

### Windows host sampler limitation

The supplied host CSV contained 2,580 samples from 19:27:19Z through 20:12:54Z, approximately 45 minutes. Whole-machine CPU averaged 44.97%, peaked at 100%, and available memory averaged 502 MB with a minimum of 203 MB.

The k6 run itself lasted only 4m04.3s, and the CSV was not restricted to that exact interval. Therefore these aggregate host statistics cannot be attributed specifically to the k6 process or to the k6 run. Process-level CPU/RSS and aligned host samples were not supplied.

The measurements do, however, show that this 4 GB development PC has limited memory headroom and experiences CPU saturation during the broader sample window. Do not use it for tests above the already completed 25-VU workflow. Do not interpret its 25-VU latency as a high-capacity result.

### Current qualification decision

- Local script/workflow validation at 25 VUs: **passed**.
- Local generator qualification above 25 VUs: **not established; do not increase local VUs**.
- Grafana Cloud authenticated feed test: **blocked** until secure secret injection is available in the selected project/cluster.
- Generator qualification for tests above 100 VUs: **pending** selection of an affordable, independently monitored host/provider.
- Phase 23.2 high-load baseline: **blocked** until the generator qualification gate is met.

No application or infrastructure changes are justified by this low-load run or by the unaligned host sampler data.


## Stage D — GitHub-hosted runner qualification evidence (2026-12-07)

A manually dispatched GitHub Actions run on `ubuntu-latest` completed the staging-only 25-VU profile successfully. The run used the `staging-load-test` GitHub environment and its protected secrets; no credentials were included in the artifact.

- Workflow run ID: `47864872980`
- k6 version: `2.2.0`
- Profile: 25 VUs, 25 existing staging test accounts, 1-minute ramp, 2-minute hold, 30-second ramp-down.
- Runtime: approximately 4m02s including setup; 25 VUs achieved; 997 iterations; zero interrupted iterations.
- Requests: 2,019; 8.33 requests/second; 0% HTTP failures.
- Checks: 5,035/5,035 passed.
- HTTP duration: average 101.77ms, median 99.24ms, p90 108.15ms, p95 112.91ms, p99 181.42ms, max 806.67ms.
- Express application request duration: p95 22.57ms.
- Client-minus-app residual: p95 92.14ms.
- Data received: approximately 9.5 MB; sent: 234 kB.

Synchronized runner telemetry (243 one-second samples, 16:19:01Z–16:23:03Z):

| Metric | Average | Maximum / minimum |
|---|---:|---:|
| Whole-runner CPU | 0.67% | max 7.00% |
| Available memory | 15,121 MB | min 15,063 MB |
| k6 process CPU (one-core normalized) | 1.52% | max 5.00% |
| k6 process RSS | 65.64 MB | max 68.80 MB |
| k6 open file descriptors | 26.93 | max 33 |

Network RX/TX counters are whole-runner interface counters, not process-attributed throughput. Their deltas are retained in the original CSV. No generator restart or dropped iteration was reported.

### Interpretation and qualification decision

The GitHub-hosted runner has substantial headroom at 25 VUs and is suitable to proceed to a controlled 50-VU qualification run. This does **not** qualify it for 100 VUs or higher. The next tier must be run separately and reviewed before proceeding.

The existing staging pool contains 25 provisioned load-test accounts. The updated workflow deliberately reuses those 25 accounts at 50 and 100 VUs; VUs are not unique accounts or unique people. Do not increase the account count unless additional staging test accounts are actually provisioned and verified.

The raw `k6-summary.json` records threshold flags as false even though `k6.log` reports the p95, p99, and failure-rate thresholds as passing and the k6 process exited successfully. The human-readable k6 output and raw measurements are internally consistent. This artifact discrepancy is being addressed by a separate machine-readable assessment in the updated workflow; raw artifacts remain unmodified.

### Updated status

- Local 25-VU validation: **passed**.
- GitHub-hosted runner 25-VU validation: **passed**.
- GitHub-hosted runner 50-VU validation: **pending**.
- GitHub-hosted runner 100-VU validation: **pending**.
- Generator qualification above 100 VUs: **not established**.
- Grafana Cloud authenticated execution: **still blocked** by the selected project's lack of secure secret injection.
- Phase 23.2 large-fixture capacity runs: **not started**; wait for 50/100-VU qualification and synchronized Railway evidence.

This run does not justify application or infrastructure changes.


## Stage E — GitHub-hosted runner 100-VU evidence (2026-12-07)

A manually dispatched staging-only GitHub Actions run completed the 100-VU profile successfully.

- Workflow run ID: `47870374245`
- k6 version: `2.2.0`
- Profile: 100 VUs, 25 existing staging load-test accounts reused, 3-minute ramp, 5-minute hold, 30-second ramp-down.
- Runtime: approximately 9 minutes; 100 VUs achieved; 9,710 iterations; zero interrupted iterations.
- Requests: 19,445; 35.86 requests/second; zero HTTP failures (all 19,445 responses were HTTP 200).
- Checks: 48,600/48,600 passed.
- HTTP duration: average 95.82ms, median 93.19ms, p90 101.82ms, p95 105.99ms, p99 159.76ms, max 1.24s.
- Express application request duration: p95 22.53ms.
- Client-minus-app residual: p95 86.83ms.
- Feed waiting time: p95 104.66ms.
- Connection, TLS, and blocked time were effectively zero at p95.
- Data received: approximately 91.1 MB; sent: approximately 1.9 MB.

Synchronized GitHub runner telemetry (543 one-second samples, 16:45:39Z–16:54:41Z):

| Metric | Average | Maximum / minimum |
|---|---:|---:|
| Whole-runner CPU | 1.28% | max 13.35% |
| Available memory | 15,076.56 MB | min 15,045.10 MB |
| k6 process CPU (one-core normalized) | 3.86% | max 9.00% |
| k6 process RSS | 100.81 MB | max 112.10 MB |
| k6 open file descriptors | 86.15 | max 109 |

Aggregate runner network-counter deltas were approximately 198.7 MB received and 16.2 MB sent. These are whole-runner interface counters, not process-attributed throughput.

Railway observations supplied for the same test window:

| Service | Peak memory | Peak CPU |
|---|---:|---:|
| API replicas (combined, as reported) | 354 MB | 0.4 vCPU |
| PostgreSQL | 144 MB | 0.1 vCPU |
| Redis | 11 MB | 0 vCPU |
| Worker | 60 MB | 0 vCPU |

These service peaks show no apparent CPU or memory saturation at this workload. Connection counts, restart counts, and service error totals were not included in the supplied Railway observations and remain unverified.

### Artifact and measurement caveats

- The human-readable k6 log reports p95, p99, and failure-rate thresholds passing, and the process exited with code 0.
- The exported `k6-summary.json` again contains internally inconsistent threshold flags and an inconsistent `http_req_failed` pass/fail counter despite the zero failure rate and successful k6 log. Use the k6 log plus raw metric stream for the pass decision; retain this discrepancy as a tooling/export issue.
- The uploaded summary's `setup_data` also contained the load-test secret and authenticated session cookies for the 25 test accounts. Treat those values as exposed. Rotate the staging load-test secret and staging JWT signing secret, invalidate existing staging sessions, and delete the affected GitHub Actions artifact. The artifact-sanitization fix has been merged to `main` in PR #51; future workflow artifacts remove `setup_data` before upload. Do not reuse the exposed credentials or cookies.

### Qualification decision

The GitHub-hosted runner demonstrated substantial headroom at 100 VUs: host CPU peaked at 13.35%, k6 process CPU at 9% of one core, and k6 RSS at 112.1 MB. The supplied Railway CPU/memory peaks were also low. This is sufficient evidence to treat this runner as **provisionally qualified through 100 VUs for this feed-only workload**, subject to a clean rerun after credential rotation and artifact sanitization.

This workload uses 25 accounts shared among 100 VUs; it does not represent 100 unique people. It exercises global and social feed reads, not Socket.IO, chat, writes, or a mixed user journey. Do not extrapolate this result to 250+ VUs, persistent connections, active senders, or total users.

- Local 25-VU validation: **passed**.
- GitHub-hosted 25-VU validation: **passed**.
- GitHub-hosted 100-VU validation: **passed; runner headroom demonstrated**.
- GitHub-hosted 50-VU run: **not independently reviewed in the current evidence set**. If it was run, retain and provide its artifact for the sequential qualification record; otherwise, it can be run after the workflow security fix.
- Generator qualification above 100 VUs: **not established**.
- Phase 23.2 250-VU baseline: **not yet started**.
