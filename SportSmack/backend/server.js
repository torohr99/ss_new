const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const http = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const Redis = require('ioredis');
const redisOptions = require('./lib/redisOptions');

const helmet = require('helmet');
const {
  standardLimiter,
  authLimiter,
  emailActionLimiter
} = require('./middleware/rateLimits');
const xss = require('xss-clean');
require('dotenv').config();
const compression = require('compression');
const csrfProtection =
  require('./middleware/csrf');
const logger = require('./lib/logger');
const safeErrorMetadata = require('./lib/safeErrorMetadata');
const metrics = require('./services/metrics');
const v8 = require('node:v8');
const setupSocketDiagnostics = require('./lib/socketDiagnostics');
const redis = require('./lib/redis');
const markRequestStarted = require('./lib/requestTiming');

const app = express();
// Start timing at the first Express middleware, before body parsing,
// compression, security middleware, CSRF checks, authentication, or routes.
app.use(markRequestStarted);
const server = http.createServer(app);

// Bound the lifetime of HTTP requests so a stalled
// request cannot occupy a server resource indefinitely.
// AI requests currently have downstream timeouts of
// up to 30 seconds, so allow a small amount of margin.
server.requestTimeout =
  35 * 1000;

server.headersTimeout =
  40 * 1000;

server.keepAliveTimeout =
  5 * 1000;

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error('REDIS_URL environment variable is required.');
}

const pubClient = new Redis(redisUrl, redisOptions());

const subClient = pubClient.duplicate();

pubClient.on('error', (error) => {
  console.error('Socket.IO Redis publisher error:', safeErrorMetadata(error));
});

subClient.on('error', (error) => {
  console.error('Socket.IO Redis subscriber error:', safeErrorMetadata(error));
});

// Trust one hosting proxy hop. Confirm this value against the active
// ingress topology before changing it (see the Phase 21.10.4 audit).
app.set('trust proxy', 1);

// Parse request bodies with strict production limits.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({
  extended: true,
  limit: '1mb'
}));
// Allow connections from localhost (dev) and the deployed Vercel frontend (prod)
const { isAllowedOrigin } = require('./lib/originPolicy');

const verifyOrigin = (origin, callback) => {
  // Requests without an Origin header are not browser CORS requests.
  // State-changing API requests are independently protected by CSRF middleware.
  if (!origin) {
    return callback(null, true);
  }

  if (isAllowedOrigin(origin)) {
    return callback(null, true);
  }

  console.warn(`Blocked CORS origin: ${origin}`);

  return callback(null, false);
};

const io = new Server(server, {
  cors: {
    origin: verifyOrigin,
    methods: ['GET', 'POST', 'OPTIONS'],
    credentials: true
  },

  // Railway does not provide sticky sessions.
  // WebSocket-only transport allows Socket.IO
  // connections to work correctly across replicas
  // with the Redis adapter.
  transports: ['websocket']
});

io.adapter(createAdapter(pubClient, subClient));
// Expose the shared Redis-backed Socket.IO server to authenticated moderation routes.
app.set('io', io);

// Low-cardinality per-replica runtime diagnostics, including HTTP concurrency.
setupSocketDiagnostics(io, logger, {
  getActiveHttpRequests: markRequestStarted.getActiveRequests
});

const PORT = process.env.PORT || 5000;

if (
  process.env.NODE_ENV ===
  'production'
) {
  const requiredProductionEnv = [
    'JWT_SECRET',
    'FRONTEND_URL',
    'REDIS_URL'
  ];

  const missingProductionEnv =
    requiredProductionEnv.filter(
      variable =>
        !process.env[variable]
    );

  if (
    missingProductionEnv.length > 0
  ) {
    throw new Error(
      `Missing required production environment variables: ${missingProductionEnv.join(', ')}`
    );
  }
}

// Middleware
app.use(
  compression({
    threshold: 1024
  })
);

app.use(
  helmet({
    crossOriginResourcePolicy: {
      policy: 'cross-origin'
    },

    referrerPolicy: {
      policy: 'strict-origin-when-cross-origin'
    },

    frameguard: {
      action: 'deny'
    },

    hidePoweredBy: true,

    noSniff: true
  })
);

app.use(
  cors({
    origin: verifyOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization'
    ]
  })
);

app.use(xss()); // Sanitize incoming data to prevent XSS attacks
app.use(cookieParser());

app.use('/api', csrfProtection);

