const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isPrismaPoolDiagnosticsEnabled,
  getUnmetGuards,
  compactPrismaMetrics,
  diffPrismaMetrics,
  startPrismaPoolDiagnostics
} = require('../lib/prismaPoolDiagnostics');

const stagingEnv = {
  PRISMA_POOL_DIAGNOSTICS_ENABLED: 'true',
  SPORTSMACK_DEPLOYMENT_ENV: 'staging',
  NODE_ENV: 'production',
  RAILWAY_REPLICA_ID: 'replica-test'
};

test('enables diagnostics only with all exact staging guards', () => {
  assert.equal(isPrismaPoolDiagnosticsEnabled(stagingEnv), true);
  assert.deepEqual(getUnmetGuards(stagingEnv), []);
  assert.equal(isPrismaPoolDiagnosticsEnabled({
    ...stagingEnv,
    SPORTSMACK_DEPLOYMENT_ENV: 'production'
  }), false);
  assert.deepEqual(getUnmetGuards({
    ...stagingEnv,
    SPORTSMACK_DEPLOYMENT_ENV: 'production'
  }), ['SPORTSMACK_DEPLOYMENT_ENV']);
  assert.equal(isPrismaPoolDiagnosticsEnabled({
    ...stagingEnv,
    SPORTSMACK_DEPLOYMENT_ENV: undefined
  }), false);
  assert.equal(isPrismaPoolDiagnosticsEnabled({
    ...stagingEnv,
    PRISMA_POOL_DIAGNOSTICS_ENABLED: 'false'
  }), false);
  assert.equal(isPrismaPoolDiagnosticsEnabled({}), false);
});

test('compacts only allow-listed Prisma pool metrics', () => {
  const compact = compactPrismaMetrics({
    counters: [
      { key: 'prisma_client_queries_total', value: 10 },
      { key: 'database_password', value: 'must-not-appear' }
    ],
    gauges: [
      { key: 'prisma_client_queries_wait', value: 3 },
      { key: 'prisma_pool_connections_busy', value: 2 },
      { key: 'unexpected_metric', value: 99 }
    ],
    histograms: [
      {
        key: 'prisma_client_queries_wait_histogram_ms',
        value: {
          count: 4,
          sum: 12.5,
          buckets: [[0, 1], [1, 2], [10, 1]]
        },
        labels: { user: 'must-not-appear' }
      },
      {
        key: 'unapproved_histogram',
        value: { count: 1, sum: 1, buckets: [[1, 1]] }
      }
    ]
  });

  assert.deepEqual(compact, {
    counters: { prisma_client_queries_total: 10 },
    gauges: {
      prisma_client_queries_wait: 3,
      prisma_pool_connections_busy: 2
    },
    histograms: {
      prisma_client_queries_wait_histogram_ms: {
        count: 4,
        sum: 12.5,
        buckets: [[0, 1], [1, 2], [10, 1]]
      }
    }
  });
  assert.equal(JSON.stringify(compact).includes('must-not-appear'), false);
});

test('computes per-interval counter and histogram deltas while retaining current gauges', () => {
  const previous = {
    counters: { prisma_client_queries_total: 100 },
    gauges: { prisma_client_queries_wait: 0 },
    histograms: {
      prisma_client_queries_wait_histogram_ms: {
        count: 10,
        sum: 20,
        buckets: [[0, 5], [1, 3], [10, 2]]
      }
    }
  };
  const current = {
    counters: { prisma_client_queries_total: 145 },
    gauges: { prisma_client_queries_wait: 4 },
    histograms: {
      prisma_client_queries_wait_histogram_ms: {
        count: 16,
        sum: 32,
        buckets: [[0, 7], [1, 5], [10, 4]]
      }
    }
  };

  assert.deepEqual(diffPrismaMetrics(current, previous), {
    counters: { prisma_client_queries_total: 45 },
    gauges: { prisma_client_queries_wait: 4 },
    histograms: {
      prisma_client_queries_wait_histogram_ms: {
        count: 6,
        sum: 12,
        buckets: [[0, 2], [1, 2], [10, 2]]
      }
    }
  });
});

test('logs exactly which staging guards prevent diagnostics from starting', () => {
  const calls = [];
  const stop = startPrismaPoolDiagnostics(
    { $metrics: { json: async () => ({}) } },
    { info: message => calls.push(message), warn: message => calls.push(message) },
    { ...stagingEnv, SPORTSMACK_DEPLOYMENT_ENV: 'production' }
  );
  assert.equal(stop, null);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0]), {
    event: 'prisma_pool_diagnostics_status',
    status: 'disabled',
    unmetGuards: ['SPORTSMACK_DEPLOYMENT_ENV']
  });
});

test('fails closed and reports when metrics API is unavailable', () => {
  const calls = [];
  const stop = startPrismaPoolDiagnostics(
    {},
    { info: message => calls.push(message), warn: message => calls.push(message) },
    stagingEnv
  );
  assert.equal(stop, null);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0]), {
    event: 'prisma_pool_diagnostics_status',
    status: 'unavailable',
    reason: 'prisma_metrics_api_unavailable'
  });
});

test('starts with an immediate metrics sample and can be stopped', async () => {
  const calls = [];
  const stop = startPrismaPoolDiagnostics(
    { $metrics: { json: async () => ({ gauges: [{ key: 'prisma_client_queries_wait', value: 0 }] }) } },
    { info: message => calls.push(message), warn: message => calls.push(message) },
    stagingEnv
  );

  await new Promise(resolve => setImmediate(resolve));
  stop();

  const records = calls.map(message => JSON.parse(message));
  assert.equal(records[0].event, 'prisma_pool_diagnostics_status');
  assert.equal(records[0].status, 'started');
  assert.equal(records[1].event, 'prisma_pool_diagnostics');
  assert.equal(records[1].gauges.prisma_client_queries_wait, 0);
});
