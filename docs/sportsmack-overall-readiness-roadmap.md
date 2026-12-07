# SportSmack — overall engineering readiness roadmap

**Scope:** release reliability, security, measured capacity, and scale readiness.  
**Environments:** staging for load/failure testing; production only for controlled smoke checks and approved releases.  
**Capacity principle:** report evidence by workload, data fixture, topology, and duration. Never equate HTTP VUs with unique users or persistent Socket.IO clients.

## Current program status

| Phase / workstream | Status | Evidence and next gate |
|---|---|---|
| Product foundation and feature delivery (earlier development phases) | Existing product baseline; not re-certified by this document | Core social, fantasy, chat, activity, media, and authentication journeys have been exercised during later readiness work. Continue feature development through normal CI and staging validation. |
| **21 — Production reliability, security, and release readiness** | **Complete** | Production migrations, health/smoke checks, security/privacy review, media-worker deployment, backups/runbooks, and core user journeys completed. Production and staging smoke suites passed after the Phase 22 promotion. |
| **22 — Capacity baseline and observability investigation** | **Complete** | Feed diagnostics, representative staging fixture, Socket.IO reliability tests, request timing correlation, infrastructure audit, high-load investigation, and production promotion completed. Phase 22 findings remain historical evidence, not a substitute for Phase 23's repeatable workload. |
| **23 — Capacity validation and scale readiness** | **Active; 1,000-VU p95 gate failed** | 250/500-VU feed baselines pass; 1,000-VU run had zero HTTP errors but p95 3.87s and failed the 2s target. Diagnose application-side waiting before progressing. Detailed plan: `phase-23-capacity-validation-roadmap.md`. |
| **24 — Production launch and operational acceptance** | Planned; begins after Phase 23.9 | Define SLOs/error budgets, alert thresholds, on-call/incident procedures, rollback and canary procedures, backup-restore proof, capacity guardrails, security/privacy sign-off, abuse/moderation operations, and cost controls. Run a production-readiness review; no production load test. |
| **25 — Growth, resilience, and scale-out** | Planned after Phase 24 | Use observed traffic and validated Phase 23 limits to prioritize regional architecture, read scaling, queue/fan-out separation, cache strategy, data growth/partitioning, and cost-efficient horizontal scaling. Validate changes in staging before controlled production rollout. |

## Phase 23 — workload and VU/connection plan

The counts below are **test targets**, not capacity claims. Each tier is manually dispatched and reviewed; a failed gate pauses progression.

| Component | Planned workload levels | Current position / gate |
|---|---|---|
| 23.1 Load-generator qualification | 25, 100, 250, 500, 1,000 HTTP VUs | Runner completed all profiles without host CPU/memory saturation. Confirm file-descriptor limit before going beyond 1,000. |
| 23.2/23.4 Read-only feed HTTP capacity | 25, 100, 250, 500, **750 diagnostic**, 1,000, then 1,250, 1,500, 2,000 VUs. Consider 2,500/3,000 only after 2,000 passes and generator limits are verified. 5,000/10,000 require a separately qualified distributed generator. | 250 and 500 pass. 1,000 fails p95; diagnose and rerun before any higher tier. |
| 23.5.1 Persistent Socket.IO connections | 100, 250, 500, 1,000, then 1,500/2,000 if the prior tier is stable; repeat 1,000 for a 30-minute soak if needed. | Prior Phase 22 testing demonstrated 1,000 stable connections, including a 30-minute hold. Revalidate the current topology if relevant runtime code changes. |
| 23.5.2 Room membership and fan-out | 100, 250, 500 room members; test 10, 25, 50, 100 concurrent senders with controlled message rates and fan-out sizes. | Not yet capacity-certified at these fan-out levels. Verify exactly-once delivery, no missing messages, persistence, and cross-replica delivery. |
| 23.5.3 Active chat senders | 10, 25, 50, 100, then 250 active senders, distinct from the larger connected-client population. | Test sender rates and message fan-out independently before mixing with HTTP. |
| 23.5.4 Mixed HTTP + realtime | Start with 100 HTTP VUs + 250 sockets + 10 active senders; then 250 HTTP VUs + 500 sockets + 25–50 senders; then 500 HTTP VUs + 1,000 sockets + 50–100 senders. Only raise HTTP levels after the feed p95 gate is resolved. | Not started. Keep HTTP VUs, connected sockets, active senders, and account count separate in reports. |
| 23.6 Infrastructure scaling | No independent VU target; replay the same measured workload before/after each justified change. Initial comparison should use the highest stable HTTP tier plus 1,000 sockets only after mixed-load qualification. | No scaling change justified yet. |
| 23.7 Failure and recovery | Controlled tests at 250/500 HTTP VUs with 500/1,000 sockets and 5–10% active senders; one failure injected at a time. | Not started. Test API replica loss, reconnect storms, and controlled dependency interruption in staging. |
| 23.8 Higher-scale architecture | Model 10k, 25k, 50k, 100k, and eventual 1M persistent connections; perform actual 5k/10k tests only with distributed generators and an explicit cost/safety plan. | Architecture/cost design only until measured prerequisites exist. Projections must be labelled as projections. |
| 23.9 Capacity closeout | Repeat the highest passing feed tier at least three times and perform a 30-minute soak; separately certify socket-only and mixed-workload limits. | Pending all earlier gates. Publish exact workload, fixture, topology, duration, limits, and known bottlenecks. |

### Required reporting distinctions

- **HTTP VUs:** executing k6 users; in the current feed test 25 accounts are reused.
- **Requests/sec:** actual completed HTTP request rate.
- **Persistent sockets:** connected Socket.IO clients, whether or not they send messages.
- **Active senders:** clients emitting messages/events at a defined rate.
- **Unique users:** real people/accounts; not represented by the current 25-account pool.

### Immediate next steps

1. Inspect the 1,000-VU run's existing `feed_diagnostics` logs and correlate their per-stage timings with PostgreSQL sessions/query statistics.
2. If those logs cannot isolate the delay, run the 750-VU sampled diagnostic profile with the temporary staging-only settings in the Phase 23.3 investigation document.
3. Identify the measured wait before making a focused staging-only optimization.
4. Repeat 1,000 VUs and require the p95/p99/error/check gates before testing 1,250 or higher.
5. Only after feed and socket components are independently characterized, begin mixed workloads and failure/recovery tests.
6. Complete Phase 23.9 certification before Phase 24 production operational acceptance.

## Guardrails

- No production load tests.
- No production database reset, `db push`, or `migrate dev`.
- No pool, replica, index, Redis, Worker, or Railway plan changes without measured evidence and a connection/cost budget.
- Keep the synthetic Phase 22 fixture until every dependent Phase 23 test is finished; clean it only with the staging-only fixture cleanup procedure.
- Preserve privacy/block semantics and authorization in every optimization.
- No claim of 1M concurrent-user capacity based on VU extrapolation or architecture modelling.
