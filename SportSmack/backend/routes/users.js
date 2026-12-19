const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const sportsApi = require('../services/sportsApi');
const bcrypt = require('bcrypt');

const prisma = require('../lib/prisma');
const logger = require('../lib/logger');
const cache = require('../services/cache');
const { validateMediaUrlForUser } = require('../services/mediaUrls');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const { extractOwnedMediaObjectKey } = require('../lib/mediaDeletionPolicy');

async function mapWithConcurrency(
  items,
  concurrency,
  mapper
) {
  const results =
    new Array(items.length);

  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex++;

      if (index >= items.length) {
        return;
      }

      results[index] =
        await mapper(
          items[index],
          index
        );
    }
  }

  const workerCount =
    Math.min(
      concurrency,
      items.length
    );

  await Promise.all(
    Array.from(
      { length: workerCount },
      () => worker()
    )
  );

  return results;
}

// Protect all user routes
router.use(authMiddleware);

// @route   GET /api/users/search?q=...
// @desc    Search for users
router.get('/search', async (req, res) => {
  try {
    const { q } = req.query;
    if (!q) return res.json([]);

    const users = await prisma.user.findMany({
      where: {
        username: {
          contains: q
        },
        id: {
          not: req.user.id // Exclude self from search
        }
      },
      select: {
        id: true,
        username: true,
        created_at: true
      },
      take: 10
    });

    res.json(users);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error during search' });
  }
});

// @route   GET /api/users/requests
// @desc    Get pending friend requests for current user
router.get('/requests', async (req, res) => {
  try {
    const requests = await prisma.friendship.findMany({
      where: {
        friend_id: req.user.id,
        status: 'PENDING'
      },
      include: {
        user: {
          select: { id: true, username: true }
        }
      }
    });
    res.json(requests);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error fetching requests' });
  }
});

// @route   GET /api/users/:id
// @desc    Get user profile and relationship status
router.get('/:id', async (req, res) => {
  try {
    const targetUserId = parseInt(req.params.id);
    if (isNaN(targetUserId)) return res.status(400).json({ message: 'Invalid ID' });

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { 
        id: true, 
        username: true, 
        profile_pic: true,
        created_at: true,
        predictions_total: true,
        predictions_won: true,
        badges: true,
        teams: {
          include: { team: true }
        }
      }
    });

    if (!user) return res.status(404).json({ message: 'User not found' });

    // Determine relationship status if not self
    let relationship = 'NONE';
    if (targetUserId !== req.user.id) {
      const friendship = await prisma.friendship.findFirst({
        where: {
          OR: [
            { user_id: req.user.id, friend_id: targetUserId },
            { user_id: targetUserId, friend_id: req.user.id }
          ]
        }
      });

      if (friendship) {
        if (friendship.status === 'ACCEPTED') {
          relationship = 'ACCEPTED';
        } else {
          // It's pending. But who sent it?
          relationship = friendship.user_id === req.user.id ? 'PENDING_SENT' : 'PENDING_RECEIVED';
        }
      }
    } else {
      relationship = 'SELF';
    }

    res.json({ ...user, relationship });
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error fetching user' });
  }
});

// @route   GET /api/users/:id/activity
// @desc    Get posts visible on a user's profile activity tab
router.get('/:id/activity', async (req, res) => {
  try {
    const targetUserId = Number.parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(targetUserId) || targetUserId < 1) {
      return res.status(400).json({ message: 'Invalid ID' });
    }

    const { canViewPost } = require('../services/postPrivacy');
    if (!(await canViewPost(req.user.id, { user_id: targetUserId }))) {
      return res.json({ posts: [], nextCursor: null });
    }

    const take = Math.min(
      Math.max(Number.parseInt(req.query.limit, 10) || 15, 1),
      30
    );
    const query = {
      where: {
        user_id: targetUserId,
        content: { not: { startsWith: '[FORUM:' } }
      },
      take,
      orderBy: { id: 'desc' },
      include: {
        user: {
          select: { id: true, username: true, profile_pic: true }
        },
        likes: {
          where: { user_id: req.user.id },
          select: { id: true }
        },
        _count: {
          select: { likes: true, comments: true }
        }
      }
    };

    if (req.query.cursor) {
      const cursor = Number.parseInt(req.query.cursor, 10);
      if (!Number.isSafeInteger(cursor) || cursor < 1) {
        return res.status(400).json({ message: 'Invalid cursor' });
      }
      query.cursor = { id: cursor };
      query.skip = 1;
    }

    const posts = await prisma.post.findMany(query);
    const formattedPosts = posts.map(post => ({
      ...post,
      hasLiked: post.likes.length > 0,
      canDelete: post.user_id === req.user.id,
      likes: undefined
    }));

    return res.json({
      posts: formattedPosts,
      nextCursor: posts.length === take ? posts[posts.length - 1].id : null
    });
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "PROFILE ACTIVITY ERROR");
    return res.status(500).json({ message: 'Unable to load profile activity.' });
  }
});

