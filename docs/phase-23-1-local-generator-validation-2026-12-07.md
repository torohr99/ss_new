# Phase 23.1 — synchronized local generator evidence

Date: 2026-12-07  
Environment: staging only  
Test profile: local k6 OSS, 25 VUs

## Result

The synchronized 25-VU validation run passed. The Windows host sampler was started immediately before k6 and stopped immediately after it. The resulting CSV contained 290 one-second samples, spanning approximately 14:18:19Z–14:23:13Z. This is aligned to the k6 execution window and replaces the earlier unaligned 45-minute host sample as the relevant generator evidence.

### k6 results

- Virtual users: 25 maximum.
- Runtime: 4m21.6s; 954 iterations completed; 0 interrupted.
- Requests: 1,933; 7.390 requests/second.
- HTTP failures: 0%.
- Checks: 4,820/4,820 passed.
- HTTP duration: average 198.45ms; median 134.91ms; p90 381.02ms; p95 487.67ms; p99 1.01s; max 2.91s.
- Express app request duration: average 16.17ms; p95 23.26ms; max 94.63ms.
- Client-minus-app duration: average 175.03ms; p95 441.74ms; max 2.68s.
- Iterations: 954; average iteration duration 4.41s.
- Data received: 9.1 MB; data sent: 227 kB.
- No dropped or interrupted iterations reported.

### Synchronized Windows host measurements

- Samples: 290.
- Whole-machine CPU: average 16.73%; minimum 0.34%; maximum 97.04%.
- Available memory: average 766.7 MB; minimum 556 MB; maximum 909 MB.
- Host CPU briefly peaked near 97%, but the sample summary does not establish sustained CPU saturation.
- Available memory remained above 500 MB throughout the recorded interval.
- The sampler measures the whole machine, not k6 process CPU or RSS. Separate process-level attribution was not captured.

### Interpretation

The local computer successfully generated the 25-VU workload with complete checks, zero HTTP failures, and no reported interrupted iterations. During this aligned run, average whole-machine CPU was modest and available memory stayed above 500 MB. A brief CPU peak near 97% indicates limited headroom, and the machine has only approximately 4 GB of physical RAM.

This qualifies the machine for the validated 25-VU workflow only. It does not qualify the machine for 50+ VUs or higher-capacity tests. Do not extrapolate this result to larger loads. Use an independently monitored generator for higher tiers.

The application processing p95 (23.26ms) remained much lower than client-minus-app p95 (441.74ms). This is consistent with the earlier Phase 22.8 observation that most measured latency lies outside the measured Express request lifecycle. It does not identify the specific source of that latency and does not justify an infrastructure or application change by itself.

## Updated Phase 23.1 qualification

- Local k6 OSS script/workflow at 25 VUs: **passed**.
- Synchronized whole-machine CPU and available-memory sampling at 25 VUs: **passed**.
- Local generator qualified above 25 VUs: **no**; do not increase local VUs.
- Process-level k6 CPU/RSS: **not captured**; whole-machine measurements are the available evidence.
- Grafana Cloud authenticated feed run: **blocked** until secure secret injection is available in the selected project/cluster. Do not place credentials in CLI arguments or source files to bypass this.
- Independently monitored generator for tests above 100 VUs: **pending selection**.
- Phase 23.2 high-load baseline: **blocked** until the higher-capacity generator is selected and its cost, quota, telemetry, and workload capability are verified.

No production load test, application code change, infrastructure scaling, or credential-handling change is warranted by this run.

## Next actions

1. Select an affordable generator host/provider that exposes timestamped CPU, memory/RSS, network, connection/file-descriptor, and process-health telemetry for the entire test.
2. Confirm cost, quota, runtime limits, secure credential injection, and staging-only routing before running it.
3. Run a small smoke test from that generator, then qualify it with a controlled workload before Phase 23.2.
4. Keep the staging synthetic fixture intact until the Phase 23 test series is complete.
