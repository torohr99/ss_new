const express = require('express');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const router = express.Router();
const prisma = require('../lib/prisma');
const {
  generateWeeklyMatchups
} = require('../services/fantasyMatchups');
const {
  validateStarterRoster
} = require('../services/fantasyRoster');
const {
  processLeagueWaivers
} = require('../services/fantasyWaivers');

const { seedFantasyPlayers } = require('../services/fantasySeeder');

const fantasyStats = require('../services/fantasyStats');
const {
  createTrade,
  acceptTrade,
  rejectTrade,
  cancelTrade
} = require('../services/fantasyTrades');

const authenticateToken = require('../middleware/auth');

const {
  getWeeklyProjectedPoints
} = require('../services/fantasyProjections');

const {
  getFantasyWeekLockTime,
  getCurrentFantasyWeek
} = require('../services/fantasySchedule');

const {
  getCurrentFantasySeason
} = require('../services/fantasySeason');

const VALID_POSITIONS = new Set([
  'QB',
  'RB',
  'WR',
  'TE',
  'K',
  'DST'
]);

const STARTER_LIMITS = {
  QB: 1,
  RB: 2,
  WR: 2,
  TE: 1,
  K: 1,
  DST: 1
};

const FLEX_LIMIT = 1;
const MAX_ROSTER_SIZE = 15;
const MAX_FANTASY_LEAGUE_TEAMS = 10;
const FANTASY_PLAYOFF_PERCENT = 0.6;
const FANTASY_REGULAR_SEASON_LAST_WEEK = 15;

function getFantasyPlayoffQualifierCount(teamCount) {
  if (!Number.isInteger(teamCount) || teamCount < 6) return 0;
  return Math.min(teamCount, Math.round(teamCount * FANTASY_PLAYOFF_PERCENT));
}

const FANTASY_PLAYER_SELECT = {
  id: true,
  espnId: true,
  name: true,
  position: true,
  team: true,
  jerseyNumber: true,
  imageUrl: true,
  byeWeek: true,
  projectedPoints: true,
  lastYearPoints: true,
  season: true,
  isActive: true
};

function normalizePosition(position) {
  return String(position || '').toUpperCase();
}

function isFlexEligible(position) {
  return ['RB', 'WR', 'TE'].includes(position);
}

function validateStarterRosterTwo(players) {
  const starters = players.filter(
    p => p.status === 'STARTER'
  );

  const counts = {
    QB: 0,
    RB: 0,
    WR: 0,
    TE: 0,
    K: 0,
    DST: 0
  };

  for (const player of starters) {
    const position =
      normalizePosition(
        player.player.position
      );

    if (counts[position] !== undefined) {
      counts[position]++;
    }
  }

  if (counts.QB > 1) {
    return 'You can only start 1 QB.';
  }

  if (counts.RB > 3) {
    return 'You can only start 3 RBs including FLEX.';
  }

  if (counts.WR > 3) {
    return 'You can only start 3 WRs including FLEX.';
  }

  if (counts.TE > 2) {
    return 'You can only start 2 TEs including FLEX.';
  }

  if (counts.K > 1) {
    return 'You can only start 1 K.';
  }

  if (counts.DST > 1) {
    return 'You can only start 1 DST.';
  }

  const basePlayers =
    Math.min(counts.QB, 1) +
    Math.min(counts.RB, 2) +
    Math.min(counts.WR, 2) +
    Math.min(counts.TE, 1) +
    Math.min(counts.K, 1) +
    Math.min(counts.DST, 1);

  const flexUsed =
    Math.max(0, counts.RB - 2) +
    Math.max(0, counts.WR - 2) +
    Math.max(0, counts.TE - 1);

  if (flexUsed > 1) {
    return 'You can only use 1 FLEX position.';
  }

  return null;

}
/* =========================================================
   PLAYERS
========================================================= */

router.post('/seed', authenticateToken, async (req, res) => {
  try {
    const total = await seedFantasyPlayers();
    res.json({
      message: 'Seeding complete',
      total
    });
  } catch (err) {
    console.error('Fantasy seed error:', safeErrorMetadata(err));
    res.status(500).json({
      error: 'Failed to seed players'
    });
  }
});

router.get('/players', authenticateToken, async (req, res) => {
  try {
    const season =
      getCurrentFantasySeason();

    const cursor = req.query.cursor
      ? parseInt(req.query.cursor, 10)
      : null;

    const take = Math.min(
      Math.max(
        parseInt(req.query.limit, 10) || 2000,
        1
      ),
      2000
    );

    const position = normalizePosition(
      req.query.position
    );

    const search = String(
      req.query.search || ''
    ).trim();

    const where = {
      season,
      isActive: true
    };

    if (
      position &&
      VALID_POSITIONS.has(position)
    ) {
      where.position = position;
    }

    if (search) {
      where.name = {
        contains: search,
        mode: 'insensitive'
      };
    }

    const query = {
      where,
      orderBy: {
        id: 'asc'
      },
      take,
      select: FANTASY_PLAYER_SELECT
    };

    if (
      cursor &&
      !Number.isNaN(cursor)
    ) {
      query.cursor = {
        id: cursor
      };
      query.skip = 1;
    }

    let players =
      await prisma.fantasyPlayer.findMany(query);

    // Only seed automatically if the database is
    // completely empty.
    if (
      !cursor &&
      !search &&
      !position &&
      players.length === 0
    ) {
      console.log(
        'FantasyPlayer table is empty. Seeding NFL players...'
      );

      await seedFantasyPlayers();

      players =
        await prisma.fantasyPlayer.findMany(query);
    }

    const nextCursor =
      players.length === take
        ? players[players.length - 1].id
        : null;

    res.json({
      players,
      nextCursor
    });

  } catch (err) {
    console.error(
      'Fantasy players fetch error:',
      safeErrorMetadata(err)
    );

    res.status(500).json({
      error: 'Failed to load fantasy players'
    });
  }
});

router.get(
  '/players/search',
  authenticateToken,
  async (req, res) => {
    try {
      const season =
        getCurrentFantasySeason();

      const q =
        String(
          req.query.q || ''
        ).trim();

      const position =
        normalizePosition(
          req.query.position
        );

      const team =
        String(
          req.query.team || ''
        ).trim().toUpperCase();

      const where = {
        season,
        isActive: true
      };

      if (q) {
        where.name = {
          contains: q,
          mode: 'insensitive'
        };
      }

      if (
        position &&
        VALID_POSITIONS.has(position)
      ) {
        where.position = position;
      }

      if (team) {
        where.team = team;
      }

      const players =
        await prisma.fantasyPlayer.findMany({
          where,
          orderBy: [
            {
              position: 'asc'
            },
            {
              name: 'asc'
            }
          ],
          take: 200,
          select: FANTASY_PLAYER_SELECT
        });

      res.json(players);
    } catch (err) {
      console.error(
        'Player search error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error:
          'Failed to search players'
      });
    }
  }
);

/* =========================================================
   LEAGUES
========================================================= */

