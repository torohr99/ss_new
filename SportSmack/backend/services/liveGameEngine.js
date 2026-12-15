const safeErrorMetadata = require('../lib/safeErrorMetadata');
const sportsApi = require('./sportsApi');
const gamePolls = require('./gamePolls');
const liveGameAnalysis =
  require('./liveGameAnalysis');
const prisma = require('../lib/prisma');

class LiveGameEngine {
  constructor() {
    this.io = null;
    this.intervalId = null;
    this.currentProcessingPromise = null;

    // Stores the most recent meaningful game state
    // for each live game.
    this.activeGames = new Map();

    // Stores the last live AI analysis generated
    // for each active game.
    this.liveAnalyses = new Map();
    
    // Prevent excessive Gemini calls.
    this.AI_ANALYSIS_COOLDOWN_MS =
      2 * 60 * 1000;
    
    // Prevent excessive AI poll generation.
    this.lastPollTimes = new Map();
    this.systemUserLookupComplete = false;
    this.systemUserId = null;
    this.systemUserWarningLogged = false;
    this.aiUnavailableWarningLogged = false;

    // Only generate a new poll at most once every 10 minutes.
    this.POLL_COOLDOWN_MS = 10 * 60 * 1000;
  }

  init(io) {
    this.io = io;
  
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  
    this.start();
  }

  start() {
    // Check live games every 30 seconds.
    this.intervalId = setInterval(
      () => {
        this.processLiveGames().catch(error => {
          console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
        });
      },
      30000
    );

    console.log(
      'LiveGameEngine started.'
    );

    // Run once immediately instead of
    // waiting 30 seconds after startup.
    this.processLiveGames().catch(error => {
      console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
    });
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }

