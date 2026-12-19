const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

const users = [
  { id: 1, username: 'reporter-one' },
  { id: 2, username: 'reported-user' }
];
const gameMessages = [{
  id: 7,
  content: 'Disposable staging chat message',
  createdAt: new Date(),
  gameId: 'PILOT-TEST',
  league: 'NFL',
  user: users[1]
}, {
  id: 8,
  content: 'Second disposable staging chat message',
  createdAt: new Date(),
  gameId: 'PILOT-TEST',
  league: 'NFL',
  user: users[1]
}];
const reports = [];
let nextReportId = 1;
let currentUserId = 1;
const disciplines = [];
const strikes = [];
const notifications = [];
const chatEvents = [];

let transactionTail = Promise.resolve();

const prismaMock = {
  async $transaction(callback) {
    // Simulate the transaction-scoped lock by serializing transaction
    // callbacks. The production query locks only the matching reporter/target.
    const previous = transactionTail;
    let release;
    transactionTail = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      return await callback(prismaMock);
    } finally {
      release();
    }
  },
  async $queryRawUnsafe(query, lockKey) {
    assert.match(query, /WITH (?:report|card)_lock AS MATERIALIZED/);
    assert.match(query, /SELECT 1::int AS locked FROM (?:report|card)_lock/);
    assert.equal(typeof lockKey, 'string');
    return [{ locked: 1 }];
  },
  user: {
    async findUnique({ where }) {
      return users.find(user => user.id === where.id) || null;
    }
  },
  post: {
    async findUnique({ where }) {
      return where.id === 11
        ? {
            id: 11,
            content: 'Disposable post content',
            created_at: new Date(),
            user: users[1]
          }
        : null;
    }
  },
  comment: {
    async findUnique({ where }) {
      return where.id === 12
        ? {
            id: 12,
            content: 'Disposable comment content',
            created_at: new Date(),
            user: users[1],
            post: { id: 11 }
          }
        : null;
    }
  },
  gameMessage: {
    async findUnique({ where }) {
      return gameMessages.find(message => message.id === where.id) || null;
    },
    async deleteMany({ where }) {
      const index = gameMessages.findIndex(message => message.id === where.id);
      if (index < 0) return { count: 0 };
      gameMessages.splice(index, 1);
      return { count: 1 };
    }
  },
  gameChatStrike: {
    async count({ where }) {
      return strikes.filter(item =>
        item.userId === where.userId &&
        item.league === where.league &&
        item.gameId === where.gameId
      ).length;
    },
    async create({ data }) {
      if (strikes.some(item => item.messageId === data.messageId)) {
        throw new Error('duplicate message strike');
      }
      const strike = { id: strikes.length + 1, ...data };
      strikes.push(strike);
      return strike;
    }
  },
  gameChatDiscipline: {
    async upsert({ where, create }) {
      let discipline = disciplines.find(item =>
        item.userId === where.userId_league_gameId.userId &&
        item.league === where.userId_league_gameId.league &&
        item.gameId === where.userId_league_gameId.gameId
      );
      if (!discipline) {
        discipline = { id: disciplines.length + 1, yellowCards: 0, redCards: 0, banned: false, ...create };
        disciplines.push(discipline);
      }
      return { ...discipline };
    },
    async update({ where, data }) {
      const discipline = disciplines.find(item => item.id === where.id);
      if (!discipline) throw new Error('discipline missing');
      if (data.yellowCards?.increment) discipline.yellowCards += data.yellowCards.increment;
      else if (typeof data.yellowCards === 'number') discipline.yellowCards = data.yellowCards;
      if (data.redCards?.increment) discipline.redCards += data.redCards.increment;
      else if (typeof data.redCards === 'number') discipline.redCards = data.redCards;
      if (data.banned !== undefined) discipline.banned = data.banned;
      return { ...discipline };
    }
  },
  notification: {
    async create({ data }) {
      const item = { id: notifications.length + 1, ...data };
      notifications.push(item);
      return item;
    }
  },
  report: {
    async findUnique({ where }) {
      return reports.find(report => report.id === where.id) || null;
    },
    async findFirst({ where }) {
      return reports.find(report =>
        report.reporterId === where.reporterId &&
        report.targetType === where.targetType &&
        report.targetId === where.targetId &&
        report.status === where.status
      ) || null;
    },
    async create({ data }) {
      const report = {
        id: nextReportId++,
        status: 'PENDING',
        createdAt: new Date(),
        resolvedAt: null,
        resolvedBy: null,
        ...data,
        reporter: users.find(user => user.id === data.reporterId)
      };
      reports.push(report);
      return report;
    },
    async count({ where }) {
      return reports.filter(report =>
        typeof where.status === 'string'
          ? report.status === where.status
          : where.status?.in?.includes(report.status)
      ).length;
    },
    async findMany({ where, orderBy, take, cursor, skip = 0 }) {
      const resolvedSort = Array.isArray(orderBy)
        ? orderBy[0]?.resolvedAt === 'desc'
        : false;
      const descending = resolvedSort || (Array.isArray(orderBy)
        ? orderBy[0]?.createdAt === 'desc'
        : orderBy?.createdAt === 'desc');
      const matching = reports
        .filter(report =>
          typeof where.status === 'string'
            ? report.status === where.status
            : where.status?.in?.includes(report.status)
        )
        .sort((a, b) => descending
          ? ((b.resolvedAt || b.createdAt) - (a.resolvedAt || a.createdAt)) || (b.id - a.id)
          : ((a.resolvedAt || a.createdAt) - (b.resolvedAt || b.createdAt)) || (a.id - b.id));
      const cursorIndex = cursor ? matching.findIndex(report => report.id === cursor.id) : -1;
      return matching.slice(cursor ? cursorIndex + skip : 0, (cursor ? cursorIndex + skip : 0) + take);
    },
    async updateMany({ where, data }) {
      const matching = reports.filter(report =>
        report.targetType === where.targetType &&
        report.targetId === where.targetId &&
        report.status === where.status
      );
      for (const report of matching) Object.assign(report, data);
      return { count: matching.length };
    }
  }
};

