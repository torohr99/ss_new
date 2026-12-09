# Phase 23 — capacity validation and scale-readiness roadmap

**Environment:** staging for all load and failure tests  
**Production load tests:** prohibited  
**Principle:** report measured capacity by workload and topology; do not extrapolate a small feed test into a total-user or 1M-concurrency claim.

## Supporting roadmaps

- [Overall SportSmack platform roadmap](sportsmack-overall-roadmap.md)
- [Phase 23.8 higher-scale architecture and cost model](phase-23-scale-architecture-cost-model.md)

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
| 23.1 Generator qualification | Prove the load generator can deliver the workload and expose synchronized host/process telemetry | **Complete (100%).** 25-VU local/GitHub and 100-, 250-, 500-, 750-, and 1,000-VU GitHub feed runs completed. The latest 1,000-VU runner remained within host CPU/RAM/FD limits; k6 process CPU peaked at 97.87% of one core and RSS at 780MB. The runner is qualified through 1,000 VUs for this feed profile; watch process CPU if extending the scenario. |
| 23.2 Repeatable feed baseline | Establish a large-fixture staging baseline and progressive capacity curve | **Open (75%).** 250-, 500-, and 750-VU runs passed; one 1,000-VU run passed at p95 109.14ms / p99 180.20ms, but two 1,000-VU runs failed p95 (3,874ms and 3,220ms). The latest repeat, run #48333490095, used the intended staging deployment but failed its p95 gate. | Obtain another comparable 1,000-VU pass after diagnosing the replica-specific latency. Do not increase beyond 1,000 VUs until repeatability is demonstrated. |
| 23.3 High-load latency investigation | Explain the 1,000-VU latency rise with per-stage and database evidence | **Reopened (75%).** The Dec 9 1,000-VU repeat exposed strong API replica asymmetry: in the retrieved Railway log slice, all 495 slow-request records (>=1.5s) came from one API replica; none came from the other. Sampled feed timings reached 1.87s global / 0.91s social on that replica versus 13–16ms samples on its peer. Cumulative PostgreSQL statistics show low query execution times, 100% cache hits, no blocked queries, deadlocks, or temp files; no slow Prisma query events >=500ms were found in the retrieved log slice. This points toward replica-specific runtime pressure or time around query execution (including pool acquisition), but does not yet prove the cause. PR #74 adds per-replica HTTP concurrency, process CPU, and event-loop diagnostics; it is merged to staging but not yet deployed. No pool-size, index, or infrastructure change is justified. | Deploy PR #74 to staging, repeat the controlled 1,000-VU profile, and correlate per-replica runtime metrics with feed timing and Prisma pool evidence before changing query/pool/replica settings. |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | **Open (75%).** 250-, 500-, and 750-VU profiles passed. Of the 1,000-VU runs, one passed (p95 109.14ms / p99 180.20ms) and two failed p95 (3,874ms and 3,220ms). The latest run #48333490095 completed 402,537 requests at 239.24 req/s, with p95 3.22s and p99 3.56s. | Resolve the replica-specific latency lead and obtain a comparable 1,000-VU pass before considering 1,250 VUs. No automatic VU ladder. |
| 23.5 Mixed workload and realtime | Combine feed, activity, authentication, chat, and Socket.IO connections/events | **Complete (100%).** Stage A passed in run #48066445732. Stage B passed in run #48327446138: 250 HTTP VUs (91,313 requests at 94.83 req/s, p95 114.94ms / p99 174.81ms, zero HTTP failures, 228,270/228,270 checks); 250 passive sockets (250/250 stable through 10 minutes, zero errors/reconnects/disconnects); and 10 active Game Hub room sockets across both API replicas, with one sender posting 20 messages every 30 seconds. Every message reached all 10 room sockets exactly once, all 20 appeared once in persisted history, and no room socket disconnected. The first Stage B failure was resolved by PR #70's explicit game-context/read-only checks and PR #72's Railway-compatible ESPN hostname plus `teamSchedule_v4` cache namespace. The operator confirmed schedule/rooms/messages display in staging. The 20 successful test messages were removed by the exact-match cleanup, which returned matched=20 and deleted=20. | Closed. Retain Stage A and Stage B as separate measured workload profiles; do not describe them as 500 unique users or 500 simultaneous HTTP VUs. |
| 23.6 Infrastructure scaling | Evaluate API replicas, PostgreSQL pooling/query behavior, Redis, Worker throughput, and cost | **Assessment in progress (70%); no scaling change indicated.** The latest 1,000-VU run shows a replica-specific latency lead, but not yet a confirmed CPU, event-loop, pool, or SQL bottleneck. Railway service-level peaks during the test window were API 2.84 vCPU / 0.578GB memory, PostgreSQL 0.446 vCPU / 0.145GB, Redis 0.0067 vCPU / 0.014GB, and Worker 0.002 vCPU / 0.176GB; these are service-level maxima, not per-replica or necessarily simultaneous values. PostgreSQL cumulative stats remain healthy. PR #74 adds the missing per-replica runtime evidence. | Deploy runtime diagnostics and capture per-replica CPU/event-loop/HTTP concurrency plus exact billing-period usage. Do not scale or tune the pool until a limiting resource is measured. |
| 23.7 Failure and recovery | Test replica loss and controlled dependency interruptions under bounded load | **Not started (0%).** Normal-operation reconnect stability is measured, but controlled replica loss/restart, Redis adapter recovery, and dependency interruption/recovery have not been demonstrated. | Run a bounded, staging-only recovery exercise with an agreed operator-controlled replica restart and client reconnect/fanout checks; do not interrupt production or reset databases. |
| 23.8 Higher-scale architecture | Design for 25k–50k, 100k+, and an eventual 1M-connection architecture | **Design in progress (60%).** A separate architecture/cost model now defines the measured baseline, likely horizontal Socket.IO/API partitioning, data-tier constraints, staged scaling gates, and Railway usage-cost formula. No 25k/100k/1M capacity is measured. | Finish cost scenarios from actual monthly Railway usage and define explicit load-test/operational gates for 25k–50k, 100k+, and million-connection planning. |
| 23.9 Capacity closeout | Publish validated limits, operational thresholds, and next constraints | **Not started (0%).** Normal-operation feed and mixed workloads have passed, but 1,000-VU repeatability and controlled recovery remain open. | Publish the exact repeatably validated workload/topology, recovery evidence, monitoring thresholds, cost guardrails, and explicit non-claims. |

