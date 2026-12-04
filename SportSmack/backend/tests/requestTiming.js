const test = require('node:test');
const assert = require('node:assert/strict');
const markRequestStarted = require('../lib/requestTiming');

test('records a high-resolution start timestamp before continuing', () => {
  const req = {};
  let nextCalled = false;

  markRequestStarted(req, {}, () => {
    nextCalled = true;
  });

  assert.equal(typeof req.requestStartedAt, 'bigint');
  assert.equal(nextCalled, true);
});

test('preserves an earlier request start timestamp', () => {
  const original = process.hrtime.bigint() - 1000000n;
  const req = { requestStartedAt: original };
  let nextCalled = false;

  markRequestStarted(req, {}, () => {
    nextCalled = true;
  });

  assert.equal(req.requestStartedAt, original);
  assert.equal(nextCalled, true);
});
