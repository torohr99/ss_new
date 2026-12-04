# Phase 22.8: sampled feed diagnostics

## Purpose

The slow-feed threshold measures time inside the Express process. k6 HTTP duration also includes hosting-proxy and network time before Express receives the request. Therefore a k6 p95 above the application threshold does not necessarily produce a slow-feed warning.

`FEED_DIAGNOSTICS_SLOW_MS` remains the alert threshold (default 250 ms). Requests at or above it are always logged.

For a focused staging investigation, set:

```text
FEED_DIAGNOSTICS_SAMPLE_EVERY=100
```

This adds one deterministic diagnostic record per 100 completed feed responses per API process, including responses below the slow threshold. The field `diagnosticReason` distinguishes `slow_threshold` from `periodic_sample`. The sample counter is process-local, so each API replica samples independently.

Set the variable to `0` or remove it after the investigation to disable periodic sampling. The default is disabled. Do not enable periodic sampling permanently at high traffic without reviewing log volume.

## Reading the timings

- `durationMs`: feed route work, including its Prisma operations and response-object formatting, measured before JSON response serialization.
- `requestDurationMs`: elapsed time from the first Express middleware until the response `finish` event. This includes middleware, route handling, JSON serialization, and response completion inside the process.
- k6 `http_req_duration`: client-observed HTTP duration. It includes time outside Express, such as network transit and hosting-proxy queueing.

The Prisma operation timings include time waiting for a Prisma connection as well as query execution. Compare them with PostgreSQL-side query statistics when isolating pool wait versus database execution. `postsQueryDurationMs` is the sum of post fetch and count aggregation; do not add it to those component timings.

All diagnostic fields remain allow-listed. No user IDs, post content, request bodies, cookies, SQL, or credentials are logged.

## Staging procedure

1. Set `FEED_DIAGNOSTICS_SLOW_MS=250` (or remove it to use the default).
2. Set `FEED_DIAGNOSTICS_SAMPLE_EVERY=100` on the staging API service only and wait for its deployment to complete.
3. Run the already-established staging-only 100-VU feed scenario once.
4. Search the **runtime/service logs** for `feed_diagnostics` (not the build/deploy log view). Include both API replicas.
5. Remove `FEED_DIAGNOSTICS_SAMPLE_EVERY` after collecting the sample.

A 100-VU run with roughly 13,000 feed requests should produce on the order of 100 sampled records across the replicas, plus any requests crossing the slow threshold. The exact count varies with per-replica traffic and the final request count.