const prismaPath = require.resolve('../lib/prisma');
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: prismaMock
};

const authPath = require.resolve('../middleware/auth');
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: (req, res, next) => {
    req.user = { id: currentUserId };
    next();
  }
};

for (const modulePath of ['../middleware/admin', '../middleware/rateLimits']) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports: modulePath.endsWith('admin')
      ? (req, res, next) => next()
      : {
          reportLimiter: (req, res, next) => next(),
          socialLimiter: (req, res, next) => next()
        }
  };
}

const moderationRoutes = require('../routes/moderation');
const adminModerationRoutes = require('../routes/adminModeration');
const app = express();
app.set('io', {
  to(room) {
    return {
      emit(event, payload) {
        chatEvents.push({ room, event, payload });
      }
    };
  }
});
app.use(express.json());
app.use('/api/moderation', moderationRoutes);
app.use('/api/admin/moderation', adminModerationRoutes);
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
  users.splice(0, users.length,
    { id: 1, username: 'reporter-one' },
    { id: 2, username: 'reported-user' }
  );
  reports.length = 0;
  disciplines.length = 0;
  strikes.length = 0;
  notifications.length = 0;
  chatEvents.length = 0;
  gameMessages.splice(0, gameMessages.length,
    { id: 7, content: 'Disposable staging chat message', createdAt: new Date(), gameId: 'PILOT-TEST', league: 'NFL', user: users[1], userId: 2 },
    { id: 8, content: 'Second disposable staging chat message', createdAt: new Date(), gameId: 'PILOT-TEST', league: 'NFL', user: users[1], userId: 2 }
  );
  nextReportId = 1;
  currentUserId = 1;
  transactionTail = Promise.resolve();
});

