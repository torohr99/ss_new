#!/usr/bin/env node

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const axios = require('axios');
const { io } = require('socket.io-client');

const STAGING_API_HOST =
  'sportsmack-api-staging-production.up.railway.app';
const STAGING_FRONTEND_ORIGIN =
  'https://ss-new-backendfromr-git-staging-sport-smack.vercel.app';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function accountIndex(name, fallback) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new Error(`${name} must be an integer from 1 to 100.`);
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
    'Safety stop: this integration test is restricted to the configured SportSmack staging API and frontend.'
  );
}

const password = required('TEST_PASSWORD');
const loadTestSecret = required('LOAD_TEST_SECRET');
const league = required('GAME_LEAGUE').trim().toLowerCase();
const gameId = required('GAME_ID').trim();
const emailPrefix = process.env.TEST_EMAIL_PREFIX || 'loadtest';
const senderIndex = accountIndex('SENDER_INDEX', 1);
const receiverIndex = accountIndex('RECEIVER_INDEX', 2);
const replicaAttempts = Number(process.env.REPLICA_PAIR_ATTEMPTS || 12);

if (!/^[a-z0-9_-]{2,30}$/.test(league)) {
  throw new Error('GAME_LEAGUE contains unsupported characters.');
}
if (!/^[a-zA-Z0-9_-]{1,80}$/.test(gameId)) {
  throw new Error('GAME_ID contains unsupported characters.');
}
if (senderIndex === receiverIndex) {
  throw new Error('SENDER_INDEX and RECEIVER_INDEX must be different.');
}
if (!Number.isInteger(replicaAttempts) || replicaAttempts < 2 || replicaAttempts > 30) {
  throw new Error('REPLICA_PAIR_ATTEMPTS must be an integer from 2 to 30.');
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const clients = [];

async function login(index) {
  const email =
    `${emailPrefix}${String(index).padStart(2, '0')}@sportsmack.local`;

  const response = await axios.post(
    new URL('/api/auth/login', baseUrl).toString(),
    { email, password },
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
      `Staging login failed for configured load-test account index ${index}.`
    );
  }

  return {
    authCookie,
    userId: response.data?.id
  };
}

async function connectSocket(authCookie) {
  const socket = io(baseUrl.origin, {
    autoConnect: false,
    transports: ['websocket'],
    upgrade: false,
    reconnection: false,
    timeout: 10000,
    forceNew: true,
    extraHeaders: {
      ...(authCookie ? { Cookie: authCookie } : {}),
      Origin: frontendUrl.origin
    }
  });

  clients.push(socket);

  const serverInfoPromise = new Promise(resolve => {
    socket.once('server_info', info => resolve(info));
  });

  const connectedPromise = new Promise((resolve, reject) => {
    const onConnect = () => {
      socket.off('connect_error', onError);
      resolve();
    };
    const onError = error => {
      socket.off('connect', onConnect);
      reject(new Error(
        `Socket connection rejected: ${String(error?.message || 'unknown error').slice(0, 120)}`
      ));
    };

    socket.once('connect', onConnect);
    socket.once('connect_error', onError);
  });

  socket.connect();
  await connectedPromise;

  const info = await Promise.race([
    serverInfoPromise,
    sleep(3000).then(() => null)
  ]);

  if (!info || typeof info.replicaId !== 'string' || !info.replicaId) {
    socket.disconnect();
    throw new Error('Connected socket did not report a replica ID.');
  }

  return { socket, replicaId: info.replicaId };
}

function emitAck(socket, event, payload, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    socket.timeout(timeoutMs).emit(event, payload, (error, response) => {
      if (error) {
        reject(new Error(`${event} acknowledgement timed out.`));
      } else {
        resolve(response);
      }
    });
  });
}

async function assertUnauthenticatedSocketRejected() {
  const socket = io(baseUrl.origin, {
    autoConnect: false,
    transports: ['websocket'],
    upgrade: false,
    reconnection: false,
    timeout: 10000,
    forceNew: true,
    extraHeaders: {
      Origin: frontendUrl.origin
    }
  });
  clients.push(socket);

  const rejected = new Promise(resolve => {
    socket.once('connect_error', () => resolve(true));
    socket.once('connect', () => resolve(false));
  });

  socket.connect();
  const wasRejected = await Promise.race([
    rejected,
    sleep(12000).then(() => false)
  ]);
  socket.disconnect();

  assert.equal(
    wasRejected,
    true,
    'A socket without an authentication cookie must be rejected.'
  );
}

async function connectAcrossReplicas(senderCookie, receiverCookie) {
  const sender = await connectSocket(senderCookie);
  let receiver = null;

  for (let attempt = 0; attempt < replicaAttempts; attempt += 1) {
    const candidate = await connectSocket(receiverCookie);
    if (candidate.replicaId !== sender.replicaId) {
      receiver = candidate;
      break;
    }
    candidate.socket.disconnect();
  }

  if (!receiver) {
    sender.socket.disconnect();
    throw new Error(
      `Could not place the two test clients on different API replicas after ${replicaAttempts} attempts.`
    );
  }

  return { sender, receiver };
}

