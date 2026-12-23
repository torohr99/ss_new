const test = require('node:test');
const assert = require('node:assert/strict');
const {
  advanceBaseRunners,
  answerTrivia,
  playBaseballPitch,
  playBasketballShot,
  resolveBaseballFielding,
  resolveBasketballDefense,
  resolveBasketballDrive,
  resolveHockeyCheck,
  resolveHockeyPass,
  resolveSoccerDefense,
  resolveSoccerPass,
  takeHockeyShot,
  takePenalty
} = require('../lib/games/miniGameEngine');

test('basketball scores two or three points on a made shot', () => {
  const two = playBasketballShot({ shots: 0, score: 0, finished: false }, 'two', 'middle', 0.1);
  const three = playBasketballShot({ shots: 0, score: 0, finished: false }, 'three', 'left', 0.1);
  assert.equal(two.score, 2);
  assert.equal(three.score, 3);
  assert.deepEqual(two.history, [true]);
});

test('basketball timing window improves the chance of a made shot', () => {
  const state = { shots: 0, score: 0, finished: false };
  const wellTimed = playBasketballShot(state, 'three', 'left', 0.55, 50);
  const mistimed = playBasketballShot(state, 'three', 'left', 0.55, 5);
  assert.equal(wellTimed.score, 3);
  assert.equal(mistimed.score, 0);
});

test('basketball ends after ten attempts', () => {
  const next = playBasketballShot({ shots: 9, score: 8, finished: false }, 'two', 'middle', 0.1);
  assert.equal(next.finished, true);
  assert.equal(next.shots, 10);
});

test('baseball home runs clear the bases and score the batter', () => {
  const state = { pitches: 0, strikes: 0, hits: 0, runs: 0, outs: 0, bases: { first: true, second: true, third: true }, finished: false };
  const next = playBaseballPitch(state, 'left', 'left', 0.05);
  assert.equal(next.hits, 1);
  assert.equal(next.runs, 4);
  assert.deepEqual(next.bases, { first: false, second: false, third: false });
  assert.match(next.message, /HOME RUN/);
});

test('baseball doubles advance a runner from first to third', () => {
  const state = { pitches: 0, strikes: 0, hits: 0, runs: 0, outs: 0, bases: { first: true, second: false, third: false }, finished: false };
  const next = playBaseballPitch(state, 'middle', 'middle', 0.25);
  assert.equal(next.runs, 0);
  assert.deepEqual(next.bases, { first: false, second: true, third: true });
  assert.match(next.message, /DOUBLE/);
});

test('baseball singles score a runner from third and load first base', () => {
  const state = { pitches: 0, strikes: 0, hits: 0, runs: 2, outs: 0, bases: { first: false, second: false, third: true }, finished: false };
  const next = playBaseballPitch(state, 'right', 'right', 0.5);
  assert.equal(next.runs, 3);
  assert.deepEqual(next.bases, { first: true, second: false, third: false });
});

test('soccer penalty is scored when the keeper chooses the wrong corner', () => {
  const next = takePenalty({ shots: 0, goals: 0, finished: false }, 'left', 'right', 0.1);
  assert.equal(next.goals, 1);
  assert.deepEqual(next.history, [true]);
});

test('soccer keeper reads can still produce a save on a well-placed shot', () => {
  const next = takePenalty({ shots: 0, goals: 0, finished: false }, 'left', 'right', 0.95);
  assert.equal(next.goals, 0);
});

test('soccer shots into the keeper lane are difficult but not impossible', () => {
  const saved = takePenalty({ shots: 0, goals: 0, finished: false }, 'left', 'left', 0.5);
  const surpriseGoal = takePenalty({ shots: 0, goals: 0, finished: false }, 'left', 'left', 0.05);
  assert.equal(saved.goals, 0);
  assert.equal(surpriseGoal.goals, 1);
});

test('soccer shootout ends after five penalties', () => {
  let state = { shots: 0, goals: 0, finished: false };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    state = takePenalty(state, 'left', 'right', 0.1);
  }
  assert.equal(state.shots, 5);
  assert.equal(state.finished, true);
});

