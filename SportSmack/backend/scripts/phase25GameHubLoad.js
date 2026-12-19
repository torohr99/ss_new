#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const axios = require('axios');
const { io } = require('socket.io-client');

const STAGING_API_HOST = 'sportsmack-api-staging-production.up.railway.app';
const STAGING_FRONTEND_ORIGIN = 'https://ss-new-backendfromr-git-staging-sport-smack.vercel.app';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function integerEnv(name, fallback, min, max) {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}.`);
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
  throw new Error('Safety stop: this workload is restricted to the configured SportSmack staging API and frontend.');
}

const password = required('TEST_PASSWORD');
const loadTestSecret = required('LOAD_TEST_SECRET');
const league = required('GAME_LEAGUE').trim().toLowerCase();
const gameId = required('GAME_ID').trim();
const emailPrefix = process.env.TEST_EMAIL_PREFIX || 'loadtest';
const accountIndex = integerEnv('TEST_ACCOUNT_INDEX', 1, 1, 1);
const targetConnections = integerEnv('TARGET_CONNECTIONS', 10, 2, 10);
const rampSeconds = integerEnv('RAMP_SECONDS', 60, 10, 120);
const holdSeconds = integerEnv('HOLD_SECONDS', 600, 60, 600);
const messageIntervalSeconds = integerEnv('MESSAGE_INTERVAL_SECONDS', 30, 30, 120);

if (!/^[a-z0-9_-]{2,30}$/.test(league)) {
  throw new Error('GAME_LEAGUE contains unsupported characters.');
}
const supportedLeagues = new Set(['nfl', 'nba', 'mlb', 'nhl', 'ncaam', 'ncaaw', 'ncaaf', 'ncaab', 'wnba', 'premier-league']);
if (!supportedLeagues.has(league) || !/^\\d{5,20}$/.test(gameId)) {
  throw new Error('GAME_LEAGUE must be supported and GAME_ID must be a numeric ESPN event ID.');
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const clients = [];
const messageCounts = new Map();
const replicaCounts = new Map();
let unexpectedDisconnects = 0;
let plannedShutdown = false;

async function login() {
  const email = `${emailPrefix}${String(accountIndex).padStart(2, '0')}@sportsmack.local`;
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
    throw new Error('Staging login failed for loadtest01 or the auth cookie was missing.');
  }
  return authCookie;
}

function emitAck(socket, event, payload, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    socket.timeout(timeoutMs).emit(event, payload, (error, response) => {
      if (error) reject(new Error(`${event} acknowledgement timed out.`));
      else resolve(response);
    });
  });
}

async function connectRoomMember(authCookie, index) {
  const socket = io(baseUrl.origin, {
    autoConnect: false,
    transports: ['websocket'],
    upgrade: false,
    reconnection: false,
    timeout: 10000,
    forceNew: true,
    extraHeaders: {
      Cookie: authCookie,
      Origin: frontendUrl.origin
    }
  });
  clients.push(socket);

  const infoPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket did not report server_info within 5 seconds.')), 5000);
    socket.once('server_info', info => {
      clearTimeout(timer);
      resolve(info);
    });
  });

  const connectedPromise = new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', error => reject(new Error(
      `Socket ${index + 1} connection failed: ${String(error?.message || 'unknown').slice(0, 120)}`
    )));
  });

  socket.on('disconnect', () => {
    if (!plannedShutdown) unexpectedDisconnects += 1;
  });

  socket.connect();
  await connectedPromise;
  const info = await infoPromise;
  if (typeof info?.replicaId !== 'string' || !info.replicaId) {
    throw new Error('Connected socket did not report a replica ID.');
  }

  replicaCounts.set(info.replicaId, (replicaCounts.get(info.replicaId) || 0) + 1);

  socket.on('new_message', message => {
    if (typeof message?.content !== 'string') return;
    const state = messageCounts.get(message.content);
    if (state) state.set(index, (state.get(index) || 0) + 1);
  });

  const joined = await emitAck(socket, 'join_game', { league, gameId });
  if (!joined?.success) {
    throw new Error(`Game Hub join failed for room member ${index + 1}: ${String(joined?.message || 'unknown').slice(0, 160)}`);
  }
  if (joined.readOnly) {
    throw new Error(
      `Game Hub room is read-only for room member ${index + 1}: ${String(joined.readOnlyReason || 'no reason supplied').slice(0, 160)}`
    );
  }

  return {
    socket,
    replicaId: info.replicaId,
    history: joined.messages || [],
    readOnly: Boolean(joined.readOnly),
    readOnlyReason: joined.readOnlyReason || null
  };
}

async function waitForFanout(marker, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const counts = messageCounts.get(marker);
    if (counts && counts.size === targetConnections) {
      const values = [...counts.values()];
      if (values.every(count => count === 1)) return;
      if (values.some(count => count > 1)) {
        throw new Error('Duplicate new_message delivery detected.');
      }
    }
    await sleep(100);
  }

  const counts = messageCounts.get(marker) || new Map();
  throw new Error(`Fanout incomplete: ${counts.size}/${targetConnections} room sockets received the message.`);
}

async function main() {
  const markerPrefix = `PHASE25_GAMEHUB_${crypto.randomUUID().replace(/-/g, '')}_`;
  const messageCount = Math.floor(holdSeconds / messageIntervalSeconds);

  console.log(JSON.stringify({
    stage: '25.2 active Game Hub',
    target: 'staging',
    league,
    gameId,
    account: 'loadtest01',
    targetRoomConnections: targetConnections,
    rampSeconds,
    holdSeconds,
    messageIntervalSeconds,
    plannedMessages: messageCount,
    markerPrefix
  }));

  const authCookie = await login();
  console.log('Authenticated the single approved Game Hub test account.');

  const members = [];
  const rampDelayMs = (rampSeconds * 1000) / targetConnections;
  for (let i = 0; i < targetConnections; i += 1) {
    members.push(await connectRoomMember(authCookie, i));
    if (i + 1 < targetConnections) await sleep(rampDelayMs);
  }

  assert.equal(members.length, targetConnections);
  assert.ok(replicaCounts.size >= 2, 'Room sockets must span both API replicas to validate cross-replica fanout.');
  console.log('All room sockets joined; replica distribution:', JSON.stringify(Object.fromEntries(replicaCounts)));

  const holdStartedAt = Date.now();
  const markers = [];

  for (let i = 0; i < messageCount; i += 1) {
    const scheduledAt = holdStartedAt + i * messageIntervalSeconds * 1000;
    const delay = scheduledAt - Date.now();
    if (delay > 0) await sleep(delay);

    const marker = `${markerPrefix}${String(i + 1).padStart(3, '0')}`;
    markers.push(marker);
    messageCounts.set(marker, new Map());

    const result = await emitAck(
      members[0].socket,
      'send_message',
      { league, gameId, content: marker }
    );
    if (!result?.success) {
      throw new Error(`Game Hub send_message rejected marker ${i + 1}: ${String(result?.message || 'unknown').slice(0, 160)}`);
    }

    await waitForFanout(marker);
    console.log(`PASS message ${i + 1}/${messageCount}: delivered exactly once to all ${targetConnections} room sockets.`);
  }

  const holdDeadline = holdStartedAt + holdSeconds * 1000;
  if (holdDeadline > Date.now()) await sleep(holdDeadline - Date.now());

  assert.equal(unexpectedDisconnects, 0, 'No room socket should disconnect unexpectedly during the hold.');
  assert.ok(clients.every(socket => socket.connected), 'All room sockets must remain connected through the hold.');

  // Verify durable history using a fresh connection after the active hold.
  const historySocket = await connectRoomMember(authCookie, targetConnections);
  const historyMatches = historySocket.history.filter(message =>
    typeof message?.content === 'string' && message.content.startsWith(markerPrefix)
  );
  assert.equal(historyMatches.length, markers.length, 'Every test message must be present exactly once in persisted chat history.');
  for (const marker of markers) {
    assert.equal(historyMatches.filter(message => message.content === marker).length, 1);
  }

  plannedShutdown = true;
  for (const socket of clients) socket.disconnect();

  console.log(JSON.stringify({
    result: 'PASS',
    target: 'staging',
    game: `${league}/${gameId}`,
    account: 'loadtest01',
    distinctRoomConnections: targetConnections,
    distinctUserAccounts: 1,
    activeSenders: 1,
    messagesSent: markers.length,
    messageIntervalSeconds,
    replicaDistribution: Object.fromEntries(replicaCounts),
    crossReplicaFanout: true,
    everyMessageDeliveredExactlyOnceToEveryRoomSocket: true,
    unexpectedDisconnects,
    persistedHistoryCount: historyMatches.length,
    cleanupRequired: true,
    cleanupMarkerPrefix: markerPrefix
  }, null, 2));
}

main().catch(error => {
  plannedShutdown = true;
  for (const socket of clients) {
    try { socket.disconnect(); } catch {}
  }
  console.error('Phase 25 active Game Hub workload failed:', error.message);
  process.exitCode = 1;
});
