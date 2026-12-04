// Capture time as soon as a request enters the Express middleware chain.
// This intentionally excludes time spent before Express receives the request
// (for example, network transit and hosting-proxy queueing).
function markRequestStarted(req, res, next) {
  if (typeof req.requestStartedAt !== 'bigint') {
    req.requestStartedAt = process.hrtime.bigint();
  }

  // Expose the in-process duration on the response so load tests can compare
  // it with client-observed HTTP duration for the exact same request.
  // Wrap end rather than using the finish event because response headers must
  // be set before Node commits them.
  if (res && typeof res.end === 'function' && !res.requestTimingEndWrapped) {
    const originalEnd = res.end;
    res.requestTimingEndWrapped = true;
    res.end = function (...args) {
      if (!res.headersSent && typeof req.requestStartedAt === 'bigint') {
        const durationMs =
          Number(process.hrtime.bigint() - req.requestStartedAt) / 1e6;
        const formattedDuration = durationMs.toFixed(2);
        res.setHeader('X-App-Request-Duration-Ms', formattedDuration);
        res.setHeader('Server-Timing', `app;dur=${formattedDuration}`);
      }
      return originalEnd.apply(this, args);
    };
  }

  next();
}

module.exports = markRequestStarted;
