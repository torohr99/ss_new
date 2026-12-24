const jwt = require('jsonwebtoken');
const sportsApi = require('../services/sportsApi');
const gameAI = require('../services/gameAI');
const liveGameEngine = require('../services/liveGameEngine');

const prisma = require('../lib/prisma');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const cache = require('../services/cache');

async function userFollowsGameTeam(
  userId,
  competitors
) {
  if (
    !Array.isArray(competitors) ||
    competitors.length === 0
  ) {
    return {
      follows: false,
      teamId: null,
      team: null
    };
  }

  const cacheKey =
    `user_followed_teams_${userId}`;

  const userTeams =
    await cache.getOrSetJson(
      cacheKey,
      30,
      async () => {
        return prisma.userTeam.findMany({
          where: {
            user_id: userId
          },
          select: {
            team: {
              select: {
                id: true,
                name: true,
                city: true,
                abbreviation: true
              }
            }
          }
        });
      }
    );

  for (
    const competitor of competitors
  ) {
    const espnTeamName = (
      competitor.team?.displayName ||
      competitor.team?.name ||
      competitor.team?.shortDisplayName ||
      ''
    ).toLowerCase();

    const espnShortName = (
      competitor.team?.name ||
      competitor.team?.shortDisplayName ||
      ''
    ).toLowerCase();

    for (
      const ut of userTeams
    ) {
      const team =
        ut.team;

      if (!team) {
        continue;
      }

      const dbTeamName =
        (team.name || '').toLowerCase();

      const dbCityName =
        (team.city || '').toLowerCase();

      const dbAbbreviation =
        (team.abbreviation || '').toLowerCase();

      const nameMatch =
        (
          dbTeamName &&
          espnTeamName.includes(
            dbTeamName
          )
        ) ||
        (
          dbTeamName &&
          espnShortName.includes(
            dbTeamName
          )
        );

      const cityMatch =
        dbCityName &&
        espnTeamName.includes(
          dbCityName
        );

      const abbreviationMatch =
        dbAbbreviation &&
        espnShortName.includes(
          dbAbbreviation
        );

      if (
        nameMatch ||
        cityMatch ||
        abbreviationMatch
      ) {
        return {
          follows: true,
          teamId: team.id,
          team,
          competitorId: String(
            competitor.team?.id ||
            competitor.id ||
            ''
          )
        };
      }
    }
  }

  return {
    follows: false,
    teamId: null,
    team: null
  };
}

// Helper to parse cookies from handshake
function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach(cookie => {
    let parts = cookie.split('=');
    list[parts.shift().trim()] = decodeURI(parts.join('='));
  });
  return list;
}

