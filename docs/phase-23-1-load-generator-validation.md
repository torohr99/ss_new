# Phase 23.1 — load-generator validation

Status: planned / operator validation required  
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