// Invite an accepted friend to join a pre-draft league. Joining remains the recipient's choice.
router.get('/league/:id/invite-friends', authenticateToken, async (req, res) => {
  const leagueId = Number(req.params.id);
  if (!Number.isSafeInteger(leagueId) || leagueId < 1) return res.status(400).json({ error: 'Invalid league ID' });
  try {
    const league = await prisma.fantasyLeague.findUnique({ where: { id: leagueId } });
    if (!league || league.ownerId !== req.user.id) return res.status(403).json({ error: 'League owner required' });
    if (league.status !== 'PREDRAFT') return res.status(400).json({ error: 'League is no longer accepting teams' });
    const friendships = await prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ user_id: req.user.id }, { friend_id: req.user.id }] },
      select: { user_id: true, friend_id: true, user: { select: { id: true, username: true } }, friend: { select: { id: true, username: true } } }
    });
    const teams = await prisma.fantasyTeam.findMany({ where: { leagueId }, select: { userId: true } });
    const members = new Set(teams.map(t => t.userId));
    const friends = new Map();
    for (const f of friendships) {
      const other = f.user_id === req.user.id ? f.friend : f.user;
      if (other.id !== req.user.id && !members.has(other.id)) friends.set(other.id, other);
    }
    res.json([...friends.values()].sort((a, b) => a.username.localeCompare(b.username)));
  } catch (err) {
    console.error('League friend list error:', safeErrorMetadata(err));
    res.status(500).json({ error: 'Could not load friends' });
  }
});

router.post('/league/:id/invite-friends', authenticateToken, async (req, res) => {
  const leagueId = Number(req.params.id);
  const friendId = Number(req.body.friendId);
  if (!Number.isSafeInteger(leagueId) || leagueId < 1 || !Number.isSafeInteger(friendId) || friendId < 1 || friendId === req.user.id)
    return res.status(400).json({ error: 'Invalid league or friend' });
  try {
    const league = await prisma.fantasyLeague.findUnique({ where: { id: leagueId } });
    if (!league || league.ownerId !== req.user.id) return res.status(403).json({ error: 'League owner required' });
    if (league.status !== 'PREDRAFT') return res.status(400).json({ error: 'League is no longer accepting teams' });
    const teamCount = await prisma.fantasyTeam.count({ where: { leagueId } });
    if (teamCount >= MAX_FANTASY_LEAGUE_TEAMS) return res.status(409).json({ error: 'This league is full (10 of 10 teams).' });
    const friendship = await prisma.friendship.findFirst({ where: { status: 'ACCEPTED', OR: [
      { user_id: req.user.id, friend_id: friendId }, { user_id: friendId, friend_id: req.user.id }
    ] } });
    if (!friendship) return res.status(400).json({ error: 'Choose an accepted friend' });
    const member = await prisma.fantasyTeam.findFirst({ where: { leagueId, userId: friendId } });
    if (member) return res.status(400).json({ error: 'Friend is already in this league' });
    const message = 'You were invited to fantasy league "' + league.name + '". Open Fantasy Football and join using league ID ' + leagueId + '.';
    const existing = await prisma.notification.findFirst({ where: { user_id: friendId, type: 'FANTASY_LEAGUE_INVITE', message } });
    if (!existing) await prisma.notification.create({ data: { user_id: friendId, type: 'FANTASY_LEAGUE_INVITE', message } });
    res.json({ message: existing ? 'Invitation already sent' : 'Invitation sent' });
  } catch (err) {
    console.error('League invitation error:', safeErrorMetadata(err));
    res.status(500).json({ error: 'Could not send invitation' });
  }
});

router.post('/league', authenticateToken, async (req, res) => {
  const { name } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({
      error: 'League name is required'
    });
  }

  try {
    const season =
      getCurrentFantasySeason();
    
    const league =
      await prisma.fantasyLeague.create({
        data: {
          name: name.trim(),
          season,
          ownerId: req.user.id
        }
      });

    await prisma.fantasyTeam.create({
      data: {
        leagueId: league.id,
        userId: req.user.id,
        name: `${req.user.username}'s Team`
      }
    });

    res.json(league);
  } catch (err) {
    console.error('Create league error:', safeErrorMetadata(err));
    res.status(500).json({
      error: 'Failed to create league'
    });
  }
});

router.post('/league/test-bots', authenticateToken, async (req, res) => {
  try {
    const season =
      getCurrentFantasySeason();
    
    const existingTestLeague =
      await prisma.fantasyLeague.findFirst({
        where: {
          ownerId: req.user.id,
          name: 'Test League with Bots',
          status: 'DRAFTING',
          season
        }
      });

    if (existingTestLeague) {
      return res.json(existingTestLeague);
    }
    
    const league =
      await prisma.fantasyLeague.create({
        data: {
          name: 'Test League with Bots',
          season,
          ownerId: req.user.id,
          status: 'DRAFTING'
        }
      });

    const userTeam = await prisma.fantasyTeam.create({
      data: {
        leagueId: league.id,
        userId: req.user.id,
        name: `${req.user.username}'s Team`
      }
    });

    const botTeams = [];

    for (let i = 1; i <= 9; i++) {
      const botUsername = `Bot_${i}`;

      let bot = await prisma.user.findUnique({
        where: {
          username: botUsername
        }
      });

      if (!bot) {
        const bcrypt = require('bcrypt');

        bot = await prisma.user.create({
          data: {
            username: botUsername,
            email: `bot${i}@sportsmack.test`,
            password_hash: await bcrypt.hash(
              'bot_password_123',
              10
            ),
            isVerified: true
          }
        });
      }

      const botTeam = await prisma.fantasyTeam.create({
        data: {
          leagueId: league.id,
          userId: bot.id,
          name: `Team ${botUsername}`
        }
      });

      botTeams.push(botTeam);
    }

    const allTeams = [userTeam, ...botTeams];

    for (let i = allTeams.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));

      [allTeams[i], allTeams[j]] =
        [allTeams[j], allTeams[i]];
    }

    for (let i = 0; i < allTeams.length; i++) {
      await prisma.fantasyTeam.update({
        where: {
          id: allTeams[i].id
        },
        data: {
          draftOrder: i + 1
        }
      });
    }

    res.json(league);
  } catch (err) {
    console.error('test-bots error:', safeErrorMetadata(err));

    res.status(500).json({
      error: 'Failed to create test league'
    });
  }
});

router.get('/leagues', authenticateToken, async (req, res) => {
  try {
    const leagues =
      await prisma.fantasyLeague.findMany({
        where: {
          OR: [
            {
              ownerId: req.user.id
            },
            {
              teams: {
                some: {
                  userId: req.user.id
                }
              }
            }
          ]
        },
        orderBy: {
          createdAt: 'desc'
        },
        select: {
          id: true,
          name: true,
          ownerId: true,
          status: true,
          currentPickIndex: true,
          createdAt: true,
          season: true,
          _count: { select: { teams: true } }
        }
      });

    res.json(leagues);
  } catch (err) {
    console.error(
      'Fetch fantasy leagues error:',
      safeErrorMetadata(err)
    );

    res.status(500).json({
      error: 'Failed to fetch leagues'
    });
  }
});

