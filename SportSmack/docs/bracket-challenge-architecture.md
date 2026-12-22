# March Madness Bracket Challenge

## Current implementation

The challenge is exposed at `/hubs/brackets` and linked from the Fantasy Football dashboard and sidebar.

- Season selection rolls forward automatically in October to the next calendar year's tournament.
- Tournament matchups, seeds, scores, status, dates, venue, team records, and broadcast details are fetched from the ESPN men's college basketball scoreboard endpoint.
- No historical/static team field is shipped with the frontend. In particular, the old 2024 `teams.json` field has been removed.
- Users can create a personal bracket (implemented as a private one-person league), create private friend leagues, and join with a league ID plus invite code.
- League membership is capped at 25 entries.
- Picks and the championship total tiebreaker are stored in the existing `BracketPick.bracketData` JSON string. The existing `BracketLeague` and `BracketPick` PostgreSQL models are reused; no new database, table, migration, or infrastructure is required for this MVP.
- A bracket can be saved as a draft and submitted once the feed exposes at least 63 fully resolved tournament matchups. Submission locks the entry, and the API rejects picks that do not belong to the selected matchup.
- Scoring is 10 / 20 / 40 / 80 / 160 / 320 points by round. The singleton background worker refreshes results every 15 minutes during March and April. Tied scores are ordered by distance from the actual championship combined score once the final is complete.

## Provider and automation

The current adapter uses ESPN's public scoreboard feed as a practical live-data source. It is not an NCAA-operated API and should not be described as a direct NCAA data integration. The feed is fetched dynamically for each season, cached briefly per process, and refreshed by the existing singleton worker during the tournament window. This means the app can roll forward each year without editing a hard-coded bracket.

The ESPN feed must be validated against the actual 2027 selection release before opening this to a production cohort. If ESPN changes its undocumented feed shape or does not publish all future-round matchups, add a provider adapter for an officially licensed NCAA data source before production launch. The UI intentionally shows a pre-tournament state instead of substituting stale teams.

## Security and lifecycle

- All endpoints require the existing signed-in user cookie.
- Private leagues require both league ID and invite code.
- Invite codes are only returned to the league owner in league detail/list responses.
- The admin result-sync endpoint checks the user's persisted role, not a client-supplied role claim.
- The bracket API does not allow users to edit another member's entry.
- Shared bracket leagues must transfer ownership to an existing participant before account deletion; a solo personal bracket is deleted with its owner because there is no other participant to transfer it to.

## Remaining before production

1. Validate the provider response and round mapping against the 2027 official bracket release and the full 63-game bracket.
2. Add route-level integration tests using a mocked provider and disposable PostgreSQL, including ownership transfer/account deletion.
3. Confirm the app's account deletion flow transfers ownership of a bracket league before deleting its owner.
4. Add a direct NCAA/officially licensed source adapter if the NCAA official feed is available under acceptable terms.
5. Deploy to staging and perform two-account create/join/pick/score tests before considering a production pilot.