// @route   GET /api/users/:id/friends
// @desc    Get user's accepted friends
router.get('/:id/friends', async (req, res) => {
  try {
    const targetUserId = parseInt(req.params.id);
    if (isNaN(targetUserId)) return res.status(400).json({ message: 'Invalid ID' });

    const friendships = await prisma.friendship.findMany({
      where: {
        status: 'ACCEPTED',
        OR: [
          { user_id: targetUserId },
          { friend_id: targetUserId }
        ]
      },
      include: {
        user: { select: { id: true, username: true, profile_pic: true } },
        friend: { select: { id: true, username: true, profile_pic: true } }
      }
    });

    const friendsList = friendships.map(f => 
      f.user_id === targetUserId ? f.friend : f.user
    );

    res.json(friendsList);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error fetching friends' });
  }
});

// @route   POST /api/users/:id/friend
// @desc    Send a friend request
router.post('/:id/friend', async (req, res) => {
  try {
    const targetUserId = parseInt(req.params.id, 10);

    if (
      Number.isNaN(targetUserId) ||
      targetUserId === req.user.id
    ) {
      return res.status(400).json({
        message: 'Invalid operation'
      });
    }

    // Make sure the target user exists.
    const targetUser = await prisma.user.findUnique({
      where: {
        id: targetUserId
      },
      select: {
        id: true,
        username: true
      }
    });

    if (!targetUser) {
      return res.status(404).json({
        message: 'User not found'
      });
    }

    // Do not allow friend requests between blocked users.
    const block = await prisma.block.findFirst({
      where: {
        OR: [
          {
            blockerId: req.user.id,
            blockedId: targetUserId
          },
          {
            blockerId: targetUserId,
            blockedId: req.user.id
          }
        ]
      }
    });

    if (block) {
      return res.status(403).json({
        message: 'You cannot send a friend request to this user.'
      });
    }

    // Check if a relationship already exists.
    const existing = await prisma.friendship.findFirst({
      where: {
        OR: [
          {
            user_id: req.user.id,
            friend_id: targetUserId
          },
          {
            user_id: targetUserId,
            friend_id: req.user.id
          }
        ]
      }
    });

    if (existing) {
      return res.status(400).json({
        message: 'Relationship already exists'
      });
    }

    const friendship = await prisma.friendship.create({
      data: {
        user_id: req.user.id,
        friend_id: targetUserId,
        status: 'PENDING'
      }
    });

    // Notify the recipient.
    await prisma.notification.create({
      data: {
        user_id: targetUserId,
        type: 'FRIEND_REQUEST',
        message: `${req.user.username} sent you a friend request.`
      }
    });

    return res.status(201).json(friendship);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "SEND FRIEND REQUEST ERROR");

    return res.status(500).json({
      message: 'Server error sending request'
    });
  }
});

// @route   PUT /api/users/:id/friend
// @desc    Accept a friend request
router.put('/:id/friend', async (req, res) => {
  try {
    const targetUserId = parseInt(req.params.id, 10);

    if (Number.isNaN(targetUserId)) {
      return res.status(400).json({
        message: 'Invalid ID'
      });
    }

    // Find the pending request sent by the target user.
    const request = await prisma.friendship.findFirst({
      where: {
        user_id: targetUserId,
        friend_id: req.user.id,
        status: 'PENDING'
      }
    });

    if (!request) {
      return res.status(404).json({
        message: 'Friend request not found'
      });
    }

    const updated = await prisma.friendship.update({
      where: {
        id: request.id
      },
      data: {
        status: 'ACCEPTED'
      }
    });

    // Notify the original requester.
    await prisma.notification.create({
      data: {
        user_id: targetUserId,
        type: 'FRIEND_ACCEPTED',
        message: `${req.user.username} accepted your friend request.`
      }
    });

    return res.json(updated);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "ACCEPT FRIEND REQUEST ERROR");

    return res.status(500).json({
      message: 'Server error accepting request'
    });
  }
});

