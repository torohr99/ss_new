#!/usr/bin/env node

const axios = require('axios');
const { io } = require('socket.io-client');
const { monitorEventLoopDelay } = require('node:perf_hooks');

const STAGING_API_HOST =
  'sportsmack-api-staging-production.up.railway.app';
const STAGING_FRONTEND_ORIGIN =
  'https://ss-new-backendfromr-git-staging-sport-smack.vercel.app';

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required.`);
  }
  return value;
}

function integerEnv(name, fallback, min, max) {
  const raw = process.env[name];
  const value = raw === undefined
    ? fallback
    : Number(raw);

  if (
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `${name} must be an integer from ${min} to ${max}.`
    );
  }

  return value;
}

const baseUrl = new URL(required('BASE_URL'));
const frontendUrl = new URL(required('FRONTEND_URL'));

if (
  baseUrl.protocol !== 'https:' ||
  baseUrl.hostname !== STAGING_API_HOST ||
  frontendUrl.origin !== STAGING_FRONTEND_ORIGIN
) {
  throw new Error(
    'Safety stop: this load test is restricted to the configured SportSmack staging API and frontend.'
  );
}

const password = required('TEST_PASSWORD');
const loadTestSecret = required('LOAD_TEST_SECRET');
const targetConnections = integerEnv(
  'TARGET_CONNECTIONS',
  100,
  1,
  2000
);
const userCount = integerEnv(
  'USER_COUNT',
  25,
  1,
  100
);
const rampSeconds = integerEnv(
  'RAMP_SECONDS',
  60,
  1,
  1800
);
const holdSeconds = integerEnv(
  'HOLD_SECONDS',
  180,
  10,
  3600
);
const loginDelayMs = integerEnv(
  'LOGIN_DELAY_MS',
  1000,
  250,
  10000
);
const emailPrefix =
  process.env.TEST_EMAIL_PREFIX || 'loadtest';

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1
  );
  return Number(sorted[index].toFixed(2));
}

async function loginUsers() {
  const users = [];

  for (let i = 1; i <= userCount; i += 1) {
    const email =
      `${emailPrefix}${String(i).padStart(2, '0')}@sportsmack.local`;

    const response = await axios.post(
      new URL('/api/auth/login', baseUrl).toString(),
      {
        email,
        password
      },
      {
        timeout: 15000,
        headers: {
          Origin: frontendUrl.origin,
          'X-Load-Test-Secret': loadTestSecret
        }
      }
    );

    const cookies = response.headers['set-cookie'] || [];
    const authCookie = cookies
      .map(cookie => cookie.split(';', 1)[0])
      .find(cookie => cookie.startsWith('smack_auth='));

    if (response.status !== 200 || !authCookie) {
      throw new Error(
        `Staging login failed for load-test account ${i}; HTTP ${response.status} or missing auth cookie.`
      );
    }

    users.push({ authCookie });

    if (i < userCount) {
      await sleep(loginDelayMs);
    }
  }

  return users;
}

async function main() {
  console.log(
    `Staging Socket.IO test: target=${targetConnections}, accounts=${userCount}, ramp=${rampSeconds}s, hold=${holdSeconds}s`
  );

  const users = await loginUsers();
  console.log(`Authenticated ${users.length} staging load-test accounts.`);

  const clients = [];
  const connectLatencies = [];
  const replicaConnections = new Map();
  const eventLoop = monitorEventLoopDelay({
    resolution: 20
  });

  eventLoop.enable();

  let connected = 0;
  let connectErrors = 0;
  let unexpectedDisconnects = 0;
  let plannedShutdown = false;
  let maxRssBytes = process.memoryUsage().rss;

  const memoryTimer = setInterval(() => {
    maxRssBytes = Math.max(
      maxRssBytes,
      process.memoryUsage().rss
    );
  }, 1000);
  memoryTimer.unref();

  const rampIntervalMs =
    (rampSeconds * 1000) / targetConnections;

  for (let i = 0; i < targetConnections; i += 1) {
    const user = users[i % users.length];
    const startedAt = Date.now();

    const socket = io(baseUrl.origin, {
      transports: ['websocket'],
      upgrade: false,
      reconnection: false,
      timeout: 10000,
      forceNew: true,
      extraHeaders: {
        Cookie: user.authCookie,
        Origin: frontendUrl.origin
      }
    });

    clients.push(socket);

    socket.on('server_info', info => {
      const replicaId =
        typeof info?.replicaId === 'string'
          ? info.replicaId
          : 'unknown';
      replicaConnections.set(
        replicaId,
        (replicaConnections.get(replicaId) || 0) + 1
      );
    });

    socket.on('connect', () => {
      connected += 1;
      connectLatencies.push(Date.now() - startedAt);
    });

    socket.on('connect_error', () => {
      connectErrors += 1;
    });

    socket.on('disconnect', () => {
      if (!plannedShutdown) {
        unexpectedDisconnects += 1;
      }
    });

    if (i + 1 < targetConnections) {
      await sleep(rampIntervalMs);
    }
  }

  console.log('Connection ramp complete; allowing handshakes to settle.');
  await sleep(15000);

  console.log(
    `Holding test connections for ${holdSeconds} seconds; currently connected=${connected}.`
  );
  await sleep(holdSeconds * 1000);

  plannedShutdown = true;
  for (const socket of clients) {
    socket.disconnect();
  }

  await sleep(1000);
  clearInterval(memoryTimer);

  const result = {
    targetConnections,
    successfulConnections: connected,
    connectionErrors: connectErrors,
    unexpectedDisconnects,
    connectionSuccessRate: Number(
      (connected / targetConnections).toFixed(4)
    ),
    connectLatencyMs: {
      p50: percentile(connectLatencies, 50),
      p95: percentile(connectLatencies, 95),
      max: connectLatencies.length
        ? Math.max(...connectLatencies)
        : null
    },
    connectionsByReplica: Object.fromEntries(
      replicaConnections.entries()
    ),
    replicaIdentifiedConnections: [...replicaConnections.values()]
      .reduce((sum, count) => sum + count, 0),
    eventLoopDelayMs: {
      p50: Number((eventLoop.percentile(50) / 1e6).toFixed(2)),
      p95: Number((eventLoop.percentile(95) / 1e6).toFixed(2)),
      max: Number((eventLoop.max / 1e6).toFixed(2))
    },
    generator: {
      rssBytesAtEnd: process.memoryUsage().rss,
      maxRssBytes
    },
    holdSeconds
  };

  eventLoop.disable();
  console.log('\nSocket.IO load-test summary:');
  console.log(JSON.stringify(result, null, 2));

  if (
    result.connectionSuccessRate < 0.99 ||
    unexpectedDisconnects > 0
  ) {
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(
    'Socket.IO staging load test failed:',
    error.message
  );
  process.exitCode = 1;
});
