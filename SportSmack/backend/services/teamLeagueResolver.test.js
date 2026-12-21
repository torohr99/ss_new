const test = require('node:test');
const assert = require('node:assert/strict');
const { getCandidateLeagueKeys } = require('./teamLeagueResolver');

const leagueMap = {
  nfl: { sport: 'football', league: 'nfl' },
  nba: { sport: 'basketball', league: 'nba' },
  ncaam: { sport: 'basketball', league: 'mens-college-basketball' },
  ncaaw: { sport: 'basketball', league: 'womens-college-basketball' },
  ncaaf: { sport: 'football', league: 'college-football' },
  ncaab: { sport: 'baseball', league: 'college-baseball' },
  'premier-league': { sport: 'soccer', league: 'eng.1' }
};

test('uses exact league mapping for pro teams', () => {
  assert.deepEqual(getCandidateLeagueKeys('NBA', leagueMap), ['nba']);
  assert.deepEqual(getCandidateLeagueKeys('NFL', leagueMap), ['nfl']);
});

test('tries all supported college competitions for generic college teams', () => {
  assert.deepEqual(
    getCandidateLeagueKeys('College', leagueMap),
    ['ncaam', 'ncaaw', 'ncaaf', 'ncaab']
  );
});

test('resolves the human-readable Premier League catalog label', () => {
  assert.deepEqual(
    getCandidateLeagueKeys('Premier League', leagueMap),
    ['premier-league']
  );
});

test('returns all compatible leagues for a generic sport without guessing a match', () => {
  assert.deepEqual(
    getCandidateLeagueKeys('football', leagueMap),
    ['nfl', 'ncaaf']
  );
  assert.deepEqual(getCandidateLeagueKeys('', leagueMap), []);
});
