# SportSmack mobile app — shared-platform implementation plan

**Scope:** Mirror the current website's production features: identity/profile, friends, social posts/comments/reactions/media, followed teams, scores, schedules, sports news, Game Hubs/chat, fantasy football, bracket challenges, notifications, moderation, settings, and account lifecycle. **Exclude the new arcade/gameplay feature from the initial mobile app.**

**Tracking:** [Issue #213](https://github.com/torohr99/ss_new/issues/213)

## Existing backend capabilities to reuse

The website already has a Node/Express API, PostgreSQL/Prisma data model, Redis, Socket.IO with Redis adapter, and Cloudflare media Worker. It uses a signed JWT stored in the HttpOnly `smack_auth` cookie for web authentication. Socket.IO uses WebSocket-only transport and Redis adapter across API replicas.

Do not build a second backend, user store, permissions system, or fantasy/social business logic.

## Key mobile architecture decision: authentication

The existing web auth middleware reads `req.cookies.smack_auth`; the JWT itself is HttpOnly in the browser. A native app cannot assume browser cookie behavior or share browser cookies with its secure storage.

Before building broad screens, the Stage 0 spike must decide and prove a safe native session mechanism:
- Preferred: native app exchanges credentials for a short-lived, revocable device session/token with rotation/revocation, stored using iOS Keychain / Android Keystore-backed secure storage.
- Alternative only if validated: a cookie jar implementation that safely retains HttpOnly cookies and correctly supports Axios/fetch and Socket.IO in React Native.
- Never put a long-lived JWT or refresh credential in AsyncStorage, ordinary local storage, logs, deep links, or crash reports.
- Keep web cookie authentication unchanged.
- Add explicit mobile client identification, rate limits, CSRF/origin review, session listing/revocation, logout, and account-deletion behavior as required by the selected design.
- Do not implement a token endpoint until its threat model, token lifetime/rotation, revocation, and tests are agreed in code review.

## Stage 0 — Native-client proof

Create a minimal Expo/React Native TypeScript app in a separate `SportSmack/mobile` workspace and prove against staging:
1. Build and launch on iOS simulator/device and Android emulator/device.
2. Complete native sign-in and secure session persistence/refresh.
3. Fetch authenticated `/api/users/me` or equivalent and render current profile.
4. Perform one safe staging-only write with a disposable test account.
5. Connect to a Game Hub Socket.IO room, receive an event, disconnect/reconnect, and rejoin.
6. Upload a staging test image through the existing media Worker authorization flow.
7. Confirm logout/session revocation and account deletion behavior.
8. Confirm the web browser cookie flow is unchanged.

Exit with a documented auth decision, API gaps, shared TypeScript package candidates, platform build steps, and a web-to-mobile feature parity matrix.

## Stage 1 — Mobile foundation

- App shell, navigation, design tokens, accessibility and responsive layouts.
- Typed API client and shared request/response/domain contracts.
- Secure session lifecycle, deep links, offline/error states, upload retry and background/foreground behavior.
- iOS/Android build pipelines and staging environments.

## Stage 2 — Social and sports parity

- Sign-up, sign-in, profile, friends, settings and privacy.
- Social feed, posts, comments, likes, media and moderation/report flows.
- Followed teams, Live Scores, news, schedules, team pages and colors.
- Game Hubs, realtime chat, reconnect/history, moderation notices.
- Notification preferences and push notifications.

## Stage 3 — Fantasy and bracket parity

- Fantasy leagues, invitations, membership, drafts, rosters, transactions, scoring and standings.
- Bracket challenges and picks.
- Shared league owner-transfer rules and account deletion safeguards.

## Stage 4 — Beta and release

- Feature parity and end-to-end acceptance matrix.
- TestFlight and Google Play internal testing.
- Push notifications, deep links, accessibility, performance, crash diagnostics and privacy review.
- Store privacy disclosures, account deletion, support and rollback/release procedures.

## Non-goals for initial app

- Arcade/gameplay screens and game-engine porting.
- A second backend or duplicate business logic.
- A WebView-only wrapper.
- Advertising or behavioral tracking by default.
- Production rollout before staging auth, realtime, media, privacy and lifecycle acceptance.
