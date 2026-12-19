const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractOwnedMediaObjectKey,
  createMediaDeleteToken,
  mediaDeleteRetryDelayMs
} = require('../lib/mediaDeletionPolicy');

const workerUrl = 'https://media.sportsmack.example';
const key = '42/123e4567-e89b-12d3-a456-426614174000.webp';
const url = workerUrl + '/' + key;
const secret = 'test-only-media-deletion-secret-that-is-at-least-32-characters';

test('extracts only an exact owner-scoped R2 image key from the configured Worker origin', () => {
  assert.equal(extractOwnedMediaObjectKey(url, 42, workerUrl), key);
  assert.equal(extractOwnedMediaObjectKey(url, 43, workerUrl), null);
  assert.equal(extractOwnedMediaObjectKey('https://attacker.example/' + key, 42, workerUrl), null);
  assert.equal(extractOwnedMediaObjectKey(workerUrl + '/' + key + '?variant=avatar', 42, workerUrl), null);
  assert.equal(extractOwnedMediaObjectKey(workerUrl + '/' + key + '#fragment', 42, workerUrl), null);
  assert.equal(extractOwnedMediaObjectKey(workerUrl + '/42/not-an-image.txt', 42, workerUrl), null);
  assert.equal(extractOwnedMediaObjectKey(url, 42, ''), null);
  assert.equal(extractOwnedMediaObjectKey(null, 42, workerUrl), null);
});

test('creates a short-lived signed delete token restricted to the exact owner and object key', () => {
  const token = createMediaDeleteToken({ userId: 42, objectKey: key, secret, now: 1000 });
  const [encoded, signature] = token.split('.');
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));

  assert.equal(payload.userId, 42);
  assert.equal(payload.key, key);
  assert.equal(payload.action, 'delete');
  assert.equal(payload.expiresAt, 61000);
  assert.ok(signature.length > 20);
  assert.throws(() => createMediaDeleteToken({
    userId: 43, objectKey: key, secret, now: 1000
  }), /outside the owner namespace/);
  assert.throws(() => createMediaDeleteToken({
    userId: 42, objectKey: key, secret: 'short'
  }), /not configured/);
});

test('media deletion retries use bounded exponential backoff', () => {
  assert.equal(mediaDeleteRetryDelayMs(1), 30000);
  assert.equal(mediaDeleteRetryDelayMs(2), 60000);
  assert.equal(mediaDeleteRetryDelayMs(3), 120000);
  assert.equal(mediaDeleteRetryDelayMs(99), 24 * 60 * 60 * 1000);
  assert.equal(mediaDeleteRetryDelayMs(0), 30000);
});
