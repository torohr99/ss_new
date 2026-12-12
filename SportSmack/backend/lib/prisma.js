const { PrismaClient } = require('@prisma/client');
const logger = require('./logger');

const globalForPrisma = globalThis;

const prisma =
  globalForPrisma.__sportSmackPrisma ||
  new PrismaClient({
    log: [
      {
        emit: 'event',
        level: 'query'
      },
      {
        emit: 'event',
        level: 'error'
      }
    ]
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__sportSmackPrisma = prisma;
}

// Log only slow SQL queries.
// This avoids flooding Railway logs with every query
// while giving us enough information to identify
// database bottlenecks during Phase 19 load testing.
prisma.$on('query', event => {
  const durationMs = Number(event.duration);

  if (durationMs >= 500) {
    console.warn(
      {
        durationMs
      },
      'Slow Prisma query'
    );
  }
});

prisma.$on('error', event => {
  logger.error(
    'Prisma query error',
    { target: event.target }
  );
});

const { startPrismaPoolDiagnostics } = require('./prismaPoolDiagnostics');
startPrismaPoolDiagnostics(prisma, logger);

module.exports = prisma;
