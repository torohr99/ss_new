const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadDeletionHandler({ prisma, comparePassword = async () => true }) {
  const routePath = require.resolve('../routes/users');
  delete require.cache[routePath];
  const routes = [];
  const router = {
    use() {},
    get(route, ...handlers) { routes.push({ method: 'GET', route, handler: handlers.at(-1) }); return this; },
    post(route, ...handlers) { routes.push({ method: 'POST', route, handler: handlers.at(-1) }); return this; },
    put(route, ...handlers) { routes.push({ method: 'PUT', route, handler: handlers.at(-1) }); return this; },
    patch(route, ...handlers) { routes.push({ method: 'PATCH', route, handler: handlers.at(-1) }); return this; },
    delete(route, ...handlers) { routes.push({ method: 'DELETE', route, handler: handlers.at(-1) }); return this; }
  };
  const stubs = new Map([
    ['express', { Router: () => router }],
    ['../middleware/auth', (_req, _res, next) => next?.()],
    ['../lib/prisma', prisma],
    ['bcrypt', { compare: comparePassword }],
    ['../services/sportsApi', { LEAGUE_MAP: {} }],
    ['../lib/logger', { error() {}, info() {}, warn() {} }],
    ['../services/cache', {}],
    ['../services/mediaUrls', { validateMediaUrlForUser: () => true }],
    ['../lib/safeErrorMetadata', error => ({ name: error?.name || 'Error' })],
    ['../lib/mediaDeletionPolicy', require('../lib/mediaDeletionPolicy')]
  ]);
  const originalLoad = Module._load;
  Module._load = function(request, parent, isMain) {
    if (stubs.has(request)) return stubs.get(request);
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    require(routePath);
  } finally {
    Module._load = originalLoad;
  }
  const route = routes.find(item => item.method === 'DELETE' && item.route === '/me');
  assert.ok(route, 'account deletion route should be registered');
  return route.handler;
}

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    clearedCookie: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    clearCookie(name) { assert.equal(name, 'smack_auth'); this.clearedCookie = true; return this; }
  };
}

function createTransactionFixture({ fantasyLeagues = [], bracketLeagues = [], fantasyTeams = [], authoredPosts = [] } = {}) {
  const calls = [];
  const record = (name, args) => { calls.push({ name, args }); return { count: 1 }; };
  const tx = {
    fantasyLeague: {
      async findMany() { return fantasyLeagues; },
      async updateMany(args) { return record('fantasyLeague.updateMany', args); }
    },
    bracketLeague: {
      async findMany() { return bracketLeagues; },
      async updateMany(args) { return record('bracketLeague.updateMany', args); },
      async deleteMany(args) { return record('bracketLeague.deleteMany', args); }
    },
    fantasyTeam: {
      async findMany() { return fantasyTeams; },
      async findFirst(args) { record('fantasyTeam.findFirst', args); return { id: 500, userId: args.where.userId }; },
      async deleteMany(args) { return record('fantasyTeam.deleteMany', args); }
    },
    bracketPick: {
      async findFirst(args) { record('bracketPick.findFirst', args); return { id: 'pick-existing' }; },
      async deleteMany(args) { return record('bracketPick.deleteMany', args); }
    },
    post: {
      async findMany(args) { record('post.findMany', args); return authoredPosts; },
      async deleteMany(args) { return record('post.deleteMany', args); }
    },
    mediaDeletionJob: { async createMany(args) { return record('mediaDeletionJob.createMany', args); } },
    comment: { async deleteMany(args) { return record('comment.deleteMany', args); } },
    like: { async deleteMany(args) { return record('like.deleteMany', args); } },
    gameMessage: { async deleteMany(args) { return record('gameMessage.deleteMany', args); } },
    friendship: { async deleteMany(args) { return record('friendship.deleteMany', args); } },
    userTeam: { async deleteMany(args) { return record('userTeam.deleteMany', args); } },
    userBadge: { async deleteMany(args) { return record('userBadge.deleteMany', args); } },
    notification: { async deleteMany(args) { return record('notification.deleteMany', args); } },
    report: {
      async deleteMany(args) { return record('report.deleteMany', args); },
      async updateMany(args) { return record('report.updateMany', args); }
    },
    invitation: { async updateMany(args) { return record('invitation.updateMany', args); } },
    user: { async delete(args) { return record('user.delete', args); } },
    fantasyDraftPick: { async count() { return 0; } },
    fantasyMatchup: { async count() { return 0; } },
    fantasyTransaction: { async count() { return 0; } },
    fantasyWaiverClaim: { async count() { return 0; } },
    fantasyTrade: { async count() { return 0; } }
  };
  const prisma = {
    user: {
      async findUnique() {
        return { id: 42, username: 'test#4', password_hash: 'hash', profile_pic: 'https://media.test/42/123e4567-e89b-12d3-a456-426614174000.jpg' };
      }
    },
    async $transaction(callback) { return callback(tx); }
  };
  return { prisma, calls };
}

