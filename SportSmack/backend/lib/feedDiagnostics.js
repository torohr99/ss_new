const DEFAULT_SLOW_FEED_THRESHOLD_MS = 250;

function getSlowFeedThresholdMs(value = process.env.FEED_DIAGNOSTICS_SLOW_MS) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 50 && parsed <= 10000
    ? parsed
    : DEFAULT_SLOW_FEED_THRESHOLD_MS;
}

function logFeedDiagnostics(logger, details) {
  if (!details || !Number.isFinite(details.durationMs)) return false;

  const thresholdMs = getSlowFeedThresholdMs();
  const requestDurationMs = Number.isFinite(details.requestDurationMs)
    ? details.requestDurationMs
    : 0;

  // Route duration measures feed work; request duration also captures
  // middleware, serialization, and response delivery. Log if either is slow.
  if (Math.max(details.durationMs, requestDurationMs) < thresholdMs) return false;

  // Explicit allow-list: never log request payloads, user IDs, SQL, or content.
  const fields = {
    event: 'feed_diagnostics',
    feedType: details.feedType,
    requestId: details.requestId || null,
    replicaId: details.replicaId || 'local',
    thresholdMs,
    durationMs: Math.round(details.durationMs * 100) / 100,
    requestDurationMs: Math.round(requestDurationMs * 100) / 100,
    socialGraphDurationMs: Math.round((details.socialGraphDurationMs || 0) * 100) / 100,
    friendshipQueryDurationMs: Math.round((details.friendshipQueryDurationMs || 0) * 100) / 100,
    blockQueryDurationMs: Math.round((details.blockQueryDurationMs || 0) * 100) / 100,
    postsQueryDurationMs: Math.round((details.postsQueryDurationMs || 0) * 100) / 100,
    postFetchDurationMs: Math.round((details.postFetchDurationMs || 0) * 100) / 100,
    countAggregationDurationMs: Math.round((details.countAggregationDurationMs || 0) * 100) / 100,
    likeCountQueryDurationMs: Math.round((details.likeCountQueryDurationMs || 0) * 100) / 100,
    commentCountQueryDurationMs: Math.round((details.commentCountQueryDurationMs || 0) * 100) / 100,
    returnedPosts: details.returnedPosts,
    friendshipCount: details.friendshipCount,
    blockedRelationshipCount: details.blockedRelationshipCount
  };

  // Serialize the allow-listed record as the message so it remains searchable
  // even when staging uses Winston's simple (non-JSON) console format.
  logger.warn(JSON.stringify(fields));
  return true;
}

module.exports = logFeedDiagnostics;
module.exports.getSlowFeedThresholdMs = getSlowFeedThresholdMs;