router.delete(
  '/league/:id',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);

      if (!Number.isInteger(leagueId)) {
        return res.status(400).json({
          error: 'Invalid league ID'
        });
      }

      const league =
        await prisma.fantasyLeague.findUnique({
          where: {
            id: leagueId
          }
        });

      if (!league) {
        return res.status(404).json({
          error: 'League not found'
        });
      }

      // Only the league owner can delete it.
      if (league.ownerId !== req.user.id) {
        return res.status(403).json({
          error:
            'Only the league owner can delete this league.'
        });
      }

      await prisma.$transaction(async tx => {
        // Trade items reference teams and trades.
        await tx.fantasyTradeItem.deleteMany({
          where: {
            trade: {
              leagueId
            }
          }
        });

        // Trades reference the league and teams.
        await tx.fantasyTrade.deleteMany({
          where: {
            leagueId
          }
        });

        // Waiver claims reference the league and teams.
        await tx.fantasyWaiverClaim.deleteMany({
          where: {
            leagueId
          }
        });

        // Transactions reference the league and teams.
        await tx.fantasyTransaction.deleteMany({
          where: {
            leagueId
          }
        });

        // Weekly team scores reference teams.
        await tx.fantasyWeeklyScore.deleteMany({
          where: {
            team: {
              leagueId
            }
          }
        });

        // Player weekly scores are global player data,
        // so DO NOT delete them here.

        // Matchups reference teams and the league.
        await tx.fantasyMatchup.deleteMany({
          where: {
            leagueId
          }
        });

        // Draft picks reference teams and the league.
        await tx.fantasyDraftPick.deleteMany({
          where: {
            leagueId
          }
        });

        // Roster entries reference teams.
        await tx.fantasyTeamPlayer.deleteMany({
          where: {
            team: {
              leagueId
            }
          }
        });

        // Finally remove the league's teams.
        await tx.fantasyTeam.deleteMany({
          where: {
            leagueId
          }
        });

        // Finally remove the league itself.
        await tx.fantasyLeague.delete({
          where: {
            id: leagueId
          }
        });
      });

      res.json({
        success: true,
        message: 'Fantasy league deleted'
      });
    } catch (err) {
      console.error(
        'Delete fantasy league error:',
        safeErrorMetadata(err)
      );

      if (err?.code === 'P2002') {
        return res.status(409).json({
          error:
            'That player or draft pick has already been taken.'
        });
      }
      
      res.status(500).json({
        error: 'Failed to delete fantasy league',
        details: err.message
      });
    }
  }
);

router.post(
  '/league/:id/join',
  authenticateToken,
  async (req, res) => {
    const { teamName } = req.body;

    try {
      const leagueId = Number(req.params.id);

      const league =
        await prisma.fantasyLeague.findUnique({
          where: {
            id: leagueId
          }
        });

      if (!league) {
        return res.status(404).json({
          error: 'League not found'
        });
      }

      if (league.status !== 'PREDRAFT') {
        return res.status(400).json({
          error: 'League is no longer accepting teams'
        });
      }

      const existingTeam =
        await prisma.fantasyTeam.findFirst({
          where: {
            leagueId,
            userId: req.user.id
          }
        });

      if (existingTeam) {
        return res.status(400).json({
          error: 'Already in this league'
        });
      }

      const team = await prisma.$transaction(async tx => {
        const memberCount = await tx.fantasyTeam.count({ where: { leagueId } });
        if (memberCount >= MAX_FANTASY_LEAGUE_TEAMS) {
          const error = new Error('This league is full (10 of 10 teams).');
          error.code = 'FANTASY_LEAGUE_FULL';
          throw error;
        }
        const alreadyJoined = await tx.fantasyTeam.findFirst({
          where: { leagueId, userId: req.user.id },
          select: { id: true }
        });
        if (alreadyJoined) {
          const error = new Error('Already in this league');
          error.code = 'FANTASY_ALREADY_JOINED';
          throw error;
        }
        return tx.fantasyTeam.create({
          data: {
            leagueId,
            userId: req.user.id,
            name: teamName || `${req.user.username}'s Team`
          }
        });
      }, { isolationLevel: 'Serializable' });

      res.json(team);
    } catch (err) {
      if (err?.code === 'FANTASY_LEAGUE_FULL') {
        return res.status(409).json({ error: err.message });
      }
      if (err?.code === 'FANTASY_ALREADY_JOINED') {
        return res.status(409).json({ error: err.message });
      }
      if (err?.code === 'P2034') {
        return res.status(409).json({ error: 'League membership changed at the same time. Please try joining again.' });
      }
      console.error(safeErrorMetadata(err));
      res.status(500).json({ error: 'Failed to join league' });
    }
  }
);

/* =========================================================
   LEAGUE DETAILS
========================================================= */

router.get(
  '/league/:id',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);

      const league =
        await prisma.fantasyLeague.findUnique({
          where: {
            id: leagueId
          },
          select: {
            id: true,
            name: true,
            ownerId: true,
            status: true,
            currentPickIndex: true,
            createdAt: true,
            season: true,
          
            teams: {
              select: {
                id: true,
                leagueId: true,
                userId: true,
                name: true,
                draftOrder: true,
                faab: true,
          
                user: {
                  select: {
                    id: true,
                    username: true
                  }
                },
          
                players: {
                  select: {
                    id: true,
                    teamId: true,
                    playerId: true,
                    status: true,
          
                    player: {
                      select: FANTASY_PLAYER_SELECT
                    }
                  }
                },
          
                weeklyScores: {
                  orderBy: {
                    weekNumber: 'asc'
                  },
                  select: {
                    id: true,
                    teamId: true,
                    weekNumber: true,
                    points: true,
                    isLive: true
                  }
                },
          
                homeMatchups: {
                  orderBy: {
                    id: 'asc'
                  },
                  select: {
                    id: true,
                    leagueId: true,
                    weekNumber: true,
                    homeTeamId: true,
                    awayTeamId: true,
                    homeScore: true,
                    awayScore: true,
                    status: true,
                    isPlayoff: true,
                    playoffRound: true
                  }
                },
          
                awayMatchups: {
                  orderBy: {
                    id: 'asc'
                  },
                  select: {
                    id: true,
                    leagueId: true,
                    weekNumber: true,
                    homeTeamId: true,
                    awayTeamId: true,
                    homeScore: true,
                    awayScore: true,
                    status: true,
                    isPlayoff: true,
                    playoffRound: true
                  }
                }
              }
            },
          
            matchups: {
              orderBy: [
                {
                  weekNumber: 'asc'
                },
                {
                  id: 'asc'
                }
              ],
              select: {
                id: true,
                leagueId: true,
                weekNumber: true,
                homeTeamId: true,
                awayTeamId: true,
                homeScore: true,
                awayScore: true,
                status: true,
                isPlayoff: true,
                playoffRound: true
              }
            },
            playoffSeeds: {
              orderBy: { seed: 'asc' },
              select: { seed: true, teamId: true }
            }
          }
        });

      if (!league) {
        return res.status(404).json({
          error: 'League not found'
        });
      }

      const currentWeek =
        await getCurrentFantasyWeek(
          league.season
        );

      /*
       * Fetch weekly player scores in one query for the
       * entire league instead of querying once per player.
       *
       * This avoids an N+1 query pattern.
       */
      const playerIds = [
              ...new Set(
                league.teams.flatMap(team =>
                  team.players.map(
                    rosterPlayer =>
                      rosterPlayer.playerId
                  )
                )
              )
            ];

            const weeklyProjections =
              await getWeeklyProjectedPoints(
                currentWeek,
                league.season
              );
      
            const playerWeeklyScores =
              playerIds.length > 0
                ? await prisma.fantasyPlayerWeeklyScore.findMany({
                    where: {
                      playerId: {
                        in: playerIds
                      },
                      weekNumber: currentWeek
                    },
                    select: {
                      playerId: true,
                      weekNumber: true,
                      points: true,
                      isLive: true
                    }
                  })
                : [];
      
            const playerScoreMap =
              new Map(
                playerWeeklyScores.map(score => [
                  score.playerId,
                  score
                ])
              );
      
            const teamsWithPlayerScores =
              league.teams.map(team => ({
                ...team,
            
                players:
                  team.players.map(
                    rosterPlayer => ({
                      ...rosterPlayer,
            
                      fantasyPoints:
                        playerScoreMap.get(
                          rosterPlayer.playerId
                        )?.points || 0,
            
                      fantasyPointsLive:
                        playerScoreMap.get(
                          rosterPlayer.playerId
                        )?.isLive ?? false,
            
                      weeklyProjectedPoints:
                        weeklyProjections?.[
                          String(
                            rosterPlayer.player
                              .espnId
                          )
                        ] ?? null
                    })
                  )
              }));

      res.json({
        ...league,
        teams: teamsWithPlayerScores,
        currentFantasyWeek: currentWeek,
        maxTeams: MAX_FANTASY_LEAGUE_TEAMS,
        playoffQualifierPercent: FANTASY_PLAYOFF_PERCENT,
        playoffStartsWeek: 16
      });
    } catch (err) {
      console.error('League details error:', safeErrorMetadata(err));

      res.status(500).json({
        error: 'Failed to fetch league'
      });
    }
  }
);