async function postReport(body) {
  return fetch(baseUrl + '/api/moderation/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('user reports persist and appear in the administrator pending queue', async () => {
  const response = await postReport({
    targetType: 'USER',
    targetId: '2',
    reason: 'HARASSMENT',
    details: 'Disposable validation report'
  });

  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.reportId, 1);

  const queueResponse = await fetch(baseUrl + '/api/admin/moderation/reports', {
    cache: 'no-store'
  });
  const queue = await queueResponse.json();

  assert.equal(queueResponse.status, 200);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, result.reportId);
  assert.equal(queue[0].status, 'PENDING');
  assert.equal(queue[0].targetPreview.username, 'reported-user');
});

test('Game Hub message reports persist and include a target preview', async () => {
  const response = await postReport({
    targetType: 'GAME_MESSAGE',
    targetId: '7',
    reason: 'SPAM',
    details: 'Disposable chat report'
  });

  assert.equal(response.status, 201);

  const queueResponse = await fetch(baseUrl + '/api/admin/moderation/reports', {
    cache: 'no-store'
  });
  const queue = await queueResponse.json();

  assert.equal(queueResponse.status, 200);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].targetType, 'GAME_MESSAGE');
  assert.match(queue[0].targetPreview.content, /Disposable staging chat message/);
});

test('same reporter cannot create duplicate pending reports for one target', async () => {
  const payload = {
    targetType: 'POST',
    targetId: '11',
    reason: 'SPAM',
    details: 'Duplicate test'
  };

  const first = await postReport(payload);
  const duplicate = await postReport(payload);

  assert.equal(first.status, 201);
  assert.equal(duplicate.status, 409);
  assert.equal(reports.length, 1);
});

test('concurrent duplicate submissions are serialized by the database uniqueness constraint', async () => {
  const payload = {
    targetType: 'POST',
    targetId: '11',
    reason: 'SPAM',
    details: 'Concurrent duplicate test'
  };

  const responses = await Promise.all([
    postReport(payload),
    postReport(payload)
  ]);
  const statuses = responses.map(response => response.status).sort();

  assert.deepEqual(statuses, [201, 409]);
  assert.equal(reports.length, 1);
  const successResponse = responses.find(response => response.status === 201);
  const successBody = await successResponse.json();
  assert.equal(successBody.reportId, reports[0].id);
});

test('a reporter may submit a new report after the earlier report is resolved', async () => {
  const payload = {
    targetType: 'POST',
    targetId: '11',
    reason: 'SPAM',
    details: 'Resolved then re-reported test'
  };

  const first = await postReport(payload);
  assert.equal(first.status, 201);
  reports[0].status = 'DISMISSED';

  const second = await postReport(payload);
  assert.equal(second.status, 201);
  const secondBody = await second.json();
  assert.equal(secondBody.reportId, 2);
  assert.equal(reports.length, 2);
});

test('a distinct reporter can submit an independent report for the same target', async () => {
  const payload = {
    targetType: 'POST',
    targetId: '11',
    reason: 'SPAM',
    details: 'Independent report test'
  };

  const first = await postReport(payload);
  currentUserId = 3;
  users.push({ id: 3, username: 'reporter-two' });
  const second = await postReport(payload);

  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(reports.length, 2);
});


test('bounded moderation queue returns the newest pending reports and exposes total count', async () => {
  const baseTime = Date.now();
  for (let id = 1; id <= 105; id += 1) {
    reports.push({
      id,
      reporterId: 1,
      targetType: 'USER',
      targetId: '2',
      reason: 'OTHER',
      details: null,
      status: 'PENDING',
      createdAt: new Date(baseTime + id),
      reporter: users[0]
    });
  }
  nextReportId = 106;

  const response = await fetch(baseUrl + '/api/admin/moderation/reports', {
    cache: 'no-store'
  });
  const queue = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-pending-report-count'), '105');
  assert.equal(queue.length, 100);
  assert.equal(queue[0].id, 105);
  assert.equal(queue.at(-1).id, 6);
});