// @route   DELETE /api/users/:id/friend
// @desc    Remove a friend or cancel/decline a request
router.delete('/:id/friend', async (req, res) => {
  try {
    const targetUserId = parseInt(req.params.id);
    if (isNaN(targetUserId)) return res.status(400).json({ message: 'Invalid ID' });

    const existing = await prisma.friendship.findFirst({
      where: {
        OR: [
          { user_id: req.user.id, friend_id: targetUserId },
          { user_id: targetUserId, friend_id: req.user.id }
        ]
      }
    });

    if (!existing) {
      return res.status(404).json({ message: 'Relationship not found' });
    }

    await prisma.friendship.delete({
      where: { id: existing.id }
    });

    res.json({ message: 'Relationship deleted' });
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error deleting relationship' });
  }
});

// @route   POST /api/users/me/teams
// @desc    Save favorite teams for the authenticated user
router.post('/me/teams', async (req, res) => {
  try {
    const { teamIds } = req.body;
    
    if (!Array.isArray(teamIds)) {
      return res.status(400).json({ message: 'teamIds must be an array' });
    }

    // Since we use composite primary keys, Prisma will enforce uniqueness.
    // However, to do a bulk insert or replace, we first clear existing, or just insert new ones.
    // Usually, onboarding is a one-time setup, so we can just create them.
    // Or, for safety, clear existing user's teams and insert the new ones.
    
    await prisma.userTeam.deleteMany({
      where: { user_id: req.user.id }
    });

    const data = teamIds.map(team_id => ({
      user_id: req.user.id,
      team_id: parseInt(team_id)
    }));

    await prisma.userTeam.createMany({
      data,
      skipDuplicates: true // Just in case the frontend sends duplicates in the array
    });

    // Award Badge: "Team Superfan"
    const hasBadge = await prisma.userBadge.findFirst({
      where: { user_id: req.user.id, badge_name: 'Team Superfan' }
    });
    if (!hasBadge) {
      await prisma.userBadge.create({
        data: {
          user_id: req.user.id,
          badge_name: 'Team Superfan',
          icon: '⭐',
          description: 'Followed your first set of favorite teams!'
        }
      });
      await prisma.notification.create({
        data: {
          user_id: req.user.id,
          type: 'BADGE',
          message: 'You earned a new badge: Team Superfan!'
        }
      });
    }

    res.status(200).json({ message: 'Teams saved successfully' });
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error saving teams' });
  }
});

// @route   GET /api/users/feed/news
// @desc    Get news for all followed teams
router.get('/feed/news', async (req, res) => {
  try {
    const userTeams =
      await prisma.userTeam.findMany({
        where: {
          user_id: req.user.id
        },
        select: {
          team: {
            select: {
              id: true,
              city: true,
              name: true,
              sport: true
            }
          }
        }
      });

    if (!userTeams.length) {
      return res.json([]);
    }

    const teamNewsResults =
      await mapWithConcurrency(
        userTeams,
        4,
        async ({ team }) => {
          try {
            const sportKey =
              (team.sport || '').toLowerCase();

            let mapping =
              sportsApi.LEAGUE_MAP[sportKey];

            let espnDetails = null;

            if (mapping) {
              espnDetails =
                await sportsApi.getTeamDetails(
                  mapping.sport,
                  mapping.league,
                  team.name,
                  team.city
                );
            }

            if (!espnDetails) {
              for (
                const key of Object.keys(
                  sportsApi.LEAGUE_MAP
                )
              ) {
                const candidate =
                  sportsApi.LEAGUE_MAP[key];

                if (
                  candidate.sport !==
                  sportKey
                ) {
                  continue;
                }

                const details =
                  await sportsApi.getTeamDetails(
                    candidate.sport,
                    candidate.league,
                    team.name,
                    team.city
                  );

                if (details) {
                  espnDetails = details;
                  mapping = candidate;
                  break;
                }
              }
            }

            if (!espnDetails || !mapping) {
              return [];
            }

            const teamNews =
              await sportsApi.getTeamNews(
                mapping.sport,
                mapping.league,
                espnDetails.espnId
              );

            return (teamNews || []).map(article => ({
              id:
                `news_${article.id || `${team.id}_${article.published}`}`,
              type: 'news',
              teamId: team.id,
              teamName: team.name,
              teamCity: team.city,
              headline:
                article.headline || '',
              description:
                article.description || '',
              published:
                article.published ||
                new Date().toISOString(),
              image:
                article.images?.[0]?.url ||
                null,
              link:
                article.links?.web?.href ||
                '#'
            }));
          } catch (error) {
            logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");

            return [];
          }
        }
      );

    const uniqueNews = [];
    const seen = new Set();

    for (const teamNews of teamNewsResults) {
      for (const item of teamNews) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          uniqueNews.push(item);
        }
      }
    }

    uniqueNews.sort(
      (a, b) =>
        new Date(b.published || 0).getTime() -
        new Date(a.published || 0).getTime()
    );

    return res.json(
      uniqueNews.slice(0, 30)
    );
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "Server error fetching news feed");

    return res.status(500).json({
      message:
        'Server error fetching news feed'
    });
  }
});