async function isLineupLocked(
  weekNumber,
  season
) {
  const lockTime =
    await getFantasyWeekLockTime(
      season,
      weekNumber
    );

  if (!lockTime) {
    return false;
  }

  return Date.now() >= lockTime;
}

/* =========================================================
   ROSTER
========================================================= */

router.get(
  '/team/:id',
  authenticateToken,
  async (req, res) => {
    try {
      const team =
        await prisma.fantasyTeam.findUnique({
          where: {
            id: Number(req.params.id)
          },
          select: {
            id: true,
            leagueId: true,
            userId: true,
            name: true,
            draftOrder: true,
            createdAt: true,
            faab: true,
      
            user: {
              select: {
                id: true,
                username: true
              }
            },
      
            players: {
              select: {
                id: true,
                teamId: true,
                playerId: true,
                status: true,
      
                player: {
                  select: FANTASY_PLAYER_SELECT
                }
              }
            },
      
            weeklyScores: {
              orderBy: {
                weekNumber: 'asc'
              },
              select: {
                id: true,
                teamId: true,
                weekNumber: true,
                points: true,
                isLive: true
              }
            }
          }
        });

      if (!team) {
        return res.status(404).json({
          error: 'Team not found'
        });
      }

      res.json(team);
    } catch (err) {
      res.status(500).json({
        error: 'Failed to fetch roster'
      });
    }
  }
);

router.patch(
  '/team/:id/name',
  authenticateToken,
  async (req, res) => {
    try {
      const teamId = Number(req.params.id);
      const name = String(
        req.body.name || ''
      ).trim();

      if (!Number.isInteger(teamId)) {
        return res.status(400).json({
          error: 'Invalid team ID'
        });
      }

      if (
        !name ||
        name.length < 2 ||
        name.length > 40
      ) {
        return res.status(400).json({
          error:
            'Team name must be between 2 and 40 characters.'
        });
      }

      const team =
        await prisma.fantasyTeam.findUnique({
          where: {
            id: teamId
          }
        });

      if (!team) {
        return res.status(404).json({
          error: 'Team not found'
        });
      }

      if (team.userId !== req.user.id) {
        return res.status(403).json({
          error: 'Not your team'
        });
      }

      const updated =
        await prisma.fantasyTeam.update({
          where: {
            id: teamId
          },
          data: {
            name
          }
        });

      res.json(updated);
    } catch (err) {
      console.error(
        'Fantasy team name update error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error: 'Failed to update team name'
      });
    }
  }
);

router.post(
  '/team/:id/roster',
  authenticateToken,
  async (req, res) => {
    try {
      const teamId =
        Number(req.params.id);

      const teamPlayerId =
        Number(req.body.teamPlayerId);

      const status =
        String(
          req.body.status || ''
        ).toUpperCase();

      if (!Number.isInteger(teamId)) {
        return res.status(400).json({
          error: 'Invalid team ID'
        });
      }

      if (!Number.isInteger(teamPlayerId)) {
        return res.status(400).json({
          error: 'Invalid roster player ID'
        });
      }

      if (
        !['STARTER', 'BENCH'].includes(
          status
        )
      ) {
        return res.status(400).json({
          error: 'Invalid roster status'
        });
      }

      /*
       * Load the team before performing any
       * league/lineup-lock checks.
       */
      const team =
        await prisma.fantasyTeam.findUnique({
          where: {
            id: teamId
          },
          include: {
            players: {
              include: {
                player: true
              }
            }
          }
        });

      if (!team) {
        return res.status(404).json({
          error: 'Team not found'
        });
      }

      /*
       * Only the owner of the fantasy team
       * may change its lineup.
       */
      if (
        team.userId !== req.user.id
      ) {
        return res.status(403).json({
          error: 'Not your team'
        });
      }

      /*
       * Load the league so we can determine
       * the current fantasy week and lineup
       * lock time.
       */
      const league =
        await prisma.fantasyLeague.findUnique({
          where: {
            id: team.leagueId
          },
          select: {
            season: true
          }
        });

      if (!league) {
        return res.status(404).json({
          error: 'League not found'
        });
      }

      const currentWeek =
        await getCurrentFantasyWeek(
          league.season
        );

      if (
        await isLineupLocked(
          currentWeek,
          league.season
        )
      ) {
        return res.status(409).json({
          error:
            `Week ${currentWeek} lineup is locked.`
        });
      }

      const target =
        team.players.find(
          player =>
            player.id ===
            teamPlayerId
        );

      if (!target) {
        return res.status(404).json({
          error:
            'Player not found on roster'
        });
      }

      const updatedPlayers =
        team.players.map(player =>
          player.id === teamPlayerId
            ? {
                ...player,
                status
              }
            : player
        );

      const validationError =
        validateStarterRoster(
          updatedPlayers
        );

      if (validationError) {
        return res.status(400).json({
          error: validationError
        });
      }

      const updated =
        await prisma.fantasyTeamPlayer.update({
          where: {
            id: teamPlayerId
          },
          data: {
            status
          },
          include: {
            player: true
          }
        });

      res.json(updated);

    } catch (err) {
      console.error(
        'Roster update error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error: 'Failed to update roster'
      });
    }
  }
);

/* =========================================================
   FREE AGENTS
========================================================= */

