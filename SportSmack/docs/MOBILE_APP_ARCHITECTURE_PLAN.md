# SportSmack Mobile App — Architecture and Feature-Parity Plan

**Status:** Planning opened 2026-12-24  
**Tracking:** [Issue #213](https://github.com/torohr99/ss_new/issues/213)

## Product goal

Deliver a first-party iOS and Android SportSmack app with the same account, content, leagues, chat, and game progress as the website. The web and mobile clients must use one authoritative backend and one set of business rules.

## Recommended technical direction

Run a short proof-of-concept using **Expo + React Native + TypeScript**. This is a recommendation to validate, not a decision to port the website wholesale. A WebView-only wrapper is not the target.

- Keep the existing Node API, PostgreSQL, Redis, Worker, Socket.IO, and media pipeline as the system of record.
- Build mobile screens as a separate React Native client.
- Extract/share pure TypeScript API clients, request/response schemas, domain types, validation, feature rules, and Socket.IO event contracts where doing so does not couple the app to Next.js UI code.
- Preserve the current web app as a first-class client.
- Use platform secure storage for refresh/session credentials; never put long-lived secrets in ordinary app storage.
- Support push notifications, universal/app links, upload retries, background/foreground transitions, and realtime reconnection.
- Do not create a second user database or duplicate authorization/business logic.

## Stage 0 — Architecture spike

Before broad implementation, prove these end-to-end against staging:
1. Sign in and safely persist/refresh the session using the backend's supported auth model.
2. Make an authenticated API read and write.
3. Connect to a Socket.IO Game Hub, receive an event, reconnect, and rejoin the correct room.
4. Upload a test image through the existing media authorization flow.
5. Open a deep link to a team, post, game, and league.
6. Confirm account deletion and shared-league ownership rules remain backend-enforced.

The first deliverable is a decision record: Expo/React Native viability, auth adaptation required, API gaps, shared-package candidates, and a mobile feature-parity matrix.

## Stage 1 — Mobile foundation

- App shell, navigation, theme/design tokens, accessibility foundations.
- Typed API client, auth/session lifecycle, secure storage, error and offline states.
- Deep links, app configuration, environment separation, build/signing, CI.
- Staging builds for iOS and Android.

## Stage 2 — Core community and sports parity

- Registration, sign-in, profile, friends, account settings.
- Social feed, posts, comments, reactions, image/video uploads.
- Followed teams, Live Scores, news, schedules, team colors and team pages.
- Game Hubs, realtime chat, moderation notices, report/block flows.
- Notifications and notification preferences.

## Stage 3 — Fantasy and bracket parity

- League discovery, creation, invitations, membership and permissions.
- Rosters, drafts, transactions, scoring and standings.
- Bracket challenges and picks.
- Shared-league owner transfer and account-deletion parity.

## Stage 4 — Games parity

- Mobile-first touch controls; do not assume desktop drag/hover patterns translate.
- Persistent game progress and resume across sessions/devices.
- Reconnect and idempotent save behavior.
- Performance, accessibility, haptics and orientation testing as appropriate.

## Stage 5 — Beta and release

- Feature parity and end-to-end acceptance matrix.
- TestFlight and Google Play internal testing.
- Crash diagnostics and performance monitoring with a privacy review; no advertising/behavioral tracking by default.
- Store privacy disclosures, age/content ratings, account deletion, support and release/rollback procedures.

## Mobile non-goals for the first spike

- Rewriting or replacing the backend.
- A second data store for core product state.
- A WebView wrapper marketed as a native app.
- Releasing before auth, privacy, account deletion, realtime, and data ownership tests pass.
