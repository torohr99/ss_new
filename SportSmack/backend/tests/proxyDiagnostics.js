const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createProxyDiagnosticsHandler,
  hasValidDiagnosticKey,
  isProxyDiagnosticsEnabled
} = require('../lib/proxyDiagnostics');

const validEnv = {
  PROXY_DIAGNOSTICS_ENABLED: 'true',
  PROXY_DIAGNOSTICS_KEY: 'staging-only-diagnostic-key-with-32-bytes-minimum',
  RAILWAY_PROJECT_NAME: 'SportSmack-Staging'
};

function responseRecorder() {
  return {
    statusCode: null,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('proxy diagnostics are disabled unless explicitly enabled in the exact staging project', () => {
  assert.equal(isProxyDiagnosticsEnabled({ ...validEnv, PROXY_DIAGNOSTICS_ENABLED: 'false' }), false);
  assert.equal(isProxyDiagnosticsEnabled({ ...validEnv, RAILWAY_PROJECT_NAME: 'SportSmack' }), false);
  assert.equal(isProxyDiagnosticsEnabled({ ...validEnv, RAILWAY_PROJECT_NAME: 'SportSmack-Production' }), false);
  assert.equal(isProxyDiagnosticsEnabled({ ...validEnv, PROXY_DIAGNOSTICS_KEY: 'too-short' }), false);
  assert.equal(isProxyDiagnosticsEnabled(validEnv), true);
});

test('diagnostic key comparison is exact and timing-safe for equal-length values', () => {
  assert.equal(hasValidDiagnosticKey(validEnv.PROXY_DIAGNOSTICS_KEY, validEnv.PROXY_DIAGNOSTICS_KEY), true);
  assert.equal(hasValidDiagnosticKey('wrong-key-with-same-length-xxxxxxxxxxxxxxxx', validEnv.PROXY_DIAGNOSTICS_KEY), false);
  assert.equal(hasValidDiagnosticKey(undefined, validEnv.PROXY_DIAGNOSTICS_KEY), false);
});

test('disabled diagnostics return 404 without exposing proxy information', () => {
  const handler = createProxyDiagnosticsHandler({ ...validEnv, PROXY_DIAGNOSTICS_ENABLED: 'false' });
  const res = responseRecorder();

  handler({
    headers: { 'x-forwarded-for': '198.51.100.77' },
    socket: { remoteAddress: '127.0.0.1' }
  }, res);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'Not found' });
  assert.equal(res.headers['Cache-Control'], undefined);
});

test('invalid key returns 404 without exposing proxy information', () => {
  const handler = createProxyDiagnosticsHandler(validEnv);
  const res = responseRecorder();

  handler({
    headers: { 'x-proxy-diagnostics-key': 'wrong', 'x-forwarded-for': '198.51.100.77' },
    socket: { remoteAddress: '127.0.0.1' }
  }, res);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'Not found' });
});

test('authorized diagnostics return only the requested proxy-chain fields and disable caching', () => {
  const handler = createProxyDiagnosticsHandler(validEnv);
  const res = responseRecorder();

  handler({
    get: name => name === 'x-proxy-diagnostics-key' ? validEnv.PROXY_DIAGNOSTICS_KEY : undefined,
    headers: {
      'x-real-ip': '198.51.100.88',
      'x-forwarded-for': '198.51.100.77, 10.0.0.1',
      cookie: 'must-not-be-returned'
    },
    socket: { remoteAddress: '10.0.0.2' },
    ip: '198.51.100.77',
    ips: ['198.51.100.77', '10.0.0.1']
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  assert.deepEqual(res.body, {
    remoteAddress: '10.0.0.2',
    xRealIp: '198.51.100.88',
    xForwardedFor: '198.51.100.77, 10.0.0.1',
    expressIp: '198.51.100.77',
    expressIps: ['198.51.100.77', '10.0.0.1']
  });
  assert.equal(JSON.stringify(res.body).includes('must-not-be-returned'), false);
});
