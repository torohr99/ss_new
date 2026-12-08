const INTERVAL_MS = 10000;
const REQUIRED_ENV = {
  PRISMA_POOL_DIAGNOSTICS_ENABLED: 'true',
  RAILWAY_PROJECT_NAME: 'SportSmack-Staging',
  NODE_ENV: 'staging'
};

const COUNTER_KEYS = [
  'prisma_client_queries_total',
  'prisma_datasource_queries_total',
  'prisma_pool_connections_opened_total',
  'prisma_pool_connections_closed_total'
];

const GAUGE_KEYS = [
  'prisma_client_queries_active',
  'prisma_client_queries_wait',
  'prisma_pool_connections_open',
  'prisma_pool_connections_busy',
  'prisma_pool_connections_idle'
];

const HISTOGRAM_KEYS = [
  'prisma_client_queries_wait_histogram_ms',
  'prisma_client_queries_duration_histogram_ms',
  'prisma_datasource_queries_duration_histogram_ms'
];

function getUnmetGuards(env = process.env) {
  return Object.entries(REQUIRED_ENV)
    .filter(([key, value]) => env[key] !== value)
    .map(([key]) => key);
}

function isPrismaPoolDiagnosticsEnabled(env = process.env) {
  return getUnmetGuards(env).length === 0;
}

function pickValues(entries, keys) {
  const output = {};
  for (const key of keys) {
    const metric = Array.isArray(entries)
      ? entries.find(entry => entry && entry.key === key)
      : null;
    if (metric && typeof metric.value === 'number') {
      output[key] = metric.value;
    }
  }
  return output;
}

function pickHistograms(entries) {
  const output = {};
  for (const key of HISTOGRAM_KEYS) {
    const metric = Array.isArray(entries)
      ? entries.find(entry => entry && entry.key === key)
      : null;
    const value = metric && metric.value;
    if (
      value &&
      Number.isFinite(value.count) &&
      Number.isFinite(value.sum) &&
      Array.isArray(value.buckets)
    ) {
      output[key] = {
        count: value.count,
        sum: value.sum,
        buckets: value.buckets
          .filter(bucket =>
            Array.isArray(bucket) &&
            bucket.length === 2 &&
            Number.isFinite(bucket[0]) &&
            Number.isFinite(bucket[1])
          )
          .map(([upperBoundMs, count]) => [upperBoundMs, count])
      };
    }
  }
  return output;
}

function compactPrismaMetrics(snapshot) {
  return {
    counters: pickValues(snapshot && snapshot.counters, COUNTER_KEYS),
    gauges: pickValues(snapshot && snapshot.gauges, GAUGE_KEYS),
    histograms: pickHistograms(snapshot && snapshot.histograms)
  };
}

function subtractHistogram(current, previous) {
  const priorBuckets = new Map(
    (previous && previous.buckets || []).map(([bound, count]) => [bound, count])
  );
  return {
    count: Math.max(0, current.count - (previous ? previous.count : 0)),
    sum: Math.max(0, current.sum - (previous ? previous.sum : 0)),
    buckets: current.buckets.map(([bound, count]) => [
      bound,
      Math.max(0, count - (priorBuckets.get(bound) || 0))
    ])
  };
}

function diffPrismaMetrics(current, previous) {
  const counters = {};
  for (const [key, value] of Object.entries(current.counters)) {
    const prior = previous && previous.counters[key];
    counters[key] = prior === undefined
      ? value
      : Math.max(0, value - prior);
  }

  const histograms = {};
  for (const [key, value] of Object.entries(current.histograms)) {
    histograms[key] = subtractHistogram(
      value,
      previous && previous.histograms[key]
    );
  }

  return {
    counters,
    gauges: current.gauges,
    histograms
  };
}

function startPrismaPoolDiagnostics(prisma, logger, env = process.env) {
  const unmetGuards = getUnmetGuards(env);
  if (unmetGuards.length > 0) {
    logger.info(JSON.stringify({
      event: 'prisma_pool_diagnostics_status',
      status: 'disabled',
      unmetGuards
    }));
    return null;
  }

  if (!prisma || !prisma.$metrics || typeof prisma.$metrics.json !== 'function') {
    logger.warn(JSON.stringify({
      event: 'prisma_pool_diagnostics_status',
      status: 'unavailable',
      reason: 'prisma_metrics_api_unavailable'
    }));
    return null;
  }

  logger.info(JSON.stringify({
    event: 'prisma_pool_diagnostics_status',
    status: 'started',
    intervalMs: INTERVAL_MS,
    replicaId: env.RAILWAY_REPLICA_ID || 'unknown'
  }));

  let previous = null;
  let previousTimestamp = null;
  let sampleInProgress = false;

  const sample = async () => {
    if (sampleInProgress) return;
    sampleInProgress = true;

    try {
      const rawMetrics = await prisma.$metrics.json();
      const current = compactPrismaMetrics(rawMetrics);
      const timestamp = new Date().toISOString();
      const delta = diffPrismaMetrics(current, previous);

      logger.info(JSON.stringify({
        event: 'prisma_pool_diagnostics',
        replicaId: env.RAILWAY_REPLICA_ID || 'unknown',
        windowStart: previousTimestamp || 'process_start',
        windowEnd: timestamp,
        intervalMs: INTERVAL_MS,
        ...delta
      }));

      previous = current;
      previousTimestamp = timestamp;
    } catch (error) {
      logger.warn(JSON.stringify({
        event: 'prisma_pool_diagnostics_error',
        replicaId: env.RAILWAY_REPLICA_ID || 'unknown',
        errorName: error && error.name ? String(error.name) : 'Error'
      }));
    } finally {
      sampleInProgress = false;
    }
  };

  // Emit immediately so a short diagnostic window still has a first sample.
  void sample();
  const timer = setInterval(sample, INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
  return () => clearInterval(timer);
}

module.exports = {
  INTERVAL_MS,
  getUnmetGuards,
  isPrismaPoolDiagnosticsEnabled,
  compactPrismaMetrics,
  diffPrismaMetrics,
  startPrismaPoolDiagnostics
};