test('deletes a populated disposable account transactionally while transferring and preserving shared leagues', async () => {
  const { prisma, calls } = createTransactionFixture({
    fantasyLeagues: [{ id: 7, name: 'Shared fantasy', teams: [{ userId: 43 }] }],
    bracketLeagues: [{ id: 'bracket-7', name: 'Shared bracket', picks: [{ userId: 44 }] }],
    authoredPosts: [{ id: 101, image_url: 'https://media.test/42/123e4567-e89b-12d3-a456-426614174001.webp' }]
  });
  const handler = loadDeletionHandler({ prisma });
  const req = {
    user: { id: 42 },
    body: {
      password: 'disposable-test-password',
      confirmation: 'test#4',
      fantasyTransfers: [{ leagueId: 7, newOwnerId: 43 }],
      bracketTransfers: [{ leagueId: 'bracket-7', newOwnerId: 44 }]
    }
  };
  const res = responseRecorder();
  const originalWorkerUrl = process.env.MEDIA_WORKER_URL;
  process.env.MEDIA_WORKER_URL = 'https://media.test';
  try {
    await handler(req, res);
  } finally {
    if (originalWorkerUrl === undefined) delete process.env.MEDIA_WORKER_URL;
    else process.env.MEDIA_WORKER_URL = originalWorkerUrl;
  }

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { message: 'Account deleted successfully.' });
  assert.equal(res.clearedCookie, true);
  assert.ok(calls.some(call => call.name === 'fantasyLeague.updateMany' &&
    call.args.where.id === 7 && call.args.data.ownerId === 43));
  assert.ok(calls.some(call => call.name === 'bracketLeague.updateMany' &&
    call.args.where.id === 'bracket-7' && call.args.data.ownerId === 44));

  const media = calls.find(call => call.name === 'mediaDeletionJob.createMany');
  assert.deepEqual(media.args.data, [
    { objectKey: '42/123e4567-e89b-12d3-a456-426614174000.jpg', userId: 42, purpose: 'profile' },
    { objectKey: '42/123e4567-e89b-12d3-a456-426614174001.webp', userId: 42, purpose: 'post' }
  ]);
  const comments = calls.find(call => call.name === 'comment.deleteMany');
  assert.deepEqual(comments.args.where, { OR: [{ user_id: 42 }, { post_id: { in: [101] } }] });
  const likes = calls.find(call => call.name === 'like.deleteMany');
  assert.deepEqual(likes.args.where, { OR: [{ user_id: 42 }, { post_id: { in: [101] } }] });
  assert.ok(calls.some(call => call.name === 'gameMessage.deleteMany' && call.args.where.userId === 42));
  assert.ok(calls.some(call => call.name === 'friendship.deleteMany'));
  assert.ok(calls.some(call => call.name === 'notification.deleteMany'));
  assert.ok(calls.some(call => call.name === 'user.delete' && call.args.where.id === 42));

  const deleteUserIndex = calls.findIndex(call => call.name === 'user.delete');
  const transferIndexes = calls.map((call, index) => ({ call, index }))
    .filter(item => ['fantasyLeague.updateMany', 'bracketLeague.updateMany'].includes(item.call.name))
    .map(item => item.index);
  assert.ok(transferIndexes.every(index => index < deleteUserIndex),
    'shared league ownership must transfer before the account is deleted');
});

test('does not delete the account when the fantasy ownership transfer target is not a member', async () => {
  const { prisma, calls } = createTransactionFixture({
    fantasyLeagues: [{ id: 7, name: 'Shared fantasy', teams: [{ userId: 43 }] }]
  });
  prisma.$transaction = async callback => callback({
    fantasyLeague: {
      async findMany() { return [{ id: 7, name: 'Shared fantasy', teams: [{ userId: 43 }] }]; },
      async updateMany(args) { calls.push({ name: 'fantasyLeague.updateMany', args }); return { count: 1 }; }
    },
    bracketLeague: { async findMany() { return []; }, async updateMany() { return { count: 1 }; } },
    fantasyTeam: { async findMany() { return []; }, async findFirst() { return null; } }
  });
  const handler = loadDeletionHandler({ prisma });
  const res = responseRecorder();
  await handler({
    user: { id: 42 },
    body: {
      password: 'disposable-test-password',
      confirmation: 'test#4',
      fantasyTransfers: [{ leagueId: 7, newOwnerId: 43 }]
    }
  }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, 'NEW_OWNER_NOT_MEMBER');
  assert.equal(calls.some(call => call.name === 'user.delete'), false);
});

test('rejects an incorrect password before mutation', async () => {
  const { prisma, calls } = createTransactionFixture();
  const handler = loadDeletionHandler({ prisma, comparePassword: async () => false });
  const res = responseRecorder();
  await handler({
    user: { id: 42 },
    body: { password: 'wrong-password', confirmation: 'test#4' }
  }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'INVALID_PASSWORD');
  assert.equal(calls.length, 0);
});

test('deletes a solo personal bracket without requiring transfer to a nonexistent member', async () => {
  const { prisma, calls } = createTransactionFixture({
    bracketLeagues: [{ id: 'personal-bracket', name: 'My 2027 Bracket', picks: [] }]
  });
  const handler = loadDeletionHandler({ prisma });
  const res = responseRecorder();
  const originalWorkerUrl = process.env.MEDIA_WORKER_URL;
  process.env.MEDIA_WORKER_URL = 'https://media.test';
  try {
    await handler({
      user: { id: 42 },
      body: {
        password: 'disposable-test-password',
        confirmation: 'test#4',
        bracketTransfers: []
      }
    }, res);
  } finally {
    if (originalWorkerUrl === undefined) delete process.env.MEDIA_WORKER_URL;
    else process.env.MEDIA_WORKER_URL = originalWorkerUrl;
  }

  assert.equal(res.statusCode, 200);
  assert.ok(calls.some(call => call.name === 'bracketPick.deleteMany' &&
    call.args.where.leagueId.in.includes('personal-bracket')));
  assert.ok(calls.some(call => call.name === 'bracketLeague.deleteMany' &&
    call.args.where.id.in.includes('personal-bracket')));
});
