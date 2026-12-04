const test = require('node:test');
const assert = require('node:assert/strict');
const logFeedDiagnostics = require('../lib/feedDiagnostics');

test('does not log feed requests below the configured threshold when sampling is disabled', () => {
  const originalSampleEvery = process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  delete process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  const calls = [];
  const logger = { warn: (...args) => calls.push(args) };
  assert.equal(logFeedDiagnostics(logger, { durationMs: 249 }), false);
  assert.equal(calls.length, 0);
  if (originalSampleEvery === undefined) delete process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  else process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY = originalSampleEvery;
});

test('logs only allow-listed timing and count fields for slow feeds', () => {
  const originalSampleEvery = process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  delete process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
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
  const record = JSON.parse(calls[0][0]);
  assert.equal(record.durationMs, 300.12);
  assert.equal(record.feedType, 'social');
  assert.equal(record.diagnosticReason, 'slow_threshold');
  assert.equal(record.friendshipQueryDurationMs, 25);
  assert.equal(record.blockQueryDurationMs, 15);
  assert.equal(record.likeCountQueryDurationMs, 20);
  assert.equal(record.commentCountQueryDurationMs, 30);
  assert.equal('userId' in record, false);
  assert.equal('content' in record, false);
  if (originalSampleEvery === undefined) delete process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  else process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY = originalSampleEvery;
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

test('logs when full request duration crosses the threshold even if feed work does not', () => {
  const originalSampleEvery = process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  delete process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  const calls = [];
  const logger = { warn: (...args) => calls.push(args) };
  const result = logFeedDiagnostics(logger, {
    feedType: 'social',
    durationMs: 120,
    requestDurationMs: 325.456,
    returnedPosts: 15
  });

  assert.equal(result, true);
  assert.equal(calls.length, 1);
  const record = JSON.parse(calls[0][0]);
  assert.equal(record.durationMs, 120);
  assert.equal(record.requestDurationMs, 325.46);
  assert.equal(record.event, 'feed_diagnostics');
  if (originalSampleEvery === undefined) delete process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  else process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY = originalSampleEvery;
});

test('periodically samples fast feed requests when explicitly configured', () => {
  const originalSampleEvery = process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY = '2';
  const calls = [];
  const logger = { warn: (...args) => calls.push(args) };
  const outcomes = [
    logFeedDiagnostics(logger, { feedType: 'global', durationMs: 100 }),
    logFeedDiagnostics(logger, { feedType: 'social', durationMs: 110 })
  ];

  assert.equal(outcomes.filter(Boolean).length, 1);
  assert.equal(calls.length, 1);
  const record = JSON.parse(calls[0][0]);
  assert.equal(record.event, 'feed_diagnostics');
  assert.equal(record.diagnosticReason, 'periodic_sample');
  assert.equal(record.sampleEvery, 2);
  assert.ok(record.durationMs < record.thresholdMs);
  if (originalSampleEvery === undefined) delete process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY;
  else process.env.FEED_DIAGNOSTICS_SAMPLE_EVERY = originalSampleEvery;
});

test('validates the diagnostic sample interval', () => {
  const getSampleEvery = require('../lib/feedDiagnostics').getFeedDiagnosticsSampleEvery;
  assert.equal(getSampleEvery('0'), 0);
  assert.equal(getSampleEvery('1'), 1);
  assert.equal(getSampleEvery('100'), 100);
  assert.equal(getSampleEvery('100001'), 0);
  assert.equal(getSampleEvery('not-a-number'), 0);
});
