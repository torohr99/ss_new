const safeErrorMetadata = require('../lib/safeErrorMetadata');
const prisma = require('../lib/prisma');
const fantasyStats =
  require('./fantasyStats');
const {
  processAllDueWaivers
} = require('./fantasyWaivers');
const {
  processBotTransactions
} = require('./fantasyBotManager');

const {
  syncCurrentFantasySeason
} = require('./fantasySeasonSync');

const {
  getCurrentFantasyWeek,
  getFantasyWeekLockTime
} = require('./fantasySchedule');
const { advanceFantasyPlayoffs } = require('./fantasyPlayoffs');

let intervalId = null;
let cyclePromise = null;

async function scoreActiveLeagues() {
  const BATCH_SIZE = 250;

  try {
    const currentWeekBySeason = new Map();
    const weekCompleteBySeasonWeek = new Map();

    let lastId = null;

    while (true) {
      const leagues =
        await prisma.fantasyLeague.findMany({
          where: {
            status: 'SEASON',
            ...(lastId !== null
              ? {
                  id: {
                    gt: lastId
                  }
                }
              : {})
          },
          orderBy: {
            id: 'asc'
          },
          take: BATCH_SIZE,
          select: {
            id: true,
            season: true
          }
        });

      if (leagues.length === 0) {
        break;
      }

      /*
       * Group leagues by season so that current-week
       * and week-completion information is reused.
       */
      const leaguesBySeason = new Map();

      for (const league of leagues) {
        if (!leaguesBySeason.has(league.season)) {
          leaguesBySeason.set(
            league.season,
            []
          );
        }

        leaguesBySeason
          .get(league.season)
          .push(league);
      }

      /*
       * Determine which league/week combinations
       * actually require work.
       *
       * The current week is always included.
       * Older weeks are included only when they
       * still have non-final matchups.
       */
      const workItems = [];

      for (const [
        season,
        seasonLeagues
      ] of leaguesBySeason) {
        let currentWeek =
          currentWeekBySeason.get(
            season
          );

        if (currentWeek === undefined) {
          currentWeek =
            await getCurrentFantasyWeek(
              season
            );

          currentWeekBySeason.set(
            season,
            currentWeek
          );
        }

        const leagueIds =
          seasonLeagues.map(
            league => league.id
          );

        const unfinishedMatchups =
          await prisma.fantasyMatchup.findMany({
            where: {
              leagueId: {
                in: leagueIds
              },
              weekNumber: {
                lte: currentWeek
              },
              status: {
                not: 'FINAL'
              }
            },
            select: {
              leagueId: true,
              weekNumber: true
            },
            distinct: [
              'leagueId',
              'weekNumber'
            ]
          });

        const workKeys = new Set();

        /*
         * Always process the current week.
         */
        for (const league of seasonLeagues) {
          const key =
            `${league.id}:${currentWeek}`;

          workKeys.add(key);

          workItems.push({
            leagueId: league.id,
            season,
            weekNumber: currentWeek
          });
        }

        /*
         * Recover any previous weeks that have
         * unfinished matchups.
         */
        for (
          const matchup
            of unfinishedMatchups
        ) {
          const key =
            `${matchup.leagueId}:${matchup.weekNumber}`;

          if (workKeys.has(key)) {
            continue;
          }

          workKeys.add(key);

          workItems.push({
            leagueId:
              matchup.leagueId,
            season,
            weekNumber:
              matchup.weekNumber
          });
        }
      }

      /*
       * Determine completion once per
       * season/week, not once per league.
       */
      for (const item of workItems) {
        try {
          const cacheKey =
            `${item.season}:${item.weekNumber}`;

          let weekComplete =
            weekCompleteBySeasonWeek.get(
              cacheKey
            );

          if (
            weekComplete === undefined
          ) {
            weekComplete =
              await fantasyStats.isWeekComplete(
                item.season,
                item.weekNumber
              );

            weekCompleteBySeasonWeek.set(
              cacheKey,
              weekComplete
            );
          }

          /*
           * Generate matchups only when the league
           * does not already have them.
           */
          // Create a qualifying bracket before any Week 16 fixture can
          // be generated. Existing/in-progress seasons remain regular-season.
          if (item.weekNumber >= 15) {
            await advanceFantasyPlayoffs(item.leagueId, item.season);
          }

          await generateMissingMatchups(
            item.leagueId,
            item.weekNumber,
            item.season
          );

          await fantasyStats.scoreLeagueWeek(
            item.leagueId,
            item.weekNumber,
            !weekComplete
          );

          // Once the previous round is final, create the next round.
          if (item.weekNumber >= 15 && weekComplete) {
            await advanceFantasyPlayoffs(item.leagueId, item.season);
          }
        } catch (error) {
          console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
        }
      }

      lastId =
        leagues[
          leagues.length - 1
        ].id;

      if (
        leagues.length <
        BATCH_SIZE
      ) {
        break;
      }
    }
  } catch (error) {
    console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
  }
}

async function runFantasySchedulerCycle() {
  if (cyclePromise) {
    console.log(
      'Skipping fantasy scheduler cycle because the previous cycle is still running.'
    );
    return cyclePromise;
  }

  cyclePromise = (async () => {
    try {
      await scoreActiveLeagues();
      await processDueWaivers();
      await processBotTransactions();
      await syncCurrentFantasySeason();
    } catch (error) {
      console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
    }
  })();

  try {
    await cyclePromise;
  } finally {
    cyclePromise = null;
  }
}

function startFantasyScheduler() {
  if (intervalId) return;

  // Run immediately, then every five minutes.
  // The in-flight guard prevents overlapping cycles.
  runFantasySchedulerCycle();

  intervalId = setInterval(
    runFantasySchedulerCycle,
    5 * 60 * 1000
  );

  console.log(
    'Fantasy scheduler started.'
  );
}

async function stopFantasyScheduler() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }

  // Drain the active cycle before the Worker disconnects Prisma.
  if (cyclePromise) {
    await cyclePromise;
  }
}

const {
  generateWeeklyMatchups
} = require('./fantasyMatchups');

async function generateMissingMatchups(
  leagueId,
  weekNumber,
  season
) {
  if (weekNumber >= 16) {
    const [seedCount, teamCount] = await Promise.all([
      prisma.fantasyPlayoffSeed.count({ where: { leagueId } }),
      prisma.fantasyTeam.count({ where: { leagueId } })
    ]);
    if (seedCount > 0) return;

    // Before Week 16 kickoff, wait for Week 15 standings to finalize and
    // let the playoff service create seeds. If Week 16 has already started,
    // preserve the legacy regular-season schedule instead of dropping games.
    const week16Lock = await getFantasyWeekLockTime(season, 16);
    if (teamCount >= 6 && week16Lock && Date.now() < week16Lock) return;
  }
  await generateWeeklyMatchups(leagueId, weekNumber);
}

async function processDueWaivers() {
  const now = new Date();

  // Tuesday = 2
  // Process at/after 9:00 AM UTC on Tuesday.
  const day = now.getUTCDay();
  const hour = now.getUTCHours();

  if (day !== 2 || hour < 9) {
    return;
  }

  try {
    const results =
      await processAllDueWaivers();

    if (results.length > 0) {
      console.log(
        'Automatic fantasy waiver processing completed:',
        JSON.stringify(results)
      );
    }
  } catch (err) {
    console.error('Backend operation failed; details redacted:', safeErrorMetadata(err));
  }
}

module.exports = {
  startFantasyScheduler,
  stopFantasyScheduler
};
