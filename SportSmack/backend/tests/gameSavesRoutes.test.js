const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { mergeAthleteRosters } = require('../../frontend/lib/games/athleteProgression');


function gameState(gameKey, extra = {}) {
  if (gameKey === 'football-franchise') return {
    schemaVersion: 2, season: 1, week: 1, phase: 'regular-season',
    userTeamId: 'team-1',
    teams: [{ id: 'team-1' }, { id: 'team-2' }],
    schedule: [], rosters: {}, ...extra
  };
  if (gameKey === 'gridiron-rush') return {
    schemaVersion: 1, offensePlayers: [], defensePlayers: [], bestScore: 0, ...extra
  };
  return { schemaVersion: 1, roster: [], bestResult: 0, ...extra };
}

const rows = [];
let nextId = 1;
let requestUserId = 101;
let authenticated = true;

function matches(row, where = {}) {
  return Object.entries(where).every(([key, value]) => {
    if (value === null) return row[key] === null || row[key] === undefined;
    if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'not')) return row[key] !== value.not;
    return row[key] === value;
  });
}
const prismaMock = {
  async $transaction(callback) { return callback(this); },
  gameSave: {
    async findMany({ where, orderBy, take }) {
      return rows.filter(row => matches(row, where)).sort((a,b) => b.updatedAt - a.updatedAt).slice(0, take);
    },
    async findFirst({ where }) { return rows.find(row => matches(row, where)) || null; },
    async count({ where }) { return rows.filter(row => matches(row, where)).length; },
    async create({ data }) {
      if (rows.some(row => row.userId === data.userId && row.gameKey === data.gameKey && row.slotKey === data.slotKey)) {
        const error = new Error('unique'); error.code = 'P2002'; throw error;
      }
      const now = new Date();
      const row = { id: String(nextId++), createdAt: now, updatedAt: now, archivedAt: null, ...data };
      rows.push(row);
      return row;
    },
    async updateMany({ where, data }) {
      const row = rows.find(candidate => matches(candidate, where));
      if (!row) return { count: 0 };
      Object.assign(row, data, { updatedAt: new Date() });
      return { count: 1 };
    }
  }
};
const prismaPath = require.resolve('../lib/prisma');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: prismaMock };
const authPath = require.resolve('../middleware/auth');
require.cache[authPath] = {
  id: authPath, filename: authPath, loaded: true,
  exports: (req, res, next) => { if (!authenticated) return res.status(401).json({ error: 'Unauthorized' }); req.user = { id: requestUserId }; next(); }
};
const rateLimitsPath = require.resolve('../middleware/rateLimits');
require.cache[rateLimitsPath] = {
  id: rateLimitsPath, filename: rateLimitsPath, loaded: true,
  exports: { writeLimiter: (req, res, next) => next() }
};
const router = require('../routes/games');
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use('/api/games', router);
const server = http.createServer(app);
let baseUrl;

test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});
test.after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});
test.beforeEach(() => { rows.length = 0; nextId = 1; requestUserId = 101; authenticated = true; });

