const LATENCY_BUCKETS_MS = Object.freeze([
  10, 25, 50, 100, 250, 500, 1000, 2500, 5000
]);

const ROUTE_GROUP_PREFIXES = Object.freeze([
  '/api/admin/moderation',
  '/api/admin/invitations',
  '/api/admin/metrics',
  '/api/auth',
  '/api/users',
  '/api/moderation',
  '/api/teams',
  '/api/media',
  '/api/posts',
  '/api/search',
  '/api/sports',
  '/api/fantasy',
  '/api/ai',
  '/api/gamecast',
  '/api'
]);
const ALLOWED_METHODS = new Set([
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'
]);

function classifyRouteGroup(method, requestPath) {
  const normalizedMethod = ALLOWED_METHODS.has(method) ? method : 'OTHER';
  const safePath = typeof requestPath === 'string' ? requestPath : '';
  const prefix = ROUTE_GROUP_PREFIXES.find(candidate =>
    safePath === candidate || safePath.startsWith(candidate + '/')
  ) || 'other';

  return `${normalizedMethod} ${prefix}`;
}

const metrics = {
  startedAt: new Date(),
  requests: 0,
  errors: 0,
  statusCodes: {},
  totalDurationMs: 0,
  slowRequests: 0,
  latencyBuckets: Array(LATENCY_BUCKETS_MS.length + 1).fill(0),
  routeGroups: {},

  recordRequest(statusCode, durationMs = 0, method = 'OTHER', requestPath = '') {
    this.requests += 1;

    const normalizedStatus = Number.isInteger(statusCode)
      ? statusCode
      : 0;
    const key = String(normalizedStatus);
    this.statusCodes[key] = (this.statusCodes[key] || 0) + 1;

    if (normalizedStatus >= 500) {
      this.errors += 1;
    }

    const duration = Number.isFinite(durationMs)
      ? Math.max(0, durationMs)
      : 0;

    this.totalDurationMs += duration;

    const routeGroup = classifyRouteGroup(method, requestPath);
    this.routeGroups[routeGroup] = (this.routeGroups[routeGroup] || 0) + 1;

    if (duration >= 500) {
      this.slowRequests += 1;
    }

    const bucketIndex = LATENCY_BUCKETS_MS.findIndex(
      boundary => duration <= boundary
    );
    this.latencyBuckets[
      bucketIndex === -1 ? LATENCY_BUCKETS_MS.length : bucketIndex
    ] += 1;
  },

  percentileUpperBound(percentile) {
    if (this.requests === 0) return null;

    const target = Math.ceil(this.requests * percentile);
    let cumulative = 0;

    for (let index = 0; index < this.latencyBuckets.length; index += 1) {
      cumulative += this.latencyBuckets[index];

      if (cumulative >= target) {
        return index < LATENCY_BUCKETS_MS.length
          ? LATENCY_BUCKETS_MS[index]
          : null;
      }
    }

    return null;
  },

  snapshot() {
    const averageDurationMs = this.requests > 0
      ? this.totalDurationMs / this.requests
      : 0;
    const errorRate = this.requests > 0
      ? this.errors / this.requests
      : 0;
    const slowRequestRate = this.requests > 0
      ? this.slowRequests / this.requests
      : 0;

    let cumulative = 0;
    const latencyHistogram = LATENCY_BUCKETS_MS.map((boundary, index) => {
      cumulative += this.latencyBuckets[index];
      return { leMs: boundary, count: cumulative };
    });
    cumulative += this.latencyBuckets[LATENCY_BUCKETS_MS.length];
    latencyHistogram.push({ leMs: '+Inf', count: cumulative });

    return {
      startedAt: this.startedAt.toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      replicaId: process.env.RAILWAY_REPLICA_ID ||
        process.env.RENDER_INSTANCE_ID || 'local',
      requests: this.requests,
      errors: this.errors,
      errorRate,
      slowRequests: this.slowRequests,
      slowRequestRate,
      averageDurationMs,
      // These are upper bounds from a fixed histogram, not exact quantiles.
      latencyPercentileUpperBoundsMs: {
        p50: this.percentileUpperBound(0.50),
        p95: this.percentileUpperBound(0.95),
        p99: this.percentileUpperBound(0.99)
      },
      latencyHistogram,
      statusCodes: { ...this.statusCodes },
      // Fixed method/prefix labels only; never expose raw paths or identifiers.
      routeGroups: { ...this.routeGroups },
      memory: process.memoryUsage()
    };
  }
};

module.exports = metrics;