    // Let the current cycle finish before the Worker disconnects Prisma.
    return this.currentProcessingPromise || Promise.resolve();
  }

  async processLiveGames() {
    // Share the active promise with overlapping timer ticks.
    if (this.currentProcessingPromise) {
      return this.currentProcessingPromise;
    }

    const processingPromise = (async () => {
      const leaguesToCheck = [
        'mlb',
        'nba',
        'nfl',
        'nhl',
        'ncaab',
        'ncaaf'
      ];

      for (const league of leaguesToCheck) {
        try {
          const scoreboard =
            await sportsApi.getScoreboard(
              league
            );

          if (!Array.isArray(scoreboard)) {
            continue;
          }

          // sportsApi.getScoreboard() normalizes ESPN's
          // authoritative competition status into isLive.
          const liveGames = scoreboard.filter(
            game => game?.isLive === true
          );

          for (const game of liveGames) {
            await this.processGame(
              league,
              game.id
            );
          }
        } catch (error) {
          console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
        }
      }
    })();

    this.currentProcessingPromise = processingPromise;

    try {
      await processingPromise;
    } finally {
      if (
        this.currentProcessingPromise ===
        processingPromise
      ) {
        this.currentProcessingPromise = null;
      }
    }
  }

  async processGame(
    league,
    gameId
  ) {
    try {
      league = String(league || '').trim().toLowerCase();
      const mapping =
        sportsApi.LEAGUE_MAP[
          String(league).toLowerCase()
        ];

      if (!mapping) {
        return;
      }

      /*
       * IMPORTANT:
       * Use getGameSummary() rather than making
       * a separate ESPN request here.
       *
       * This also allows sportsApi.js to handle
       * its existing caching.
       */
      const summary =
        await sportsApi.getGameSummary(
          mapping.sport,
          mapping.league,
          gameId
        );

      if (!summary) {
        return;
      }

      /*
       * Build the centralized sport-specific state.
       *
       * This is now the same representation used
       * by the AI analysis and poll generator.
       */
      const gameState =
        sportsApi.buildSportSpecificState(
          summary,
          league
        );

      if (!gameState) {
        return;
      }

      /*
       * Don't generate polls unless ESPN says
       * the game is actually live.
       */
      const gameStatus =
        gameState.status?.state ||
        gameState.status ||
        '';

      if (
        String(gameStatus).toLowerCase() !== 'in'
      ) {
        return;
      }

      const trackingKey =
        `${league}-${gameId}`;

      /*
       * Build a compact fingerprint of the
       * information that should trigger a new poll.
       *
       * We intentionally include:
       * - score
       * - game status
       * - sport-specific situation
       * - latest play
       *
       * This makes polls respond to actual
       * developments rather than random timing.
       */
      const latestPlay =
        gameState.plays?.[
          gameState.plays.length - 1
        ] || null;

      const stateFingerprint =
        JSON.stringify({
          status: gameState.status,
          teams: gameState.teams,
          situation:
            gameState.sportSituation,
      
          latestPlay,
      
          playsCount:
            Array.isArray(gameState.plays)
              ? gameState.plays.length
              : 0
        });

      const previousGame =
        this.activeGames.get(
          trackingKey
        );
      
      const previousState =
        previousGame?.state || null;

      /*
       * If absolutely nothing relevant changed,
       * don't ask the AI to generate another poll.
       */
      if (
        previousState?.fingerprint ===
        stateFingerprint
      ) {
        return;
      }

      this.activeGames.set(
        trackingKey,
        {
          fingerprint:
            stateFingerprint,
      
          state: gameState
        }
      );
    
      const lastAnalysis =
        this.liveAnalyses.get(
          trackingKey
        );
      
      const lastAnalysisTime =
        lastAnalysis?.generatedAt || 0;
      
      const enoughTimePassed =
        Date.now() -
          lastAnalysisTime >=
        this.AI_ANALYSIS_COOLDOWN_MS;
      
      if (
        enoughTimePassed &&
        !process.env.GEMINI_API_KEY
      ) {
        if (!this.aiUnavailableWarningLogged) {
          console.warn(
            'Live AI analysis is disabled because the optional AI provider is not configured.'
          );
          this.aiUnavailableWarningLogged = true;
        }
      } else if (enoughTimePassed) {
        try {
          const liveAnalysis =
            await liveGameAnalysis.generateLiveAnalysis(
              league,
              gameId,
              previousState,
              {
                ...gameState,
                fingerprint:
                  stateFingerprint
              }
            );
      
          this.liveAnalyses.set(
            trackingKey,
            liveAnalysis
          );
      
          this.emitLiveAnalysis(
            league,
            gameId,
            liveAnalysis
          );
        } catch (error) {
          console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
        }
      }

      /*
       * Cooldown prevents a game with many rapid
       * plays from generating an AI poll every
       * 30 seconds.
       */
      const lastPoll =
        this.lastPollTimes.get(
          trackingKey
        ) || 0;

      if (
        Date.now() - lastPoll <
        this.POLL_COOLDOWN_MS
      ) {
        return;
      }

      /*
       * Ask the centralized poll generator to
       * create a matchup/situation-specific poll.
       */
      const recentPoll =
        await prisma.gameMessage.findFirst({
          where: {
            gameId: String(gameId),
            league: String(league),
            type: 'poll',
            createdAt: {
              gte:
                new Date(
                  Date.now() -
                  10 * 60 * 1000
                )
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        });
      
      if (recentPoll) {
        this.lastPollTimes.set(
          trackingKey,
          Date.now()
        );
      
        return;
      }

      const poll =
        await gamePolls.generateGamePoll(
          summary,
          league,
          gameId
        );

      if (
        !poll ||
        !poll.question ||
        !Array.isArray(poll.options) ||
        poll.options.length < 2
      ) {
        console.log(
          `No valid AI poll generated for ${league}/${gameId}`
        );

        return;
      }

      await this.emitPoll(
        league,
        gameId,
        poll
      );

      this.lastPollTimes.set(
        trackingKey,
        Date.now()
      );

    } catch (error) {
      /*
       * Don't allow one bad game/API response
       * to stop the entire live-game engine.
       */
      console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
    }
  }

  emitLiveAnalysis(
    league,
    gameId,
    analysis
  ) {
    if (!this.io || !analysis) {
      return;
    }

    league = String(league || '').trim().toLowerCase();
    const roomId =
      `game_${league}_${gameId}`;
  
    this.io
      .to(roomId)
      .emit(
        'live_ai_analysis',
        analysis
      );
  
    console.log(
      `Live AI analysis emitted for ${league}/${gameId}`
    );
  }
  
  async emitPoll(
    league,
    gameId,
    pollData
  ) {
    if (!this.io) {
      return;
    }

    league = String(league || '').trim().toLowerCase();
    const roomId =
      `game_${league}_${gameId}`;

    try {
      /*
       * Use the same poll JSON format expected
       * by chatHandler/frontend.
       */
      const pollPayload = {
        isPoll: true,
        question: pollData.question,
        options: pollData.options,
        reason:
          pollData.reason || '',
        votes: {},
        votedUsers: [],
        createdAt: Date.now(),
        expiresAt:
          Date.now() +
          10 * 60 * 1000
      };

      pollData.options.forEach(
        option => {
          pollPayload.votes[option] = 0;
        }
      );

      /*
       * Find the SportSmack system user rather
       * than assuming user ID = 1.
       */
      if (!this.systemUserLookupComplete) {
        const systemUser =
          await prisma.user.findFirst({
            where: {
              username: 'SportSmack'
            },
            select: {
              id: true
            }
          });

        this.systemUserId =
          systemUser?.id || null;
        this.systemUserLookupComplete = true;
      }

      if (!this.systemUserId) {
        if (!this.systemUserWarningLogged) {
          console.warn(
            'Automated live polls are disabled: the optional SportSmack system account is not provisioned.'
          );
          this.systemUserWarningLogged = true;
        }
        return;
      }

      /*
       * Save the poll so users who enter the
       * chatroom later can still receive it.
       */
      const newPoll =
        await prisma.gameMessage.create({
          data: {
            gameId: String(gameId),
            league: String(league),
            userId: this.systemUserId,
            type: 'poll',

            /*
             * This is the format used by your
             * chatroom poll parser.
             */
            content:
              `[POLL_JSON]${JSON.stringify(
                pollPayload
              )}`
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
       * Immediately send the poll to everyone
       * currently inside this game's room.
       */
      this.io
        .to(roomId)
        .emit(
          'new_message',
          newPoll
        );

      console.log(
        `Live AI poll created for ${league}/${gameId}: ${pollData.question}`
      );

    } catch (error) {
      console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
    }
  }
}

module.exports =
  new LiveGameEngine();
