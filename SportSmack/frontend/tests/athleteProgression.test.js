const test = require('node:test');
const assert = require('node:assert/strict');
const { awardAthleteExperience, loadAthleteRoster, trainAthleteAttribute } = require('../lib/games/athleteProgression');

test('athlete progression awards experience and levels up every 100 XP', () => {
  const roster = loadAthleteRoster('test', [{ id: 'wr', name: 'Receiver', role: 'WR', level: 80, speed: 80, catching: 80 }]);
  const progressed = awardAthleteExperience(roster, 'wr', 100)[0];
  assert.equal(progressed.level, 81);
  assert.equal(progressed.skillPoints, 2);
  assert.equal(progressed.xp, 0);
});

test('athletes can spend a skill point to improve an attribute', () => {
  const roster = [{ id: 'qb', level: 80, xp: 0, skillPoints: 1, accuracy: 80 }];
  const trained = trainAthleteAttribute(roster, 'qb', 'accuracy')[0];
  assert.equal(trained.accuracy, 82);
  assert.equal(trained.skillPoints, 0);
});
