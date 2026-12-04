# Phase 22.8: correlate client and application latency

## Why

Staging diagnostics at 100 VUs showed feed-handler durations around 4–39 ms and full Express request durations around 5–41 ms, while k6 observed p95 437 ms and p99 820 ms. This points to time outside the measured Express lifecycle, but the existing log samples cannot pair the two measurements for the same request.

## Instrumentation

The earliest Express middleware now adds `X-App-Request-Duration-Ms` and the standard `Server-Timing: app;dur=...` response header immediately before the response is committed. The OSS k6 feed runner records:

- `app_request_duration`: time measured inside the Express process.
- `client_minus_app_duration`: k6 HTTP duration minus the app duration, an estimate of time outside the measured Express lifecycle (including client/network/edge and pre-Express queueing).
- `feed_waiting_time`: time to first byte (server wait plus network/proxy time).
- `feed_connecting_time`, `feed_tls_handshake_time`, and `feed_blocked_time`: connection setup and k6-side scheduling/connection-pool delay.
- `feed_receiving_time`: response-body transfer time.

Both metrics are split by global and social feed using the `feed` tag. This residual is not proof of Railway edge delay alone; it combines all time not measured by the Express timer.

## Staging validation

1. Deploy the change to staging only.
2. Keep `FEED_DIAGNOSTICS_SAMPLE_EVERY` disabled after the earlier sample collection; the response header does not require diagnostic logging.
3. Run the established 100-VU OSS test once against the exact staging URLs. Use the same test accounts and synthetic fixture.
4. Compare p50/p90/p95/p99 for `http_req_duration`, `app_request_duration`, `client_minus_app_duration`, `feed_waiting_time`, `feed_connecting_time`, `feed_tls_handshake_time`, `feed_blocked_time`, and `feed_receiving_time`, separated by `feed` tag if the k6 output supports tagged submetrics.
5. Confirm the new response header is present and the request checks remain 100% successful.

Do not increase VUs or change Railway resources based on this test alone. If the residual dominates at 100 VUs, investigate hosting ingress/network path. If app duration rises sharply with load, correlate it with API CPU/event-loop and database metrics before selecting an optimization.

## Scope

Staging-only validation; no production rollout or resource changes are included.