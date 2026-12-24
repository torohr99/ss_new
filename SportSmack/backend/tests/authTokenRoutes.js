const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

process.env.JWT_SECRET = 'test-only-jwt-secret-with-at-least-thirty-two-bytes';
process.env.RESEND_API_KEY = 'test-only-resend-key';
process.env.FRONTEND_URL = 'https://frontend.example.test';

const users = [];
const invitations = [];
let nextId = 1;
let nextInvitationId = 1;
let sendMailError = null;
let sendMailCalls = 0;

function matchesWhere(user, where) {
  for (const [key, expected] of Object.entries(where || {})) {
    if (key === 'OR') {
      if (!expected.some(condition => matchesWhere(user, condition))) return false;
      continue;
    }

    if (key === 'AND') {
      if (!expected.every(condition => matchesWhere(user, condition))) return false;
      continue;
    }

    const actual = user[key];

    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      if (Object.prototype.hasOwnProperty.call(expected, 'gt')) {
        if (!(actual instanceof Date) || actual <= expected.gt) return false;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(expected, 'not')) {
        if (expected.not === null && (actual === null || actual === undefined)) return false;
        if (expected.not !== null && actual === expected.not) return false;
        continue;
      }
    }

    if (expected === null) {
      if (actual !== null && actual !== undefined) return false;
    } else if (actual !== expected) {
      return false;
    }
  }

  return true;
}