test('reporting own account and nonexistent targets is rejected', async () => {
  const selfReport = await postReport({
    targetType: 'USER',
    targetId: '1',
    reason: 'OTHER'
  });
  const missing = await postReport({
    targetType: 'COMMENT',
    targetId: '999',
    reason: 'OTHER'
  });

  assert.equal(selfReport.status, 400);
  assert.equal(missing.status, 404);
  assert.equal(reports.length, 0);
});


test('multiple reports for one removed chat message issue exactly one yellow card', async () => {
  const payload = { targetType: 'GAME_MESSAGE', targetId: '7', reason: 'HARASSMENT' };
  const first = await postReport(payload);
  currentUserId = 3;
  users.push({ id: 3, username: 'reporter-two' });
  const second = await postReport(payload);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);

  const reportId = (await first.json()).reportId;
  const removal = await fetch(baseUrl + '/api/admin/moderation/reports/' + reportId, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'REMOVED' })
  });
  const result = await removal.json();

  assert.equal(removal.status, 200);
  assert.equal(result.chatCard.card, 'YELLOW');
  assert.equal(result.chatCard.yellowCards, 1);
  assert.equal(result.chatCard.redCards, 0);
  assert.equal(result.chatCard.banned, false);
  assert.equal(gameMessages.some(message => message.id === 7), false);
  assert.equal(reports.every(report => report.status === 'REMOVED'), true);
  assert.equal(disciplines.length, 1);
  assert.equal(strikes.length, 1);
  assert.equal(strikes[0].messageId, 7);
  assert.equal(notifications.length, 1);
  assert.equal(chatEvents.length, 1);
  assert.equal(chatEvents[0].room, 'game_nfl_PILOT-TEST');
  assert.equal(chatEvents[0].event, 'chat_moderation_notice');
  assert.equal(chatEvents[0].payload.card, 'YELLOW');
});

test('removal of a second distinct chat message issues a red card and bans only that game chat', async () => {
  const firstReport = await postReport({
    targetType: 'GAME_MESSAGE', targetId: '7', reason: 'HARASSMENT'
  });
  const firstId = (await firstReport.json()).reportId;
  const firstRemoval = await fetch(baseUrl + '/api/admin/moderation/reports/' + firstId, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'REMOVED' })
  });
  assert.equal(firstRemoval.status, 200);
  assert.equal((await firstRemoval.json()).chatCard.card, 'YELLOW');

  const secondReport = await postReport({
    targetType: 'GAME_MESSAGE', targetId: '8', reason: 'HARASSMENT'
  });
  const secondId = (await secondReport.json()).reportId;
  const secondRemoval = await fetch(baseUrl + '/api/admin/moderation/reports/' + secondId, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'REMOVED' })
  });
  const result = await secondRemoval.json();

  assert.equal(secondRemoval.status, 200);
  assert.equal(result.chatCard.card, 'RED');
  assert.equal(result.chatCard.yellowCards, 1);
  assert.equal(result.chatCard.redCards, 1);
  assert.equal(result.chatCard.banned, true);
  assert.equal(disciplines[0].banned, true);
  assert.equal(strikes.length, 2);
  assert.deepEqual(strikes.map(item => item.card), ['YELLOW', 'RED']);
  assert.equal(notifications.length, 2);
  assert.equal(chatEvents.length, 2);
  assert.equal(chatEvents[1].payload.card, 'RED');
  assert.equal(chatEvents[1].payload.banned, true);
});