module.exports = function(io) {
  // Middleware to authenticate socket
  io.use(async (socket, next) => {
    socket.data = socket.data || {};
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      let token = cookies.smack_auth;
      const nativeAccessToken = socket.handshake.auth?.accessToken;
      if (!token && typeof nativeAccessToken === 'string') token = nativeAccessToken;
      
      if (!token) {
        return next(new Error('Authentication error'));
      }
      if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET is not configured');
      }

      if (!process.env.JWT_SECRET) {
        console.error('JWT_SECRET is not configured');
        return next(new Error('Server authentication configuration error'));
      }
      
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (nativeAccessToken && decoded.typ !== 'mobile_access') {
        return next(new Error('Authentication error'));
      }
      if (decoded.typ === 'mobile_access') {
        const activeSession = await prisma.mobileSession.findFirst({
          where: {
            id: decoded.sid,
            userId: decoded.id,
            revokedAt: null,
            expiresAt: { gt: new Date() }
          }
        });
        if (!activeSession) return next(new Error('Authentication error'));
        socket.data.mobileAccessExpiresAt = decoded.exp * 1000;
      }
      const user = await prisma.user.findUnique({
        where: {
          id: decoded.id
        },
        select: {
          id: true,
          username: true
        }
      });

      if (!user) {
        console.error('Socket auth error: User not found in DB', decoded.id);
        return next(new Error('User not found'));
      }

      socket.user = user;
      next();
    } catch (err) {
      console.error('Socket auth error CAUGHT:', safeErrorMetadata(err));
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    socket.data = socket.data || {};
    if (socket.data.mobileAccessExpiresAt) {
      const remaining = Math.max(0, socket.data.mobileAccessExpiresAt - Date.now());
      const expiryTimer = setTimeout(() => socket.disconnect(true), remaining);
      expiryTimer.unref?.();
      socket.once('disconnect', () => clearTimeout(expiryTimer));
    }
    const socketRate = {
      messages: [],
      polls: [],
      votes: []
    };
    
    const checkSocketRate = (
      bucket,
      max,
      windowMs
    ) => {
      const now = Date.now();
    
      socketRate[bucket] =
        socketRate[bucket].filter(
          time =>
            now - time < windowMs
        );
    
      if (
        socketRate[bucket].length >= max
      ) {
        return false;
      }
    
      socketRate[bucket].push(now);
    
      return true;
    };

    socket.on('join_game', async (data, callback) => {
      const league = String(data.league || '').trim().toLowerCase();
      const gameId = String(data.gameId || '').trim();
    
      // AI analysis is optional; a failure must NEVER
      // prevent a user from entering the chatroom.
      let aiAnalysis = null;

      if (!league || !gameId) {
        return callback({
          success: false,
          message: 'League and gameId are required'
        });
    }

      const room = `game_${league}_${gameId}`;

      try {
        // Fetch game state
        const leagueMapping = sportsApi.LEAGUE_MAP[String(league).toLowerCase()];

        if (!leagueMapping) {
            return callback({
                success: false,
                message: `Unsupported league: ${league}`
            });
        }
        
        const gameSummary =
          await sportsApi.getGameSummary(
            leagueMapping.sport,
            leagueMapping.league,
            gameId
          );

        // Do not report a successful room join when ESPN game data is
        // unavailable. send_message requires the game context built below.
        if (
          !gameSummary ||
          !Array.isArray(gameSummary.header?.competitions) ||
          gameSummary.header.competitions.length === 0
        ) {
          return callback({
            success: false,
            message: 'Game data is temporarily unavailable. Please try again shortly.'
          });
        }

        const comp = gameSummary.header.competitions[0];
        const competitors = Array.isArray(comp.competitors)
          ? comp.competitors
          : [];

        if (competitors.length < 2) {
          return callback({
            success: false,
            message: 'Game data is incomplete. Please try again shortly.'
          });
        }

        const state = comp.status?.type?.state || null;
        let readOnly = false;
        let readOnlyReason = '';

        // Map the user's followed teams to this game.
        const followResult = await userFollowsGameTeam(
          socket.user.id,
          competitors
        );

        const supportsHome = followResult.team
          ? String(competitors.find(c =>
              c.homeAway === 'home'
            )?.team?.id || '') === followResult.competitorId
          : false;

        const supportsAway = followResult.team
          ? String(competitors.find(c =>
              c.homeAway === 'away'
            )?.team?.id || '') === followResult.competitorId
          : false;

        const isNeutral = !followResult.follows;
        const followsGameTeam = supportsHome || supportsAway;

        // AI analysis is optional; it must never prevent a valid room join.
        try {
          aiAnalysis = await gameAI.getPregameAnalysis(
            gameSummary,
            league,
            gameId
          );
        } catch (error) {
          console.error(
            `Could not obtain shared AI analysis for ${league}/${gameId}:`,
            error.message
          );
          aiAnalysis = null;
        }

        /*
         * LiveGameEngine runs in the single authoritative background
         * worker. API replicas only join rooms and serve persisted state.
         */

        if (state === 'post') {
          const homeWinner = competitors.find(
            c => c.homeAway === 'home'
          )?.winner;
          const awayWinner = competitors.find(
            c => c.homeAway === 'away'
          )?.winner;

          const gameStart = new Date(comp.date || Date.now());
          const hoursSinceStart =
            (Date.now() - gameStart.getTime()) / (1000 * 60 * 60);

          if (Number.isFinite(hoursSinceStart) && hoursSinceStart > 30) {
            readOnly = true;
            readOnlyReason = 'Chat has been closed (24 hours passed).';
          } else if (isNeutral) {
            readOnly = true;
            readOnlyReason = 'Read-Only: You do not follow either team.';
          } else if (
            (supportsHome && homeWinner) ||
            (supportsAway && awayWinner)
          ) {
            readOnly = false;
            readOnlyReason = 'Your team won! Smack talk enabled.';
          } else {
            readOnly = true;
            readOnlyReason = 'Read-Only: Your team lost.';
          }
        }

        // A red card is scoped to this exact game and persists across reconnects.
        const moderatorStrikeCount = await prisma.gameChatStrike.count({
          where: {
            userId: socket.user.id,
            league,
            gameId
          }
        });
        const chatDiscipline = {
          yellowCards: moderatorStrikeCount > 0 ? 1 : 0,
          redCards: moderatorStrikeCount >= 2 ? 1 : 0,
          banned: moderatorStrikeCount >= 2
        };
        if (chatDiscipline.banned) {
          readOnly = true;
          readOnlyReason = 'Red card: You are banned from posting in this game chat.';
        }

        // Save the final authorization state for send_message.
        socket.gameContext = {
          league,
          gameId,
          supportsHome,
          supportsAway,
          isNeutral,
          followsGameTeam,
          competitors,
          readOnly,
          readOnlyReason
        };

        // Fetch recent messages
        let messages = await prisma.gameMessage.findMany({
          where: { gameId: String(gameId), league: { equals: league, mode: 'insensitive' } },
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            user: { select: { id: true, username: true } }
          }
        });

        // Add badges to historic messages
        if (gameSummary && gameSummary.header && gameSummary.header.competitions) {
          const comp = gameSummary.header.competitions[0];
          // ESPN competitor team objects have .team.displayName, .team.name, .team.shortDisplayName
          const gameCompetitors = comp.competitors.map(c => ({
            espnId: String(c.team.id),
            displayName: (c.team.displayName || '').toLowerCase(),
            shortName: (c.team.name || '').toLowerCase(),
            color: c.team.color || '888888'
          }));
          
          const uniqueUserIds = [...new Set(messages.map(m => m.userId))];
          const userTeams = await prisma.userTeam.findMany({
            where: { user_id: { in: uniqueUserIds } },
            include: { team: true }
          });
          
          messages = messages.map(msg => {
            const uTeams = userTeams.filter(ut => ut.user_id === msg.userId);
            // Match by team name: check if any followed team's name appears in either competitor name
            const matchedCompetitor = (() => {
              for (const ut of uTeams) {
                const dbTeamName = ut.team.name.toLowerCase();
                const dbCityName = (ut.team.city || '').toLowerCase();
                for (const comp of gameCompetitors) {
                  if (comp.displayName.includes(dbTeamName) || 
                      comp.shortName.includes(dbTeamName) ||
                      (dbCityName && comp.displayName.includes(dbCityName))) {
                    return { teamName: ut.team.name, color: `#${comp.color}` };
                  }
                }
              }
              return null;
            })();
            return {
              ...msg,
              userTeamBadge: matchedCompetitor 
                ? { abbreviation: matchedCompetitor.teamName, color: matchedCompetitor.color }
                : { abbreviation: 'Neutral', color: '#666' }
            };
          });
        }

        // Await adapter-backed room membership before acknowledging the join.
        // Redis adapters may complete room subscription asynchronously; returning
        // success before that completes can leave a freshly connected client out
        // of broadcasts sent immediately by another API replica.
        await socket.join(room);

        callback({
          success: true,
          readOnly,
          readOnlyReason,
          messages: messages.reverse(),
          aiAnalysis,
          chatDiscipline: chatDiscipline ? {
            yellowCards: chatDiscipline.yellowCards,
            redCards: chatDiscipline.redCards,
            banned: chatDiscipline.banned
          } : null
        });

      } catch (err) {
        console.error('Error in join_game:', safeErrorMetadata(err));
        callback({ success: false, message: 'Server error joining game' });
      }
    });

    socket.on('send_message', async (data, callback) => {
      if (
        !checkSocketRate(
          'messages',
          30,
          60 * 1000
        )
      ) {
        return callback({
          success: false,
          message:
            'You are sending messages too quickly.'
        });
      }
      // Match join_game's canonical room key before authorization, persistence, and broadcast.
      const league = String(data.league || '').trim().toLowerCase();
      const gameId = String(data.gameId || '').trim();
      const content = String(data.content || '').trim();

      if (content.length > 1000) {
        return callback({
          success: false,
          message:
            'Message must be 1000 characters or fewer.'
        });
      }
      
      if (
        !socket.gameContext ||
        socket.gameContext.gameId !== gameId ||
        socket.gameContext.league !== league
      ) {
        return callback({
          success: false,
          message: 'Not joined to this game'
        });
      }
      
      if (socket.gameContext.readOnly) {
        return callback({
          success: false,
          message: socket.gameContext.readOnlyReason || 'This game chat is read-only.'
        });
      }

      if (!socket.gameContext.followsGameTeam) {
        return callback({
          success: false,
          message: 'You must follow one of the teams in this game to chat.'
        });
      }
      
      if (!content) {
        return callback({
          success: false,
          message: 'Message cannot be empty.'
        });
      }

      const moderatorStrikeCount = await prisma.gameChatStrike.count({
        where: {
          userId: socket.user.id,
          league,
          gameId
        }
      });

      if (moderatorStrikeCount >= 2) {
        return callback({
          success: false,
          message:
            'You have received a red card and are banned from this chat.'
        });
      }

      // Re-verify read only (simplified for speed, relying on join validation for simplicity, 
      // but in prod we should re-fetch game state to prevent cheating. For this demo, we trust the connection state)
      // Basic XSS sanitization: strip HTML tags
      const sanitizedContent = content.replace(/<\/?[^>]+(>|$)/g, "");

      try {
        // Find user's favorite team that matches this game
        let userTeamBadge = {
          abbreviation: 'Neutral',
          color: '#666'
        };
        
        let teamId = null;
        const followResult = await userFollowsGameTeam(
          socket.user.id,
          socket.gameContext.competitors
        );
        
        if (!followResult.follows) {
          return callback({
            success: false,
            message: 'You must follow one of the teams in this game to chat.'
          });
        }
        
        teamId = followResult.teamId;
        
        if (followResult.team) {
          const matchedCompetitor =
            socket.gameContext.competitors.find(c => {
              const displayName = (
                c.team?.displayName ||
                ''
              ).toLowerCase();
        
              const shortName = (
                c.team?.name ||
                c.team?.shortDisplayName ||
                ''
              ).toLowerCase();
        
              const teamName = (
                followResult.team.name ||
                ''
              ).toLowerCase();
        
              const teamCity = (
                followResult.team.city ||
                ''
              ).toLowerCase();
        
              return (
                (teamName && displayName.includes(teamName)) ||
                (teamName && shortName.includes(teamName)) ||
                (teamCity && displayName.includes(teamCity))
              );
            });
        
          if (matchedCompetitor) {
            userTeamBadge = {
              abbreviation: followResult.team.abbreviation ||
                followResult.team.name,
              color: `#${matchedCompetitor.team.color || '888888'}`
            };
          }
        }

        const msg = await prisma.gameMessage.create({
          data: {
            gameId: String(gameId),
            league,
            content: sanitizedContent,
            userId: socket.user.id,
            teamId: teamId
          },
          include: {
            user: { select: { id: true, username: true } }
          }
        });
        
        // Attach transient badge for realtime display
        if (userTeamBadge) {
          msg.userTeamBadge = userTeamBadge;
        }

        // Broadcast to everyone in room
        io.to(`game_${league}_${gameId}`).emit('new_message', msg);
        if (callback) callback({ success: true });
      } catch (err) {
        console.error('Error sending message:', safeErrorMetadata(err));
        if (callback) callback({ success: false });
      }
    });

    socket.on('create_poll', async (data, callback) => {
      if (
        !checkSocketRate(
          'polls',
          5,
          60 * 1000
        )
      ) {
        return callback?.({
          success: false,
          message:
            'You are creating polls too quickly.'
        });
      }
      const league = String(data.league || '').trim().toLowerCase();
      const gameId = String(data.gameId || '').trim();
      const { question, options } = data;
      if (
        !socket.gameContext ||
        socket.gameContext.gameId !== gameId ||
        socket.gameContext.league !== league
      ) {
        return callback && callback({ success: false, message: 'Not joined to this game' });
      }

      if (socket.gameContext.readOnly) {
        return callback?.({
          success: false,
          message: socket.gameContext.readOnlyReason || 'This game chat is read-only.'
        });
      }

      if (!socket.gameContext.followsGameTeam) {
        return callback?.({
          success: false,
          message: 'You must follow one of the teams in this game to create a poll.'
        });
      }

      const moderatorStrikeCount = await prisma.gameChatStrike.count({
        where: {
          userId: socket.user.id,
          league,
          gameId
        }
      });
      if (moderatorStrikeCount >= 2) {
        return callback?.({
          success: false,
          message: 'You have received a red card and are banned from this chat.'
        });
      }

      try {
        const pollData = {
          isPoll: true,
          question,
          options,
          votes: {} // e.g. { "YES": 0, "NO": 0 }
        };
        options.forEach(opt => pollData.votes[opt] = 0);
        pollData.votedUsers = []; // keep track of who voted so they can't vote twice

        const msg = await prisma.gameMessage.create({
          data: {
            gameId: String(gameId),
            league,
            type: 'poll',
            content: `[POLL_JSON]${JSON.stringify(pollData)}`,
            userId: socket.user.id
          },
          include: {
            user: { select: { id: true, username: true } }
          }
        });

        io.to(`game_${league}_${gameId}`).emit('new_message', msg);
        if (callback) callback({ success: true });
      } catch (err) {
        console.error('Error creating poll:', safeErrorMetadata(err));
        if (callback) callback({ success: false });
      }
    });

    socket.on('vote_poll', async (data, callback) => {
      if (
        !checkSocketRate(
          'votes',
          30,
          60 * 1000
        )
      ) {
        return callback?.({
          success: false,
          message:
            'You are voting too quickly.'
        });
      }
    
      const {
        messageId,
        option
      } = data;
    
      try {
        const msg =
          await prisma.gameMessage.findUnique({
            where: {
              id: messageId
            }
          });
    
        if (
          !msg ||
          msg.type !== 'poll'
        ) {
          return callback?.({
            success: false,
            message:
              'Poll not found.'
          });
        }
    
        /*
         * Parse the poll definition/state
         * stored in content.
         */
        let pollData = {};
    
        try {
          if (
            typeof msg.content === 'string' &&
            msg.content.startsWith(
              '[POLL_JSON]'
            )
          ) {
            pollData =
              JSON.parse(
                msg.content.substring(
                  '[POLL_JSON]'.length
                )
              );
          }
        } catch (error) {
          pollData = {};
        }
    
        const options =
          Array.isArray(
            pollData.options
          )
            ? pollData.options
            : [];
    
        /*
         * Reject invalid options.
         */
        if (
          !options.includes(option)
        ) {
          return callback?.({
            success: false,
            message:
              'Invalid poll option.'
          });
        }
    
        /*
         * Track which users have voted.
         */
        const votedUsers =
          Array.isArray(
            pollData.votedUsers
          )
            ? pollData.votedUsers
            : [];
    
        const currentUserId =
          String(socket.user.id);
    
        /*
         * Prevent the same user from
         * voting more than once.
         */
        if (
          votedUsers.some(
            id =>
              String(id) ===
              currentUserId
          )
        ) {
          return callback?.({
            success: false,
            message:
              'You have already voted in this poll.'
          });
        }
    
        /*
         * Read existing vote totals.
         *
         * Prefer the database poll_results
         * field because it is the authoritative
         * count after previous votes.
         */
        let results = {};
    
        try {
          results =
            JSON.parse(
              msg.poll_results ||
                '{}'
            );
        } catch (error) {
          results = {};
        }
    
        /*
         * Initialize all options.
         */
        for (
          const pollOption of options
        ) {
          if (
            typeof results[pollOption] !==
            'number'
          ) {
            results[pollOption] = 0;
          }
        }
    
        /*
         * Record the vote.
         */
        results[option] += 1;
    
        votedUsers.push(
          currentUserId
        );
    
        /*
         * Keep the content JSON synchronized
         * so newly loaded chatrooms see the
         * same vote state.
         */
        pollData.votes =
          results;
    
        pollData.votedUsers =
          votedUsers;
    
        const updatedContent =
          `[POLL_JSON]${JSON.stringify(
            pollData
          )}`;
    
        /*
         * Persist both:
         *
         * 1. content -> complete poll state
         * 2. poll_results -> authoritative counts
         */
        const updatedMsg =
          await prisma.gameMessage.update({
            where: {
              id: messageId
            },
    
            data: {
              content:
                updatedContent,
    
              poll_results:
                JSON.stringify(
                  results
                )
            },
    
            include: {
              user: {
                select: {
                  id: true,
                  username: true
                }
              }
            }
          });
    
        /*
         * Send the fully updated poll to
         * every connected user in the room.
         */
        io
          .to(
            `game_${msg.league}_${msg.gameId}`
          )
          .emit(
            'poll_updated',
            updatedMsg
          );
    
        if (callback) {
          callback({
            success: true,
            poll: updatedMsg
          });
        }
    
      } catch (err) {
        console.error(
          'Error voting on poll:', safeErrorMetadata(err)
        );
    
        if (callback) {
          callback({
            success: false,
            message:
              'Unable to record vote.'
          });
        }
      }
    });

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.user.username}`);
    });
  });
};
