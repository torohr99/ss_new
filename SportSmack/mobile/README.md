# SportSmack Mobile

Expo + React Native + TypeScript foundation for iOS and Android.

## Current implementation

- Branded native app shell with bottom navigation for Home, Sports, Social, Fantasy, and Profile.
- Home screen checks the staging API health endpoint.
- Feature sections establish the initial information architecture for the existing SportSmack product.
- API base URL is hard-pinned to staging; production cannot be selected in this build.
- No authentication tokens, user data, or secrets are stored.
- No advertising or behavioral tracking SDKs.

The feature sections are navigation/UI scaffolding, not connected feature parity yet. Live account data and writes are gated on the secure native authentication decision.

## Initial app scope

The app will cover the existing website: identity/profile, friends, social posts/comments/reactions/media, followed teams, scores, schedules, sports news, Game Hubs/chat, fantasy football, bracket challenges, notifications, moderation, settings, and account lifecycle.

The new arcade/gameplay feature is excluded from the initial app. This does not change the separate Phase 28 work on account-backed saves for existing game progress on the web product.

## Requirements and local run

Node.js 22.13+ and npm. Expo SDK 58 is the selected stable baseline; SDK 59 is not used in this first implementation.

```powershell
Set-Location C:\Users\tor99\ss_new\SportSmack\mobile
npm install
npx expo start
```

Never put secrets in `EXPO_PUBLIC_*` variables; they are embedded in the client bundle.

## Next engineering gate — secure native authentication

The website uses an HttpOnly `smack_auth` cookie. A native app must not assume browser cookie behavior or share browser cookies with secure storage.

Before building authenticated screens:
1. Prove a revocable native session with short-lived access and rotating/revocable refresh credentials stored in iOS Keychain / Android Keystore-backed storage; alternatively validate a secure HttpOnly cookie jar for all HTTP and Socket.IO use.
2. Keep web cookie authentication unchanged.
3. Define session listing/revocation, logout, rate limits, origin/CSRF policy, and account-deletion behavior.
4. Add tests for expiry, refresh rotation/reuse, revocation, and device loss.
5. Never put long-lived credentials in AsyncStorage, ordinary local storage, logs, deep links, or crash reports.

Do not add a token endpoint until the threat model and implementation tests are reviewed. No production auth changes are included.
