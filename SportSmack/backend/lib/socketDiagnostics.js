const { monitorEventLoopDelay } = require('node:perf_hooks');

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

  const eventLoop = monitorEventLoopDelay({
    resolution: 20
  });

  eventLoop.enable();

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
    const memory = process.memoryUsage();

    const fields = {
      ...snapshot(),
      connectionsSinceReport,
      disconnectsSinceReport,
      eventLoopDelayP50Ms: Number(
        (eventLoop.percentile(50) / 1e6).toFixed(2)
      ),
      eventLoopDelayP95Ms: Number(
        (eventLoop.percentile(95) / 1e6).toFixed(2)
      ),
      eventLoopDelayMaxMs: Number(
        (eventLoop.max / 1e6).toFixed(2)
      ),
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed
    };

    if (
      connectionsSinceReport > 0 ||
      disconnectsSinceReport > 0 ||
      activeConnections > 0
    ) {
      logger.info(
        fields,
        'Socket.IO capacity diagnostics'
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
