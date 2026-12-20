const MAX_LEAGUE_TEAMS = 10;
const PLAYOFF_PERCENT = 0.6;

function isLeagueAtCapacity(teamCount) {
  return Number(teamCount) >= MAX_LEAGUE_TEAMS;
}

function getPlayoffQualifierCount(teamCount) {
  const count = Number(teamCount);
  if (!Number.isInteger(count) || count < 6 || count > MAX_LEAGUE_TEAMS) return 0;
  return Math.min(count, Math.round(count * PLAYOFF_PERCENT));
}

function nextPowerOfTwo(value) {
  return 2 ** Math.ceil(Math.log2(value));
}

function buildOpeningRound(seeds) {
  const sorted = [...seeds].sort((a, b) => a.seed - b.seed);
  const bracketSize = nextPowerOfTwo(sorted.length);
  const byeCount = bracketSize - sorted.length;
  const games = [];
  for (let seed = byeCount + 1; seed <= Math.floor(bracketSize / 2); seed++) {
    const home = sorted.find(team => team.seed === seed);
    const away = sorted.find(team => team.seed === bracketSize + 1 - seed);
    if (home && away) games.push({ homeTeamId: home.teamId, awayTeamId: away.teamId, homeSeed: home.seed, awaySeed: away.seed });
  }
  return { byeSeeds: sorted.filter(team => team.seed <= byeCount), games, bracketSize, byeCount };
}

function buildNextRound(advancingTeams) {
  const sorted = [...advancingTeams].sort((a, b) => a.seed - b.seed);
  const games = [];
  for (let i = 0; i < Math.floor(sorted.length / 2); i++) {
    const home = sorted[i];
    const away = sorted[sorted.length - 1 - i];
    games.push({ homeTeamId: home.teamId, awayTeamId: away.teamId, homeSeed: home.seed, awaySeed: away.seed });
  }
  return games;
}

function winnerOf(matchup) {
  const homeScore = Number(matchup.homeScore || 0);
  const awayScore = Number(matchup.awayScore || 0);
  if (homeScore === awayScore) {
    const homeSeed = Number(matchup.homeSeed || Number.MAX_SAFE_INTEGER);
    const awaySeed = Number(matchup.awaySeed || Number.MAX_SAFE_INTEGER);
    return homeSeed <= awaySeed
      ? { teamId: matchup.homeTeamId, seed: homeSeed }
      : { teamId: matchup.awayTeamId, seed: awaySeed };
  }
  return homeScore > awayScore
    ? { teamId: matchup.homeTeamId, seed: matchup.homeSeed }
    : { teamId: matchup.awayTeamId, seed: matchup.awaySeed };
}

module.exports = {
  MAX_LEAGUE_TEAMS, PLAYOFF_PERCENT, isLeagueAtCapacity, getPlayoffQualifierCount,
  nextPowerOfTwo, buildOpeningRound, buildNextRound, winnerOf
};
