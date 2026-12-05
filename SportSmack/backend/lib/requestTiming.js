// Capture time as soon as a request enters the Express middleware chain.
// This intentionally excludes time spent before Express receives the request
// (for example, network transit and hosting-proxy queueing).
function markRequestStarted(req, res, next) {
  if (typeof req.requestStartedAt !== 'bigint') {
    req.requestStartedAt = process.hrtime.bigint();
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

module.exports = markRequestStarted;
