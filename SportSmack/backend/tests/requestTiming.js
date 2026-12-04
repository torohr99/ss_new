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

test('adds app duration response headers before the response is committed', () => {
  const req = {};
  const headers = {};
  let endCalled = false;
  const res = {
    headersSent: false,
    setHeader(name, value) {
      headers[name] = value;
    },
    end(...args) {
      endCalled = true;
      assert.equal(args[0], 'body');
      return 'ended';
    }
  };

  markRequestStarted(req, res, () => {});
  const result = res.end('body');

  assert.equal(endCalled, true);
  assert.equal(result, 'ended');
  assert.match(headers['X-App-Request-Duration-Ms'], /^\d+\.\d{2}$/);
  assert.equal(headers['Server-Timing'], `app;dur=${headers['X-App-Request-Duration-Ms']}`);
});

test('does not overwrite response headers that have already been committed', () => {
  const req = {};
  const headers = {};
  const res = {
    headersSent: true,
    setHeader(name, value) {
      headers[name] = value;
    },
    end() {
      return 'ended';
    }
  };

  markRequestStarted(req, res, () => {});
  assert.equal(res.end(), 'ended');
  assert.deepEqual(headers, {});
});