// @route   PUT /api/users/me
// @desc    Update user profile (profile picture, password)
router.put('/me', async (req, res) => {
  try {
    const { profile_pic, password, postPrivacy } = req.body;
    let updateData = {};

    if (postPrivacy !== undefined) {
      if (!['FRIENDS_ONLY', 'PUBLIC'].includes(postPrivacy)) {
        return res.status(400).json({
          message: 'postPrivacy must be FRIENDS_ONLY or PUBLIC.'
        });
      }
      updateData.postPrivacy = postPrivacy;
    }

    if (profile_pic !== undefined) {
      const validation = validateMediaUrlForUser(
        profile_pic,
        req.user.id
      );

      if (!validation.valid) {
        return res.status(400).json({
          message: 'Invalid profile image URL or image does not belong to this account.'
        });
      }

      updateData.profile_pic = validation.value;
    }

    if (password) {
      const salt = await bcrypt.genSalt(10);
      updateData.password_hash = await bcrypt.hash(password, salt);
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: updateData,
      select: { id: true, username: true, email: true, profile_pic: true, postPrivacy: true }
    });

    res.json(updatedUser);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error updating profile' });
  }
});

// @route   GET /api/users/me/deletion-preview
// @desc    Show the content and shared leagues affected by account deletion.
router.get('/me/deletion-preview', async (req, res) => {
  try {
    const userId = req.user.id;
    const [
      user,
      posts,
      comments,
      gameMessages,
      fantasyLeagues,
      bracketLeagues,
      fantasyTeams
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true }
      }),
      prisma.post.count({ where: { user_id: userId } }),
      prisma.comment.count({ where: { user_id: userId } }),
      prisma.gameMessage.count({ where: { userId } }),
      prisma.fantasyLeague.findMany({
        where: { ownerId: userId },
        select: {
          id: true,
          name: true,
          status: true,
          teams: {
            where: { userId: { not: userId } },
            select: {
              userId: true,
              user: { select: { username: true } }
            }
          }
        },
        orderBy: { createdAt: 'asc' }
      }),
      prisma.bracketLeague.findMany({
        where: { ownerId: userId },
        select: {
          id: true,
          name: true,
          picks: {
            where: { userId: { not: userId } },
            select: {
              userId: true,
              user: { select: { username: true } }
            }
          }
        },
        orderBy: { createdAt: 'asc' }
      }),
      prisma.fantasyTeam.findMany({
        where: { userId },
        select: {
          id: true,
          leagueId: true,
          league: {
            select: { name: true, status: true }
          }
        }
      })
    ]);

    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    return res.json({
      username: user.username,
      authoredContent: { posts, comments, gameMessages },
      fantasyLeagues: fantasyLeagues.map(league => ({
        id: league.id,
        name: league.name,
        status: league.status,
        eligibleMembers: Array.from(
          new Map(league.teams.map(team => [
            team.userId,
            { id: team.userId, username: team.user.username }
          ])).values()
        )
      })),
      bracketLeagues: bracketLeagues.map(league => ({
        id: league.id,
        name: league.name,
        eligibleMembers: Array.from(
          new Map(league.picks.map(pick => [
            pick.userId,
            { id: pick.userId, username: pick.user.username }
          ])).values()
        )
      })),
      fantasyTeamBlockers: fantasyTeams
        .filter(team => team.league.status !== 'PREDRAFT')
        .map(team => ({
          leagueId: team.leagueId,
          leagueName: team.league.name,
          status: team.league.status
        }))
    });
  } catch (error) {
    logger.error(
      { error: safeErrorMetadata(error) },
      'Account deletion preview failed'
    );
    return res.status(500).json({
      message: 'Unable to load account deletion details.'
    });
  }
});

