const test = require('node:test');
const assert = require('node:assert/strict');

function loadFreshMetrics() {
  const modulePath = require.resolve('../services/metrics');
  delete require.cache[modulePath];
  return require('../services/metrics');
}

function snapshotWithReplica(metrics, replicaId) {
  const previousReplicaId = process.env.RAILWAY_REPLICA_ID;
  process.env.RAILWAY_REPLICA_ID = replicaId;
  try {
    return metrics.snapshot();
  } finally {
    if (previousReplicaId === undefined) {
      delete process.env.RAILWAY_REPLICA_ID;
    } else {
      process.env.RAILWAY_REPLICA_ID = previousReplicaId;
    }
  }
}

test('records bounded latency histogram and replica attribution', () => {
  const metrics = loadFreshMetrics();

  metrics.recordRequest(200, 8);
  metrics.recordRequest(200, 80);
  metrics.recordRequest(503, 700);
  metrics.recordRequest(404, 12000);

  const snapshot = snapshotWithReplica(metrics, 'replica-test-1');

  assert.equal(snapshot.replicaId, 'replica-test-1');
  assert.equal(snapshot.requests, 4);
  assert.equal(snapshot.errors, 1);
  assert.equal(snapshot.slowRequests, 2);
  assert.equal(snapshot.latencyPercentileUpperBoundsMs.p50, 100);
  assert.equal(snapshot.latencyPercentileUpperBoundsMs.p95, null);
  assert.deepEqual(
    snapshot.latencyHistogram.map(bucket => bucket.count),
    [1, 1, 1, 2, 2, 2, 3, 3, 3, 4]
  );
  assert.equal(snapshot.statusCodes['200'], 2);
  assert.equal(snapshot.statusCodes['503'], 1);
  assert.equal(snapshot.statusCodes['404'], 1);
});

test('normalizes invalid durations without creating unbounded labels', () => {
  const metrics = loadFreshMetrics();

  metrics.recordRequest(200, Number.NaN);
  metrics.recordRequest(200, -10);
  metrics.recordRequest(200, Number.POSITIVE_INFINITY);

  const snapshot = metrics.snapshot();

  assert.equal(snapshot.requests, 3);
  assert.equal(snapshot.averageDurationMs, 0);
  assert.equal(snapshot.latencyHistogram.at(-1).count, 3);
  assert.deepEqual(Object.keys(snapshot.statusCodes), ['200']);
});

test('empty snapshot reports no fabricated latency percentiles', () => {
  const metrics = loadFreshMetrics();
  const snapshot = metrics.snapshot();

  assert.equal(snapshot.requests, 0);
  assert.deepEqual(snapshot.latencyPercentileUpperBoundsMs, {
    p50: null,
    p95: null,
    p99: null
  });
});

test('route groups use fixed method and prefix allowlists only', () => {
  const metrics = loadFreshMetrics();

  metrics.recordRequest(200, 40, 'GET', '/api/posts/123456/comments');
  metrics.recordRequest(201, 60, 'POST', '/api/posts/987654');
  metrics.recordRequest(200, 20, 'GET', '/api/auth/me');
  metrics.recordRequest(200, 30, 'TRACE', '/api/users/private-email');
  metrics.recordRequest(200, 25, 'GET', '/api/admin/invitations/123');
  metrics.recordRequest(200, 15, 'GET', '/api/admin/metrics');

  const groups = metrics.snapshot().routeGroups;

  assert.deepEqual(groups, {
    'GET /api/posts': 1,
    'POST /api/posts': 1,
    'GET /api/auth': 1,
    'OTHER /api/users': 1,
    'GET /api/admin/invitations': 1,
    'GET /api/admin/metrics': 1
  });

  const labels = Object.keys(groups).join(' ');
  assert.equal(labels.includes('123456'), false);
  assert.equal(labels.includes('987654'), false);
  assert.equal(labels.includes('private-email'), false);
});