router.get(
  '/league/:id/free-agents',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId =
        Number(req.params.id);
      
      const league =
        await prisma.fantasyLeague.findUnique({
          where: {
            id: leagueId
          },
          select: {
            season: true
          }
        });
      
      if (!league) {
        return res.status(404).json({
          error: 'League not found'
        });
      }
      
      const rostered =
        await prisma.fantasyTeamPlayer.findMany({
          where: {
            team: {
              leagueId
            }
          },
          select: {
            playerId: true
          }
        });
      
      const rosteredIds =
        rostered.map(
          p => p.playerId
        );
      
      const players =
        await prisma.fantasyPlayer.findMany({
          where: {
            season: league.season,
            isActive: true,
            id: {
              notIn: rosteredIds
            }
          },
          orderBy: [
            {
              position: 'asc'
            },
            {
              name: 'asc'
            }
          ],
          take: 2000,
          select: FANTASY_PLAYER_SELECT
        });

      res.json(players);
    } catch (err) {
      console.error('Free agent error:', safeErrorMetadata(err));

      res.status(500).json({
        error: 'Failed to fetch free agents'
      });
    }
  }
  
);

/* =========================================================
   WEEKLY MATCHUP API
========================================================= */

router.get(
  '/league/:id/week/:week',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);
      const weekNumber = Number(req.params.week);

      if (
        !Number.isInteger(leagueId) ||
        !Number.isInteger(weekNumber) ||
        weekNumber < 1 ||
        weekNumber > 18
      ) {
        return res.status(400).json({
          error: 'Invalid league or week'
        });
      }

      const matchups =
        await prisma.fantasyMatchup.findMany({
          where: {
            leagueId,
            weekNumber
          },
          select: {
            id: true,
            leagueId: true,
            weekNumber: true,
            homeTeamId: true,
            awayTeamId: true,
            homeScore: true,
            awayScore: true,
            status: true,
      
            homeTeam: {
              select: {
                id: true,
                name: true,
      
                weeklyScores: {
                  where: {
                    weekNumber
                  },
                  select: {
                    weekNumber: true,
                    points: true,
                    isLive: true
                  }
                }
              }
            },
      
            awayTeam: {
              select: {
                id: true,
                name: true,
      
                weeklyScores: {
                  where: {
                    weekNumber
                  },
                  select: {
                    weekNumber: true,
                    points: true,
                    isLive: true
                  }
                }
              }
            }
          },
          orderBy: {
            id: 'asc'
          }
        });

      res.json({
        leagueId,
        weekNumber,
        matchups
      });
    } catch (err) {
      console.error(
        'Fantasy week error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error: 'Failed to fetch weekly matchups'
      });
    }
  }
);

/* =========================================================
   DROP PLAYER TRANSACTION
========================================================= */

router.post(
  '/team/:id/drop',
  authenticateToken,
  async (req, res) => {
    try {
      const teamId =
        Number(req.params.id);

      const teamPlayerId =
        Number(
          req.body.teamPlayerId
        );

      if (
        !Number.isInteger(teamId) ||
        !Number.isInteger(teamPlayerId)
      ) {
        return res.status(400).json({
          error:
            'Invalid team or roster player ID'
        });
      }

      const team =
        await prisma.fantasyTeam.findUnique({
          where: {
            id: teamId
          },
          select: {
            id: true,
            userId: true,
            leagueId: true,
            league: {
              select: {
                status: true
              }
            }
          }
        });

      if (!team) {
        return res.status(404).json({
          error:
            'Team not found'
        });
      }

      if (
        team.userId !==
        req.user.id
      ) {
        return res.status(403).json({
          error:
            'Not your team'
        });
      }

      if (
        team.league.status !==
        'SEASON'
      ) {
        return res.status(400).json({
          error:
            'League is not in season'
        });
      }

      const {
        withFantasyRosterLock
      } =
        require('../services/fantasyLocks');

      try {
        const result =
          await withFantasyRosterLock(
            team.leagueId,
            async () => {
              return prisma.$transaction(
                async tx => {
                  const dropped =
                    await tx.fantasyTeamPlayer.findUnique({
                      where: {
                        id:
                          teamPlayerId
                      },
                      select: {
                        id: true,
                        teamId: true,
                        playerId: true
                      }
                    });

                  if (
                    !dropped ||
                    dropped.teamId !==
                      teamId
                  ) {
                    const error =
                      new Error(
                        'Player not found on your roster'
                      );

                    error.code =
                      'PLAYER_NOT_ON_ROSTER';

                    throw error;
                  }

                  await tx.fantasyTeamPlayer.delete({
                    where: {
                      id:
                        teamPlayerId
                    }
                  });

                  await tx.fantasyTransaction.create({
                    data: {
                      leagueId:
                        team.leagueId,
                      teamId,
                      playerId:
                        dropped.playerId,
                      type: 'DROP'
                    }
                  });

                  return {
                    success: true,
                    playerId:
                      dropped.playerId
                  };
                }
              );
            }
          );

        return res.json(
          result
        );
      } catch (err) {
        if (
          err?.code ===
          'FANTASY_ROSTER_LOCKED'
        ) {
          return res.status(409).json({
            error:
              'Another roster transaction is currently being processed. Please try again.'
          });
        }

        if (
          err?.code ===
          'PLAYER_NOT_ON_ROSTER'
        ) {
          return res.status(404).json({
            error:
              err.message
          });
        }

        throw err;
      }
    } catch (err) {
      console.error(
        'Fantasy drop error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error:
          'Failed to drop player'
      });
    }
  }
);

/* =========================================================
   WAIVERS
========================================================= */

router.post(
  '/league/:id/waivers/claim',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);
      const playerId = Number(req.body.playerId);
      const bidAmount = Number(req.body.bidAmount);

      if (!Number.isInteger(leagueId) || !Number.isInteger(playerId)) {
        return res.status(400).json({
          error: 'Invalid league or player ID'
        });
      }

      if (!Number.isInteger(bidAmount) || bidAmount < 0) {
        return res.status(400).json({
          error: 'FAAB bid must be a non-negative whole number.'
        });
      }

      const team = await prisma.fantasyTeam.findFirst({
        where: {
          leagueId,
          userId: req.user.id
        },
        include: {
          league: true,
          players: true
        }
      });

      if (!team) {
        return res.status(404).json({
          error: 'Your fantasy team was not found'
        });
      }

      if (team.league.status !== 'SEASON') {
        return res.status(400).json({
          error: 'League is not in season'
        });
      }

      if (team.players.length >= MAX_ROSTER_SIZE) {
        return res.status(400).json({
          error: 'Roster is full. Drop a player before submitting a claim.'
        });
      }

      if (bidAmount > team.faab) {
        return res.status(400).json({
          error: `Bid exceeds your remaining FAAB (${team.faab}).`
        });
      }

      const player =
        await prisma.fantasyPlayer.findFirst({
          where: {
            id: playerId,
            season:
              team.league.season,
            isActive: true
          }
        });

      if (!player) {
        return res.status(404).json({
          error: 'Player not found'
        });
      }

      const alreadyRostered =
        await prisma.fantasyTeamPlayer.findFirst({
          where: {
            playerId,
            team: {
              leagueId
            }
          }
        });

      if (alreadyRostered) {
        return res.status(400).json({
          error: 'Player is already rostered in this league'
        });
      }

      const existingClaim =
        await prisma.fantasyWaiverClaim.findFirst({
          where: {
            leagueId,
            teamId: team.id,
            playerId,
            status: 'PENDING'
          }
        });

      if (existingClaim) {
        return res.status(400).json({
          error: 'You already have a pending claim for this player'
        });
      }

      const claim =
        await prisma.fantasyWaiverClaim.create({
          data: {
            leagueId,
            teamId: team.id,
            playerId,
            bidAmount,
            status: 'PENDING'
          },
          include: {
            player: true
          }
        });

      res.json({
        success: true,
        claim,
        remainingFaab: team.faab - bidAmount
      });
    } catch (err) {
      console.error('Waiver claim error:', safeErrorMetadata(err));

      res.status(500).json({
        error: 'Failed to submit waiver claim'
      });
    }
  }
);

