const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldSkipStandardRateLimit } = require('../lib/rateLimitPolicy');

function request(secret) {
  return { path: '/posts', headers: { 'x-load-test-secret': secret } };
}

const staging = {
  NODE_ENV: 'production',
  RAILWAY_PROJECT_NAME: 'SportSmack-Staging',
  STAGING_LOAD_TEST_BYPASS: 'true',
  LOAD_TEST_SECRET: 'a'.repeat(48)
};

test('staging bypass requires all explicit staging gates and matching long secret', () => {
  assert.equal(shouldSkipStandardRateLimit(request(staging.LOAD_TEST_SECRET), staging), true);
  assert.equal(shouldSkipStandardRateLimit(request('wrong'), staging), false);
  assert.equal(shouldSkipStandardRateLimit(request(staging.LOAD_TEST_SECRET), { ...staging, STAGING_LOAD_TEST_BYPASS: 'false' }), false);
  assert.equal(shouldSkipStandardRateLimit(request(staging.LOAD_TEST_SECRET), { ...staging, RAILWAY_PROJECT_NAME: 'SportSmack-Production' }), false);
  assert.equal(shouldSkipStandardRateLimit(request(staging.LOAD_TEST_SECRET), { ...staging, LOAD_TEST_SECRET: 'short' }), false);
});

test('production never permits staging bypass outside exact staging project', () => {
  const production = { ...staging, RAILWAY_PROJECT_NAME: 'SportSmack' };
  assert.equal(shouldSkipStandardRateLimit(request(staging.LOAD_TEST_SECRET), production), false);
  assert.equal(shouldSkipStandardRateLimit(request(staging.LOAD_TEST_SECRET), { ...staging, RAILWAY_PROJECT_NAME: undefined }), false);
});

test('local development and test retain the explicit matching-secret bypass', () => {
  assert.equal(shouldSkipStandardRateLimit(request('local-secret'), {
    NODE_ENV: 'development',
    LOAD_TEST_SECRET: 'local-secret'
  }), true);
  assert.equal(shouldSkipStandardRateLimit(request('local-secret'), {
    NODE_ENV: 'test',
    LOAD_TEST_SECRET: 'local-secret'
  }), true);
  assert.equal(shouldSkipStandardRateLimit(request('wrong'), {
    NODE_ENV: 'test',
    LOAD_TEST_SECRET: 'local-secret'
  }), false);
});

test('status endpoint remains excluded from the standard limiter', () => {
  assert.equal(shouldSkipStandardRateLimit({ path: '/status', headers: {} }, {}), true);
});
