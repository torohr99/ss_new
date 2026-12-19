const prisma = require('../lib/prisma');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const {
  createMediaDeleteToken,
  mediaDeleteRetryDelayMs
} = require('../lib/mediaDeletionPolicy');

const BATCH_SIZE = 20;
const LEASE_MS = 2 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10 * 1000;

async function recordFailure(job, code) {
  const attempts = job.attempts + 1;
  const retryDelayMs = mediaDeleteRetryDelayMs(attempts);
  const nextAttemptAt = new Date(Date.now() + retryDelayMs);
  const errorCode = String(code || 'UNKNOWN').slice(0, 80);
  const updated = await prisma.mediaDeletionJob.updateMany({
    where: { id: job.id, status: 'PROCESSING' },
    data: {
      status: 'PENDING',
      attempts,
      nextAttemptAt,
      leaseUntil: null,
      lastErrorCode: errorCode
    }
  });

  // Emit only bounded operational metadata. Never log owner IDs, object keys,
  // URLs, signed tokens, or response bodies.
  // Keep the complete, bounded diagnostic in one log string. Railway's
  // log collector can truncate separately serialized console arguments.
  console.warn(
    'Media deletion attempt failed; retry scheduled. ' +
    JSON.stringify({
      errorCode,
      attempts,
      retryDelayMs,
      retryRecordUpdated: updated.count === 1
    })
  );
}

async function deleteObject(job) {
  const workerUrl = (process.env.MEDIA_WORKER_URL || '').replace(/\/+$/, '');
  const secret = process.env.MEDIA_UPLOAD_SECRET;

  if (!workerUrl || !secret || secret.length < 32) {
    await recordFailure(job, 'MEDIA_DELETE_NOT_CONFIGURED');
    return false;
  }

  let endpoint;
  try {
    const parsed = new URL(workerUrl);
    if (parsed.protocol !== 'https:') throw new Error('HTTPS required');
    endpoint = parsed.origin + '/delete/' + job.objectKey;
  } catch {
    await recordFailure(job, 'MEDIA_DELETE_WORKER_URL_INVALID');
    return false;
  }

  let token;
  try {
    token = createMediaDeleteToken({
      userId: job.userId,
      objectKey: job.objectKey,
      secret
    });
  } catch {
    await recordFailure(job, 'MEDIA_DELETE_TOKEN_INVALID');
    return false;
  }

  try {
    const response = await fetch(endpoint, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    if (response.ok || response.status === 404) {
      // Remove the completed task so account identifiers and object keys
      // are not retained after the R2 object has been deleted.
      await prisma.mediaDeletionJob.deleteMany({
        where: { id: job.id, status: 'PROCESSING' }
      });
      return true;
    }

    await recordFailure(job, 'MEDIA_DELETE_HTTP_' + response.status);
    return false;
  } catch (error) {
    const code = error?.name === 'TimeoutError' || error?.name === 'AbortError'
      ? 'MEDIA_DELETE_TIMEOUT'
      : 'MEDIA_DELETE_NETWORK_ERROR';
    await recordFailure(job, code);
    return false;
  }
}

async function processPendingMediaDeletions(limit = BATCH_SIZE) {
  const now = new Date();
  const jobs = await prisma.mediaDeletionJob.findMany({
    where: {
      OR: [
        { status: 'PENDING', nextAttemptAt: { lte: now } },
        { status: 'PROCESSING', leaseUntil: { lte: now } }
      ]
    },
    orderBy: { createdAt: 'asc' },
    take: Math.max(1, Math.min(100, Number(limit) || BATCH_SIZE))
  });

  let claimed = 0;
  let deleted = 0;
  let retried = 0;

  for (const job of jobs) {
    const leaseUntil = new Date(Date.now() + LEASE_MS);
    const claim = await prisma.mediaDeletionJob.updateMany({
      where: {
        id: job.id,
        OR: [
          { status: 'PENDING', nextAttemptAt: { lte: now } },
          { status: 'PROCESSING', leaseUntil: { lte: now } }
        ]
      },
      data: { status: 'PROCESSING', leaseUntil }
    });

    if (claim.count !== 1) continue;
    claimed += 1;

    try {
      if (await deleteObject(job)) deleted += 1;
      else retried += 1;
    } catch (error) {
      console.error('Media deletion job processing failed:', safeErrorMetadata(error));
      await recordFailure(job, 'MEDIA_DELETE_JOB_ERROR');
      retried += 1;
    }
  }

  return { examined: jobs.length, claimed, deleted, retried };
}

module.exports = { processPendingMediaDeletions };