app.use((req, res, next) => {
  const requestMetricsStartedAt =
    req.requestStartedAt || process.hrtime.bigint();

  const requestId =
    req.headers['x-request-id'] ||
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  req.requestId = requestId;

  const railwayRequestId = req.headers['x-railway-request-id'] || null;
  const railwayEdge = req.headers['x-railway-edge'] || null;
  const railwayRequestStart = req.headers['x-request-start'] || null;

  req.railwayRequestId = railwayRequestId;
  req.railwayEdge = railwayEdge;
  req.railwayRequestStart = railwayRequestStart;

  res.setHeader('X-Request-ID', requestId);
  res.setHeader(
    'X-Replica-ID',
    process.env.RAILWAY_REPLICA_ID ||
      process.env.RENDER_INSTANCE_ID ||
      'local'
  );

  res.on('finish', () => {
    const durationMs =
      Number(
        process.hrtime.bigint() -
          requestMetricsStartedAt
      ) / 1e6;
  
    // originalUrl preserves the full request path even when middleware is
    // mounted below a router; strip query strings before fixed-prefix grouping.
    const requestPath = typeof req.originalUrl === 'string'
      ? req.originalUrl.split('?')[0]
      : req.path;

    metrics.recordRequest(
      res.statusCode,
      durationMs,
      req.method,
      requestPath
    );
  });

  next();
});

app.use('/api', (req, res, next) => {
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs =
      Number(process.hrtime.bigint() - startedAt) / 1e6;

    if (durationMs >= 1500) {
      logger.warn(
        {
          requestId: req.requestId,
          railwayRequestId: req.railwayRequestId,
          railwayEdge: req.railwayEdge,
          railwayRequestStart: req.railwayRequestStart,
          railwayUpstreamZone:
            req.headers['x-railway-upstream-zone'] || null,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          replicaId:
            process.env.RAILWAY_REPLICA_ID ||
            process.env.RENDER_INSTANCE_ID ||
            'local',
          region:
            process.env.RAILWAY_REPLICA_REGION ||
            'local',
          durationMs: Math.round(durationMs)
        },
        'Slow API request'
      );
    }
  });

  next();
});

app.use('/api', standardLimiter);
app.use('/api/auth', authLimiter);
app.use('/api/auth/forgot-password', emailActionLimiter);
app.use('/api/auth/resend-verification', emailActionLimiter);

// Routes
const indexRoutes = require('./routes/index');
const authRoutes = require('./routes/auth');
const mobileAuthRoutes = require('./routes/mobileAuth');
const usersRoute = require('./routes/users');
const moderationRoute =
  require('./routes/moderation');
const adminModerationRoute =
  require('./routes/adminModeration');
const adminMetricsRoute =
  require('./routes/adminMetrics');
const adminInvitationsRoute = require('./routes/adminInvitations');
const teamsRoute = require('./routes/teams');
const postsRoute = require('./routes/posts');
const mediaRoute = require('./routes/media');
const searchRoutes = require('./routes/search');
const sportsRoute = require('./routes/sports');
const fantasyRoute = require('./routes/fantasy');
const bracketsRoute = require('./routes/brackets');
const aiRoute = require('./routes/ai');
const gamecastRoute = require('./routes/gamecast');
const gamesRoute = require('./routes/games');
app.use('/api', indexRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/mobile-auth', authLimiter, mobileAuthRoutes);
app.use('/api/users', usersRoute);
app.use(
  '/api/moderation',
  moderationRoute
);
app.use(
  '/api/admin/moderation',
  adminModerationRoute
);
app.use(
  '/api/admin/metrics',
  adminMetricsRoute
);
app.use('/api/admin/invitations', adminInvitationsRoute);
app.use('/api/teams', teamsRoute);
app.use('/api/media', mediaRoute);
app.use('/api/posts', postsRoute);
app.use('/api/search', searchRoutes);
app.use('/api/sports', sportsRoute);
app.use('/api/fantasy', fantasyRoute);
app.use('/api/brackets', bracketsRoute);
app.use('/api/ai', aiRoute);
app.use('/api/gamecast', gamecastRoute);
app.use('/api/games', gamesRoute);

// Staging-only proxy-chain diagnostic. The handler is inert unless the
// exact staging project, explicit enable flag, and a separate secret are set.
const { createProxyDiagnosticsHandler } = require('./lib/proxyDiagnostics');
app.get('/__internal/proxy-diagnostics', createProxyDiagnosticsHandler());

// Health check endpoint
const prisma = require('./lib/prisma');

app.get('/health', (req, res) => {
  return res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString()
  });
});

const DEPENDENCY_HEALTH_TIMEOUT_MS = 5000;

function withHealthTimeout(promise, dependency) {
  let timeout;

  const timeoutPromise = new Promise((resolve, reject) => {
    timeout = setTimeout(() => {
      reject(new Error(
        `${dependency} health check timed out after ${DEPENDENCY_HEALTH_TIMEOUT_MS}ms`
      ));
    }, DEPENDENCY_HEALTH_TIMEOUT_MS);
  });

  return Promise.race([promise, timeoutPromise])
    .finally(() => clearTimeout(timeout));
}

