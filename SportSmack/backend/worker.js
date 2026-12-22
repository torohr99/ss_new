const safeErrorMetadata = require('./lib/safeErrorMetadata');
require('dotenv').config();

const { Emitter } =
  require('@socket.io/redis-emitter');

const Redis =
  require('ioredis');

const redisOptions =
  require('./lib/redisOptions');

const {
  acquireWorkerLock,
  renewWorkerLock,
  releaseWorkerLock
} = require('./lib/workerLock');

const liveGameEngine =
  require('./services/liveGameEngine');

const {
  startFantasyScheduler,
  stopFantasyScheduler
} = require('./services/fantasyScheduler');

const {
  processPendingChatReports
} = require('./services/chatModeration');

const {
  processPendingMediaDeletions
} = require('./services/mediaDeletionQueue');

const {
  startBracketScheduler,
  stopBracketScheduler
} = require('./services/bracketScheduler');

const prisma =
  require('./lib/prisma');

const redis =
  require('./lib/redis');

const emitterRedis =
  new Redis(process.env.REDIS_URL, redisOptions());

const io =
  new Emitter(emitterRedis);

const workerId =
  process.env.RAILWAY_REPLICA_ID ||
  process.env.RENDER_INSTANCE_ID ||
  `worker-${process.pid}`;

console.log(
  `SportSmack worker ${workerId} starting.`
);

let isShuttingDown = false;
let lockRenewalInterval = null;
let chatModerationInterval = null;
let chatModerationPromise = null;
let mediaDeletionInterval = null;
let mediaDeletionPromise = null;

async function startWorker() {
  /*
   * Make sure Redis is reachable before
   * starting background processing.
   */
  await redis.ping();

  await emitterRedis.ping();

  let acquired = false;
  
  while (!acquired && !isShuttingDown) {
    acquired =
      await acquireWorkerLock();
  
    if (!acquired) {
      console.warn(
        'Another SportSmack background worker is already active. Retrying in 10 seconds...'
      );
  
      await new Promise(resolve =>
        setTimeout(resolve, 10000)
      );
    }
  }
  
  if (isShuttingDown) {
    return;
  }
  
  lockRenewalInterval = setInterval(
    async () => {
      try {
        const renewed =
          await renewWorkerLock();

        if (!renewed) {
          console.error(
            'Lost background-worker Redis lock.'
          );

          await shutdown(
            'WORKER_LOCK_LOST',
            {
              drain: false,
              releaseLock: false,
              exitCode: 1
            }
          );
        }
      } catch (error) {
        console.error(
          'Background-worker lock renewal failed:',
          safeErrorMetadata(error)
        );

        // If lock ownership cannot be verified, stop processing
        // rather than risk two workers running concurrently.
        await shutdown(
          'WORKER_LOCK_RENEWAL_FAILED',
          {
            drain: false,
            releaseLock: false,
            exitCode: 1
          }
        );
      }
    },
    30000
  );
    /*
   * Start the single authoritative live-game
   * processor.
   */
  liveGameEngine.init(io);

  /*
   * Start the single authoritative fantasy
   * scheduler.
   */
  startFantasyScheduler();

  // Refresh NCAA tournament scores during the March–April tournament window.
  startBracketScheduler();

  const runChatModeration =
    async () => {
      if (
        isShuttingDown ||
        chatModerationPromise
      ) {
        return chatModerationPromise;
      }

      chatModerationPromise =
        processPendingChatReports(25)
          .catch(error => {
            console.error(
              'Chat moderation worker error:',
              safeErrorMetadata(error)
            );
          })
          .finally(() => {
            chatModerationPromise = null;
          });

      return chatModerationPromise;
    };

  runChatModeration();

  chatModerationInterval = setInterval(
    runChatModeration,
    30 * 1000
  );

  const runMediaDeletion = async () => {
    if (isShuttingDown || mediaDeletionPromise) {
      return mediaDeletionPromise;
    }

    mediaDeletionPromise = processPendingMediaDeletions(20)
      .then(result => {
        if (result.claimed > 0) {
          console.log('Media deletion queue batch completed.', {
            examined: result.examined,
            claimed: result.claimed,
            deleted: result.deleted,
            retried: result.retried
          });
        }
      })
      .catch(error => {
        console.error(
          'Media deletion queue worker error:',
          safeErrorMetadata(error)
        );
      })
      .finally(() => {
        mediaDeletionPromise = null;
      });

    return mediaDeletionPromise;
  };

  runMediaDeletion();
  mediaDeletionInterval = setInterval(runMediaDeletion, 60 * 1000);

  console.log(
    `SportSmack worker ${workerId} started successfully.`
  );
}

