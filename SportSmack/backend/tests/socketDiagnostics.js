const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const setupSocketDiagnostics = require('../lib/socketDiagnostics');

function createSocket() {
  return new EventEmitter();
}

test('tracks active sockets and reports replica identity', () => {
  const io = new EventEmitter();
  const logs = [];
  const logger = {
    info: (...args) => logs.push(args)
  };

  const diagnostics = setupSocketDiagnostics(
    io,
    logger,
    {
      replicaId: 'staging-replica-a',
      intervalMs: 60000
    }
  );

  try {
    const socket = createSocket();
    let serverInfo;

    socket.on('server_info', value => {
      serverInfo = value;
    });

    io.emit('connection', socket);

    assert.deepEqual(serverInfo, {
      replicaId: 'staging-replica-a'
    });
    assert.equal(
      diagnostics.snapshot().activeConnections,
      1
    );
    assert.equal(
      diagnostics.snapshot().totalConnections,
      1
    );

    socket.emit('disconnect', 'client namespace disconnect');

    assert.equal(
      diagnostics.snapshot().activeConnections,
      0
    );
    assert.equal(
      diagnostics.snapshot().totalDisconnects,
      1
    );
  } finally {
    diagnostics.stop();
  }
});

test('reports per-replica runtime pressure during HTTP traffic without request data', () => {
  const io = new EventEmitter();
  const logs = [];
  const diagnostics = setupSocketDiagnostics(
    io,
    { info: (...args) => logs.push(args) },
    {
      replicaId: 'replica-test',
      intervalMs: 60000,
      getActiveHttpRequests: () => 7
    }
  );

  try {
    const fields = diagnostics.report();

    assert.equal(logs.length, 1);
    assert.equal(logs[0][1], 'Replica runtime diagnostics');
    assert.equal(fields.replicaId, 'replica-test');
    assert.equal(fields.activeHttpRequests, 7);
    assert.equal(typeof fields.processCpuPercent, 'number');
    assert.equal(typeof fields.eventLoopUtilizationPercent, 'number');
    assert.equal(typeof fields.eventLoopDelayP95Ms, 'number');
    assert.equal('userId' in fields, false);
    assert.equal('username' in fields, false);
    assert.equal('socketId' in fields, false);
    assert.equal('requestId' in fields, false);
  } finally {
    diagnostics.stop();
  }
});
