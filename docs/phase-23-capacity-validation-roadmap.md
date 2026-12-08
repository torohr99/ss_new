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
| 23.3 High-load latency investigation | Explain the 1,000-VU latency rise with per-stage and database evidence | PR #66 merged to staging and deployed at `a76407e82e96a8a7dad55b602ffd79c683875f1a`. During Phase 23.5 run #48066445732, both replicas emitted pool metrics. Pools periodically reached 3/3 busy, with occasional query waits; sampled mean wait was generally about 0.1–3.4ms, with a few observations in the 50–500ms buckets. PostgreSQL stayed at 0.2 vCPU / 144MB. Evidence supports intermittent pool contention, not sustained saturation. | No pool-size or infrastructure tuning. Remove the temporary sampler opt-in after this bounded diagnostic window; no repeat 1,000-VU run solely for telemetry |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | 250 and 500 VUs passed; 1,000 VUs has one full passing run. Do not increase above 1,000 until the pass is repeatable and the next mixed-workload gate is understood. | Resume at 1,000 VUs after a targeted fix; require a pass and repeat before 1,250/1,500/2,000 |
| 23.5 Mixed workload and realtime | Combine feed, activity, authentication, chat, and Socket.IO connections/events | Stage A passed in run #48066445732. Initial Stage B run #48109377250 passed its 250-VU HTTP and 250-passive-socket jobs (90,533 requests at 93.98 req/s, p95 130.97ms / p99 191.58ms; 0 HTTP failures; 226,320 checks passed; 250/250 sockets stable for 10 minutes). The active Game Hub job connected 10 sockets across both replicas (4/6) but failed its first send with `Not joined to this game`; no test message was persisted. Investigation found the join handler could acknowledge success without constructing `socket.gameContext` when ESPN summary data was missing. PR #70 also fixes the Colts schedule calendar opening on the last completed game's month and hard-coded NBA navigation. | Deploy PR #70 to staging, verify the Colts schedule and ESPN game summary, then rerun Stage B with explicit join/read-only checks and bounded message cleanup |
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

