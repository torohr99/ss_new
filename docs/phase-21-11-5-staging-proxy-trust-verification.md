# Phase 21.11.5 — Staging Proxy Trust Verification

## Purpose

The API currently uses `app.set('trust proxy', 1)`. Do not change this setting until the request path through Railway's ingress has been measured. This diagnostic endpoint reports only the socket address, `X-Real-IP`, `X-Forwarded-For`, Express `req.ip`, and `req.ips`.

## Safety gates

The endpoint returns 404 unless all of these are true:

- `PROXY_DIAGNOSTICS_ENABLED=true`
- `RAILWAY_PROJECT_NAME=SportSmack-Staging`
- `PROXY_DIAGNOSTICS_KEY` is configured and contains at least 32 bytes
- The request supplies the exact key in `X-Proxy-Diagnostics-Key`

The endpoint is not enabled by default, cannot be enabled in the production Railway project, returns no proxy data for missing/incorrect keys, and sends `Cache-Control: private, no-store`. It does not log request headers, cookies, authorization data, bodies, or the diagnostic key.

## Staging procedure

1. Deploy this branch to the staging API only after its CI checks pass. Do not connect the production API service to this branch.
2. In the Railway **SportSmack-Staging** project, set:
   - `PROXY_DIAGNOSTICS_ENABLED=true`
   - `PROXY_DIAGNOSTICS_KEY` to a newly generated random secret of at least 32 bytes.
3. Wait until every staging API replica is running the diagnostic build.
4. Send one normal request to `https://sportsmack-api-staging-production.up.railway.app/__internal/proxy-diagnostics` with the secret header. Save the returned fields locally.
5. Send a second request with forged headers:
   - `X-Forwarded-For: 198.51.100.77`
   - `X-Real-IP: 198.51.100.88`
6. Compare `remoteAddress`, `xRealIp`, `xForwardedFor`, `expressIp`, and `expressIps`. The key question is whether the forged client-supplied values can control Express's `req.ip`/rate-limit identity. A change in the raw forwarded-header fields alone is not proof of a vulnerability; compare Express's resolved identity and the socket/proxy chain.
7. Repeat against multiple replicas if possible (the response header `X-Replica-ID` on the HTTP response identifies the API replica).
8. Immediately disable the endpoint by setting `PROXY_DIAGNOSTICS_ENABLED=false`, then remove `PROXY_DIAGNOSTICS_KEY` from the staging API. Verify the endpoint returns 404.
9. Record the redacted results and decide whether `trust proxy` should remain at 1 or be changed in a separate reviewed patch.

Do not share the diagnostic secret. Do not enable either variable in production. Do not change `trust proxy` based on assumptions or on the raw forwarded headers alone.

## Tests

Run `npm run test:security` from `SportSmack/backend`. This includes tests that verify the endpoint is disabled by default, restricted to the exact staging project, rejects missing/incorrect keys, exposes only the five approved fields, and disables caching.
