# Phase 22.8 — targeted feed latency investigation closeout

**Status:** Complete as an investigation; no application-level optimization was justified by the evidence.  
**Environment:** Staging only. No production deployment or infrastructure changes are included.

## Executive finding

The investigation successfully separated Express application processing from client-observed HTTP latency. Under the sampled 100-VU staging workload, Express request processing remained fast while k6 observed materially higher end-to-end latency. The remaining time is outside the measured Express lifecycle. Available evidence does not isolate one specific upstream component, so this must not be described as a proven Railway ingress defect.

No speculative SQL, index, connection-pool, Redis, replica, or Railway resource changes were made.

## Evidence

### Feed route diagnostics

With `FEED_DIAGNOSTICS_SAMPLE_EVERY=100` temporarily enabled on staging, sampled feed records from both API replicas showed:

- Feed handler duration: approximately 4–39 ms.
- Full Express request duration: approximately 5–41 ms.
- Social graph and individual friendship/block query timings were generally in the low-millisecond range, with some samples in the teens.
- Post fetch and count aggregation remained small in the sampled records.
- No sampled request crossed the default 250-ms slow-feed threshold.

The temporary sampling variable was subsequently removed. Periodic sampling is disabled by default; threshold-based diagnostics remain available.

### 100-VU k6 timing correlation after response-header fix

The staging OSS k6 run after PR #41 completed with:

| Metric | Result |
|---|---:|
| HTTP requests | 12,849 |
| HTTP failures | 0 (0%) |
| Checks | 32,110; all passed |
| Maximum VUs | 100 |
| HTTP p50 | 139.13 ms |
| HTTP p90 | 283.14 ms |
| HTTP p95 | 452.15 ms |
| HTTP p99 | 1.41 s |
| HTTP max | 4.33 s |
| App request duration p95 | 32.62 ms |
| Client-minus-app residual p95 | 434.41 ms |
| Feed waiting-time p95 | 402.33 ms |
| Feed receiving-time p95 | 30.84 ms |

Connection setup metrics (blocked, connecting, TLS handshake) were zero at p90/p95. This points away from connection establishment as the usual source of the p95 delay. The response-transfer p95 was comparatively small. The residual includes all time not captured by the Express timer—network transit, hosting proxy/ingress, queueing before Express, and measurement effects—and is not a direct measurement of any single component.

### Persistent-connection health endpoint comparisons

A single-process .NET HttpClient persistent-connection baseline on the normal network returned HTTP 200 for all ten requests. TTFB ranged from 152 ms to 1.527 s while Express timing headers ranged from approximately 0.30 to 2.09 ms.

A subsequent one-process curl test on the hotspot and another on the normal network also returned HTTP 200 for all ten requests in each run. Because curl's per-URL write-out/header options were applied as a shared final option, the console labeled every result as Request 10 and stored all ten response header blocks in the tenth file. The sequential TTFB values remain usable, but cannot be paired request-by-request with the Express headers from those output files.

- Hotspot TTFB: first request 3.667 s; subsequent requests 105–172 ms.
- Normal-network TTFB: first request 626 ms; subsequent requests 168–281 ms.
- Express timing headers in the combined response-header files were approximately 0.30–1.52 ms.

The first request is consistent with a cold connection path. Subsequent hotspot results were not slower than the normal-network results in these small samples. This does not identify the upstream latency source or prove that the user's local network is responsible.

### Resource observations

During the relevant 100-VU tests, the API replicas, PostgreSQL, and Redis remained far below their configured resource ceilings in the observed Railway metrics. No corresponding application, database, or Redis errors were reported. These observations rule out obvious resource saturation in those test windows; they do not prove the absence of all forms of queueing or platform-side delay.

## Conclusion and limitations

1. Feed handler work and Express request processing were not the dominant contributors to the observed 100-VU p95 latency.
2. The larger residual is outside the measured Express lifecycle.
3. The available tests do not distinguish Railway ingress/proxy delay from other pre-Express queueing or network-path effects.
4. The 1,500-VU synthetic-fixture run remains a separate caution: it had zero HTTP failures but p95 16.09 s and p99 18.14 s. Its load-generator capacity was not independently established during that test. Do not treat the 100-VU timing result as proof that the larger-fixture high-load latency issue is solved.
5. No application optimization is approved without evidence of an application-controlled bottleneck.

## Phase 22.8 disposition

- Diagnostics and timing correlation: complete.
- Temporary periodic sampling configuration: removed from staging.
- Production: unchanged.
- Application optimization: none justified by current evidence.
- Residual latency: documented as unresolved outside the measured Express lifecycle.

## Phase 22.9 entry criteria

Phase 22.9 is a separate, controlled production-readiness and rollout phase. Before production code changes:

1. Compare `staging` against `main` and reconcile the divergent histories. The current GitHub comparison reports staging 22 commits ahead and 9 commits behind main; do not merge the entire staging branch into main blindly.
2. Classify each staging-only change as production-required application behavior, production-safe observability, staging-only test tooling, or documentation.
3. Review schema migrations and verify production migration history/state before any migration deployment. Never use `prisma db push` or `prisma migrate dev` in production.
4. Prepare a narrow production promotion PR with CI and a rollback plan. Do not promote synthetic fixtures, staging credentials/configuration, load-test bypasses, or staging-only endpoints/settings.
5. Obtain explicit operator approval before merging to `main`, changing production configuration, or deploying production.

Phase 22.9 must validate production health and core user journeys after an approved rollout, with no destructive database operations and no claim of million-user capacity absent representative evidence.
