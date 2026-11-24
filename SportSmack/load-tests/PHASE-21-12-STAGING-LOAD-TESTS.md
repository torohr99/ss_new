# Phase 21.12 — Staging Load-Test Harness

The standard API limiter bypass is available only when all conditions hold: production NODE_ENV, exact Railway project name `SportSmack-Staging`, explicit `STAGING_LOAD_TEST_BYPASS=true`, a `LOAD_TEST_SECRET` of at least 32 characters, and exact matching `X-Load-Test-Secret` request header. It applies only to the standard per-IP limiter. Auth, write, social, post, AI, and email-action limits remain active. Production cannot use this bypass.

## Staging setup
On Railway **SportSmack-Staging / sportsmack-api-staging** only:
1. Confirm the staging API is connected to the staging database.
2. Set `STAGING_LOAD_TEST_BYPASS=true`.
3. Set `LOAD_TEST_SECRET` to a fresh random secret of at least 32 characters.
4. Confirm Railway's `RAILWAY_PROJECT_NAME` is exactly `SportSmack-Staging`; do not override it.
5. Deploy the merged code and verify the API is healthy.

After testing, set the flag false, remove LOAD_TEST_SECRET, restart/redeploy, and confirm normal rate limits are active.

## Feed VU test
The k6 script requires existing, verified staging accounts `loadtest01@sportsmack.local` through the selected account count. `USER_COUNT` accepts 1–100 (default 25). Never provision accounts against production. The test logs in each account once, then rotates VUs across the accounts.

Required environment variables: `BASE_URL` (staging API), `FRONTEND_URL` (stable staging frontend), `TEST_PASSWORD` (dedicated staging account password), `LOAD_TEST_SECRET`, optional `USER_COUNT`, `VUS`, `DURATION`, and `RAMP`. Ramping defaults to 5 minutes (1m 25%, 1m 50%, 1m target, 2m sustained); set RAMP=false for fixed VUs over DURATION.

Thresholds: request failure rate <1%, p95 <2s, p99 <5s. Inspect status codes, checks, timeouts, API replicas, Postgres connections/CPU, Redis, worker queues, and load-generator CPU/memory. 429 means policy limiting; it is not automatically a capacity failure.

Run sequentially: 25, 100, 250, 500, 1,000, 1,500, 2,000 VUs. Stop at the first meaningful failure. Never run this against production. This workload covers normal/social feed reads only; it does not certify writes, fantasy, Socket.IO, or media.