// @route   DELETE /api/users/me
// @desc    Re-authenticate, transfer owned leagues, remove authored content, and delete the account.
router.delete('/me', async (req, res) => {
  try {
    const userId = req.user.id;
    const { password, confirmation, fantasyTransfers, bracketTransfers } = req.body || {};

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, password_hash: true, profile_pic: true }
    });

    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    if (confirmation !== user.username) {
      return res.status(400).json({
        message: 'Type your exact username to confirm account deletion.',
        code: 'USERNAME_CONFIRMATION_REQUIRED'
      });
    }

    if (typeof password !== 'string' || !password) {
      return res.status(400).json({
        message: 'Enter your current password to delete your account.',
        code: 'PASSWORD_REQUIRED'
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({
        message: 'The current password is incorrect.',
        code: 'INVALID_PASSWORD'
      });
    }

    const { validateOwnershipTransfers } = require('../lib/accountDeletionPolicy');

    await prisma.$transaction(async tx => {
      // Re-read ownership and membership inside the transaction so a stale
      // preview cannot authorize transfer to someone who has since left.
      const [ownedFantasyLeagues, ownedBracketLeagues, fantasyTeams] =
        await Promise.all([
          tx.fantasyLeague.findMany({
            where: { ownerId: userId },
            select: {
              id: true,
              name: true,
              teams: {
                where: { userId: { not: userId } },
                select: { userId: true }
              }
            }
          }),
          tx.bracketLeague.findMany({
            where: { ownerId: userId },
            select: {
              id: true,
              name: true,
              picks: {
                where: { userId: { not: userId } },
                select: { userId: true }
              }
            }
          }),
          tx.fantasyTeam.findMany({
            where: { userId },
            select: {
              id: true,
              leagueId: true,
              league: { select: { name: true, status: true } }
            }
          })
        ]);

      const fantasyAssignments = validateOwnershipTransfers({
        leagues: ownedFantasyLeagues,
        transfers: fantasyTransfers || [],
        currentUserId: userId,
        leagueType: 'fantasy'
      });
      const bracketAssignments = validateOwnershipTransfers({
        leagues: ownedBracketLeagues,
        transfers: bracketTransfers || [],
        currentUserId: userId,
        leagueType: 'bracket'
      });

      const nonPredraftTeams = fantasyTeams.filter(
        team => team.league.status !== 'PREDRAFT'
      );
      if (nonPredraftTeams.length) {
        const error = new Error(
          'You still have a fantasy team in a league that has started. Leave or resolve those team memberships before deleting your account.'
        );
        error.status = 409;
        error.code = 'ACTIVE_FANTASY_MEMBERSHIP';
        throw error;
      }

      const teamIds = fantasyTeams.map(team => team.id);
      if (teamIds.length) {
        const [
          draftPicks,
          matchups,
          transactions,
          waiverClaims,
          trades
        ] = await Promise.all([
          tx.fantasyDraftPick.count({ where: { teamId: { in: teamIds } } }),
          tx.fantasyMatchup.count({
            where: {
              OR: [
                { homeTeamId: { in: teamIds } },
                { awayTeamId: { in: teamIds } }
              ]
            }
          }),
          tx.fantasyTransaction.count({ where: { teamId: { in: teamIds } } }),
          tx.fantasyWaiverClaim.count({ where: { teamId: { in: teamIds } } }),
          tx.fantasyTrade.count({
            where: {
              OR: [
                { proposerTeamId: { in: teamIds } },
                { recipientTeamId: { in: teamIds } }
              ]
            }
          })
        ]);

        if (draftPicks || matchups || transactions || waiverClaims || trades) {
          const error = new Error(
            'Your fantasy team has draft or season activity that must be resolved before account deletion. Shared leagues have not been changed.'
          );
          error.status = 409;
          error.code = 'FANTASY_TEAM_ACTIVITY';
          throw error;
        }
      }

      for (const assignment of fantasyAssignments) {
        const membership = await tx.fantasyTeam.findFirst({
          where: {
            leagueId: assignment.leagueId,
            userId: assignment.newOwnerId
          },
          select: { id: true }
        });
        if (!membership) {
          const error = new Error('A selected fantasy league owner is no longer a member. Refresh the deletion page and choose another member.');
          error.status = 409;
          error.code = 'NEW_OWNER_NOT_MEMBER';
          throw error;
        }

        const updated = await tx.fantasyLeague.updateMany({
          where: { id: assignment.leagueId, ownerId: userId },
          data: { ownerId: assignment.newOwnerId }
        });
        if (updated.count !== 1) {
          const error = new Error('A fantasy league changed ownership while deletion was being processed. Refresh and try again.');
          error.status = 409;
          error.code = 'LEAGUE_OWNERSHIP_CHANGED';
          throw error;
        }
      }

      for (const assignment of bracketAssignments) {
        const membership = await tx.bracketPick.findFirst({
          where: {
            leagueId: assignment.leagueId,
            userId: assignment.newOwnerId
          },
          select: { id: true }
        });
        if (!membership) {
          const error = new Error('A selected bracket league owner is no longer a participant. Refresh the deletion page and choose another participant.');
          error.status = 409;
          error.code = 'NEW_OWNER_NOT_MEMBER';
          throw error;
        }

        const updated = await tx.bracketLeague.updateMany({
          where: { id: assignment.leagueId, ownerId: userId },
          data: { ownerId: assignment.newOwnerId }
        });
        if (updated.count !== 1) {
          const error = new Error('A bracket league changed ownership while deletion was being processed. Refresh and try again.');
          error.status = 409;
          error.code = 'LEAGUE_OWNERSHIP_CHANGED';
          throw error;
        }
      }

      const authoredPosts = await tx.post.findMany({
        where: { user_id: userId },
        select: { id: true, image_url: true }
      });

      // Capture only R2 objects whose origin and owner-scoped key match this
      // account. The outbox has no User FK, so it survives account deletion.
      const workerUrl = process.env.MEDIA_WORKER_URL || '';
      const mediaObjects = new Map();
      const profileObjectKey = extractOwnedMediaObjectKey(
        user.profile_pic,
        userId,
        workerUrl
      );
      if (profileObjectKey) mediaObjects.set(profileObjectKey, 'profile');

      for (const post of authoredPosts) {
        const objectKey = extractOwnedMediaObjectKey(
          post.image_url,
          userId,
          workerUrl
        );
        if (objectKey) mediaObjects.set(objectKey, 'post');
      }

      if (mediaObjects.size) {
        await tx.mediaDeletionJob.createMany({
          data: Array.from(mediaObjects, ([objectKey, purpose]) => ({
            objectKey,
            userId,
            purpose
          })),
          skipDuplicates: true
        });
      }
      const postIds = authoredPosts.map(post => post.id);
      const commentWhere = postIds.length
        ? { OR: [{ user_id: userId }, { post_id: { in: postIds } }] }
        : { user_id: userId };
      const likeWhere = postIds.length
        ? { OR: [{ user_id: userId }, { post_id: { in: postIds } }] }
        : { user_id: userId };

      // Remove authored posts/comments/messages and their dependent reactions.
      await tx.comment.deleteMany({ where: commentWhere });
      await tx.like.deleteMany({ where: likeWhere });
      await tx.post.deleteMany({ where: { user_id: userId } });
      await tx.gameMessage.deleteMany({ where: { userId } });

      // PREDRAFT teams without picks, matchups, trades, waivers, or
      // transactions can be removed without damaging league history.
      if (teamIds.length) {
        await tx.fantasyTeam.deleteMany({ where: { id: { in: teamIds } } });
      }
      await tx.bracketPick.deleteMany({ where: { userId } });

      await tx.friendship.deleteMany({
        where: { OR: [{ user_id: userId }, { friend_id: userId }] }
      });
      await tx.userTeam.deleteMany({ where: { user_id: userId } });
      await tx.userBadge.deleteMany({ where: { user_id: userId } });
      await tx.notification.deleteMany({ where: { user_id: userId } });
      await tx.report.deleteMany({ where: { reporterId: userId } });
      await tx.report.updateMany({
        where: { resolvedBy: userId },
        data: { resolvedBy: null }
      });
      await tx.invitation.updateMany({
        where: { createdById: userId },
        data: { createdById: null }
      });

      await tx.user.delete({ where: { id: userId } });
    });

    res.clearCookie('smack_auth', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
    });

    return res.json({ message: 'Account deleted successfully.' });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({
        message: error.message,
        code: error.code || 'ACCOUNT_DELETION_BLOCKED'
      });
    }

    logger.error(
      { error: safeErrorMetadata(error) },
      'Account deletion failed'
    );
    return res.status(500).json({
      message: 'Unable to delete account.'
    });
  }
});