async function shutdown(signal, options = {}) {
  const {
    drain = true,
    releaseLock = true,
    exitCode = 0
  } = options;

  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  if (chatModerationInterval) {
    clearInterval(chatModerationInterval);
    chatModerationInterval = null;
  }

  if (mediaDeletionInterval) {
    clearInterval(mediaDeletionInterval);
    mediaDeletionInterval = null;
  }

  console.log(
    `Worker ${workerId} received ${signal}.`
  );

  /*
   * On a normal SIGTERM/SIGINT, stop scheduling new work and
   * drain active jobs while this Worker still owns the lock.
   *
   * If lock ownership is lost, do not wait for active jobs:
   * another Worker may already be taking ownership. Stop timers
   * and terminate this process without releasing another owner's lock.
   */
  if (drain) {
    const drainResults = await Promise.allSettled([
      liveGameEngine.stop(),
      stopFantasyScheduler(),
      stopBracketScheduler(),
      chatModerationPromise || Promise.resolve(),
      mediaDeletionPromise || Promise.resolve()
    ]);

    for (const result of drainResults) {
      if (result.status === 'rejected') {
        console.error(
          'Background job drain failed:',
          safeErrorMetadata(result.reason)
        );
      }
    }
  } else {
    liveGameEngine.stop().catch(error => {
      console.error(
        'Live-game stop error after lock loss:',
        safeErrorMetadata(error)
      );
    });

    stopFantasyScheduler().catch(error => {
      console.error(
        'Fantasy scheduler stop error after lock loss:',
        safeErrorMetadata(error)
      );
    });

    stopBracketScheduler().catch(error => {
      console.error(
        'Bracket scheduler stop error after lock loss:',
        safeErrorMetadata(error)
      );
    });
  }

  if (lockRenewalInterval) {
    clearInterval(lockRenewalInterval);
    lockRenewalInterval = null;
  }

  try {
    await prisma.$disconnect();
  } catch (error) {
    console.error(
      'Prisma shutdown error:',
      safeErrorMetadata(error)
    );
  }

  try {
    await emitterRedis.quit();
  } catch (error) {
    console.error(
      'Socket.IO Redis emitter shutdown error:',
      safeErrorMetadata(error)
    );
  }

  if (releaseLock) {
    try {
      await releaseWorkerLock();
    } catch (error) {
      console.error(
        'Worker lock release error:',
        safeErrorMetadata(error)
      );
    }
  }

  try {
    await redis.quit();
  } catch (error) {
    console.error(
      'Redis shutdown error:',
      safeErrorMetadata(error)
    );
  }

  console.log(
    `SportSmack worker ${workerId} shutdown complete.`
  );

  process.exit(exitCode);
}

process.on(
  'SIGTERM',
  () => shutdown('SIGTERM')
);

process.on(
  'SIGINT',
  () => shutdown('SIGINT')
);

startWorker().catch(async error => {
  console.error(
    'SportSmack worker failed to start:',
    safeErrorMetadata(error)
  );

  // Reuse the normal cleanup path so a startup failure cannot
  // leave Redis/Prisma connections or an acquired worker lock behind.
  await shutdown(
    'STARTUP_FAILURE',
    {
      drain: false,
      releaseLock: true,
      exitCode: 1
    }
  );
});
