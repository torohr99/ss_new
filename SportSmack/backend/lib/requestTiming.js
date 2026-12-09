// Capture time as soon as a request enters the Express middleware chain.
// This intentionally excludes time spent before Express receives the request
// (for example, network transit and hosting-proxy queueing).
let activeRequests = 0;

function markRequestStarted(req, res, next) {
  if (typeof req.requestStartedAt !== 'bigint') {
    req.requestStartedAt = process.hrtime.bigint();
  }

  // Track only an aggregate in-flight count. Never retain request metadata.
  if (
    !req.requestTimingTracked &&
    res &&
    typeof res.once === 'function'
  ) {
    req.requestTimingTracked = true;
    activeRequests += 1;
    let completed = false;

    const markCompleted = () => {
      if (completed) return;
      completed = true;
      activeRequests = Math.max(0, activeRequests - 1);
    };

    res.once('finish', markCompleted);
    res.once('close', markCompleted);
  }

  // Set timing headers immediately before Node commits the response headers.
  // This uses writeHead rather than end because compression and other response
  // middleware may wrap/replace res.end after this middleware has run.
  if (
    res &&
    typeof res.writeHead === 'function' &&
    !res.requestTimingWriteHeadWrapped
  ) {
    const originalWriteHead = res.writeHead;
    res.requestTimingWriteHeadWrapped = true;
    res.writeHead = function (...args) {
      if (!res.headersSent && typeof req.requestStartedAt === 'bigint') {
        const durationMs =
          Number(process.hrtime.bigint() - req.requestStartedAt) / 1e6;
        const formattedDuration = durationMs.toFixed(2);
        res.setHeader('X-App-Request-Duration-Ms', formattedDuration);
        res.setHeader('Server-Timing', `app;dur=${formattedDuration}`);
      }

      return originalWriteHead.apply(this, args);
    };
  }

  next();
}

markRequestStarted.getActiveRequests = () => activeRequests;

module.exports = markRequestStarted;
