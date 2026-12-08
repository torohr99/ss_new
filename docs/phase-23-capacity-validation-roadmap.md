# Phase 23 — capacity validation and scale-readiness roadmap

**Environment:** staging for all load and failure tests  
**Production load tests:** prohibited  
**Principle:** report measured capacity by workload and topology; do not extrapolate a small feed test into a total-user or 1M-concurrency claim.

## Measurement rules

Keep these quantities distinct:

- **HTTP VUs:** concurrent k6 virtual users executing the configured scenario.
- **Accounts:** authenticated test accounts; the current staging pool has 25 provisioned accounts, reused across VUs.
- **Request rate:** completed HTTP requests per second.
- **Persistent connections:** concurrent Socket.IO/WebSocket connections.
- **Active senders:** clients actively emitting events or messages.
- **Unique people:** not represented by VUs or the current synthetic account pool.

Every result must include the exact script/commit, staging deployment SHA, fixture revision, UTC window, workload shape, k6 summary, generator telemetry, per-replica/API and dependency metrics, and missing telemetry. Missing metrics are unknown, not zero.

## Phase status

| Workstream | Objective | Current status | Exit gate |
|---|---|---|---|
| 23.1 Generator qualification | Prove the load generator can deliver the workload and expose synchronized host/process telemetry | 25-VU local/GitHub and 100-, 250-, 500-, and 1,000-VU GitHub feed runs completed with synchronized telemetry. Latest 1,000-VU runner: host CPU average 10.53% / max 41.13%; available RAM minimum 14,330MB; k6 CPU average 40.75% / max 97.87% of one core; RSS max 780MB; open FDs max 1,008 with a 65,536 limit. Qualified for the 1,000-VU feed profile; process CPU is the next generator constraint to watch. |
| 23.2 Repeatable feed baseline | Establish a large-fixture staging baseline and progressive capacity curve | 250-, 500-, and one 1,000-VU run passed all latency and functional gates. A prior 1,000-VU run failed p95 at 3,874ms; the newer instrumented run did not reproduce it (p95 109.14ms, p99 180.20ms). | Record one passing 1,000-VU feed result; establish repeatability before any higher HTTP-only tier |
| 23.3 High-load latency investigation | Explain the 1,000-VU latency rise with per-stage and database evidence | PR #66 is merged to `staging` and deployed. Both API replicas emitted `status: started` and repeated 10-second pool samples after `SPORTSMACK_DEPLOYMENT_ENV=staging` was added. The initial idle samples show one open/idle connection, zero busy connections, and no query/wait activity. This confirms instrumentation is operational; pool behavior under load remains unmeasured. | Capture per-replica pool metrics during Phase 23.5 Stage A; disable the temporary sampler flag after the bounded run. No repeat 1,000-VU run solely for missing telemetry |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | 250 and 500 VUs passed; 1,000 VUs has one full passing run. Do not increase above 1,000 until the pass is repeatable and the next mixed-workload gate is understood. | Resume at 1,000 VUs after a targeted fix; require a pass and repeat before 1,250/1,500/2,000 |
| 23.5 Mixed workload and realtime | Combine feed, activity, authentication, chat, and Socket.IO connections/events | Manual-only staging workflow merged to main in PR #65. Stage A runs 250 feed VUs plus 250 authenticated passive sockets concurrently on separate GitHub-hosted runners; it does not join game rooms or send chat. | Run Stage A and capture synchronized Railway metrics; report connected sockets separately from active senders and HTTP VUs |
| 23.6 Infrastructure scaling | Evaluate API replicas, PostgreSQL pooling/query behavior, Redis, Worker throughput, and cost | Not started | Scale only the measured bottleneck; retain before/after baselines and cost estimates |
| 23.7 Failure and recovery | Test replica loss and controlled dependency interruptions under bounded load | Not started | Demonstrate recovery, reconnect behavior, error budgets, and no data corruption |
| 23.8 Higher-scale architecture | Design for 25k–50k, 100k+, and an eventual 1M-connection architecture | Not started | Architecture and cost model only; projections must be labeled as projections, not measured capacity |
| 23.9 Capacity closeout | Publish validated limits, operational thresholds, and next constraints | Not started | Certify only the highest repeatably tested workload and exact topology |

