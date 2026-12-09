const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const markRequestStarted = require('../lib/requestTiming');

function createResponse() {
  const events = new EventEmitter();
  const headers = {};
  const res = {
    headers,
    headersSent: false,
    once: events.once.bind(events),
    emit: events.emit.bind(events),
    setHeader(name, value) {
      headers[name] = value;
    },
    writeHead(statusCode) {
      this.statusCode = statusCode;
      this.headersSent = true;
      return this;
    },
    end() {
      if (!this.headersSent) {
        this.writeHead(this.statusCode || 200);
      }
      return this;
    }
  };
  return res;
}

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

test('tracks active HTTP requests and decrements once on completion', () => {
  const req = {};
  const res = createResponse();
  const before = markRequestStarted.getActiveRequests();

  markRequestStarted(req, res, () => {});

  assert.equal(markRequestStarted.getActiveRequests(), before + 1);

  res.emit('finish');
  assert.equal(markRequestStarted.getActiveRequests(), before);

  res.emit('close');
  assert.equal(markRequestStarted.getActiveRequests(), before);
});

test('adds app duration response headers immediately before writeHead', () => {
  const req = {};
  const res = createResponse();

  markRequestStarted(req, res, () => {});
  res.writeHead(200);
  res.emit('finish');

  assert.equal(res.statusCode, 200);
  assert.match(res.headers['X-App-Request-Duration-Ms'], /^\\d+\\.\\d{2}$/);
  assert.equal(
    res.headers['Server-Timing'],
    `app;dur=${res.headers['X-App-Request-Duration-Ms']}`
  );
});

test('keeps app timing when downstream compression middleware wraps res.end', () => {
  const req = {};
  const res = createResponse();

  markRequestStarted(req, res, () => {});

  // Simulate compression middleware installing its own end wrapper after
  // the earliest request-timing middleware.
  const compressionEnd = res.end;
  res.end = function (...args) {
    this.headers['Content-Encoding'] = 'gzip';
    return compressionEnd.apply(this, args);
  };

  res.end();
  res.emit('finish');

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Encoding'], 'gzip');
  assert.match(res.headers['X-App-Request-Duration-Ms'], /^\\d+\\.\\d{2}$/);
  assert.equal(
    res.headers['Server-Timing'],
    `app;dur=${res.headers['X-App-Request-Duration-Ms']}`
  );
});

test('does not attempt to change headers after they have been committed', () => {
  const req = {};
  const res = createResponse();

  markRequestStarted(req, res, () => {});
  res.writeHead(200);
  res.emit('finish');

  const originalTiming = res.headers['X-App-Request-Duration-Ms'];
  res.writeHead(201);

  assert.equal(res.headers['X-App-Request-Duration-Ms'], originalTiming);
});