async function request(path, method = 'GET', body) {
  return fetch(baseUrl + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
}



test('merges local athlete upgrades into cloud progress without reducing either copy', () => {
  const local = [{ id: 'athlete-1', level: 4, xp: 30, skillPoints: 2, speed: 88, strength: 75 }];
  const cloud = [{ id: 'athlete-1', level: 3, xp: 80, skillPoints: 1, speed: 82, strength: 80 }];
  const [merged] = mergeAthleteRosters(local, cloud);
  assert.equal(merged.level, 4);
  assert.equal(merged.xp, 30);
  assert.equal(merged.skillPoints, 2);
  assert.equal(merged.speed, 88);
  assert.equal(merged.strength, 80);
});

test('does not restore already-spent skill points from an older local copy', () => {
  const local = [{ id: 'athlete-1', level: 3, xp: 20, skillPoints: 0, speed: 88 }];
  const cloud = [{ id: 'athlete-1', level: 3, xp: 40, skillPoints: 1, speed: 82 }];
  const [merged] = mergeAthleteRosters(local, cloud);
  assert.equal(merged.skillPoints, 1);
  assert.equal(merged.xp, 40);
  assert.equal(merged.speed, 88);
});

test('requires authentication before any save can be read or changed', async () => {
  authenticated = false;
  assert.equal((await request('/api/games/saves/football-franchise')).status, 401);
  assert.equal((await request('/api/games/saves/football-franchise/main', 'PUT', { expectedRevision: 0, state: {} })).status, 401);
  assert.equal(rows.length, 0);
});

test('creates, reads, and updates a private save with monotonic revisions', async () => {
  const created = await request('/api/games/saves/football-franchise/main', 'PUT', {
    schemaVersion: 2, expectedRevision: 0, state: gameState('football-franchise', { season: 1, phase: 'regular-season' })
  });
  const first = await created.json();
  assert.equal(created.status, 201);
  assert.equal(first.save.revision, 1);

  const fetched = await request('/api/games/saves/football-franchise/main');
  assert.equal((await fetched.json()).save.state.season, 1);

  const updated = await request('/api/games/saves/football-franchise/main', 'PUT', {
    schemaVersion: 2, expectedRevision: 1, state: gameState('football-franchise', { season: 2, phase: 'regular-season' })
  });
  const second = await updated.json();
  assert.equal(updated.status, 200);
  assert.equal(second.save.revision, 2);
  assert.equal(second.save.state.season, 2);
});

test('rejects stale writes instead of silently overwriting a newer save', async () => {
  await request('/api/games/saves/gridiron-rush/main', 'PUT', { expectedRevision: 0, state: gameState('gridiron-rush', { bestScore: 10 }) });
  const response = await request('/api/games/saves/gridiron-rush/main', 'PUT', { expectedRevision: 0, state: gameState('gridiron-rush', { bestScore: 999 }) });
  const body = await response.json();
  assert.equal(response.status, 409);
  assert.equal(body.conflict, true);
  assert.equal(body.currentRevision, 1);
  assert.equal(rows[0].state.bestScore, 10);
});

test('save ownership is enforced on list, read, update, and archive', async () => {
  await request('/api/games/saves/basketball/main', 'PUT', { expectedRevision: 0, state: gameState('basketball', { bestResult: 3 }) });
  requestUserId = 202;
  assert.equal((await request('/api/games/saves/basketball')).status, 200);
  assert.equal((await (await request('/api/games/saves/basketball')).json()).saves.length, 0);
  assert.equal((await request('/api/games/saves/basketball/main')).status, 404);
  assert.equal((await request('/api/games/saves/basketball/main', 'PUT', { expectedRevision: 1, state: gameState('basketball', { bestResult: 99 }) })).status, 409);
  assert.equal((await request('/api/games/saves/basketball/main', 'DELETE')).status, 404);
  assert.equal(rows[0].state.bestResult, 3);
});

test('rejects unsupported games, malformed state, invalid schema, and oversized saves', async () => {
  assert.equal((await request('/api/games/saves/unknown/main', 'PUT', { expectedRevision: 0, state: {} })).status, 400);
  assert.equal((await request('/api/games/saves/football-franchise/main', 'PUT', { expectedRevision: 0, schemaVersion: 0, state: {} })).status, 400);
  assert.equal((await request('/api/games/saves/football-franchise/main', 'PUT', { expectedRevision: 0, state: [] })).status, 400);
  assert.equal((await request('/api/games/saves/football-franchise/main', 'PUT', { schemaVersion: 2, expectedRevision: 0, state: gameState('football-franchise', { payload: 'x'.repeat(66 * 1024) }) })).status, 413);
  assert.equal(rows.length, 0);
});

test('limits active save slots and allows archived slots to be recreated', async () => {
  for (const slot of ['main', 'career-2', 'career-3']) {
    const response = await request('/api/games/saves/football-franchise/' + slot, 'PUT', { schemaVersion: 2, expectedRevision: 0, state: gameState('football-franchise', { slot }) });
    assert.equal(response.status, 201);
  }
  assert.equal((await request('/api/games/saves/football-franchise/extra', 'PUT', { schemaVersion: 2, expectedRevision: 0, state: gameState('football-franchise') })).status, 409);
  assert.equal((await request('/api/games/saves/football-franchise/career-2', 'DELETE')).status, 200);
  const reused = await request('/api/games/saves/football-franchise/career-2', 'PUT', { schemaVersion: 2, expectedRevision: 0, state: gameState('football-franchise', { fresh: true }) });
  assert.equal(reused.status, 200);
  const reusedBody = await reused.json();
  assert.equal(reusedBody.save.revision, 2);
  assert.equal(reusedBody.save.state.fresh, true);
  assert.equal((await request('/api/games/saves/football-franchise/extra', 'PUT', { schemaVersion: 2, expectedRevision: 0, state: gameState('football-franchise') })).status, 409);
});

test('lists only the authenticated user active saves', async () => {
  await request('/api/games/saves/soccer/main', 'PUT', { expectedRevision: 0, state: gameState('soccer', { bestResult: 4 }) });
  const response = await request('/api/games/saves/soccer');
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.saves.length, 1);
  assert.equal(body.saves[0].state.bestResult, 4);
});

