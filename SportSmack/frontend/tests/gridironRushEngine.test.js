const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculatePassWindow,
  createInitialGameState,
  resolveDefensivePlay,
  getFieldGoalSuccessChance,
  resolveKick,
  resolvePass,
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

test('completes a pass and awards a first down', () => {
  const state = { ...createInitialGameState(), yardsToGo: 5 };
  const next = resolvePass(state, 'middle', 0.7);
  assert.equal(next.down, 1);
  assert.ok(next.yardLine > state.yardLine);
});

test('interceptions change possession', () => {
  const next = resolvePass(createInitialGameState(), 'left', 0.01);
  assert.equal(next.possession, 2);
  assert.match(next.message, /INTERCEPTED/);
});

test('field goal odds improve with closer field position', () => {
  assert.ok(getFieldGoalSuccessChance(90) > getFieldGoalSuccessChance(20));
  assert.ok(getFieldGoalSuccessChance(20) >= 0.05);
  assert.ok(getFieldGoalSuccessChance(100) <= 0.95);
});

test('makes a close fourth-down field goal for three points', () => {
  const state = { ...createInitialGameState(), yardLine: 90, down: 4, yardsToGo: 10 };
  const next = resolveKick(state, 0.5);
  assert.equal(next.score, 3);
  assert.equal(next.possession, 2);
  assert.match(next.message, /FIELD GOAL IS GOOD/);
});

test('misses a long field goal and turns over possession', () => {
  const state = { ...createInitialGameState(), down: 4 };
  const next = resolveKick(state, 0.5);
  assert.equal(next.score, 0);
  assert.equal(next.possession, 2);
  assert.match(next.message, /NO GOOD/);
});

test('only allows field goal attempts on fourth down', () => {
  assert.throws(() => resolveKick(createInitialGameState(), 0.1), TypeError);
});

test('turns the ball over after a failed fourth down', () => {
  const state = { ...createInitialGameState(), down: 4, yardsToGo: 10 };
  const next = resolveRun(state, 'middle', 0.01);
  assert.equal(next.down, 1);
  assert.equal(next.yardLine, 20);
  assert.equal(next.possession, 2);
});


test('elite receiver and quarterback ratings improve a difficult pass', () => {
  const state = createInitialGameState();
  const low = resolvePass(state, 'left', 0.3, {
    quarterback: { armStrength: 65, accuracy: 65 },
    receiver: { speed: 65, routeRunning: 65, catching: 65 },
    defender: { coverage: 65 },
    passProtection: { blocking: 65 }
  });
  const elite = resolvePass(state, 'left', 0.3, {
    quarterback: { armStrength: 99, accuracy: 99 },
    receiver: { speed: 99, routeRunning: 99, catching: 99 },
    defender: { coverage: 65 },
    passProtection: { blocking: 99 }
  });
  assert.ok(elite.yardLine > low.yardLine || elite.message.includes('Complete'));
  assert.notEqual(elite.message, low.message);
});

test('running back speed, vision, strength, and offensive-line blocking improve rushing', () => {
  const state = createInitialGameState();
  const low = resolveRun(state, 'left', 0.5, { runningBack: { speed: 55, vision: 55, strength: 55 }, blockers: [{ blocking: 55 }] });
  const elite = resolveRun(state, 'left', 0.5, { runningBack: { speed: 99, vision: 99, strength: 99 }, blockers: [{ blocking: 99 }] });
  assert.ok(elite.yardLine > low.yardLine);
});


test('a fast high-tackling defender is more likely to stop a CPU runner', () => {
  const elite = resolveDefensivePlay({}, 'middle', 0.2, { defender: { name: 'Elite LB', speed: 99, tackling: 99 }, runner: { speed: 65, strength: 65 }, blockers: [{ blocking: 65 }] });
  assert.equal(elite.defensiveStops, 1);
  assert.equal(elite.lastDefensivePlay.stopped, true);
});

test('pass-window read reflects route running, receiver speed and coverage', () => {
  const open = calculatePassWindow({ receiver: { routeRunning: 99, speed: 99, catching: 99 }, defender: { coverage: 60 }, passProtection: { blocking: 99 } }, 'man');
  const covered = calculatePassWindow({ receiver: { routeRunning: 60, speed: 60, catching: 60 }, defender: { coverage: 99 }, passProtection: { blocking: 60 } }, 'zone');
  assert.ok(open.separation > covered.separation);
  assert.equal(open.window, 'wide open');
  assert.equal(covered.window, 'covered');
});


test('elite defensive front reduces rushing production against the same ball carrier', () => {
  const state = createInitialGameState();
  const ordinary = resolveRun(state, 'middle', 0.7, { runningBack: { speed: 80, vision: 80, strength: 80 }, blockers: [{ blocking: 80 }] });
  const eliteDefense = resolveRun(state, 'middle', 0.7, { runningBack: { speed: 80, vision: 80, strength: 80 }, blockers: [{ blocking: 80 }], defenders: [{ speed: 99, tackling: 99 }, { speed: 99, tackling: 99 }] });
  assert.ok(eliteDefense.yardLine <= ordinary.yardLine);
});
