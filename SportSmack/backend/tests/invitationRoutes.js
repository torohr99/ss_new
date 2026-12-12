const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

const invitations = [];
let nextId = 1;

function matchesWhere(row, where = {}) {
  return Object.entries(where).every(([key, expected]) => {
    if (key === 'OR') return expected.some(condition => matchesWhere(row, condition));
    const actual = row[key];
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      if (Object.hasOwn(expected, 'gt')) return actual instanceof Date && actual > expected.gt;
      if (Object.hasOwn(expected, 'not')) return expected.not === null
        ? actual !== null && actual !== undefined
        : actual !== expected.not;
    }
    if (expected === null) return actual === null || actual === undefined;
    return actual === expected;
  });
}

const prismaMock = {
  invitation: {
    async count({ where }) {
      return invitations.filter(row => matchesWhere(row, where)).length;
    },
    async create({ data, select }) {
      const row = { id: nextId++, createdAt: new Date(), usedAt: null, revokedAt: null, ...data };
      invitations.push(row);
      return select ? Object.fromEntries(Object.keys(select).filter(key => select[key]).map(key => [key, row[key]])) : row;
    },
    async findMany({ select }) {
      return invitations.slice().sort((a, b) => b.createdAt - a.createdAt).map(row =>
        Object.fromEntries(
          Object.keys(select).filter(key => select[key]).map(key => [key, row[key]])
        )
      );
    },
    async updateMany({ where, data }) {
      const row = invitations.find(candidate => matchesWhere(candidate, where));
      if (!row) return { count: 0 };
      Object.assign(row, data);
      return { count: 1 };
    }
  },
  async $transaction(callback) {
    return callback(prismaMock);
  }
};

const prismaPath = require.resolve('../lib/prisma');
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: prismaMock
};

for (const modulePath of ['../middleware/auth', '../middleware/admin']) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports: (req, res, next) => {
      req.user = { id: 42 };
      next();
    }
  };
}

process.env.FRONTEND_URL = 'https://pilot.example.test';
const router = require('../routes/adminInvitations');
const app = express();
app.use(express.json());
app.use('/api/admin/invitations', router);
const server = http.createServer(app);
let baseUrl;

test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

test.beforeEach(() => {
  invitations.length = 0;
  nextId = 1;
});

async function request(path, method = 'GET', body) {
  return fetch(baseUrl + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
}

test('administrator invitation creation returns a one-time raw token and persists only its hash', async () => {
  const response = await request('/api/admin/invitations', 'POST', { email: ' Pilot.User@Example.com ' });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.email, 'pilot.user@example.com');
  assert.match(body.invitationToken, /^[a-f0-9]{64}$/);
  assert.equal(body.signupUrl, `https://pilot.example.test/signup#invite=${body.invitationToken}`);
  assert.equal(invitations.length, 1);
  assert.equal(invitations[0].tokenHash.length, 64);
  assert.notEqual(invitations[0].tokenHash, body.invitationToken);
  assert.equal(Object.hasOwn(invitations[0], 'invitationToken'), false);
  assert.equal(invitations[0].createdById, 42);
});

test('invitation issuance rejects malformed email addresses', async () => {
  const response = await request('/api/admin/invitations', 'POST', { email: 'not-an-email' });
  assert.equal(response.status, 400);
  assert.equal(invitations.length, 0);
});

test('invitation issuance enforces the 25-person capacity including consumed and active invitations', async () => {
  const now = new Date();
  for (let i = 0; i < 25; i++) {
    invitations.push({
      id: nextId++,
      email: `person${i}@example.com`,
      tokenHash: String(i).padStart(64, '0'),
      expiresAt: new Date(now.getTime() + 60_000),
      usedAt: i === 0 ? now : null,
      revokedAt: null
    });
  }

  const response = await request('/api/admin/invitations', 'POST', { email: 'person26@example.com' });
  assert.equal(response.status, 409);
  assert.equal(invitations.length, 25);
});

test('expired unused invitations do not consume pilot capacity', async () => {
  invitations.push({
    id: nextId++,
    email: 'expired@example.com',
    tokenHash: 'a'.repeat(64),
    expiresAt: new Date(Date.now() - 1000),
    usedAt: null,
    revokedAt: null
  });

  const response = await request('/api/admin/invitations', 'POST', { email: 'new@example.com' });
  assert.equal(response.status, 201);
  assert.equal(invitations.length, 2);
});

test('invitation listing never returns token hashes or raw tokens', async () => {
  invitations.push({
    id: nextId++,
    email: 'person@example.com',
    tokenHash: 'b'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
    usedAt: null,
    revokedAt: null,
    createdAt: new Date()
  });

  const response = await request('/api/admin/invitations');
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body[0].status, 'PENDING');
  assert.equal(Object.hasOwn(body[0], 'tokenHash'), false);
  assert.equal(Object.hasOwn(body[0], 'invitationToken'), false);
});

test('unused invitation can be revoked and cannot be revoked twice', async () => {
  invitations.push({
    id: nextId++,
    email: 'person@example.com',
    tokenHash: 'c'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
    usedAt: null,
    revokedAt: null
  });

  const first = await request('/api/admin/invitations/1', 'DELETE');
  assert.equal(first.status, 200);
  assert.ok(invitations[0].revokedAt instanceof Date);

  const second = await request('/api/admin/invitations/1', 'DELETE');
  assert.equal(second.status, 409);
});

test('used invitation cannot be revoked', async () => {
  invitations.push({
    id: nextId++,
    email: 'person@example.com',
    tokenHash: 'd'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
    usedAt: new Date(),
    revokedAt: null
  });

  const response = await request('/api/admin/invitations/1', 'DELETE');
  assert.equal(response.status, 409);
});
