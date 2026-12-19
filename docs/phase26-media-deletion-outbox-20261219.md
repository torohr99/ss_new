# Phase 26 media deletion outbox — 2026-12-19

## Scope and safety
Staging-first implementation. No user account or R2 object is deleted by the code change itself. Production is not included. The media cleanup path uses the existing Cloudflare Worker endpoint and existing media signing configuration; no new provider, bucket, credential, or spend is introduced.

## Implementation
- Account deletion captures the deleting user's profile image and images attached to their authored posts before deleting those rows.
- Only URLs whose origin exactly matches the configured `MEDIA_WORKER_URL`, with no query/fragment, and whose key matches `<userId>/<uuid>.(jpg|png|webp)` are eligible. Third-party image URLs and another account's keys are ignored.
- Eligible keys are inserted into `MediaDeletionJob` within the same PostgreSQL transaction as account deletion. The outbox deliberately has no foreign key to User so the job survives account removal.
- The single authoritative Railway background worker polls the outbox every 60 seconds, claims jobs with a two-minute lease, and signs a short-lived per-object delete authorization.
- The Worker removes the R2 object and invalidates its avatar/thumbnail/post cache variants. Successful jobs are deleted from the outbox so completed owner IDs and object keys are not retained.
- Failures are retried with bounded exponential backoff, capped at 24 hours. Logs expose counts and bounded error categories only, not object keys, signed tokens, or account details.

## Tests added
- Strict owner namespace and Worker-origin URL extraction.
- Reject third-party origins, query strings, fragments, invalid extensions, and mismatched account IDs.
- Signed delete token contents and owner/key binding.
- Exponential retry schedule and maximum delay.
- Successful Worker deletion removes the completed job.
- HTTP 503 keeps the job and schedules a retry with a safe error code.
- CI's existing PostgreSQL migration stage applies the additive outbox migration and generates Prisma Client.

## Deployment gate
PR #168 is open against `staging`. After CI passes and it is merged, the new additive migration must be applied to the staging database before account deletion is used again. The staging API/Worker deploy must then reach SUCCESS. The existing account-deletion transaction will roll back if the outbox table is not present; do not attempt another deletion before the migration is confirmed applied.

## Operator acceptance still required
1. On staging, upload a disposable profile image and disposable post image to an approved disposable account.
2. Confirm the exact account owns the objects by checking only its image URLs/keys in the application UI or approved staging records; do not share signed URLs.
3. Initiate deletion with the normal password/username confirmation and transfer any owned league as required.
4. Verify the account cannot authenticate, shared league ownership is preserved/transferred, and both owned media objects disappear from the Worker origin after the background queue runs.
5. If a media object remains, report the deletion time and whether it remains visible; do not manually delete unrelated R2 objects.

No production migration, deletion, or media operation is authorized by this record.