// @route   GET /api/users/me/badges
// @desc    Get current user's badges
router.get('/me/badges', async (req, res) => {
  try {
    const badges = await prisma.userBadge.findMany({
      where: { user_id: req.user.id },
      orderBy: { created_at: 'desc' }
    });
    res.json(badges);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error fetching badges' });
  }
});

// @route   GET /api/users/:id/badges
// @desc    Get any user's badges
router.get('/:id/badges', async (req, res) => {
  try {
    const targetUserId = parseInt(req.params.id);
    if (isNaN(targetUserId)) return res.status(400).json({ message: 'Invalid ID' });

    const badges = await prisma.userBadge.findMany({
      where: { user_id: targetUserId },
      orderBy: { created_at: 'desc' }
    });
    res.json(badges);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");
    res.status(500).json({ message: 'Server error fetching badges' });
  }
});

// @route   GET /api/users/me/notifications
// @desc    Get notifications
// @route   GET /api/users/me/notifications
// @desc    Get recent notifications and unread count
router.get('/me/notifications', async (req, res) => {
  try {
    const [notifications, unreadCount] =
      await Promise.all([
        prisma.notification.findMany({
          where: {
            user_id: req.user.id
          },
          orderBy: {
            created_at: 'desc'
          },
          take: 50,
          select: {
            id: true,
            user_id: true,
            type: true,
            message: true,
            read: true,
            created_at: true
          }
        }),
    
        prisma.notification.count({
          where: {
            user_id: req.user.id,
            read: false
          }
        })
      ]);

    return res.json({
      notifications,
      unreadCount
    });
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, "FETCH NOTIFICATIONS ERROR");

    return res.status(500).json({
      message:
        'Server error fetching notifications'
    });
  }
});