1. Treat the missing Prisma pool records from run #47967817318 as inconclusive. PR #66 adds explicit sampler startup status and an immediate first sample; do not repeat the 1,000-VU run solely to recover missing telemetry. After the fix is deployed, inspect the startup status briefly if desired, then disable the temporary flag.
2. The 1,000-VU read-only feed profile passed once (run #47967817318). Do not run a higher HTTP-only tier yet; the earlier 1,000-VU p95 failure remains in the record and repeatability is not established.
3. Stage A passed in run #48066445732. Preserve the result as a 250-HTTP-VU + 250-passive-socket mixed baseline; do not repeat it without a new question.
4. Prepare Stage B as a separate, low-rate active Game Hub workload. Before dispatch, confirm a valid staging game and the exact load-test account indexes that follow one of its teams. Limit room joins to the sender/receiver cohort; do not mass-trigger ESPN/AI game joins.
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


## 2026-12-08 — Phase 23.5 Stage A mixed HTTP + passive Socket.IO pass

**GitHub Actions run:** [#48066445732](https://github.com/torohr99/ss_new/actions/runs/48066445732)  
**Workflow commit:** `f2b7cd2b2ea8bfdf0ecb8f8940d67a7eb6b36e9c`  
**Staging API deployment:** `a76407e82e96a8a7dad55b602ffd79c683875f1a`  
**Window:** 2026-12-08 13:05:48–13:22:05 UTC  
**Workload:** 250 HTTP feed VUs (5-minute ramp, 10-minute hold, 30-second ramp-down) plus 250 authenticated passive Socket.IO connections (5-minute ramp, 15-second settle, 10-minute hold), on separate GitHub-hosted runners. The socket clients did not join game rooms or send messages.

| HTTP metric | Result |
|---|---:|
| Requests / throughput | 91,149 / 94.66 req/s |
| HTTP p50 / p90 / p95 / p99 | 99.53 / 117.00 / 129.32 / 206.31 ms |
| HTTP failures | 0 / 91,149 |
| Checks | 227,860 passed; 0 failed |
| Completed / interrupted iterations | 45,562 / 0 |
| Express application p95 | 39.02 ms |
| Client-minus-app residual p95 | 89.92 ms |
| Feed waiting p95 | 126.55 ms |

The HTTP job exited 0. The human-readable k6 log confirms both latency thresholds and the HTTP-failure threshold passed. The JSON summary has the known inconsistent threshold/counter fields; use the log and exit code as authoritative.

| Socket metric | Result |
|---|---:|
| Successful / target connections | 250 / 250 |
| Active after settle / at hold end | 250 / 250 |
| Unexpected disconnects / reconnect attempts | 0 / 0 |
| Connection errors / reconnect errors | 0 / 0 |
| Connect p50 / p95 / max | 203 / 236 / 270 ms |
| Connections by API replica | 129 / 121 |
| Socket runner Node RSS max | 111,828,992 bytes (~106.6 MiB) |
| Socket runner Node CPU average / max | 0.66% / 13% of one core |

HTTP runner telemetry (963 samples): host CPU average 3.09% / max 13.32%; available RAM minimum 14,936.9MB; k6 CPU average 11.17% / max 24.98% of one core; k6 RSS max 218.2MB; open FDs max 258 (limit 65,536). Socket runner telemetry (942 samples): host CPU average 0.51% / max 37.16% (brief peak); available RAM minimum 14,781.2MB; Node CPU average 0.66% / max 13% of one core; open FDs max 271 (limit 65,536). Neither runner showed sustained host CPU or memory pressure.

Operator-reported Railway peaks during the test: API replica A 0.51 vCPU / 217MB; API replica B 0.38 vCPU / 161MB; PostgreSQL 0.2 vCPU / 144MB; Redis 0.0 vCPU / 10MB; Worker 0.0 vCPU / 187MB. These are reported peak values; exact simultaneity was not provided.

**Decision:** Stage A passes. This establishes one bounded mixed workload of 250 HTTP VUs plus 250 passive authenticated sockets on the reported two-replica topology. It is not 500 HTTP VUs, 500 unique users, active chat load, or a general concurrent-user capacity certification. No infrastructure scaling or pool tuning is justified. Proceed to a separately gated, low-rate active Game Hub sender stage only after confirming a valid staging game and follower accounts.

## 2026-12-08 — Phase 23.5B initial mixed run and Game Hub diagnosis

**GitHub Actions run:** [#48109377250](https://github.com/torohr99/ss_new/actions/runs/48109377250)  
**Workflow commit:** `13061f6ec3f52583229b9820df9daa8459eea483`  
**Target:** staging only  
**Workload:** 250 HTTP feed VUs, 250 passive authenticated Socket.IO connections, and a separate 10-socket Game Hub cohort using `loadtest01` on `nfl/401873114`.

The HTTP feed job passed: 90,533 requests at 93.98 req/s; p50 114.76ms, p90 125.56ms, p95 130.97ms, p99 191.58ms, max 1.776s; 0/90,533 HTTP failures; 226,320/226,320 checks passed; 45,254 iterations; zero interrupted iterations. Express application p95 was 19.25ms and client-minus-app residual p95 was 115.30ms. k6 exited 0 and its human-readable log confirms all thresholds passed. The JSON summary retains known internally inconsistent threshold/counter fields and must not be treated as authoritative.

The passive socket job passed: 250/250 successful connections; 250 active at hold end; zero unexpected disconnects, connection errors, reconnect attempts, or reconnect errors; connect p50/p95/max 122/152/628ms; replica distribution 129/121; event-loop delay p50/p95/max 20.12/21.07/36.04ms.

The active Game Hub job authenticated `loadtest01`, connected all ten room sockets, and distributed them across the two API replicas (4 and 6). The first `send_message` acknowledgement failed with `Not joined to this game`. The workflow log confirms the failure occurred after socket authentication and successful `join_game` acknowledgements. The unique marker prefix was `PHASE23_GAMEHUB_3d9a854bfa6d41218119bc3adc226e01_`; the operator's cleanup query deleted zero rows, consistent with no message having been persisted. This is a functional/Game Hub setup failure, not a capacity failure.

Operator-reported Railway peaks for the combined run: API replica 1 0.65 vCPU / 153MB; API replica 2 0.50 vCPU / 132MB; PostgreSQL 0.2 vCPU / 143MB; Redis 0.0 vCPU / 10MB; Worker 0.0 vCPU / 331MB (brief peak, mostly about 185MB). These resource observations do not indicate a saturation-based reason for the Game Hub rejection.

### Root-cause analysis and corrective work

In `backend/sockets/chatHandler.js`, `join_game` previously marked the join successful and added the socket to the Socket.IO room even when the ESPN game summary was missing or malformed. In that branch it did not initialize `socket.gameContext`, so the subsequent `send_message` correctly rejected the request as `Not joined to this game`. This explains the exact error; the underlying reason the staging API did not have usable summary data for this request still needs to be verified from the deployed API's ESPN request/logs.

The Colts schedule UI also had two navigation defects: `TeamCalendar` initialized to the month of the last completed game, which can hide current upcoming games after a month boundary, and every calendar cell click navigated to the NBA Game Hub regardless of the team's league. PR #70 fixes both, makes unavailable ESPN game summaries an explicit failed join, stores the final read-only authorization state in the socket context, enforces read-only state in `send_message`, and adds a regression test.

**Decision:** HTTP + passive Socket.IO portion passed; active Game Hub portion did not pass and is not capacity evidence. Do not repeat the same workflow until PR #70 is merged/deployed to staging and the Colts game summary and team schedule are confirmed visible. No application scaling, database tuning, or Redis changes are indicated by this run. The Prisma pool diagnostic opt-in was disabled as intended; the startup log reporting `status=disabled` is expected and not an error.


## 2026-12-08 — ESPN Railway egress hostname correction

Railway staging returned HTTP 403 from `site.api.espn.com` while the same ESPN requests succeeded from a local Windows connection. From the Railway staging shell, the alternate `site.web.api.espn.com` hostname was verified with HTTP 200 for all three representative requests: NFL scoreboard (14 events), game summary `401873114` (valid header), and Colts schedule (17 events). This isolates the failure to hostname/egress handling rather than application capacity or the Game Hub membership guard.

The staging fix changes every ESPN request in `backend/services/sportsApi.js` to the verified `site.web.api.espn.com` hostname, including scoreboards, standings, team details, schedules, league/team news, and game summaries. The team schedule cache key advances from `teamSchedule_v3` to `teamSchedule_v4` so previously cached empty schedules cannot mask recovered provider access for another hour. The production environment remains untouched until staging verification succeeds.

**Next gate:** deploy this branch to staging, verify the Colts schedule and `nfl/401873114` summary/Game Hub join, then rerun Phase 23.5B. This hostname is empirically verified from the current Railway staging egress path; continue monitoring provider responses because ESPN does not guarantee this unofficial endpoint hostname.
