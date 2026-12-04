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
  if (details.durationMs < thresholdMs) return false;

  // Explicit allow-list: never log request payloads, user IDs, SQL, or content.
  const fields = {
    event: 'feed_diagnostics',
    feedType: details.feedType,
    requestId: details.requestId || null,
    replicaId: details.replicaId || 'local',
    thresholdMs,
    durationMs: Math.round(details.durationMs * 100) / 100,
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

  logger.warn(fields, 'Slow feed request diagnostics');
  return true;
}

module.exports = logFeedDiagnostics;
module.exports.getSlowFeedThresholdMs = getSlowFeedThresholdMs;