// @route   PUT /api/users/me/notifications/:id/read
// @desc    Mark one notification as read
router.put(
  '/me/notifications/:id/read',
  async (req, res) => {
    try {
      const notificationId =
        parseInt(req.params.id, 10);

      if (Number.isNaN(notificationId)) {
        return res.status(400).json({
          message: 'Invalid notification ID'
        });
      }

      const notification =
        await prisma.notification.findFirst({
          where: {
            id: notificationId,
            user_id: req.user.id
          }
        });

      if (!notification) {
        return res.status(404).json({
          message: 'Notification not found'
        });
      }

      const updated =
        await prisma.notification.update({
          where: {
            id: notification.id
          },
          data: {
            read: true
          }
        });

      return res.json(updated);
    } catch (error) {
      logger.error({ error: safeErrorMetadata(error) }, "MARK NOTIFICATION READ ERROR");

      return res.status(500).json({
        message:
          'Server error marking notification as read'
      });
    }
  }
);

// @route   PUT /api/users/me/notifications/read
// @desc    Mark all notifications as read
router.put(
  '/me/notifications/read',
  async (req, res) => {
    try {
      const result =
        await prisma.notification.updateMany({
          where: {
            user_id: req.user.id,
            read: false
          },
          data: {
            read: true
          }
        });

      return res.json({
        success: true,
        updated: result.count
      });
    } catch (error) {
      logger.error({ error: safeErrorMetadata(error) }, "MARK ALL NOTIFICATIONS READ ERROR");

      return res.status(500).json({
        message:
          'Server error updating notifications'
      });
    }
  }
);

