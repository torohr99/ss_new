const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

function loadQueue(mockPrisma) {
  const prismaPath = require.resolve('../lib/prisma');
  const servicePath = require.resolve('../services/mediaDeletionQueue');
  const previousPrisma = require.cache[prismaPath];
  const previousService = require.cache[servicePath];

  require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma
  };
  delete require.cache[servicePath];

  const service = require('../services/mediaDeletionQueue');

  return {
    service,
    restore() {
      delete require.cache[servicePath];
      if (previousService) require.cache[servicePath] = previousService;
      if (previousPrisma) require.cache[prismaPath] = previousPrisma;
      else delete require.cache[prismaPath];
    }
  };
}

const job = {
  id: 7,
  objectKey: '42/123e4567-e89b-12d3-a456-426614174000.png',
  userId: 42,
  purpose: 'post',
  attempts: 0
};

test('claims and removes a completed media deletion job after the Worker confirms deletion', async () => {
  const calls = { claimed: 0, removed: 0, updates: [] };
  const prisma = {
    mediaDeletionJob: {
      async findMany() { return [job]; },
      async updateMany(args) {
        calls.updates.push(args);
        calls.claimed += 1;
        return { count: 1 };
      },
      async deleteMany(args) {
        calls.removed += 1;
        assert.deepEqual(args, { where: { id: 7, status: 'PROCESSING' } });
        return { count: 1 };
      }
    }
  };
  const loaded = loadQueue(prisma);
  const originalFetch = global.fetch;
  const originalUrl = process.env.MEDIA_WORKER_URL;
  const originalSecret = process.env.MEDIA_UPLOAD_SECRET;
  let requestedUrl;
  let requestedToken;

  process.env.MEDIA_WORKER_URL = 'https://media.sportsmack.example';
  process.env.MEDIA_UPLOAD_SECRET = 'test-only-media-deletion-secret-that-is-at-least-32-characters';
  global.fetch = async (url, options) => {
    requestedUrl = url;
    requestedToken = options.headers.Authorization.replace(/^Bearer /, '');
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };

  try {
    const result = await loaded.service.processPendingMediaDeletions(5);
    const [encoded] = requestedToken.split('.');
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));

    assert.deepEqual(result, { examined: 1, claimed: 1, deleted: 1, retried: 0 });
    assert.equal(calls.claimed, 1);
    assert.equal(calls.removed, 1);
    assert.equal(requestedUrl, 'https://media.sportsmack.example/delete/' + job.objectKey);
    assert.equal(payload.userId, 42);
    assert.equal(payload.key, job.objectKey);
    assert.equal(payload.action, 'delete');
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.MEDIA_WORKER_URL;
    else process.env.MEDIA_WORKER_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.MEDIA_UPLOAD_SECRET;
    else process.env.MEDIA_UPLOAD_SECRET = originalSecret;
    loaded.restore();
  }
});

test('retries a failed Worker response with bounded backoff and a safe error code', async () => {
  const calls = { updates: [] };
  const prisma = {
    mediaDeletionJob: {
      async findMany() { return [job]; },
      async updateMany(args) {
        calls.updates.push(args);
        return { count: 1 };
      },
      async deleteMany() {
        assert.fail('Failed deletion must not remove its retry record.');
      }
    }
  };
  const loaded = loadQueue(prisma);
  const originalFetch = global.fetch;
  const originalUrl = process.env.MEDIA_WORKER_URL;
  const originalSecret = process.env.MEDIA_UPLOAD_SECRET;
  process.env.MEDIA_WORKER_URL = 'https://media.sportsmack.example';
  process.env.MEDIA_UPLOAD_SECRET = 'test-only-media-deletion-secret-that-is-at-least-32-characters';
  global.fetch = async () => new Response('private worker error details', { status: 503 });

  try {
    const result = await loaded.service.processPendingMediaDeletions(5);
    const failureUpdate = calls.updates.at(-1);
    assert.deepEqual(result, { examined: 1, claimed: 1, deleted: 0, retried: 1 });
    assert.equal(failureUpdate.data.status, 'PENDING');
    assert.equal(failureUpdate.data.attempts, 1);
    assert.equal(failureUpdate.data.lastErrorCode, 'MEDIA_DELETE_HTTP_503');
    assert.ok(failureUpdate.data.nextAttemptAt instanceof Date);
    assert.equal(failureUpdate.data.leaseUntil, null);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.MEDIA_WORKER_URL;
    else process.env.MEDIA_WORKER_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.MEDIA_UPLOAD_SECRET;
    else process.env.MEDIA_UPLOAD_SECRET = originalSecret;
    loaded.restore();
  }
});


test('reclaims an expired processing lease and completes the deletion job', async () => {
  const expiredJob = {
    ...job,
    status: 'PROCESSING',
    leaseUntil: new Date(Date.now() - 1000)
  };
  const calls = { claims: [], removed: 0 };
  const prisma = {
    mediaDeletionJob: {
      async findMany(args) {
        assert.ok(args.where.OR.some(condition =>
          condition.status === 'PROCESSING' &&
          condition.leaseUntil?.lte instanceof Date
        ));
        return [expiredJob];
      },
      async updateMany(args) {
        calls.claims.push(args);
        return { count: 1 };
      },
      async deleteMany(args) {
        calls.removed += 1;
        assert.deepEqual(args, { where: { id: 7, status: 'PROCESSING' } });
        return { count: 1 };
      }
    }
  };
  const loaded = loadQueue(prisma);
  const originalFetch = global.fetch;
  const originalUrl = process.env.MEDIA_WORKER_URL;
  const originalSecret = process.env.MEDIA_UPLOAD_SECRET;
  process.env.MEDIA_WORKER_URL = 'https://media.sportsmack.example';
  process.env.MEDIA_UPLOAD_SECRET = 'test-only-media-deletion-secret-that-is-at-least-32-characters';
  global.fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 });

  try {
    const result = await loaded.service.processPendingMediaDeletions(5);
    assert.deepEqual(result, { examined: 1, claimed: 1, deleted: 1, retried: 0 });
    assert.equal(calls.claims.length, 1);
    assert.ok(calls.claims[0].where.OR.some(condition =>
      condition.status === 'PROCESSING' &&
      condition.leaseUntil?.lte instanceof Date
    ));
    assert.equal(calls.removed, 1);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.MEDIA_WORKER_URL;
    else process.env.MEDIA_WORKER_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.MEDIA_UPLOAD_SECRET;
    else process.env.MEDIA_UPLOAD_SECRET = originalSecret;
    loaded.restore();
  }
});
