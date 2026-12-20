const prisma = require('../lib/prisma');
const cache = require('./cache');
const fantasyStats = require('./fantasyStats');
const { getFantasyWeekLockTime } = require('./fantasySchedule');

const {
  MAX_LEAGUE_TEAMS,
  PLAYOFF_PERCENT,
  getPlayoffQualifierCount,
  nextPowerOfTwo,
  buildOpeningRound,
  buildNextRound,
  winnerOf
} = require('./fantasyPlayoffBracket');

const REGULAR_SEASON_LAST_WEEK = 15;
const PLAYOFF_FIRST_WEEK = 16;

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
  const regularSeasonComplete = await cache.getOrSetJson(
    `fantasy:nfl:week-complete:${season}:${REGULAR_SEASON_LAST_WEEK}`,
    60,
    () => fantasyStats.isWeekComplete(season, REGULAR_SEASON_LAST_WEEK),
    { lockTtlSeconds: 30, waitMs: 100, maxWaitMs: 3000 }
  );
  if (!regularSeasonComplete) return false;

  const leagueTeamCount = await prisma.fantasyTeam.count({ where: { leagueId } });
  const expectedWeeklyMatchups = Math.floor(leagueTeamCount / 2);
  const regularSeasonMatchups = await prisma.fantasyMatchup.findMany({
    where: {
      leagueId,
      isPlayoff: false,
      weekNumber: { gte: 1, lte: REGULAR_SEASON_LAST_WEEK }
    },
    select: { weekNumber: true, status: true }
  });
  const matchupsByWeek = new Map();
  for (const matchup of regularSeasonMatchups) {
    if (!matchupsByWeek.has(matchup.weekNumber)) matchupsByWeek.set(matchup.weekNumber, []);
    matchupsByWeek.get(matchup.weekNumber).push(matchup);
  }
  // Require a complete, final schedule for every regular-season week so
  // late-created or partially played leagues cannot qualify on incomplete records.
  for (let week = 1; week <= REGULAR_SEASON_LAST_WEEK; week++) {
    const weekly = matchupsByWeek.get(week) || [];
    if (weekly.length !== expectedWeeklyMatchups || weekly.some(matchup => matchup.status !== 'FINAL')) return false;
  }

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
  const lock = await cache.acquireLock(`fantasy:playoffs:${leagueId}`, 120);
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
