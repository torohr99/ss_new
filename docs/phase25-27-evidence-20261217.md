# Phase 25–27 evidence update — 2026-12-17

## Phase 25
[Run 50181212374](https://github.com/torohr99/ss_new/actions/runs/50181212374), staging SHA 6b1e3fd6: both jobs succeeded. Downloaded and inspected both artifacts. HTTP: 91,421 requests, 0 failed, 228,540 checks passed, p95 104.81 ms. Socket: 250 successful and active at end of 600 s hold, 0 unexpected disconnects, p95 connect 482 ms; replica distribution 132/118. Passive sockets are not active chat capacity.
 
Runner sampled peaks: HTTP host CPU 20.35%, k6 RSS 217.5 MB, 258 open FDs; socket host CPU 14.07%, Node RSS 105.7 MB, 271 FDs. Both runners reported 65,536 FD limit and 4 processors. Samples do not establish full generator qualification.
 
Railway staging, 23:10–23:35 UTC, 60 s service samples: API peak 0.755 cores / 331.2 MiB; Postgres 0.213 / 124.2 MiB; Redis 0.00335 / 13.0 MiB; worker 0.0257 / 164.5 MiB. Service-level peaks need not be simultaneous. No production capacity inference.

## Phase 26
Operator supplied staging catalog FK output. User references include restrictive links from posts, comments, likes, friendships, notifications, teams, league ownership and picks; blocks and chat discipline cascade, invitation creator and report resolver references set null. Catalog output was truncated mid-row; retain full export before treating it as complete. The two approved disposable accounts each have 0 posts, 0 comments, 3 game messages, 0 owned fantasy leagues and 0 owned bracket leagues. Other dependent counts and indirect references remain unverified. No deletion performed.

Preserve shared leagues; transfer ownership to an existing member before owner deletion. Do not delete shared leagues. Verify backup and restore, complete transactional cleanup and media retry tests before any staging deletion. No production changes authorized.

## Phase 27
Cross-user chat, moderation removal and card behavior operator accepted; resolved-report history and filters operator accepted. Remaining: pagination and report-type acceptance, privacy/terms and deletion disclosures, monetization review, full staging acceptance and launch decision. Production remains NO-GO.
