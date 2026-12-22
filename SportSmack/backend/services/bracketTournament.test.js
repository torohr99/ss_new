const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreEntry, ROUND_POINTS } = require('./bracketTournament');

test('bracket scoring awards the correct round weights only for correct picks', () => {
  const games = [
    { id: 'r64', round: 1, completed: true, competitors: [{ id: 'a', winner: true }, { id: 'b', winner: false }] },
    { id: 'r32', round: 2, completed: true, competitors: [{ id: 'c', winner: false }, { id: 'd', winner: true }] },
    { id: 'sweet16', round: 3, completed: true, competitors: [{ id: 'e', winner: true }, { id: 'f', winner: false }] },
    { id: 'pending', round: 4, completed: false, competitors: [{ id: 'g', winner: false }, { id: 'h', winner: false }] }
  ];
  const result = scoreEntry({ r64: 'a', r32: 'c', sweet16: 'e', pending: 'g' }, games);
  assert.deepEqual(result, { score: 50, correct: 2, decided: 3 });
  assert.deepEqual(ROUND_POINTS, [10, 20, 40, 80, 160, 320]);
});

test('bracket scoring ignores incorrect picks and games without a decided winner', () => {
  const games = [
    { id: 'one', round: 6, completed: true, competitors: [{ id: 'a', winner: true }, { id: 'b', winner: false }] },
    { id: 'two', round: 2, completed: true, competitors: [{ id: 'c', winner: false }, { id: 'd', winner: false }] }
  ];
  assert.deepEqual(scoreEntry({ one: 'b', two: 'c' }, games), { score: 0, correct: 0, decided: 1 });
});

test('tournament dates map into the six scoring rounds', () => {
  const { getRound } = require('./bracketTournament');
  assert.equal(getRound('2027-03-17T18:00:00Z', 2027), 0);
  assert.equal(getRound('2027-03-18T18:00:00Z', 2027), 1);
  assert.equal(getRound('2027-03-20T18:00:00Z', 2027), 2);
  assert.equal(getRound('2027-03-25T18:00:00Z', 2027), 3);
  assert.equal(getRound('2027-03-28T18:00:00Z', 2027), 4);
  assert.equal(getRound('2027-04-03T18:00:00Z', 2027), 5);
  assert.equal(getRound('2027-04-05T18:00:00Z', 2027), 6);
});
