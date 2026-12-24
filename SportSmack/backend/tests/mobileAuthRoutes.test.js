const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');

process.env.JWT_SECRET = 'test-only-jwt-secret-with-at-least-thirty-two-bytes';

const users = [];
const sessions = [];
let nextUserId = 1;

function matches(record, where = {}) {
  for (const [key, expected] of Object.entries(where)) {
    if (key === 'OR') {
      if (!expected.some(condition => matches(record, condition))) return false;
      continue;
    }
    const actual = record[key];
    if (key === 'usedRefreshTokenHashes' && expected && typeof expected === 'object' && 'has' in expected) {
      if (!Array.isArray(actual) || !actual.includes(expected.has)) return false;
      continue;
    }
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      if ('gt' in expected && !(actual instanceof Date && actual > expected.gt)) return false;
    } else if (expected === null) {
      if (actual !== null && actual !== undefined) return false;
    } else if (actual !== expected) return false;
  }
  return true;
}

const prismaMock = {
  user: {
    async findUnique({ where }) { return users.find(user => matches(user, where)) || null; }
  },
  mobileSession: {
    async create({ data }) {
      const session = { id: crypto.randomUUID(), ...data, usedRefreshTokenHashes: [], revokedAt: null, createdAt: new Date() };
      sessions.push(session);
      return session;
    },
    async findFirst({ where, include }) {
      const session = sessions.find(item => matches(item, where)) || null;
      if (!session) return null;
      return include?.user ? { ...session, user: users.find(user => user.id === session.userId) } : session;
    },
    async findMany({ where, orderBy, select }) {
      return sessions.filter(item => matches(item, where)).map(({ id, deviceName, createdAt, lastUsedAt, expiresAt }) => ({ id, deviceName, createdAt, lastUsedAt, expiresAt }));
    },
    async updateMany({ where, data }) {
      const matchesList = sessions.filter(item => matches(item, where));
      matchesList.forEach(item => {
        for (const [key, value] of Object.entries(data)) {
          if (key === 'usedRefreshTokenHashes' && value && value.push) item[key].push(value.push);
          else Object.assign(item, { [key]: value });
        }
      });
      return { count: matchesList.length };
    }
  }
};

const prismaPath = require.resolve('../lib/prisma');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: prismaMock };
const mobileAuthRoutes = require('../routes/mobileAuth');
const app = express();
app.use(express.json());
app.use('/api/mobile-auth', mobileAuthRoutes);
const server = http.createServer(app);
let baseUrl;

test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});
test.after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});
test.beforeEach(async () => {
  users.length = 0;
  sessions.length = 0;
  nextUserId = 1;
  users.push({
    id: nextUserId++,
    username: 'mobile-user',
    email: 'mobile@example.com',
    password_hash: await bcrypt.hash('correct-horse-battery', 4),
    isVerified: true,
    profile_pic: null,
    postPrivacy: 'FRIENDS_ONLY'
  });
});

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch(baseUrl + path, { method: 'POST', headers, body: JSON.stringify(body) });
}

test('mobile login returns a short-lived access token and only stores a refresh-token hash', async () => {
  const response = await post('/api/mobile-auth/login', {
    email: ' MOBILE@example.com ', password: 'correct-horse-battery', deviceName: 'Test iPhone'
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  const claims = jwt.verify(body.accessToken, process.env.JWT_SECRET);
  assert.equal(claims.typ, 'mobile_access');
  assert.equal(claims.id, 1);
  assert.ok(claims.exp - claims.iat <= 600);
  assert.match(body.refreshToken, /^[a-f0-9]{64}$/);
  assert.notEqual(sessions[0].refreshTokenHash, body.refreshToken);
  assert.equal(sessions[0].deviceName, 'Test iPhone');
});

test('refresh rotates credentials and replaying the previous token revokes the device session', async () => {
  const login = await post('/api/mobile-auth/login', { email: 'mobile@example.com', password: 'correct-horse-battery' });
  const first = await login.json();
  const refresh = await post('/api/mobile-auth/refresh', { refreshToken: first.refreshToken });
  assert.equal(refresh.status, 200);
  const second = await refresh.json();
  assert.notEqual(second.refreshToken, first.refreshToken);

  const replay = await post('/api/mobile-auth/refresh', { refreshToken: first.refreshToken });
  assert.equal(replay.status, 401);
  assert.ok(sessions[0].revokedAt instanceof Date);

  const afterRevocation = await post('/api/mobile-auth/refresh', { refreshToken: second.refreshToken });
  assert.equal(afterRevocation.status, 401);
});

test('logout revokes the matching device session', async () => {
  const login = await post('/api/mobile-auth/login', { email: 'mobile@example.com', password: 'correct-horse-battery' });
  const body = await login.json();
  const response = await post('/api/mobile-auth/logout', { refreshToken: body.refreshToken });
  assert.equal(response.status, 200);
  assert.ok(sessions[0].revokedAt instanceof Date);
});

test('unverified accounts cannot create a native session', async () => {
  users[0].isVerified = false;
  const response = await post('/api/mobile-auth/login', { email: 'mobile@example.com', password: 'correct-horse-battery' });
  assert.equal(response.status, 403);
  assert.equal(sessions.length, 0);
});

test('device session listing and revocation are scoped to the authenticated account', async () => {
  const login = await post('/api/mobile-auth/login', { email: 'mobile@example.com', password: 'correct-horse-battery' });
  const body = await login.json();
  const listed = await fetch(baseUrl + '/api/mobile-auth/sessions', {
    headers: { Authorization: 'Bearer ' + body.accessToken }
  });
  assert.equal(listed.status, 200);
  const devices = await listed.json();
  assert.equal(devices.length, 1);
  assert.equal(devices[0].deviceName, 'Mobile device');

  const revoked = await fetch(baseUrl + '/api/mobile-auth/sessions/' + devices[0].id, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + body.accessToken }
  });
  assert.equal(revoked.status, 200);
  assert.ok(sessions[0].revokedAt instanceof Date);
});