app.get('/api/status', async (req, res) => {
  const checks = await Promise.allSettled([
    withHealthTimeout(prisma.$queryRaw`SELECT 1`, 'PostgreSQL'),
    withHealthTimeout(redis.ping(), 'Redis')
  ]);

  const databaseOk = checks[0].status === 'fulfilled';
  const redisOk = checks[1].status === 'fulfilled';
  const healthy = databaseOk && redisOk;

  if (!healthy) {
    logger.error('Dependency health check failed', {
      database: databaseOk ? 'OK' : 'ERROR',
      redis: redisOk ? 'OK' : 'ERROR',
      databaseError: databaseOk
        ? undefined
        : safeErrorMetadata(checks[0].reason),
      redisError: redisOk
        ? undefined
        : safeErrorMetadata(checks[1].reason)
    });
  }

  return res.status(healthy ? 200 : 503).json({
    status: healthy ? 'OK' : 'ERROR',
    database: databaseOk ? 'OK' : 'ERROR',
    redis: redisOk ? 'OK' : 'ERROR',
    timestamp: new Date().toISOString(),
    uptime: Math.round(process.uptime())
  });
});

// 404 handler — MUST come after all routes
app.use((req, res) => {
  res.status(404).json({
    error: 'Endpoint not found'
  });
});

// Centralized error handler — MUST be last
app.use(
  (err, req, res, next) => {
    logger.error(
      'Unhandled server error',
      {
        requestId:
          req.requestId,
        method:
          req.method,
        path:
          req.path,
        statusCode:
          err.status || 500,
        error: safeErrorMetadata(err)
      }
    );

    if (res.headersSent) {
      return next(err);
    }

    return res
      .status(err.status || 500)
      .json({
        error:
          process.env.NODE_ENV ===
          'production'
            ? 'Internal server error'
            : err.message,
        requestId:
          req.requestId
      });
  }
);

// Socket.io Handlers
const setupChatSockets = require('./sockets/chatHandler');
const setupFantasySockets = require('./sockets/fantasyHandler');
setupChatSockets(io);
setupFantasySockets(io);

// Start server
server.listen(PORT, '0.0.0.0', () => {
  logger.info('SportSmack backend started', {
    port: PORT,
    environment:
      process.env.NODE_ENV || 'development'
  });
});

let isShuttingDown = false;

async function gracefulShutdown(signal) {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  logger.info(
    'Starting graceful shutdown',
    {
      signal
    }
  );

  // io.close() also closes the underlying HTTP server. Calling
  // server.close() separately creates a competing close operation.
  const shutdownTimeout = setTimeout(() => {
    logger.error(
      'Graceful shutdown timed out.'
    );

    process.exit(1);
  }, 25000);

  try {
    await new Promise(resolve => {
      io.close(() => {
        logger.info(
          'Socket.IO connections and HTTP server closed.'
        );

        resolve();
      });
    });

    const cleanupResults = await Promise.allSettled([
      prisma.$disconnect(),
      redis.quit()
    ]);

    for (const result of cleanupResults) {
      if (result.status === 'rejected') {
        logger.error(
          'Backend dependency shutdown error',
          {
            error: safeErrorMetadata(result.reason)
          }
        );
      }
    }

    // Socket.IO's Redis adapter owns these dedicated clients.
    // Disconnect explicitly after Socket.IO has closed.
    pubClient.disconnect();
    subClient.disconnect();

    logger.info(
      'SportSmack backend shutdown complete.'
    );

    clearTimeout(shutdownTimeout);
    process.exit(0);
  } catch (error) {
    logger.error(
      'SportSmack backend graceful shutdown failed.',
      {
        error: safeErrorMetadata(error)
      }
    );

    clearTimeout(shutdownTimeout);
    process.exit(1);
  }
}

process.on(
  'SIGTERM',
  () => gracefulShutdown('SIGTERM')
);

process.on(
  'SIGINT',
  () => gracefulShutdown('SIGINT')
);

process.on(
  'unhandledRejection',
  reason => {
    logger.error(
      'Unhandled promise rejection',
      {
        error: safeErrorMetadata(reason)
      }
    );
  }
);

process.on(
  'uncaughtException',
  error => {
    logger.error(
      'Uncaught exception',
      {
        error: safeErrorMetadata(error)
      }
    );

    // Allow the log entry to flush,
    // then terminate so Railway can
    // restart the service.
    setTimeout(() => {
      process.exit(1);
    }, 1000).unref();
  }
);

const MEMORY_WARNING_INTERVAL_MS =
  60000;

setInterval(() => {
  const memory =
    process.memoryUsage();

  // Compare against V8's configured heap ceiling, not heapTotal.
  // heapTotal is the heap currently committed by V8 and can be small
  // during normal operation, making heapUsed / heapTotal a misleading
  // pressure signal that can warn at only a few dozen megabytes.
  const heapLimit =
    v8.getHeapStatistics().heap_size_limit;

  const heapUsedPercentOfLimit =
    heapLimit > 0
      ? memory.heapUsed / heapLimit
      : 0;

  if (
    heapUsedPercentOfLimit >= 0.90
  ) {
    logger.warn(
      {
        heapUsed:
          memory.heapUsed,

        heapLimit,

        rss:
          memory.rss,

        external:
          memory.external,

        heapUsedPercentOfLimit:
          Math.round(
            heapUsedPercentOfLimit * 100
          )
      },
      'High Node.js heap usage relative to V8 heap limit'
    );
  }
}, MEMORY_WARNING_INTERVAL_MS).unref();