async function joinGame(socket) {
  const result = await emitAck(socket, 'join_game', { league, gameId });
  if (!result?.success) {
    throw new Error(
      `join_game failed: ${String(result?.message || 'no success response').slice(0, 160)}. Confirm GAME_LEAGUE/GAME_ID identify a currently available Game Hub game.`
    );
  }
  return result;
}

async function cleanupExactTestMessage(marker, senderUserId) {
  if (!process.env.DATABASE_URL) {
    return {
      cleaned: false,
      reason: 'DATABASE_URL not supplied; the uniquely marked staging message remains for manual cleanup.'
    };
  }

  if (process.env.SPORTSMACK_TEST_TARGET !== 'staging') {
    throw new Error(
      'Refusing database cleanup unless SPORTSMACK_TEST_TARGET=staging.'
    );
  }

  const expectedHost = required('SPORTSMACK_TEST_DB_HOST');
  const databaseUrl = new URL(process.env.DATABASE_URL);
  if (databaseUrl.hostname !== expectedHost) {
    throw new Error(
      'Refusing database cleanup: DATABASE_URL hostname does not match SPORTSMACK_TEST_DB_HOST.'
    );
  }

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();

  try {
    const result = await prisma.gameMessage.deleteMany({
      where: {
        gameId,
        league,
        userId: senderUserId,
        content: marker
      }
    });
    return {
      cleaned: result.count === 1,
      deletedRows: result.count
    };
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  console.log(
    `Staging Game Hub integration test: league=${league}, gameId=${gameId}, sender account index=${senderIndex}, receiver account index=${receiverIndex}`
  );

  const [senderAccount, receiverAccount] = await Promise.all([
    login(senderIndex),
    login(receiverIndex)
  ]);

  if (!Number.isInteger(senderAccount.userId)) {
    throw new Error('Login response did not include the sender user ID.');
  }

  const marker =
    `PHASE22_SOCKET_INTEGRATION_${crypto.randomUUID()}`;

  let deliveryCount = 0;
  let persistedAfterReconnect = false;
  let cleanup = {
    cleaned: false,
    reason: 'Test did not reach cleanup.'
  };

  try {
    await assertUnauthenticatedSocketRejected();

    const { sender, receiver } = await connectAcrossReplicas(
      senderAccount.authCookie,
      receiverAccount.authCookie
    );

    console.log(
      `Connected across replicas: sender=${sender.replicaId}, receiver=${receiver.replicaId}`
    );

    assert.notEqual(
      sender.replicaId,
      receiver.replicaId,
      'The two clients must be connected to different API replicas.'
    );

    await joinGame(sender.socket);
    await joinGame(receiver.socket);

    receiver.socket.on('new_message', message => {
      if (message?.content === marker) deliveryCount += 1;
    });

    const sendResult = await emitAck(
      sender.socket,
      'send_message',
      { league, gameId, content: marker }
    );

    if (!sendResult?.success) {
      throw new Error(
        `send_message was rejected: ${String(sendResult?.message || 'sender may not follow a team in this game').slice(0, 160)}`
      );
    }

    await sleep(1500);
    assert.equal(
      deliveryCount,
      1,
      'The other replica must receive exactly one copy of the message.'
    );

    receiver.socket.disconnect();

    const reconnectedReceiver = await connectSocket(
      receiverAccount.authCookie
    );
    await joinGame(reconnectedReceiver.socket);

    const persistedMatches = reconnectedReceiver.socket.connected
      ? await joinGameHistoryCheck(reconnectedReceiver.socket)
      : [];

    const matchingHistory = persistedMatches.filter(
      message => message?.content === marker
    );

    assert.equal(
      matchingHistory.length,
      1,
      'The message must appear exactly once in PostgreSQL-backed chat history after reconnect.'
    );
    persistedAfterReconnect = true;

    console.log('PASS: cross-replica fanout, single delivery, and persisted history after reconnect.');
  } finally {
    try {
      cleanup = await cleanupExactTestMessage(marker, senderAccount.userId);
    } catch (error) {
      cleanup = {
        cleaned: false,
        reason: String(error.message || error).slice(0, 200)
      };
    }

    for (const socket of clients) {
      try {
        socket.disconnect();
      } catch {}
    }
  }

  console.log(JSON.stringify({
    result: 'PASS',
    unauthenticatedSocketRejected: true,
    crossReplicaDeliveryCount: deliveryCount,
    exactlyOnceDelivery: deliveryCount === 1,
    persistedAfterReconnect,
    testMessageCleanup: cleanup,
    testMessageMarker: cleanup.cleaned ? undefined : marker
  }, null, 2));

  if (!cleanup.cleaned) {
    console.warn(
      'The test message was not automatically removed. Use the exact testMessageMarker with the staging-only cleanup SQL documented in docs/phase-22-3-socket-integration.md.'
    );
  }
}

async function joinGameHistoryCheck(socket) {
  // join_game returns the latest persisted messages in its acknowledgement.
  // This helper is called only after a fresh socket has rejoined the room.
  const result = await emitAck(socket, 'join_game', { league, gameId });
  if (!result?.success || !Array.isArray(result.messages)) {
    throw new Error('Could not retrieve chat history after reconnect.');
  }
  return result.messages;
}

main().catch(error => {
  console.error('Staging Game Hub integration test failed:', error.message);
  process.exitCode = 1;
});