router.get(
  '/league/:id/waivers',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);

      const team =
        await prisma.fantasyTeam.findFirst({
          where: {
            leagueId,
            userId: req.user.id
          }
        });

      if (!team) {
        return res.status(403).json({
          error: 'You are not a member of this league'
        });
      }

      const claims =
        await prisma.fantasyWaiverClaim.findMany({
          where: {
            leagueId,
            status: 'PENDING'
          },
          orderBy: [
            {
              bidAmount: 'desc'
            },
            {
              createdAt: 'asc'
            }
          ],
          take: 100,
          select: {
            id: true,
            leagueId: true,
            teamId: true,
            playerId: true,
            bidAmount: true,
            priority: true,
            status: true,
            createdAt: true,
      
            player: {
              select: FANTASY_PLAYER_SELECT
            },
      
            team: {
              select: {
                id: true,
                name: true,
                userId: true
              }
            }
          }
        });

      res.json(claims);
    } catch (err) {
      console.error(
        'Fetch waivers error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error: 'Failed to fetch waiver claims'
      });
    }
  }
);

router.post(
  '/league/:id/waivers/process',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);

      const league =
        await prisma.fantasyLeague.findUnique({
          where: {
            id: leagueId
          }
        });

      if (!league) {
        return res.status(404).json({
          error: 'League not found'
        });
      }

      if (league.ownerId !== req.user.id) {
        return res.status(403).json({
          error: 'Only the league owner can process waivers'
        });
      }

      if (league.status !== 'SEASON') {
        return res.status(400).json({
          error: 'League is not in season'
        });
      }

      const processed =
        await processLeagueWaivers(leagueId);

      res.json({
        success: true,
        processed
      });
    } catch (err) {
      console.error(
        'Process waivers error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error: 'Failed to process waivers'
      });
    }
  }
);
/* =========================================================
   ADD PLAYER
========================================================= */

router.post(
  '/team/:id/add-player',
  authenticateToken,
  async (req, res) => {
    try {
      const teamId =
        Number(req.params.id);

      const playerId =
        Number(req.body.playerId);

      if (
        !Number.isInteger(teamId) ||
        !Number.isInteger(playerId)
      ) {
        return res.status(400).json({
          error:
            'Invalid team or player ID'
        });
      }

      const team =
        await prisma.fantasyTeam.findUnique({
          where: {
            id: teamId
          },
          select: {
            id: true,
            userId: true,
            leagueId: true,
            league: {
              select: {
                id: true,
                season: true,
                status: true
              }
            }
          }
        });

      if (!team) {
        return res.status(404).json({
          error: 'Team not found'
        });
      }

      if (
        team.userId !==
        req.user.id
      ) {
        return res.status(403).json({
          error: 'Not your team'
        });
      }

      if (
        team.league.status !==
        'SEASON'
      ) {
        return res.status(400).json({
          error:
            'League is not in season'
        });
      }

      const {
        withFantasyRosterLock
      } =
        require('../services/fantasyLocks');

      try {
        const rosterPlayer =
          await withFantasyRosterLock(
            team.leagueId,
            async () => {
              const player =
                await prisma.fantasyPlayer.findFirst({
                  where: {
                    id: playerId,
                    season:
                      team.league.season,
                    isActive: true
                  },
                  select: {
                    id: true
                  }
                });

              if (!player) {
                const error =
                  new Error(
                    'Player not found'
                  );

                error.code =
                  'PLAYER_NOT_FOUND';

                throw error;
              }

              return prisma.$transaction(
                async tx => {
                  const [
                    rosterCount,
                    alreadyRostered
                  ] = await Promise.all([
                    tx.fantasyTeamPlayer.count({
                      where: {
                        teamId
                      }
                    }),

                    tx.fantasyTeamPlayer.findFirst({
                      where: {
                        playerId,
                        team: {
                          leagueId:
                            team.leagueId
                        }
                      },
                      select: {
                        id: true
                      }
                    })
                  ]);

                  if (
                    rosterCount >=
                    MAX_ROSTER_SIZE
                  ) {
                    const error =
                      new Error(
                        'Roster is full'
                      );

                    error.code =
                      'ROSTER_FULL';

                    throw error;
                  }

                  if (
                    alreadyRostered
                  ) {
                    const error =
                      new Error(
                        'Player is already rostered'
                      );

                    error.code =
                      'PLAYER_ALREADY_ROSTERED';

                    throw error;
                  }

                  const created =
                    await tx.fantasyTeamPlayer.create({
                      data: {
                        teamId,
                        playerId,
                        status: 'BENCH'
                      },
                      include: {
                        player: true
                      }
                    });

                  await tx.fantasyTransaction.create({
                    data: {
                      leagueId:
                        team.leagueId,
                      teamId,
                      playerId,
                      type: 'ADD'
                    }
                  });

                  return created;
                }
              );
            }
          );

        return res.json(
          rosterPlayer
        );
      } catch (err) {
        if (
          err?.code ===
          'FANTASY_ROSTER_LOCKED'
        ) {
          return res.status(409).json({
            error:
              'Another roster transaction is currently being processed. Please try again.'
          });
        }

        if (
          err?.code ===
            'PLAYER_NOT_FOUND' ||
          err?.code ===
            'ROSTER_FULL' ||
          err?.code ===
            'PLAYER_ALREADY_ROSTERED'
        ) {
          return res.status(400).json({
            error:
              err.message
          });
        }

        throw err;
      }
    } catch (err) {
      console.error(
        'Add player error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error:
          'Failed to add player'
      });
    }
  }
);

/* =========================================================
   DROP PLAYER
========================================================= */

