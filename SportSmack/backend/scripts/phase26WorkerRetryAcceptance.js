'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const workerUrl = process.env.MEDIA_WORKER_URL;
const signingSecret = process.env.MEDIA_UPLOAD_SECRET;
if (process.env.PHASE26_CONFIRM_STAGING_WORKER !== 'YES') {
  throw new Error('Set PHASE26_CONFIRM_STAGING_WORKER=YES only after verifying MEDIA_WORKER_URL in the STAGING Railway environment.');
}
if (!workerUrl || !signingSecret || signingSecret.length < 32) {
  throw new Error('MEDIA_WORKER_URL and MEDIA_UPLOAD_SECRET must be set in this local PowerShell session. Do not share either value.');
}
const parsedWorkerUrl = new URL(workerUrl);
if (parsedWorkerUrl.protocol !== 'https:' || parsedWorkerUrl.pathname !== '/' ||
    parsedWorkerUrl.search || parsedWorkerUrl.hash) {
  throw new Error('MEDIA_WORKER_URL must be the HTTPS Worker origin with no path, query, or fragment.');
}

const syntheticUserId = 2147483647;
const syntheticObjectKey = syntheticUserId + '/' + crypto.randomUUID() + '.png';
const syntheticJobId = -26001;
let job = {
  id: syntheticJobId,
  userId: syntheticUserId,
  objectKey: syntheticObjectKey,
  purpose: 'post',
  attempts: 0,
  status: 'PENDING',
  nextAttemptAt: new Date(Date.now() - 1000),
  leaseUntil: null
};

const prismaPath = require.resolve('../lib/prisma');
const servicePath = require.resolve('../services/mediaDeletionQueue');
const previousPrisma = require.cache[prismaPath];
const previousService = require.cache[servicePath];

const mockPrisma = {
  mediaDeletionJob: {
    async findMany() {
      if (!job) return [];
      const now = new Date();
      const eligible =
        (job.status === 'PENDING' && job.nextAttemptAt <= now) ||
        (job.status === 'PROCESSING' && job.leaseUntil <= now);
      return eligible ? [{ ...job }] : [];
    },
    async updateMany(args) {
      if (!job || args.where.id !== syntheticJobId) return { count: 0 };
      if (args.data.status === 'PROCESSING' && args.data.leaseUntil instanceof Date) {
        const now = new Date();
        const eligible =
          (job.status === 'PENDING' && job.nextAttemptAt <= now) ||
          (job.status === 'PROCESSING' && job.leaseUntil <= now);
        if (!eligible) return { count: 0 };
        Object.assign(job, args.data);
        return { count: 1 };
      }
      if (args.where.status === 'PROCESSING' && job.status === 'PROCESSING') {
        Object.assign(job, args.data);
        return { count: 1 };
      }
      return { count: 0 };
    },
    async deleteMany(args) {
      if (job && args.where.id === syntheticJobId && job.status === 'PROCESSING') {
        job = null;
        return { count: 1 };
      }
      return { count: 0 };
    }
  }
};

async function main() {
  const health = await fetch(parsedWorkerUrl.origin + '/health');
  assert.equal(health.status, 200, 'Staging media Worker health check must pass');

  // This randomly generated, reserved synthetic namespace must not already exist.
  // Abort before DELETE if the Worker can see an object at this key.
  const before = await fetch(parsedWorkerUrl.origin + '/' + syntheticObjectKey);
  assert.equal(before.status, 404, 'Synthetic object key must be absent before the test');

  require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma
  };
  delete require.cache[servicePath];
  const { processPendingMediaDeletions } = require('../services/mediaDeletionQueue');

  const originalSecret = process.env.MEDIA_UPLOAD_SECRET;
  try {
    // Intentional first-attempt authentication failure: the Worker rejects this
    // token before accessing R2. No object is created or deleted.
    process.env.MEDIA_UPLOAD_SECRET = originalSecret + '-intentional-phase26-failure';
    const failed = await processPendingMediaDeletions(1);
    assert.deepEqual(failed, { examined: 1, claimed: 1, deleted: 0, retried: 1 });
    assert.ok(job, 'Failed job must remain in the local synthetic outbox');
    assert.equal(job.status, 'PENDING');
    assert.equal(job.attempts, 1);
    assert.equal(job.lastErrorCode, 'MEDIA_DELETE_HTTP_401');

    // Fast-forward only the in-memory synthetic job's retry timestamp.
    job.nextAttemptAt = new Date(Date.now() - 1000);
    process.env.MEDIA_UPLOAD_SECRET = originalSecret;
    const recovered = await processPendingMediaDeletions(1);
    assert.deepEqual(recovered, { examined: 1, claimed: 1, deleted: 1, retried: 0 });
    assert.equal(job, null, 'Recovered synthetic job must be removed from the local outbox');

    const after = await fetch(parsedWorkerUrl.origin + '/' + syntheticObjectKey);
    assert.equal(after.status, 404, 'Synthetic key must remain absent after recovery');

    console.log(JSON.stringify({
      result: 'PASS',
      workerHost: parsedWorkerUrl.hostname,
      firstAttempt: 'HTTP 401 rejected before R2 access; synthetic job retained and retry scheduled',
      recovery: 'Authorized DELETE of confirmed-absent synthetic key returned success',
      r2ObjectCreated: false,
      r2ObjectDeleted: false,
      stagingDatabaseTouched: false,
      syntheticJobStoredIn: 'local in-memory test double only'
    }, null, 2));
  } finally {
    process.env.MEDIA_UPLOAD_SECRET = originalSecret;
  }
}

main()
  .catch(error => {
    console.error('Phase 26 synthetic Worker retry test failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    delete require.cache[servicePath];
    if (previousService) require.cache[servicePath] = previousService;
    if (previousPrisma) require.cache[prismaPath] = previousPrisma;
    else delete require.cache[prismaPath];
  });
