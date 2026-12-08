[object Object]

## 2026-12-08 — sampler startup verified on both staging replicas

After deployment of PR #66 and configuration of `SPORTSMACK_DEPLOYMENT_ENV=staging`, both staging API replicas emitted `status: started` records and repeated 10-second diagnostic samples. The staging service retained `NODE_ENV=production`; this is expected.

The supplied idle-window samples consistently showed:

- one open pool connection, also reported as one idle connection
- zero busy pool connections
- zero active and waiting Prisma client queries
- zero query counters and no query-wait histogram observations

This confirms that the sampler is running on both replicas. Because these were idle windows, the values do not characterize pool behavior under concurrent feed traffic. Keep the sampler enabled only for the planned Phase 23.5 Stage A mixed run, then remove `PRISMA_POOL_DIAGNOSTICS_ENABLED` and redeploy the staging API. Keep `SPORTSMACK_DEPLOYMENT_ENV=staging` on staging.