router.post(
  '/team/:id/drop-player',
  authenticateToken,
  async (req, res) => {
    try {
      const teamId =
        Number(req.params.id);

      const playerId =
        Number(req.body.playerId);

      if (
        !Number.isInteger(teamId) ||
        !Number.isInteger(playerId)
      ) {
        return res.status(400).json({
          error:
            'Invalid team or player ID'
        });
      }

      const team =
        await prisma.fantasyTeam.findUnique({
          where: {
            id: teamId
          },
          select: {
            id: true,
            userId: true,
            leagueId: true,
            league: {
              select: {
                status: true
              }
            }
          }
        });

      if (!team) {
        return res.status(404).json({
          error:
            'Team not found'
        });
      }

      if (
        team.userId !==
        req.user.id
      ) {
        return res.status(403).json({
          error:
            'Not your team'
        });
      }

      if (
        team.league.status !==
        'SEASON'
      ) {
        return res.status(400).json({
          error:
            'League is not in season'
        });
      }

      const {
        withFantasyRosterLock
      } =
        require('../services/fantasyLocks');

      try {
        const result =
          await withFantasyRosterLock(
            team.leagueId,
            async () => {
              return prisma.$transaction(
                async tx => {
                  const rosterPlayer =
                    await tx.fantasyTeamPlayer.findFirst({
                      where: {
                        teamId,
                        playerId
                      },
                      select: {
                        id: true,
                        playerId: true
                      }
                    });

                  if (!rosterPlayer) {
                    const error =
                      new Error(
                        'Player is not on your roster'
                      );

                    error.code =
                      'PLAYER_NOT_ON_ROSTER';

                    throw error;
                  }

                  await tx.fantasyTeamPlayer.delete({
                    where: {
                      id:
                        rosterPlayer.id
                    }
                  });

                  await tx.fantasyTransaction.create({
                    data: {
                      leagueId:
                        team.leagueId,
                      teamId,
                      playerId,
                      type: 'DROP'
                    }
                  });

                  return {
                    success: true,
                    playerId
                  };
                }
              );
            }
          );

        return res.json(
          result
        );
      } catch (err) {
        if (
          err?.code ===
          'FANTASY_ROSTER_LOCKED'
        ) {
          return res.status(409).json({
            error:
              'Another roster transaction is currently being processed. Please try again.'
          });
        }

        if (
          err?.code ===
          'PLAYER_NOT_ON_ROSTER'
        ) {
          return res.status(404).json({
            error:
              err.message
          });
        }

        throw err;
      }
    } catch (err) {
      console.error(
        'Drop player error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error:
          'Failed to drop player'
      });
    }
  }
);

/* =========================================================
   STANDINGS
========================================================= */

router.get(
  '/league/:id/standings',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId =
        Number(req.params.id);

      if (!Number.isInteger(leagueId)) {
        return res.status(400).json({
          error: 'Invalid league ID'
        });
      }

      /*
       * Verify league membership before touching
       * the shared standings cache.
       *
       * The standings themselves are not user-specific,
       * but access to a private fantasy league is.
       */
      const membership =
        await prisma.fantasyTeam.findFirst({
          where: {
            leagueId,
            userId: req.user.id
          },
          select: {
            id: true
          }
        });

      if (!membership) {
        return res.status(403).json({
          error: 'You are not a member of this league'
        });
      }

      const cacheKey =
        `fantasy:standings:${leagueId}`;

      const standings =
        await cache.getOrSetJson(
          cacheKey,
          30,
          async () => {
            /*
             * Only execute these database reads on a
             * cache miss. All replicas share the Redis
             * cache and single-flight lock.
             */
            const [
              teams,
              matchups,
              weeklyScores
            ] = await Promise.all([
              prisma.fantasyTeam.findMany({
                where: {
                  leagueId
                },
                select: {
                  id: true,
                  name: true
                },
                orderBy: {
                  id: 'asc'
                }
              }),

              prisma.fantasyMatchup.findMany({
                where: {
                  leagueId,
                  isPlayoff: false,
                  weekNumber: { lte: FANTASY_REGULAR_SEASON_LAST_WEEK }
                },
                select: {
                  homeTeamId: true,
                  awayTeamId: true,
                  homeScore: true,
                  awayScore: true,
                  status: true
                }
              }),

              prisma.fantasyWeeklyScore.findMany({
                where: {
                  team: {
                    leagueId
                  },
                  weekNumber: { lte: FANTASY_REGULAR_SEASON_LAST_WEEK }
                },
                select: {
                  teamId: true,
                  points: true
                }
              })
            ]);

            const standingsByTeamId =
              new Map();

            for (const team of teams) {
              standingsByTeamId.set(
                team.id,
                {
                  teamId: team.id,
                  teamName: team.name,
                  wins: 0,
                  losses: 0,
                  ties: 0,
                  totalPoints: 0
                }
              );
            }

            /*
             * Accumulate total fantasy points.
             */
            for (const score of weeklyScores) {
              const standing =
                standingsByTeamId.get(
                  score.teamId
                );

              if (!standing) {
                continue;
              }

              standing.totalPoints +=
                Number(
                  score.points || 0
                );
            }

            /*
             * Accumulate completed matchup records.
             */
            for (const matchup of matchups) {
              if (
                matchup.status !== 'FINAL'
              ) {
                continue;
              }

              const home =
                standingsByTeamId.get(
                  matchup.homeTeamId
                );

              const away =
                standingsByTeamId.get(
                  matchup.awayTeamId
                );

              if (!home || !away) {
                continue;
              }

              const homeScore =
                Number(
                  matchup.homeScore || 0
                );

              const awayScore =
                Number(
                  matchup.awayScore || 0
                );

              if (
                homeScore >
                awayScore
              ) {
                home.wins++;
                away.losses++;
              } else if (
                homeScore <
                awayScore
              ) {
                home.losses++;
                away.wins++;
              } else {
                home.ties++;
                away.ties++;
              }
            }

            const result =
              Array.from(
                standingsByTeamId.values()
              );

            result.sort((a, b) => {
              if (
                b.wins !==
                a.wins
              ) {
                return (
                  b.wins -
                  a.wins
                );
              }

              if (
                b.ties !==
                a.ties
              ) {
                return (
                  b.ties -
                  a.ties
                );
              }

              if (b.totalPoints !== a.totalPoints) {
                return b.totalPoints - a.totalPoints;
              }
              return a.teamId - b.teamId;
            });

            const playoffQualifierCount = getFantasyPlayoffQualifierCount(result.length);
            return result.map((team, index) => ({
              ...team,
              playoffSeed: index < playoffQualifierCount ? index + 1 : null,
              playoffQualified: index < playoffQualifierCount
            }));
          },
          {
            lockTtlSeconds: 15,
            waitMs: 100,
            maxWaitMs: 3000
          }
        );

      res.json(
        Array.isArray(standings)
          ? standings
          : []
      );
    } catch (err) {
      console.error(
        'Fantasy standings error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error:
          'Failed to fetch standings'
      });
    }
  }
);

/* =========================================================
   MATCHUPS
========================================================= */

router.get(
  '/league/:id/matchups/:week',
  authenticateToken,
  async (req, res) => {
    try {
      const matchups =
        await prisma.fantasyMatchup.findMany({
          where: {
            leagueId:
              Number(req.params.id),
            weekNumber:
              Number(req.params.week)
          },
          include: {
            homeTeam: {
              select: {
                id: true,
                name: true
              }
            },
            awayTeam: {
              select: {
                id: true,
                name: true
              }
            }
          }
        });

      res.json(matchups);
    } catch (err) {
      res.status(500).json({
        error: 'Failed to fetch matchups'
      });
    }
  }
);

/* =========================================================
   TRANSACTIONS
========================================================= */

router.get(
  '/league/:id/transactions',
  authenticateToken,
  async (req, res) => {
    try {
      const transactions =
        await prisma.fantasyTransaction.findMany({
          where: {
            leagueId:
              Number(req.params.id)
          },
          orderBy: {
            createdAt: 'desc'
          },
          select: {
            id: true,
            leagueId: true,
            teamId: true,
            type: true,
            playerId: true,
            relatedTeamId: true,
            createdAt: true,
          
            team: {
              select: {
                id: true,
                name: true
              }
            },
          
            player: {
              select: FANTASY_PLAYER_SELECT
            }
          },
          take: 100
        });

      res.json(transactions);
    } catch (err) {
      res.status(500).json({
        error: 'Failed to fetch transactions'
      });
    }
  }
);

