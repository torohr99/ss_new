# Phase 22.6 — Feed diagnostics and optimization assessment

## Outcome

Phase 22.6 delivered separate, privacy-safe timing measurements for the major feed operations and deployed them to the staging API. The instrumentation is working and its unit tests pass. Ordinary staging browsing did not produce diagnostic events, even with the temporary threshold lowered to 50 ms, so no individual slow operation was captured during that interactive validation.

No speculative query, index, connection-pool, Redis, replica, or infrastructure changes were made. The available evidence did not justify such changes.

## Completed work

- Merged PR #34, which separates friendship and block query timings and like-count and comment-count query timings.
- Deployed the instrumentation to the staging API successfully.
- Ran `npm run test:feed-diagnostics`: 3 tests passed, 0 failed.
- Confirmed the staging website continued to operate normally after deployment.
- Temporarily set `FEED_DIAGNOSTICS_SLOW_MS=50`; no `feed_diagnostics` entries appeared during ordinary feed browsing.
- Removed the temporary threshold override and redeployed staging, restoring the default 250 ms threshold.
- Removed the Phase 22 synthetic feed fixture from staging using the fixture script's guarded cleanup mode. Reported deletions: 1,000 fixture users, 50,000 posts, 250,000 likes, 50,000 comments, 10,500 friendships, and 550 blocks.

## Performance evidence and limitations

Earlier HTTP feed load tests remain important:

- 500 VUs: p95 2.95 s, p99 6.25 s, 0% HTTP failures.
- 1,500 VUs: p95 16.09 s, p99 18.14 s, 0% HTTP failures.

The 1,500-VU run used the deliberately selected AWS c7i-flex.large generator (2 vCPU, 4 GiB RAM). These results breached the configured latency thresholds despite zero HTTP failures. Earlier 1,000-VU results on a smaller dataset and the separate 1,000-connection Socket.IO soak validate those specific workloads only; they do not override the later HTTP latency results.

The new per-operation instrumentation has not yet captured a diagnostic event under a repeatable high-concurrency workload. Therefore, the exact high-load bottleneck has not been isolated, and Phase 22.6 does not claim that the high-load latency issue has been fixed.

## Operational notes

- Keep `FEED_DIAGNOSTICS_SLOW_MS` unset in staging and production unless temporarily collecting diagnostics under an approved test.
- The default diagnostic threshold is 250 ms.
- Do not run the synthetic fixture cleanup against production. The completed cleanup was executed in the `SportSmack-Staging` Railway project.
- The fixture cleanup output reported Railway environment name `production`, but the project name was `SportSmack-Staging` and the connected database host was `postgres.railway.internal`. The fixture script's safety checks passed and the cleanup completed.
- ESPN schedule/team-news HTTP 403 errors observed in staging are external ESPN request failures and were not shown to be related to feed query performance.

## Closeout decision

The instrumentation and staging-validation deliverables of Phase 22.6 are complete. No further optimization is justified by the ordinary-browsing samples currently available.

The high-load HTTP latency concern remains open and must be addressed through a future controlled capacity investigation that can collect per-operation diagnostics under a representative workload. Do not describe the application as having passed the 500- or 1,500-VU latency thresholds, and do not claim million-user or million-connection capacity.