test('moderation history is bounded, filtered, and cursor paginated', async () => {
  const baseTime = Date.now();
  for (let id = 1; id <= 60; id += 1) {
    reports.push({
      id,
      reporterId: 1,
      targetType: 'USER',
      targetId: '2',
      reason: 'OTHER',
      details: null,
      status: id % 2 ? 'REMOVED' : 'DISMISSED',
      createdAt: new Date(baseTime + id),
      resolvedAt: new Date(baseTime + id),
      resolvedBy: 1,
      reporter: users[0],
      resolver: users[0]
    });
  }

  const firstResponse = await fetch(baseUrl + '/api/admin/moderation/history?status=REMOVED&limit=10');
  const first = await firstResponse.json();
  assert.equal(firstResponse.status, 200);
  assert.equal(first.total, 30);
  assert.equal(first.reports.length, 10);
  assert.equal(first.reports[0].id, 59);
  assert.equal(first.nextCursor, 41);

  const secondResponse = await fetch(baseUrl + '/api/admin/moderation/history?status=REMOVED&limit=10&cursor=' + first.nextCursor);
  const second = await secondResponse.json();
  assert.equal(secondResponse.status, 200);
  assert.equal(second.reports.length, 10);
  assert.equal(second.reports[0].id, 39);
  assert.equal(second.reports.every(report => report.status === 'REMOVED'), true);
});

test('moderation history rejects unsupported statuses and invalid cursors', async () => {
  const invalidStatus = await fetch(baseUrl + '/api/admin/moderation/history?status=PENDING');
  const invalidCursor = await fetch(baseUrl + '/api/admin/moderation/history?cursor=not-a-number');
  assert.equal(invalidStatus.status, 400);
  assert.equal(invalidCursor.status, 400);
});


test('POST and COMMENT report previews return bounded target context', async () => {
  const postResponse = await postReport({
    targetType: 'POST',
    targetId: '11',
    reason: 'SPAM',
    details: 'Disposable post report'
  });
  const commentResponse = await postReport({
    targetType: 'COMMENT',
    targetId: '12',
    reason: 'HARASSMENT',
    details: 'Disposable comment report'
  });

  assert.equal(postResponse.status, 201);
  assert.equal(commentResponse.status, 201);

  const queueResponse = await fetch(baseUrl + '/api/admin/moderation/reports', {
    cache: 'no-store'
  });
  const queue = await queueResponse.json();

  assert.equal(queueResponse.status, 200);
  assert.equal(queue.length, 2);
  const postReportRow = queue.find(report => report.targetType === 'POST');
  const commentReportRow = queue.find(report => report.targetType === 'COMMENT');
  assert.equal(postReportRow.targetPreview.content, 'Disposable post content');
  assert.equal(commentReportRow.targetPreview.content, 'Disposable comment content');
  assert.equal(commentReportRow.targetPreview.post.id, 11);
});

test('resolved moderation history supports ALL, REVIEWED, DISMISSED, and REMOVED filters', async () => {
  const baseTime = Date.now();
  for (const [index, status] of ['REVIEWED', 'DISMISSED', 'REMOVED'].entries()) {
    reports.push({
      id: index + 1,
      reporterId: 1,
      targetType: 'USER',
      targetId: '2',
      reason: 'OTHER',
      details: null,
      status,
      createdAt: new Date(baseTime + index),
      resolvedAt: new Date(baseTime + index),
      resolvedBy: 1,
      reporter: users[0],
      resolver: users[0]
    });
  }

  const allResponse = await fetch(baseUrl + '/api/admin/moderation/history?status=ALL');
  const all = await allResponse.json();
  assert.equal(allResponse.status, 200);
  assert.equal(all.total, 3);
  assert.deepEqual(all.reports.map(report => report.status), ['REMOVED', 'DISMISSED', 'REVIEWED']);

  for (const status of ['REVIEWED', 'DISMISSED', 'REMOVED']) {
    const response = await fetch(baseUrl + '/api/admin/moderation/history?status=' + status);
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.total, 1);
    assert.equal(result.reports.length, 1);
    assert.equal(result.reports[0].status, status);
  }
});

test('resolved moderation history returns a clean empty page when no reports exist', async () => {
  const response = await fetch(baseUrl + '/api/admin/moderation/history?status=ALL');
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(result, {
    reports: [],
    total: 0,
    nextCursor: null
  });
});