## Current safeguards

1. The staging load-test and JWT credentials exposed by the earlier 100-VU artifact were rotated; the exposed artifact was deleted.
2. The workflow sanitizer is merged on `main`. The 500- and 1,000-VU artifacts were inspected; their summaries are valid JSON and contain no `setup_data`.
3. All Phase 23 load and failure testing remains staging-only.
4. Preserve the Phase 22 synthetic fixture until all Phase 23 tests that depend on it are complete.
5. No pool, index, API replica, Redis, or Worker changes are justified by the current evidence. The latest 1,000-VU feed run passed comfortably; preserve both the earlier failure and later pass.

## Next execution sequence (updated 2026-12-09)

1. **Housekeeping complete:** the exact-match staging cleanup returned `{"matched":20,"deleted":20}` for the 20 Stage B messages.
2. **Deploy diagnostics:** PR #74 (`f62efdbd3fbe4e660368e1eda2a8f03a31038895`) is merged to `staging`, but Railway had not created a deployment for it at the time of this update. Trigger a staging API deployment of that commit and verify it is live on both replicas. Do not inspect or change Railway variables.
3. **Repeatability and diagnosis:** rerun the same 1,000-VU profile only after PR #74 is deployed. Correlate per-replica runtime snapshots, slow API logs, feed diagnostics, and PostgreSQL pool/query evidence. Stop and investigate if the p95 threshold fails again; do not raise VUs.
4. **Failure/recovery:** schedule a short operator-supervised staging exercise. Maintain a bounded socket cohort and low HTTP background load; restart one API replica through Railway's supported controls, observe reconnection/fanout, then verify no duplicate/lost messages and healthy service recovery. Separately test Redis adapter recovery only if it can be isolated without taking down the whole staging environment. Do not deliberately interrupt PostgreSQL or Redis in the same test.
5. **Cost sign-off:** capture actual Railway usage for the billing period and exact per-service peaks from the latest mixed run. Use measured average CPU/RAM/egress/storage in the cost model; do not extrapolate from peak snapshots.
6. **Closeout:** certify only the highest repeatably tested workload and exact topology. Publish the run links, deployment SHAs, fixture/account counts, workload profile, SLOs, recovery evidence, operational alerts, and limitations.
7. **No higher tier by default:** after the second comparable 1,000-VU pass and recovery exercise, decide whether a 1,250-VU test is useful. Do not launch an automatic VU ladder or any production load test.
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


