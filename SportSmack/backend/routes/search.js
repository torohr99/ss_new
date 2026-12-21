const express = require('express');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const prisma = require('../lib/prisma');
const sportsApi = require('../services/sportsApi');
const { getCandidateLeagueKeys } = require('../services/teamLeagueResolver');

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  );
  return results;
}

// @route GET /api/search?q=...
// @desc Global search across users and teams, with cached team color and next-game context.
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.trim() === '') return res.json([]);

    const searchQuery = q.trim();

    const [users, teams] = await Promise.all([
      prisma.user.findMany({
        where: { username: { contains: searchQuery, mode: 'insensitive' } },
        select: { id: true, username: true },
        take: 5
      }),
      prisma.team.findMany({
        where: {
          OR: [
            { name: { contains: searchQuery, mode: 'insensitive' } },
            { sport: { contains: searchQuery, mode: 'insensitive' } },
            { city: { contains: searchQuery, mode: 'insensitive' } },
            { abbreviation: { contains: searchQuery, mode: 'insensitive' } }
          ]
        },
        select: {
          id: true,
          name: true,
          city: true,
          abbreviation: true,
          logo_url: true,
          sport: true
        },
        take: 5
      })
    ]);

    const formattedUsers = users.map(user => ({
      id: user.id,
      type: 'user',
      displayName: user.username,
      avatar: user.username[0].toUpperCase()
    }));

    const formattedTeams = await mapWithConcurrency(teams, 3, async team => {
      const result = {
        id: team.id,
        type: 'team',
        displayName: team.city ? `${team.city} ${team.name}` : team.name,
        avatar: team.logo_url,
        sport: team.sport,
        abbreviation: team.abbreviation,
        color: null,
        alternateColor: null,
        leagueKey: null,
        game: null
      };

      try {
        const candidateKeys = getCandidateLeagueKeys(
          team.sport,
          sportsApi.LEAGUE_MAP
        );

        for (const leagueKey of candidateKeys) {
          const mapping = sportsApi.LEAGUE_MAP[leagueKey];
          if (!mapping) continue;

          const details = await sportsApi.getTeamDetails(
            mapping.sport,
            mapping.league,
            team.name,
            team.city
          );

          if (!details) continue;

          result.color = details.color || null;
          result.alternateColor = details.alternateColor || null;
          result.leagueKey = leagueKey;

          try {
            const schedule = await sportsApi.getTeamSchedule(
              mapping.sport,
              mapping.league,
              details.espnId
            );
            result.game = schedule?.todayGame || schedule?.nextGame || null;
          } catch (error) {
            console.warn(
              'Team search schedule enrichment unavailable:',
              safeErrorMetadata(error)
            );
          }

          break;
        }
      } catch (error) {
        console.warn(
          'Team search enrichment unavailable:',
          safeErrorMetadata(error)
        );
      }

      return result;
    });

    return res.json([...formattedUsers, ...formattedTeams]);
  } catch (error) {
    console.error('Global search crash:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error during global search' });
  }
});

module.exports = router;
