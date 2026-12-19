const crypto = require('crypto');

function extractOwnedMediaObjectKey(value, userId, workerUrl) {
  if (typeof value !== 'string' || !value || typeof workerUrl !== 'string' || !workerUrl) {
    return null;
  }

  try {
    const parsed = new URL(value);
    const workerOrigin = new URL(workerUrl).origin;
    if (parsed.origin !== workerOrigin || parsed.search || parsed.hash) return null;

    const match = /^\/([1-9][0-9]*)\/([0-9a-f-]{36}\.(?:jpg|png|webp))$/.exec(parsed.pathname);
    if (!match || Number(match[1]) !== Number(userId)) return null;

    return match[1] + '/' + match[2];
  } catch {
    return null;
  }
}

function createMediaDeleteToken({ userId, objectKey, secret, now = Date.now() }) {
  if (!Number.isSafeInteger(Number(userId)) || Number(userId) < 1) {
    throw new TypeError('A valid media owner ID is required.');
  }
  if (!/^([1-9][0-9]*)\/([0-9a-f-]{36}\.(?:jpg|png|webp))$/.test(objectKey) ||
      Number(objectKey.split('/')[0]) !== Number(userId)) {
    throw new TypeError('The media object key is outside the owner namespace.');
  }
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TypeError('Media deletion signing is not configured.');
  }

  const payload = {
    userId: Number(userId),
    key: objectKey,
    action: 'delete',
    expiresAt: now + 60_000
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return encoded + '.' + signature;
}

function mediaDeleteRetryDelayMs(attempt) {
  const safeAttempt = Math.max(1, Math.min(20, Number(attempt) || 1));
  return Math.min(24 * 60 * 60 * 1000, 30_000 * (2 ** (safeAttempt - 1)));
}

module.exports = {
  extractOwnedMediaObjectKey,
  createMediaDeleteToken,
  mediaDeleteRetryDelayMs
};