// @route   GET /api/users/me/teams/details
// @desc    Get detailed schedule and stats for all followed teams
router.get(
  '/me/teams/details',
  authMiddleware,
  async (req, res) => {
    try {
      const cacheKey =
        `user_team_details_${req.user.id}`;

      const teamDetailsList =
        await cache.getOrSetJson(
          cacheKey,
          30,
          async () => {
            const userTeams =
              await prisma.userTeam.findMany({
                where: {
                  user_id: req.user.id
                },
                select: {
                  team: {
                    select: {
                      id: true,
                      name: true,
                      city: true,
                      logo_url: true,
                      sport: true
                    }
                  }
                }
              });

            if (!userTeams.length) {
              return [];
            }

            /*
             * Reuse the same scoreboard promise when
             * multiple followed teams belong to the
             * same league.
             */
            const scoreboardPromises =
              new Map();

            const getScoreboard =
              leagueKey => {
                if (
                  !scoreboardPromises.has(
                    leagueKey
                  )
                ) {
                  scoreboardPromises.set(
                    leagueKey,
                    sportsApi.getScoreboard(
                      leagueKey
                    )
                  );
                }

                return scoreboardPromises.get(
                  leagueKey
                );
              };

            return mapWithConcurrency(
              userTeams,
              4,
              async ({ team }) => {
                try {
                  let leagueKey = '';
                  let mapping = null;
                  let espnDetails = null;

                  const sportKey =
                    (
                      team.sport ||
                      ''
                    ).toLowerCase();

                  /*
                   * Direct league mapping.
                   */
                  if (
                    sportsApi.LEAGUE_MAP[
                      sportKey
                    ]
                  ) {
                    const m =
                      sportsApi.LEAGUE_MAP[
                        sportKey
                      ];

                    const details =
                      await sportsApi.getTeamDetails(
                        m.sport,
                        m.league,
                        team.name,
                        team.city
                      );

                    if (details) {
                      espnDetails =
                        details;
                      mapping = m;
                      leagueKey =
                        sportKey;
                    }
                  } else if (
                    sportKey === 'college'
                  ) {
                    /*
                     * Preserve existing college
                     * sidebar behavior.
                     */
                    const m =
                      sportsApi.LEAGUE_MAP[
                        'ncaam'
                      ];

                    const details =
                      await sportsApi.getTeamDetails(
                        m.sport,
                        m.league,
                        team.name,
                        team.city
                      );

                    if (details) {
                      espnDetails =
                        details;
                      mapping = m;
                      leagueKey =
                        'ncaam';
                    }
                  } else {
                    /*
                     * Fallback for generic sports.
                     */
                    for (
                      const key of Object.keys(
                        sportsApi.LEAGUE_MAP
                      )
                    ) {
                      const m =
                        sportsApi.LEAGUE_MAP[
                          key
                        ];

                      if (
                        m.sport !==
                        sportKey
                      ) {
                        continue;
                      }

                      const details =
                        await sportsApi.getTeamDetails(
                          m.sport,
                          m.league,
                          team.name,
                          team.city
                        );

                      if (details) {
                        espnDetails =
                          details;
                        mapping = m;
                        leagueKey =
                          key;
                        break;
                      }
                    }
                  }

                  if (
                    !espnDetails ||
                    !mapping
                  ) {
                    return null;
                  }

                  const schedule =
                    await sportsApi.getTeamSchedule(
                      mapping.sport,
                      mapping.league,
                      espnDetails.espnId
                    );

                  /*
                   * Only request each league's
                   * scoreboard once per endpoint
                   * execution.
                   */
                  const scoreboard =
                    await getScoreboard(
                      leagueKey
                    );

                  if (
                    schedule?.todayGame
                  ) {
                    const liveGame =
                      scoreboard.find(
                        game =>
                          game.id ===
                          schedule.todayGame.id
                      );

                    if (liveGame) {
                      schedule.todayGame.homeTeam.score =
                        liveGame.homeTeam.score;

                      schedule.todayGame.awayTeam.score =
                        liveGame.awayTeam.score;

                      schedule.todayGame.status =
                        liveGame.status;
                    }
                  }

                  return {
                    id: team.id,
                    name: team.name,
                    city: team.city,
                    logo_url:
                      team.logo_url,
                    color:
                      espnDetails.color,
                    leagueKey,
                    schedule: {
                      todayGame:
                        schedule?.todayGame ||
                        null,
                      nextGame:
                        schedule?.nextGame ||
                        null
                    }
                  };
                } catch (error) {
                  logger.error({ error: safeErrorMetadata(error) }, "User route operation failed");

                  return null;
                }
              }
            ).then(results =>
              results.filter(Boolean)
            );
          }
        );

      return res.json(
        teamDetailsList
      );
    } catch (error) {
      logger.error({ error: safeErrorMetadata(error) }, "Error fetching team details");

      return res.status(500).json({
        message:
          'Server error fetching team details'
      });
    }
  }
);

module.exports = router;
