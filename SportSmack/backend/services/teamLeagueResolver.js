const COLLEGE_LEAGUE_KEYS = ['ncaam', 'ncaaw', 'ncaaf', 'ncaab'];

function getCandidateLeagueKeys(sport, leagueMap) {
  const sportKey = String(sport || '').trim().toLowerCase();
  if (!sportKey) return [];

  if (sportKey === 'college') {
    return COLLEGE_LEAGUE_KEYS.filter(key => Boolean(leagueMap[key]));
  }

  // The team catalog stores the human-readable label for this competition.
  if (sportKey === 'premier league') {
    return leagueMap['premier-league'] ? ['premier-league'] : [];
  }

  if (leagueMap[sportKey]) {
    return [sportKey];
  }

  return Object.keys(leagueMap).filter(
    key => leagueMap[key]?.sport === sportKey
  );
}

module.exports = { getCandidateLeagueKeys };
