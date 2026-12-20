const assert = require('node:assert/strict');
const {
  isLeagueAtCapacity, getPlayoffQualifierCount, nextPowerOfTwo, buildOpeningRound, buildNextRound, winnerOf
} = require('./fantasyPlayoffBracket');

assert.equal(isLeagueAtCapacity(9), false);
assert.equal(isLeagueAtCapacity(10), true);
assert.equal(isLeagueAtCapacity(11), true);
assert.equal(getPlayoffQualifierCount(10), 6);
assert.equal(getPlayoffQualifierCount(9), 5);
assert.equal(getPlayoffQualifierCount(8), 5);
assert.equal(getPlayoffQualifierCount(7), 4);
assert.equal(getPlayoffQualifierCount(6), 4);
assert.equal(getPlayoffQualifierCount(5), 0);
assert.equal(getPlayoffQualifierCount(11), 0);
assert.equal(nextPowerOfTwo(6), 8);

const six = buildOpeningRound([
  { teamId: 11, seed: 1 }, { teamId: 12, seed: 2 },
  { teamId: 13, seed: 3 }, { teamId: 14, seed: 4 },
  { teamId: 15, seed: 5 }, { teamId: 16, seed: 6 }
]);
assert.deepEqual(six.byeSeeds.map(x => x.seed), [1, 2]);
assert.deepEqual(six.games.map(x => [x.homeSeed, x.awaySeed]), [[3, 6], [4, 5]]);

const seven = buildOpeningRound([
  { teamId: 1, seed: 1 }, { teamId: 2, seed: 2 }, { teamId: 3, seed: 3 },
  { teamId: 4, seed: 4 }, { teamId: 5, seed: 5 }, { teamId: 6, seed: 6 },
  { teamId: 7, seed: 7 }
]);
assert.deepEqual(seven.byeSeeds.map(x => x.seed), [1]);
assert.deepEqual(seven.games.map(x => [x.homeSeed, x.awaySeed]), [[2, 7], [3, 6], [4, 5]]);

assert.deepEqual(buildNextRound([
  { teamId: 1, seed: 1 }, { teamId: 2, seed: 2 },
  { teamId: 4, seed: 3 }, { teamId: 5, seed: 4 }
]).map(x => [x.homeSeed, x.awaySeed]), [[1, 4], [2, 3]]);

assert.deepEqual(winnerOf({
  homeTeamId: 20, awayTeamId: 21, homeScore: 100, awayScore: 100,
  homeSeed: 2, awaySeed: 3
}), { teamId: 20, seed: 2 });

console.log('fantasyPlayoffBracket tests passed.');
