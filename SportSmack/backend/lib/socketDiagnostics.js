const { monitorEventLoopDelay, performance } = require('node:perf_hooks');

const REPORT_INTERVAL_MS = 60 * 1000;

module.exports = function setupSocketDiagnostics(
  io,
  logger,
  options = {}
) {
  const replicaId =
    options.replicaId ||
    process.env.RAILWAY_REPLICA_ID ||
    process.env.RENDER_INSTANCE_ID ||
    'local';

  const intervalMs =
    Number.isInteger(options.intervalMs) &&
    options.intervalMs >= 1000
      ? options.intervalMs
      : REPORT_INTERVAL_MS;

  const getActiveHttpRequests =
    typeof options.getActiveHttpRequests === 'function'
      ? options.getActiveHttpRequests
      : () => 0;

  const eventLoop = monitorEventLoopDelay({
    resolution: 20
  });

  eventLoop.enable();

  let previousCpuUsage = process.cpuUsage();
  let previousSampleAt = process.hrtime.bigint();
  let previousEventLoopUtilization = performance.eventLoopUtilization();

  let activeConnections = 0;
  let totalConnections = 0;
  let totalDisconnects = 0;
  let connectionsSinceReport = 0;
  let disconnectsSinceReport = 0;

  io.on('connection', socket => {
    activeConnections += 1;
    totalConnections += 1;
    connectionsSinceReport += 1;

    // Replica identity is already exposed by the HTTP X-Replica-ID header.
    // This event lets staging socket tests attribute connections to replicas.
    socket.emit('server_info', {
      replicaId
    });

    socket.once('disconnect', () => {
      activeConnections = Math.max(
        0,
        activeConnections - 1
      );
      totalDisconnects += 1;
      disconnectsSinceReport += 1;
    });
  });

  const snapshot = () => ({
    replicaId,
    activeConnections,
    totalConnections,
    totalDisconnects
  });

  const report = () => {
    const now = process.hrtime.bigint();
    const elapsedMs = Math.max(
      Number(now - previousSampleAt) / 1e6,
      1
    );
    const cpuUsage = process.cpuUsage(previousCpuUsage);
    previousCpuUsage = process.cpuUsage();
    previousSampleAt = now;

    const eventLoopUtilizationSnapshot =
      performance.eventLoopUtilization();
    const eventLoopUtilization =
      performance.eventLoopUtilization(
        previousEventLoopUtilization
      );
    previousEventLoopUtilization = eventLoopUtilizationSnapshot;

    const memory = process.memoryUsage();
    let activeHttpRequests = 0;

    try {
      const active = Number(getActiveHttpRequests());
      activeHttpRequests =
        Number.isFinite(active) && active > 0
          ? Math.floor(active)
          : 0;
    } catch {
      // Diagnostics must never interfere with request handling.
    }

    const eventLoopDelayP50Ms = Number(
      (eventLoop.percentile(50) / 1e6).toFixed(2)
    );
    const eventLoopDelayP95Ms = Number(
      (eventLoop.percentile(95) / 1e6).toFixed(2)
    );
    const eventLoopDelayMaxMs = Number(
      (eventLoop.max / 1e6).toFixed(2)
    );
    const processCpuPercent = Number(
      (
        ((cpuUsage.user + cpuUsage.system) / 1000 / elapsedMs) *
        100
      ).toFixed(2)
    );
    const eventLoopUtilizationPercent = Number(
      (eventLoopUtilization.utilization * 100).toFixed(2)
    );

    const fields = {
      ...snapshot(),
      activeHttpRequests,
      connectionsSinceReport,
      disconnectsSinceReport,
      eventLoopDelayP50Ms,
      eventLoopDelayP95Ms,
      eventLoopDelayMaxMs,
      eventLoopUtilizationPercent,
      processCpuPercent,
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed
    };

    // Emit one low-cardinality snapshot per active replica during HTTP or
    // Socket.IO traffic, and also when CPU/event-loop pressure is detected.
    // No request, user, socket, SQL, or payload data is recorded.
    const shouldReport =
      connectionsSinceReport > 0 ||
      disconnectsSinceReport > 0 ||
      activeConnections > 0 ||
      activeHttpRequests > 0 ||
      processCpuPercent >= 50 ||
      eventLoopDelayP95Ms >= 50 ||
      eventLoopDelayMaxMs >= 100 ||
      eventLoopUtilizationPercent >= 50;

    if (shouldReport) {
      logger.info(
        fields,
        'Replica runtime diagnostics'
      );
    }

    connectionsSinceReport = 0;
    disconnectsSinceReport = 0;
    eventLoop.reset();

    return fields;
  };

  const timer = setInterval(report, intervalMs);
  timer.unref();

  return {
    snapshot,
    report,
    stop() {
      clearInterval(timer);
      eventLoop.disable();
    }
  };
};
