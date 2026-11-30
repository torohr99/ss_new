'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTarget, chunk, FIXTURE_USERNAME_PREFIX } = require('../scripts/phase22FeedFixture');

const validEnv = {
  DATABASE_URL: 'postgresql://fixture:fixture@postgres.railway.internal:5432/railway',
  SPORTSMACK_FIXTURE_TARGET: 'staging',
  RAILWAY_PROJECT_NAME: 'SportSmack-Staging',
  RAILWAY_ENVIRONMENT_NAME: 'production',
  SPORTSMACK_FIXTURE_STAGING_DB_HOST: 'postgres.railway.internal'
};

test('fixture refuses to run without explicit CLI confirmation', () => {
  assert.throws(() => validateTarget({ env: validEnv, args: ['--seed'] }), /--confirm-staging/);
});

test('fixture refuses to run unless target is explicitly staging', () => {
  assert.throws(
    () => validateTarget({ env: { ...validEnv, SPORTSMACK_FIXTURE_TARGET: 'production' }, args: ['--confirm-staging'] }),
    /SPORTSMACK_FIXTURE_TARGET=staging/
  );
});

test('fixture refuses production NODE_ENV', () => {
  assert.throws(
    () => validateTarget({ env: { ...validEnv, NODE_ENV: 'production' }, args: ['--confirm-staging'] }),
    /NODE_ENV=production/
  );
});

test('fixture refuses a non-staging Railway project', () => {
  assert.throws(
    () => validateTarget({ env: { ...validEnv, RAILWAY_PROJECT_NAME: 'SportSmack' }, args: ['--confirm-staging'] }),
    /does not identify a staging project/
  );
});

test('fixture refuses a database host that does not match the staging confirmation', () => {
  assert.throws(
    () => validateTarget({ env: { ...validEnv, SPORTSMACK_FIXTURE_STAGING_DB_HOST: 'production-db.internal' }, args: ['--confirm-staging'] }),
    /exact hostname copied from the staging DATABASE_URL/
  );
});

test('fixture accepts explicit staging confirmation and reports only host/database metadata', () => {
  const target = validateTarget({ env: validEnv, args: ['--seed', '--confirm-staging'] });
  assert.equal(target.host, 'postgres.railway.internal');
  assert.equal(target.database, 'railway');
  assert.equal(target.project, 'SportSmack-Staging');
});

test('chunk splits arrays without dropping or reordering values', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('fixture uses a dedicated, recognizable namespace', () => {
  assert.equal(FIXTURE_USERNAME_PREFIX, 'ss22fixture_');
});
