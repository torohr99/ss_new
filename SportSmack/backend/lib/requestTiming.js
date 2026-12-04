// Capture time as soon as a request enters the Express middleware chain.
// This intentionally excludes time spent before Express receives the request
// (for example, network transit and hosting-proxy queueing).
function markRequestStarted(req, res, next) {
  if (typeof req.requestStartedAt !== 'bigint') {
    req.requestStartedAt = process.hrtime.bigint();
  }

  next();
}

module.exports = markRequestStarted;