test('validates football franchise team and schedule invariants', async () => {
  const missingTeam = gameState('football-franchise', { userTeamId: 'not-in-league' });
  assert.equal((await request('/api/games/saves/football-franchise/missing-team', 'PUT', {
    schemaVersion: 2, expectedRevision: 0, state: missingTeam
  })).status, 400);

  const duplicateTeams = gameState('football-franchise', {
    teams: [{ id: 'team-1' }, { id: 'team-1' }]
  });
  assert.equal((await request('/api/games/saves/football-franchise/duplicate-teams', 'PUT', {
    schemaVersion: 2, expectedRevision: 0, state: duplicateTeams
  })).status, 400);

  const invalidSchedule = gameState('football-franchise', {
    schedule: [{ id: 'week-1-game-1', week: 1, home: 'team-1', away: 'not-in-league' }]
  });
  assert.equal((await request('/api/games/saves/football-franchise/invalid-schedule', 'PUT', {
    schemaVersion: 2, expectedRevision: 0, state: invalidSchedule
  })).status, 400);
});

test('validates player roster and best-score bounds for arcade progression saves', async () => {
  const invalidGridironRoster = gameState('gridiron-rush', {
    offensePlayers: [{ name: 'Missing stable id' }]
  });
  assert.equal((await request('/api/games/saves/gridiron-rush/invalid-roster', 'PUT', {
    schemaVersion: 1, expectedRevision: 0, state: invalidGridironRoster
  })).status, 400);

  const excessiveBestScore = gameState('gridiron-rush', { bestScore: 1_000_000_001 });
  assert.equal((await request('/api/games/saves/gridiron-rush/invalid-score', 'PUT', {
    schemaVersion: 1, expectedRevision: 0, state: excessiveBestScore
  })).status, 400);

  const invalidMiniGameRoster = gameState('basketball', {
    roster: [{ level: 4 }]
  });
  assert.equal((await request('/api/games/saves/basketball/invalid-roster', 'PUT', {
    schemaVersion: 1, expectedRevision: 0, state: invalidMiniGameRoster
  })).status, 400);

  const negativeBestResult = gameState('basketball', { bestResult: -1 });
  assert.equal((await request('/api/games/saves/basketball/invalid-result', 'PUT', {
    schemaVersion: 1, expectedRevision: 0, state: negativeBestResult
  })).status, 400);
});
