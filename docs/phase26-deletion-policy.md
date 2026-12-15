# Phase 26 account-deletion policy and staging audit

**Status:** Policy partially confirmed; implementation deliberately blocked pending the staging FK inventory and shared-fantasy ownership decision.

## Confirmed by operator

When an account is deleted:
- Permanently delete every post authored by that account.
- Permanently delete every comment authored by that account.
- Permanently delete every Game Hub/chatroom message authored by that account.
- Remove content-linked records (for example, likes on deleted posts and moderation strike rows tied to deleted Game Hub messages) in a referentially safe way.
- Never delete another user's content or shared records merely because the account being deleted participated in them.

The content deletion policy is distinct from the retention of security/moderation audit records. Any retained report record must not retain unnecessary personal data and must remain referentially valid.

## Remaining policy decision: shared fantasy ownership

The Prisma schema shows user-owned fantasy leagues and teams participate in shared league data: matchups, draft picks, trades, transactions, waiver claims, rosters, and weekly scores. Deleting an owner or team member without a defined policy could damage other participants' active or historical league records.

**Safe proposed default:** Do not delete shared league records. Require an account that owns a fantasy league to transfer ownership to an existing league member before account deletion can proceed. Preserve the deleting user's historical team/transaction records only if they can be safely detached or pseudonymized without retaining identifying information; otherwise block deletion until the league season/ownership state is resolved. This must be implemented explicitly, not by blind cascade.

Bracket leagues also have an owner reference and require an explicit transfer-or-block rule.

## Phase 26.1 — Actual PostgreSQL FK inventory

The Prisma schema is not a substitute for the deployed database's actual FK catalog. The accompanying `phase26-staging-fk-audit.sql` script is read-only and:
- Lists direct foreign keys referencing `public."User"`, including actual ON DELETE actions.
- Lists the full public-schema foreign-key graph.
- Resolves and reports only the IDs of the approved disposable staging accounts `thor` and `trtest1`.
- Counts their direct dependent rows and selected authored/shared records.
- Does not list unrelated users, read content bodies, or modify database state.

Run it only against staging after the PR merges. Save the complete output as the Phase 26.1 evidence artifact. Do not run it against production.

## Phase 26.2 — Data-retention semantics

The authored-content deletion rule above is confirmed. The following still require implementation and verification:
- Delete all posts, comments, and Game Hub messages authored by the target.
- Delete associated likes on posts that will be deleted, and likes made by the target on surviving posts.
- Delete GameChatStrike rows for the target's messages before deleting those messages; remove that user's GameChatDiscipline rows.
- Preserve reports needed for moderation audit, while removing or anonymizing reporter/resolver references according to the final privacy policy.
- Preserve shared fantasy and bracket records belonging to other participants.
- Revoke the target's invitations and remove personal credentials/tokens.
- Delete profile and post media only after proving the object keys belong to the target and no remaining row references them.

## Phase 26.3–26.8 — Required implementation gates

1. Use the actual staging FK graph and row-count output to write a reviewed dependency plan.
2. Resolve shared fantasy and bracket ownership before implementing destructive operations.
3. Implement database cleanup in a transaction, with explicit order and idempotent retry behavior.
4. Implement a durable media-deletion outbox or equivalent retry mechanism. Do not rely on best-effort network deletion after a database commit.
5. Add a user-facing Account Settings flow with explicit irreversible warning and password re-authentication.
6. Add disposable-PostgreSQL integration tests and mocked media-worker tests for rollback, idempotency, FK safety, shared-record preservation, and media retry.
7. Verify staging backup/recovery and exact pre-state before testing `thor`, then `trtest1`, one at a time. No other account may be used.
8. Do not run either deletion test until the code, tests, and backup/recovery checks pass.

## Operational restrictions

- Staging only; no production changes, deletions, migrations, or load tests.
- Do not access or change Railway variables.
- Do not delete real accounts or create new accounts.
- Do not treat a successful HTTP response as proof of media erasure; verify database and object cleanup independently.