test('hockey slap shot beats a goalie covering the middle', () => {
  const next = takeHockeyShot({ shots: 0, goals: 0, finished: false }, 'middle', 'middle', 'slap', 0.1);
  assert.equal(next.goals, 1);
});

test('hockey records goals and saves in its shot history', () => {
  const saved = takeHockeyShot({ shots: 0, goals: 0, finished: false, history: [] }, 'left', 'left', 'wrist', 0.9);
  const scored = takeHockeyShot(saved, 'right', 'left', 'wrist', 0.1);
  assert.deepEqual(scored.history, [false, true]);
});

test('hockey shot accuracy depends on shot type and goalie coverage', () => {
  const accurateWrist = takeHockeyShot({ shots: 0, goals: 0, finished: false }, 'right', 'left', 'wrist', 0.75);
  const lessAccurateSlap = takeHockeyShot({ shots: 0, goals: 0, finished: false }, 'right', 'left', 'slap', 0.75);
  const powerfulSlap = takeHockeyShot({ shots: 0, goals: 0, finished: false }, 'left', 'left', 'slap', 0.2);
  assert.equal(accurateWrist.goals, 1);
  assert.equal(lessAccurateSlap.goals, 0);
  assert.equal(powerfulSlap.goals, 1);
});

test('a wrist shot is saved when the goalie covers its lane', () => {
  const next = takeHockeyShot({ shots: 0, goals: 0, finished: false }, 'left', 'left', 'wrist', 0.9);
  assert.equal(next.goals, 0);
});

test('basketball tracks current and best made-shot streaks', () => {
  const state = { shots: 2, score: 4, streak: 2, bestStreak: 2, finished: false };
  const made = playBasketballShot(state, 'two', 'middle', 0.1, 50);
  assert.equal(made.streak, 3);
  assert.equal(made.bestStreak, 3);
  const missed = playBasketballShot(made, 'three', 'left', 0.99, 5);
  assert.equal(missed.streak, 0);
  assert.equal(missed.bestStreak, 3);
});

test('hockey shootout ends after five attempts', () => {
  let state = { shots: 0, goals: 0, finished: false };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    state = takeHockeyShot(state, 'left', 'right', 'wrist', 0.1);
  }
  assert.equal(state.shots, 5);
  assert.equal(state.finished, true);
});

test('baseball ends after twelve pitches even without three outs', () => {
  let state = { pitches: 0, strikes: 0, hits: 0, runs: 0, outs: 0, bases: { first: false, second: false, third: false }, finished: false };
  for (let pitch = 0; pitch < 12; pitch += 1) {
    state = playBaseballPitch(state, 'left', 'right', 0.1);
  }
  assert.equal(state.pitches, 12);
  assert.equal(state.finished, true);
});

test('trivia awards 100 points for a correct answer', () => {
  const questions = [{ answers: ['A', 'B'], correct: 1, explanation: 'B is correct.' }];
  const next = answerTrivia({ index: 0, score: 0, finished: false }, 1, questions);
  assert.equal(next.score, 100);
  assert.equal(next.finished, true);
});

test('trivia safely ignores answers after the quiz is complete', () => {
  const finished = { index: 1, score: 100, finished: true };
  assert.equal(answerTrivia(finished, 0, [{ answers: ['A'], correct: 0 }]), finished);
});

test('trivia rejects an answer when the question index is invalid', () => {
  assert.throws(() => answerTrivia({ index: 3, score: 0, finished: false }, 0, []), TypeError);
});

test('mini games reject invalid choices', () => {
  assert.throws(() => playBasketballShot({ shots: 0, score: 0, finished: false }, 'four', 'left'), TypeError);
  assert.throws(() => takePenalty({ shots: 0, goals: 0, finished: false }, 'up', 'left'), TypeError);
});


test('higher-rated basketball shooters gain a measurable accuracy advantage', () => {
  const state = { shots: 0, score: 0, finished: false };
  const ordinary = playBasketballShot(state, 'three', 'left', 0.85, 50, { shooting: 65, release: 65 });
  const elite = playBasketballShot(state, 'three', 'left', 0.85, 50, { shooting: 99, release: 99 });
  assert.equal(ordinary.score, 0);
  assert.equal(elite.score, 3);
});

