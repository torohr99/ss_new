# Phase 28 — scale-readiness baseline

**Status: completed.** The Phase 28 deliverable is the [practical scale-readiness baseline](PHASE28_SCALE_READINESS_BASELINE.md).

It consolidates:
- Existing Phase 1–24 evidence without rerunning accepted tests.
- Current Vercel/Railway/PostgreSQL/Redis/Cloudflare topology and ownership boundaries.
- API route groups, Socket.IO/Game Hub chat, and background Worker responsibilities.
- A practical pilot → controlled public rollout → evidence-driven growth model.
- Provisional user-facing SLOs and the instrumentation gaps that matter before broad public use.
- A ranked bottleneck list and explicit decisions about what not to build prematurely.

## Important scope decision

One million concurrent users is a long-range target, not a launch gate or a demonstrated capacity claim. SportSmack should launch to a controlled audience and grow against real measurements. Do not create more numbered phases just to rename ordinary follow-up tasks.

The initial scale scope includes the existing social, sports, fantasy, bracket, profile, media, notification, moderation, and Game Hub chat features. New playable arcade/gameplay features are excluded.

## Work policy

- Reuse the accepted 1,000-socket, 1,250-VU, recovery, backup, and restore evidence.
- Do not repeat lower-tier tests unless code/topology changes or an unresolved reproducibility concern justifies it.
- Do not provision Redis Cluster, a separate realtime tier, Postgres replicas, a queue service, or multi-region infrastructure until measurements show a bottleneck and the cost is approved.
- Keep production infrastructure, schema, data, and Railway variables/secrets untouched absent explicit approval.
- Use existing hosting observability first; avoid adding paid analytics/tracking services.

Phase 28 is complete as a baseline/documentation decision. Any next implementation should be a focused issue with one measurable outcome—not an automatic expansion of the phase count.
