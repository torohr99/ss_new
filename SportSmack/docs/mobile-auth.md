# SportSmack native authentication

**Status:** Merged and deployed to staging on 2026-12-24 (Railway API deployment `dfb99fad-df87-4a62-868f-5189e1540610`, commit `408a9569a4a3c5af08dd436f81c45f587947d736`, status SUCCESS). Real-device and signed-in-account acceptance remain.

## Design

- Web authentication remains the existing HttpOnly `smack_auth` cookie and is not changed.
- Native sign-in uses `POST /api/mobile-auth/login` with the existing verified SportSmack account.
- The API returns a 10-minute JWT access token and a cryptographically random 32-byte refresh token.
- The native client stores only the refresh token in Expo SecureStore (iOS Keychain / Android Keystore-backed storage). The access token stays in process memory.
- Refresh tokens are stored server-side only as SHA-256 hashes. Every refresh rotates the token. All previously used hashes are retained for the 90-day session lifetime; replay revokes the entire device session family.
- A failed concurrent refresh is treated as possible replay. The native client uses a single-flight refresh promise so its own requests do not race.
- Access tokens expire after 10 minutes. API requests can remain authorized until that expiry after a device session is revoked; new refreshes fail immediately. Socket.IO checks that the session is active at handshake and disconnects the socket when the access token expires.
- Password reset and authenticated password change revoke all native refresh sessions. Deleting a user cascades their device sessions through the foreign key.
- Session listing and per-device revocation are available to authenticated users.
- Login, refresh, logout, and session-management responses are marked `Cache-Control: no-store`; auth endpoints are rate-limited.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/mobile-auth/login` | Verify account credentials and create a device session |
| POST | `/api/mobile-auth/refresh` | Rotate refresh token and issue a new access token |
| POST | `/api/mobile-auth/logout` | Revoke the supplied device session |
| GET | `/api/mobile-auth/sessions` | List active sessions for the authenticated account |
| DELETE | `/api/mobile-auth/sessions/:id` | Revoke one of the authenticated account's sessions |
| GET | `/api/auth/me` | Reuse the existing current-user endpoint with a mobile bearer access token |

## Staging implementation

- `MobileSession` PostgreSQL table with cascading user foreign key, token-hash uniqueness, expiry/revocation timestamps, and a GIN-indexed refresh-token reuse history.
- Bearer middleware accepts only signed tokens with `typ=mobile_access` and a session ID; web-cookie JWT behavior remains unchanged.
- Chat and Fantasy Socket.IO handlers accept `handshake.auth.accessToken`, require an active session, and disconnect at access-token expiry.
- Expo app uses `expo-secure-store ~58.0.4`, pinned to the staging API.
- Automated tests cover verified-account login, short access-token lifetime, refresh rotation, replay revocation, logout, and session list/revoke.
- CI run `51682177938` passed backend, frontend, and Worker checks; mobile CI run `51682177928` passed Expo compatibility, TypeScript, and iOS/Android bundle exports.
- Staging smoke run `51682177925` passed.
- Railway verifier `4d5b876d-8d0f-4cd1-a78a-971417f1a540` passed: `/health` returned 200 and empty native login returned the expected 400 validation response.
- Railway verifier `8bd5f241-1446-47f5-aa9d-56664b28e38a` passed: the existing game-save endpoint is mounted and returns 401 to anonymous requests.
- Mobile CI checks Expo dependency compatibility, TypeScript, and iOS/Android bundle exports.

## Acceptance still required

1. Confirm the additive `MobileSession` migration is applied in the staging database through the successful API pre-deploy migration step (completed on the deployment above).
2. Sign in with a disposable verified staging account on an iOS device/simulator and Android emulator/device.
3. Force-close/reopen the app; confirm refresh and `/api/auth/me` restore the session.
4. Verify a second device creates a distinct session; list and revoke it from the app/API.
5. Verify password reset, password change, and account deletion invalidate sessions.
6. Verify refresh-token replay revokes the session, while ordinary parallel API calls do not race the refresh operation.
7. Verify Game Hub and Fantasy socket handshake, reconnect after refresh, and logout disconnect behavior.
8. Confirm the web browser login/cookie flow remains unchanged.

No production deployment or production migration is authorized by this work.
