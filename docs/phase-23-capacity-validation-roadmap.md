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

**Overall disposition (2026-12-11):** Phase 23 is complete. All capacity and recovery experiments, the operator-confirmed `/api/status` dependency check, exact-marker cleanup, and production dependency remediation are complete. PR [#93](https://github.com/torohr99/ss_new/pull/93) merged into staging at `2dea9af18397ff09be54f7336f36f8a80c14581b`; GitHub Actions run [48790192193](https://github.com/torohr99/ss_new/actions/runs/48790192193) passed backend, frontend, and Cloudflare Worker checks. The operator reports `npm audit --omit=dev` returns zero vulnerabilities. Cloudflare invoice reconciliation is deferred to January 10, 2027 and is not a remaining technical phase gate.


| Workstream | Objective | Current status | Exit gate |
|---|---|---|---|
| 23.1 Generator qualification | Prove the load generator can deliver the workload and expose synchronized host/process telemetry | **1,250-VU repeatability established for the feed-read profile.** Runs #48441265015 and #48450454186 both passed at 1,250 VUs with 25 shared accounts, 15-minute ramp, 15-minute hold, and 30-second ramp-down. Second-run host CPU averaged 12.02% (max 42.86%); k6 CPU averaged 46.48% of one core (max 134.78%); RSS averaged 686.48MB (max 966.3MB); open FDs peaked at 1,258 against 65,536. No host saturation observed. This qualifies this specific HTTP feed generator profile, not a different mixed or socket workload. |
| 23.2 Repeatable feed baseline | Establish a large-fixture staging baseline and progressive capacity curve | **Repeatable through 1,250 VUs for the read-only feed profile.** Two post-pool 1,000-VU runs (#48378754977 and #48394610999) and two 1,250-VU runs (#48441265015 and #48450454186) passed. The second 1,250 run completed 804,791 requests at 431.76 req/s, p95 140.32ms / p99 211.83ms, zero HTTP failures, 2,011,965 checks passed, and zero interrupted iterations. All runs used 25 shared staging accounts. | Keep the validated claim workload-specific; do not infer unique users, socket capacity, or production capacity. |
| 23.3 High-load latency investigation | Explain the 1,000-VU latency rise with per-stage and database evidence | **Complete (100%).** Run #48355714751 proved pool acquisition contention at pool size 3. The staging API-only increase to 10 was validated in two comparable 1,000-VU passes (#48378754977 and #48394610999). In the second run, 420 ten-second pool samples (210 per replica) showed both pools reaching 10 busy/open connections, but queue gauges peaked at 31/19 and histogram mean acquisition wait was ~0.52ms/0.53ms. Feed diagnostics remained balanced across replicas (501 samples; medians ~14.7/15.6ms). | Closed for this workload. Reopen only if a repeatable latency regression or new telemetry identifies a specific bottleneck. |
| 23.4 Progressive HTTP capacity | Increase feed workload in controlled tiers | **1,250-VU repeatability gate passed.** Run #48450454186 repeated the exact profile from #48441265015 and passed all latency, failure-rate, and functional-check gates. No higher tier has been authorized or measured. | Preserve 1,250 as the current repeatably validated tier; do not increase above it without a separately reviewed next-tier plan. |
| 23.5 Mixed workload and realtime | Combine feed, activity, authentication, chat, and Socket.IO connections/events | **Complete (100%).** Stage A passed in run #48066445732. Stage B passed in run #48327446138: 250 HTTP VUs (91,313 requests at 94.83 req/s, p95 114.94ms / p99 174.81ms, zero HTTP failures, 228,270/228,270 checks); 250 passive sockets (250/250 stable through 10 minutes, zero errors/reconnects/disconnects); and 10 active Game Hub room sockets across both API replicas, with one sender posting 20 messages every 30 seconds. Every message reached all 10 room sockets exactly once, all 20 appeared once in persisted history, and no room socket disconnected. The first Stage B failure was resolved by PR #70's explicit game-context/read-only checks and PR #72's Railway-compatible ESPN hostname plus `teamSchedule_v4` cache namespace. The operator confirmed schedule/rooms/messages display in staging. The operator confirmed exact-prefix cleanup completed successfully: matched=20, deleted=20. | Closed. Retain Stage A and Stage B as separate measured workload profiles; do not describe them as 500 unique users or 500 simultaneous HTTP VUs. |
| 23.6 Infrastructure scaling | Evaluate API replicas, PostgreSQL pooling/query behavior, Redis, Worker throughput, and cost | **Pool adjustment, repeatable 1,250-VU feed behavior, and actual Railway billing-period usage captured (98%).** API pool remains 10 per replica, Worker 3, production unchanged. During the second 1,250 run, a 2-hour Railway metrics window (121 samples/service) showed API average/max ~1.20/5.00 vCPU and ~0.423/0.690GB RAM; PostgreSQL ~0.278/1.003 vCPU and ~0.178/0.185GB RAM; Worker ~0.0029/0.0347 vCPU and ~0.123/0.212GB RAM; Redis ~0.0022/0.0046 vCPU and ~0.0128/0.0132GB RAM. These are window summaries, not synchronized run-only peaks. The API log window returned 400 feed diagnostics (p50 12.91ms / p95 31.96ms / max 199.44ms), 87 Prisma pool samples, and no error-level entries. Both replicas had pool size 10; observed queue gauges peaked at 12 in sampled entries, with most acquisition observations below 1ms. Actual Railway billing for 2026-11-05 through 2026-12-05 is now recorded: production $6.56 and staging $2.97, including CPU, memory, egress, and volume; backup charges were $0.00. Cloudflare Billable Usage and overage were reported as $0.00. The operator expects no meaningful Images storage/delivery usage before the January 10, 2027 renewal and therefore expects the next Cloudflare invoice/charge to remain $0. The account's 'Images Stream Basic' label and fixed-price mapping are still not invoice-verified; the operator's provisional understanding is $5 per 30-day cycle per 100,000 original images stored, with metered delivery/transformations separate. Treat the actual next invoice as the reconciliation source, not the forecast. Vercel paid-plan charges are $0 per operator report. | Capture actual billing-period charges and billable egress; do not scale infrastructure without a measured bottleneck. |
| 23.7 Failure and recovery | Test replica loss and controlled dependency interruptions under bounded load | **Planned scale-in/out recovery passed (75%).** Run #48431092053 completed a 250-socket hold while the operator changed the staging API from 2 replicas to 1 and back to 2 without redeploy. The operator reported both configurations healthy. The socket artifact recorded 250/250 active at hold end, zero connection errors, zero unexpected disconnects, zero reconnects, and zero unrecovered clients. Connect p95 was 136ms and event-loop-delay p95 21.04ms. Game Hub unauthenticated-socket rejection, cross-replica exactly-once fanout, and persisted-history-after-reconnect passed. Earlier run #48425392275 included redeploys and recorded 944 transport closes, all recovered. No abrupt process crash or Redis/PostgreSQL interruption was tested. | Planned scale-in/out gate passed for 250 passive sockets. Railway's dashboard and ordinary `railway restart` action are service-deployment scoped, but the CLI supports `railway ssh --deployment-instance <instance-id>` to open a shell inside one selected running replica. The Railway API exposes `deployment.instances` to enumerate instance IDs/statuses. This is a supported targeted access path, not a one-click restart control; an operator can inspect PID 1 and, during an approved staging-only drill, terminate that selected container's process to exercise Railway's per-replica On Failure restart behavior while its sibling remains serving. Existing CI process-supervisor lifecycle tests are useful process-level evidence but do not prove live Railway replica failover. Next gate: verify the current staging restart policy and instance IDs, run a 250-socket bounded hold, inspect the selected instance with a read-only `ps`, then (only after explicit pre-test confirmation) send SIGKILL to PID 1 through SSH pinned to that exact instance. Verify sibling continuity, failed/restarting instance, replacement health, and client recovery. Never use a service-wide restart. Redis/PostgreSQL interruption remains untested. |
| 23.8 Higher-scale architecture | Design for 25k–50k, 100k+, and an eventual 1M-connection architecture | **Design in progress (85%).** The architecture/cost model now has actual Railway billing-period baselines: $6.56 production + $2.97 staging; Cloudflare usage is $0.00 with a possible $5/month Images Stream Basic fixed subscription; Vercel paid-plan spend is $0. No 25k/100k/1M capacity is measured, and current Hobby infrastructure is not a demonstrated million-concurrency architecture. | Finish cost scenarios from actual monthly Railway usage and define explicit load-test/operational gates for 25k–50k, 100k+, and million-connection planning. |
| 23.9 Capacity closeout | Publish validated limits, operational thresholds, and next constraints | **Closeout in progress (78%).** Two repeatable 1,000-VU and two repeatable 1,250-VU feed-read runs are documented; the planned 2→1→2 scale-only recovery exercise passed; and actual Railway billing-period project costs are captured. Remaining: verify the Cloudflare charge against the January 10 invoice (operator forecast: $0); define final operating thresholds and cost guardrails; execute the targeted staging-only single-instance process-failure drill using `railway ssh --deployment-instance` once instance IDs and restart policy are verified; and decide whether a separate dependency interruption test is safe. Publish capacity certification with explicit non-claims after recording the live failure/recovery evidence. | Publish the exact repeatably validated workload/topology, recovery evidence, monitoring thresholds, cost guardrails, and explicit non-claims. |

## Current safeguards

1. The staging load-test and JWT credentials exposed by the earlier 100-VU artifact were rotated; the exposed artifact was deleted.
2. The workflow sanitizer is merged on `main`. The 500- and 1,000-VU artifacts were inspected; their summaries are valid JSON and contain no `setup_data`.
3. All Phase 23 load and failure testing remains staging-only.
4. Preserve the Phase 22 synthetic fixture until all Phase 23 tests that depend on it are complete.
5. No production, index, Redis, Worker, or database-tier changes are justified by these results. The staging API pool adjustment is validated at 1,000 VUs, and planned staging API scale-in/out was exercised at 250 passive sockets. Preserve all passing and failing runs; any additional topology change needs workload-specific evidence.

## Next execution sequence (updated 2026-12-10 after run #48450454186)

1. **Feed repeatability gate met:** runs #48378754977 and #48394610999 passed the same 1,000-VU, 25-account, 12-minute ramp / 15-minute hold / 30-second ramp-down profile. Keep the staging API pool at 10, Worker at 3, and production unchanged.
2. **Planned scale-in/out recovery gate met:** run #48431092053 completed a 10-minute 250-socket hold while the operator changed staging API replicas 2→1→2 without redeploy. The artifact recorded zero disconnects/reconnects and 250/250 active at hold end. Game Hub cross-replica exactly-once fanout and persisted history after reconnect passed. The earlier redeploy-involved run #48425392275 recorded 944 transport closes, all recovered; keep the two exercises separate.
3. **Cleanup complete:** exact marker `PHASE22_SOCKET_INTEGRATION_0a4eadc5-6804-4ca8-adc8-d20c8d397c98` returned matched=1, deleted=1, remaining=0. No other messages were deleted.
4. **Cost sign-off:** Railway CLI usage for 2026-11-05–2026-12-05 reports $6.5585 production and $2.9748 staging (combined $9.5332); workspace total was $9.7600, leaving ~$0.2268 outside these two projects. Project breakdown includes CPU, memory, egress, and volume; backups were $0. Vercel paid-plan spend is $0 per operator report. Cloudflare Billable Usage and overage show $0, but verify whether the subscribed Images Stream Basic bundle is the fixed $5/month Images Stream Bundle Basic subscription described in Cloudflare billing docs. The previous seven-day staging estimate (~$7.02/month) is superseded by actual billing-period figures.
5. **Failure-test decision:** no targeted healthy-replica restart is exposed by Railway's available controls. Abrupt process failure and Redis/PostgreSQL interruption remain untested; only pursue them if a safe, explicitly scoped mechanism is available and after separate approval.
6. **Capacity progression:** the 1,250-VU repeatability gate is now met by runs #48441265015 and #48450454186. Keep 1,250 VUs as the current validated tier. Any higher tier requires a separate review of generator headroom, service metrics, and the next workload profile; do not automatically increase beyond 1,250 VUs.
7. **Closeout:** certify only the exact repeatably tested workload and topology. No production load test or million-user claim by default.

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

## 2026-12-09 — Phase 23.2/23.3 1,000-VU repeat and replica runtime evidence

**GitHub Actions run:** [#48345544964](https://github.com/torohr99/ss_new/actions/runs/48345544964)  
**Workflow checkout:** `3911fc9e9c6f87935971386db5539359ecdf4569`  
**Staging API deployment:** `f62efdbd3fbe4e660368e1eda2a8f03a31038895` (PR #74 runtime diagnostics)  
**Profile:** 1,000 VUs; 25 shared staging accounts; 12-minute ramp; 15-minute hold; 30-second ramp-down.

| Metric | Result |
|---|---:|
| Requests / throughput | 394,811 / 234.83 req/s |
| HTTP p50 / p90 / p95 / p99 | 72.85ms / 3,390.74ms / 3,610ms (human-readable k6 log) / 3,890ms |
| HTTP failures | 0 |
| Functional checks | 987,015 passed; 0 failed |
| Interrupted iterations | 0 |
| Express application p95 | 3,590.03ms |
| Client-minus-app residual p95 | 32.93ms |
| Feed waiting p95 | 3,617.95ms |
| k6 exit | 99 (p95 <2s threshold failed) |

The sanitized summary's threshold booleans are internally inconsistent with the human-readable k6 output and failure counters; the human-readable log and exit code establish that p95 failed while p99 and HTTP-failure thresholds passed. Runner telemetry was healthy: host CPU average 5.69% / max 23.37%, available RAM minimum 14.4GB, k6 CPU max 68.99% of one core, RSS max 675.8MB, file descriptors max 1,008.

### Per-replica evidence

The runtime diagnostics emitted 49 samples (24/25 per replica) during the run:

| Runtime measure | Replica `28993fa1…` (slow feed) | Replica `f4f380e5…` (fast feed) |
|---|---:|---:|
| Process CPU average | 62.1% | 60.3% |
| Event-loop utilization average | 19.5% | 16.4% |
| Event-loop delay p95 average | 20.8ms | 20.8ms |
| Active HTTP requests average | **293** | **3.5** |
| Active HTTP requests maximum | **522** | **29** |

The feed diagnostic samples were also strongly separated: 222 samples on the slow replica had median/p95 feed duration 3,114.5/3,764.4ms; 279 samples on the fast replica had median/p95 20.4/75.5ms. On the slow replica, median social-graph, posts, post-fetch, and count-aggregation stage times were approximately 1.03s, 2.08s, 1.04s, and 1.04s respectively. The fast replica's corresponding medians were approximately 5ms, 15ms, 10ms, and 6ms.

**Interpretation:** the Node event loop was not visibly blocked, and the generator was not saturated. The slow replica accumulated a large in-flight HTTP backlog while its peer remained lightly queued. The uniform slowdown across feed stages, prior low PostgreSQL query execution times, and absence of slow SQL events make Prisma pool acquisition/queueing a leading hypothesis, not a proven cause. The existing Prisma pool sampler was disabled during this run, so pool wait/busy metrics are missing. Do not tune pool sizes, indexes, or replica count until that measurement is obtained.

**Decision:** 1,000 VUs remain uncertified. Phase 23.2 and 23.4 remain open; Phase 23.3 is reopened and has narrowed the investigation to per-replica request backlog and possible pool wait.


## 2026-12-09 — 1,000-VU pass and Prisma pool contention confirmed

**GitHub Actions run:** [#48355714751](https://github.com/torohr99/ss_new/actions/runs/48355714751)  
**Artifact:** phase23-1-staging-1000vu-48355714751 (sanitized; setup_data removed)  
**Workflow checkout SHA:** 3911fc9e9c6f87935971386db5539359ecdf4569  
**Staging API deployment SHA:** f62efdbd3fbe4e660368e1eda2a8f03a31038895  
**Profile:** 1,000 VUs; 25 shared staging accounts; 12-minute ramp; 15-minute hold; 30-second ramp-down.

| Metric | Result |
|---|---:|
| HTTP requests / throughput | 566,199 / 336.68 req/s |
| HTTP p50 / p90 / p95 / p99 | 67.69 / 719.79 / 1,070 / 2,030ms |
| Maximum HTTP duration | 6.05s |
| HTTP failures | 0 / 566,199 |
| Functional checks | 1,415,485 passed; 0 failed |
| Interrupted iterations | 0 |
| Express application p95 | 1,038.30ms |
| Client-minus-app residual p95 | 36.87ms |
| HTTP waiting p95 | 1,070.94ms |
| k6 exit | 0; all human-readable thresholds passed |

The sanitized summary's raw threshold flags remain inconsistent; the human-readable k6 log, exit code, and machine assessment all agree that p95 <2s, p99 <5s, and HTTP failure <1% passed. Runner telemetry (1,681 samples) was healthy: host CPU average 8.87% / max 33.16%; available memory minimum 14.30GB; k6 process CPU average 34.56% / max 87.90% of one core; RSS max 780.8MB; open file descriptors max 1,008.

### Prisma pool evidence during the run

The staging API's two replicas each had a configured pool limit of 3, and both reached 3 busy connections. Across 385 ten-second diagnostic samples (192/193 per replica):

| Pool measure | Replica d42ff478… | Replica d20b94f5… |
|---|---:|---:|
| Maximum pool connections open / busy | 3 / 3 | 3 / 3 |
| Maximum waiting-query gauge | **790** | **399** |
| Prisma client query wait mean | **110.0ms** | **31.4ms** |
| Prisma client query duration mean | 2.53ms | 2.33ms |
| Datasource query execution mean | 1.21ms | 1.07ms |

Wait histograms counted 1.41M client query observations per replica. The measured wait time is materially larger than query execution time, confirming pool acquisition contention rather than slow SQL as the dominant database-side delay in this workload.

### Per-replica and PostgreSQL evidence

Runtime diagnostics (27 samples per replica) showed active HTTP requests averaging 87.4 (max 443) on d42ff478… versus 13.4 (max 103) on d20b94f5…. Process CPU averages were similar (161.7% vs 160.2% of one core), event-loop utilization averaged 53.0% vs 49.2%, and event-loop delay p95 averaged 22.8ms vs 21.7ms. Feed diagnostics (270 vs 231 samples) showed median/p95 feed duration 222.6/1,792.3ms on the first replica and 54.3/804.4ms on the second. This confirms a remaining request-load imbalance in addition to pool contention; do not assume the pool adjustment alone will eliminate it.

The post-run PostgreSQL snapshot showed 9 connections / 100 maximum (1 active, 8 idle), 100% cache hit, no blocked queries, no deadlocks, and no temp files. Over the two-hour metrics window PostgreSQL peaked at approximately 0.664 vCPU and 146MB RAM. The snapshot was after the test, not a peak-connection measurement.

**Decision:** this run passes the 1,000-VU latency and functional gates, but one pass does not establish repeatability. Pool contention is now confirmed. A bounded staging-only increase from 3 to 10 connections per API process is justified for the next experiment; keep the Worker at 3 and production unchanged. After retesting, assess whether the replica request imbalance needs a separate fix.


## 2026-12-09 — First 1,000-VU pass after staging API pool adjustment

**GitHub Actions run:** [#48378754977](https://github.com/torohr99/ss_new/actions/runs/48378754977)  
**Workflow commit:** `3911fc9e9c6f87935971386db5539359ecdf4569`  
**Staging API deployment:** `cf3d7e0b6b6f52ffb7ed6dc1d5aa311df29db78d`  
**Profile:** 1,000 VUs, 25 shared staging accounts, 12-minute ramp, 15-minute hold, 30-second ramp-down.

| Metric | Result |
|---|---:|
| HTTP requests | 608,099 |
| Throughput | 361.26 req/s |
| HTTP p50 / p90 / p95 / p99 | 94.66 / 108.97 / 120.95 / 188.93 ms |
| Maximum HTTP duration | 1.87 s |
| HTTP failures | 0 / 608,099 |
| Functional checks | 1,520,235 passed; 0 failed |
| Interrupted iterations | 0 |
| Express application p95 | 24.33 ms |
| Client-minus-app residual p95 | 97.31 ms |
| Feed waiting p95 | 115.24 ms |

Compared with the immediately preceding 1,000-VU run #48355714751 (p95 1,070.94ms / p99 2,030ms), HTTP p95 fell approximately 89% and p99 approximately 91%, while request throughput rose from 336.68 to 361.26 req/s. The earlier pre-adjustment failing runs remain part of the evidence and are not discarded.

### Prisma pool and replica evidence

Railway returned 359 ten-second Prisma pool samples (180/179 across the two API replicas) and 501 sampled feed diagnostics (251/250). Both API pools reached 10 open and 10 busy connections. The maximum waiting-query gauges were only 3 and 6, compared with 790 and 399 before the adjustment. Mean Prisma acquisition wait was approximately 0.144ms and 0.113ms; no sampled wait reached 1 second. Feed diagnostic duration p50/p95 was 12.06/25.36ms on one replica and 11.25/20.65ms on the other, removing the earlier large per-replica feed-duration disparity. Runtime samples showed active HTTP request maxima of 22 and 17, rather than the prior 443/103, with event-loop delay p95 near 22–23ms.

Post-run PostgreSQL stats showed 23/100 connections (22 idle, 1 active), 100% cache hit, no blocked queries, deadlocks, or temp files. The three-hour service metrics window peaked at approximately 0.707 vCPU / 185MB for PostgreSQL, 5.62 vCPU / 585MB for the API service (combined service metric), 0.0069 vCPU / 14.6MB for Redis, and 0.039 vCPU / 174MB for the Worker. These are window maxima, not necessarily simultaneous. No API error-level logs were returned for the test window. Generator telemetry remained healthy: host CPU averaged 7.97% (max 22.11%); k6 CPU averaged 30.98% of one core (max 76.9%); RSS peaked at 767MB; file descriptors peaked at 1,008.

**Decision:** this is the second comparable post-pool 1,000-VU pass. Together with #48378754977, it establishes repeatability for this exact read-only feed profile. The API pools reached 10 connections, but measured acquisition wait remained low and feed/runtime samples were balanced across replicas. Do not increase the VU tier yet: complete the controlled staging one-replica recovery exercise first. Production and Worker remain unchanged.


## 2026-12-09 — Second post-pool 1,000-VU pass and repeatability gate

**GitHub Actions run:** [#48394610999](https://github.com/torohr99/ss_new/actions/runs/48394610999)  
**Workflow commit:** `3911fc9e9c6f87935971386db5539359ecdf4569`  
**Profile:** 1,000 VUs, 25 shared staging accounts, 12-minute ramp, 15-minute hold, 30-second ramp-down.

| Metric | Result |
|---|---:|
| HTTP requests | 606,269 |
| Throughput | 360.21 req/s |
| HTTP p50 / p90 / p95 / p99 | 93.72 / 124.30 / 160.21 / 312.20 ms |
| Maximum HTTP duration | 3.42 s |
| HTTP failures | 0 / 606,269 |
| Functional checks | 1,515,660 passed; 0 failed |
| Interrupted iterations | 0 |
| Express application p95 | 42.35 ms |
| Client-minus-app residual p95 | 115.95 ms |
| Feed waiting p95 | 147.39 ms |

The second pass is comparable to #48378754977: request volume and throughput were nearly identical; p95/p99 remained well below the 2s/5s thresholds. The two runs establish repeatability only for this exact read-only feed workload and 25 shared staging accounts.

### Railway correlation

Across the 20:05–20:40 UTC diagnostic window, Railway returned 420 ten-second Prisma pool samples (210 per replica), 501 feed samples (250/251 across replicas), 52 runtime samples, and no API error-level log entries. Both pools reached 10 open / 10 busy connections; maximum waiting-query gauges were 31 and 19. The aggregated wait histogram mean was approximately 0.52ms and 0.53ms per replica. Feed sample medians were 14.73ms and 15.62ms; maximum sampled feed durations were approximately 219ms on each replica. Runtime samples showed active HTTP request maxima of 29 and 22, event-loop delay p95 maxima of 30–34ms, and RSS maxima around 311MB/308MB.

Three-hour Railway service metrics window maxima: API ~5.11 vCPU / 0.695GB RAM; PostgreSQL ~0.734 vCPU / 0.186GB; Worker ~0.039 vCPU / 0.172GB; Redis ~0.0068 vCPU / 0.0146GB. These are window maxima, not simultaneous readings. Post-run PostgreSQL snapshot: 23/100 connections (1 active, 22 idle), 100% cache hit, no blocked queries, deadlocks, or temp files.

### Evidence handling note

The sanitized `k6-summary.json` has internally inconsistent threshold booleans and `http_req_failed` pass/fail counters despite k6 exiting 0 and the human-readable log showing passing p95/p99 threshold marks, 0.00% HTTP failures, and all checks passing. The workflow's `run-assessment.json` correctly parses the human-readable log and records the run as passed. Retain the full artifact and use the raw k6 log, exit code, request metrics, and assessment together; repair summary interpretation separately rather than treating its inconsistent flags as a test failure.

**Decision:** the 1,000-VU post-pool repeatability gate is met. Next is the controlled, staging-only one-replica restart/reconnect exercise. Do not advance to 1,250 VUs until recovery passes.


## 2026-12-09 — Phase 23.7 recovery exercise (run #48425392275)

**Workflow:** [Phase 23.7 staging one-replica recovery drill](https://github.com/torohr99/ss_new/actions/runs/48425392275)  
**Workflow checkout:** `81a6655d697b1a199ce47339465a1777e37228eb` (the original operator instruction still said to restart one replica; PR #83 subsequently corrected it to staged scale-in/out).  
**Target:** staging API only; no production, Worker, Redis, or PostgreSQL interruption.

### Operator action and platform behavior

During the 10-minute 250-socket hold, the operator changed the staging API replica count from 2 to 1, redeployed, then restored the count to 2 and redeployed again. The operator reported that the remaining/returned replicas were healthy at both stages. This was a scale-and-redeploy sequence, not a pure staged scale operation: the redeploys introduced deployment replacements as well as the replica-count changes. The Railway deployment history shows several deployment revisions during the run window. The socket evidence reports eight distinct replica IDs over the full test, consistent with replica churn during the exercise, but it does not timestamp each socket's disconnect against each operator action.

Railway documents that replica scaling can be applied without a full redeploy and that removed replicas are drained gracefully. The service/deployment restart control restarts a deployment's container/process but exposes no parameter for selecting one healthy replica. The connected Railway restart action is likewise service/deployment-scoped, not a per-replica selector. Therefore, no service-wide restart was attempted. A genuine abrupt single-replica crash test remains unperformed.

### 250 authenticated Socket.IO connections

| Measure | Result |
|---|---:|
| Target / successful connections | 250 / 250 |
| Active at ramp end / after settle / at hold end | 249 / 250 / 250 |
| Connection errors | 0 |
| Unexpected transport-close disconnects | 944 |
| Reconnect attempts / successful reconnections | 944 / 944 |
| Unrecovered connections at hold end | 0 |
| Reconnect recovery p50 / p95 / max | 1,155 / 1,512 / 1,551ms |
| Disconnect phase | 194 during ramp; 750 during hold |
| Connect latency p50 / p95 / max | 98 / 121 / 326ms |
| Event-loop delay p50 / p95 / max | 20.12 / 20.87 / 150.47ms |
| Generator Node RSS max | ~127.5MiB |

All 250 clients were active at hold end. The 944 disconnects are a material signal and must not be hidden by the successful final active count. They may include expected disconnects from deployment/replica churn, but because the artifact has no per-disconnect timestamp or cause tied to an operator action, it is not possible to attribute all 944 to the two scaling/redeploy operations. The important observed recovery property is that every recorded disconnect recovered and no client remained disconnected at hold end.

### Cross-replica Game Hub verification

The second job passed: unauthenticated socket rejected; two authenticated sockets connected to different replicas; cross-replica fanout delivered one copy; reconnect/rejoin returned the persisted message exactly once. The test used `nfl/401873114`, sender account `loadtest01`, and emitted the exact marker below. The workflow runner did not have `DATABASE_URL`, so it could not clean the row automatically.

**Staging cleanup required:** `PHASE22_SOCKET_INTEGRATION_4726ae47-54c9-4135-ad00-9fd2bafb2c89`. Delete only this exact message, with staging database and game/league/account constraints, then verify the deleted row count. Do not use a broad prefix delete.

**Decision:** Phase 23.7 has passed the planned scale/redeploy recovery and Game Hub reconnect checks with the qualifications above. Do not claim an abrupt crash/restart was tested. Because the operator used redeploys, one additional scale-only 2→1→2 run without redeploy would isolate Railway's graceful scale-in/out behavior and is still recommended. Do not invoke the service-wide restart control during the socket hold.


## Dec 9, 2026 — Phase 23.7 scale-only recovery passed (run #48431092053)

**Workflow:** [#48431092053](https://github.com/torohr99/ss_new/actions/runs/48431092053)  
**Workflow commit:** `8e5603843e708a95b4934c01547b7ceb9faf06f2`  
**Target:** staging API only; 250 authenticated Socket.IO clients; 25 shared test accounts; 5-minute ramp, 10-minute hold. The operator changed the API replica count 2→1→2 during the hold without redeploy; both configurations were reported healthy.

### Socket recovery result

| Measure | Result |
|---|---:|
| Target / successful connections | 250 / 250 |
| Active at ramp end / after settle / hold end | 249 / 250 / 250 |
| Connection errors | 0 |
| Unexpected disconnects | 0 |
| Reconnect attempts / errors / successful reconnections | 0 / 0 / 0 |
| Unrecovered connections at hold end | 0 |
| Connect latency p50 / p95 / max | 113 / 136 / 388ms |
| Event-loop delay p50 / p95 / max | 20.12 / 21.04 / 30.69ms |
| Connection distribution across replicas at end | 121 / 129 |
| Generator maximum RSS | 111,235,072 bytes (~106MiB) |

Both the passive-socket job and the Game Hub integration job passed. The passive socket artifact recorded zero disconnects and zero reconnects throughout the run, with all 250 sockets active at hold end. Thus this scale-only exercise showed no observable client interruption. Since no reconnect was required, it is evidence for uninterrupted planned scale-in/out under this specific 250-socket workload, not a measurement of reconnect latency or abrupt process-failure recovery. The test artifact does not provide per-replica membership snapshots at the exact moments of scale change; the operator confirmed both replica configurations appeared healthy.

### Game Hub verification

The second job passed unauthenticated-socket rejection, cross-replica fanout to one receiving socket, exactly-once delivery, and persisted history after reconnect. Sender and receiver were on distinct replica IDs. The workflow runner lacked `DATABASE_URL`, so the unique test message was left for manual cleanup.

**Manual staging cleanup required:** exact marker `PHASE22_SOCKET_INTEGRATION_0a4eadc5-6804-4ca8-adc8-d20c8d397c98`. Delete only this exact message, constrained to staging, league `nfl`, game `401873114`, and the workflow's sender account. Verify matched=1, deleted=1, remaining=0 before closing this run's cleanup.

### Interpretation

This is the clean scale-only exercise requested after run #48425392275, which included redeploys and recorded 944 transport-close events (all 944 recovered; p95 recovery 1.512s). The scale-only run had zero disconnects, so the two runs are not contradictory: they tested different operational sequences. The scale-only result is a positive planned-availability result. It does not test a hard crash of one replica, service-wide restart, Redis failure, PostgreSQL failure, or regional outage. Railway's available manual restart control does not select a single healthy replica; do not use a service-wide restart as a substitute.

**Decision:** mark the planned 2→1→2 scale-in/out recovery exercise passed for 250 passive sockets. No further repeat of this exact drill is required unless future platform behavior changes. Keep abrupt process/dependency failure testing explicitly out of scope until a safe scoped mechanism is available.


## Dec 9, 2026 — cleanup and 1,250-VU tier preparation

The Game Hub message created by run [#48431092053](https://github.com/torohr99/ss_new/actions/runs/48431092053) was cleaned up using the exact marker `PHASE22_SOCKET_INTEGRATION_0a4eadc5-6804-4ca8-adc8-d20c8d397c98`. The staging-only cleanup returned `{"matched":1,"deleted":1,"remaining":0}`; no other messages were targeted.

PR [#87](https://github.com/torohr99/ss_new/pull/87) passed SportSmack CI, Frontend Build Check, and Vercel checks and was squash-merged to `main` as `3082c8b4f357c50a3b5a964658aeb1a989acbc22`. It adds a manual, staging-locked 1,250-VU feed profile with 25 shared staging accounts, a 15-minute ramp, 15-minute hold, and 30-second ramp-down. The existing staging safety locks and run-assessment gates remain in place.

**Decision:** the next experiment is a single 1,250-VU staging feed run. This is not evidence of 1,250 unique users, sockets, active senders, or mixed workload capacity. Do not advance to a higher tier until the 1,250-VU result is reviewed; if it passes, repeat the same profile before considering another increase. Keep production untouched.


## Dec 10, 2026 — first 1,250-VU staging feed pass

Workflow run [#48441265015](https://github.com/torohr99/ss_new/actions/runs/48441265015) ran from `main` commit `3082c8b4f357c50a3b5a964658aeb1a989acbc22`. The run used the 1,250-VU profile, 25 shared staging accounts, a 15-minute ramp, 15-minute hold, and 30-second ramp-down. The job completed successfully and its exit code was 0.

**k6 results (human-readable terminal summary and run assessment):**

- 1,250 maximum VUs; 418,709 completed iterations; zero interrupted iterations.
- 837,443 HTTP requests; 449.91 requests/second.
- p50 37.18ms, p95 53.63ms, p99 86.66ms, max 1.62s.
- HTTP failures 0/837,443 (0.00%).
- 2,093,595 functional checks passed; zero failed.
- Express application-duration p95 24.42ms; client-minus-app residual p95 32.15ms; feed-waiting p95 51.54ms.

The workflow assessment is `passed`; its threshold fields are parsed from the human-readable k6 log. As in prior runs, the sanitized `k6-summary.json` has threshold booleans set false despite the terminal log showing all three thresholds passing and k6 exiting 0. Its Rate metric's pass/fail counters also appear counterintuitive (0 passes / 837,443 fails with a value of 0). Therefore the terminal k6 summary, exit code, functional-check totals, and workflow assessment are retained as the authoritative gate evidence; the summary-export threshold flags are not used. Keep this artifact-format inconsistency visible rather than silently treating the JSON flags as passing.

**Generator telemetry:** host CPU averaged 7.58% and peaked at 30.95%; k6 process CPU averaged 29.52% of one core and peaked at 120.81%; k6 RSS averaged 692.83MB and peaked at 970.5MB; open file descriptors peaked at 1,258 (runner limits: 65,536 FDs and four available CPU cores). Host memory remained plentiful. These values do not indicate host-level generator saturation, though k6 used more than one core briefly.

**Railway staging correlation:** the one-hour metrics window around the run recorded API CPU average/max ~1.17/3.90 vCPU and RAM average/max ~0.315/0.616GB; PostgreSQL CPU ~0.269/1.604 vCPU and RAM ~0.176/0.185GB; Worker CPU ~0.0028/0.0668 vCPU and RAM ~0.113/0.259GB; Redis CPU ~0.0022/0.0062 vCPU and RAM ~0.0129/0.0132GB. These are service-level one-hour summaries, not synchronized per-replica peaks. Runtime diagnostics in the sampled log windows showed both API replicas, event-loop-delay p95 around 18–23ms, active HTTP request maxima around 20, and RSS below 266MB in the captured samples. Feed diagnostic samples were generally in the tens of milliseconds. Pool diagnostics showed both API pools at 10 connections, with short periods of queued acquisition; sampled queue gauges peaked at 32 in the retrieved intervals, while the majority of acquisition histogram observations fell below 1ms and only small tails exceeded 50–100ms. No API error-level logs were observed in the retrieved windows.

Post-run PostgreSQL stats showed 23/100 connections (1 active, 22 idle), 100% cache hit, no blocked queries, deadlocks, or temp files. Redis showed 9 connected clients, no blocked/rejected connections, and ~5.4MB used memory. Redis cache hit rate is a cumulative service statistic and is not interpreted as a run-only cache metric.

**Decision:** record run #48441265015 as the first successful 1,250-VU read-only feed pass. It is a strong result with substantial latency headroom and no observed infrastructure saturation. Do not certify 1,250 VUs as repeatable yet. Repeat the same profile once on staging before considering a higher tier. This result remains 1,250 concurrent feed VUs using 25 shared accounts—not 1,250 unique users, sockets, active senders, a mixed application workload, or production capacity.


## Dec 10, 2026 — second 1,250-VU staging feed pass and repeatability gate

**Workflow run:** [#48450454186](https://github.com/torohr99/ss_new/actions/runs/48450454186)  
**Workflow commit:** `3082c8b4f357c50a3b5a964658aeb1a989acbc22`  
**Staging API deployment:** `2fbf016d-b636-4c46-9f4a-4ff5cf33dc20` (successful deployment, created 2026-12-09 23:06:21 UTC; no API deployment occurred during the run)  
**Profile:** 1,250 VUs; 25 shared staging accounts; 15-minute ramp; 15-minute hold; 30-second ramp-down.  
**UTC workflow window:** 2026-12-10 01:41–02:13.

### k6 result

| Metric | Result |
|---|---:|
| Maximum VUs | 1,250 |
| HTTP requests | 804,791 |
| Throughput | 431.76 req/s |
| HTTP p50 / p90 / p95 / p99 | 118.87 / 131.76 / 140.32 / 211.83ms |
| Maximum HTTP duration | 2.06s |
| HTTP failures | 0 / 804,791 (0.00%) |
| Functional checks | 2,011,965 passed; 0 failed |
| Completed iterations | 402,383 |
| Interrupted iterations | 0 |
| Express application p95 | 25.09ms |
| Client-minus-app residual p95 | 116.87ms |
| Feed waiting p95 | 136.09ms |

The workflow completed successfully, k6 exited 0, and the human-readable k6 log marks p95, p99, and HTTP failure thresholds as passing. The sanitized `k6-summary.json` again contains contradictory threshold flags (false for p95/p99 and HTTP failure) and inverted-looking HTTP-failure pass/fail counters (0 passes / 804,791 fails despite a measured value of 0). The `run-assessment.json` explicitly records the mismatch and correctly derives `passed` from the terminal log, k6 exit code, and functional checks. Preserve this inconsistency as a known artifact-export defect; do not silently treat the JSON threshold flags as authoritative.

### Generator telemetry

1,863 samples: host CPU average 12.02%, maximum 42.86%; available memory average 14,466.84MB; k6 process CPU average 46.48% of one core, maximum 134.78%; k6 RSS average 686.48MB, maximum 966.3MB; open file descriptors average 936 and maximum 1,258 (runner limits: four CPU cores and 65,536 FDs). Generator network deltas were approximately 8.14GB received and 572MB sent. These measurements do not show host CPU or memory saturation; k6 used more than one core briefly.

### Railway staging correlation

The API deployment was unchanged throughout the test. A two-hour service-metrics window (121 samples per service) around the run reported:

| Service | CPU average / max | RAM average / max |
|---|---:|---:|
| API (both replicas, service-level aggregate) | 1.204 / 5.003 vCPU | 0.423 / 0.690GB |
| PostgreSQL | 0.278 / 1.003 vCPU | 0.178 / 0.185GB |
| Worker | 0.0029 / 0.0347 vCPU | 0.123 / 0.212GB |
| Redis | 0.0022 / 0.0046 vCPU | 0.0128 / 0.0132GB |

The window includes time before and after the 32-minute load test; maxima are not synchronized run-only or per-replica peaks. Disk usage reported by Railway at the end of the window was approximately 0.401GB for PostgreSQL and 0.186GB for Redis; the provisioned volumes are each 5GB. These are storage observations, not billed storage totals.

Across the returned API log window, Railway supplied 400 feed diagnostic samples (p50 12.91ms, p95 31.96ms, maximum 199.44ms) and 87 Prisma pool diagnostic samples. Both API replicas were represented; pool size remained 10 per replica. Sampled acquisition-wait histogram observations were predominantly below 1ms; sampled waiting-query gauges reached 12 at maximum. No API error-level entries were returned for the window. The log query returned 501 entries total, so these counts describe the retrieved sample, not necessarily every emitted diagnostic during the full test.

A read-only Railway database snapshot was collected at 2026-12-10 02:17:51 UTC, about four minutes after the k6 hold/ramp-down ended. PostgreSQL showed 23/100 connections (1 active, 22 idle, 0 idle-in-transaction), 100% cache hit, no blocked queries, no deadlocks, and no temp files; database size was ~83.9MB and reported volume disk usage ~0.401GB. Redis showed 9 clients, 0 blocked clients, 0 rejected connections, ~5.42MB used memory, and 20 keys. PostgreSQL query statistics are cumulative since the 2026-11-18 stats reset; Redis counters/cache hit rate are cumulative since server start, so neither is presented as a run-only metric. The Redis cumulative cache hit rate was 46.35%; this is not interpreted as the test's cache hit rate.

### Repeatability decision

Together with run [#48441265015](https://github.com/torohr99/ss_new/actions/runs/48441265015), this is the second comparable 1,250-VU pass. Both used the same 25-account read-only feed profile and passed all latency, failure-rate, and functional-check gates. **The 1,250-VU repeatability gate is met for this exact staging feed-read workload.**

This is not evidence of 1,250 unique users, persistent sockets, active senders, mixed HTTP/realtime traffic at 1,250, or production capacity. Keep the staging API pool at 10, Worker at 3, and production unchanged. Do not raise the tier automatically. The next Phase 23 work is billing/cost reconciliation and final capacity closeout; any higher VU tier needs a separate evidence-based plan.


## Dec 10, 2026 — actual provider billing baseline

### Railway billing period: 2026-11-05 19:08:46 UTC to 2026-12-05 19:08:46 UTC

The operator ran Railway CLI 5.71.0 usage queries for the workspace and both SportSmack projects. The CLI reported the following project usage dollars:

| Cost category | Production: SportSmack | Staging: SportSmack-Staging | Combined |
|---|---:|---:|---:|
| CPU | $0.1456 | $0.1256 | $0.2712 |
| Memory | $6.1862 | $2.6387 | $8.8249 |
| Egress | $0.1862 | $0.1783 | $0.3644 |
| Volume | $0.0405 | $0.0322 | $0.0727 |
| Backups | $0.0000 | $0.0000 | $0.0000 |
| **Project usage total** | **$6.5585** | **$2.9748** | **$9.5332** |

The workspace-level CLI result was $9.7600 for the same billing period. The difference between workspace total and the two named projects is approximately $0.2268; it is not attributed to SportSmack without a separate project/service breakdown. The project service totals reconcile to their project totals (within displayed precision).

Memory is approximately 92.6% of the two SportSmack projects' combined usage dollars. This makes memory footprint/idle allocation the clearest current cost lever; CPU represents only about $0.27 combined for the period. Production memory spend is $6.19, staging $2.64. The two projects' measured public egress charges are $0.19 and $0.18 respectively. Volume charges are small ($0.04/$0.03); backup charges are zero in this period. These are actual CLI usage-dollar reports, not a forecast of future high-scale costs and not necessarily the final net amount after any plan credit, tax, or invoice adjustments.

### Cloudflare and Vercel

The operator reports Cloudflare has no invoices, and the Billable Usage page shows $0.00 total cost and $0.00 overage daily cost. The subscribed products list shows Workers Free, R2 Paid, and Images Stream Basic.

Interpretation:
- Workers Free currently has no paid Workers subscription charge; monitor usage limits as traffic grows.
- R2 Paid is a pay-as-you-go product designation, not proof of a fixed monthly fee. Standard R2 includes monthly free allowances of 10 GB-month storage, 1 million Class A operations, and 10 million Class B operations; R2 egress is free. The $0.00 billable-usage result is consistent with remaining within allowances. Confirm storage class and actual bucket usage before projecting cost.
- **Images Stream Basic cost assumption (operator-reported, not invoice-verified):** the operator believes the active Images subscription is the $5/month-per-100,000-original-images storage tier and reports a renewal date of **January 10, 2027**. Use $5 per 30-day cycle as a provisional fixed-cost assumption, with delivery ($1 per 100,000 images delivered) and transformations (first 5,000 unique transformations free, then $0.50 per 1,000) modeled separately if applicable. This is consistent with the published Images pricing structure, but the exact account subscription price and product mapping have not been verified in Cloudflare's UI or an invoice. The label 'Images Stream Basic' may instead identify a bundle; do not assume it is exclusively the Images storage plan without invoice/subscription evidence.
- The operator reports no Cloudflare invoices to date and $0.00 Billable Usage / overage. This does not prove the fixed commitment is free. Budget the reported $5/30-day cycle provisionally, then reconcile against the first invoice or subscription charge after the January 10 renewal. Do not cancel until confirming whether SportSmack depends on the image/video features.

Vercel paid-plan charges are $0 per operator report because the account is not on a paid plan. Vercel free-tier limits remain an operational constraint, distinct from current spend.

### Cost-model decision

The previous seven-day staging compute/memory estimate of ~$7.02/month was a planning-rate extrapolation and is superseded as the actual billing baseline by the full completed-period CLI usage. Keep it only as historical context. Do not extrapolate the November–December bill linearly to millions of users: the present usage was at low real traffic and bounded staging load, and memory includes provisioned/idle services. Model high-scale cost from measured per-workload resource demand, provider pricing, topology, storage growth, and traffic/egress assumptions at each stage.


## 2026-12-10 — live replica and dependency recovery evidence (run #48616047878)

This dated addendum supersedes earlier statements in this document that the targeted process-failure and Redis/PostgreSQL restart tests were still wholly untested.

### Staging API process-failure drill

GitHub Actions run [48616047878](https://github.com/torohr99/ss_new/actions/runs/48616047878), job [149401119485](https://github.com/torohr99/ss_new/actions/runs/48616047878/job/149401119485), used the 250-authenticated-socket profile (25 shared accounts, 5-minute ramp, 10-minute hold). During the hold, an operator used Railway SSH pinned to the specific staging API deployment instance and ran a guard that required `SPORTSMACK_DEPLOYMENT_ENV=staging`, found exactly one `node server.js` child whose parent was `start.js`, and sent SIGKILL to that child (PID 32; parent PID 25). PID 1 and the sibling replica were not targeted.

Railway runtime logs for the selected instance show the supervisor stopping its services and the supervised child closing at 18:32:29 UTC, followed by `start.js` starting again at 18:32:30 and SportSmack reporting started at 18:32:31. Redis became ready on that API process at 18:32:31. The sibling API replica continued emitting runtime diagnostics. The socket client summary reported 131 transport-close disconnects, 131 successful reconnects, zero reconnect errors, zero unrecovered connections, and 250/250 active at hold end. Reconnect recovery p50 was 1.614s, p95 2.429s, max 2.546s.

**Interpretation:** the supervised API process restart and client reconnection behavior passed. Railway retained the same deployment-instance identifier; the evidence therefore establishes an in-container supervised process restart, not replacement by a new Railway instance ID. Do not describe it as a new container/instance replacement. The separate Game Hub job passed unauthenticated-socket rejection, cross-replica exactly-once delivery, and persisted history after reconnect. It left one test message requiring exact-marker cleanup: `PHASE22_SOCKET_INTEGRATION_b41d7847-833d-42d3-bf0d-0c17fe54a6fe`.

### Controlled dependency restart drills

With explicit operator authorization, the staging Redis service was restarted in place. Redis saved its RDB snapshot, received SIGTERM, shut down cleanly, restarted, and loaded its configured modules. Both API replicas logged temporary Redis connection closure / ETIMEDOUT / ECONNREFUSED events during the interruption; both logged Redis connection established and ready again at approximately 18:48:50 UTC. This is evidence of Redis client reconnection, not proof that every Redis-dependent user journey or message was preserved during the outage.

The staging PostgreSQL service was then restarted in place. PostgreSQL performed a fast shutdown, completed its checkpoint, restarted from the existing database directory (initialization was skipped), and logged `database system is ready to accept connections` at 18:49:24 UTC. Both API replicas logged Prisma/PostgreSQL E57P01 errors while existing connections were terminated. No database corruption or failed deployment was reported. However, a post-restart API health/smoke request and application-level read/write recovery check have not yet been captured; the database service's Railway deployment status alone is not sufficient to close that verification.

### Remaining closeout actions

1. Run a staging-only post-recovery smoke/health check that verifies API, PostgreSQL, and Redis dependencies, plus a harmless authenticated read. Confirm both API replicas are healthy.
2. Remove only the Game Hub test message identified by the exact marker above; require exactly one match, delete exactly one, then verify zero remaining. Do not delete by broad prefix.
3. Keep the January 10, 2027 Cloudflare invoice reconciliation open until the actual charge is available. The current $0 usage/overage is an operator-reported account snapshot, not proof that a fixed subscription charge is absent.
4. Audit the five high-severity findings reported by `npm ci --omit=dev` in the Phase 23.7 workflow. Do not use `npm audit fix --force`; identify affected production dependency paths and remediate in a separate tested change before launch acceptance.

**Updated workstream assessment:** 23.7 is substantially validated (single supervised API child failure/restart, 250-socket reconnect, Redis restart/reconnect, PostgreSQL clean restart) but remains open pending the post-DB-restart smoke and exact-message cleanup. Phase 23 overall remains in closeout; these remaining checks and final SLO/cost guardrails are not to be silently marked complete.

## 2026-12-11 — operator-confirmed cleanup and health-endpoint distinction

The operator ran the exact-match Game Hub cleanup for marker `PHASE22_SOCKET_INTEGRATION_b41d7847-833d-42d3-bf0d-0c17fe54a6fe`; result was `{"matched":1,"deleted":1,"remaining":0}`. The SSH session then reset after the script completed; the Prisma operation itself reported successful deletion and zero remaining.

The operator also queried `GET /health` after the staging PostgreSQL restart. It returned HTTP success with `{"status":"OK","timestamp":"2026-12-10T18:52:10.223Z"}`. **Important:** source inspection confirms `/health` is a liveness-only endpoint. It does not verify PostgreSQL or Redis. The dependency readiness endpoint is `GET /api/status`, which performs bounded PostgreSQL `SELECT 1` and Redis `PING` checks and reports each dependency. Therefore, the application-level post-restart dependency smoke is still pending until `/api/status` returns `status=OK`, `database=OK`, and `redis=OK`; ideally pair it with an authenticated harmless read.

The cleanup gate is complete. The API/Redis/PostgreSQL restart drills and CI checks for PR #91 passed. Phase 23 remains in closeout pending the dependency-readiness smoke, production dependency vulnerability review, final SLO/cost guardrails, and Cloudflare invoice reconciliation after the January 10, 2027 renewal. The five high-severity npm audit findings remain untriaged; do not use `npm audit fix --force`.


## 2026-12-11 — final Phase 23 closeout update

This addendum supersedes earlier pending statements in this document where later operator evidence is now available.

### Completed recovery and cleanup gates

- The exact Game Hub marker cleanup is complete: `matched=1, deleted=1, remaining=0`.
- Following the controlled staging PostgreSQL and Redis restarts, the operator queried `GET /api/status` at 2026-12-11T13:07:40.230Z. It returned `status=OK`, `database=OK`, and `redis=OK`. This is the application-level dependency-readiness check; it is stronger than the liveness-only `/health` endpoint.
- The supervised API-process recovery, Redis reconnect, PostgreSQL clean restart, 250-socket recovery, and Game Hub cross-replica tests are recorded above. The process failure was a supervised child-process restart inside the same Railway deployment instance, not a new instance replacement.

### Production dependency security remediation

The five high-severity audit findings were traced to the Engine.IO / `ws` dependency chain used by Socket.IO. A non-breaking remediation is proposed in PR [#93](https://github.com/torohr99/ss_new/pull/93): retain Socket.IO and socket.io-client 4.8.3 and override Engine.IO to 6.6.13 and `ws` to 8.23.2. The operator regenerated and pushed the lockfile and reports `npm audit --omit=dev` returns zero vulnerabilities.

**Security gate passed:** PR #93's backend, frontend, and Cloudflare Worker CI jobs all passed before its squash merge into staging. No production deployment was authorized or performed by this PR.

### Initial SLO and operational guardrails

These are initial objectives and alert thresholds for a constrained launch, not evidence that alerting is already configured. Phase 24 must implement telemetry, alert routing, owners, and runbooks and may tighten the thresholds after observing real production traffic.

| Signal | Initial objective / threshold | Response |
|---|---|---|
| API monthly availability | 99.9% objective (43.8 minutes monthly error budget) | Track monthly; investigate every sustained outage |
| Normal API/feed latency | p95 ≤500 ms and p99 ≤1,000 ms | Warn if p95 exceeds 500 ms for 10 minutes; page/investigate if p99 exceeds 1,000 ms for 10 minutes |
| API 5xx rate | <0.5% rolling 5 minutes | Page if >1% for 5 minutes; investigate any sustained increase |
| Feed latency | p95 ≤500 ms under the defined normal-load profile | Warn at >500 ms for 10 minutes; page at >1,000 ms for 5 minutes |
| Socket.IO unexpected disconnects | <5% of connected clients in 5 minutes | Alert above 5%; investigate reconnect p95 >5 seconds |
| PostgreSQL connections | <80% of configured server maximum | Warn above 80% for 10 minutes; investigate pool wait queues and query latency |
| PostgreSQL pool waits | p95 acquisition wait <50 ms | Alert when p95 exceeds 50 ms for 5 minutes or the waiting queue remains >10 |
| Redis dependency | Successful PING and client reconnect after transient interruption | Page on sustained dependency failure >1 minute |
| Worker queue age | Keep oldest-job age <5 minutes for latency-sensitive work | Warn above 5 minutes; page above 15 minutes; Phase 24 must ensure this metric exists |
| Cost anomaly | Compare monthly SportSmack project usage with the measured $9.53 Nov 5–Dec 5 baseline | Warn above 150% (~$14.30); critical review above 200% (~$19.07) |

Cost thresholds are anomaly triggers based on one historical billing period, not a user-approved spending cap or a forecast. Any material production scale-up requires an explicit monthly budget approved by the operator. Reconcile actual provider invoices and credits rather than treating usage estimates as invoices.

### Phase 23 disposition

All planned Phase 23 capacity and recovery experiments are complete. The 1,250-VU read-only feed profile passed twice using 25 shared staging accounts; separate socket, mixed-workload, Game Hub, process-recovery, Redis, and PostgreSQL checks are bounded and documented. The operator has now confirmed dependency readiness and test-data cleanup.

The remaining technical closeout gate is PR #93: required CI must pass and the security fix must merge to staging. Phase 23 is technically complete; continue to monitor the guardrails during Phase 24. Cloudflare invoice/subscription reconciliation is explicitly deferred to the January 10, 2027 renewal and is a billing follow-up, not a reason to repeat capacity tests or block the technical phase. Current evidence does not demonstrate 25k, 100k, or one million concurrent users.