const prismaMock = {
  mobileSession: {
    async updateMany() { return { count: 0 }; }
  },
  user: {
    async findFirst({ where }) {
      return users.find(user => matchesWhere(user, where)) || null;
    },
    async findUnique({ where }) {
      return users.find(user => matchesWhere(user, where)) || null;
    },
    async updateMany({ where, data }) {
      const user = users.find(candidate => matchesWhere(candidate, where));
      if (!user) return { count: 0 };
      Object.assign(user, data);
      return { count: 1 };
    },
    async update({ where, data }) {
      const user = users.find(candidate => matchesWhere(candidate, where));
      if (!user) throw new Error('Record not found');
      Object.assign(user, data);
      return user;
    },
    async create({ data }) {
      const user = { id: nextId++, ...data };
      users.push(user);
      return user;
    },
    async delete({ where }) {
      const index = users.findIndex(candidate => matchesWhere(candidate, where));
      if (index < 0) throw new Error('Record not found');
      return users.splice(index, 1)[0];
    }
  },
  invitation: {
    async findFirst({ where }) {
      return invitations.find(invitation => matchesWhere(invitation, where)) || null;
    },
    async updateMany({ where, data }) {
      const invitation = invitations.find(candidate => matchesWhere(candidate, where));
      if (!invitation) return { count: 0 };
      Object.assign(invitation, data);
      return { count: 1 };
    },
    async create({ data }) {
      const invitation = { id: nextInvitationId++, ...data };
      invitations.push(invitation);
      return invitation;
    },
    async count({ where }) {
      return invitations.filter(invitation => matchesWhere(invitation, where)).length;
    },
    async findMany() {
      return invitations;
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

const mailerPath = require.resolve('../lib/mailer');
require.cache[mailerPath] = {
  id: mailerPath,
  filename: mailerPath,
  loaded: true,
  exports: {
    async sendMail() {
      sendMailCalls += 1;
      if (sendMailError) throw sendMailError;
      return { messageId: 'test-message-id' };
    }
  }
};

const {
  generateAuthToken,
  hashAuthToken,
  getVerificationTokenExpiry,
  getResetTokenExpiry
} = require('../lib/authTokenSecurity');

const authRoutes = require('../routes/auth');
const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);

const server = http.createServer(app);
let baseUrl;

test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

test.after(async () => {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
});

test.beforeEach(() => {
  users.length = 0;
  invitations.length = 0;
  nextId = 1;
  nextInvitationId = 1;
  sendMailError = null;
  sendMailCalls = 0;
});

function addUser(overrides = {}) {
  const user = {
    id: nextId++,
    username: 'test-user',
    email: 'test@example.com',
    password_hash: 'old-password-hash',
    isVerified: false,
    verificationToken: null,
    verificationTokenHash: null,
    verificationTokenExpires: null,
    resetPasswordToken: null,
    resetPasswordTokenHash: null,
    resetPasswordExpires: null,
    ...overrides
  };
  users.push(user);
  return user;
}

function addInvitation(email, token, overrides = {}) {
  const invitation = {
    id: nextInvitationId++,
    email,
    tokenHash: hashAuthToken(token),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    usedAt: null,
    revokedAt: null,
    ...overrides
  };
  invitations.push(invitation);
  return invitation;
}

async function post(path, body) {
  return fetch(baseUrl + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('registration requires an invitation bound to the normalized email', async () => {
  const response = await post('/api/auth/register', {
    username: 'new-test-user',
    email: 'new-test-user@example.com',
    password: 'new-secure-password'
  });

  assert.equal(response.status, 400);
  assert.equal(users.length, 0);
});

test('registration consumes a matching invitation atomically and verifies the account without outbound email', async () => {
  const invitationToken = generateAuthToken();
  const invitation = addInvitation('new-test-user@example.com', invitationToken);

  const response = await post('/api/auth/register', {
    username: 'new-test-user',
    email: ' NEW-TEST-USER@example.com ',
    password: 'new-secure-password',
    invitationToken
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.verified, true);
  assert.equal(users.length, 1);
  assert.equal(users[0].isVerified, true);
  assert.equal(users[0].verificationToken, null);
  assert.equal(users[0].verificationTokenHash, null);
  assert.equal(users[0].verificationTokenExpires, null);
  assert.equal(sendMailCalls, 0);
  assert.equal(invitation.usedAt instanceof Date, true);
  assert.notEqual(invitation.tokenHash, invitationToken);

  const login = await post('/api/auth/login', {
    email: 'new-test-user@example.com',
    password: 'new-secure-password'
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie') || '', /smack_auth=/);
});

test('registration rejects invitation tokens bound to another email', async () => {
  const invitationToken = generateAuthToken();
  addInvitation('different@example.com', invitationToken);

  const response = await post('/api/auth/register', {
    username: 'new-test-user',
    email: 'new-test-user@example.com',
    password: 'new-secure-password',
    invitationToken
  });

  assert.equal(response.status, 403);
  assert.equal(users.length, 0);
});

test('registration rejects expired, revoked, and already-used invitations', async t => {
  for (const [name, overrides] of [
    ['expired', { expiresAt: new Date(Date.now() - 1000) }],
    ['revoked', { revokedAt: new Date() }],
    ['used', { usedAt: new Date() }]
  ]) {
    await t.test(name, async () => {
      const invitationToken = generateAuthToken();
      addInvitation('new-test-user@example.com', invitationToken, overrides);

      const response = await post('/api/auth/register', {
        username: 'new-test-user',
        email: 'new-test-user@example.com',
        password: 'new-secure-password',
        invitationToken
      });

      assert.equal(response.status, 403);
      assert.equal(users.length, 0);
    });
  }
});

test('registration invitation can only be consumed once under concurrent requests', async () => {
  const invitationToken = generateAuthToken();
  const invitation = addInvitation('new-test-user@example.com', invitationToken);

  const responses = await Promise.all([
    post('/api/auth/register', {
      username: 'new-test-user-one',
      email: 'new-test-user@example.com',
      password: 'new-secure-password',
      invitationToken
    }),
    post('/api/auth/register', {
      username: 'new-test-user-two',
      email: 'new-test-user@example.com',
      password: 'new-secure-password',
      invitationToken
    })
  ]);

  const statuses = responses.map(response => response.status);
  assert.equal(statuses.filter(status => status === 201).length, 1);
  assert.ok(statuses.every(status => status === 201 || status === 400 || status === 403));
  assert.equal(users.length, 1);
  assert.ok(invitation.usedAt instanceof Date);
});

test('invitation registration succeeds even when outbound email is unavailable', async () => {
  const invitationToken = generateAuthToken();
  const invitation = addInvitation('mail-disabled@example.com', invitationToken);
  sendMailError = new Error('mail provider must not be called');

  const response = await post('/api/auth/register', {
    username: 'mail-disabled-user',
    email: 'mail-disabled@example.com',
    password: 'new-secure-password',
    invitationToken
  });

  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.verified, true);
  assert.equal(users.length, 1);
  assert.equal(users[0].isVerified, true);
  assert.equal(sendMailCalls, 0);
  assert.ok(invitation.usedAt instanceof Date);
  assert.equal(invitation.revokedAt, null);
});

test('resend verification stores only a hash and issues a fresh expiring token', async () => {
  const user = addUser({
    email: 'resend@example.com',
    verificationToken: 'b'.repeat(64)
  });

  const response = await post('/api/auth/resend-verification', {
    email: ' RESEND@example.com '
  });

  assert.equal(response.status, 200);
  assert.match((await response.json()).message, /If an unverified account exists/);
  assert.equal(user.verificationToken, null);
  assert.match(user.verificationTokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(user.verificationTokenHash, user.verificationToken);
  assert.ok(user.verificationTokenExpires instanceof Date);
  assert.ok(user.verificationTokenExpires > new Date());
});

test('resend verification does not reveal whether an email is registered or verified', async () => {
  const missing = await post('/api/auth/resend-verification', {
    email: 'missing@example.com'
  });
  const missingBody = await missing.json();

  addUser({
    email: 'verified@example.com',
    isVerified: true
  });
  const verified = await post('/api/auth/resend-verification', {
    email: 'verified@example.com'
  });
  const verifiedBody = await verified.json();

  assert.equal(missing.status, 200);
  assert.equal(verified.status, 200);
  assert.deepEqual(missingBody, verifiedBody);
});

test('verification accepts a valid hash-only token and clears all verification token fields', async () => {
  const token = generateAuthToken();
  const user = addUser({
    verificationTokenHash: hashAuthToken(token),
    verificationTokenExpires: getVerificationTokenExpiry()
  });

  const response = await post('/api/auth/verify/' + token, {});
  assert.equal(response.status, 200);
  assert.equal(user.isVerified, true);
  assert.equal(user.verificationToken, null);
  assert.equal(user.verificationTokenHash, null);
  assert.equal(user.verificationTokenExpires, null);
});

test('verification accepts a legacy plaintext token during the compatibility window', async () => {
  const token = generateAuthToken();
  const user = addUser({
    verificationToken: token,
    verificationTokenExpires: null
  });

  const response = await post('/api/auth/verify/' + token, {});
  assert.equal(response.status, 200);
  assert.equal(user.isVerified, true);
  assert.equal(user.verificationToken, null);
});

test('verification rejects expired tokens', async () => {
  const token = generateAuthToken();
  addUser({
    verificationTokenHash: hashAuthToken(token),
    verificationTokenExpires: new Date(Date.now() - 1000)
  });

  const response = await post('/api/auth/verify/' + token, {});
  assert.equal(response.status, 400);
});

test('verification rejects malformed tokens before database lookup', async () => {
  const response = await post('/api/auth/verify/not-a-token', {});
  assert.equal(response.status, 400);
});

test('verification token is single-use under concurrent requests', async () => {
  const token = generateAuthToken();
  addUser({
    verificationTokenHash: hashAuthToken(token),
    verificationTokenExpires: getVerificationTokenExpiry()
  });

  const responses = await Promise.all([
    post('/api/auth/verify/' + token, {}),
    post('/api/auth/verify/' + token, {})
  ]);

  assert.deepEqual(
    responses.map(response => response.status).sort(),
    [200, 400]
  );
});

test('password reset request stores only a hash and a one-hour expiry', async () => {
  const user = addUser({
    email: 'forgot@example.com'
  });

  const response = await post('/api/auth/forgot-password', {
    email: ' FORGOT@example.com '
  });

  assert.equal(response.status, 200);
  assert.match((await response.json()).message, /If an account exists/);
  assert.equal(user.resetPasswordToken, null);
  assert.match(user.resetPasswordTokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(user.resetPasswordTokenHash, user.resetPasswordToken);
  assert.ok(user.resetPasswordExpires instanceof Date);
  assert.ok(user.resetPasswordExpires > new Date());
});

test('password reset email failure invalidates both token representations', async () => {
  const user = addUser({
    email: 'mail-failure@example.com'
  });
  sendMailError = new Error('test mail transport failure');

  const response = await post('/api/auth/forgot-password', {
    email: user.email
  });

  assert.equal(response.status, 500);
  assert.equal(user.resetPasswordToken, null);
  assert.equal(user.resetPasswordTokenHash, null);
  assert.equal(user.resetPasswordExpires, null);
});

test('password reset accepts a valid hash-only token and clears token fields', async () => {
  const token = generateAuthToken();
  const user = addUser({
    resetPasswordTokenHash: hashAuthToken(token),
    resetPasswordExpires: getResetTokenExpiry()
  });

  const response = await post('/api/auth/reset-password', {
    token,
    password: 'new-secure-password'
  });

  assert.equal(response.status, 200);
  assert.notEqual(user.password_hash, 'old-password-hash');
  assert.equal(user.resetPasswordToken, null);
  assert.equal(user.resetPasswordTokenHash, null);
  assert.equal(user.resetPasswordExpires, null);
});

test('password reset retains compatibility with an unexpired legacy plaintext token', async () => {
  const token = generateAuthToken();
  const user = addUser({
    resetPasswordToken: token,
    resetPasswordExpires: getResetTokenExpiry()
  });

  const response = await post('/api/auth/reset-password', {
    token,
    password: 'new-secure-password'
  });

  assert.equal(response.status, 200);
  assert.notEqual(user.password_hash, 'old-password-hash');
  assert.equal(user.resetPasswordToken, null);
});

test('password reset rejects expired tokens', async () => {
  const token = generateAuthToken();
  addUser({
    resetPasswordTokenHash: hashAuthToken(token),
    resetPasswordExpires: new Date(Date.now() - 1000)
  });

  const response = await post('/api/auth/reset-password', {
    token,
    password: 'new-secure-password'
  });

  assert.equal(response.status, 400);
});

test('password reset rejects malformed tokens', async () => {
  const response = await post('/api/auth/reset-password', {
    token: 'bad-token',
    password: 'new-secure-password'
  });
  assert.equal(response.status, 400);
});

test('password reset token is single-use under concurrent requests', async () => {
  const token = generateAuthToken();
  addUser({
    resetPasswordTokenHash: hashAuthToken(token),
    resetPasswordExpires: getResetTokenExpiry()
  });

  const responses = await Promise.all([
    post('/api/auth/reset-password', {
      token,
      password: 'first-new-password'
    }),
    post('/api/auth/reset-password', {
      token,
      password: 'second-new-password'
    })
  ]);

  assert.deepEqual(
    responses.map(response => response.status).sort(),
    [200, 400]
  );
});
