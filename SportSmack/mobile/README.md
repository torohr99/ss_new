# SportSmack Mobile

Initial Expo + React Native + TypeScript app shell for iOS and Android.

## Scope

The initial app targets the existing website's social, sports, fantasy, bracket, profile, media, notification, moderation, and Game Hub features. The new arcade/gameplay feature is intentionally excluded.

## Current state

- Native app shell and brand styling.
- Staging API health connectivity check.
- Staging API is the default; production must never be selected accidentally.
- No authentication tokens, user data, or secrets are stored by this shell.
- No advertising or behavioral tracking SDKs.

This is a foundation build, not feature parity or a store-ready app.

## Requirements

Node.js 22.13+ and npm. Expo SDK 58 is the stable baseline selected for this initial scaffold; SDK 59 is currently beta and is not used for this first implementation.

## Run locally

```powershell
Set-Location C:\Users\tor99\ss_new\SportSmack\mobile
npm install
npx expo start
```

The default API is the staging API. To explicitly set it for a local session:

```powershell
$env:EXPO_PUBLIC_API_URL = "https://sportsmack-api-staging-production.up.railway.app"
npx expo start
```

Do not place secrets in `EXPO_PUBLIC_*` variables; they are embedded in the client bundle.

## Next engineering gate

The current web API uses an HttpOnly `smack_auth` cookie. Native session handling must be designed and tested before login is implemented. Do not store a long-lived JWT or refresh token in AsyncStorage. Evaluate a revocable native session with secure device storage or a correctly supported HttpOnly cookie jar; keep browser authentication unchanged.
