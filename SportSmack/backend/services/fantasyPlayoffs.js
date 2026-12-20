const prisma = require('../lib/prisma');
const cache = require('./cache');
const fantasyStats = require('./fantasyStats');
const { getFantasyWeekLockTime } = require('./fantasySchedule');

const MAX_LEAGUE_TEAMS = 10;
const PLAYOFF_PERCENT = 0.6;
const REGULAR_SEASON_LAST_WEEK = 15;
const PLAYOFF_FIRST_WEEK = 16;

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

async function calculateRegularSeasonStandings(leagueId) {
  const [teams, matchups, weeklyScores] = await Promise.all([
    prisma.fantasyTeam.findMany({ where: { leagueId }, select: { id: true, name: true } }),
    prisma.fantasyMatchup.findMany({
      where: { leagueId, isPlayoff: false, weekNumber: { lte: REGULAR_SEASON_LAST_WEEK }, status: 'FINAL' },
      select: { homeTeamId: true, awayTeamId: true, homeScore: true, awayScore: true }
    }),
    prisma.fantasyWeeklyScore.findMany({
      where: { team: { leagueId }, weekNumber: { lte: REGULAR_SEASON_LAST_WEEK } },
      select: { teamId: true, points: true }
    })
  ]);

  const table = new Map(teams.map(team => [team.id, {
    teamId: team.id, teamName: team.name, wins: 0, losses: 0, ties: 0, totalPoints: 0
  }]));
  for (const score of weeklyScores) {
    const row = table.get(score.teamId);
    if (row) row.totalPoints += Number(score.points || 0);
  }
  for (const matchup of matchups) {
    const home = table.get(matchup.homeTeamId);
    const away = table.get(matchup.awayTeamId);
    if (!home || !away) continue;
    const hs = Number(matchup.homeScore || 0);
    const as = Number(matchup.awayScore || 0);
    if (hs > as) { home.wins++; away.losses++; }
    else if (hs < as) { away.wins++; home.losses++; }
    else { home.ties++; away.ties++; }
  }
  return [...table.values()].sort((a, b) =>
    b.wins - a.wins || b.ties - a.ties || b.totalPoints - a.totalPoints || a.teamId - b.teamId
  );
}

async function createPlayoffSeedsIfReady(leagueId, season) {
  const existing = await prisma.fantasyPlayoffSeed.count({ where: { leagueId } });
  if (existing) return true;

  // Never create a playoff bracket after Week 16 has started; this avoids
  // retroactively changing an in-progress season when the feature is deployed.
  const week16Lock = await getFantasyWeekLockTime(season, PLAYOFF_FIRST_WEEK);
  if (!week16Lock || Date.now() >= week16Lock) return false;
  if (!(await fantasyStats.isWeekComplete(season, REGULAR_SEASON_LAST_WEEK))) return false;

  const week15 = await prisma.fantasyMatchup.findMany({
    where: { leagueId, isPlayoff: false, weekNumber: REGULAR_SEASON_LAST_WEEK },
    select: { status: true }
  });
  if (!week15.length || week15.some(matchup => matchup.status !== 'FINAL')) return false;

  // Existing Week 16 regular-season fixtures belong to a legacy/in-progress
  // season and must not be overwritten.
  const legacyWeek16 = await prisma.fantasyMatchup.count({
    where: { leagueId, weekNumber: PLAYOFF_FIRST_WEEK, isPlayoff: false }
  });
  if (legacyWeek16) return false;

  const standings = await calculateRegularSeasonStandings(leagueId);
  const qualifierCount = getPlayoffQualifierCount(standings.length);
  if (!qualifierCount) return false;

  await prisma.$transaction(async tx => {
    await tx.fantasyPlayoffSeed.createMany({
      data: standings.slice(0, qualifierCount).map((team, index) => ({
        leagueId, teamId: team.teamId, seed: index + 1
      }))
    });
  });
  return true;
}

async function advanceFantasyPlayoffs(leagueId, season) {
  const lock = await cache.acquireLock(`fantasy:playoffs:${leagueId}`, 30);
  if (!lock) return;
  try {
    const league = await prisma.fantasyLeague.findUnique({
      where: { id: leagueId }, select: { id: true, season: true, status: true }
    });
    if (!league || league.status !== 'SEASON' || Number(league.season) !== Number(season)) return;

    await createPlayoffSeedsIfReady(leagueId, season);
    const seeds = await prisma.fantasyPlayoffSeed.findMany({
      where: { leagueId },
      orderBy: { seed: 'asc' },
      select: { teamId: true, seed: true }
    });
    if (seeds.length < 4) return;

    const opening = buildOpeningRound(seeds);
    const roundCount = Math.log2(opening.bracketSize);

    for (let round = 1; round <= roundCount; round++) {
      const weekNumber = REGULAR_SEASON_LAST_WEEK + round;
      const games = await prisma.fantasyMatchup.findMany({
        where: { leagueId, isPlayoff: true, playoffRound: round },
        orderBy: { id: 'asc' }
      });

      if (!games.length) {
        let advancing;
        if (round === 1) {
          advancing = [...opening.byeSeeds];
          const roundOneGames = opening.games;
          if (!roundOneGames.length) return;
          await prisma.fantasyMatchup.createMany({
            data: roundOneGames.map(game => ({
              leagueId, weekNumber, isPlayoff: true, playoffRound: round,
              ...game, status: 'UPCOMING'
            }))
          });
          return;
        }

        const previousGames = await prisma.fantasyMatchup.findMany({
          where: { leagueId, isPlayoff: true, playoffRound: round - 1 },
          orderBy: { id: 'asc' }
        });
        if (!previousGames.length || previousGames.some(game => game.status !== 'FINAL')) return;

        if (round === 2) advancing = [...opening.byeSeeds];
        else advancing = [];
        advancing.push(...previousGames.map(winnerOf));
        const nextGames = buildNextRound(advancing);
        if (!nextGames.length) return;
        await prisma.fantasyMatchup.createMany({
          data: nextGames.map(game => ({
            leagueId, weekNumber, isPlayoff: true, playoffRound: round,
            ...game, status: 'UPCOMING'
          }))
        });
        return;
      }

      if (games.some(game => game.status !== 'FINAL')) return;
      if (round === roundCount) {
        await prisma.fantasyLeague.update({
          where: { id: leagueId }, data: { status: 'FINISHED' }
        });
        return;
      }
    }
  } finally {
    await cache.releaseLock(lock);
  }
}

module.exports = {
  MAX_LEAGUE_TEAMS,
  PLAYOFF_PERCENT,
  REGULAR_SEASON_LAST_WEEK,
  getPlayoffQualifierCount,
  nextPowerOfTwo,
  buildOpeningRound,
  buildNextRound,
  winnerOf,
  calculateRegularSeasonStandings,
  advanceFantasyPlayoffs
};