## 2026-12-09 — Phase 23.5B complete: mixed workload and active Game Hub pass

**GitHub Actions run:** [#48327446138](https://github.com/torohr99/ss_new/actions/runs/48327446138)  
**Workflow:** [Phase 23.5B staging mixed HTTP, Socket.IO, and Game Hub messages](https://github.com/torohr99/ss_new/actions/workflows/phase23-5b-staging-gamehub-mixed-load.yml)  
**Workflow commit:** `3911fc9e9c6f87935971386db5539359ecdf4569` (main)  
**Staging target:** API `https://sportsmack-api-staging-production.up.railway.app`; frontend `https://ss-new-backendfromr-git-staging-sport-smack.vercel.app`  
**ESPN app-path verification:** after staging API redeployment of the PR #72 fix, the Railway shell returned HTTP 200 for NFL scoreboard (15 events), game summary `401873114` (valid header), and Colts schedule (17 events / 17 schedule events). The operator confirmed the schedule and Game Hub rooms appeared in the staging frontend and that messages were visible in the Colts–Eagles room.

### HTTP feed job (250 VUs)

- Requests: **91,313**; throughput **94.83 req/s**.
- HTTP p50/p90/p95/p99: **95.68 / 107.35 / 114.94 / 174.81ms**; max 2.379s.
- HTTP failures: **0 / 91,313**.
- Functional checks: **228,270 passed; 0 failed**.
- Interrupted iterations: **0**; completed iterations: **45,644**.
- Express application p95: **30.84ms**; client-minus-app residual p95: **86.12ms**; feed waiting p95: **113.15ms**.
- k6 exit code: **0**. Human-readable k6 log confirms p95 <2s, p99 <5s, and HTTP failure rate <1%. The JSON summary's threshold booleans are internally inconsistent with the k6 log and raw metrics, a known serialization/summary issue; use the k6 exit code, human-readable threshold output, and raw metric stream as authoritative.

### Passive Socket.IO job (250 connections)

- **250/250** successful connections; 249 active at ramp end, 250 after settle and at hold end.
- **Zero** connection errors, unexpected disconnects, reconnect attempts, reconnect errors, or unrecovered connections.
- Connect latency p50/p95/max: **321 / 345 / 450ms**.
- API replica distribution: **132 / 118**.
- Event-loop delay p50/p95/max: **20.12 / 20.99 / 54.39ms**.
- Generator Node RSS maximum: **109,932,544 bytes (~104.8 MiB)**.

### Active Game Hub job (10 room sockets, one sender)

- Game: `nfl/401873114`; account: `loadtest01`; ramp: 60 seconds; hold: 600 seconds; message interval: 30 seconds.
- All **10 room sockets** joined and spanned both API replicas (join-time distribution **7 / 3**). A separate fresh history-verification socket was opened after the hold; the final JSON's 7/4 replica tally includes that extra verification socket.
- **20/20** messages were accepted; every message was delivered exactly once to all 10 room sockets (200 expected room deliveries); cross-replica fanout verified.
- Persisted history contained each of the 20 unique markers exactly once; zero unexpected disconnects.
- This is one authenticated sender account and 10 socket connections, not 10 unique users or 10 active senders.
- Test marker prefix: `PHASE23_GAMEHUB_c2ada7c546b84ad9ab3b1aacc3782d14_`. The workflow correctly reports `cleanupRequired: true`; remove only these 20 messages after verifying the exact prefix/account/game constraints.

### Artifact/evidence notes

All three GitHub Actions jobs completed successfully. HTTP and socket artifacts are retained on the workflow run; the HTTP artifact's human-readable log and exit code confirm the pass. The Stage B artifacts do not contain the full synchronized runner host telemetry CSVs, so generator telemetry for this specific run is not available from the uploaded evidence. Operator-reported Railway metrics were healthy and comparable to previous runs, but exact per-service numeric peaks were not included in the written report and remain an evidence gap for cost sign-off.

**Decision:** Phase 23.5 is complete. The combined Stage A + Stage B evidence demonstrates one 250-VU HTTP feed workload concurrent with 250 passive authenticated sockets and a separate 10-socket Game Hub cohort with one active sender at 20 messages / 10 minutes. It demonstrates stable cross-replica fanout and persistence at this bounded workload only. It does not establish 500 unique users, 500 HTTP VUs, 10 active senders, 1,000 persistent sockets, or million-scale capacity.



## 2026-12-09 — Phase 23.4 1,000-VU repeat failed; replica-specific runtime lead

**GitHub Actions run:** [#48333490095](https://github.com/torohr99/ss_new/actions/runs/48333490095)  
**Workflow checkout:** `main` commit `3911fc9e9c6f87935971386db5539359ecdf4569` (workflow/script revision, not the deployed API revision)  
**Staging API deployment at test time:** `f5cbe1c0dfc37edf1e95f96a951b392a9bc1b2a7`  
**Profile:** 1,000 VUs, 25 shared staging accounts, 12-minute ramp, 15-minute hold, 30-second ramp-down.

| Metric | Result |
|---|---:|
| HTTP requests / throughput | 402,537 / 239.24 req/s |
| Iterations / interrupted | 201,256 / 0 |
| HTTP p50 / p90 / p95 / p99 | 136.12ms / 3.06s / **3.22s** / 3.56s |
| Maximum HTTP duration | 8.96s |
| Failed HTTP requests | 7 / 402,537 (0.0017%; k6 prints 0.00% rounded) |
| Failed checks | 17 / 1,006,330 |
| Express application p95 | 3.13s |
| Client-minus-app residual p95 | 89.73ms |
| Feed waiting p95 | 3.22s |
| Response receiving p95 | 1.61ms |

The p95 threshold (<2s) failed; p99 (<5s) and the HTTP failure-rate threshold (<1%) passed. k6 reported six HTTP 502 responses and one HTTP 0/connection-level failure. The 17 failed checks are not 17 independent failed requests. High application-duration and feed-waiting percentiles, with a modest client-minus-app residual, place the dominant latency inside the API request path.

### Railway and PostgreSQL evidence

The Railway service-level metrics over the one-hour window containing the run showed maxima of API 2.84 vCPU / 0.578GB memory, PostgreSQL 0.446 vCPU / 0.145GB, Redis 0.0067 vCPU / 0.014GB, and Worker 0.002 vCPU / 0.176GB. These are service-level maxima, not per-replica measurements or necessarily simultaneous peaks. PostgreSQL's current snapshot showed 9 connections (1 active, 8 idle), 100% cache hits, no blocked queries, no deadlocks, and no temporary files. Its cumulative `pg_stat_statements` window begins 2026-11-18, so it is not an isolated run snapshot: feed query means were approximately 0.03–0.15ms, with recorded maxima roughly 8–25ms. No index, pool, or database setting change is supported by this evidence alone.

No `Slow Prisma query` log (the existing >=500ms query-event warning) appeared in the retrieved API log slice. This does not rule out time waiting to acquire a pool connection or event-loop/application scheduling outside the measured SQL execution.

### Replica asymmetry

In the retrieved 500-entry Railway API log slice for the test window, all 495 slow-request records (>=1.5s) were attributed to replica `f4361070-276f-40d0-828b-fd8f7a1ed067`; none were attributed to the other replica. The limited sampled feed diagnostics showed:

- Slow replica: global feed 1,873.81ms; social feed 910.62ms.
- Peer replica: global feed 13.31ms; social feed 16.20ms.

These sparse samples are a strong lead, not proof of the underlying mechanism. Railway tracing was disabled, so there are no distributed traces for this historical run. The previous periodic diagnostics did not include HTTP concurrency or process CPU.

### Decision and next action

Do not tune Prisma, add indexes, change replicas, or increase Railway resources yet. PR [#74](https://github.com/torohr99/ss_new/pull/74) adds aggregate in-flight HTTP request counts, process CPU utilization, event-loop utilization, and event-loop delay to the privacy-safe per-replica runtime diagnostics. It passed all backend, frontend, and Worker checks and was merged to staging as `f62efdbd3fbe4e660368e1eda2a8f03a31038895`. Railway had not yet started a deployment for that merge when this roadmap entry was prepared. Deploy that exact staging commit, then repeat the same 1,000-VU profile and correlate the new runtime snapshots with feed and pool diagnostics. Keep production unchanged.