## Current safeguards

1. The staging load-test and JWT credentials exposed by the earlier 100-VU artifact were rotated; the exposed artifact was deleted.
2. The workflow sanitizer is merged on `main`. The 500- and 1,000-VU artifacts were inspected; their summaries are valid JSON and contain no `setup_data`.
3. All Phase 23 load and failure testing remains staging-only.
4. Preserve the Phase 22 synthetic fixture until all Phase 23 tests that depend on it are complete.
5. No pool, index, API replica, Redis, or Worker changes are justified by the current evidence. The latest 1,000-VU feed run passed comfortably; preserve both the earlier failure and later pass.

## Next execution sequence

1. The original missing Prisma pool records from run #47967817318 remain inconclusive. PR #66 is now merged to `staging` and deployed. Both API replicas confirmed `status: started` and emitted repeated samples. Keep `PRISMA_POOL_DIAGNOSTICS_ENABLED=true` only through the bounded Phase 23.5 Stage A run so pool occupancy and wait metrics can be correlated with load; remove that flag and redeploy staging after collecting the evidence. Keep `SPORTSMACK_DEPLOYMENT_ENV=staging` on the staging API; do not change `NODE_ENV=production`.
2. The 1,000-VU read-only feed profile passed once (run #47967817318). Do not run a higher HTTP-only tier yet; the earlier 1,000-VU p95 failure remains in the record and repeatability is not established.
3. Run the merged Phase 23.5 workflow on `main`: 250 HTTP feed VUs plus 250 authenticated persistent Socket.IO connections, no room joins and no chat senders. Capture host and per-process generator telemetry for both processes plus synchronized Railway metrics.
4. If Stage A passes, perform the separately gated low-rate active Game Hub sender stage. First confirm a valid staging event and that sender accounts follow a team; do not mass-trigger ESPN/AI game joins.
5. Run targeted failure/recovery tests under a bounded mixed workload: API replica restart/loss, client reconnection, Redis adapter recovery, and database/Redis dependency interruption only where safely controllable in staging. Verify no message duplication/loss and no data corruption.
6. Only after the mixed and recovery evidence, decide whether a repeat 1,000-VU feed run or a higher HTTP-only tier provides meaningful new information. Do not run an automatic VU ladder.
7. Build architecture/cost projections for 25k–50k, 100k+, and eventual million-scale connections. Keep projections distinct from measured capacity.

## Explicit limits of current evidence

The 1,000-VU result is a feed-read workload using 25 shared staging accounts. It does not demonstrate 1,000 unique users, persistent connections, active senders, writes, mixed journeys, or production capacity. A VU test can complete with all HTTP requests and checks passing while still failing its latency SLO. The Phase 22 historical 1,000/2,000-VU results remain separate because their fixture, script, and generator conditions differ. No available evidence proves 1M concurrent users.


## 2026-12-07 — Phase 23.2 250-VU baseline

GitHub Actions run [47878651794](https://github.com/torohr99/ss_new/actions/runs/47878651794) completed successfully on staging. The 250-VU profile (5-minute ramp, 10-minute hold, 30-second ramp-down) reached all 250 VUs and produced 91,207 HTTP requests at 94.68 req/s. All responses were HTTP 200; 228,005/228,005 checks passed; zero iterations were interrupted. HTTP p50/p90/p95/p99 were 98.24/111.14/118.99/178.42ms; maximum 1.38s. Express application p95 was 33.69ms; client-minus-app residual p95 was 88.26ms.

GitHub runner telemetry: 963 samples; host CPU average 3.31%, peak 21.85%; available memory minimum 14.94GB; k6 process CPU average 11.56%, peak 24.98% of one core; k6 RSS peak 217.5MB. Operator-reported Railway peaks: API replicas combined 237MB/0.8 vCPU, PostgreSQL 144MB/0.2 vCPU, Redis 11MB/0.0 vCPU, Worker 71MB/0.0 vCPU. API replica metrics were supplied as combined values, so per-replica balance remains to be recorded.

The 250-VU sanitized artifact was downloaded and inspected; its summary contains no `setup_data`. The summary JSON had a trailing literal backslash-n due to the sanitizer's write operation, which caused the machine-readable assessment to mark the run incomplete even though the k6 log and raw metrics show a pass. A workflow patch corrects the serialization. The summary's threshold flags and HTTP-failure pass/fail counters remain internally inconsistent; retain the raw evidence and use k6's successful exit, human-readable threshold log, and raw request metric points.

**Decision:** 250-VU read-only feed baseline passed on the GitHub-hosted runner. This is 250 concurrent k6 VUs over 25 shared staging accounts, not 250 unique users, persistent sockets, active chat senders, or production users. No application or infrastructure changes are justified. Next tier: 500 VUs, after the workflow patch passes CI.


## 2026-12-07 — Phase 23.2 500-VU baseline passed

GitHub Actions run [47891649313](https://github.com/torohr99/ss_new/actions/runs/47891649313) passed with 500 VUs, 25 shared staging accounts, an 8-minute ramp and 10-minute hold. It completed 204,137 HTTP requests at 178.72 req/s, with zero HTTP failures, 510,330/510,330 checks passing, and no interrupted iterations. HTTP p50/p90/p95/p99 were 84.64/141.40/171.58/257.79 ms; maximum 1.345 s. Express application p95 was 112.21 ms and client-minus-app residual p95 was 62.29 ms.

Runner telemetry (1,142 samples): host CPU averaged 4.06%, peaked at 13.07%; available memory never fell below 14.78 GB; k6 CPU averaged 16.07% of one core and peaked at 34.97%; k6 RSS peaked at 376.9 MB; file descriptors peaked at 508. The sanitized summary is valid JSON and contains no `setup_data`.

Operator-reported Railway peaks: API memory 254 MB combined (replica peaks 128/126 MB); API CPU 2.5 vCPU combined peak reported, with individual replica peaks 1.16/0.80 vCPU and later sustained observation around 1.4 vCPU; PostgreSQL 144 MB/0.4 vCPU; Redis 11 MB/0.0 vCPU; Worker 123 MB peak (mostly around 70 MB)/0.0 vCPU. CPU peaks were not confirmed to be simultaneous.

Throughput increased about 1.89x from the 250-VU result while VUs doubled. Overall p95 rose from 118.99 to 171.58 ms. Express p95 rose from 33.69 to 112.21 ms, while the outside-Express residual fell from 88.26 to 62.29 ms. This warrants monitoring and possible route/query-level diagnostics at the next tier, but does not yet identify a bottleneck or justify scaling.

**Decision:** 500-VU read-only feed baseline passed; generator qualification is provisionally extended through 500 VUs for this scenario. Next: manually run 1,000 VUs with a 12-minute ramp and 15-minute hold, then reassess before any longer hold or mixed workload.


## 2026-12-07 — Phase 23.2 1,000-VU latency-gate failure

**GitHub Actions run:** [47898237924](https://github.com/torohr99/ss_new/actions/runs/47898237924)  
**Artifact:** `phase23-1-staging-1000vu-47898237924` (sanitized; summary JSON valid; no `setup_data`)  
**Target:** staging API and frontend only  
**Profile:** 1,000 VUs; 25 shared staging accounts; 12-minute ramp; 15-minute hold; 30-second ramp-down  
**k6:** 2.2.0; `SportSmack/load-tests/api-feed-persistent-oss.js`

| Metric | Result |
|---|---:|
| Requests | 381,213 |
| Throughput | 226.80 req/s |
| HTTP p50 / p90 / p95 / p99 | 196.43 / 3,699.92 / 3,874.22 / 4,110 ms |
| Maximum HTTP duration | 5,142.90 ms |
| HTTP failures | 0 / 381,213 |
| Functional checks | 953,020 passed; 0 failed |
| Interrupted iterations | 0 |
| Express application p95 | 3,846.04 ms |
| Client-minus-app residual p95 | 32.42 ms |
| HTTP waiting p95 | 3,872.92 ms |
| Response receiving p95 | 1.88 ms |

Only `http_req_duration p(95)<2000` failed. The p99 threshold `p(99)<5000` passed at 4.11s, and the HTTP failure threshold passed at 0.00%. k6 exited 99 because of the p95 threshold. All feed requests returned HTTP 200 and every functional check passed.

### Latency progression during ramp

One-minute buckets from the raw k6 metric stream show p95 increasing with active VUs: about 251ms at 546 VUs, 518ms at 630, 1,390ms at 713, 1,770ms at 796, and 2,853ms at 879. At 1,000 VUs during the hold, p95 remained approximately 3,300–4,200ms. The application-duration p95 closely tracks HTTP p95; the client-minus-app residual remains about 31–34ms in the 1,000-VU hold. The bottleneck is therefore within the measured Express request lifecycle, not primarily the generator-to-service network or response download.

### Generator and Railway observations

Generator telemetry: 1,680 samples; host CPU average 6.47%, maximum 29.07%; available memory minimum 14,435MB; k6 process CPU average 24.97% of one core, maximum 81.99%; k6 RSS maximum 676.5MB; open file descriptors maximum 1,008. Network deltas: approximately 3.88GB received and 290MB sent. The generator did not show host CPU or memory saturation, but the open-file limit must be checked before going above 1,000 VUs.

Operator-reported Railway observations: API memory 449MB combined (individual peak readings 295MB and 152MB); API CPU 1.8 vCPU combined peak (individual peak readings 0.96 and 0.95 vCPU); PostgreSQL 144MB/0.5 vCPU; Redis 11MB/0.0 vCPU; Worker 72MB/0.0 vCPU. Peak timestamps were not provided, so individual maxima should not be assumed simultaneous. These observations do not show obvious CPU or memory exhaustion, but do not rule out internal queueing or connection-pool waits.

### Diagnosis status and decision

**The 1,000-VU feed baseline failed its p95 latency gate.** Do not certify 1,000 VUs and do not increase load yet. The measured latency is inside the Express lifecycle. Candidate causes include Prisma pool acquisition/waiting, slow query execution under concurrency, and application-side/event-loop queueing. The existing feed diagnostics record per-stage elapsed times, including Prisma operation wall time, but the corresponding Railway log records have not yet been correlated with the test. No pool, query, index, replica, Redis, Worker, or Railway plan change is justified yet.

Next: inspect the existing `feed_diagnostics` records for the test window. If those records cannot be used, use a bounded sampled diagnostic run at 750 VUs, with temporary staging-only diagnostic settings and before/after PostgreSQL snapshots. Fix only a measured bottleneck, then repeat 1,000 VUs before moving higher.


## 2026-12-08 — Phase 23.5 workflow available

PR #65 was merged to `main` (merge commit `f2b7cd2b2ea8bfdf0ecb8f8940d67a7eb6b36e9c`). The manual workflow is `.github/workflows/phase23-5-staging-mixed-load.yml`. Dispatch it from the `main` branch in GitHub Actions. It runs 250 HTTP feed VUs and 250 authenticated passive Socket.IO connections concurrently against staging, each on its own hosted runner, with separate evidence artifacts. No active chat or Game Hub traffic is included in Stage A.

The workflow is staging-locked and shares a concurrency group with the existing Phase 23 feed workflow. Do not overlap capacity runs. During the 15-minute mixed test, record per-replica API CPU/memory and PostgreSQL, Redis, and Worker peaks from Railway. Compare the time windows in both artifacts; the jobs start independently, so treat the overlap as approximate rather than assuming perfectly synchronized starts.


## 2026-12-08 — Phase 23.3 sampler verified on both staging API replicas

After PR #66 was merged to `staging` and deployed, the staging API was configured with `SPORTSMACK_DEPLOYMENT_ENV=staging` while retaining `NODE_ENV=production`. Both replicas emitted `prisma_pool_diagnostics_status` with `status: started` and distinct replica IDs. Repeated 10-second samples were received from both replicas.

The supplied idle samples consistently reported one open connection, one idle connection, zero busy connections, zero active/waiting queries, zero query counters, and empty query-wait histograms. This verifies that the sampler is operational and the pool was idle during the sampled windows. It does **not** establish pool behavior under load or prove that pool waiting never occurs.

**Decision:** retain the temporary `PRISMA_POOL_DIAGNOSTICS_ENABLED=true` flag for the upcoming Phase 23.5 Stage A mixed workload. Correlate samples by replica and UTC timestamp with the HTTP/socket run and Railway metrics. Remove the temporary flag and redeploy staging after the bounded run; retain `SPORTSMACK_DEPLOYMENT_ENV=staging` as the explicit environment marker.
