# SportSmack native authentication

**Status:** Implemented on the staging branch; deployment and real-device acceptance remain.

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
- Mobile CI checks Expo dependency compatibility, TypeScript, and iOS/Android bundle exports.

## Acceptance still required

1. Merge to staging and confirm the additive migration applies through the normal staging deploy.
2. Sign in with a disposable verified staging account on an iOS device/simulator and Android emulator/device.
3. Force-close/reopen the app; confirm refresh and `/api/auth/me` restore the session.
4. Verify a second device creates a distinct session; list and revoke it from the app/API.
5. Verify password reset, password change, and account deletion invalidate sessions.
6. Verify refresh-token replay revokes the session, while ordinary parallel API calls do not race the refresh operation.
7. Verify Game Hub and Fantasy socket handshake, reconnect after refresh, and logout disconnect behavior.
8. Confirm the web browser login/cookie flow remains unchanged.

No production deployment or production migration is authorized by this work.