test('higher contact ratings improve baseball swing outcomes', () => {
  const state = { pitches: 0, strikes: 0, hits: 0, runs: 0, outs: 0, bases: { first: false, second: false, third: false }, finished: false };
  const ordinary = playBaseballPitch(state, 'middle', 'middle', 0.8, { contact: 65, power: 65 });
  const elite = playBaseballPitch(state, 'middle', 'middle', 0.8, { contact: 99, power: 99 });
  assert.equal(ordinary.hits, 0);
  assert.equal(elite.hits, 1);
});

test('higher finishing ratings improve a soccer penalty against the same keeper read', () => {
  const state = { shots: 0, goals: 0, finished: false };
  const ordinary = takePenalty(state, 'left', 'left', 0.2, { finishing: 65 });
  const elite = takePenalty(state, 'left', 'left', 0.2, { finishing: 99 });
  assert.equal(ordinary.goals, 0);
  assert.equal(elite.goals, 1);
});

test('higher shot accuracy improves hockey outcomes against the same goalie', () => {
  const state = { shots: 0, goals: 0, finished: false };
  const ordinary = takeHockeyShot(state, 'right', 'left', 'wrist', 0.9, { accuracy: 65 });
  const elite = takeHockeyShot(state, 'right', 'left', 'wrist', 0.9, { accuracy: 99 });
  assert.equal(ordinary.goals, 0);
  assert.equal(elite.goals, 1);
});


test('basketball dribble ratings create a measurable advantage against defense', () => {
  const result = resolveBasketballDrive({ score: 0 }, 'left', 0.2, { speed: 96, handling: 96 }, { defense: 65 });
  assert.ok(result.driveAdvantage > 0.1);
});

test('baseball aggressive baserunning advances runners and records runs', () => {
  const result = advanceBaseRunners({ runs: 0, outs: 0, bases: { first: false, second: false, third: true } }, 'aggressive', 0.9, { speed: 99 });
  assert.equal(result.runs, 1);
  assert.equal(result.bases.third, false);
});

test('baseball fielding ratings improve the chance of recording an out', () => {
  const result = resolveBaseballFielding({}, 'left', 0.2, { range: 99, arm: 99 }, { speed: 65 });
  assert.equal(result.fieldingOuts, 1);
});

test('soccer passing ratings create a passing advantage', () => {
  const result = resolveSoccerPass({}, 'middle', 0.1, { passing: 99 }, { pace: 99 }, { tackling: 60 });
  assert.ok(result.passAdvantage > 0);
});

test('hockey passing and checking actions produce possession advantages', () => {
  const pass = resolveHockeyPass({}, 'right', 0.1, { passing: 99 }, { hands: 99 }, { stickChecking: 60 });
  const check = resolveHockeyCheck({}, 'left', 0.1, { checking: 99 }, { balance: 60 });
  assert.ok(pass.checkAdvantage > 0);
  assert.ok(check.checkAdvantage > 0);
});


test('basketball defensive ratings help contest an opposing shooter', () => {
  const result = resolveBasketballDefense({}, 'right', 0.1, { defense: 99, speed: 99 }, { shooting: 65 });
  assert.equal(result.defensiveStops, 1);
});

test('soccer tackling and positioning can win possession', () => {
  const result = resolveSoccerDefense({}, 'left', 0.1, { tackling: 99, composure: 99 }, { pace: 65 });
  assert.equal(result.defensiveStops, 1);
  assert.ok(result.passAdvantage > 0);
});


test('failed aggressive baserunning retires the lead runner first', () => {
  const result = advanceBaseRunners({ runs: 0, outs: 0, bases: { first: true, second: true, third: true } }, 'aggressive', 0.01, { speed: 65 });
  assert.equal(result.outs, 1);
  assert.equal(result.bases.third, false);
  assert.equal(result.bases.first, true);
  assert.equal(result.bases.second, true);
});
