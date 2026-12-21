# Phase 25 staging capacity envelope and recovery evidence — 2026-12-20

## Scope

This is a conservative staging evidence statement, not a production capacity guarantee. Production remains NO-GO. All load tests and the controlled restart described here were performed against the SportSmack staging API and frontend only.

## Workloads actually demonstrated

| Test | Observed result | What it demonstrates |
|---|---|---|
| 250-VU feed-only soak, 60-minute hold, 25 existing test accounts | 456,729 requests; 115.30 req/s; p95 74.06 ms; p99 100.60 ms; zero HTTP failures/check failures | Sustained read-heavy feed traffic under the tested staging configuration |
| Mixed Phase 25 run | 250 feed VUs: 94,007 requests, 97.83 req/s, p95 49.44 ms, p99 62.29 ms, zero HTTP failures | Feed behavior during the mixed test window |
| Passive authenticated sockets | 250/250 connected; 600-second hold; zero connection errors, reconnect attempts, recovered disconnects, or unexpected disconnects | Stable passive socket connections under the tested configuration |
| Active Game Hub | 10 room sockets distributed across two API replicas; all 10 marked messages delivered exactly once to all 10 sockets and confirmed in persisted history | Cross-replica room fanout and persistence at this small active-chat scale |
| Matched diagnostics A/B | 250-VU feed-only runs with sampling disabled and 1-in-500; throughput and latency differed only slightly, with zero HTTP failures | The tested diagnostic sampling setting did not materially affect this workload |
| Controlled API service restart | Staging health stayed healthy; both clients reconnected; both rejoined the room; original persisted message remained visible | Service-wide restart recovery, client reconnection, and persisted chat history |

The 60-minute soak's sampled Railway peaks were approximately 0.98 and 0.46 CPU cores across the two API replicas, 153 and 161 MiB API memory, 0.24 CPU cores PostgreSQL, 0.0036 CPU cores Redis, and 0.0067 CPU cores Worker. These are sampled peaks, not continuous maxima.

## Conservative operating envelope

- Keep the initial production pilot capped at the already approved 25-person audience.
- Treat 250 VUs as a validated staging feed-only test point, not as 250 concurrent users, 250 full-featured sessions, or a production user limit.
- Treat 250 passive sockets as a separate demonstrated socket test point; do not assume every socket is simultaneously producing feed, chat, fantasy, media, or other write traffic.
- Active Game Hub evidence is limited to 10 room sockets and the tested message rate. Do not extrapolate it to hundreds of simultaneous active chat senders.
- No test here establishes a maximum capacity, autoscaling ceiling, all-feature concurrency, or thousands/millions of simultaneous users.
- The full service restart is not a single-replica failover test. Railway's supported restart action restarts the service deployment; it does not target one API replica.

## Suggested operator thresholds

These are conservative operational guardrails for the pilot, not thresholds proven by a capacity-boundary test and not a claim that alert rules have already been configured.

**Warn and investigate** if any of the following persist for five minutes:
- API p95 latency above 1 second or p99 above 2.5 seconds.
- HTTP 5xx/error rate above 0.5%.
- Either API replica CPU above 75% of one core, or API memory above 75% of its configured limit.
- PostgreSQL connection usage above 70% of its configured maximum, sustained database CPU above 70%, or repeated pool-acquisition errors.
- Unexpected socket disconnect/reconnect activity, repeated Game Hub delivery failures, or a growing media-deletion retry backlog.

**Stop the load/pilot expansion and investigate** if any of the following occur:
- Staging/production health checks fail for more than 60 seconds, or repeated API 5xx responses occur.
- p95 exceeds 2 seconds, p99 exceeds 5 seconds, or HTTP failure rate exceeds 1% over the observation window.
- API CPU exceeds 90% of one core for five minutes, memory exceeds 85% of its configured limit, or database connection/pool exhaustion occurs.
- Clients cannot reconnect/rejoin or persisted chat history is missing.
- Media deletion jobs repeatedly fail or the retry backlog grows without recovery.

When stopping, stop new onboarding/load generation first; preserve logs/metrics, avoid destructive cleanup, and follow the incident/rollback runbook. Do not raise the pilot cap until a new representative mixed-workload test supports it.

## Remaining Phase 25 work

The measured staging workload, 60-minute soak, matched diagnostics comparison, and controlled service-restart recovery are complete. Remaining closeout is to put the thresholds into the operator monitoring/incident runbook, confirm alert delivery and escalation, and obtain final operator sign-off. The 250-VU feed-only and 250 passive-socket results must remain explicitly scoped as above.


## Pilot monitoring coverage and operator procedure — 2026-12-20

The operator confirmed that UptimeRobot's free plan does not include slow-response alerts. A separate UptimeRobot monitor has been added for the staging API status endpoint. Keep the free UptimeRobot monitors for API/health availability and notification delivery; do not describe slow-response alerting as configured.

There is no automatic alert coverage for Railway API CPU/memory, PostgreSQL saturation/connections, Redis, Worker utilization, or media-deletion backlog. Railway's current plan does not expose native monitors, and no metrics-export pipeline is configured. For the initial 25-person pilot, use the existing Railway dashboard panels as a manual operator check: review API replica CPU/memory, API p95/error rate, PostgreSQL CPU/connections, Redis, Worker, and media-deletion retry/backlog signals before opening the pilot and at least every 15 minutes during an actively staffed pilot window. Review immediately after any UptimeRobot alert or user-reported degradation. This is a manual compensating control, not real-time alerting; record any missed check or unavailable metric as an incident.

Warn/stop thresholds above remain operational guardrails. Do not increase the 25-person cap based on this manual monitoring arrangement alone. Confirm UptimeRobot notification delivery and the primary operator's response/escalation path before pilot GO.


## Operator confirmation — 2026-12-21

The operator confirms the separate staging `/api/status` UptimeRobot monitor is currently Up, an alert contact is assigned, and notifications arrive as expected. UptimeRobot Free does not provide slow-response alerts; no slow-response alert is configured. The operator has therefore accepted endpoint availability notifications plus the documented 15-minute manual Railway dashboard review as the free-tier monitoring arrangement. The operator must still own and staff the review/escalation procedure during pilot hours; this is not equivalent to automatic infrastructure saturation alerting.
