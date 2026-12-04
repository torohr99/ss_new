const test = require('node:test');
const assert = require('node:assert/strict');
const logFeedDiagnostics = require('../lib/feedDiagnostics');

test('does not log feed requests below the configured threshold', () => {
  const calls = [];
  const logger = { warn: (...args) => calls.push(args) };
  assert.equal(logFeedDiagnostics(logger, { durationMs: 249 }), false);
  assert.equal(calls.length, 0);
});

test('logs only allow-listed timing and count fields for slow feeds', () => {
  const calls = [];
  const logger = { warn: (...args) => calls.push(args) };
  const result = logFeedDiagnostics(logger, {
    feedType: 'social',
    requestId: 'req-1',
    replicaId: 'replica-1',
    durationMs: 300.123,
    socialGraphDurationMs: 40.123,
    friendshipQueryDurationMs: 25,
    blockQueryDurationMs: 15,
    postsQueryDurationMs: 250,
    postFetchDurationMs: 200,
    countAggregationDurationMs: 50,
    likeCountQueryDurationMs: 20,
    commentCountQueryDurationMs: 30,
    returnedPosts: 15,
    friendshipCount: 12,
    blockedRelationshipCount: 2,
    userId: 999,
    content: 'must not be logged'
  });

  assert.equal(result, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0].durationMs, 300.12);
  assert.equal(calls[0][0].feedType, 'social');
  assert.equal(calls[0][0].friendshipQueryDurationMs, 25);
  assert.equal(calls[0][0].blockQueryDurationMs, 15);
  assert.equal(calls[0][0].likeCountQueryDurationMs, 20);
  assert.equal(calls[0][0].commentCountQueryDurationMs, 30);
  assert.equal('userId' in calls[0][0], false);
  assert.equal('content' in calls[0][0], false);
});

test('rejects invalid or out-of-range threshold configuration', () => {
  const original = process.env.FEED_DIAGNOSTICS_SLOW_MS;
  process.env.FEED_DIAGNOSTICS_SLOW_MS = '1';
  assert.equal(require('../lib/feedDiagnostics').getSlowFeedThresholdMs(), 250);
  process.env.FEED_DIAGNOSTICS_SLOW_MS = '500';
  assert.equal(require('../lib/feedDiagnostics').getSlowFeedThresholdMs(), 500);
  if (original === undefined) delete process.env.FEED_DIAGNOSTICS_SLOW_MS;
  else process.env.FEED_DIAGNOSTICS_SLOW_MS = original;
});
