# Phase 21.12 — Staging Load-Test Harness

## Safety model

The standard API limiter remains enabled everywhere except:
- local development/test with the existing explicit test secret; or
- the exact Railway project `SportSmack-Staging`, with `NODE_ENV=production`, `STAGING_LOAD_TEST_BYPASS=true`, a `LOAD_TEST_SECRET` of at least 32 characters, and a matching `X-Load-Test-Secret` request header.

The staging bypass applies only to the standard per-IP limiter. Auth, write, social, post-creation, AI, and email-action limiters remain active. The production project cannot use the staging bypass, even if someone sets the staging flag and secret there.

Do not enable this bypass in production. Do not expose the secret in command history, logs, screenshots, source control, or chat.

## Staging configuration

On the Railway **SportSmack-Staging / sportsmack-api-staging** service only:
1. Confirm the service is in the staging project and its database is the staging PostgreSQL instance.
2. Set `STAGING_LOAD_TEST_BYPASS=true`.
3. Set `LOAD_TEST_SECRET` to a newly generated random secret of at least 32 characters.
4. Confirm `RAILWAY_PROJECT_NAME` is exactly `SportSmack-Staging`. Do not manually override this platform-provided identity variable.
5. Deploy the branch containing this code and verify the staging API is healthy.

After all load tests, set `STAGING_LOAD_TEST_BYPASS=false` and remove `LOAD_TEST_SECRET` from staging. Redeploy/restart and verify ordinary rate limits are active again.

## Authenticated feed test

`api-feed-persistent.js` requires existing, verified staging accounts named:
`loadtest01@sportsmack.local` through `loadtestNN@sportsmack.local`.
Use `USER_COUNT` to select how many of those accounts are available (1–100). Do not create these users against production. The script logs each user in once during setup, then rotates authenticated VUs across the available accounts.

Required k6 environment variables:
- `BASE_URL`: staging API URL
- `FRONTEND_URL`: stable staging frontend origin
- `TEST_PASSWORD`: shared password for the dedicated staging load-test accounts
- `LOAD_TEST_SECRET`: staging bypass secret
- `USER_COUNT`: number of existing load-test accounts (default 25)
- `VUS`: target virtual users (default 25)
- `DURATION`: duration for non-ramping runs (default 5m)
- `RAMP`: set to `false` to use fixed VUs for `DURATION`; otherwise the default staged 5-minute ramp is used

Thresholds: HTTP request failure rate <1%, p95 <2 seconds, p99 <5 seconds. Also inspect checks, status codes, timeouts, and API/DB/Redis metrics; a passing threshold alone is not a capacity certification.

## Recommended progression

Run only one load test at a time. Start with 25 VUs, then 100, 250, 500, 1,000, 1,500, and 2,000. For the first 25–500 VU runs use 5 minutes each. At higher loads, stop at the first meaningful failure and diagnose before increasing. Do not jump directly to 2,000 or more.

Do not run the test against production. Do not run multiple k6 instances simultaneously. Monitor staging API replicas, PostgreSQL connections/CPU, Redis, worker queues, and the load generator's own CPU/memory. Distinguish 429 (policy/configuration), 5xx, timeouts, and latency.

The existing script exercises normal and social feed reads. It does not represent every application workflow and does not test Socket.IO, fantasy, writes, or media uploads. Those require separate workload scripts and staged data.

## User/account data

Only use dedicated staging accounts and staging data. Do not point account-preparation scripts or direct Prisma operations at production. Before increasing above the available account count, prepare more staging accounts using an explicitly staging-guarded procedure. Do not reuse real users' accounts.

## Cleanup

After the campaign:
- Disable `STAGING_LOAD_TEST_BYPASS` and remove `LOAD_TEST_SECRET` from staging.
- Confirm standard API rate limiting responds normally.
- Retain aggregate k6 output and infrastructure metrics; do not retain credentials or cookies.
