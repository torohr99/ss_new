# Scale-readiness continuation

This repository's original scale program is documented through Phases 1–24. Do not restart it with a generic architecture inventory or repeat accepted tests.

The authoritative continuation plan is:

- [Phase 23–24 continuation toward million-plus concurrent users](PHASE24_PLUS_MILLION_CONCURRENT_CONTINUATION.md)
- [SportSmack mobile app architecture and implementation plan](MOBILE_APP_ARCHITECTURE_PLAN.md)

The continuation reuses existing PostgreSQL/Prisma, Redis, Socket.IO Redis adapter, worker coordination, feed/query/cache optimizations, two-API-replica deployment, 1,000-connection/30-minute cross-replica evidence, and later mixed-workload/recovery results. It explicitly records unresolved high-load latency and the distinction between virtual users and persistent concurrent connections.

Initial scaling scope: social, profiles/friends, sports scores/news/teams, fantasy football, bracket challenges, media, notifications, and Game Hub chat. The newly developed arcade/gameplay feature is excluded from this capacity target.

No new lower-tier test is required merely to repeat a prior pass. New tests must validate a specific unresolved architecture gap or a material topology/code change. The million-concurrent target remains a design/validation goal, not a claim of current capacity.
