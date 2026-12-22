const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createInitialGameState,
  resolveRun
} = require('../lib/games/gridironRushEngine');

test('starts a new drive at the 20 with first down', () => {
  assert.deepEqual(createInitialGameState(), {
    yardLine: 20,
    down: 1,
    yardsToGo: 10,
    score: 0,
    plays: 0,
    possession: 1,
    status: 'ready',
    message: 'Pick a lane and start your drive.'
  });
});

test('rejects invalid running lanes', () => {
  assert.throws(() => resolveRun(createInitialGameState(), 'center', 0.5), TypeError);
});

test('awards a first down when the run reaches the line to gain', () => {
  const state = { ...createInitialGameState(), yardsToGo: 3 };
  const next = resolveRun(state, 'left', 0.5);
  assert.equal(next.down, 1);
  assert.equal(next.yardLine, 30);
  assert.equal(next.plays, 1);
});

test('awards seven points and ends the drive at the goal line', () => {
  const state = { ...createInitialGameState(), yardLine: 95, yardsToGo: 5 };
  const next = resolveRun(state, 'right', 0.5);
  assert.equal(next.status, 'touchdown');
  assert.equal(next.score, 7);
  assert.equal(next.yardLine, 100);
});

test('turns the ball over after a failed fourth down', () => {
  const state = { ...createInitialGameState(), down: 4, yardsToGo: 10 };
  const next = resolveRun(state, 'middle', 0.01);
  assert.equal(next.down, 1);
  assert.equal(next.yardLine, 20);
  assert.equal(next.possession, 2);
});