/* =========================================================
   SCORE WEEK
========================================================= */

router.post(
  '/league/:id/score-week',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId =
        Number(req.params.id);

      const weekNumber =
        Number(req.body.weekNumber);

      if (!weekNumber) {
        return res.status(400).json({
          error: 'weekNumber is required'
        });
      }

      const results =
        await fantasyStats.scoreLeagueWeek(
          leagueId,
          weekNumber
        );

      res.json(results);
    } catch (err) {
      console.error(
        'Score week error:',
        safeErrorMetadata(err)
      );

      res.status(500).json({
        error: 'Failed to score week'
      });
    }
  }
);

router.post(
  '/league/:id/generate-matchups',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId =
        Number(req.params.id);
      
      const weekNumber =
        Number(
          req.body.weekNumber || 1
        );
      
      if (
        !Number.isInteger(leagueId) ||
        !Number.isInteger(weekNumber) ||
        weekNumber < 1 ||
        weekNumber > 15
      ) {
        return res.status(400).json({
          error:
            'Regular-season matchup generation is limited to Weeks 1–15; playoff weeks are generated automatically.'
        });
      }
      
      const league =
        await prisma.fantasyLeague.findUnique({
          where: {
            id: leagueId
          }
        });
      
      if (!league) {
        return res.status(404).json({
          error: 'League not found.'
        });
      }
      
      if (
        league.ownerId !==
        req.user.id
      ) {
        return res.status(403).json({
          error:
            'Only the league owner can generate matchups.'
        });
      }
      
      const existing =
        await prisma.fantasyMatchup.count({
          where: {
            leagueId,
            weekNumber
          }
        });
      
      if (existing > 0) {
        return res.status(409).json({
          error:
            `Week ${weekNumber} matchups already exist.`,
          count: existing
        });
      }
      
      const matchups =
        await generateWeeklyMatchups(
          leagueId,
          weekNumber
        );

      res.json(matchups);
    } catch (err) {
      console.error(safeErrorMetadata(err));

      res.status(500).json({
        error:
          'Failed to generate matchups'
      });
    }
  }
);

/* =========================================================
   VALIDATE NUMBER OF STARTERS USED
========================================================= */

function validateCompleteStartingLineup(players) {
  const starters =
    players.filter(
      p => p.status === 'STARTER'
    );

  const counts = {
    QB: 0,
    RB: 0,
    WR: 0,
    TE: 0,
    K: 0,
    DST: 0
  };

  for (const player of starters) {
    const position =
      normalizePosition(
        player.player.position
      );

    if (counts[position] !== undefined) {
      counts[position]++;
    }
  }

  const flexUsed =
    Math.max(0, counts.RB - 2) +
    Math.max(0, counts.WR - 2) +
    Math.max(0, counts.TE - 1);

  if (counts.QB !== 1) {
    return 'You must start exactly 1 QB.';
  }

  if (counts.RB < 2) {
    return 'You must start at least 2 RBs.';
  }

  if (counts.WR < 2) {
    return 'You must start at least 2 WRs.';
  }

  if (counts.TE < 1) {
    return 'You must start at least 1 TE.';
  }

  if (counts.K !== 1) {
    return 'You must start exactly 1 K.';
  }

  if (counts.DST !== 1) {
    return 'You must start exactly 1 DST.';
  }

  if (flexUsed !== 1) {
    return 'You must use exactly 1 FLEX.';
  }

  if (starters.length !== 9) {
    return 'You must have exactly 9 starters.';
  }

  return null;
}

router.post(
  '/league/:id/trades',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);

      const {
        recipientTeamId,
        offeredPlayerIds,
        requestedPlayerIds
      } = req.body;

      const proposerTeam =
        await prisma.fantasyTeam.findFirst({
          where: {
            leagueId,
            userId: req.user.id
          }
        });

      if (!proposerTeam) {
        return res.status(404).json({
          error: 'Your fantasy team was not found.'
        });
      }

      const trade = await createTrade({
        leagueId,
        proposerTeamId: proposerTeam.id,
        recipientTeamId,
        offeredPlayerIds,
        requestedPlayerIds
      });

      res.status(201).json({
        success: true,
        trade
      });
    } catch (err) {
      console.error('Create trade error:', safeErrorMetadata(err));

      res.status(400).json({
        error: err.message || 'Failed to create trade.'
      });
    }
  }
);

router.get(
  '/league/:id/trades',
  authenticateToken,
  async (req, res) => {
    try {
      const leagueId = Number(req.params.id);

      const team =
        await prisma.fantasyTeam.findFirst({
          where: {
            leagueId,
            userId: req.user.id
          }
        });

      if (!team) {
        return res.status(404).json({
          error: 'Your fantasy team was not found.'
        });
      }

      const trades =
        await prisma.fantasyTrade.findMany({
          where: {
            leagueId,
            OR: [
              {
                proposerTeamId: team.id
              },
              {
                recipientTeamId: team.id
              }
            ]
          },
          orderBy: {
            createdAt: 'desc'
          },
          take: 100,
      
          select: {
            id: true,
            leagueId: true,
            proposerTeamId: true,
            recipientTeamId: true,
            status: true,
            createdAt: true,
            respondedAt: true,
            expiresAt: true,
      
            proposerTeam: {
              select: {
                id: true,
                name: true,
      
                user: {
                  select: {
                    id: true,
                    username: true
                  }
                }
              }
            },
      
            recipientTeam: {
              select: {
                id: true,
                name: true,
      
                user: {
                  select: {
                    id: true,
                    username: true
                  }
                }
              }
            },
      
            items: {
              select: {
                id: true,
                tradeId: true,
                playerId: true,
                fromTeamId: true,
                toTeamId: true,
      
                player: {
                  select: FANTASY_PLAYER_SELECT
                }
              }
            }
          }
        });

      res.json(trades);
    } catch (err) {
      console.error('Get trades error:', safeErrorMetadata(err));

      res.status(500).json({
        error: 'Failed to fetch trades.'
      });
    }
  }
);

router.post(
  '/trades/:id/accept',
  authenticateToken,
  async (req, res) => {
    try {
      const trade =
        await acceptTrade(
          Number(req.params.id),
          req.user.id
        );

      res.json({
        success: true,
        trade
      });
    } catch (err) {
      console.error('Accept trade error:', safeErrorMetadata(err));

      res.status(400).json({
        error: err.message || 'Failed to accept trade.'
      });
    }
  }
);

router.post(
  '/trades/:id/reject',
  authenticateToken,
  async (req, res) => {
    try {
      const trade =
        await rejectTrade(
          Number(req.params.id),
          req.user.id
        );

      res.json({
        success: true,
        trade
      });
    } catch (err) {
      console.error('Reject trade error:', safeErrorMetadata(err));

      res.status(400).json({
        error: err.message || 'Failed to reject trade.'
      });
    }
  }
);

router.post(
  '/trades/:id/cancel',
  authenticateToken,
  async (req, res) => {
    try {
      const trade =
        await cancelTrade(
          Number(req.params.id),
          req.user.id
        );

      res.json({
        success: true,
        trade
      });
    } catch (err) {
      console.error('Cancel trade error:', safeErrorMetadata(err));

      res.status(400).json({
        error: err.message || 'Failed to cancel trade.'
      });
    }
  }
);
  
module.exports = router;
